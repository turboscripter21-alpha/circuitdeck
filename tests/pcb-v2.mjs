// Landing PCB v2 (/welcome/pcb/): loads clean, live Pi 5 drags, theme switch,
// AA contrast, no overflow, every image decodes; saves screenshots.
//   python3 serve.py 8317 &  BASE=http://127.0.0.1:8317 SHOTS=../circuitsim-landing-shots/pcb-v2 node tests/pcb-v2.mjs
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const SHOTS = process.env.SHOTS || '';
const KNOWN = [/Multiple instances of Three\.js/];
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fails = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? ' (' + i + ')' : '')); if (!c) fails++; };

async function open(vp, mobile, theme) {
  const c = await b.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });
  if (theme) await c.addInitScript((t) => localStorage.setItem('cs-pcb-theme', t), theme);
  const errors = [], failed = [], offsite = [];
  await c.route(() => true, (r) => { const u = r.request().url(); if (u.startsWith(BASE) || /^(blob|data):/.test(u)) return r.continue(); offsite.push(u); return r.abort(); });
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !KNOWN.some((k) => k.test(m.text()))) errors.push(m.text()); });
  p.on('response', (r) => { if (r.status() >= 400) failed.push(r.status() + ' ' + r.url()); });
  p.on('requestfailed', (r) => { if (r.url().startsWith(BASE)) failed.push('failed ' + r.url()); });
  await p.goto(BASE + '/welcome/pcb/', { waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelector('.bench')?.dataset.state === 'live', null, { timeout: 90000 });
  await p.waitForTimeout(1500);
  return { c, p, errors, failed, offsite };
}
const settleAll = async (p) => {
  await p.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } scrollTo(0, 0); });
  await p.evaluate(() => Promise.all([...document.images].map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}); })));
  await p.waitForTimeout(400);
};
const contrast = (p) => p.evaluate(() => {
  const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const [r, g, bb] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bb; };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; const a = c.match(/[\d.]+/g); if (a && (a.length < 4 || +a[3] > 0.5)) return c; } return getComputedStyle(document.body).backgroundColor; };
  const bad = []; let n = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement; if (!walker.currentNode.textContent.trim() || seen.has(el)) continue; seen.add(el);
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (!r.width || cs.visibility === 'hidden' || cs.display === 'none' || el.closest('.skip')) continue;
    const L1 = lum(cs.color), L2 = lum(bgOf(el)); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700; const large = size >= 24 || (bold && size >= 18.66);
    n++; if (ratio < (large ? 3 : 4.5)) bad.push(el.tagName + '.' + el.className + ' ' + ratio.toFixed(2) + ' "' + el.textContent.trim().slice(0, 30) + '"');
  }
  return { n, bad };
});
const imgs = (p) => p.evaluate(() => [...document.images].map((i) => ({ src: i.currentSrc || i.src, w: i.naturalWidth, done: i.complete })));
const overflow = (p) => p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, wide: [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) && !e.closest('.bus__list'); }).map((e) => e.tagName + '.' + e.className).slice(0, 5) }));

for (const [label, vp, mobile] of [['desktop', { width: 1440, height: 900 }, false], ['phone', { width: 390, height: 844 }, true]]) {
  for (const theme of ['black', 'green']) {
    const { c, p, errors, failed, offsite } = await open(vp, mobile, theme);
    const tag = label + '/' + theme;
    ok(tag + ' theme applied', (await p.evaluate(() => document.documentElement.dataset.theme)) === theme);
    if (SHOTS && theme === 'black' && label === 'desktop') await p.screenshot({ path: SHOTS + '/desktop-hero-dark.png' });
    if (SHOTS && theme === 'green' && label === 'desktop') await p.screenshot({ path: SHOTS + '/desktop-hero-green.png' });
    if (SHOTS && theme === 'black' && label === 'phone') await p.screenshot({ path: SHOTS + '/mobile-hero-dark.png' });
    if (SHOTS && theme === 'green' && label === 'phone') await p.screenshot({ path: SHOTS + '/mobile-hero-green.png' });
    // drag the Pi 5
    const before = (await p.evaluate(() => window.__pcb.view())).user;
    const box = await p.locator('.bench__stage').boundingBox();
    const y = box.y + box.height / 2, x = box.x + box.width / 2;
    if (mobile) {
      await p.locator('[data-turn="1"]').tap(); await p.locator('[data-turn="1"]').tap();
    } else {
      await p.mouse.move(x - 120, y); await p.mouse.down();
      for (let i = 1; i <= 12; i++) await p.mouse.move(x - 120 + i * 20, y);
      await p.mouse.up();
    }
    await p.waitForTimeout(800);
    const after = (await p.evaluate(() => window.__pcb.view())).user;
    ok(tag + ' Pi 5 turns (' + (mobile ? 'buttons' : 'drag') + ')', Math.abs(after - before) > 0.4, before + ' -> ' + after);
    await p.locator('.bench__stage').focus(); await p.keyboard.press('ArrowLeft');
    ok(tag + ' arrow key turns', Math.abs((await p.evaluate(() => window.__pcb.view())).user - after) > 0.2);
    await settleAll(p);
    const im = await imgs(p);
    ok(tag + ' all images decode', im.every((i) => i.w > 0), im.filter((i) => !i.w).map((i) => i.src).join(' ') + ' n=' + im.length);
    const ov = await overflow(p);
    ok(tag + ' no horizontal overflow', ov.sw <= ov.cw && ov.wide.length === 0, JSON.stringify(ov));
    const ct = await contrast(p);
    ok(tag + ' WCAG AA text contrast', ct.bad.length === 0, ct.n + ' text nodes ' + ct.bad.join('; '));
    if (!mobile) {
      const small = await p.evaluate(() => [...document.querySelectorAll('a, button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height < 40 && !e.closest('.foot__credit'); }).map((e) => e.textContent.trim().slice(0, 20)));
      ok(tag + ' controls at least 40px tall', small.length === 0, small.join('|'));
    } else {
      const small = await p.evaluate(() => [...document.querySelectorAll('a, button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 44) && !e.closest('.foot__credit'); }).map((e) => e.textContent.trim().slice(0, 20) + ':' + Math.round(e.getBoundingClientRect().height)));
      ok(tag + ' tap targets 44px', small.length === 0, small.join('|'));
    }
    // theme switch both ways
    const other = theme === 'black' ? 'green' : 'black';
    const bg0 = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await p.locator('[data-set-theme="' + other + '"]').click();
    await p.waitForFunction((want) => getComputedStyle(document.body).backgroundColor === want, other === 'green' ? 'rgb(15, 61, 46)' : 'rgb(10, 13, 12)', { timeout: 8000 }).catch(() => {});
    const s = await p.evaluate(() => ({ t: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor, v: getComputedStyle(document.body).getPropertyValue('--bg'), pressed: document.querySelector('[aria-pressed="true"]').dataset.setTheme, saved: localStorage.getItem('cs-pcb-theme') }));
    ok(tag + ' theme toggle -> ' + other, s.t === other && s.pressed === other && s.saved === other && s.bg !== bg0, JSON.stringify(s));
    const ct2 = await contrast(p);
    ok(tag + ' contrast after toggle', ct2.bad.length === 0, ct2.bad.join('; '));
    await p.locator('[data-set-theme="' + theme + '"]').click();
    await p.waitForFunction((want) => getComputedStyle(document.body).backgroundColor === want, theme === 'green' ? 'rgb(15, 61, 46)' : 'rgb(10, 13, 12)', { timeout: 8000 }).catch(() => {});
    ok(tag + ' credit to Dilum Sanjaya', /Learn ESP32 by Dilum Sanjaya/.test(await p.locator('.foot').innerText()));
    if (SHOTS && theme === 'black' && label === 'desktop') { await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400); await p.screenshot({ path: SHOTS + '/desktop-full-dark.png', fullPage: true }); }
    if (SHOTS && theme === 'green' && label === 'desktop') { await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400); await p.screenshot({ path: SHOTS + '/desktop-full-green.png', fullPage: true }); }
    const links = await p.evaluate(() => [...new Set([...document.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href')))]);
    const badL = []; for (const h of links) { const r = await p.request.get(BASE + h); if (r.status() !== 200) badL.push(h + ' ' + r.status()); }
    ok(tag + ' internal links resolve', badL.length === 0, links.length + ' ' + badL.join(','));
    ok(tag + ' zero console errors', errors.length === 0, errors.join(' | '));
    ok(tag + ' zero failed requests', failed.length === 0, failed.join(' | '));
    ok(tag + ' no off-site requests', offsite.length === 0, offsite.join(' '));
    await c.close();
  }
}
await b.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASS');
process.exit(fails ? 1 : 0);
