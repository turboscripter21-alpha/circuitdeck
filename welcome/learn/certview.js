// Certificate artwork for the certificate page (HTML/SVG only), styled after the
// "Beige and Cream Geometric Bordered Completion Certificate" reference. PDF twin: cert.js certificatePdf.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const GOLD = '#a8925a';

// Art-Deco stepped corner: nested L lines with small square steps, drawn for the top-left and mirrored.
function corner(x, y, sx, sy) {
  const L = (pts, w) => '<polyline points="' + pts + '" fill="none" stroke="' + GOLD + '" stroke-width="' + w + '"/>';
  return '<g transform="translate(' + x + ' ' + y + ') scale(' + sx + ' ' + sy + ')">' +
    L('0,118 0,0 170,0', 3.2) +
    L('12,104 12,12 156,12', 2.2) +
    L('24,90 24,36 36,36 36,24 146,24', 2.2) +
    '<rect x="24" y="24" width="12" height="12" fill="none" stroke="' + GOLD + '" stroke-width="2.2"/>' +
    '</g>';
}

function frame() {
  const W = 1414, H = 1000;
  return '<svg class="frame" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
    '<rect width="' + W + '" height="' + H + '" fill="#14263f"/>' +
    '<rect x="26" y="26" width="' + (W - 52) + '" height="' + (H - 52) + '" fill="#f6f1e6"/>' +
    '<rect x="70" y="62" width="' + (W - 140) + '" height="' + (H - 124) + '" fill="none" stroke="' + GOLD + '" stroke-width="2.4"/>' +
    corner(50, 44, 1, 1) + corner(W - 50, 44, -1, 1) + corner(50, H - 44, 1, -1) + corner(W - 50, H - 44, -1, -1) +
    '</svg>';
}

// Gold scalloped seal with a subtle embossed ring.
function seal() {
  // A proper wax-and-foil seal: ribbon tails, scalloped gold rim, curved lettering, chip emblem, stars and year.
  const C = 120, teeth = [], stars = [];
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; teeth.push('<circle cx="' + (C + 92 * Math.cos(a)).toFixed(1) + '" cy="' + (C + 92 * Math.sin(a)).toFixed(1) + '" r="9"/>'); }
  const star = (x, y, r) => { let d = ''; for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r; d += (k ? 'L' : 'M') + (x + rr * Math.cos(a)).toFixed(1) + ' ' + (y + rr * Math.sin(a)).toFixed(1); } return '<path d="' + d + 'Z"/>'; };
  stars.push(star(C - 50, C + 2, 6), star(C + 50, C + 2, 6));
  const pins = [];
  for (let k = 0; k < 4; k++) { const v = C - 15 + k * 10; pins.push('<rect x="' + (v - 2) + '" y="' + (C - 40) + '" width="4" height="8"/>', '<rect x="' + (v - 2) + '" y="' + (C - 4) + '" width="4" height="8"/>', '<rect x="' + (C - 29) + '" y="' + (v - 20) + '" width="8" height="4"/>', '<rect x="' + (C + 21) + '" y="' + (v - 20) + '" width="8" height="4"/>'); }
  return '<svg class="certseal" viewBox="0 0 240 285" role="img" aria-label="Circuit Sim certified seal">' +
    '<defs>' +
      '<radialGradient id="sealG" cx="35%" cy="28%" r="80%"><stop offset="0" stop-color="#f0dc9a"/><stop offset=".45" stop-color="#c9a85a"/><stop offset="1" stop-color="#8a6d2c"/></radialGradient>' +
      '<radialGradient id="sealIn" cx="40%" cy="30%" r="75%"><stop offset="0" stop-color="#e9d394"/><stop offset="1" stop-color="#a7883f"/></radialGradient>' +
      '<path id="sealTop" d="M51 120 A69 69 0 0 1 189 120"/>' +
      '<path id="sealBot" d="M40 120 A80 80 0 0 0 200 120"/>' +
    '</defs>' +
    // ribbon tails behind the seal
    '<path d="M82 170 L52 278 L72 262 L90 282 L112 182 Z" fill="#14263f"/><path d="M158 170 L188 278 L168 262 L150 282 L128 182 Z" fill="#14263f"/>' +
    '<path d="M90 172 L66 262 M150 172 L174 262" stroke="#c9a85a" stroke-width="2.5" fill="none"/>' +
    '<g fill="url(#sealG)">' + teeth.join('') + '<circle cx="120" cy="120" r="92"/></g>' +
    '<circle cx="120" cy="120" r="86" fill="none" stroke="#7a5f22" stroke-width="2"/>' +
    '<circle cx="120" cy="120" r="62" fill="url(#sealIn)" stroke="#7a5f22" stroke-width="2"/>' +
    '<circle cx="120" cy="120" r="57" fill="none" stroke="#f3e3ad" stroke-width="1.2" stroke-dasharray="2 3"/>' +
    '<g font-family="Barlow Semi Condensed, Arial Narrow, sans-serif" font-weight="700" font-size="17" letter-spacing="3" fill="#4a3810">' +
      '<text><textPath href="#sealTop" startOffset="50%" text-anchor="middle">CIRCUIT SIM</textPath></text>' +
      '<text><textPath href="#sealBot" startOffset="50%" text-anchor="middle">CERTIFIED · LEARN</textPath></text>' +
    '</g>' +
    '<g fill="#4a3810">' + stars.join('') + '</g>' +
    // chip emblem
    '<g fill="#4a3810">' + pins.join('') + '<rect x="' + (C - 22) + '" y="' + (C - 33) + '" width="44" height="30" rx="4"/></g>' +
    '<circle cx="120" cy="102" r="7" fill="#e9d394"/><circle cx="120" cy="102" r="3" fill="#b5462b"/>' +
    // year banner
    '<path d="M62 136 H178 L171 146 L178 156 H62 L69 146 Z" fill="#14263f"/>' +
    '<text x="120" y="151" text-anchor="middle" font-family="Barlow Semi Condensed, Arial Narrow, sans-serif" font-weight="700" font-size="12" letter-spacing="2" fill="#f0dc9a">EST. 2026</text>' +
    '</svg>';
}

function title() {
  return '<svg class="certtitle" viewBox="0 0 1000 150" role="img" aria-label="Certificate of Completion">' +
    '<defs><path id="certArc" d="M20 138 Q500 62 980 138"/></defs>' +
    '<text font-family="Instrument Serif, Georgia, serif" font-size="104" fill="#1b1b1b"><textPath href="#certArc" startOffset="50%" text-anchor="middle">Certificate of Completion</textPath></text>' +
    '</svg>';
}

const longDate = (d) => { const t = new Date(String(d) + 'T00:00:00Z'); return isNaN(t) ? String(d) : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); };

export function certificateHtml(c, board, boardName, total) {
  const name = String(c.name || '');
  const cls = name.length > 34 ? ' xlong' : name.length > 22 ? ' long' : '';
  const pct = Math.round(c.score * 100);
  return '<div class="certstage"><div class="cert certsheet" role="img" aria-label="Certificate of Completion for ' + esc(name) + ', ' + esc(boardName) + ' Beginner track, score ' + pct + '%">' + frame() +
    '<div class="certbody">' +
    '<div class="certbrand">Circuit <span>Sim</span> · Learn</div>' +
    title() +
    '<p class="certpresent">is proudly presented to</p>' +
    '<div class="nm certname' + cls + '">' + esc(name) + '</div>' +
    '<p class="certdesc">For completing all ' + total + ' hands-on beginner ' + esc(boardName) + ' lessons on Circuit Sim<br>and passing the final test with ' + pct + '%. · ' + esc(longDate(c.date)) + '</p>' +
    '<p class="certtrack">' + esc(boardName) + ' · Beginner Track</p>' +
    '<div class="certfoot">' +
      '<div></div>' +
      '<div class="certsealwrap">' + seal() + '<span class="who">Circuit Sim Team</span></div>' +
      '<div></div>' +
    '</div>' +
    '<p class="certvid">Verification ID <code id="cid">' + esc(c.id) + '</code></p>' +
    '</div></div></div>';
}
