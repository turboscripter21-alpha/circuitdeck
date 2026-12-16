// Trio layouts A /welcome/dial/ and B /welcome/inside/: each page in each theme
// (cream, green, black) at 1440x900 and 390x844 loads with no console errors, no failed
// or off-site requests, AA contrast, no sideways scroll, the footer credit, no em dashes,
// 44px tap targets; the signature moment works (dial detents change the label; the
// exploded scroll reaches "Hello"); reduced motion works; budget before 3D <= 150 KB gz.
//   python3 serve.py 8351 &  BASE=http://127.0.0.1:8351 SHOTS=../circuitsim-landing-shots/trio node tests/trio.mjs
import { chromium } from 'playwright';
import zlib from 'node:zlib';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const SHOTS = process.env.SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const KNOWN = [/Multiple instances of Three\.js/];
const host = new URL(BASE).origin;
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fails = 0, passes = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? ' (' + i + ')' : '')); c ? passes++ : fails++; };
const THREE_RE = /\/(src\/|vendor\/three|welcome\/lib\/)/;

async function open(path, theme, vp, mobile, reduced = false) {
  const c = await b.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const errors = [], failed = [], offsite = [], bytes = [];
  await c.route(() => true, (r) => { const u = r.request().url(); if (u.startsWith(host) || /^(blob|data):/.test(u)) return r.continue(); offsite.push(u); return r.abort(); });
  const p = await c.newPage();
  p.setDefaultTimeout(60000);
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !KNOWN.some((k) => k.test(m.text()))) errors.push(m.text()); });
  p.on('response', async (r) => {
    const u = r.url();
    if (r.status() >= 400 && !u.includes('/welcome/plug/')) failed.push(r.status() + ' ' + u);
    if (!u.startsWith(host)) return;
    try { const body = await r.body(); const ct = r.headers()['content-type'] || ''; const gz = /text|javascript|json|css|svg|html/.test(ct) ? zlib.gzipSync(body).length : body.length; bytes.push({ u, gz, t: Date.now() }); } catch {}
  });
  p.on('requestfailed', (r) => { if (r.url().startsWith(host) && !r.url().includes('/welcome/plug/')) failed.push('failed ' + r.url() + ' ' + r.failure()?.errorText); });
  await p.goto(BASE + path + '?theme=' + theme, { waitUntil: 'load' });
  await p.addStyleTag({ content: 'html{scroll-behavior:auto !important}' });
  await p.waitForTimeout(400);
  return { c, p, errors, failed, offsite, bytes };
}
const settle = async (p) => {
  await p.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); } scrollTo(0, 0); });
  await p.evaluate(() => Promise.all([...document.images].map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}); })));
  await p.waitForTimeout(300);
};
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
const commonChecks = async (tag, x) => {
  const { p } = x;
  ok(tag + ' theme applied', await p.evaluate(() => document.documentElement.dataset.theme) === tag.split(' ')[1]);
  const body = await p.evaluate(() => document.body.textContent);
  ok(tag + ' footer credit', (await p.locator('footer').textContent()).includes('Learn ESP32 by Dilum Sanjaya'));
  ok(tag + ' no em dashes', !body.includes('\u2014'));
  ok(tag + ' Continue with Google + Try the Sandbox', body.includes('Continue with Google') && body.includes('Try the Sandbox'));
  ok(tag + ' layout links A/B/C + 3 theme buttons', await p.locator('.trio-dock a[data-layout-link]').count() === 3 && await p.locator('.trio-dock [data-set-theme]').count() === 3);
  const cr = await contrast(p); ok(tag + ' AA contrast (' + cr.n + ' text nodes)', cr.bad.length === 0, cr.bad.slice(0, 4).join(' | '));
  const of = await overflow(p); ok(tag + ' no horizontal scroll', of.sw <= of.cw && of.wide.length === 0, of.sw + '/' + of.cw + ' ' + of.wide.join(','));
  const t = await taps(p); ok(tag + ' tap targets >= 44px', t.length === 0, t.join(' | '));
};
const done = async (tag, x) => {
  ok(tag + ' zero console errors', x.errors.length === 0, x.errors.slice(0, 3).join(' | '));
  ok(tag + ' zero failed requests', x.failed.length === 0, x.failed.slice(0, 3).join(' | '));
  ok(tag + ' zero off-site requests', x.offsite.length === 0, x.offsite.slice(0, 3).join(' | '));
  await x.c.close();
};
const shot = async (p, name, full = false) => { if (SHOTS) await p.screenshot({ path: SHOTS + '/' + name + '.png', fullPage: full }); };
const VPS = [[{ width: 1440, height: 900 }, false, 'desktop'], [{ width: 390, height: 844 }, true, 'mobile']];

// ======================================================================= A: dial
const dst = (p) => p.evaluate(() => window.__dial.state());
for (const theme of ['cream', 'green', 'black']) for (const [vp, mobile, vn] of VPS) {
  const tag = 'dial ' + theme + ' ' + vn;
  const x = await open('/welcome/dial/', theme, vp, mobile); const { p } = x;
  if (theme === 'cream' && vn === 'desktop') {
    const pre = x.bytes.filter((r) => !THREE_RE.test(r.u)).reduce((a, r) => a + r.gz, 0);
    ok('dial initial load before 3D <= 150 KB gz', pre <= 150 * 1024, Math.round(pre / 1024) + ' KB');
  }
  await p.waitForFunction(() => window.__dial.state().live, null, { timeout: 60000 }).catch(() => {});
  let s = await dst(p);
  ok(tag + ' starts on ESP32, live 3D on this device', s.label === 'ESP32' && s.aria === 'ESP32' && s.live, JSON.stringify(s));
  let pr = await p.evaluate(() => window.__dial.probe());
  ok(tag + ' WebGL canvas renders the live 3D ESP32', !!pr && pr.painted > 0.04 && pr.cw > 200 && await p.locator('.screen__stage canvas').count() === 1, JSON.stringify(pr));
  await p.waitForTimeout(500);
  if (theme === 'cream' || theme === 'black' || vn === 'desktop') await shot(p, 'dial-' + theme + '-' + vn);
  // signature: the knob
  await p.locator('.knob__lab[data-detent="1"]').click();
  await p.waitForTimeout(350); s = await dst(p);
  ok(tag + ' knob label PI 5 sets the detent', s.label === 'PI 5' && s.aria === 'PI 5' && s.sel === '1' && s.rot === '-30deg', JSON.stringify(s));
  await p.waitForTimeout(300); pr = await p.evaluate(() => window.__dial.probe());
  ok(tag + ' live 3D switched to the Pi 5', !!pr && pr.painted > 0.04, JSON.stringify(pr));
  if (theme !== 'green' || vn === 'desktop') await shot(p, 'dial-' + theme + '-pi5' + (vn === 'mobile' ? '-mobile' : ''));
  await p.locator('[data-knob]').focus(); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(350); s = await dst(p);
  ok(tag + ' arrow key moves to BOTH', s.label === 'BOTH' && s.sel === '2');
  if (!mobile) {
    const bx = await p.locator('[data-knob]').boundingBox(); const cx = bx.x + bx.width / 2, cy = bx.y + bx.height / 2;
    await p.mouse.move(cx, cy - 30); await p.mouse.down();
    for (const a of [30, 50, 70, 90]) { await p.mouse.move(cx + Math.sin(a * Math.PI / 180) * 34, cy - Math.cos(a * Math.PI / 180) * 34, { steps: 3 }); }
    await p.mouse.up(); await p.waitForTimeout(350); s = await dst(p);
    ok(tag + ' drag in a circle snaps to SANDBOX', s.label === 'SANDBOX' && s.sel === '3', JSON.stringify(s));
  } else {
    await p.locator('.knob__lab[data-detent="3"]').tap(); await p.waitForTimeout(350); s = await dst(p);
    ok(tag + ' tap SANDBOX label', s.label === 'SANDBOX' && s.sel === '3');
  }
  const sheetTxt = await p.locator('[data-sheet]').textContent();
  ok(tag + ' spec sheet follows the knob (sandbox facts)', sheetTxt.includes('33 parts. 12 starter circuits.'));
  if (theme === 'black' && vn === 'desktop') { await p.waitForTimeout(500); await shot(p, 'dial-black-knob-sandbox'); }
  if (theme === 'cream' && vn === 'mobile') { await p.waitForTimeout(500); await shot(p, 'dial-cream-mobile-knob-sandbox'); }
  await p.locator('.knob__lab[data-detent="0"]').click(); await p.waitForTimeout(300);
  // lessons switches
  await p.locator('[data-lvl="2"]').click(); await p.locator('[data-lvl="3"]').click();
  s = await dst(p); ok(tag + ' Beginner only: 6 ESP32 lessons', s.rows === 6, String(s.rows));
  await p.locator('[data-track="pi5"]').click(); s = await dst(p); ok(tag + ' Pi 5 Beginner: 12 projects', s.rows === 12, String(s.rows));
  await p.locator('[data-lvl="2"]').click(); await p.locator('[data-lvl="3"]').click(); await p.locator('[data-track="esp32"]').click();
  // parts loop
  await p.locator('.pc[data-part="dht22"] .pc__btn').click();
  ok(tag + ' part card plays its loop', await p.locator('.pc[data-part="dht22"].is-play').count() === 1);
  if (theme === 'green' && vn === 'desktop') { await p.locator('#parts').scrollIntoViewIfNeeded(); await p.locator('.pc[data-part="oled"] .pc__btn').click(); await p.locator('.pc[data-part="ring"] .pc__btn').click(); await p.waitForTimeout(1500); await p.evaluate(() => document.querySelector('#parts').scrollIntoView()); await shot(p, 'dial-green-parts'); }
  await p.waitForTimeout(2300);
  await settle(p);
  await commonChecks(tag, x);
  if (SHOTS && vn === 'desktop' && theme === 'cream') await shot(p, 'dial-cream-desktop-full', true);
  await done(tag, x);
}
// widths
for (const w of [320, 360, 412]) {
  const x = await open('/welcome/dial/', 'cream', { width: w, height: 760 }, true); await settle(x.p);
  const of = await overflow(x.p); ok('dial ' + w + 'px no horizontal scroll', of.sw <= of.cw && of.wide.length === 0, of.sw + '/' + of.cw + ' ' + of.wide.join(','));
  await done('dial ' + w + 'px', x);
}
// reduced motion
{
  const x = await open('/welcome/dial/', 'cream', { width: 1440, height: 900 }, false, true); const { p } = x;
  await p.waitForTimeout(1500);
  let s = await dst(p);
  await p.waitForFunction(() => window.__dial.state().live, null, { timeout: 60000 }).catch(() => {});
  s = await dst(p);
  const y1 = await p.locator('[data-yaw]').textContent(); await p.waitForTimeout(1200); const y2 = await p.locator('[data-yaw]').textContent();
  ok('dial reduced motion: live 3D without idle motion, LED steady', s.live && y1 === y2 && await p.evaluate(() => getComputedStyle(document.querySelector('[data-led]')).animationName) === 'none', y1 + ' ' + y2);
  await p.locator('.knob__lab[data-detent="1"]').click(); await p.waitForTimeout(400); s = await dst(p);
  ok('dial reduced motion: knob still works', s.label === 'PI 5');
  await shot(p, 'dial-cream-reduced');
  await done('dial reduced', x);
}

// ======================================================================= B: inside
const ist = (p) => p.evaluate(() => window.__inside.state());
const goP = async (p, f) => { await p.evaluate((f) => { const s = document.querySelector('#inside'); scrollTo(0, s.offsetTop + f * (s.offsetHeight - innerHeight)); }, f); await p.waitForFunction((f) => Math.abs(window.__inside.state().p - f) < 0.01, f, { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(250); return ist(p); };
for (const theme of ['cream', 'green', 'black']) for (const [vp, mobile, vn] of VPS) {
  const tag = 'inside ' + theme + ' ' + vn;
  const x = await open('/welcome/inside/', theme, vp, mobile); const { p } = x;
  if (theme === 'cream' && vn === 'desktop') {
    const pre = x.bytes.filter((r) => !THREE_RE.test(r.u)).reduce((a, r) => a + r.gz, 0);
    ok('inside initial load before 3D <= 150 KB gz', pre <= 150 * 1024, Math.round(pre / 1024) + ' KB');
  }
  await p.waitForFunction(() => window.__inside.state().heroLive, null, { timeout: 60000 }).catch(() => {});
  let pr = await p.evaluate(() => window.__inside.probe('hero'));
  ok(tag + ' hero WebGL canvas renders the live 3D ESP32', !!pr && pr.painted > 0.04 && pr.cw > 200, JSON.stringify(pr));
  await p.waitForTimeout(400);
  if (theme === 'cream' || theme === 'black' || vn === 'desktop') await shot(p, 'inside-' + theme + '-' + vn);
  await p.locator('[data-board="pi5"]').click(); await p.waitForTimeout(500);
  pr = await p.evaluate(() => window.__inside.probe('hero'));
  ok(tag + ' board switch shows the live 3D Pi 5', (await ist(p)).heroBoard === 'pi5' && !!pr && pr.painted > 0.04, JSON.stringify(pr));
  if (vn === 'desktop' && theme !== 'black' || vn === 'mobile' && theme === 'black') await shot(p, 'inside-' + theme + '-pi5' + (vn === 'mobile' ? '-mobile' : ''));
  await p.locator('[data-board="esp32"]').click();
  let s = await goP(p, 0.05);
  ok(tag + ' exploded trace starts assembled', s.e < 0.01 && s.temp === '--.-' && s.oled === 'blank', JSON.stringify(s));
  await p.waitForFunction(() => window.__inside.state().xsLive, null, { timeout: 60000 }).catch(() => {});
  s = await goP(p, 0.56);
  pr = await p.evaluate(() => window.__inside.probe('xs'));
  ok(tag + ' mid scroll: the 3D ESP32 is split into layers', s.e > 0.55 && s.step === 1 && s.xsLive && !!pr && pr.painted > 0.03, JSON.stringify(s) + ' ' + JSON.stringify(pr));
  if (theme !== 'green' || vn === 'desktop') await shot(p, 'inside-' + theme + '-mid' + (vn === 'mobile' ? '-mobile' : ''));
  s = await goP(p, 0.8);
  ok(tag + ' trace reached the chip: demo 24.0 C', s.temp === '24.0' && s.step === 2 && (await p.locator('.demo').innerText()).toLowerCase().includes('demo'), JSON.stringify(s));
  if (theme === 'black') await shot(p, 'inside-black-trace' + (vn === 'mobile' ? '-mobile' : ''));
  s = await goP(p, 1);
  ok(tag + ' end of scroll: reassembled, OLED shows Hello', s.hello && s.oled === 'Hello' && s.e < 0.01 && (await p.locator('[data-oled]').innerText()) === 'Hello', JSON.stringify(s));
  if (theme === 'green' || (theme === 'cream' && vn === 'mobile')) await shot(p, 'inside-' + theme + '-hello' + (vn === 'mobile' ? '-mobile' : ''));
  // tabs + bars
  await p.locator('[data-tab="pi5"]').click();
  ok(tag + ' Pi 5 tab lists 29 projects with signal bars', await p.locator('[data-ll] li').count() === 29 && await p.locator('[data-ll] .bars').count() === 29);
  await p.locator('[data-tab="esp32"]').click();
  await settle(p);
  await commonChecks(tag, x);
  if (SHOTS && vn === 'desktop' && theme === 'black') await shot(p, 'inside-black-desktop-full', true);
  await done(tag, x);
}
for (const w of [320, 360, 412]) {
  const x = await open('/welcome/inside/', 'cream', { width: w, height: 760 }, true); await settle(x.p);
  const of = await overflow(x.p); ok('inside ' + w + 'px no horizontal scroll', of.sw <= of.cw && of.wide.length === 0, of.sw + '/' + of.cw + ' ' + of.wide.join(','));
  await done('inside ' + w + 'px', x);
}
for (const [vp, mobile, vn] of VPS) {
  const x = await open('/welcome/inside/', 'cream', vp, mobile, true); const { p } = x;
  await p.waitForFunction(() => window.__inside.state().stills === 3, null, { timeout: 60000 }).catch(() => {});
  const s = await ist(p);
  const h = await p.evaluate(() => document.querySelector('#inside').offsetHeight / innerHeight);
  ok('inside reduced motion ' + vn + ': 3 stacked stills, no pinning, Hello shown', s.stills === 3 && h < 4 && await p.locator('.still').count() === 3 && s.oled === 'Hello', JSON.stringify(s) + ' h=' + h.toFixed(2));
  await p.locator('.xs__stills').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  await shot(p, 'inside-cream-reduced-' + vn);
  const cr = await contrast(p); ok('inside reduced ' + vn + ' AA contrast', cr.bad.length === 0, cr.bad.slice(0, 3).join(' | '));
  await done('inside reduced ' + vn, x);
}
// theme persistence across layouts
{
  const x = await open('/welcome/dial/', 'green', { width: 1440, height: 900 }, false); const { p } = x;
  await p.locator('[data-set-theme="black"]').click();
  await p.goto(BASE + '/welcome/inside/', { waitUntil: 'load' });
  ok('theme persists across layouts (localStorage cs-landing-theme)', await p.evaluate(() => document.documentElement.dataset.theme + ' ' + localStorage.getItem('cs-landing-theme')) === 'black black');
  await done('persist', x);
}
console.log('\n' + passes + ' passed, ' + fails + ' failed');
await b.close();
process.exit(fails ? 1 : 0);
