// Learn pages in a real browser (Playwright + Chrome, swiftshader WebGL): the 3D boards render, an ESP32 lesson and a Pi 5
// lesson are solved by tapping pin dots on the canvas, Show the code (no auto-fill), code hints, paintbrush menu, final test
// pass/fail + Retry, certificate (name prefill, PDF, intermediate unlock), verify page, AA contrast, 44px targets, no overflow.
//   python3 serve.py 8472 &  BASE=http://127.0.0.1:8472 SHOTS=/workspace/circuitsim-landing-shots/learn node tests/learn.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8472', SHOTS = process.env.SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const ANS = JSON.parse(fs.readFileSync(new URL('./learn-answers.json', import.meta.url)));
let fails = 0, passes = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? ' (' + i + ')' : '')); c ? passes++ : fails++; };
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
async function newPage(w, h, init) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 500, acceptDownloads: true });
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
  return p;
}
const ready = (p, k = '__learn') => p.waitForFunction((k) => window[k]?.ready, k, { timeout: 60000 }).catch((e) => { console.log('READY TIMEOUT', p.url(), errors.slice(-3).join(' | ')); throw e; });
const nonBlank = async (p) => { await p.waitForTimeout(1500); const buf = await p.locator('#board3d').screenshot(); return buf.length > 15000 ? 10 : 0; };
// solve the open lesson: place parts by their buttons, wire by real taps on the pin dots, type the blanks
async function solve(p, id, { taps = true } = {}) {
  const a = ANS[id];
  for (const b of await p.$$('[data-place]')) await b.click();
  await p.waitForTimeout(300);
  for (const [x, y] of a.wires) for (const term of [x, y]) {
    if (taps) { await p.evaluate(() => document.querySelector('#board3d').scrollIntoView({ block: 'center' })); await p.waitForTimeout(80); const pt = await p.evaluate((t) => window.__learn.bench.screenPoint(t), term); if (pt) await p.mouse.click(pt.x, pt.y); else await p.evaluate((t) => window.__learn.bench.tap(window.__learn.bench.refFor(t)), term); }
    else await p.evaluate((t) => window.__learn.bench.tap(window.__learn.bench.refFor(t)), term);
    await p.waitForTimeout(40);
  }
  const ins = await p.$$('#code input');
  for (let i = 0; i < ins.length; i++) await ins[i].fill(String(a.values[i]));
}
const wiresMatch = async (p, id) => { const got = await p.evaluate(() => window.__learn.bench.wires().map((w) => w.slice().sort().join('~'))); return ANS[id].wires.every((w) => got.includes(w.slice().sort().join('~'))); };

// ---- ESP32 lesson 1 by taps
let p = await newPage(1440, 1000);
await p.goto(BASE + '/welcome/learn/?board=esp32'); await ready(p);
ok('esp32: 3D board renders', (await nonBlank(p)) > 3);
ok('esp32: lesson list has 3 levels', (await p.$$eval('#lessonGroups h3', (h) => h.map((x) => x.textContent))).join() === 'Beginner 1,Beginner 2,Beginner 3');
ok('esp32: 20 lessons listed, later ones locked', (await p.$$('#lessonGroups button')).length === 20 && (await p.$$('#lessonGroups button[disabled]')).length === 19);
await p.click('#check'); ok('esp32: empty attempt gives a hint, not solved', /Hint 1/.test(await p.textContent('#result')));
await p.click('#codeHint'); const h1 = await p.textContent('#result'); await p.click('#codeHint'); const h2 = await p.textContent('#result'); await p.click('#codeHint'); const h3 = await p.textContent('#result');
ok('esp32: code hints escalate gently (3 steps)', /hint 1 of 3/.test(h1) && /hint 2 of 3/.test(h2) && /should be 2/.test(h3));
ok('esp32: code hints never fill blanks', (await p.$$eval('#code input', (i) => i.map((x) => x.value).join(''))) === '');
await p.click('#showCode');
const rev = await p.$$eval('#reveal li', (l) => l.map((x) => [x.querySelector('code').textContent, x.querySelector('span').textContent]));
ok('esp32: Show the code lists every line with an explanation', rev.length >= 6 && rev.every(([c, e]) => c && e.length > 8) && rev.some(([c, e]) => /digitalWrite/.test(c) && /HIGH: on/.test(e)), rev.length);
ok('esp32: Show the code does not auto-fill', (await p.$$eval('#code input', (i) => i.map((x) => x.value).join(''))) === '' && (await p.getAttribute('#showCode', 'aria-expanded')) === 'true');
await solve(p, 'blink');
ok('esp32: taps made the right wires', await wiresMatch(p, 'blink'));
await p.click('#check'); await p.waitForTimeout(200);
const res1 = await p.textContent('#result');
ok('esp32: lesson solved at 100% after peeking (XP docked 30%)', /Solved! 100%/.test(res1) && /\+35 XP/.test(res1), res1.slice(0, 90));
const prog = await p.evaluate(() => JSON.parse(localStorage.getItem('cs-learn-progress')));
ok('progress v2 shape exact', prog.version === 2 && prog.passMark === 0.8 && prog.boards.esp32.done === 1 && prog.boards.esp32.lessons.blink.solved === true && prog.boards.esp32.total === 20 && 'certificate' in prog.boards.pi5 && JSON.stringify(Object.keys(prog.boards.esp32.test)) === '["attempts","best","last","passed","weak"]');
// paintbrush menu
await p.click('#paintBtn');
ok('paintbrush: menu opens (aria-expanded, 3 radios)', (await p.getAttribute('#paintBtn', 'aria-expanded')) === 'true' && (await p.$$('[role=menuitemradio]')).length === 3 && (await p.getAttribute('#paintBtn', 'aria-label')) === 'Change theme');
const bb = await p.$eval('#paintBtn', (b) => { const r = b.getBoundingClientRect(); return [r.width, r.height]; });
ok('paintbrush: 44px button', bb[0] >= 44 && bb[1] >= 44, bb.join('x'));
if (SHOTS) await p.screenshot({ path: SHOTS + '/paintbrush-menu.png', clip: { x: 0, y: 0, width: 1440, height: 420 } });
await p.keyboard.press('Escape'); ok('paintbrush: Escape closes', await p.$eval('#paintMenu', (m) => m.hidden));
await p.click('#paintBtn'); await p.click('[data-set-theme=green]');
ok('paintbrush: picks PCB green, saved', (await p.evaluate(() => document.documentElement.dataset.theme + localStorage.getItem('cs-landing-theme'))) === 'greengreen');
await p.goto(BASE + '/welcome/learn/?board=esp32&theme=cream'); await ready(p);
ok('theme: legacy ?theme=cream maps to main', (await p.evaluate(() => document.documentElement.dataset.theme)) === 'main');
await p.context().close();

// ---- Pi 5 lesson 1 by taps
p = await newPage(1440, 1000);
await p.goto(BASE + '/welcome/learn/?board=pi5'); await ready(p);
ok('pi5: 3D Pi 5 board renders', (await nonBlank(p)) > 3 && (await p.evaluate(() => window.__learn.bench.board())) === 'pi5');
ok('pi5: board switch shows Pi 5', /Raspberry Pi 5/.test(await p.textContent('h1')) && (await p.getAttribute('[data-board-link=pi5]', 'aria-current')) === 'page');
await solve(p, 'pi-blink');
ok('pi5: taps on the header pins made the right wires', await wiresMatch(p, 'pi-blink'));
await p.click('#check'); await p.waitForTimeout(200);
ok('pi5: Python lesson solved at 100%', /Solved! 100%/.test(await p.textContent('#result')));
await p.click('[data-go="1"]'); await p.waitForTimeout(300);
await solve(p, 'pi-blink-fast', { taps: false });
if (SHOTS) await p.screenshot({ path: SHOTS + '/pi5-lesson.png', fullPage: false });
await p.click('#showCode'); await p.waitForTimeout(100);
const py = await p.$$eval('#reveal li span', (s) => s.map((x) => x.textContent).join('|'));
ok('pi5: Python explanations', /gpiozero/.test(py) && /Wait 0\.\d+ seconds/.test(py));
if (SHOTS) { await p.$eval('#reveal', (e) => e.scrollIntoView({ block: 'center' })); await p.screenshot({ path: SHOTS + '/show-the-code.png' }); }
await p.context().close();

// ---- final test: locked, fail (+weak +Retry), pass
const seed = (board, done, extra = '') => 'localStorage.setItem("cs-learn-progress", JSON.stringify((() => { const ids = ' + JSON.stringify(Object.keys(ANS)) + '; const L = {}; ids.filter(i => ' + (board === 'pi5' ? 'i.startsWith("pi-")' : '!i.startsWith("pi-") && !i.startsWith("t-") && !i.startsWith("pt-")') + ').slice(0,' + done + ').forEach(i => L[i] = {best:1, solved:true}); const t = {attempts:0,best:0,last:0,passed:false,weak:[]}; const b = {total:20, done:' + done + ', lessons:L, test:t, certificate:null}; const e = {total:20, done:0, lessons:{}, test:{...t}, certificate:null}; return {version:2, boards: {' + board + ': b, ' + (board === 'pi5' ? 'esp32' : 'pi5') + ': e}, passMark:0.8}; })()));' + extra;
p = await newPage(1440, 1000, 'if (!sessionStorage.seeded) { sessionStorage.seeded = 1; ' + seed('esp32', 19) + ' }');
await p.goto(BASE + '/welcome/learn/test/?board=esp32'); await ready(p);
ok('test: locked at 19/20', !(await p.$eval('#locked', (e) => e.hidden)) && /locked/.test(await p.textContent('#locked')));
await p.context().close();
p = await newPage(1440, 1000, 'if (!sessionStorage.seeded) { sessionStorage.seeded = 1; ' + seed('esp32', 20) + ' }');
await p.goto(BASE + '/welcome/learn/test/?board=esp32'); await ready(p);
const projs = await p.evaluate(() => window.__learn.list.map((x) => x.id));
ok('test: 5 projects, no code-hint / show-code buttons', projs.length === 5 && (await p.$('#showCode')) === null);
for (const id of projs.slice(0, 3)) { await p.click('[data-go="' + projs.indexOf(id) + '"]'); await p.waitForTimeout(200); await solve(p, id, { taps: false }); await p.click('#check'); await p.waitForTimeout(150); }
await p.click('#finish');
const fail = await p.textContent('#testResult');
ok('test: 60% fails, lists weak lessons + Retry test', /60%/.test(fail) && /not yet/.test(fail) && (await p.$$('#testResult li a')).length >= 2 && !!(await p.$('#retry')));
await p.click('#retry'); ok('test: Retry resets', (await p.$eval('#testResult', (e) => e.hidden)) && !/%/.test(await p.textContent('#projects')));
for (const id of projs) { await p.click('[data-go="' + projs.indexOf(id) + '"]'); await p.waitForTimeout(200); await solve(p, id, { taps: false }); await p.click('#check'); await p.waitForTimeout(150); }
await p.click('#finish');
ok('test: 100% passes with certificate link', /You passed: 100%/.test(await p.textContent('#testResult')));
const tp = await p.evaluate(() => JSON.parse(localStorage.getItem('cs-learn-progress')).boards.esp32.test);
ok('test: recorded (attempts 2, best 1, passed, weak [])', tp.attempts === 2 && tp.best === 1 && tp.passed && tp.weak.length === 0);
// certificate
await p.evaluate(() => localStorage.setItem('cs-learn-name', 'Maverick Test'));
await p.goto(BASE + '/welcome/learn/certificate/?board=esp32'); await ready(p, '__cert');
ok('certificate: name prefilled from cs-learn-name', (await p.inputValue('#nm')) === 'Maverick Test');
await p.click('#nf button');
const cid = await p.textContent('#cid');
ok('certificate: issued + cs-intermediate-unlocked + sandbox link', !!cid && (await p.evaluate(() => localStorage.getItem('cs-intermediate-unlocked'))) === '1' && !!(await p.$('a[href="/welcome/workbench/"].btn')));
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#pdf')]);
const pdf = fs.readFileSync(await dl.path(), 'latin1');
ok('certificate: PDF downloads with name + credit', pdf.startsWith('%PDF') && pdf.includes('Maverick Test') && pdf.includes('Dilum Sanjaya'));
if (SHOTS) await p.screenshot({ path: SHOTS + '/certificate.png' });
await p.goto(BASE + '/welcome/verify/?id=' + encodeURIComponent(cid)); await ready(p, '__verify');
ok('verify: real ID accepted', (await p.getAttribute('#vres', 'data-ok')) === 'true' && /Maverick Test/.test(await p.textContent('#vres')));
const bad = cid.slice(0, 3) + (cid[3] === 'A' ? 'B' : 'A') + cid.slice(4);
await p.goto(BASE + '/welcome/verify/?id=' + encodeURIComponent(bad)); await ready(p, '__verify');
ok('verify: tampered ID rejected', (await p.getAttribute('#vres', 'data-ok')) === 'false');
await p.context().close();
// certificate locked without the test
p = await newPage(1440, 900, seed('pi5', 20));
await p.goto(BASE + '/welcome/learn/certificate/?board=pi5'); await ready(p, '__cert');
ok('certificate: locked with 20/20 but no test pass', /Not unlocked yet/.test(await p.textContent('#certBox')));
await p.context().close();

// ---- layout: AA, 44px, no overflow at 320-412 in every theme, on every page
const AA = () => { const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const [r, g, b] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const bg = (el) => { for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage.includes('gradient')) return s.backgroundImage.match(/rgba?\([^)]+\)/g).pop(); const c = s.backgroundColor; const a = (c.match(/[\d.]+/g) || [])[3]; if (c !== 'rgba(0, 0, 0, 0)' && (a === undefined || +a > 0.6)) return c; } return getComputedStyle(document.body).backgroundColor; };
  const bad = [];
  for (const el of document.querySelectorAll('body *')) { if (!el.offsetParent || el.closest('canvas,svg,.overlay,[hidden]')) continue; const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); if (!own) continue; const s = getComputedStyle(el); const L1 = lum(s.color), L2 = lum(bg(el)); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05); const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && +s.fontWeight >= 700); if (ratio < (big ? 3 : 4.5)) bad.push(el.tagName + '.' + el.className + ' ' + ratio.toFixed(2) + ' "' + el.textContent.trim().slice(0, 20) + '"'); }
  const small = [...document.querySelectorAll('button, a.btn, input, summary, .foot a')].filter((e) => e.offsetParent && !e.closest('[hidden]')).filter((e) => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map((e) => e.id || e.textContent.trim().slice(0, 16));
  return { bad: bad.slice(0, 5), small: small.slice(0, 5), over: document.documentElement.scrollWidth - innerWidth };
};
const pages = ['/welcome/learn/?board=esp32', '/welcome/learn/?board=pi5', '/welcome/learn/test/?board=esp32&force', '/welcome/learn/certificate/?board=esp32', '/welcome/verify/?id=x'];
for (const theme of ['main', 'green', 'black']) for (const w of [320, 390, 412, 1440]) for (const path of (w === 390 || w === 1440 ? pages : pages.slice(0, 2))) {
  if (w !== 390 && w !== 1440 && theme !== 'main' && path.includes('pi5')) continue;
  const q = await newPage(w, 860, 'localStorage.setItem("cs-learn-name","A Very Long Name For Testing")');
  await q.goto(BASE + path + (path.includes('?') ? '&' : '?') + 'theme=' + theme); await q.waitForLoadState('networkidle'); await q.waitForTimeout(400);
  const r = await q.evaluate(AA);
  ok('layout ' + theme + ' ' + w + ' ' + path, !r.bad.length && !r.small.length && r.over <= 0, JSON.stringify(r));
  if (SHOTS && theme === 'main' && w === 390 && path === pages[0]) { await q.$eval('#lessonGroups', (e) => e.scrollIntoView()); await q.screenshot({ path: SHOTS + '/lesson-list-levels-phone.png' }); }
  await q.context().close();
}
ok('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(passes + '/' + (passes + fails) + ' passed');
process.exit(fails ? 1 : 0);
