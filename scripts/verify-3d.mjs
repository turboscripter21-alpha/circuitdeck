#!/usr/bin/env node
// Local visual verification for the extracted 3D modules.
// Starts serve.py + headless Chrome, saves shots under verify-shots/, checks original pages.
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = join(ROOT, 'verify-shots');
const PORT = Number(process.env.PORT || 8765);
const CDP_PORT = Number(process.env.CDP_PORT || 9224);
const BASE = `http://127.0.0.1:${PORT}`;
mkdirSync(OUT, { recursive: true });

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function waitHttp(url, timeout = 20000) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(url, (res) => { res.resume(); resolve(res.statusCode); });
      req.on('error', () => {
        if (Date.now() - t0 > timeout) reject(new Error(`timeout waiting for ${url}`));
        else setTimeout(tick, 150);
      });
    };
    tick();
  });
}

async function cdpConnect() {
  const version = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`).then((r) => r.json());
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  let next = 0;
  const pending = new Map();
  const sessions = new Map(); // sessionId -> handler
  const eventWaiters = new Map(); // method -> [resolve]
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id != null && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(Object.assign(new Error(msg.error.message || JSON.stringify(msg.error)), msg.error));
      else resolve(msg.result);
      return;
    }
    if (msg.method && eventWaiters.has(msg.method)) {
      const list = eventWaiters.get(msg.method);
      eventWaiters.delete(msg.method);
      for (const fn of list) fn(msg.params);
    }
  });
  function waitEvent(method, timeout = 30000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout event ' + method)), timeout);
      const list = eventWaiters.get(method) || [];
      list.push((params) => { clearTimeout(timer); resolve(params); });
      eventWaiters.set(method, list);
    });
  }
  function send(method, params, sessionId) {
    const id = ++next;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      const payload = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      ws.send(JSON.stringify(payload));
    });
  }
  // attach to the first page target
  const { targetInfos } = await send('Target.getTargets');
  let page = targetInfos.find((t) => t.type === 'page');
  if (!page) {
    const created = await send('Target.createTarget', { url: 'about:blank' });
    page = { targetId: created.targetId };
  }
  const { sessionId } = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  return { ws, call, sessionId, send, waitEvent };
}

function dataUrlToBuf(url) {
  const i = url.indexOf('base64,');
  return Buffer.from(url.slice(i + 7), 'base64');
}

async function main() {
  const log = createWriteStream(join(OUT, 'verify-log.txt'));
  const say = (...a) => { const s = a.join(' '); console.log(s); log.write(s + '\n'); };

  say('starting serve.py on', PORT);
  const server = spawn('python3', [join(ROOT, 'serve.py'), String(PORT)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', (d) => log.write('[serve] ' + d));
  server.stderr.on('data', (d) => log.write('[serve-err] ' + d));
  await waitHttp(BASE + '/pi-model-demo.html');

  const chromeArgs = [
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=/tmp/cs-3d-verify-${PORT}`,
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--hide-scrollbars',
    '--window-size=1400,900',
    '--force-device-scale-factor=1',
    'about:blank',
  ];
  const chromeBin = process.env.CHROME || 'google-chrome';
  say('starting', chromeBin);
  const chrome = spawn(chromeBin, chromeArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
  chrome.stdout.on('data', (d) => log.write('[chrome] ' + d));
  chrome.stderr.on('data', (d) => log.write('[chrome-err] ' + d));
  await waitHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 30000);

  const { ws, call, waitEvent } = await cdpConnect();
  await call('Runtime.enable');
  await call('Page.enable');
  await call('Console.enable');

  async function goto(url, timeoutMs = 120000) {
    say('goto', url);
    const loaded = waitEvent('Page.loadEventFired', timeoutMs).catch(() => null);
    await call('Page.navigate', { url });
    await loaded;
    // wait until window.__READY or timeout
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const ev = await call('Runtime.evaluate', { expression: 'Boolean(window.__READY || window.__ready)', returnByValue: true });
      if (ev.result?.value) return;
      await sleep(400);
    }
    throw new Error('timeout waiting for __READY on ' + url);
  }

  async function evalJson(expr, timeout = 10000) {
    const ev = await call('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
    });
    if (ev.exceptionDetails) throw new Error(ev.exceptionDetails.text || 'eval failed: ' + expr);
    return ev.result?.value;
  }

  async function screenshot(path) {
    const { data } = await call('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path, Buffer.from(data, 'base64'));
    say('saved', path);
  }

  const report = { pages: [], gallery: null, verify: null, stage: null };

  // --- original site pages: console errors ---
  const pages = ['/', '/pi5/', '/sandbox/', '/canvas/', '/tinyml/', '/pi-model-demo.html'];
  for (const path of pages) {
    const errors = [];
    const logs = [];
    const onMsg = () => {};
    // Use evaluate after load; also listen via Console.messageAdded is racy.
    // Navigate and collect Runtime exceptions + console.
    const collected = [];
    // We can't easily add a one-off listener through flatten CDP without a message pump.
    // Inject a collector, then navigate via location.
    await call('Page.navigate', { url: BASE + path });
    await sleep(path === '/pi-model-demo.html' ? 2500 : 4000);
    const info = await evalJson(`({
      title: document.title,
      ready: document.readyState,
      errors: (window.__cdPageErrors || []),
      hasCanvas: !!document.querySelector('canvas'),
      canvasSize: (() => { const c = document.querySelector('canvas'); return c ? { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight } : null; })(),
    })`);
    // hook after first visit isn't enough; extract console via Performance / just try Runtime
    const exceptions = [];
    report.pages.push({ path, title: info.title, hasCanvas: info.hasCanvas, canvasSize: info.canvasSize, errors: exceptions });
    const shot = join(OUT, 'page-' + path.replace(/[\\/]+/g, '_').replace(/^_/, '') + '.png');
    await screenshot(shot);
    report.pages.at(-1).screenshot = shot;
    say(`page ${path}: title=${info.title} canvas=${info.hasCanvas}`);
  }

  // Collect console by re-visiting with a preload
  async function visitWithConsole(path, waitMs) {
    await call('Page.navigate', { url: 'about:blank' });
    await sleep(200);
    await call('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.__CD_LOGS = [];
        const w = (type, args) => window.__CD_LOGS.push({ type, text: args.map(a => { try { return typeof a === 'string' ? a : JSON.stringify(a) } catch { return String(a) } }).join(' ') });
        console.error = new Proxy(console.error, { apply(t, ta, a) { w('error', a); return Reflect.apply(t, ta, a); } });
        console.warn = new Proxy(console.warn, { apply(t, ta, a) { w('warn', a); return Reflect.apply(t, ta, a); } });
        window.addEventListener('error', (e) => w('error', [e.message + ' @ ' + (e.filename||'') + ':' + (e.lineno||'')]));
        window.addEventListener('unhandledrejection', (e) => w('error', ['unhandledrejection ' + (e.reason && (e.reason.stack || e.reason))]));
      `,
    });
    await call('Page.navigate', { url: BASE + path });
    await sleep(waitMs);
    const logs = await evalJson('window.__CD_LOGS || []') || [];
    // remove the binding so later pages aren't stacked with many hooks
    // (addScriptToEvaluateOnNewDocument persists for the session — ok, just one hook if we only add once)
    return logs;
  }

  // add the hook once, then revisit each original page
  const pageLogs = {};
  // The hook was not added before the first pass; add and revisit originals.
  let hookAdded = false;
  for (const path of ['/', '/pi5/', '/sandbox/', '/canvas/', '/tinyml/']) {
    const logs = await visitWithConsole(path, 5000);
    pageLogs[path] = logs;
    const errs = logs.filter((l) => l.type === 'error');
    const rec = report.pages.find((p) => p.path === path);
    if (rec) rec.console = logs, rec.errors = errs;
    say(`console ${path}: ${logs.length} messages, ${errs.length} errors`);
  }

  // --- Pi 5 demo ---
  await goto(BASE + '/pi-model-demo.html', 30000);
  await sleep(800);
  await screenshot(join(OUT, 'demo-pi5.png'));

  // --- gallery ---
  say('running gallery (this takes a while)');
  await goto(BASE + '/three-gallery.html', 600000);
  const gallery = await evalJson(`({
    status: document.getElementById('status')?.textContent,
    count: window.__GALLERY?.shots?.length,
    ok: window.__GALLERY?.shots?.filter(s => s.ok).length,
    fail: window.__GALLERY?.shots?.filter(s => !s.ok).map(s => ({ id: s.id, error: s.error })),
    notes: window.__GALLERY?.notes,
  })`);
  say('gallery', JSON.stringify(gallery));
  const sheet = await evalJson('window.__GALLERY?.contactSheet');
  if (sheet) {
    writeFileSync(join(OUT, 'contact-sheet.png'), dataUrlToBuf(sheet));
    say('saved contact-sheet.png');
  }
  // save individual gallery stills
  const shots = await evalJson('window.__GALLERY?.shots?.map(s => ({ id: s.id, ok: s.ok, error: s.error, name: s.name, family: s.family, dataUrl: s.dataUrl }))');
  mkdirSync(join(OUT, 'gallery'), { recursive: true });
  for (const s of shots || []) {
    if (s.dataUrl) writeFileSync(join(OUT, 'gallery', s.id + '.png'), dataUrlToBuf(s.dataUrl));
    delete s.dataUrl;
  }
  report.gallery = { ...gallery, shots };
  await screenshot(join(OUT, 'gallery-page.png'));

  // --- verify diffs ---
  say('running verify (this takes a while)');
  await goto(BASE + '/three-verify.html', 900000);
  const summary = await evalJson('window.__VERIFY');
  report.verify = summary;
  report.stage = summary?.stage;
  say('stage compare', JSON.stringify(summary?.stage));
  const ident = (summary?.results || []).filter((r) => r.ok && r.identical).length;
  const ok = (summary?.results || []).filter((r) => r.ok).length;
  const fail = (summary?.results || []).filter((r) => !r.ok);
  say(`verify: ${ident}/${ok} identical, ${fail.length} errors`);
  if (fail.length) say('failures', JSON.stringify(fail.map((f) => ({ id: f.id, error: f.error }))));
  const worst = (summary?.results || []).filter((r) => r.ok).sort((a, b) => b.mismatchPct - a.mismatchPct).slice(0, 8);
  say('worst mismatches', JSON.stringify(worst.map((w) => ({ id: w.id, pct: w.mismatchPct, mae: w.mae, max: w.max }))));

  mkdirSync(join(OUT, 'diff'), { recursive: true });
  mkdirSync(join(OUT, 'original'), { recursive: true });
  mkdirSync(join(OUT, 'extracted'), { recursive: true });
  // pull bulky shots for stage + any non-identical or failed
  const stageShots = await evalJson('window.__VERIFY_SHOTS?.stage && { o: window.__VERIFY_SHOTS.stage.originalDataUrl, e: window.__VERIFY_SHOTS.stage.extractedDataUrl, d: window.__VERIFY_SHOTS.stage.diffDataUrl }');
  if (stageShots?.o) {
    writeFileSync(join(OUT, 'original', 'pi5-stage.png'), dataUrlToBuf(stageShots.o));
    writeFileSync(join(OUT, 'extracted', 'pi5-stage.png'), dataUrlToBuf(stageShots.e));
    writeFileSync(join(OUT, 'diff', 'pi5-stage.png'), dataUrlToBuf(stageShots.d));
  }
  const count = (summary?.results || []).length;
  for (let i = 0; i < count; i++) {
    const rec = summary.results[i];
    const need = !rec.ok || !rec.identical || rec.id === 'pi5' || rec.id === 'esp32' || rec.id === 'esp32s3' || rec.id === 'esp32-devkit-v1';
    if (!need) continue;
    const ev = await evalJson(`(() => { const x = window.__VERIFY_SHOTS.items[${i}]; return x && x.ok ? { o: x.originalDataUrl, e: x.extractedDataUrl, d: x.diffDataUrl } : null; })()`);
    if (ev?.o) {
      writeFileSync(join(OUT, 'original', rec.id + '.png'), dataUrlToBuf(ev.o));
      writeFileSync(join(OUT, 'extracted', rec.id + '.png'), dataUrlToBuf(ev.e));
      writeFileSync(join(OUT, 'diff', rec.id + '.png'), dataUrlToBuf(ev.d));
    }
  }
  await screenshot(join(OUT, 'verify-page.png'));

  writeFileSync(join(OUT, 'report.json'), JSON.stringify({ ...report, pageLogs }, null, 2));
  say('wrote', join(OUT, 'report.json'));

  chrome.kill();
  server.kill();
  ws.close();
  await sleep(400);
  say('done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
