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
// A one-page A4 landscape PDF, text and lines only (Helvetica), built by hand.
export function certificatePdf({ name, board, date, score, id }) {
  const esc = (s) => String(s).replace(/[^\x20-\x7e]/g, '?').replace(/([()\\])/g, '\\$1');
  const W = 842, Hh = 595;
  const text = (x, y, size, font, s, center) => { const w = center ? s.length * size * (font === 'F2' ? 0.56 : 0.5) : 0; return 'BT /' + font + ' ' + size + ' Tf ' + (center ? (W - w) / 2 : x).toFixed(1) + ' ' + y + ' Td (' + esc(s) + ') Tj ET'; };
  const ops = [
    '0.06 0.13 0.22 RG 3 w 30 30 ' + (W - 60) + ' ' + (Hh - 60) + ' re S', '0.94 0.37 0.07 RG 1.5 w 42 42 ' + (W - 84) + ' ' + (Hh - 84) + ' re S', '0.06 0.13 0.22 rg',
    text(0, 470, 16, 'F1', 'CIRCUIT SIM', true), text(0, 420, 34, 'F2', 'Certificate of completion', true),
    text(0, 375, 14, 'F1', 'This certifies that', true), text(0, 325, 32, 'F2', name, true),
    text(0, 285, 14, 'F1', 'completed the ' + (BOARD[board] || board) + ' beginner course and final test', true),
    text(0, 255, 14, 'F1', 'Score ' + Math.round(score * 100) + '%   Date ' + date, true),
    text(0, 150, 10, 'F1', 'Verification ID: ' + id, true), text(0, 132, 10, 'F1', 'Check it at /welcome/verify/ (demo-grade: checksum only, no server record).', true),
    text(0, 90, 10, 'F1', 'Learn ESP32 by Dilum Sanjaya', true),
  ].join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + Hh + '] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Length ' + ops.length + ' >>\nstream\n' + ops + '\nendstream'];
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = out.length;
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF\n';
  return out;
}
export const BOARD_NAMES = BOARD;
