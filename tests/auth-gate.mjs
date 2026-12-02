// Auth gate. With the real Firebase config the forced gate shows an enabled Google button;
// with a placeholder config (served here by a route override) it shows the developer notice
// and the localhost-only bypass; with the Firebase CDN unreachable it fails closed with a
// message; Playwright auto-bypasses so the rest of the suite can still reach the app.
// The Firebase SDK is loaded from the gstatic CDN, so this test needs internet access.
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const b = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

const R = [];
let fails = 0;
const ok = (name, cond, info = '') => {
  R.push(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? ` — ${info}` : ''}`);
  if (!cond) fails++;
  console.log(R.at(-1));
};

const PLACEHOLDER_CONFIG = `export const firebaseConfig = { apiKey: 'REPLACE_ME', authDomain: 'REPLACE_ME', projectId: 'REPLACE_ME', storageBucket: 'REPLACE_ME', messagingSenderId: 'REPLACE_ME', appId: 'REPLACE_ME' };
export function isFirebaseConfigured() { return false; }`;
const FIREBASE_CDN = /^https:\/\/www\.gstatic\.com\/firebasejs\/11\.6\.0\/firebase-(app|auth)\.js$/;

// config: 'real' (the repo's file) | 'placeholder'; cdn: true lets the Firebase SDK modules through
async function open(path, { force = false, routeOffsite = true, config = 'real', cdn = true } = {}) {
  const c = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const blocked = [];
  const errors = [];
  const warns = [];
  if (routeOffsite) {
    await c.route(() => true, (r) => {
      const u = r.request().url();
      if (config === 'placeholder' && u.startsWith(BASE) && u.split('?')[0].endsWith('/shared/firebase-config.js')) {
        return r.fulfill({ status: 200, contentType: 'text/javascript', body: PLACEHOLDER_CONFIG });
      }
      if (u.startsWith(BASE) || /^(blob|data):/.test(u)) return r.continue();
      if (cdn && FIREBASE_CDN.test(u)) return r.continue();
      blocked.push(u);
      return r.abort();
    });
  }
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  p.on('console', (m) => {
    const text = m.text();
    // Chromium logs the 404 document itself as a console error; that is expected
    // when we open a missing path to check the site's 404 page.
    if (m.type() === 'error' && !(path.includes('no-such') && /404/.test(text))) {
      errors.push('console ' + text);
    }
    if (m.type() === 'warning') warns.push(text);
  });
  const url = force ? `${BASE}${path}${path.includes('?') ? '&' : '?'}auth=force` : BASE + path;
  const resp = await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  return { c, p, status: resp?.status(), errors, warns, blocked };
}

const NOTICE_RE = /Firebase is not configured yet/;
const PAGES = ['/', '/sandbox/', '/pi5/', '/tinyml/', '/canvas/', '/gallery/', '/no-such-page'];

// 1a. Forced gate on every page, real config
for (const path of PAGES) {
  const { c, p, status, errors, blocked } = await open(path, { force: true });
  await p.waitForSelector('#cd-auth-gate', { timeout: 15000 });
  await p.waitForFunction(() => window.CircuitSimAuth?.isConfigured?.(), null, { timeout: 15000 });
  await p.waitForTimeout(1500); // let the SDK load and report the signed-out state
  const info = await p.evaluate(() => {
    const gate = document.getElementById('cd-auth-gate');
    const google = gate?.querySelector('[data-auth="google"]');
    return {
      title: document.title,
      ok: document.documentElement.classList.contains('cd-auth-ok'),
      hidden: !!gate?.hidden,
      heading: gate?.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim(),
      google: google?.textContent.replace(/\s+/g, ' ').trim(),
      googleDisabled: !!google?.disabled,
      hasBypass: !!gate?.querySelector('[data-auth="bypass"]'),
      hasDev: !!gate?.querySelector('[data-auth-dev]'),
      hasSlot: !!gate?.querySelector('[data-auth-providers]'),
      err: gate?.querySelector('.cd-auth-err')?.hidden === false ? gate.querySelector('.cd-auth-err').textContent : '',
      chip: !!document.querySelector('.cd-user'),
      configured: window.CircuitSimAuth?.isConfigured?.() === true,
    };
  });
  const expectStatus = path === '/no-such-page' ? 404 : 200;
  ok(`${path} ?auth=force status ${expectStatus}`, status === expectStatus, `got ${status}`);
  ok(`${path} gate visible`, info.hidden === false && info.ok === false, JSON.stringify({ hidden: info.hidden, ok: info.ok }));
  ok(`${path} real config: heading + enabled Google + slot, no dev notice, no bypass, no error`, info.configured && info.heading === 'CIRCUIT SIM' && /Continue with Google/.test(info.google) && !info.googleDisabled && info.hasSlot && !info.hasDev && !info.hasBypass && !info.err && !info.chip, JSON.stringify(info));
  ok(`${path} title still Circuit Sim`, /Circuit Sim/.test(info.title), info.title);
  ok(`${path} no unexpected errors`, errors.length === 0 && blocked.length === 0, JSON.stringify({ errors, blocked }));
  await c.close();
}

// 1b. Forced gate, placeholder config: developer notice, disabled Google, localhost bypass
for (const path of ['/', '/sandbox/', '/canvas/', '/no-such-page']) {
  const { c, p, status, errors, warns, blocked } = await open(path, { force: true, config: 'placeholder', cdn: false });
  await p.waitForSelector('#cd-auth-gate', { timeout: 15000 });
  const info = await p.evaluate(() => {
    const gate = document.getElementById('cd-auth-gate');
    const google = gate?.querySelector('[data-auth="google"]');
    return {
      hidden: !!gate?.hidden,
      ok: document.documentElement.classList.contains('cd-auth-ok'),
      googleDisabled: !!google?.disabled,
      hasBypass: !!gate?.querySelector('[data-auth="bypass"]'),
      hasDev: !!gate?.querySelector('[data-auth-dev]'),
      configured: window.CircuitSimAuth?.isConfigured?.() === true,
    };
  });
  ok(`${path} placeholder: notice + disabled Google + bypass`, status === (path === '/no-such-page' ? 404 : 200) && !info.hidden && !info.ok && info.googleDisabled && info.hasDev && info.hasBypass && !info.configured, JSON.stringify(info));
  ok(`${path} placeholder: console notice, no errors, nothing off-site requested`, warns.some((w) => NOTICE_RE.test(w)) && errors.length === 0 && blocked.length === 0, JSON.stringify({ warns, errors, blocked }));
  await c.close();
}

// 1c. Forced gate, Firebase CDN unreachable: fails closed with a readable message (no blank page)
{
  const { c, p, errors } = await open('/gallery/', { force: true, cdn: false });
  await p.waitForSelector('#cd-auth-gate', { timeout: 15000 });
  await p.waitForFunction(() => document.querySelector('#cd-auth-gate .cd-auth-err')?.hidden === false, null, { timeout: 15000 });
  const r = await p.evaluate(() => ({
    ok: document.documentElement.classList.contains('cd-auth-ok'),
    err: document.querySelector('#cd-auth-gate .cd-auth-err').textContent,
    googleDisabled: document.querySelector('#cd-auth-gate [data-auth="google"]').disabled,
  }));
  ok('CDN blocked: gate stays closed, Google disabled, message shown', !r.ok && r.googleDisabled && /Could not load the sign-in service/.test(r.err), JSON.stringify(r));
  ok('CDN blocked: only the expected failed-load errors', errors.every((e) => /Failed to load resource|ERR_FAILED/.test(e)), JSON.stringify(errors));
  await c.close();
}

// 2. Bypass button unlocks the app (forced gate, then click)
{
  const { c, p, errors } = await open('/gallery/', { force: true, config: 'placeholder', cdn: false });
  await p.waitForSelector('[data-auth="bypass"]');
  await p.click('[data-auth="bypass"]');
  await p.waitForFunction(() => document.documentElement.classList.contains('cd-auth-ok'));
  const r = await p.evaluate(() => ({
    ok: document.documentElement.classList.contains('cd-auth-ok'),
    gateHidden: !!document.getElementById('cd-auth-gate')?.hidden,
    h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim(),
    bypassed: window.CircuitSimAuth?.bypassed?.() === true,
  }));
  ok('bypass unlocks gallery (placeholder config, localhost only)', r.ok && r.gateHidden && /CIRCUIT SIM/.test(r.h1) && r.bypassed, JSON.stringify(r));
  ok('bypass: no errors', errors.length === 0, JSON.stringify(errors));
  await c.close();
}

// 3. Playwright auto-bypass (no ?auth=force): app is usable, like the rest of the suite
for (const path of ['/', '/sandbox/', '/pi5/', '/gallery/']) {
  const { c, p, errors, blocked } = await open(path, { force: false });
  try {
    await p.waitForFunction(() => document.documentElement.classList.contains('cd-auth-ok'), null, { timeout: 15000 });
    if (path !== '/gallery/') {
      await p.waitForFunction(() => !document.documentElement.classList.contains('is-loading'), null, { timeout: 60000 });
    } else {
      await p.waitForTimeout(800);
    }
  } catch (e) {
    ok(`${path} auto-bypass wait`, false, e.message);
    await c.close();
    continue;
  }
  const r = await p.evaluate(() => ({
    ok: document.documentElement.classList.contains('cd-auth-ok'),
    gate: document.getElementById('cd-auth-gate'),
    hidden: !!document.getElementById('cd-auth-gate')?.hidden,
    title: document.title,
    h1: document.querySelector('header .brand-text h1, .brand-text h1, h1')?.innerText.replace(/\s+/g, ' ').trim(),
  }));
  const gateGone = !r.gate || r.hidden;
  ok(`${path} auto-bypass app visible`, r.ok && gateGone && /Circuit Sim/.test(r.title) && /CIRCUIT SIM/.test(r.h1), JSON.stringify(r));
  ok(`${path} auto-bypass no errors`, errors.length === 0 && blocked.length === 0, JSON.stringify({ errors, blocked }));
  await p.waitForTimeout(1500);
  const sync = await p.evaluate(() => ({ chip: !!document.querySelector('.cd-user'), handle: !!window.CircuitSimSync, metaKeys: Object.keys(localStorage).filter((k) => k.startsWith('circuitdeck:sync:')) }));
  ok(`${path} auto-bypass: no account, so cloud sync stays off and nothing is written`, !sync.chip && !sync.handle && sync.metaKeys.length === 0, JSON.stringify(sync));
  await c.close();
}

console.log(`\nRESULT ${R.filter((l) => l.startsWith('PASS')).length} / ${R.length} pass`);
await b.close();
process.exit(fails ? 1 : 0);
