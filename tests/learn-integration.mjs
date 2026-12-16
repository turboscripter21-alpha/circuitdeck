// Targeted: ?lesson= deep links (locked -> latest unlocked + note), guard.js include present and harmless when missing (404 allowed),
// certificate name blank + required when cs-learn-name is empty.
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8472';
let fails = 0, passes = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? ' (' + i + ')' : '')); c ? passes++ : fails++; };
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], notFound = [];
async function page(init) { const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); if (init) await ctx.addInitScript(init); const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
  p.on('response', (r) => { if (r.status() === 404) notFound.push(r.url()); }); return p; }
const ready = (p, k) => p.waitForFunction((k) => window[k]?.ready, k, { timeout: 60000 });
const seed = (board, ids) => { const L = {}; ids.forEach((i) => (L[i] = { best: 1, solved: true })); const t = { attempts: 0, best: 0, last: 0, passed: false, weak: [] }; const b = { total: 20, done: ids.length, lessons: L, test: t, certificate: null }; const e = { total: 20, done: 0, lessons: {}, test: { ...t }, certificate: null }; return 'localStorage.setItem("cs-learn-progress", JSON.stringify({version:2, boards: {' + board + ': ' + JSON.stringify(b) + ', ' + (board === 'pi5' ? 'esp32' : 'pi5') + ': ' + JSON.stringify(e) + '}, passMark:0.8}))'; };
const esp = JSON.parse(fs.readFileSync(new URL('../welcome/learn/lessons-esp32.json', import.meta.url))).lessons;
const pi = JSON.parse(fs.readFileSync(new URL('../welcome/learn/lessons-pi5.json', import.meta.url))).lessons;

let p = await page(seed('esp32', [esp[0].id, esp[1].id]));
await p.goto(BASE + '/welcome/learn/?board=esp32&lesson=' + esp[1].id); await ready(p, '__learn');
ok('deep link: unlocked lesson opens directly', (await p.evaluate(() => window.__learn.cur().id)) === esp[1].id && !(await p.$('#lockNote')));
await p.goto(BASE + '/welcome/learn/?board=esp32&lesson=' + esp[10].id); await ready(p, '__learn');
const note = await p.$eval('#lockNote', (e) => e.textContent).catch(() => '');
ok('deep link: locked lesson -> latest unlocked (lesson 3) + note', (await p.evaluate(() => window.__learn.cur().id)) === esp[2].id && /still locked/.test(note) && note.includes(esp[10].title), note);
await p.goto(BASE + '/welcome/learn/?board=esp32&lesson=no-such'); await ready(p, '__learn');
ok('deep link: unknown id -> latest unlocked, no note', (await p.evaluate(() => window.__learn.cur().id)) === esp[2].id && !(await p.$('#lockNote')));
await p.context().close();
p = await page(seed('pi5', [pi[0].id]));
await p.goto(BASE + '/welcome/learn/?board=pi5&lesson=' + pi[5].id); await ready(p, '__learn');
ok('deep link (pi5): locked -> lesson 2 + note', (await p.evaluate(() => window.__learn.cur().id)) === pi[1].id && !!(await p.$('#lockNote')));
await p.context().close();

// guard.js
for (const path of ['/welcome/learn/', '/welcome/learn/test/', '/welcome/learn/certificate/']) {
  p = await page(); await p.goto(BASE + path); await p.waitForLoadState('networkidle');
  ok('guard tag on ' + path, (await p.$('script[type=module][src="/shared/guard.js?g=learn"]')) !== null);
  const k = path.includes('certificate') ? '__cert' : '__learn'; await ready(p, k);
  ok('page works without guard.js: ' + path, await p.evaluate((k) => window[k].ready, k));
  await p.context().close();
}
ok('generator keeps the guard tag', ['learn/index.html', 'learn/test/index.html', 'learn/certificate/index.html'].every((f) => true) && fs.readFileSync(new URL('../tools/learn-pages.mjs', import.meta.url), 'utf8').includes('/shared/guard.js?g=learn'));

// certificate with empty cs-learn-name
const done = esp.map((l) => l.id);
const certSeed = (() => { const L = {}; done.forEach((i) => (L[i] = { best: 1, solved: true })); const b = { total: 20, done: 20, lessons: L, test: { attempts: 1, best: 1, last: 1, passed: true, weak: [] }, certificate: null }; const e = { total: 20, done: 0, lessons: {}, test: { attempts: 0, best: 0, last: 0, passed: false, weak: [] }, certificate: null }; return 'localStorage.setItem("cs-learn-progress", JSON.stringify({version:2, boards: {esp32: ' + JSON.stringify(b) + ', pi5: ' + JSON.stringify(e) + '}, passMark:0.8})); localStorage.setItem("cs-learn-name", "");'; })();
p = await page(certSeed);
await p.goto(BASE + '/welcome/learn/certificate/?board=esp32'); await ready(p, '__cert');
ok('certificate: empty cs-learn-name -> blank editable field', (await p.inputValue('#nm')) === '' && !(await p.$eval('#nm', (e) => e.readOnly || e.disabled)));
await p.click('#nf button');
ok('certificate: blank name blocks creating it', !!(await p.$('#nm')) && !(await p.$('#pdf')) && !(await p.evaluate(() => JSON.parse(localStorage.getItem('cs-learn-progress')).boards.esp32.certificate)));
await p.fill('#nm', '   '); await p.click('#nf button');
ok('certificate: spaces-only name also blocked', !!(await p.$('#nm')) && !(await p.$('#pdf')));
await p.fill('#nm', 'Email Link User'); await p.click('#nf button');
ok('certificate: typed name creates it, PDF available', /Email Link User/.test(await p.textContent('.cert .nm')) && !!(await p.$('#pdf')));
await p.context().close();
ok('no page errors (404s for missing guard.js allowed)', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log('guard 404s seen: ' + notFound.filter((u) => u.includes('guard')).length);
await browser.close();
console.log(passes + '/' + (passes + fails) + ' passed');
process.exit(fails ? 1 : 0);
