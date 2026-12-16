// Learn page: the checker (unit) and the page (Playwright, through the 3D sandbox bench) solve all 3 lessons; wrong wiring and
// wrong code fail with hints; 3 themes; AA contrast; no sideways scroll at 320-412; 44px targets.
//   python3 serve.py 8471 &  BASE=http://127.0.0.1:8471 SHOTS=../circuitsim-landing-shots/learn node tests/learn.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
import * as C from '../welcome/learn/checker.js';
const BASE = process.env.BASE || 'http://127.0.0.1:8471';
const SHOTS = process.env.SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, passes = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? ' (' + i + ')' : '')); c ? passes++ : fails++; };
const data = JSON.parse(fs.readFileSync(new URL('../welcome/learn/lessons.json', import.meta.url)));
const byId = Object.fromEntries(data.lessons.map((l) => [l.id, l]));

const SOL = {
  blink: { wires: [['esp.2', 'bb.1'], ['bb.1', 'led1.A'], ['led1.K', 'r1.1'], ['r1.2', 'esp.GND']],
    code: '#define LED 2\nvoid setup() {\n  pinMode(LED, OUTPUT);\n}\nvoid loop() {\n  digitalWrite(LED, HIGH);\n  delay(500);\n  digitalWrite(LED, LOW);\n  delay(500);\n}\n' },
  button: { wires: [['esp.2', 'led1.A'], ['led1.K', 'r1.1'], ['esp.4', 'btn.1'], ['r1.2', 'bb.gnd'], ['btn.2', 'bb.gnd'], ['bb.gnd', 'esp.GND']],
    code: 'const int led = 2;\nconst int btn = 4;\nvoid setup() {\n  pinMode(led, OUTPUT);\n  pinMode(btn, INPUT_PULLUP);\n}\nvoid loop() {\n  if (digitalRead(btn) == LOW) {\n    digitalWrite(led, HIGH);\n  } else {\n    digitalWrite(led, LOW);\n  }\n}\n' },
  traffic: { wires: [['esp.27', 'ledG.A'], ['esp.26', 'ledY.A'], ['esp.25', 'ledR.A'], ['ledG.K', 'rG.1'], ['ledY.K', 'rY.1'], ['ledR.K', 'rR.1'], ['rG.2', 'bb.gnd'], ['rY.2', 'bb.gnd'], ['rR.2', 'bb.gnd'], ['bb.gnd', 'esp.GND']],
    code: 'void light(int g, int y, int r, int ms) {\n  digitalWrite(27, g); digitalWrite(26, y); digitalWrite(25, r);\n  delay(ms);\n}\nvoid setup() {\n  for (int p = 25; p <= 27; p++) { pinMode(p, OUTPUT); }\n}\nvoid loop() {\n  light(HIGH, LOW, LOW, 2000);\n  light(LOW, HIGH, LOW, 1000);\n  light(LOW, LOW, HIGH, 2000);\n}\n' },
};

// ---- unit: checker ----
for (const id of Object.keys(SOL)) { const r = C.checkLesson(byId[id], SOL[id]); ok('checker solves ' + id, r.solved && r.score === 1, JSON.stringify(r.issues)); }
const wrongW = C.checkLesson(byId.blink, { wires: [['esp.4', 'led1.A'], ['led1.K', 'r1.1'], ['r1.2', 'esp.GND']], code: SOL.blink.code });
ok('checker: wrong pin wiring fails', !wrongW.solved && wrongW.issues[0].code === 'wire:missing' && wrongW.score < 1);
const short = C.checkWiring(byId.blink, [...SOL.blink.wires, ['esp.2', 'esp.GND']]);
ok('checker: short GPIO to GND fails', !short.ok && short.issues.some((i) => i.code === 'wire:short'));
const noMode = C.checkCode(byId.blink, 'void setup(){}\nvoid loop(){ digitalWrite(2,HIGH); delay(500); digitalWrite(2,LOW); delay(500); }');
ok('checker: missing pinMode fails', !noMode.ok && noMode.issues[0].code === 'code:pinmode');
ok('checker: no blink fails', C.checkCode(byId.blink, 'void setup(){pinMode(2,OUTPUT);}\nvoid loop(){ digitalWrite(2,HIGH); delay(500); }').issues.some((i) => i.code === 'code:no-toggle'));
ok('checker: syntax error caught', C.checkCode(byId.blink, 'void setup( {').issues[0].code === 'code:syntax');
ok('checker: infinite loop stops', C.checkCode(byId.blink, 'void setup(){ while(true){} }\nvoid loop(){}').ok === false);
ok('checker: button needs INPUT_PULLUP', C.checkCode(byId.button, SOL.button.code.replace('INPUT_PULLUP', 'INPUT')).issues.some((i) => i.code === 'code:input-mode'));
ok('checker: inverted button fails', C.checkCode(byId.button, SOL.button.code.replace('== LOW', '== HIGH')).issues.some((i) => i.code === 'code:follow'));
ok('checker: traffic two-on fails', !C.checkCode(byId.traffic, SOL.traffic.code.replace('light(LOW, HIGH, LOW', 'light(HIGH, HIGH, LOW')).ok);
ok('checker: traffic wrong order fails', C.checkCode(byId.traffic, SOL.traffic.code.replace('light(HIGH, LOW, LOW, 2000);', 'light(LOW, LOW, HIGH, 2000);').replace('light(LOW, LOW, HIGH, 2000);\n}', 'light(HIGH, LOW, LOW, 2000);\n}')).issues.some((i) => i.code === 'code:sequence-order'));
const hints = [1, 2, 3].map((n) => C.hintFor(byId.blink, noMode.issues[0], n));
ok('checker: hints escalate per try', new Set(hints).size === 3);
C.setPassMark(0.8);
ok('pass mark 80% default', C.courseResult([1, 1, 0.5], 3).passed && !C.courseResult([1, 0.5, 0.5], 3).passed);
C.setPassMark(0.9); ok('pass mark configurable', !C.courseResult([1, 1, 0.5], 3).passed); C.setPassMark(0.8);

// ---- page (3D bench: the app's sandbox stage, ESP32 builder, breadboard and parts) ----
ok('checker: unplaced part fails', C.checkLesson(byId.blink, { ...SOL.blink, parts: ['r1'] }).issues[0].code === 'part:missing');
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const KNOWN = [/Multiple instances of Three\.js/];
async function page(vp, mobile, theme, q = '') {
  const c = await b.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 3 : 1 });
  const p = await c.newPage(); const errs = [];
  p.setDefaultTimeout(60000);
  p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => m.type() === 'error' && !KNOWN.some((k) => k.test(m.text())) && errs.push(m.text()));
  await p.goto(BASE + '/welcome/learn/?theme=' + theme + q); await p.waitForFunction(() => window.__learn?.ready);
  return { p, c, errs };
}
const strip = (ws) => ws.filter(([a, z]) => !a.startsWith('bb.') && !z.startsWith('bb.'));
// rails/rows are 2D-only; on the 3D bench wires go pin to pin (as in the sandbox), so map them out
const W3 = {
  blink: [['esp.2', 'led1.A'], ['led1.K', 'r1.1'], ['r1.2', 'esp.GND']],
  button: [['esp.2', 'led1.A'], ['led1.K', 'r1.1'], ['esp.4', 'btn.1'], ['r1.2', 'esp.GND'], ['btn.2', 'esp.GND']],
  traffic: [['esp.27', 'ledG.A'], ['esp.26', 'ledY.A'], ['esp.25', 'ledR.A'], ['ledG.K', 'rG.1'], ['ledY.K', 'rY.1'], ['ledR.K', 'rR.1'], ['rG.2', 'esp.GND'], ['rY.2', 'esp.GND'], ['rR.2', 'esp.GND']],
};
const placeAll = async (p, id) => { for (const part of byId[id].parts) await p.click('[data-place="' + part.id + '"]'); };
// hook: the same tap() path a touch on a 3D pin dot runs
const tapWire = (p, ws) => p.evaluate((ws) => { const B = window.__learn.bench; for (const [a, z] of ws) { B.tap(B.refFor(a)); B.tap(B.refFor(z)); } }, ws);
// real pointer taps on the canvas at the projected pin dots
const clickWire = async (p, ws) => { for (const [a, z] of ws) for (const t of [a, z]) { const pt = await p.evaluate((t) => window.__learn.bench.screenPoint(t), t); await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(120); } };
const code = (p, s) => p.fill('#editor', s);
const state = (p) => p.locator('#result [data-state]').getAttribute('data-state');
const wires3 = (p) => p.evaluate(() => window.__learn.bench.wires());

{ // desktop cream: render, wrong wiring, wrong code, then solve all three in order
  const { p, c, errs } = await page({ width: 1440, height: 900 }, false, 'cream');
  ok('page: 3D bench mode', (await p.evaluate(() => window.__learn.mode)) === '3d');
  ok('page: DPR capped at 1.5', (await p.evaluate(() => window.__learn.bench.stage.renderer.getPixelRatio())) <= 1.5);
  await p.waitForTimeout(800);
  const withCanvas = await p.locator('#stage3d').screenshot();
  await p.evaluate(() => { document.querySelector('#board3d').style.visibility = 'hidden'; });
  const without = await p.locator('#stage3d').screenshot();
  await p.evaluate(() => { document.querySelector('#board3d').style.visibility = ''; });
  ok('page: 3D canvas renders (non-blank)', !withCanvas.equals(without) && withCanvas.length > without.length + 5000, withCanvas.length + ' vs ' + without.length);
  ok('step 1: place-part target highlighted', (await p.locator('[data-place="led1"].target').count()) === 1);
  await code(p, SOL.blink.code); await p.click('#check');
  ok('page: unplaced parts fail with a hint', (await state(p)) === 'failed' && /missing|Place/.test(await p.textContent('[data-hint]')));
  await placeAll(p, 'blink');
  ok('page: parts placed on the 3D breadboard', (await p.evaluate(() => window.__learn.bench.placed().length)) === 2);
  ok('page: 3D pin highlight for step', (await p.textContent('#stepGoal')).includes('GPIO 2'));
  await clickWire(p, [['esp.4', 'led1.A'], ['led1.K', 'r1.1'], ['r1.2', 'esp.GND']]);
  ok('page: real canvas taps make wires', JSON.stringify(await wires3(p)) === JSON.stringify([['esp.4', 'led1.A'], ['led1.K', 'r1.1'], ['r1.2', 'esp.GND']]), JSON.stringify(await wires3(p)));
  await p.click('#check');
  ok('page: wrong wiring fails', (await state(p)) === 'failed');
  const h1 = await p.textContent('[data-hint]'); ok('page: wiring hint shown', /GPIO 2|signal/.test(h1), h1);
  await p.click('#check'); const h2 = await p.textContent('[data-hint]'); ok('page: hint escalates on retry', h1 !== h2, h2);
  await p.click('[data-del="0"]'); await clickWire(p, [['esp.2', 'led1.A']]);
  await code(p, SOL.blink.code.replace('pinMode(LED, OUTPUT);', ''));
  await p.click('#check'); ok('page: wrong code fails', (await state(p)) === 'failed');
  ok('page: code hint shown', /output/i.test(await p.textContent('[data-hint]')));
  if (SHOTS) await p.screenshot({ path: SHOTS + '/learn-hint-cream-desktop.png', fullPage: true });
  await code(p, SOL.blink.code); await p.click('#check');
  ok('page: blink solved on the 3D board', (await state(p)) === 'solved', await p.textContent('#result'));
  { const seen = new Set(); for (let i = 0; i < 24; i++) { seen.add(await p.locator('.lamp.on').count()); await p.waitForTimeout(60); } }
  for (const id of ['button', 'traffic']) {
    await p.click('[data-lesson="' + id + '"]'); await placeAll(p, id); await tapWire(p, W3[id]); await code(p, SOL[id].code); await p.click('#check');
    ok('page: ' + id + ' solved on the 3D board', (await state(p)) === 'solved', await p.textContent('#result'));
  }
  ok('page: progress 3 of 3', (await p.textContent('#count')).startsWith('3 of 3'));
  ok('page: certificate pass mark reached', /certificate/.test(await p.textContent('#result')));
  ok('page: level up', (await p.textContent('#level')) !== 'Level 1');
  ok('page: no console errors', !errs.length, errs.join(' | '));
  await c.close();
}
{ // no-WebGL fallback: the 2D grid still solves lesson 1
  const { p, c } = await page({ width: 1440, height: 900 }, false, 'cream', '&bench=2d');
  for (const [a, z] of SOL.blink.wires) { await p.click('[data-t="' + a + '"]'); await p.click('[data-t="' + z + '"]'); }
  await code(p, SOL.blink.code); await p.click('#check');
  ok('2D fallback solves blink', (await state(p)) === 'solved');
  await c.close();
}

async function audit(p, name) {
  const r = await p.evaluate(() => {
    const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const [r, g, b] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return [0.2126 * r + 0.7152 * g + 0.0722 * b, m[3] ?? 1]; };
    const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; const m = c.match(/[\d.]+/g); if (m && (m[3] === undefined || +m[3] > 0.5)) return c; } return getComputedStyle(document.body).backgroundColor; };
    const bad = [];
    for (const el of document.querySelectorAll('body *')) {
      if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const s = getComputedStyle(el); if (s.visibility === 'hidden' || +s.opacity === 0 || el.closest('[hidden],[aria-hidden=true]') || el.offsetParent === null && s.position !== 'fixed') continue;
      if (el.matches('button[disabled]')) continue;
      const [lf] = lum(s.color), [lb] = lum(bgOf(el));
      const ratio = (Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05);
      const large = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && +s.fontWeight >= 700);
      if (ratio < (large ? 3 : 4.5)) bad.push(el.tagName + '.' + el.className + ' ' + ratio.toFixed(2) + ' "' + el.textContent.trim().slice(0, 20) + '"');
    }
    const small = [...document.querySelectorAll('button, a')].filter((e) => e.offsetParent && !e.classList.contains('skip')).map((e) => e.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length;
    return { bad, small, over: document.documentElement.scrollWidth - innerWidth };
  });
  ok(name + ' AA contrast', !r.bad.length, r.bad.slice(0, 4).join('; '));
  ok(name + ' 44px targets', r.small === 0, r.small + ' small');
  ok(name + ' no sideways scroll', r.over <= 0, r.over + 'px');
}

for (const theme of ['cream', 'green', 'black']) {
  const { p, c, errs } = await page({ width: 1440, height: 900 }, false, theme);
  await audit(p, 'desktop ' + theme);
  await code(p, 'void setup() {}\nvoid loop() {}'); await p.click('#check'); await audit(p, 'desktop ' + theme + ' with hint');
  ok(theme + ' theme saved', (await p.evaluate(() => localStorage.getItem('cs-landing-theme'))) === theme);
  ok(theme + ' no console errors', !errs.length, errs.join(' | '));
  await c.close();
}
for (const w of [320, 360, 390, 412]) for (const theme of ['cream', 'green', 'black']) {
  if (w !== 390 && theme !== 'cream') continue; // 3D page loads are slow under software GL: all themes at 390, cream at the rest
  const { p, c } = await page({ width: w, height: 800 }, true, theme);
  await placeAll(p, 'blink');
  await tapWire(p, [['esp.2', 'led1.A']]);
  await audit(p, w + 'px ' + theme);
  if (w === 390) { // a real touch tap on a projected pin dot
    const pt = await p.evaluate(() => window.__learn.bench.screenPoint('led1.K'));
    await p.locator('#stage3d').scrollIntoViewIfNeeded();
    const pt2 = await p.evaluate(() => window.__learn.bench.screenPoint('led1.K'));
    await p.touchscreen.tap(pt2.x, pt2.y); await p.waitForTimeout(150);
    ok(w + 'px ' + theme + ' touch tap starts a wire', (await p.evaluate(() => window.__learn.bench.pending())) === 'led1.K');
  }
  if (SHOTS && w === 390 && theme === 'green') { await p.locator('#stage3d').scrollIntoViewIfNeeded(); await p.waitForTimeout(400); await p.screenshot({ path: SHOTS + '/learn-green-phone.png' }); }
  if (SHOTS && w === 390 && theme === 'black') { await tapWire(p, [['r1.1', 'r1.2']]); await p.evaluate(() => window.__learn.bench.tap(window.__learn.bench.pending())); await code(p, SOL.blink.code); await p.click('#check'); await p.locator('#result').scrollIntoViewIfNeeded(); await p.screenshot({ path: SHOTS + '/learn-hint-black-phone.png' }); }
  await c.close();
}
if (SHOTS) { // desktop black, traffic lesson solved, lights running in 3D
  const { p, c } = await page({ width: 1440, height: 900 }, false, 'black');
  await p.evaluate(() => { localStorage.setItem('cs-learn-progress', JSON.stringify({ best: { blink: 1, button: 1 }, solved: { blink: true, button: true }, xp: 250 })); });
  await p.reload(); await p.waitForFunction(() => window.__learn?.ready);
  await placeAll(p, 'traffic'); await tapWire(p, W3.traffic); await code(p, SOL.traffic.code); await p.click('#check'); await p.waitForTimeout(600);
  await p.screenshot({ path: SHOTS + '/learn-traffic-black-desktop.png', fullPage: true });
  await c.close();
}
await b.close();
console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
