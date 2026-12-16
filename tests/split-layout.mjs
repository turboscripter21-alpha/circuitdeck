// Layout check for /welcome/split/ across landscape tablets, short landscape phones, portrait and desktop.
// Reports text/controls whose box crosses the page edge or the divider, text that overlaps a 3D canvas,
// and text clipped by its own box or an ancestor.   BASE=http://127.0.0.1:8372 node tests/split-layout.mjs [tag]
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8372';
const SHOTS = process.env.SHOTS || '';
const VPS = [[1280, 720], [1024, 600], [915, 412], [1180, 820], [1366, 768], [412, 915], [1440, 900]];
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const POS = [['hero', null, 0], ['code', 'code', 0.2], ['led', 'led', 0.03], ['led', 'led', 0.5], ['led', 'led', 0.92], ['pi5', 'pi5', 0.1], ['start', 'start', 0.0], ['start', 'start', 1]];
let total = 0;
for (const [w, h] of VPS) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const p = await c.newPage();
  await p.goto(BASE + '/welcome/split/?theme=cream', { waitUntil: 'load' });
  await p.addStyleTag({ content: 'html{scroll-behavior:auto !important}' });
  await p.waitForTimeout(1500);
  const issues = new Set();
  for (const [name, id, t] of POS) {
    await p.evaluate(async ([id, t]) => {
      if (!id) scrollTo(0, 0); else { const el = document.getElementById(id); const top = el.getBoundingClientRect().top + scrollY; const pin = el.dataset.scAct === 'pin'; scrollTo(0, pin ? top + t * (el.offsetHeight - innerHeight) : top + t * el.offsetHeight - (t ? innerHeight * 0.2 : 0)); }
      await new Promise((r) => setTimeout(r, 700));
    }, [id, t]);
    await p.waitForTimeout(600);
    const found = await p.evaluate(([name, w]) => {
      const out = [];
      const phone = innerWidth <= 860;
      const sv = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--split')); const split = Number.isFinite(sv) ? sv : 50;
      const dx = split / 100 * innerWidth;
      const vis = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); o *= +cs.opacity; if (cs.visibility === 'hidden' || cs.display === 'none') return false; } return o > 0.15; };
      const canv = [...document.querySelectorAll('.stage3d canvas')].filter((cv) => vis(cv)).map((cv) => {
          const r = cv.getBoundingClientRect(); let mask = null;
          try { const t = document.createElement('canvas'); t.width = cv.width; t.height = cv.height; const x = t.getContext('2d'); x.drawImage(cv, 0, 0); mask = { d: x.getImageData(0, 0, t.width, t.height).data, w: t.width, h: t.height }; } catch {}
          return { r, mask, sx: cv.width / r.width, sy: cv.height / r.height };
        });
      const label = (el) => (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : el.tagName) + ' "' + el.textContent.trim().replace(/\s+/g, ' ').slice(0, 28) + '"';
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const seen = new Set();
      while (walker.nextNode()) {
        const tn = walker.currentNode; if (!tn.textContent.trim()) continue;
        const el = tn.parentElement; if (seen.has(el) || el.closest('svg') || el.closest('.vh') || el.closest('.skip') || el.closest('[aria-hidden="true"]')) continue; seen.add(el);
        if (!vis(el)) continue;
        const rg = document.createRange(); rg.selectNodeContents(tn); const r = rg.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (r.bottom < 0 || r.top > innerHeight) continue;
        const L = label(el);
        if (r.left < -1 || r.right > innerWidth + 1) out.push(name + ' edge: ' + L + ' [' + Math.round(r.left) + ',' + Math.round(r.right) + ']');
        { const st = el.closest('.led__stage, .start__stage, .hero'); if (st) { const q = st.getBoundingClientRect(); const pinned = q.top >= -1 && q.top < innerHeight * 0.5 && q.bottom <= innerHeight + 1; if (pinned && ((r.top < -1 && r.bottom > 0) || (r.bottom > innerHeight + 1 && r.top < innerHeight))) out.push(name + ' cut at screen edge: ' + L); } }
        if (!phone && split > 6) {
          const cx = (r.left + r.right) / 2;
          const inDesk = el.closest('.half--desk, .led__desk, .divider__lab--desk, .start__desk');
          const inWeb = el.closest('.half--web, .led__web, .start__copy');
          if ((inDesk && r.right > dx - 4) || (inWeb && r.left < dx + 4)) out.push(name + ' divider(' + Math.round(dx) + '): ' + L + ' [' + Math.round(r.left) + ',' + Math.round(r.right) + ']');
        }
        for (const cv of canv) {
          const c = cv.r;
          const x0 = Math.max(r.left, c.left), x1 = Math.min(r.right, c.right), y0 = Math.max(r.top, c.top), y1 = Math.min(r.bottom, c.bottom);
          if (x1 - x0 <= 4 || y1 - y0 <= 4 || el.closest('.stage3d')) continue;
          let hit = !cv.mask;
          if (cv.mask) { let n = 0; for (let y = y0; y < y1 && !hit; y += 3) for (let x = x0; x < x1; x += 3) { const px = Math.floor((x - c.left) * cv.sx), py = Math.floor((y - c.top) * cv.sy); if (cv.mask.d[(py * cv.mask.w + px) * 4 + 3] > 30 && ++n > 3) { hit = true; break; } } }
          if (hit) out.push(name + ' over-board: ' + L + (cv.mask ? '' : ' (no mask)'));
        }
        // clipped by an ancestor with hidden overflow, or by its own box
        for (let a = el; a && a !== document.body; a = a.parentElement) {
          const cs = getComputedStyle(a); if (cs.overflow === 'visible' && cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
          if (cs.clipPath && cs.clipPath !== 'none' && a.classList.contains('start__desk')) continue;
          const q = a.getBoundingClientRect();
          if (r.left < q.left - 1 || r.right > q.right + 1 || (r.bottom > q.bottom + 1 && q.bottom < innerHeight) || (r.top < q.top - 1 && q.top > 0)) { out.push(name + ' clipped-by .' + (a.className || a.tagName) + ': ' + L); break; }
        }
      }
      for (const el of document.querySelectorAll('.btn, .chip, #paintBtn')) {
        if (!vis(el)) continue; const r = el.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) continue;
        if (r.left < -1 || r.right > innerWidth + 1) out.push(name + ' edge: ' + label(el));
        if (!phone && split > 6 && el.closest('.start__copy, .half--web') && r.left < dx + 4) out.push(name + ' divider: ' + label(el));
      }
      for (const el of document.querySelectorAll('.sketch, .path, .bench, .led__bench, .ctas, .steps')) {
        if (!vis(el)) continue; const r = el.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
        const L = label(el);
        if (r.left < -1 || r.right > innerWidth + 1) out.push(name + ' edge: ' + L + ' [' + Math.round(r.left) + ',' + Math.round(r.right) + ']');
        if (!phone && split > 6 && ((el.closest('.half--desk, .led__desk') && r.right > dx - 4) || (el.closest('.half--web, .led__web, .start__copy') && r.left < dx + 4))) out.push(name + ' divider(' + Math.round(dx) + '): ' + L);
      }
      // pinned stages must sit fully in view (content not cut at top or bottom)
      for (const st of document.querySelectorAll('.led__stage, .start__stage')) { const r = st.getBoundingClientRect(); if (r.top < -1 && r.bottom > innerHeight * 0.5) out.push(name + ' stage cut at top ' + Math.round(r.top)); }
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push(name + ' horizontal scroll ' + document.documentElement.scrollWidth);
      return out;
    }, [name + (id ? '@' + t : ''), w]);
    found.forEach((f) => issues.add(f));
  }
  total += issues.size;
  console.log((issues.size ? 'FAIL ' : 'PASS ') + w + 'x' + h + ': ' + issues.size + ' issues');
  [...issues].forEach((i) => console.log('   ' + i));
  await c.close();
}
await b.close();
console.log('total issues ' + total);
