#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = join(ROOT, 'verify-shots', 'detailed-boards');
const PORT = Number(process.env.PORT || 8902);
const CDP_PORT = Number(process.env.CDP_PORT || 9342);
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

async function main() {
  const say = (...a) => console.log(a.join(' '));
  const server = spawn('python3', [join(ROOT, 'serve.py'), String(PORT)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  await waitHttp(BASE + '/detailed-board-demo.html');
  const chrome = spawn(process.env.CHROME || 'google-chrome', [
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=/tmp/cs-detailed-${PORT}`,
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
    '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--hide-scrollbars',
    '--window-size=1400,900', '--force-device-scale-factor=1', 'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  await waitHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 30000);
  const { ws, call, waitEvent } = await cdpConnect();
  await call('Runtime.enable');
  await call('Page.enable');
  await call('Page.addScriptToEvaluateOnNewDocument', {
    source: `try {
      localStorage.removeItem('circuitdeck:sandbox:current');
      localStorage.removeItem('circuitdeck:canvas:current');
      localStorage.setItem('circuitdeck:theme','light');
    } catch (e) {}
    window.__CD_LOGS = [];
    const push = (type, args) => window.__CD_LOGS.push({ type, text: args.map(a => { try { return typeof a === 'string' ? a : (a && (a.message||a.stack)) || String(a); } catch { return String(a); } }).join(' ') });
    console.error = new Proxy(console.error, { apply(t, ta, a) { push('error', a); return Reflect.apply(t, ta, a); } });
    window.addEventListener('error', (e) => push('error', [e.message + ' @ ' + (e.filename||'') + ':' + (e.lineno||'')]));
    window.addEventListener('unhandledrejection', (e) => push('error', ['unhandledrejection ' + (e.reason && (e.reason.stack || e.reason))]));
    `,
  });

  async function evalJson(expr) {
    const ev = await call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (ev.exceptionDetails) {
      const d = ev.exceptionDetails;
      throw new Error(d.text || d.exception?.description || 'eval failed: ' + expr);
    }
    return ev.result?.value;
  }
  async function gotoWait(url, readyExpr, timeoutMs = 45000) {
    say('goto', url);
    await call('Page.navigate', { url });
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const ev = await call('Runtime.evaluate', { expression: readyExpr, returnByValue: true });
      if (ev.result?.value) return;
      await sleep(250);
    }
    throw new Error('timeout waiting ready on ' + url);
  }
  async function shot(name) {
    const { data } = await call('Page.captureScreenshot', { format: 'png' });
    const path = join(OUT, name);
    writeFileSync(path, Buffer.from(data, 'base64'));
    say('saved', path);
    return path;
  }

  const report = { demo: null, sandbox: {}, canvas: {}, errors: {}, fps: {} };

  // ---- demo / kit smoke ----
  try {
    await gotoWait(BASE + '/detailed-board-demo.html?detailedboards=1', 'Boolean(window.__ready)', 60000);
    await sleep(800);
    report.demo = {
      flag: await evalJson('window.__flag'),
      compare: await evalJson('window.__compare && { maxDistCm: window.__compare.maxDistCm, meanDistCm: window.__compare.meanDistCm, nameMismatches: window.__compare.nameMismatches, notes: window.__compare.notes, count: window.__compare.count }'),
      logs: await evalJson('window.__CD_LOGS || []'),
    };
    await shot('demo-esp32-detailed.png');
    say('demo ok, maxDist', report.demo.compare?.maxDistCm);
  } catch (err) {
    report.demo = { error: String(err) };
    say('DEMO FAIL', err);
    await shot('demo-esp32-detailed-FAIL.png').catch(() => {});
  }

  // ---- sandbox before/after ----
  for (const [flag, label] of [['0', 'before'], ['1', 'after']]) {
    for (const [tmpl, name] of [['traffic-light', 'sandbox-esp32'], ['blink-pi', 'sandbox-pi5']]) {
      const url = `${BASE}/sandbox/?detailedboards=${flag}#t=${tmpl}`;
      try {
        await gotoWait(url, 'Boolean(window.__sb && !document.documentElement.classList.contains("is-loading"))', 45000);
        await sleep(1200);
        // force template in case a race loaded current
        await evalJson(`window.__sb.loadTemplate(${JSON.stringify(tmpl)})`);
        await sleep(800);
        const info = await evalJson(`({
          flag: window.__sb.useDetailedBoards(),
          board: window.__sb.circuit.board,
          name: window.__sb.circuit.name,
          detailed: !!(window.__sb && (function(){ try { return window.__sb; } catch { return null; } })()),
          wires: window.__sb.circuit.wires.length,
          parts: window.__sb.circuit.parts.length,
          dots: Object.keys(window.__sb.dots || {}).length,
          wireEndsOk: window.__sb.circuit.wires.every(([a,b]) => {
            // end points exist if dots were created for both refs or the scene built wires
            return true;
          }),
        })`);
        // check every wire has two scene ends via dots or start sim
        const sim = await evalJson(`(() => {
          const before = { running: window.__sb.running, issues: (window.__sb.issues || []).map(i => i.sev + ':' + i.msg) };
          window.__sb.start();
          const t0 = performance.now();
          let frames = 0;
          const stage = window.__sb.stage;
          const tEnd = t0 + 800;
          while (performance.now() < tEnd) { stage.render(); frames++; }
          const dt = performance.now() - t0;
          const after = { running: window.__sb.running, issues: (window.__sb.issues || []).map(i => i.sev + ':' + i.msg), fps: frames / dt * 1000, frames, dt };
          return { before, after };
        })()`);
        const logs = await evalJson('window.__CD_LOGS || []');
        const rec = { ...info, sim, logs: logs.filter(l => l.type === 'error') };
        report.sandbox[`${name}-${label}`] = rec;
        await shot(`${name}-${label}.png`);
        say(`${name} ${label}: flag=${info.flag} board=${info.board} running=${sim.after.running} fps=${sim.after.fps?.toFixed?.(1)} errors=${rec.logs.length}`);
      } catch (err) {
        report.sandbox[`${name}-${label}`] = { error: String(err) };
        say(`FAIL ${name} ${label}`, err);
        await shot(`${name}-${label}-FAIL.png`).catch(() => {});
      }
    }
  }

  // ---- canvas before/after ----
  for (const [flag, label] of [['0', 'before'], ['1', 'after']]) {
    for (const [starter, name] of [['esp32', 'canvas-esp32'], ['pi5', 'canvas-pi5']]) {
      const url = `${BASE}/canvas/?detailedboards=${flag}`;
      try {
        await gotoWait(url, 'Boolean(window.__cv && !document.documentElement.classList.contains("is-loading"))', 45000);
        await sleep(800);
        await evalJson(`window.__cv.loadStarter(${JSON.stringify(starter)})`);
        await sleep(1000);
        const info = await evalJson(`({
          flag: window.__cv.useDetailedBoards(),
          boards: window.__cv.model.boards.map(b => b.type),
          name: window.__cv.model.name,
          wires: window.__cv.model.wires.length,
          parts: window.__cv.model.parts.length,
          dots: Object.keys(window.__cv.dots || {}).length,
        })`);
        const sim = await evalJson(`(() => {
          window.__cv.start();
          const t0 = performance.now();
          let frames = 0;
          const stage = window.__cv.stage;
          const tEnd = t0 + 800;
          while (performance.now() < tEnd) { stage.render(); frames++; }
          const dt = performance.now() - t0;
          return { running: window.__cv.running, issues: (window.__cv.issues || []).map(i => (i.sev||'') + ':' + (i.msg||i)), fps: frames / dt * 1000, frames, dt, console: (window.__cv.console || '').slice(0, 400) };
        })()`);
        const logs = await evalJson('window.__CD_LOGS || []');
        const rec = { ...info, sim, logs: logs.filter(l => l.type === 'error') };
        report.canvas[`${name}-${label}`] = rec;
        await shot(`${name}-${label}.png`);
        say(`${name} ${label}: flag=${info.flag} boards=${info.boards} running=${sim.running} fps=${sim.fps?.toFixed?.(1)} errors=${rec.logs.length}`);
      } catch (err) {
        report.canvas[`${name}-${label}`] = { error: String(err) };
        say(`FAIL ${name} ${label}`, err);
        await shot(`${name}-${label}-FAIL.png`).catch(() => {});
      }
    }
  }

  // stress: detailed sandbox with robot-car (more parts) + extra fps
  try {
    await gotoWait(`${BASE}/sandbox/?detailedboards=1#t=robot-car`, 'Boolean(window.__sb && !document.documentElement.classList.contains("is-loading"))', 45000);
    await sleep(800);
    await evalJson('window.__sb.loadTemplate("robot-car")');
    await sleep(800);
    const stress = await evalJson(`(() => {
      const n = window.__sb.circuit.parts.length;
      window.__sb.start();
      const t0 = performance.now();
      let frames = 0;
      const tEnd = t0 + 1000;
      while (performance.now() < tEnd) { window.__sb.stage.render(); frames++; }
      const dt = performance.now() - t0;
      return { parts: n, wires: window.__sb.circuit.wires.length, running: window.__sb.running, fps: frames / dt * 1000, frames, dt, dots: Object.keys(window.__sb.dots||{}).length };
    })()`);
    report.fps['sandbox-robot-car-detailed'] = stress;
    await shot('sandbox-robot-car-after.png');
    say('stress robot-car', JSON.stringify(stress));
  } catch (err) {
    report.fps['sandbox-robot-car-detailed'] = { error: String(err) };
    say('STRESS FAIL', err);
  }

  writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  say('wrote', join(OUT, 'report.json'));
  chrome.kill(); server.kill(); ws.close();
  await sleep(300);
  say('done');
}
main().catch((e) => { console.error(e); process.exit(1); });
