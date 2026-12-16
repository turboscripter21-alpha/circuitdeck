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
// A one-page A4 landscape certificate PDF, drawn by hand with PDF vector ops (no libraries), matching the
// certificate page (certview.js): navy frame, cream sheet, gold inner border and Art-Deco stepped corners,
// arched serif title, serif name with gold underline, two signatures and a gold scalloped seal.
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
  const NAVY = '0.078 0.149 0.247', CREAM = '0.965 0.945 0.902', GOLD = '0.659 0.573 0.353', BLACK = '0.106 0.106 0.106', GREY = '0.227 0.227 0.227';
  const o = [];
  const text = (font, size, s, x, y, col = BLACK, spacing = 0) => o.push('BT /' + font + ' ' + size + ' Tf ' + spacing + ' Tc ' + col + ' rg ' + x.toFixed(2) + ' ' + y.toFixed(2) + ' Td (' + esc(s) + ') Tj ET');
  const center = (font, size, s, y, col = BLACK, spacing = 0) => text(font, size, s, (W - width(font, clean(s), size, spacing)) / 2, y, col, spacing);
  const line = (x1, y1, x2, y2, lw, col) => o.push(col + ' RG ' + lw + ' w ' + x1.toFixed(2) + ' ' + y1.toFixed(2) + ' m ' + x2.toFixed(2) + ' ' + y2.toFixed(2) + ' l S');
  const poly = (pts, lw, col) => o.push(col + ' RG ' + lw + ' w ' + pts.map((p, i) => p[0].toFixed(2) + ' ' + p[1].toFixed(2) + (i ? ' l' : ' m')).join(' ') + ' S');
  const rectS = (x, y, w, h, lw, col) => o.push(col + ' RG ' + lw + ' w ' + x + ' ' + y + ' ' + w + ' ' + h + ' re S');
  const circle = (cx, cy, r) => { const k = 0.5523 * r; const f = (n) => n.toFixed(2); return f(cx + r) + ' ' + f(cy) + ' m ' + f(cx + r) + ' ' + f(cy + k) + ' ' + f(cx + k) + ' ' + f(cy + r) + ' ' + f(cx) + ' ' + f(cy + r) + ' c ' + f(cx - k) + ' ' + f(cy + r) + ' ' + f(cx - r) + ' ' + f(cy + k) + ' ' + f(cx - r) + ' ' + f(cy) + ' c ' + f(cx - r) + ' ' + f(cy - k) + ' ' + f(cx - k) + ' ' + f(cy - r) + ' ' + f(cx) + ' ' + f(cy - r) + ' c ' + f(cx + k) + ' ' + f(cy - r) + ' ' + f(cx + r) + ' ' + f(cy - k) + ' ' + f(cx + r) + ' ' + f(cy) + ' c'; };

  // navy frame + cream sheet
  o.push(NAVY + ' rg 0 0 ' + W + ' ' + H + ' re f');
  o.push(CREAM + ' rg 15 15 ' + (W - 30) + ' ' + (H - 30) + ' re f');
  // gold inner border
  const bx = 42, by = 37, bw = W - 84, bh = H - 74;
  rectS(bx, by, bw, bh, 1.4, GOLD);
  // Art-Deco stepped corners (top-left coordinates, mirrored)
  const corner = (cx, cy, sx, sy) => {
    const P = (pts) => pts.map(([x, y]) => [cx + sx * x, cy + sy * y]);
    poly(P([[0, 70], [0, 0], [101, 0]]), 1.9, GOLD);
    poly(P([[7, 62], [7, 7], [93, 7]]), 1.3, GOLD);
    poly(P([[14, 54], [14, 21], [21, 21], [21, 14], [87, 14]]), 1.3, GOLD);
    rectS(Math.min(cx + sx * 14, cx + sx * 21), Math.min(cy + sy * 14, cy + sy * 21), 7, 7, 1.3, GOLD);
  };
  const ox = 30, oy = 26;
  corner(ox, H - oy, 1, -1); corner(W - ox, H - oy, -1, -1); corner(ox, oy, 1, 1); corner(W - ox, oy, -1, 1);

  // subtle wordmark
  const wm = 'CIRCUIT SIM  ·  LEARN';
  center('F2', 8, wm, 520, '0.541 0.478 0.322', 2.6);

  // arched title: characters placed along a shallow arc
  const title = 'Certificate of Completion', ts = 46;
  const chars = [...title];
  const adv = chars.map((ch) => width('F3', ch, ts) + 0.4);
  const total = adv.reduce((a, b) => a + b, 0) - 0.4;
  const R = 1500, apex = 478;
  let s = -total / 2;
  chars.forEach((ch, i) => {
    const cw = width('F3', ch, ts);
    const mid = s + cw / 2;
    const th = mid / R;
    const px = W / 2 + R * Math.sin(th), py = apex - R + R * Math.cos(th) - ts * 0.0;
    const rot = -th, cs = Math.cos(rot), sn = Math.sin(rot);
    o.push('BT /F3 ' + ts + ' Tf ' + BLACK + ' rg ' + cs.toFixed(4) + ' ' + sn.toFixed(4) + ' ' + (-sn).toFixed(4) + ' ' + cs.toFixed(4) + ' ' + (px - (cw / 2) * cs).toFixed(2) + ' ' + (py - (cw / 2) * sn).toFixed(2) + ' Tm (' + esc(ch) + ') Tj ET');
    s += adv[i];
  });

  center('F3', 13, 'is proudly presented to', 404, GREY);
  const nm = clean(name).trim() || 'Student';
  let ns = 46; while (ns > 20 && width('F3', nm, ns) > 560) ns -= 2;
  center('F3', ns, nm, 352);
  const nw = Math.min(600, Math.max(250, width('F3', nm, ns) + 70));
  line((W - nw) / 2, 340, (W + nw) / 2, 340, 1, GOLD);

  const bn = BOARD[board] || board;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date));
  const ds = m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : String(date);
  center('F3', 12.5, 'For completing all 20 hands-on beginner ' + bn + ' lessons on Circuit Sim', 314, GREY);
  center('F3', 12.5, 'and passing the final test with ' + Math.round(score * 100) + '%.  ·  ' + ds, 297, GREY);
  center('F2', 11, (bn + ' \u00b7 BEGINNER TRACK').toUpperCase(), 268, '0.541 0.427 0.173', 2.2);

  // bottom row: signatures + seal
  const sigY = 128, half = 78;
  const sig = (cx, who, role) => {
    line(cx - half, sigY, cx + half, sigY, 0.9, GOLD);
    text('F3', 15, who, cx - width('F3', who, 15) / 2, sigY - 19);
    text('F4', 11, role, cx - width('F4', role, 11) / 2, sigY - 33, '0.29 0.29 0.29');
  };
  // seal: ribbon tails, scalloped gold rim, curved lettering, chip emblem, stars and a year banner (matches certview.js)
  const cx = W / 2, cy = 150, k = 40 / 92;
  const P = (x, y) => [cx + (x - 120) * k, cy - (y - 120) * k];
  const fillPoly = (pts, col) => o.push(col + ' rg ' + pts.map((q, n) => { const [x, y] = P(q[0], q[1]); return x.toFixed(2) + ' ' + y.toFixed(2) + (n ? ' l' : ' m'); }).join(' ') + ' h f');
  const NAVYF = '0.078 0.149 0.247', G1 = '0.788 0.659 0.353', G2 = '0.655 0.533 0.247', G3 = '0.914 0.827 0.580', INK = '0.29 0.22 0.063';
  fillPoly([[82, 170], [52, 278], [72, 262], [90, 282], [112, 182]], NAVYF);
  fillPoly([[158, 170], [188, 278], [168, 262], [150, 282], [128, 182]], NAVYF);
  { const a = P(90, 172), b = P(66, 262), c = P(150, 172), d = P(174, 262); line(a[0], a[1], b[0], b[1], 1.1, G1); line(c[0], c[1], d[0], d[1], 1.1, G1); }
  let teeth = '';
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; teeth += circle(cx + 92 * k * Math.cos(a), cy + 92 * k * Math.sin(a), 9 * k) + ' '; }
  o.push(G1 + ' rg ' + teeth + 'f');
  o.push(G1 + ' rg ' + circle(cx, cy, 92 * k) + ' f');
  o.push('0.478 0.373 0.133 RG 0.9 w ' + circle(cx, cy, 86 * k) + ' S');
  o.push(G3 + ' rg 0.478 0.373 0.133 RG 0.9 w ' + circle(cx, cy, 62 * k) + ' B');
  o.push('0.953 0.890 0.678 RG 0.5 w [1 1.3] 0 d ' + circle(cx, cy, 57 * k) + ' S [] 0 d');
  // curved lettering, one glyph at a time with a rotated text matrix
  const arc = (str, r, top, size, sp) => {
    const ws = [...str].map((ch) => width('F2', ch, size) + sp), L = ws.reduce((a, b) => a + b, 0) - sp;
    let t = top ? Math.PI / 2 + L / 2 / r : 1.5 * Math.PI - L / 2 / r;
    [...str].forEach((ch, n) => {
      const ph = top ? t - Math.PI / 2 : t + Math.PI / 2, c = Math.cos(ph), sn = Math.sin(ph);
      const x = cx + r * Math.cos(t), y = cy + r * Math.sin(t);
      o.push('BT /F2 ' + size + ' Tf ' + INK + ' rg ' + [c, sn, -sn, c, x, y].map((v) => v.toFixed(3)).join(' ') + ' Tm (' + esc(ch) + ') Tj ET');
      t += (top ? -1 : 1) * ws[n] / r;
    });
  };
  arc('CIRCUIT SIM', 69 * k, true, 7.4, 1.3);
  arc('CERTIFIED \u00b7 LEARN', 80 * k, false, 7.4, 1.3);
  const star = (x0, y0, r) => { const [x, y] = P(x0, y0); let d = ''; for (let q = 0; q < 10; q++) { const a = Math.PI / 2 + q * Math.PI / 5, rr = q % 2 ? r * 0.45 : r; d += (x + rr * Math.cos(a)).toFixed(2) + ' ' + (y + rr * Math.sin(a)).toFixed(2) + (q ? ' l ' : ' m '); } o.push(INK + ' rg ' + d + 'h f'); };
  star(70, 122, 6 * k); star(170, 122, 6 * k);
  // chip emblem
  const rectF = (x, y, w, h, col) => { const [a, b] = P(x, y + h); o.push(col + ' rg ' + a.toFixed(2) + ' ' + b.toFixed(2) + ' ' + (w * k).toFixed(2) + ' ' + (h * k).toFixed(2) + ' re f'); };
  for (let q = 0; q < 4; q++) { const v = 105 + q * 10; rectF(v - 2, 80, 4, 8, INK); rectF(v - 2, 116, 4, 8, INK); rectF(91, v - 20, 8, 4, INK); rectF(141, v - 20, 8, 4, INK); }
  rectF(98, 87, 44, 30, INK);
  { const [x, y] = P(120, 102); o.push(G3 + ' rg ' + circle(x, y, 7 * k) + ' f'); o.push('0.710 0.275 0.169 rg ' + circle(x, y, 3 * k) + ' f'); }
  fillPoly([[62, 136], [178, 136], [171, 146], [178, 156], [62, 156], [69, 146]], NAVYF);
  { const [, y] = P(120, 151); const yr = 'EST. 2026', sz = 5.6, spc = 1; text('F2', sz, yr, cx - width('F2', yr, sz, spc) / 2, y, '0.941 0.863 0.604', spc); }
  text('F3', 15, 'Circuit Sim Team', W / 2 - width('F3', 'Circuit Sim Team', 15) / 2, 66);

  const idLine = 'Verification ID ' + String(id || '');
  center('F1', 6.5, idLine.length > 150 ? idLine.slice(0, 150) : idLine, 56, '0.478 0.447 0.373');
  center('F1', 6, 'Verify at /welcome/verify/ (demo-grade: checksum only, no server record).', 47, '0.478 0.447 0.373');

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
