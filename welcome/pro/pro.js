/* Circuit Sim, "Pro" landing (/welcome/pro/).
   Built on the Scroll page's engine: the same live 3D desk (pro/scroll3d.js, copied unchanged
   from /welcome/scroll/) and the same scroll-to-camera loop. The page is a set of real
   sections; scroll position becomes a pose value for the 3D camera (native scrolling, no
   scroll-jacking). Variation A: copy on the left, desk on the right. Variation B: centred
   copy on top, the desk framed in a window below, feature cards as wide bottom sheets.
   Signature: the level rail fills as you pass the features and shows the level you pick. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const rm = matchMedia('(prefers-reduced-motion: reduce)');
  let still = rm.matches;
  rm.addEventListener?.('change', () => { still = rm.matches; root.toggleAttribute('data-still', still); measure(); request(); });

  let three = null;
  const stage = $('[data-stage]'), glHost = $('[data-gl]'), poster = $('[data-poster]');
  const variant = root.dataset.v === 'b' ? 'b' : 'a';

  /* ---------------- theme ---------------- */
  const THEMES = { cream: '#f8f1e6', green: '#0f3d2e', black: '#0a0d0c' };
  const KEY = 'cs-landing-theme';
  function applyTheme(t, save) {
    if (!THEMES[t]) t = 'cream';
    root.setAttribute('data-theme', t);
    $('meta[name="theme-color"]').setAttribute('content', THEMES[t]);
    $$('[data-theme-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeSet === t)));
    if (three) three.setClear(THEMES[t]);
    if (save) {
      try { localStorage.setItem(KEY, t); } catch (e) { /* private mode */ }
      const u = new URL(location.href);
      if (u.searchParams.has('theme')) { u.searchParams.set('theme', t); history.replaceState(null, '', u.pathname + u.search + u.hash); }
    }
    request();
  }
  applyTheme(root.getAttribute('data-theme'), false);
  $$('[data-theme-set]').forEach((b) => b.addEventListener('click', () => applyTheme(b.dataset.themeSet, true)));

  /* ---------------- stops ---------------- */
  const SCENE = {
    hero: { led: 'off', oled: 'off', ring: false },
    learn: { led: 'blink', oled: 'off', ring: false },
    playground: { led: 'on', oled: 'temp', ring: false },
    projects: { led: 'on', oled: 'temp', ring: true },
    ai: { led: 'on', oled: 'qr', ring: true },
    level: { led: 'on', oled: 'temp', ring: true },
  };
  const LEN = { hero: 1.45, learn: 1.5, playground: 1.5, projects: 1.5, ai: 2.5, level: 1.4 };
  const W8 = $$('.wp').map((el, i) => ({ el, i, id: el.dataset.wp, card: $('.card', el), side: el.dataset.side, shot: el.dataset.shot === 'hero' ? (variant === 'b' ? 'range' : 'heroA') : el.dataset.shot }));
  W8.forEach((w) => w.el.style.setProperty('--len', LEN[w.id]));
  const IDX = {}; W8.forEach((w) => { IDX[w.id] = w.i; });
  const slot = $('[data-slot]'), frameEl = $('[data-frame]');

  /* ---------------- layout ---------------- */
  let VW = 0, VH = 0, phone = false, regions = [], anchors = [];
  const rail = $('[data-rail]');
  function measure() {
    VW = stage.clientWidth; VH = stage.clientHeight; phone = VW < 760;
    const railH = Math.round(rail.getBoundingClientRect().height);
    const deskBottom = VH - railH - (phone ? 18 : 28);
    const topBar = phone ? 8 : 76;
    const yNow = scrollY;
    const heroB = variant === 'b';
    // B: the window under the hero copy
    if (heroB) {
      const cardH = W8[0].card.getBoundingClientRect().height;
      const top = (phone ? 8 : 84) + cardH + (phone ? 14 : 22);
      slot.style.height = Math.max(160, deskBottom - top - (phone ? 30 : 0)) + 'px';
    }
    for (const w of W8) {
      const r = w.card.getBoundingClientRect();
      w.cardH = r.height; w.cardW = r.width;
      let st;
      if (heroB && w.id === 'hero') st = phone ? 8 : 84;
      else if (heroB) st = VH - railH - (phone ? 22 : 28) - w.cardH;
      else if (phone) st = w.side === 'foot' ? deskBottom - 4 - w.cardH : 8;
      else if (w.side === 'foot') st = deskBottom - 4 - w.cardH;
      else if (w.side === 'centre') st = Math.max(topBar, (deskBottom - w.cardH) / 2);
      else st = Math.max(topBar, (VH - w.cardH) / 2);
      w.st = Math.max(8, Math.round(st));
      w.card.style.setProperty('--st', w.st + 'px');
    }
    for (const w of W8) {
      const r = w.el.getBoundingClientRect();
      w.T = r.top + yNow; w.H = r.height;
      const cr = w.card.getBoundingClientRect();
      w.cardL = cr.left; w.cardR = cr.right;
      w.U = w.T + w.H - w.st - w.cardH;
      const hold = (w.el.dataset.hold || '').split(',').map(Number);
      w.A = w.i === 0 ? 0 : w.T - 0.15 * VH;
      w.B = hold.length === 2 ? w.T + hold[1] * w.H - 0.5 * VH : Math.max(w.A + 0.1 * VH, w.U - 0.3 * VH);
      if (w.i === 0) w.B = Math.max(w.B, 0.08 * VH);
      w.cardTop = w.i === 0 ? Math.max(w.st, w.T + (w.card.offsetTop || 0)) : w.st;
      w.cardBot = w.cardTop + w.cardH;
    }
    regions = W8.map((w) => {
      let r;
      if (heroB && w.id === 'hero') {
        const sr = slot.getBoundingClientRect();
        r = { x: sr.left + 10, y: sr.top + 10, w: sr.width - 20, h: sr.height - 20 };
        if (frameEl) Object.assign(frameEl.style, { left: sr.left + 'px', top: sr.top + 'px', width: sr.width + 'px', height: sr.height + 'px' });
      } else if (heroB) {
        r = { x: 16, y: topBar - (phone ? 0 : 60) + 8, w: VW - 32, h: w.st - topBar - 16 + (phone ? 0 : 60) };
      } else if (w.shot === 'heroB') r = { x: 0, y: 0, w: VW, h: VH };
      else if (phone) {
        r = w.side === 'foot' ? { x: 12, y: 12, w: VW - 24, h: w.st - 24 } : { x: 12, y: w.cardBot + 10, w: VW - 24, h: deskBottom - w.cardBot - 10 };
      } else if (w.side === 'lead') r = { x: w.cardR + 32, y: topBar, w: VW - w.cardR - 64, h: deskBottom - topBar };
      else if (w.side === 'trail') r = { x: 40, y: topBar, w: w.cardL - 80, h: deskBottom - topBar };
      else if (w.side === 'foot') r = { x: 40, y: 40, w: VW - 80, h: w.st - 64 };
      else r = { x: 60, y: 70, w: VW - 120, h: deskBottom - 90 };
      r.w = Math.max(120, r.w); r.h = Math.max(110, r.h);
      return r;
    });
    anchors = [];
    for (const w of W8) { anchors.push([w.A, w.i], [Math.max(w.A + 1, w.B), w.i]); }
    if (three) three.layout(W8.map((w, i) => ({ shot: w.shot, region: regions[i] })));
    placePoster(); placeStill(true);
    gShown = -1;
  }

  function poseFor(y) {
    if (y <= anchors[0][0]) return anchors[0][1];
    for (let k = 1; k < anchors.length; k++) {
      const [y1, g1] = anchors[k];
      if (y <= y1) { const [y0, g0] = anchors[k - 1]; return g0 + (g1 - g0) * ((y - y0) / Math.max(1, y1 - y0)); }
    }
    return anchors[anchors.length - 1][1];
  }
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };

  /* ---------------- level rail (signature) ---------------- */
  const railLinks = $$('[data-rail-to]');
  let railAt = '';
  function railUpdate(y) {
    const mid = y + VH * 0.5;
    let cur = -1;
    railLinks.forEach((a, k) => { const w = W8[IDX[a.dataset.railTo]]; if (mid >= w.T - 0.1 * VH) cur = k; });
    const key = cur + '|' + (level || '');
    if (key === railAt) return;
    railAt = key;
    railLinks.forEach((a, k) => {
      a.classList.toggle('is-passed', k <= cur);
      if (k === cur) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current');
    });
  }
  railLinks.forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    const w = W8[IDX[a.dataset.railTo]];
    scrollTo({ top: w.i === 0 ? 0 : (w.A + w.B) / 2, behavior: still ? 'auto' : 'smooth' });
  }));

  /* ---------------- level check ---------------- */
  const LKEY = 'cs-onboarding-level';
  const LEVELS = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
  let level = null;
  try { const s = localStorage.getItem(LKEY); if (LEVELS[s]) level = s; } catch (e) {}
  const savedEl = $('[data-level-saved]');
  function showLevel() {
    $$('[data-level]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.level === level)));
    if (level) {
      savedEl.hidden = false; savedEl.textContent = 'Your level: ' + LEVELS[level] + '. Pick again to change it.';
      $('[data-rail-level]').textContent = LEVELS[level];
    }
  }
  showLevel();
  $$('[data-level]').forEach((b) => b.addEventListener('click', () => {
    level = b.dataset.level;
    try { localStorage.setItem(LKEY, level); } catch (e) {}
    showLevel(); railAt = ''; railUpdate(scrollY);
    setTimeout(() => { location.href = '/welcome/signin/'; }, still ? 0 : 450);
  }));
  // main CTA: go to the level check step
  $$('[data-start]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    const w = W8[IDX.level];
    scrollTo({ top: (w.A + w.B) / 2, behavior: still ? 'auto' : 'smooth' });
    setTimeout(() => { const f = $('[data-level]'); f && f.focus({ preventScroll: true }); }, still ? 50 : 700);
  }));

  /* ---------------- overlays: part tags and the camera viewfinder ---------------- */
  const tags = $$('[data-tag]'), finder = $('[data-finder]'), lockRect = $('[data-lock-rect]'), lockSvg = $('[data-lock]'), readEl = $('[data-read]');
  function overlays(g, y) {
    const sens = IDX.playground, lens = IDX.ai;
    const wt = still ? (Math.round(g) === sens ? 1 : 0) : clamp(1 - Math.abs(g - sens) * 2.2);
    const wf = still ? (Math.round(g) === lens ? 1 : 0) : clamp(1 - Math.abs(g - lens) * 1.5);
    const L = W8[lens];
    const lockK = still ? 1 : clamp((y - L.A) / Math.max(1, (L.B - L.A) * 0.7));
    finder.style.opacity = wf.toFixed(3);
    finder.classList.toggle('is-on', wf > 0.02);
    finder.classList.toggle('is-flat', !three);
    // B hero: the copper frame fades once the hero is left behind
    if (variant === 'b' && frameEl) frameEl.style.opacity = clamp(1 - g * 1.6).toFixed(3);
    if (!three) { tags.forEach((t) => { t.style.opacity = 0; }); return; }
    const a = three.anchors();
    tags.forEach((t) => {
      const p = a[t.dataset.tag];
      const vis = wt > 0.01 && p && p.x > 0 && p.x < VW && p.y > 0 && p.y < VH;
      t.style.opacity = vis ? wt.toFixed(3) : 0;
      if (vis) t.style.transform = 'translate(' + Math.round(p.x) + 'px,' + Math.round(p.y - 12) + 'px) translate(-50%,-100%)';
    });
    if (wf > 0.02) {
      const xs = a.screen.map((p) => p.x), ys = a.screen.map((p) => p.y);
      const pad = 12, x = Math.min(...xs) - pad, yy = Math.min(...ys) - pad, w = Math.max(...xs) - x + pad, h = Math.max(...ys) - yy + pad;
      lockSvg.setAttribute('viewBox', '0 0 ' + VW + ' ' + VH);
      lockRect.setAttribute('x', x.toFixed(1)); lockRect.setAttribute('y', yy.toFixed(1)); lockRect.setAttribute('width', Math.max(0, w).toFixed(1)); lockRect.setAttribute('height', Math.max(0, h).toFixed(1));
      lockRect.style.strokeDashoffset = (100 - 100 * (wf > 0.9 ? lockK : 0)).toFixed(1);
      const done = wf > 0.9 && lockK > 0.92;
      readEl.classList.toggle('is-on', done);
      readEl.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(yy + h + 10) + 'px)';
    }
  }

  /* ---------------- poster and the no-WebGL stills ---------------- */
  function boxIn(r, ar = 4 / 3, s = 0.96) { let w = r.w * s, h = w / ar; if (h > r.h * s) { h = r.h * s; w = h * ar; } return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h }; }
  const put = (im, b) => Object.assign(im.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
  function placePoster() { if (poster && regions.length) put(poster, boxIn(regions[0], 4 / 3, 0.92)); }
  let stillAt = -1;
  function placeStill(force) {
    if (stage.dataset.mode !== 'still' || !regions.length) return;
    const i = clamp(Math.round(gTarget), 0, W8.length - 1);
    if (i === stillAt && !force) return;
    stillAt = i;
    const which = i >= IDX.projects && i !== IDX.ai ? 'pi5' : 'esp32';
    const b = boxIn(regions[i], 4 / 3, 0.92);
    $$('[data-still-of]').forEach((im) => { const on = im.dataset.stillOf === which; im.classList.toggle('is-on', on); if (on) put(im, b); });
  }

  /* ---------------- the loop ---------------- */
  var gapAvg = 16, moving = 0, dropped = false, ticks = 0, gTarget = 0, gShown = -1, raf = 0, last = 0, sceneAt = -1;
  function request() { if (!raf) raf = requestAnimationFrame(tick); }
  function tick(now) {
    raf = 0; ticks++;
    if (!anchors.length) return;
    const gap = now - (last || now); const dt = Math.min(0.25, gap / 1000); last = now;
    const y = scrollY;
    gTarget = poseFor(y);
    if (still) gShown = Math.round(gTarget);
    else if (gShown < 0) gShown = gTarget;
    else {
      if (gShown !== gTarget && three && gap > 0) { gapAvg = gapAvg * 0.85 + gap * 0.15; if (++moving > 14 && gapAvg > 42 && !dropped) { dropped = true; three.setDpr(1); } }
      gShown += (gTarget - gShown) * (1 - Math.exp(-dt * 11)); if (Math.abs(gTarget - gShown) < 4e-4) gShown = gTarget;
    }
    for (const w of W8) {
      let o = 1;
      if (!still) {
        const fin = w.i === 0 ? 1 : smooth(w.T - 0.78 * VH, w.T - 0.28 * VH, y);
        const fout = w.i === W8.length - 1 ? 0 : smooth(w.U - 0.26 * VH, w.U - 0.02 * VH, y);
        o = clamp(Math.min(fin, 1 - fout));
      }
      if (w.o !== o) { w.o = o; w.card.style.opacity = o.toFixed(3); w.card.style.transform = still || o === 1 ? '' : 'translate3d(0,' + ((1 - o) * 18).toFixed(1) + 'px,0)'; w.card.classList.toggle('is-off', o < 0.25); }
    }
    railUpdate(y);
    const near = clamp(Math.round(gShown), 0, W8.length - 1);
    if (near !== sceneAt && three) { sceneAt = near; three.setScene(SCENE[W8[near].id]); }
    if (three) three.frame(gShown);
    overlays(gShown, y);
    placeStill();
    if (!still && gShown !== gTarget) request();
  }
  addEventListener('scroll', request, { passive: true });
  let w0 = 0, h0 = 0;
  const onResize = () => { if (stage.clientWidth === w0 && stage.clientHeight === h0) return; w0 = stage.clientWidth; h0 = stage.clientHeight; measure(); request(); };
  new ResizeObserver(onResize).observe(stage);
  addEventListener('load', () => { measure(); request(); });
  document.fonts && document.fonts.ready.then(() => { measure(); request(); });

  window.__pro = {
    state: () => ({ ticks, raf: !!raf, mode: stage.dataset.mode || 'loading', variant, theme: root.dataset.theme, still, gTarget: +gTarget.toFixed(3), gShown: +gShown.toFixed(3), phone, level,
      cards: W8.map((w) => +(w.o ?? 1).toFixed(2)), three: three ? three.state() : null }),
    sample: () => (three ? three.sample() : null),
    regions: () => regions, waypoints: () => W8.map((w) => ({ id: w.id, T: w.T, H: w.H, A: w.A, B: w.B, U: w.U, st: w.st })),
  };

  /* ---------------- signed-in label, like /welcome/ ---------------- */
  (async () => {
    try {
      if (!indexedDB.databases) return;
      const dbs = await indexedDB.databases();
      if (!dbs.some((d) => d.name === 'firebaseLocalStorageDb')) return;
      const req = indexedDB.open('firebaseLocalStorageDb');
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('firebaseLocalStorage')) { db.close(); return; }
        const all = db.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').getAllKeys();
        all.onsuccess = () => {
          const signedIn = (all.result || []).some((k) => String(k).startsWith('firebase:authUser:'));
          db.close();
          if (signedIn) $$('[data-signin]').forEach((a) => { a.querySelector('span').textContent = 'Open my dashboard'; a.href = '/welcome/dashboard/'; });
        };
      };
    } catch (e) { /* the default label is fine */ }
  })();

  /* ---------------- the live desk (stills only when there is no WebGL) ---------------- */
  function webglOK() {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
  }
  measure();
  if (webglOK() && !/[?&]gl=0/.test(location.search)) {
    stage.dataset.mode = 'loading';
    const start = () => import('./scroll3d.js').then(async (m) => {
      const t = await m.createDesk(glHost, {
        clearColor: THEMES[root.dataset.theme] || THEMES.cream,
        onRender: () => { if (!stage.classList.contains('is-live')) { stage.classList.add('is-live'); stage.dataset.mode = '3d'; } },
        onWake: () => request(),
      });
      three = t;
      measure();
      sceneAt = -1; gShown = -1;
      request();
    }).catch((err) => {
      console.warn('[pro] 3D desk unavailable, showing stills:', err);
      three = null; useStills();
    });
    if (document.readyState === 'complete') setTimeout(start, 0); else addEventListener('load', () => setTimeout(start, 0), { once: true });
  } else useStills();
  function useStills() { stage.dataset.mode = 'still'; $('[data-stills]').hidden = false; if (poster) poster.hidden = true; $$('[data-still-of]').forEach((im) => { im.loading = 'eager'; }); placeStill(true); request(); }
  request();
})();
