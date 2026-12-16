// Split landing at /welcome/split/: every theme at desktop and phone loads with no console
// errors, failed or off-site requests; AA contrast; no sideways scroll at 320/360/390/412/1440;
// 44px tap targets; footer credit; no em dashes; the paintbrush menu is one button that sets
// cs-landing-theme; ?theme= works; live 3D stages come up; the peak burns the desk LED and lights
// the 3D one; the close collapses the divider; reduced motion keeps every state visible.
//   python3 serve.py 8372 &  BASE=http://127.0.0.1:8372 SHOTS=../circuitsim-landing-shots/scroll node tests/split.mjs [quick]
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8372';
const SHOTS = process.env.SHOTS || '';
const QUICK = process.argv.includes('quick');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const KNOWN = [/Multiple instances of Three\.js/];
const host = new URL(BASE).origin;
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fails = 0, passes = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? ' (' + i + ')' : '')); c ? passes++ : fails++; };
const contrast = (p) => p.evaluate(() => {
  const parse = (c) => c.match(/[\d.]+/g).map(Number);
  const lum = (c) => { const [r, g, bb] = parse(c).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bb; };
  // composite translucent backgrounds over what is under them
  const bgOf = (el) => {
    const stack = [];
    for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; const a = parse(c); const al = a.length < 4 ? 1 : a[3]; if (al > 0) { stack.push([a, al]); if (al >= 1) break; } }
    let col = [255, 255, 255];
    for (const [a, al] of stack.reverse()) col = col.map((v, i) => a[i] * al + v * (1 - al));
    return 'rgb(' + col.join(',') + ')';
  };
  const bad = []; let n = 0; const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement; if (!walker.currentNode.textContent.trim() || seen.has(el)) continue; seen.add(el);
    if (el.closest('svg') || el.closest('.skip') || el.closest('[hidden]') || el.closest('.vh')) continue;
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (!r.width || cs.visibility === 'hidden' || cs.display === 'none') continue;
    let op = 1; for (let e = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity; if (op < 0.1) continue;
    const L1 = lum(cs.color), L2 = lum(bgOf(el)); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700; const large = size >= 24 || (bold && size >= 18.66);
    n++; if (ratio < (large ? 3 : 4.5)) bad.push(el.tagName + '.' + el.className + ' ' + ratio.toFixed(2) + ' "' + el.textContent.trim().slice(0, 30) + '"');
  }
  return { n, bad };
});
const overflow = (p) => p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
  wide: [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) && !e.closest('svg') && !e.closest('.drawer') && !e.closest('.xs__stage') && getComputedStyle(e).position !== 'fixed' && !(() => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === 'hidden' || o === 'clip') { const q = a.getBoundingClientRect(); if (q.right <= innerWidth + 1 && q.left >= -1) return true; } } return false; })(); }).map((e) => e.tagName + '.' + e.className).slice(0, 5) }));
const taps = (p) => p.evaluate(() => [...document.querySelectorAll('a[href], button, [role="slider"], [role="switch"]')].filter((e) => {
  const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
  if (!r.width || cs.visibility === 'hidden' || e.closest('[aria-hidden="true"]') || e.closest('.skip')) return false;
  return r.height < 43.5 || r.width < 43.5;
}).map((e) => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height) + ' "' + e.textContent.trim().slice(0, 20) + '"').slice(0, 6));

async function open(theme, vp, mobile, reduced = false, query = true) {
  const c = await b.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const errors = [], failed = [], offsite = [];
  await c.route(() => true, (r) => { const u = r.request().url(); if (u.startsWith(host) || /^(blob|data):/.test(u)) return r.continue(); offsite.push(u); return r.abort(); });
  const p = await c.newPage();
  p.setDefaultTimeout(60000);
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !KNOWN.some((k) => k.test(m.text()))) errors.push(m.text()); });
  p.on('response', (r) => { if (r.status() >= 400) failed.push(r.status() + ' ' + r.url()); });
  await p.goto(BASE + '/welcome/split/' + (query ? '?theme=' + theme : ''), { waitUntil: 'load' });
  await p.addStyleTag({ content: 'html{scroll-behavior:auto !important}' });
  await p.waitForTimeout(300);
  return { c, p, errors, failed, offsite };
}
const live = (p, k) => p.waitForFunction((k) => document.querySelector('[data-stage="' + k + '"]')?.classList.contains('is-live'), k, { timeout: 45000 }).then(() => true, () => false);
// scroll so a pinned act sits at progress t
const toAct = (p, id, t) => p.evaluate(async ([id, t]) => { const el = document.getElementById(id); const top = el.getBoundingClientRect().top + scrollY; scrollTo(0, top + t * (el.offsetHeight - innerHeight)); await new Promise((r) => setTimeout(r, 250)); }, [id, t]);

const THEMES = QUICK ? ['cream'] : ['cream', 'green', 'black'];
const ONLY = process.env.ONLY || '';
const VPS0 = QUICK ? [[{ width: 1440, height: 900 }, false, 'desktop']] : [[{ width: 1440, height: 900 }, false, 'desktop'], [{ width: 390, height: 844 }, true, 'phone']];
const VPS = VPS0.filter((v) => !ONLY || v[2] === ONLY);
for (const theme of THEMES) for (const [vp, mobile, vn] of VPS) {
  const tag = vn + ' ' + theme;
  const x = await open(theme, vp, mobile); const { p } = x;
  ok(tag + ' theme applied', await p.evaluate(() => document.documentElement.dataset.theme) === theme);
  ok(tag + ' hero 3D live', await live(p, 'hero'));
  ok(tag + ' hero CTA in first screen', await p.evaluate(() => { const r = document.querySelector('.hero .btn--go').getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= 0; }));
  const txt = await p.evaluate(() => document.body.innerText);
  ok(tag + ' no em dash', !txt.includes('\u2014'));
  ok(tag + ' footer credit', (await p.locator('footer').textContent()).includes('Learn ESP32 by Dilum Sanjaya'));
  ok(tag + ' CTA labels', await p.evaluate(() => [...document.querySelectorAll('.btn--go')].every((a) => a.textContent.trim() === 'Continue with Google') && [...document.querySelectorAll('.btn--ghost')].every((a) => a.textContent.trim() === 'Try the Sandbox' && a.getAttribute('href') === '/welcome/workbench/')));
  ok(tag + ' orange button text is navy/dark', await p.evaluate(() => { const c = getComputedStyle(document.querySelector('.btn--go')).color; return c === 'rgb(15, 34, 57)' || c === 'rgb(10, 13, 12)'; }));
  let con = await contrast(p); ok(tag + ' AA contrast hero (' + con.n + ' texts)', con.bad.length === 0, con.bad.slice(0, 4).join(' | '));
  const t = await taps(p); ok(tag + ' tap targets >= 44px', t.length === 0, t.join(' | '));
  // paint menu: one button, three items
  ok(tag + ' one paintbrush button', await p.locator('.paint > button').count() === 1 && await p.locator('[data-set-theme]').count() === 0);
  // the code act
  await p.evaluate(() => document.getElementById('code').scrollIntoView()); await p.waitForTimeout(500);
  await p.locator('[data-hint="2"]').click();
  ok(tag + ' Show the code hint', (await p.locator('#hint').textContent()).includes('digitalWrite(2, HIGH)'));
  con = await contrast(p); ok(tag + ' AA contrast code', con.bad.length === 0, con.bad.slice(0, 4).join(' | '));
  // the peak
  await toAct(p, 'led', 0.02); ok(tag + ' led 3D live', await live(p, 'led'));
  const s0 = await p.evaluate(() => document.documentElement.style.getPropertyValue('--split'));
  await toAct(p, 'led', 0.3);
  await p.waitForFunction(() => /translate3d\((?!0px, 0px)/.test(document.querySelector('.cross--led').style.transform), null, { timeout: 20000 }).catch(() => {});
  const mid = await p.evaluate(() => document.querySelector('.cross--led').style.transform || 'none');
  ok(tag + ' parts travel toward the divider', /translate3d\((?!0px, 0px)/.test(mid), mid);
  if (SHOTS && theme === 'cream' && vn === 'desktop') await p.screenshot({ path: SHOTS + '/lab-desktop-peak-crossing.png' });
  await toAct(p, 'led', 0.9);
  await p.waitForFunction(() => document.querySelector('.led__stage').classList.contains('is-dead') && +getComputedStyle(document.querySelector('.lit')).opacity > 0.9, null, { timeout: 20000 }).catch(() => {});
  const st = await p.evaluate(() => ({ dead: document.querySelector('.led__stage').classList.contains('is-dead'), burnt: document.documentElement.classList.contains('has-burnt'), split: parseFloat(document.documentElement.style.getPropertyValue('--split')), lit: getComputedStyle(document.querySelector('.lit')).opacity }));
  ok(tag + ' desk LED burns, divider tips, Lit shows', st.dead && st.burnt && st.split < parseFloat(s0) && +st.lit > 0.9, JSON.stringify({ ...st, s0 }));
  con = await contrast(p); ok(tag + ' AA contrast peak', con.bad.length === 0, con.bad.slice(0, 4).join(' | '));
  // pi 5
  await p.evaluate(() => document.getElementById('pi5').scrollIntoView()); await p.waitForTimeout(300);
  ok(tag + ' pi 3D live', await live(p, 'pi'));
  await toAct(p, 'pi5', 0.7);   // flow progress: the count window ends at 0.55, so read the landed figures past it
  await p.waitForFunction(() => [...document.querySelectorAll('.path b')].map((b) => b.textContent).join(',') === '20,20,5,80', null, { timeout: 20000 }).catch(() => {});
  ok(tag + ' real counts land', (await p.evaluate(() => [...document.querySelectorAll('.path b')].map((b) => b.textContent).join(','))) === '20,20,5,80');
  con = await contrast(p); ok(tag + ' AA contrast pi', con.bad.length === 0, con.bad.slice(0, 4).join(' | '));
  // the close
  await toAct(p, 'start', 1);
  await p.waitForFunction(() => parseFloat(document.documentElement.style.getPropertyValue('--split')) < 1, null, { timeout: 20000 }).catch(() => {});
  ok(tag + ' close 3D live', await live(p, 'close'));
  const sc = await p.evaluate(() => parseFloat(document.documentElement.style.getPropertyValue('--split')));
  ok(tag + ' divider collapses at the close', sc < 1, String(sc));
  ok(tag + ' close CTA visible', await p.evaluate(() => { const r = [...document.querySelectorAll('.start .btn--go')][0].getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && +getComputedStyle(r && document.querySelector('.start .ctas')).opacity > 0.9; }));
  con = await contrast(p); ok(tag + ' AA contrast close', con.bad.length === 0, con.bad.slice(0, 4).join(' | '));
  const of = await overflow(p); ok(tag + ' no horizontal scroll', of.sw <= of.cw && of.wide.length === 0, of.sw + '/' + of.cw + ' ' + of.wide.join(','));
  ok(tag + ' no console errors', x.errors.length === 0, x.errors.slice(0, 3).join(' | '));
  ok(tag + ' no failed requests', x.failed.length === 0, x.failed.slice(0, 3).join(' | '));
  ok(tag + ' no off-site requests', x.offsite.length === 0, x.offsite.slice(0, 3).join(' | '));
  if (SHOTS && vn === 'desktop' && theme === 'cream') { await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(600); await p.screenshot({ path: SHOTS + '/desktop-default.png' }); }
  if (SHOTS && vn === 'phone' && theme !== 'cream') { await toAct(p, 'led', 0.9); await p.waitForTimeout(700); await p.screenshot({ path: SHOTS + '/phone-' + theme + '.png' }); }
  await x.c.close();
}
if (!QUICK && !ONLY) {
  // paintbrush menu sets the key, and the saved theme is used without ?theme
  { const x = await open('cream', { width: 390, height: 844 }, true); const { p } = x;
    await p.locator('#paintBtn').click(); ok('menu opens', await p.locator('#paintMenu').isVisible());
    ok('menu has Default, PCB green, PCB black', (await p.locator('#paintMenu').innerText()).replace(/\s+/g, ' ').trim() === 'Default PCB green PCB black');
    await p.locator('[data-theme-item="black"]').click();
    ok('menu sets cs-landing-theme', await p.evaluate(() => localStorage.getItem('cs-landing-theme') === 'black' && document.documentElement.dataset.theme === 'black'));
    await p.goto(BASE + '/welcome/split/'); ok('saved theme used without ?theme', await p.evaluate(() => document.documentElement.dataset.theme) === 'black');
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
    await x.c.close(); }
  // widths
  for (const w of [320, 360, 412]) { const x = await open('green', { width: w, height: 760 }, true); const { p } = x;
    for (const at of [0, 0.35, 0.7, 1]) { await p.evaluate((at) => scrollTo(0, at * (document.documentElement.scrollHeight - innerHeight)), at); await p.waitForTimeout(150);
      const of = await overflow(p); ok(w + 'px @' + at + ' no horizontal scroll', of.sw <= of.cw && of.wide.length === 0, of.sw + '/' + of.cw + ' ' + of.wide.join(',')); }
    const t = await taps(p); ok(w + 'px tap targets', t.length === 0, t.join(' | '));
    ok(w + 'px hero CTA in first screen', await p.evaluate(() => { scrollTo(0, 0); const r = document.querySelector('.hero .btn--go').getBoundingClientRect(); return r.bottom <= innerHeight; }));
    await x.c.close(); }
  // reduced motion
  { const x = await open('cream', { width: 1440, height: 900 }, false, true); const { p } = x;
    await toAct(p, 'led', 0.5); await p.waitForTimeout(400);
    const st = await p.evaluate(() => ({ dead: document.querySelector('.led__stage').classList.contains('is-dead'), cross: getComputedStyle(document.querySelector('.cross--led')).display, span: document.getElementById('led').dataset.scSpan }));
    ok('reduced motion: peak state shown without scrubbing, no travelling parts, short pin', st.dead && st.cross === 'none' && st.span === '1.4', JSON.stringify(st));
    ok('reduced motion: no errors', x.errors.length === 0, x.errors.join(' | '));
    await x.c.close(); }
}
await b.close();
console.log('\n' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
