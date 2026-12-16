// Certificates (demo-grade): an ID that carries the details plus a checksum, and a tiny PDF writer.
// There is no server, so anyone who reads this file could mint an ID: it proves the details were not
// edited after issue, not who earned them.
const SALT = 'circuit-sim-learn-v1';
const BOARD = { esp32: 'ESP32', pi5: 'Raspberry Pi 5' };
function fnv(s, seed) { let h = seed >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
const check = (payload) => (fnv(payload + '|' + SALT, 2166136261).toString(36) + fnv(SALT + '|' + payload, 2246822519).toString(36)).toUpperCase();
const b64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
export function makeId({ name, board, date, score }) {
  const payload = [String(name).trim().slice(0, 60), board, date, Math.round(score * 100)].join('|');
  return b64(payload) + '-' + check(payload);
}
export function verifyId(id) {
  try {
    const i = String(id || '').lastIndexOf('-'); if (i < 1) return { ok: false };
    const payload = unb64(id.slice(0, i));
    if (check(payload) !== id.slice(i + 1)) return { ok: false };
    const [name, board, date, pct] = payload.split('|');
    if (!BOARD[board] || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false };
    return { ok: true, name, board, boardName: BOARD[board], date, score: +pct / 100 };
  } catch { return { ok: false }; }
}
// A one-page A4 landscape certificate PDF, drawn by hand with PDF vector ops (no libraries).
// Fonts: built-in Times (serif, italic for the name) and Helvetica. Matches the on-page design in certview.js.
const HW = { ' ': 278, '!': 278, '"': 355, '#': 556, '$': 556, '%': 889, '&': 667, "'": 191, '(': 333, ')': 333, '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278, ':': 278, ';': 278, '<': 584, '=': 584, '>': 584, '?': 556, '@': 1015, '[': 278, ']': 278, '^': 469, '_': 556, '{': 334, '|': 260, '}': 334, '~': 584,
  A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500, K: 667, L: 556, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  a: 444, b: 500, c: 444, d: 500, e: 444, f: 333, g: 500, h: 500, i: 278, j: 278, k: 500, l: 278, m: 778, n: 500, o: 500, p: 500, q: 500, r: 333, s: 389, t: 278, u: 500, v: 500, w: 722, x: 500, y: 500, z: 444 };
const HB = { ...HW, A: 722, B: 722, C: 722, a: 556, b: 611, c: 556, d: 611, e: 556, g: 611, h: 611, k: 556, m: 889, n: 611, o: 611, p: 611, q: 611, r: 389, s: 556, t: 333, u: 611, v: 556, w: 778, x: 556, y: 556, z: 500 };
const TR = { ' ': 250, '!': 333, '"': 408, '#': 500, '$': 500, '%': 833, '&': 778, "'": 180, '(': 333, ')': 333, '*': 500, '+': 564, ',': 250, '-': 333, '.': 250, '/': 278, ':': 278, ';': 278, '<': 564, '=': 564, '>': 564, '?': 444, '@': 921, '[': 333, ']': 333,
  A: 722, B: 667, C: 667, D: 722, E: 611, F: 556, G: 722, H: 722, I: 333, J: 389, K: 722, L: 611, M: 889, N: 722, O: 722, P: 556, Q: 722, R: 667, S: 556, T: 611, U: 722, V: 722, W: 944, X: 722, Y: 722, Z: 611,
  a: 444, b: 500, c: 444, d: 500, e: 444, f: 333, g: 500, h: 500, i: 278, j: 278, k: 500, l: 278, m: 778, n: 500, o: 500, p: 500, q: 500, r: 333, s: 389, t: 278, u: 500, v: 500, w: 722, x: 500, y: 500, z: 444 };
const TI = { ...TR, A: 611, B: 611, C: 667, D: 722, E: 611, F: 611, G: 722, H: 722, I: 333, J: 444, K: 667, L: 556, M: 833, N: 667, O: 722, P: 611, Q: 722, R: 611, S: 500, T: 556, U: 722, V: 611, W: 833, X: 611, Y: 556, Z: 556,
  a: 500, b: 500, c: 444, d: 500, e: 444, f: 278, g: 500, h: 500, i: 278, j: 278, k: 444, l: 278, m: 722, n: 500, o: 500, p: 500, q: 500, r: 389, s: 389, t: 278, u: 500, v: 444, w: 667, x: 444, y: 444, z: 389 };
const WIDTHS = { F1: HW, F2: HB, F3: TR, F4: TI };
const width = (font, s, size, spacing = 0) => { const t = WIDTHS[font]; let w = 0; for (const ch of s) w += (ch >= '0' && ch <= '9' ? 500 : (t[ch] ?? 556)); return w * size / 1000 + spacing * Math.max(0, s.length - 1); };

export function certificatePdf({ name, board, date, score, id }) {
  const clean = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e\u00b7]/g, '?');
  const esc = (s) => clean(s).replace(/([()\\])/g, '\\$1');
  const W = 842, H = 595;
  const NAVY = '0.059 0.133 0.224', GOLD = '0.659 0.518 0.235', GOLD2 = '0.722 0.592 0.353', INK = '0.23 0.275 0.33', ORANGE = '0.851 0.345 0.102', GOLDT = '0.541 0.416 0.184';
  const o = [];
  const text = (font, size, s, x, y, col = NAVY, spacing = 0) => o.push('BT /' + font + ' ' + size + ' Tf ' + spacing + ' Tc ' + col + ' rg ' + x.toFixed(2) + ' ' + y.toFixed(2) + ' Td (' + esc(s) + ') Tj ET');
  const center = (font, size, s, y, col = NAVY, spacing = 0) => text(font, size, s, (W - width(font, clean(s), size, spacing)) / 2, y, col, spacing);
  const rect = (x, y, w, h, lw, col) => o.push(col + ' RG ' + lw + ' w ' + x + ' ' + y + ' ' + w + ' ' + h + ' re S');
  const path = (d, lw, col) => o.push(col + ' RG ' + lw + ' w ' + d + ' S');
  const circle = (cx, cy, r) => { const k = 0.5523 * r; const f = (n) => n.toFixed(2); return f(cx + r) + ' ' + f(cy) + ' m ' + f(cx + r) + ' ' + f(cy + k) + ' ' + f(cx + k) + ' ' + f(cy + r) + ' ' + f(cx) + ' ' + f(cy + r) + ' c ' + f(cx - k) + ' ' + f(cy + r) + ' ' + f(cx - r) + ' ' + f(cy + k) + ' ' + f(cx - r) + ' ' + f(cy) + ' c ' + f(cx - r) + ' ' + f(cy - k) + ' ' + f(cx - k) + ' ' + f(cy - r) + ' ' + f(cx) + ' ' + f(cy - r) + ' c ' + f(cx + k) + ' ' + f(cy - r) + ' ' + f(cx + r) + ' ' + f(cy - k) + ' ' + f(cx + r) + ' ' + f(cy) + ' c'; };
  const wave = (horiz, fixed, from, to, amp, flip) => { let d = ''; for (let t = from; t <= to; t += 2) { const s = Math.sin((t - from) / 10.7) * amp * (flip ? -1 : 1); d += (t === from ? '' : ' ') + (horiz ? t.toFixed(1) + ' ' + (fixed + s).toFixed(1) : (fixed + s).toFixed(1) + ' ' + t.toFixed(1)) + (t === from ? ' m' : ' l'); } return d; };
  const chip = (ox, oy, sc, stroke, sw, dot) => {
    o.push('q ' + sc.toFixed(4) + ' 0 0 ' + (-sc).toFixed(4) + ' ' + ox.toFixed(2) + ' ' + oy.toFixed(2) + ' cm ' + stroke + ' RG ' + sw + ' w 1 J');
    o.push('32 15 m 56 15 l 60.97 15 65 19.03 65 24 c 65 46 l 65 50.97 60.97 55 56 55 c 32 55 l 27.03 55 23 50.97 23 46 c 23 24 l 23 19.03 27.03 15 32 15 c S');
    o.push('6 27 m 13 27 l 6 43 m 13 43 l 75 27 m 82 27 l 75 43 m 82 43 l S');
    o.push(dot + ' rg ' + circle(44, 35, 6.5) + ' f Q');
  };

  o.push('0.984 0.965 0.918 rg 0 0 ' + W + ' ' + H + ' re f');
  rect(9, 9, W - 18, H - 18, 4.5, NAVY);
  rect(16, 16, W - 32, H - 32, 1.6, GOLD);
  let ticks = '';
  for (let x = 36; x <= W - 36; x += 8) ticks += x + ' 27 m ' + x + ' 22 l ' + x + ' ' + (H - 27) + ' m ' + x + ' ' + (H - 22) + ' l ';
  for (let y = 36; y <= H - 36; y += 8) ticks += '27 ' + y + ' m 22 ' + y + ' l ' + (W - 27) + ' ' + y + ' m ' + (W - 22) + ' ' + y + ' l ';
  path(ticks, 0.7, GOLD);
  rect(34, 34, W - 68, H - 68, 1, NAVY);
  rect(39, 39, W - 78, H - 78, 0.6, GOLD);
  path(wave(true, 47, 44, W - 44, 3, false), 0.6, GOLD2);
  path(wave(true, H - 47, 44, W - 44, 3, true), 0.6, GOLD2);
  path(wave(false, 47, 44, H - 44, 3, false), 0.6, GOLD2);
  path(wave(false, W - 47, 44, H - 44, 3, true), 0.6, GOLD2);
  const corner = (cx, cy, sx, sy) => {
    o.push('q ' + sx + ' 0 0 ' + sy + ' ' + cx + ' ' + cy + ' cm');
    o.push(GOLD + ' RG 1 w 0 -38 m 0 -17 17 0 38 0 c S');
    o.push(NAVY + ' RG 0.6 w 0 -30 m 0 -13 13 0 30 0 c S');
    path(circle(18, -18, 4.2), 0.9, GOLD);
    o.push(GOLD + ' RG 0.6 w 18 -27 m 18 -9 l 9 -18 m 27 -18 l S');
    o.push(NAVY + ' RG 0.8 w 38 -5 m 52 -5 60 -9 68 -16 c 5 -38 m 5 -52 9 -60 16 -68 c S');
    o.push('Q');
  };
  corner(19, H - 19, 1, 1); corner(W - 19, H - 19, -1, 1); corner(19, 19, 1, -1); corner(W - 19, 19, -1, -1);

  const lw = 40, lh = lw * 70 / 88, lx = W / 2 - 72, ly = 526;
  chip(lx, ly + lh, lw / 88, NAVY, 3.2, ORANGE);
  const wmSize = 22, wA = width('F2', 'CIRCUIT ', wmSize, 1.2);
  const wx = lx + lw + 8;
  text('F2', wmSize, 'CIRCUIT ', wx, ly + 7, NAVY, 1.2);
  text('F2', wmSize, 'SIM', wx + wA, ly + 7, ORANGE, 1.2);
  center('F2', 10, 'LEARN  ·  WIRE  ·  CODE', 508, GOLDT, 3.2);

  center('F3', 44, 'Certificate of Completion', 464);
  o.push(GOLD + ' RG 0.8 w ' + (W / 2 - 170) + ' 450 m ' + (W / 2 - 10) + ' 450 l ' + (W / 2 + 10) + ' 450 m ' + (W / 2 + 170) + ' 450 l S');
  o.push('q ' + GOLD + ' rg ' + (W / 2) + ' 454.5 m ' + (W / 2 + 4.5) + ' 450 l ' + (W / 2) + ' 445.5 l ' + (W / 2 - 4.5) + ' 450 l h f Q');
  center('F4', 15, 'This is to certify that', 428, INK);

  const nm = clean(name).trim() || 'Student';
  let ns = 54; while (ns > 22 && width('F4', nm, ns) > 600) ns -= 2;
  center('F4', ns, nm, 376, '0.071 0.149 0.247');
  const nw = Math.min(640, Math.max(260, width('F4', nm, ns) + 60));
  o.push(GOLD + ' RG 0.7 w ' + ((W - nw) / 2).toFixed(1) + ' 366 m ' + ((W + nw) / 2).toFixed(1) + ' 366 l S');

  center('F1', 12.5, 'has completed all 20 hands-on lessons of the beginner course and passed the final test', 344, INK);
  const bn = (BOARD[board] || board).toUpperCase(), bt = '  ·  BEGINNER TRACK';
  const tw = width('F2', bn, 18, 2) + width('F2', bt, 18, 2);
  text('F2', 18, bn, (W - tw) / 2, 318, NAVY, 2);
  text('F2', 18, bt, (W - tw) / 2 + width('F2', bn, 18, 2), 318, '0.725 0.267 0.043', 2);

  text('F2', 8, 'SCORE', 78, 172, GOLDT, 2);
  text('F2', 15, Math.round(score * 100) + '%', 78, 155, NAVY);
  text('F2', 8, 'DATE', 150, 172, GOLDT, 2);
  text('F2', 15, String(date), 150, 155, NAVY);
  const N = 21, cell = 2.3, sx = 78, sy = 94;
  o.push('1 1 1 rg ' + (sx - 2) + ' ' + (sy - 2) + ' ' + (N * cell + 4) + ' ' + (N * cell + 4) + ' re f');
  rect(sx - 2, sy - 2, N * cell + 4, N * cell + 4, 0.6, '0.788 0.706 0.541');
  let hsh = 2166136261; const idStr = String(id || '');
  const next = () => { for (let i = 0; i < idStr.length; i++) { hsh ^= idStr.charCodeAt(i); hsh = Math.imul(hsh, 16777619) >>> 0; } hsh ^= hsh >>> 13; hsh = Math.imul(hsh, 0x5bd1e995) >>> 0; return hsh >>> 0; };
  const finder = (x, y) => (x < 7 && y < 7) || (x >= N - 7 && y < 7) || (x < 7 && y >= N - 7);
  let cells = NAVY + ' rg ';
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let on;
    if (finder(x, y)) { const fx = x >= N - 7 ? x - (N - 7) : x, fy = y >= N - 7 ? y - (N - 7) : y; on = Math.max(Math.abs(fx - 3), Math.abs(fy - 3)) !== 2; }
    else on = ((next() & 3) !== 0 && ((next() >>> 5) & 1) === 1) || ((next() >>> 9) & 3) === 0;
    if (on) cells += (sx + x * cell).toFixed(2) + ' ' + (sy + (N - 1 - y) * cell).toFixed(2) + ' ' + cell.toFixed(2) + ' ' + cell.toFixed(2) + ' re ';
  }
  o.push(cells + 'f');
  text('F2', 7.5, 'VERIFICATION ID', sx + N * cell + 8, 134, GOLDT, 1.2);
  const idLines = []; for (let i = 0; i < idStr.length; i += 24) idLines.push(idStr.slice(i, i + 24));
  idLines.slice(0, 4).forEach((l, i) => text('F1', 6.5, l, sx + N * cell + 8, 124 - i * 8, INK));

  const cx = W / 2, cy = 130, R = 50;
  let teeth = '';
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; teeth += circle(cx + 45 * Math.cos(a), cy + 45 * Math.sin(a), 3.4) + ' '; }
  o.push('0.722 0.537 0.184 rg ' + teeth + 'f');
  o.push('0.788 0.592 0.227 rg ' + circle(cx, cy, 44) + ' f');
  o.push('0.886 0.722 0.353 rg ' + circle(cx, cy, 40) + ' f');
  path(circle(cx, cy, 40), 0.8, '0.541 0.392 0.125');
  o.push('0.965 0.890 0.678 rg ' + circle(cx, cy, 26) + ' f');
  o.push('[1 1.6] 0 d'); path(circle(cx, cy, 26), 1.6, '0.541 0.392 0.125'); o.push('[] 0 d');
  const arc = (str, r, top, size, spacing) => {
    const chars = [...str];
    const advs = chars.map((ch) => width('F2', ch, size) + spacing);
    const total = advs.reduce((a, b) => a + b, 0) - spacing;
    let a = top ? Math.PI / 2 + (total / r) / 2 : -Math.PI / 2 - (total / r) / 2;
    chars.forEach((ch, i) => {
      const cw = width('F2', ch, size);
      const mid = top ? a - (cw / r) / 2 : a + (cw / r) / 2;
      const px = cx + r * Math.cos(mid), py = cy + r * Math.sin(mid);
      const rot = top ? mid - Math.PI / 2 : mid + Math.PI / 2;
      const cs = Math.cos(rot), sn = Math.sin(rot);
      o.push('BT /F2 ' + size + ' Tf 0.29 0.204 0.063 rg ' + cs.toFixed(4) + ' ' + sn.toFixed(4) + ' ' + (-sn).toFixed(4) + ' ' + cs.toFixed(4) + ' ' + (px - (cw / 2) * cs).toFixed(2) + ' ' + (py - (cw / 2) * sn).toFixed(2) + ' Tm (' + esc(ch) + ') Tj ET');
      a = top ? a - advs[i] / r : a + advs[i] / r;
    });
  };
  arc('CIRCUIT SIM  ·  LEARN', 32.5, true, 7, 1.1);
  arc('BEGINNER  ·  CERTIFIED', 32.5, false, 7, 1.1);
  chip(cx - 15, cy + 16, 30 / 88, '0.239 0.173 0.047', 3.4, '0.722 0.267 0.059');
  text('F2', 6.5, bn, cx - width('F2', bn, 6.5) / 2, cy - 21, '0.239 0.173 0.047');

  const sigX2 = W - 78, sigX1 = sigX2 - 170, sg = 'Circuit Sim Learn';
  text('F4', 24, sg, (sigX1 + sigX2) / 2 - width('F4', sg, 24) / 2, 150, '0.11 0.227 0.388');
  o.push(NAVY + ' RG 0.8 w ' + sigX1 + ' 144 m ' + sigX2 + ' 144 l S');
  const l1 = 'CIRCUIT SIM LEARN', l2 = 'Issuing authority';
  text('F2', 9, l1, (sigX1 + sigX2) / 2 - width('F2', l1, 9, 1.4) / 2, 131, NAVY, 1.4);
  text('F1', 8, l2, (sigX1 + sigX2) / 2 - width('F1', l2, 8) / 2, 120, INK);

  center('F1', 7, 'Verify this certificate at /welcome/verify/ with the ID above (demo-grade: checksum only, no server record).', 60, '0.38 0.4 0.42');

  const ops = o.join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R /F4 7 0 R >> >> /Contents 8 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>',
    '<< /Length ' + ops.length + ' >>\nstream\n' + ops + '\nendstream'];
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((ob, i) => { offs.push(out.length); out += (i + 1) + ' 0 obj\n' + ob + '\nendobj\n'; });
  const x = out.length;
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map((q) => String(q).padStart(10, '0') + ' 00000 n \n').join('');
  out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF\n';
  return out;
}

export const BOARD_NAMES = BOARD;
