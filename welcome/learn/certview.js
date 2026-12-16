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
  const teeth = [];
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; teeth.push('<circle cx="' + (100 + 84 * Math.cos(a)).toFixed(1) + '" cy="' + (100 + 84 * Math.sin(a)).toFixed(1) + '" r="11"/>'); }
  return '<svg class="certseal" viewBox="0 0 200 200" role="img" aria-label="Gold seal">' +
    '<defs><radialGradient id="sealG" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#d8c38a"/><stop offset=".55" stop-color="#b39d63"/><stop offset="1" stop-color="#9a8449"/></radialGradient></defs>' +
    '<g fill="url(#sealG)">' + teeth.join('') + '<circle cx="100" cy="100" r="84"/></g>' +
    '<circle cx="100" cy="100" r="66" fill="none" stroke="#e6d6a6" stroke-width="2" opacity=".7"/>' +
    '<circle cx="100" cy="100" r="58" fill="none" stroke="#8c7740" stroke-width="1.5" opacity=".45"/>' +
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
    '<div class="certfoot">' +
      '<div class="certsign"><span class="sigline"></span><span class="who">Circuit Sim Learn</span><span class="role">Course Team</span></div>' +
      '<div class="certsealwrap">' + seal() + '</div>' +
      '<div class="certsign"><span class="sigline"></span><span class="who">Maverick</span><span class="role">Founder</span></div>' +
    '</div>' +
    '<p class="certvid">Verification ID <code id="cid">' + esc(c.id) + '</code></p>' +
    '</div></div></div>';
}
