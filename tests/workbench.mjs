// Landing workbench (/welcome/workbench/): loads clean, the ESP32 / Pi 5 switch
// updates the 3D bench, title, difficulty and Start journey link; Top, Bottom,
// Front, Rotate, Labels and Assemble it work; no 3D or Find the part buttons;
// the Peel off the cap scrub seats, hovers and clears the cap inside its frame
// with guides that never cross the heading; AA contrast; no overflow; images
// decode. Saves screenshots when SHOTS is set.
//   python3 serve.py 8341 &  BASE=http://127.0.0.1:8341 SHOTS=../circuitsim-landing-shots/workbench-v2 node tests/workbench.mjs
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const SHOTS = process.env.SHOTS || '';
const KNOWN = [/Multiple instances of Three\.js/];
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fails = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? ' (' + i + ')' : '')); if (!c) fails++; };
const host = new URL(BASE).origin;

async function open(vp, mobile, reduced = false) {
  const c = await b.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const errors = [], failed = [], offsite = [];
  await c.route(() => true, (r) => { const u = r.request().url(); if (u.startsWith(host) || /^(blob|data):/.test(u)) return r.continue(); offsite.push(u); return r.abort(); });
  const p = await c.newPage();
  p.setDefaultTimeout(60000);
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !KNOWN.some((k) => k.test(m.text()))) errors.push(m.text()); });
  p.on('response', (r) => { if (r.status() >= 400) failed.push(r.status() + ' ' + r.url()); });
  p.on('requestfailed', (r) => { if (r.url().startsWith(host)) failed.push('failed ' + r.url()); });
  await p.goto(BASE + '/welcome/workbench/', { waitUntil: 'load' });
  await p.addStyleTag({ content: 'html{scroll-behavior:auto !important}' });
  await p.waitForFunction(() => window.__wb?.state().ready, null, { timeout: 90000 });
  await p.waitForFunction(() => !window.__wb.state().assembling, null, { timeout: 30000 });
  await p.waitForTimeout(600);
  return { c, p, errors, failed, offsite };
}
const st = (p) => p.evaluate(() => window.__wb.state());
const idle = (p) => p.waitForFunction(() => !window.__wb.state().assembling, null, { timeout: 30000 });
const settleAll = async (p) => {
  await p.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } scrollTo(0, 0); });
  await p.evaluate(() => Promise.all([...document.images].map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}); })));
  await p.waitForTimeout(400);
};
const contrast = (p) => p.evaluate(() => {
  const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const [r, g, bb] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bb; };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; const a = c.match(/[\d.]+/g); if (a && (a.length < 4 || +a[3] > 0.5)) return c; } return getComputedStyle(document.body).backgroundColor; };
  const bad = []; let n = 0; const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement; if (!walker.currentNode.textContent.trim() || seen.has(el)) continue; seen.add(el);
    if (el.closest('svg') || el.closest('.skip') || el.closest('[hidden]')) continue;
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (!r.width || cs.visibility === 'hidden' || cs.display === 'none') continue;
    const L1 = lum(cs.color), L2 = lum(bgOf(el)); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700; const large = size >= 24 || (bold && size >= 18.66);
    n++; if (ratio < (large ? 3 : 4.5)) bad.push(el.tagName + '.' + el.className + ' ' + ratio.toFixed(2) + ' "' + el.textContent.trim().slice(0, 30) + '"');
  }
  return { n, bad };
});
const overflow = (p) => p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
  wide: [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) && !e.closest('svg') && !e.closest('.wb__tags') && !e.closest('.tbl'); }).map((e) => e.tagName + '.' + e.className).slice(0, 5) }));
const imgs = (p) => p.evaluate(() => [...document.images].map((i) => ({ src: i.currentSrc || i.src, w: i.naturalWidth, done: i.complete })));
const chipAt = async (p, f) => { await p.evaluate((f) => { const s = document.querySelector('#inside'); scrollTo(0, s.offsetTop + f * (s.offsetHeight - innerHeight)); }, f); await p.waitForFunction((f) => Math.abs(window.__chip.state().p - f) < 0.02 || matchMedia('(prefers-reduced-motion: reduce)').matches, f, { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(300); return p.evaluate(() => window.__chip.state()); };
const liftOf = (s) => -parseFloat(String(s.lift).match(/translate\(0,(-?[\d.]+)/)[1]);

for (const [vp, mobile, tag] of [[{ width: 1440, height: 900 }, false, 'desktop'], [{ width: 390, height: 844 }, true, 'phone']]) {
  const { c, p, errors, failed, offsite } = await open(vp, mobile);
  let s = await st(p);
  ok(tag + ' live 3D bench with library parts', s.ready && s.items >= 5 && s.visible === s.items && s.parts.length >= 3 && s.parts.length <= 4, s.parts.join(','));
  ok(tag + ' starts on ESP32 / Beginner / Start journey to /', s.board === 'esp32' && s.title === 'ESP32' && s.level === 'Beginner' && s.href === '/' && s.boardObj === 'board-esp32');
  const barText = await p.locator('.wb__bar').innerText();
  ok(tag + ' toolbar has Top, Bottom, Front, Rotate, Labels, Assemble it', ['Top', 'Bottom', 'Front', 'Rotate', 'Labels', 'Assemble it'].every((w) => barText.includes(w)));
  const body = await p.locator('body').innerText();
  ok(tag + ' no 3D or Find the part buttons', (await p.locator('button', { hasText: /^\s*3D\s*$/ }).count()) === 0 && !/find the part/i.test(body));
  if (SHOTS && !mobile) await p.screenshot({ path: SHOTS + '/hero-esp32-desktop.png' });
  if (SHOTS && mobile) await p.screenshot({ path: SHOTS + '/hero-mobile.png' });

  // board switch
  await p.locator('.wb__card [data-board="pi5"]').click();
  await p.waitForTimeout(200); await idle(p); await p.waitForTimeout(400);
  s = await st(p);
  ok(tag + ' Pi 5 switch updates bench, title, Intermediate and /pi5/ link', s.board === 'pi5' && s.boardObj === 'board-pi5' && s.title === 'Raspberry Pi 5' && s.level === 'Intermediate' && s.href === '/pi5/' && s.parts.includes('cam3'), JSON.stringify([s.title, s.level, s.href, s.boardObj]));
  ok(tag + ' chip section follows the board', (await p.evaluate(() => window.__chip.state().board)) === 'pi5');
  if (SHOTS && !mobile) await p.screenshot({ path: SHOTS + '/hero-pi5-desktop.png' });

  // views
  for (const [v, test] of [['top', (e) => e > 1.5], ['bottom', (e) => e < -0.9], ['front', (e) => Math.abs(e - 0.157) < 0.02]]) {
    await p.locator('[data-view="' + v + '"]').click(); await p.waitForFunction((t) => { const s = window.__wb.state(); return s.view === t.v && Math.abs(s.el - t.e) < 0.02; }, { v, e: { top: 1.5603, bottom: -1.0821, front: 0.1571 }[v] }, { timeout: 30000 }).catch(() => {});
    s = await st(p);
    ok(tag + ' ' + v + ' view', s.view === v && test(s.el) && (await p.locator('[data-view="' + v + '"]').getAttribute('aria-pressed')) === 'true', 'el ' + s.el);
  }
  await p.locator('[data-view="front"]').click(); await p.waitForFunction(() => Math.abs(window.__wb.state().el - 0.7505) < 0.02, null, { timeout: 30000 }).catch(() => {});
  ok(tag + ' pressing a view again goes home', (await st(p)).view === 'home');
  // rotate
  await p.locator('[data-rotate]').click();
  await p.waitForTimeout(300); const a0 = (await st(p)).az; await p.waitForFunction((a0) => window.__wb.state().az - a0 > 0.06, a0, { timeout: 20000 }).catch(() => {}); const a1 = (await st(p)).az;
  ok(tag + ' Rotate turns the bench', a1 - a0 > 0.05 && (await p.locator('[data-rotate]').getAttribute('aria-pressed')) === 'true', (a1 - a0).toFixed(3));
  await p.locator('[data-rotate]').click(); await p.waitForTimeout(100);
  const a2 = (await st(p)).az; await p.waitForTimeout(500);
  ok(tag + ' Rotate off stops it', Math.abs((await st(p)).az - a2) < 1e-3);
  // labels
  await p.locator('[data-labels]').click(); await p.waitForFunction(() => getComputedStyle(document.querySelector('.wb__tags')).opacity === '1', null, { timeout: 20000 }).catch(() => {});
  const tagsOn = await p.evaluate(() => ({ cls: document.querySelector('.wb').className, op: getComputedStyle(document.querySelector('.wb__tags')).opacity, n: document.querySelectorAll('.wb__tags .tag').length, inView: [...document.querySelectorAll('.wb__tags .tag')].filter((t) => { const r = t.getBoundingClientRect(); return r.left > 0 && r.left < innerWidth && r.top > 0 && r.top < innerHeight; }).length }));
  ok(tag + ' Labels shows callouts on the bench', tagsOn.op === '1' && tagsOn.n >= 6 && tagsOn.inView >= (mobile ? 3 : 6), JSON.stringify(tagsOn));
  await p.locator('[data-labels]').click(); await p.waitForFunction(() => getComputedStyle(document.querySelector('.wb__tags')).opacity === '0', null, { timeout: 20000 }).catch(() => {});
  ok(tag + ' Labels off hides them', (await p.evaluate(() => getComputedStyle(document.querySelector('.wb__tags')).opacity)) === '0');
  // assemble
  await p.locator('[data-assemble]').click(); await p.waitForTimeout(250);
  const mid = await st(p);
  await idle(p); await p.waitForTimeout(300);
  const after = await st(p);
  ok(tag + ' Assemble it plays and settles', mid.assembling && !after.assembling && after.visible === after.items);
  // back to ESP32 for the chip run
  await p.locator('.wb__card [data-board="esp32"]').click(); await idle(p);

  // peel the cap
  const geoOf = () => p.evaluate(() => {
    const fr = document.querySelector('.chip__frame').getBoundingClientRect();
    const cap = document.querySelector('.c-cap').getBoundingClientRect();
    const texts = [...document.querySelectorAll('.chip__head, .chip__head *, .chip__foot, .chip__foot *')].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
    const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const vis = (r) => ({ left: Math.max(r.left, fr.left), right: Math.min(r.right, fr.right), top: Math.max(r.top, fr.top), bottom: Math.min(r.bottom, fr.bottom) });
    const cross = [...document.querySelectorAll('.c-guide')].map((l) => vis(l.getBoundingClientRect())).filter((r) => r.right >= r.left && r.bottom >= r.top && getComputedStyle(document.querySelector('.c-guides')).opacity !== '0' && texts.some((t) => hit({ left: r.left - 1, right: r.right + 1, top: r.top, bottom: r.bottom }, t))).map((r) => [r.left, r.top, r.bottom].map(Math.round));
    return { capIn: cap.top >= fr.top - 1 && cap.bottom <= fr.bottom + 1 && cap.left >= fr.left - 1 && cap.right <= fr.right + 1, capGone: cap.bottom <= fr.top + 1, capH: Math.round(cap.height), cross };
  });
  const c0 = await chipAt(p, 0); const geo0 = await geoOf();
  if (SHOTS && !mobile) await p.screenshot({ path: SHOTS + '/cap-closed.png' });
  const c5 = await chipAt(p, 0.5); const geo5 = await geoOf();
  if (SHOTS && !mobile) await p.screenshot({ path: SHOTS + '/cap-mid.png' });
  const c1 = await chipAt(p, 1); const geo1 = await geoOf();
  if (SHOTS && !mobile) await p.screenshot({ path: SHOTS + '/cap-open.png' });
  ok(tag + ' cap sits closed at the start', liftOf(c0) < 1 && c0.drawn === '1', c0.lift);
  ok(tag + ' cap hovers clearly midway while the signal starts drawing', liftOf(c5) > 0.2 * c5.lEnd && liftOf(c5) < 0.8 * c5.lEnd && +c5.drawn < 1 && +c5.drawn > 0, c5.lift + ' / ' + c5.lEnd + ' ' + c5.drawn);
  ok(tag + ' midway cap is fully visible inside the frame', geo5.capIn && geo5.capH > 40, JSON.stringify(geo5));
  ok(tag + ' no guide line crosses the heading or text column', geo5.cross.length === 0 && geo0.cross.length === 0 && geo1.cross.length === 0, JSON.stringify(geo5.cross));
  ok(tag + ' cap has cleared the frame and the full path is lit at the end', liftOf(c1) >= c1.lEnd - 1 && geo1.capGone && c1.drawn === '0' && (await p.locator('.chip__svg .is-lit').count()) >= 1, JSON.stringify(geo1));
  await p.locator('[data-case="sensor"]').click();
  ok(tag + ' Read Sensor switches the glowing path', /ADC/.test((await p.evaluate(() => window.__chip.state())).path) && (await p.locator('.c-sig.c-sig--sensor.is-on').count()) === 1);
  await p.locator('[data-case="wifi"]').click();
  ok(tag + ' Wi-Fi Alert switches the path', /Wi-Fi/.test((await p.evaluate(() => window.__chip.state())).path));
  await p.locator('[data-chip-board="pi5"]').click(); await p.waitForTimeout(300);
  ok(tag + ' chip Pi 5 shows BCM2712 blocks and syncs the hero', /RP1|Cortex/.test((await p.evaluate(() => window.__chip.state())).path) && (await st(p)).board === 'pi5' && /BCM2712/.test(await p.locator('.c-cap').textContent()));
  await idle(p);

  // lab
  await p.locator('[data-explorer]').scrollIntoViewIfNeeded();
  await p.locator('[data-board-tab="pi5"]').click();
  ok(tag + ' pinout explorer works', (await p.locator('[data-pins] .pin').count()) === 20);
  await p.locator('[data-run]').click(); await p.waitForTimeout(600);
  ok(tag + ' code bench runs', (await p.locator('.ledx.is-on').count()) === 1);
  await p.locator('[data-run]').click();
  const darkBoxes = await p.evaluate(() => [...document.querySelectorAll('.lab, .lab *')].filter((el) => { if (el.closest('button')) return false; const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g).map(Number); const r = el.getBoundingClientRect(); return (m.length < 4 || m[3] > 0.5) && (m[0] + m[1] + m[2]) / 3 < 90 && r.width > 120 && r.height > 80; }).map((el) => el.tagName + '.' + el.className));
  ok(tag + ' lab is light, no dark code box', darkBoxes.length === 0, darkBoxes.join(','));

  // page health
  await settleAll(p);
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300);
  const cr = await contrast(p);
  ok(tag + ' WCAG AA contrast', cr.bad.length === 0, cr.n + ' checked ' + cr.bad.slice(0, 6).join(' | '));
  const of = await overflow(p);
  ok(tag + ' no horizontal scroll', of.sw <= of.cw && of.wide.length === 0, JSON.stringify(of));
  const im = await imgs(p);
  ok(tag + ' every image decodes', im.every((i) => i.done && i.w > 0), im.filter((i) => !i.w).map((i) => i.src).join(','));
  ok(tag + ' Dilum Sanjaya credit present', /Learn ESP32 by Dilum Sanjaya/.test(await p.locator('footer').innerText()));
  ok(tag + ' no em dashes in visible text', !/\u2014/.test(await p.locator('body').innerText()));
  if (SHOTS && !mobile) {
    await p.evaluate(() => { const s = document.querySelector('#inside'); s.style.height = 'auto'; const pin = s.querySelector('.chip__pin'); pin.style.position = 'relative'; pin.style.height = '900px'; dispatchEvent(new Event('scroll')); scrollTo(0, 0); });
    await p.waitForTimeout(500);
    await p.screenshot({ path: SHOTS + '/desktop-full.png', fullPage: true });
  }
  ok(tag + ' zero console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
  ok(tag + ' zero failed requests', failed.length === 0, failed.slice(0, 4).join(' | '));
  ok(tag + ' no off-site requests', offsite.length === 0, offsite.slice(0, 3).join(' | '));
  await c.close();
}

// reduced motion: no assembly flight, cap shown lifted with the path visible
{
  const { c, p, errors } = await open({ width: 1440, height: 900 }, false, true);
  const s = await st(p);
  ok('reduced motion: bench ready without the animation', s.ready && !s.assembling && s.visible === s.items);
  const ch = await chipAt(p, 0);
  ok('reduced motion: cap shown exploded with the path visible', liftOf(ch) > 100 && ch.drawn === '0');
  ok('reduced motion: zero console errors', errors.length === 0, errors.join(' | '));
  await c.close();
}
await b.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASS');
process.exit(fails ? 1 : 0);
