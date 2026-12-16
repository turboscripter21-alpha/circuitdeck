// Landing PCB v2 (/welcome/pcb/): loads clean, live Pi 5 drags, theme switch,
// AA contrast, no overflow, every image decodes, the pinout explorer and the
// code + LED bench work, no cream app screenshots; saves screenshots.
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


const cardsTest = async (p, tag, mobile) => {
  const ex = p.locator('[data-explorer]');
  await ex.scrollIntoViewIfNeeded();
  // board tabs
  const specText = () => p.locator('[data-spec]').innerText();
  ok(tag + ' explorer starts on ESP32', /WROOM-32/.test(await specText()) && (await p.locator('[data-pins] .pin').count()) === 12);
  await p.locator('[data-board-tab="s3"]').click();
  ok(tag + ' ESP32-S3 tab shows S3 specs', /ESP32-S3/.test(await specText()) && (await p.locator('#bt-s3').getAttribute('aria-selected')) === 'true' && (await p.locator('#bt-esp32').getAttribute('aria-selected')) === 'false');
  await p.locator('[data-board-tab="pi5"]').click();
  ok(tag + ' Pi 5 tab shows 20 header pins', /BCM2712/.test(await specText()) && (await p.locator('[data-pins] .pin').count()) === 20);
  await p.locator('[data-board-tab="esp32"]').click();
  // click a pin: selected, readout names it, same-rail pins light up
  const gnd = p.locator('[data-pins] .pin[data-k="gnd"]').first();
  await gnd.click();
  ok(tag + ' clicking a pin selects it and shows its function', (await gnd.getAttribute('aria-pressed')) === 'true' && /Ground/.test(await p.locator('[data-readout]').innerText()));
  await p.locator('[data-board-tab="pi5"]').click();
  await p.locator('[data-pins] .pin[data-k="i2c"]').first().click();
  const rail = await p.locator('[data-pins] .pin.is-rail').count();
  ok(tag + ' same-rail pins are highlighted', rail === 1 && /I2C/.test(await p.locator('[data-readout]').innerText()), 'rail pins ' + rail);
  await p.locator('[data-pins] .pin[data-k="gnd"]').first().click();
  ok(tag + ' Pi ground rail highlights the other grounds', (await p.locator('[data-pins] .pin.is-rail').count()) === 3);
  await p.locator('[data-board-tab="esp32"]').click();
  // code tabs
  const code = () => p.locator('[data-code]').innerText();
  ok(tag + ' code starts as blink.ino', /void loop/.test(await code()) && (await p.locator('[data-filename]').innerText()) === 'blink.ino');
  ok(tag + ' code is syntax highlighted', (await p.locator('[data-code] .k').count()) > 5 && (await p.locator('[data-code] .f').count()) > 3 && (await p.locator('[data-code] .n').count()) > 2 && (await p.locator('[data-code] .c').count()) >= 1);
  await p.locator('[data-code-tab="py"]').click();
  ok(tag + ' MicroPython tab shows blink.py', /while True/.test(await code()) && (await p.locator('[data-filename]').innerText()) === 'blink.py' && (await p.locator('#ct-py').getAttribute('aria-selected')) === 'true');
  await p.locator('[data-code-tab="cpp"]').click();
  // run / stop
  const led = () => p.evaluate(() => ({ a: document.querySelector('[data-led="a"]').classList.contains('is-on'), b: document.querySelector('[data-led="b"]').classList.contains('is-on') }));
  const idle = await led();
  await p.locator('[data-run]').click();
  const s1 = await led(); const t1 = await p.locator('[data-status]').innerText();
  await p.waitForTimeout(650);
  const s2 = await led(); const t2 = await p.locator('[data-status]').innerText();
  ok(tag + ' Run lights the LEDs and they alternate', !idle.a && !idle.b && s1.a !== s1.b && s2.a !== s2.b && s1.a !== s2.a && t1 !== t2 && /GPIO2=/.test(t2), JSON.stringify({ idle, s1, s2, t1, t2 }));
  ok(tag + ' button reads Stop while running', (await p.locator('[data-run-t]').innerText()) === 'Stop');
  await p.locator('[data-run]').click(); await p.waitForTimeout(150);
  const off = await led();
  ok(tag + ' Stop turns both LEDs off', !off.a && !off.b && (await p.locator('[data-run-t]').innerText()) === 'Run' && /stopped/.test(await p.locator('[data-status]').innerText()));
  // no cream app screenshots anywhere on the page
  const shots = await p.evaluate(() => [...document.images].map((i) => i.currentSrc).filter((s) => /\/shots\//.test(s)));
  ok(tag + ' no app screenshots on the page', shots.length === 0, shots.join(' '));
  const bad = await p.evaluate(() => document.documentElement.outerHTML.includes('welcome/shots') || /shots\/[a-z0-9]+-(640|1200)/.test(document.documentElement.outerHTML));
  ok(tag + ' no screenshot references in markup', !bad);
};
const bentoShot = async (p, file) => {
  await p.locator('[data-board-tab="esp32"]').click();
  await p.locator('[data-run]').click(); await p.waitForTimeout(200);
  await p.locator('#features').scrollIntoViewIfNeeded(); const hide = await p.addStyleTag({ content: '.top{visibility:hidden!important}' }); await p.waitForTimeout(300);
  await p.locator('#features').screenshot({ path: file }); await hide.evaluate((e) => e.remove());
  await p.locator('[data-run]').click();
};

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
    await cardsTest(p, tag, mobile);
    if (SHOTS && theme === 'black' && label === 'desktop') await bentoShot(p, SHOTS + '/bento-dark.png');
    if (SHOTS && theme === 'green' && label === 'desktop') await bentoShot(p, SHOTS + '/bento-green.png');
    if (SHOTS && theme === 'black' && label === 'phone') await bentoShot(p, SHOTS + '/mobile-bento-dark.png');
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
    if (SHOTS && theme === 'black' && label === 'desktop') { await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400); await p.screenshot({ path: SHOTS + '/desktop-full-dark-v2.png', fullPage: true }); }
    if (SHOTS && theme === 'green' && label === 'desktop') { await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400); await p.screenshot({ path: SHOTS + '/desktop-full-green-v2.png', fullPage: true }); }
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
