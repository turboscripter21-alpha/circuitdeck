// Landing "Pro" (/welcome/pro/): professional landing on the Scroll desk and camera.
// Checks: live WebGL renders the boards on desktop (1440) and phone (390) in both variations,
// all three themes via the toggle, localStorage and ?theme=, the level check stores the choice in
// localStorage and continues to /sandbox/, the exact footer, no em dashes, no console errors.
//   python3 serve.py 8491 &  BASE=http://127.0.0.1:8491 node tests/pro.mjs
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8491';
const PATH = '/welcome/pro/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fails = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? ' (' + i + ')' : '')); if (!c) fails++; };
const KNOWN = [/Multiple instances of Three\.js/];
async function open(opts, q = '') {
  const ctx = await b.newContext(opts);
  const p = await ctx.newPage();
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error' && !KNOWN.some((k) => k.test(m.text()))) errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(BASE + PATH + q);
  await p.waitForFunction(() => window.__pro && ['3d', 'still'].includes(window.__pro.state().mode), null, { timeout: 90000 }).catch(() => {});
  await p.waitForTimeout(1500);
  return { ctx, p, errs };
}
const theme = (p) => p.evaluate(() => document.documentElement.dataset.theme);

// 1. WebGL on desktop and phone, both variations
for (const [w, h] of [[1440, 900], [390, 844]]) for (const v of ['a', 'b']) {
  const { ctx, p, errs } = await open({ viewport: { width: w, height: h } }, '?v=' + v);
  const s = await p.evaluate(() => window.__pro.state());
  const smp = await p.evaluate(() => window.__pro.sample());
  ok(`WebGL desk live at ${w}px, v=${v}`, s.mode === '3d' && s.variant === v, 'mode ' + s.mode);
  ok(`boards rendered at ${w}px, v=${v}`, smp && smp.calls > 0 && smp.nonBg / smp.total > 0.02, smp ? `${smp.nonBg}/${smp.total} px, ${smp.calls} calls` : 'no sample');
  ok(`DPR capped at 1.5 at ${w}px, v=${v}`, s.three && s.three.dpr <= 1.5, s.three && String(s.three.dpr));
  ok(`no console errors at ${w}px, v=${v}`, errs.length === 0, errs.join(' | '));
  if (w === 390) ok('no horizontal overflow at 390px, v=' + v, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const text = await p.evaluate(() => document.body.innerText);
  ok(`footer exact at ${w}px, v=${v}`, (await p.evaluate(() => document.querySelector('footer').textContent.trim())) === 'Learn ESP32 by Dilum Sanjaya');
  ok(`no em dashes in visible text at ${w}px, v=${v}`, !text.includes('\u2014'));
  const links = await p.evaluate(() => [...document.querySelectorAll('a')].map((a) => [a.textContent.trim(), a.getAttribute('href')]));
  ok(`Continue with Google -> / and Try the Sandbox -> /sandbox/ at ${w}px, v=${v}`, links.some(([t, h]) => t === 'Continue with Google' && h === '/') && links.some(([t, h]) => t === 'Try the Sandbox' && h === '/sandbox/'));
  await ctx.close();
}

// 2. themes
{
  const { ctx, p } = await open({ viewport: { width: 1280, height: 800 } });
  ok('default theme is cream', (await theme(p)) === 'cream');
  for (const t of ['green', 'black', 'cream']) {
    await p.click(`[data-theme-set="${t}"]`);
    ok(`toggle sets ${t}`, (await theme(p)) === t);
    ok(`toggle saves ${t} in localStorage`, (await p.evaluate(() => localStorage.getItem('cs-landing-theme'))) === t);
  }
  await p.click('[data-theme-set="black"]');
  await p.reload(); await p.waitForTimeout(500);
  ok('theme persists after reload', (await theme(p)) === 'black');
  await ctx.close();
  for (const t of ['green', 'black', 'cream']) {
    const r = await open({ viewport: { width: 1280, height: 800 } }, '?theme=' + t);
    ok(`?theme=${t} applies and is saved`, (await theme(r.p)) === t && (await r.p.evaluate(() => localStorage.getItem('cs-landing-theme'))) === t);
    await r.ctx.close();
  }
  const r = await open({ viewport: { width: 1280, height: 800 } }, '?theme=violet');
  ok('unknown ?theme falls back to cream', (await theme(r.p)) === 'cream');
  await r.ctx.close();
}

// 3. level check
for (const lvl of ['beginner', 'intermediate', 'advanced']) {
  const { ctx, p, errs } = await open({ viewport: { width: 390, height: 844 } });
  if (lvl === 'beginner') {
    await p.click('[data-start]');
    await p.waitForTimeout(1800);
    ok('Get started scrolls to the level check', await p.evaluate(() => { const r = document.querySelector('#level .card').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 && +getComputedStyle(document.querySelector('#level .card')).opacity > 0.9; }));
  } else {
    await p.evaluate(() => { const w = window.__pro.waypoints().find((x) => x.id === 'level'); scrollTo(0, (w.A + w.B) / 2); });
    await p.waitForTimeout(1500);
  }
  await p.locator(`[data-level="${lvl}"]`).scrollIntoViewIfNeeded().catch(() => {});
  await p.click(`[data-level="${lvl}"]`, { force: true });
  await p.waitForURL(/\/sandbox\//, { timeout: 15000 }).catch(() => {});
  const stored = await p.evaluate(() => localStorage.getItem('cs-onboarding-level'));
  ok(`level ${lvl}: stored in localStorage`, stored === lvl, String(stored));
  ok(`level ${lvl}: continues to /sandbox/`, new URL(p.url()).pathname === '/sandbox/', p.url());
  ok(`level ${lvl}: no console errors`, errs.length === 0, errs.join(' | '));
  await ctx.close();
}

await b.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
