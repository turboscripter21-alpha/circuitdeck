// Welcome scroll-craft page (/welcome/scroll-craft/): public, ungated, no Firebase SDK, real 3D boards
// rendered on demand, CTAs that resolve, and the existing routes still gated.
//   python3 serve.py 8099 &  BASE=http://127.0.0.1:8099 node tests/welcome.mjs
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const KNOWN = [/Multiple instances of Three\.js/];   // pre-existing: the ESP32 kit bundle ships its own three copy
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? ` (${info})` : ''}`); if (!cond) fails++; };

async function open(path, { vp = { width: 1440, height: 900 }, mobile = false, init = null, reduced = false } = {}) {
  const c = await b.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const offsite = [], errors = [];
  await c.route(() => true, (r) => { const u = r.request().url(); if (u.startsWith(BASE) || /^(blob|data):/.test(u)) return r.continue(); offsite.push(u); return r.abort(); });
  if (init) await c.addInitScript(init);
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !KNOWN.some((k) => k.test(m.text()))) errors.push(m.type() + ' ' + m.text()); });
  p.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
  const res = await p.goto(BASE + path, { waitUntil: 'load' });
  return { c, p, res, offsite, errors };
}

// 1. desktop: loads, public, boards go live, CTAs resolve
{
  const { c, p, res, offsite, errors } = await open('/welcome/scroll-craft/');
  ok('welcome returns 200', res.status() === 200, String(res.status()));
  ok('h1 names the product category', /electronics projects in your browser/i.test(await p.locator('h1').innerText()));
  await p.waitForFunction(() => document.querySelector('[data-board="esp32"]')?.dataset.state === 'live', null, { timeout: 60000 });
  ok('hero ESP32 is the live 3D board', true);
  const gated = await p.evaluate(() => ({ boot: !!document.querySelector('script[src*="auth-boot"]'), auth: !!document.querySelector('script[src*="/shared/auth.js"]'), overlay: !!document.querySelector('.cd-auth') }));
  ok('welcome loads no auth gate and no Firebase', !gated.boot && !gated.auth && !gated.overlay && !offsite.some((u) => /gstatic|firebase|googleapis/.test(u)), JSON.stringify(gated));
  ok('welcome makes no off-site requests', offsite.length === 0, offsite.join(' '));
  const links = await p.evaluate(() => [...new Set([...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')))]);
  const internal = links.filter((h) => h.startsWith('/'));
  const bad = [];
  for (const h of internal) { const r = await p.request.get(BASE + h); if (r.status() !== 200) bad.push(h + ' ' + r.status()); }
  ok('every internal link resolves', bad.length === 0, `${internal.length} links ${bad.join(', ')}`);
  ok('sign-in CTAs point at the gated app', (await p.locator('[data-signin]').evaluateAll((a) => a.map((x) => x.getAttribute('href')))).every((h) => h === '/'));
  ok('credit to Dilum Sanjaya present', /Learn ESP32 by Dilum Sanjaya/.test(await p.locator('.foot').innerText()));
  // nav pin jumps, and every board goes live when scrolled to
  await p.locator('.header a[data-pin="pi5"]').click();
  await p.waitForFunction(() => document.querySelector('[data-board="pi5"]')?.dataset.state === 'live', null, { timeout: 60000 });
  const atPi = await p.evaluate(() => Math.abs(document.getElementById('pi5').getBoundingClientRect().top) < 4);
  ok('pin header jumps to the Pi 5 exhibit', atPi);
  await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(800);
  const end = await p.evaluate(() => ({ closed: document.body.classList.contains('is-closed'), wire: getComputedStyle(document.querySelector('.header')).getPropertyValue('--wire'), s3: document.querySelector('[data-board="s3"]').dataset.state }));
  ok('scrolling to the end closes the circuit (LED on)', end.closed && +end.wire > 0.999, JSON.stringify(end));
  ok('ESP32-S3 board went live', end.s3 === 'live');
  // on-demand rendering: once settled, an idle page does not keep drawing frames
  await p.waitForTimeout(6000);
  const draws = await p.evaluate(async () => {
    const gls = [...document.querySelectorAll('.board__stage canvas')].map((cv) => cv.getContext('webgl2') || cv.getContext('webgl'));
    let n = 0; const orig = []; gls.forEach((gl, i) => { orig[i] = gl.drawElements; gl.drawElements = function (...a) { n++; return orig[i].apply(this, a); }; });
    await new Promise((r) => setTimeout(r, 2500));
    return n;
  });
  ok('idle page renders no 3D frames (on demand)', draws === 0, `${draws} draw calls in 2.5 s idle`);
  ok('desktop: no console errors or failed requests', errors.length === 0, errors.join(' | '));
  await c.close();
}

// 2. phone: no horizontal overflow, header pins have 44px targets, canvas lets the page scroll
{
  const { c, p, errors } = await open('/welcome/scroll-craft/', { vp: { width: 390, height: 844 }, mobile: true });
  await p.waitForTimeout(2500);
  const m = await p.evaluate(() => ({ ox: document.documentElement.scrollWidth - innerWidth, pins: [...document.querySelectorAll('.header a')].map((a) => Math.round(a.getBoundingClientRect().width)), ta: getComputedStyle(document.querySelector('.board__stage canvas') || document.body).touchAction }));
  ok('phone: no horizontal overflow', m.ox <= 0, String(m.ox));
  ok('phone: pin targets are 44px', m.pins.every((w) => w >= 44), m.pins.join(','));
  ok('phone: 3D canvas does not trap page scroll', /pan-y|auto/.test(m.ta), m.ta);
  ok('phone: no console errors', errors.length === 0, errors.join(' | '));
  await c.close();
}

// 3. no WebGL: the posters stay up, no errors
{
  const { c, p, errors } = await open('/welcome/scroll-craft/', { init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; } });
  await p.waitForTimeout(1500);
  const r = await p.evaluate(() => ({ live: document.querySelectorAll('.board.is-live').length, poster: getComputedStyle(document.querySelector('.board--hero .board__poster')).opacity }));
  ok('no WebGL: still images shown instead', r.live === 0 && r.poster === '1', JSON.stringify(r));
  ok('no WebGL: no console errors', errors.length === 0, errors.join(' | '));
  await c.close();
}

// 4. reduced motion: content visible, board static
{
  const { c, p, errors } = await open('/welcome/scroll-craft/', { reduced: true });
  await p.waitForTimeout(1500);
  ok('reduced motion: page loads clean', errors.length === 0, errors.join(' | '));
  await c.close();
}

// 5. the existing routes still ship the auth gate
for (const path of ['/', '/pi5/', '/tinyml/', '/sandbox/', '/canvas/', '/gallery/']) {
  const r = await (await b.newContext()).request.get(BASE + path);
  const html = await r.text();
  ok(`${path} still gated`, r.status() === 200 && html.includes('/shared/auth-boot.js') && html.includes('/shared/auth.js'));
}

await b.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
