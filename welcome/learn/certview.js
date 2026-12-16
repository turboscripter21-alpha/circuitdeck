// Premium certificate artwork shared by the certificate page (HTML/SVG). PDF twin: cert.js certificatePdf.
const LOGO = '<svg viewBox="0 0 88 70" aria-hidden="true"><g fill="none" stroke="#0f2239" stroke-width="3.2" stroke-linecap="round"><path d="M32 15h24a9 9 0 0 1 9 9v22a9 9 0 0 1-9 9H32a9 9 0 0 1-9-9V24a9 9 0 0 1 9-9zM6 27h7M6 43h7M75 27h7M75 43h7"/></g><circle cx="44" cy="35" r="6.5" fill="#d9581a"/></svg>';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Deterministic ID stamp: a 21x21 grid of cells from an FNV hash of the ID, with finder squares
// like a QR code. It is a visual ID block, not a scannable QR; the ID text is printed beside it.
function stamp(id) {
  const N = 21, cells = [];
  let h = 2166136261;
  const next = () => { for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; return h; };
  const finder = (x, y) => (x < 7 && y < 7) || (x >= N - 7 && y < 7) || (x < 7 && y >= N - 7);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let on;
    if (finder(x, y)) {
      const fx = x >= N - 7 ? x - (N - 7) : x, fy = y >= N - 7 ? y - (N - 7) : y;
      const d = Math.max(Math.abs(fx - 3), Math.abs(fy - 3));
      on = d !== 2;
    } else on = (next() & 3) !== 0 && ((next() >>> 5) & 1) === 1 || ((next() >>> 9) & 3) === 0;
    if (on) cells.push('<rect x="' + x + '" y="' + y + '" width="1" height="1"/>');
  }
  return '<svg viewBox="0 0 ' + N + ' ' + N + '" aria-hidden="true"><rect width="' + N + '" height="' + N + '" fill="#fff"/><g fill="#12263f">' + cells.join('') + '</g></svg>';
}

// Guilloche-style rosette border drawn as SVG paths (no images).
function frame() {
  const W = 1414, H = 1000;
  let ticks = '';
  for (let x = 60; x <= W - 60; x += 14) ticks += 'M' + x + ' 44v-8M' + x + ' ' + (H - 44) + 'v8';
  for (let y = 60; y <= H - 60; y += 14) ticks += 'M44 ' + y + 'h-8M' + (W - 44) + ' ' + y + 'h8';
  // wave bands along the inner border
  let waveTop = '', waveBot = '', waveL = '', waveR = '';
  for (let x = 70; x <= W - 70; x += 4) { const s = Math.sin((x - 70) / 18) * 5, c = Math.sin((x - 70) / 18 + Math.PI) * 5; waveTop += (x === 70 ? 'M' : 'L') + x + ' ' + (78 + s).toFixed(1); waveBot += (x === 70 ? 'M' : 'L') + x + ' ' + (H - 78 + c).toFixed(1); }
  for (let y = 70; y <= H - 70; y += 4) { const s = Math.sin((y - 70) / 18) * 5; waveL += (y === 70 ? 'M' : 'L') + (78 + s).toFixed(1) + ' ' + y; waveR += (y === 70 ? 'M' : 'L') + (W - 78 - s).toFixed(1) + ' ' + y; }
  const corner = (cx, cy, sx, sy) => '<g transform="translate(' + cx + ' ' + cy + ') scale(' + sx + ' ' + sy + ')" fill="none" stroke="#a8843c" stroke-width="1.6">' +
    '<path d="M0 64C0 28 28 0 64 0"/><path d="M0 50C0 20 20 0 50 0" stroke="#0f2239" stroke-width="1"/>' +
    '<path d="M14 64c0-28 22-50 50-50" stroke-dasharray="2 3"/><circle cx="30" cy="30" r="7"/><path d="M30 16v28M16 30h28" stroke-width="1"/>' +
    '<path d="M64 8c18 0 30 6 44 16M8 64c0 18 6 30 16 44" stroke="#0f2239" stroke-width="1.2"/></g>';
  return '<svg class="frame" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
    '<rect x="14" y="14" width="' + (W - 28) + '" height="' + (H - 28) + '" fill="none" stroke="#0f2239" stroke-width="7"/>' +
    '<rect x="26" y="26" width="' + (W - 52) + '" height="' + (H - 52) + '" fill="none" stroke="#a8843c" stroke-width="2.5"/>' +
    '<path d="' + ticks + '" stroke="#a8843c" stroke-width="1.2"/>' +
    '<rect x="56" y="56" width="' + (W - 112) + '" height="' + (H - 112) + '" fill="none" stroke="#0f2239" stroke-width="1.5"/>' +
    '<rect x="64" y="64" width="' + (W - 128) + '" height="' + (H - 128) + '" fill="none" stroke="#a8843c" stroke-width="1"/>' +
    '<g fill="none" stroke="#b8975a" stroke-width="1" opacity=".75"><path d="' + waveTop + '"/><path d="' + waveBot + '"/><path d="' + waveL + '"/><path d="' + waveR + '"/></g>' +
    corner(30, 30, 1, 1) + corner(W - 30, 30, -1, 1) + corner(30, H - 30, 1, -1) + corner(W - 30, H - 30, -1, -1) +
    '</svg>';
}

function seal(boardName) {
  const teeth = [];
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; teeth.push('<circle cx="' + (100 + 90 * Math.cos(a)).toFixed(1) + '" cy="' + (100 + 90 * Math.sin(a)).toFixed(1) + '" r="6"/>'); }
  return '<svg class="certseal" viewBox="0 0 200 200" role="img" aria-label="Circuit Sim seal">' +
    '<defs><path id="sealTop" d="M100 100m-66 0a66 66 0 1 1 132 0"/><path id="sealBot" d="M100 100m-66 0a66 66 0 1 0 132 0"/></defs>' +
    '<g fill="#b8892f">' + teeth.join('') + '</g><circle cx="100" cy="100" r="88" fill="#c9973a"/>' +
    '<circle cx="100" cy="100" r="80" fill="#e2b85a" stroke="#8a6420" stroke-width="1.5"/>' +
    '<circle cx="100" cy="100" r="52" fill="#f6e3ad" stroke="#8a6420" stroke-width="1.2"/>' +
    '<circle cx="100" cy="100" r="52" fill="none" stroke="#8a6420" stroke-width="4" stroke-dasharray="1.5 3"/>' +
    '<g font-family="Barlow Semi Condensed, Barlow, sans-serif" font-weight="700" font-size="15" letter-spacing="3" fill="#4a3410">' +
    '<text><textPath href="#sealTop" startOffset="50%" text-anchor="middle">CIRCUIT SIM · LEARN</textPath></text>' +
    '<text><textPath href="#sealBot" startOffset="50%" text-anchor="middle">BEGINNER · CERTIFIED</textPath></text></g>' +
    '<g transform="translate(62 68) scale(0.86)"><g fill="none" stroke="#3d2c0c" stroke-width="3.4" stroke-linecap="round"><path d="M32 15h24a9 9 0 0 1 9 9v22a9 9 0 0 1-9 9H32a9 9 0 0 1-9-9V24a9 9 0 0 1 9-9zM6 27h7M6 43h7M75 27h7M75 43h7"/></g><circle cx="44" cy="35" r="6.5" fill="#b8440f"/></g>' +
    '<text x="100" y="140" text-anchor="middle" font-family="Barlow Semi Condensed, Barlow, sans-serif" font-weight="700" font-size="13" fill="#3d2c0c">' + esc(boardName.toUpperCase()) + '</text>' +
    '</svg>';
}

export function certificateHtml(c, board, boardName, total) {
  const name = String(c.name || '');
  const cls = name.length > 34 ? ' xlong' : name.length > 22 ? ' long' : '';
  const pct = Math.round(c.score * 100);
  return '<div class="certstage"><div class="cert certsheet" role="img" aria-label="Certificate of Completion for ' + esc(name) + ', ' + esc(boardName) + ' Beginner track, score ' + pct + '%">' + frame() +
    '<div class="certbody">' +
    '<div class="certbrand">' + LOGO + '<span class="wm">Circuit <span>Sim</span></span></div>' +
    '<div class="certkicker">Learn · Wire · Code</div>' +
    '<div class="certtitle">Certificate of Completion</div>' +
    '<div class="certorn"><i></i><b></b><i></i></div>' +
    '<p class="certpresent">This is to certify that</p>' +
    '<div class="nm certname' + cls + '">' + esc(name) + '</div>' +
    '<p class="certdesc">has completed all ' + total + ' hands-on lessons of the beginner course and passed the final test</p>' +
    '<p class="certtrack">' + esc(boardName) + ' <em>·</em> Beginner track</p>' +
    '<div class="certfoot">' +
      '<div class="certmeta"><span class="k">Score</span><span class="v">' + pct + '%</span><span class="k" style="margin-top:.5cqw">Date</span><span class="v">' + esc(c.date) + '</span>' +
        '<div class="certid"><span class="stamp">' + stamp(String(c.id)) + '</span><code id="cid">' + esc(c.id) + '</code></div></div>' +
      seal(boardName) +
      '<div class="certsign"><span class="sig">Circuit Sim Learn</span><span class="who">Circuit Sim Learn</span><span class="role">Issuing authority</span></div>' +
    '</div></div></div></div>';
}
