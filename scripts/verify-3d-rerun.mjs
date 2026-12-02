#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = join(ROOT, 'verify-shots');
const PORT = Number(process.env.PORT || 8895);
const CDP_PORT = Number(process.env.CDP_PORT || 9335);
const BASE = `http://127.0.0.1:${PORT}`;
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function waitHttp(url, timeout = 20000) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(url, (res) => { res.resume(); resolve(res.statusCode); });
      req.on('error', () => Date.now() - t0 > timeout ? reject(new Error('timeout ' + url)) : setTimeout(tick, 150));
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
  const eventWaiters = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id != null && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else resolve(msg.result);
      return;
    }
    if (msg.method && eventWaiters.has(msg.method)) {
      const list = eventWaiters.get(msg.method);
      eventWaiters.delete(msg.method);
      for (const fn of list) fn(msg.params);
    }
  });
  function send(method, params, sessionId) {
    const id = ++next;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      const payload = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      ws.send(JSON.stringify(payload));
    });
  }
  function waitEvent(method, timeout = 30000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout event ' + method)), timeout);
      const list = eventWaiters.get(method) || [];
      list.push((params) => { clearTimeout(timer); resolve(params); });
      eventWaiters.set(method, list);
    });
  }
  const { targetInfos } = await send('Target.getTargets');
  let page = targetInfos.find((t) => t.type === 'page');
  if (!page) page = { targetId: (await send('Target.createTarget', { url: 'about:blank' })).targetId };
  const { sessionId } = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  return { ws, call, waitEvent };
}
function dataUrlToBuf(url) { return Buffer.from(url.slice(url.indexOf('base64,') + 7), 'base64'); }

async function main() {
  const say = (...a) => console.log(a.join(' '));
  const server = spawn('python3', [join(ROOT, 'serve.py'), String(PORT)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  await waitHttp(BASE + '/three-gallery.html');
  const chrome = spawn(process.env.CHROME || 'google-chrome', [
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=/tmp/cs-3d-verify2-${PORT}`,
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
    '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--hide-scrollbars',
    '--window-size=1400,900', '--force-device-scale-factor=1', 'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  await waitHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 30000);
  const { ws, call, waitEvent } = await cdpConnect();
  await call('Runtime.enable');
  await call('Page.enable');

  async function evalJson(expr) {
    const ev = await call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (ev.exceptionDetails) throw new Error(ev.exceptionDetails.text || 'eval failed');
    return ev.result?.value;
  }
  async function goto(url, timeoutMs = 600000) {
    say('goto', url);
    const loaded = waitEvent('Page.loadEventFired', timeoutMs).catch(() => null);
    await call('Page.navigate', { url });
    await loaded;
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const ev = await call('Runtime.evaluate', { expression: 'Boolean(window.__READY || window.__ready)', returnByValue: true });
      if (ev.result?.value) return;
      await sleep(400);
    }
    throw new Error('timeout ' + url);
  }

  // ---- clean console check: hook once ----
  await call('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__CD_LOGS = [];
      const __cdPush = (type, args) => {
        window.__CD_LOGS.push({ type, text: args.map(a => { try { return typeof a === 'string' ? a : (a && a.message) || JSON.stringify(a); } catch { return String(a); } }).join(' ') });
      };
      console.error = new Proxy(console.error, { apply(t, ta, a) { __cdPush('error', a); return Reflect.apply(t, ta, a); } });
      console.warn = new Proxy(console.warn, { apply(t, ta, a) { __cdPush('warn', a); return Reflect.apply(t, ta, a); } });
      window.addEventListener('error', (e) => __cdPush('error', [e.message + ' @ ' + (e.filename||'') + ':' + (e.lineno||'')]));
      window.addEventListener('unhandledrejection', (e) => __cdPush('error', ['unhandledrejection ' + (e.reason && (e.reason.stack || e.reason))]));
    `,
  });
  const pageLogs = {};
  for (const path of ['/', '/pi5/', '/sandbox/', '/canvas/', '/tinyml/']) {
    await call('Page.navigate', { url: BASE + path });
    await sleep(5000);
    const logs = await evalJson('window.__CD_LOGS || []') || [];
    pageLogs[path] = logs;
    say(`console ${path}: ${logs.length} msgs, ${logs.filter(l=>l.type==='error').length} errors`);
    if (logs.length) say('  ', JSON.stringify(logs));
  }

  // ---- full gallery ----
  await goto(BASE + '/three-gallery.html', 600000);
  const gallery = await evalJson(`({
    status: document.getElementById('status')?.textContent,
    count: window.__GALLERY?.shots?.length,
    ok: window.__GALLERY?.shots?.filter(s => s.ok).length,
    fail: window.__GALLERY?.shots?.filter(s => !s.ok).map(s => ({ id: s.id, error: s.error })),
    notes: window.__GALLERY?.notes,
  })`);
  say('gallery', JSON.stringify({ status: gallery.status, count: gallery.count, ok: gallery.ok, fail: (gallery.fail||[]).length }));
  if (gallery.fail?.length) say('gallery fails', JSON.stringify(gallery.fail.slice(0, 8)));
  const sheet = await evalJson('window.__GALLERY?.contactSheet');
  if (sheet) writeFileSync(join(OUT, 'contact-sheet.png'), dataUrlToBuf(sheet));
  const shots = await evalJson('window.__GALLERY?.shots?.map(s => ({ id: s.id, ok: s.ok, error: s.error, name: s.name, family: s.family, dataUrl: s.dataUrl }))');
  mkdirSync(join(OUT, 'gallery'), { recursive: true });
  for (const s of shots || []) {
    if (s.dataUrl) writeFileSync(join(OUT, 'gallery', s.id + '.png'), dataUrlToBuf(s.dataUrl));
    delete s.dataUrl;
  }
  const { data } = await call('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, 'gallery-page.png'), Buffer.from(data, 'base64'));

  // ---- verify esp32-track only (core already identical) ----
  await goto(BASE + '/three-verify.html?family=esp32-track', 900000);
  const summary = await evalJson('window.__VERIFY');
  const ident = (summary?.results || []).filter((r) => r.ok && r.identical).length;
  const ok = (summary?.results || []).filter((r) => r.ok).length;
  const fail = (summary?.results || []).filter((r) => !r.ok);
  say(`verify esp32-track: ${ident}/${ok} identical, ${fail.length} errors`);
  if (fail.length) say('failures', JSON.stringify(fail.map((f) => ({ id: f.id, error: (f.error||'').slice(0, 200) }))));
  const worst = (summary?.results || []).filter((r) => r.ok && !r.identical).sort((a, b) => b.mismatchPct - a.mismatchPct).slice(0, 10);
  say('non-identical', JSON.stringify(worst.map((w) => ({ id: w.id, pct: w.mismatchPct, mae: w.mae, max: w.max }))));

  mkdirSync(join(OUT, 'diff'), { recursive: true });
  mkdirSync(join(OUT, 'original'), { recursive: true });
  mkdirSync(join(OUT, 'extracted'), { recursive: true });
  const count = (summary?.results || []).length;
  for (let i = 0; i < count; i++) {
    const rec = summary.results[i];
    const need = !rec.ok || !rec.identical || rec.id === 'esp32-devkit-v1' || rec.id === 'esp32-led';
    if (!need) continue;
    const ev = await evalJson(`(() => { const x = window.__VERIFY_SHOTS.items[${i}]; return x && x.ok ? { o: x.originalDataUrl, e: x.extractedDataUrl, d: x.diffDataUrl } : null; })()`);
    if (ev?.o) {
      writeFileSync(join(OUT, 'original', rec.id + '.png'), dataUrlToBuf(ev.o));
      writeFileSync(join(OUT, 'extracted', rec.id + '.png'), dataUrlToBuf(ev.e));
      writeFileSync(join(OUT, 'diff', rec.id + '.png'), dataUrlToBuf(ev.d));
    }
  }

  // merge report
  let prev = {};
  const reportPath = join(OUT, 'report.json');
  if (existsSync(reportPath)) prev = JSON.parse(readFileSync(reportPath, 'utf8'));
  const merged = {
    ...prev,
    pageLogs,
    gallery: { ...gallery, shots },
    verifyEsp32Track: summary,
    consoleClean: Object.fromEntries(Object.entries(pageLogs).map(([k, v]) => [k, v.filter(x => x.type === 'error')])),
  };
  writeFileSync(reportPath, JSON.stringify(merged, null, 2));
  say('wrote report');
  chrome.kill(); server.kill(); ws.close();
  await sleep(300);
  say('done');
}
main().catch((e) => { console.error(e); process.exit(1); });
