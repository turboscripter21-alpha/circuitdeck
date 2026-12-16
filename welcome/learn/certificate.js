import { mountThemeMenu } from './theme.js';
import { getBoard, getProgress, setCertificate } from './progress.js';
import { makeId, certificatePdf, BOARD_NAMES } from './cert.js';
import { certificateEligible } from './checker.js';
import { certificateHtml } from './certview.js';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
mountThemeMenu($('#themeMenu'));
const QS = new URLSearchParams(location.search);
const BOARD = QS.get('board') === 'pi5' ? 'pi5' : 'esp32';
const DEMO = QS.has('demo'); // demo preview: shows the certificate view without saving progress or unlocking anything
const box = $('#certBox'), b = getBoard(BOARD), pm = getProgress().passMark || 0.8;
const eligible = b.done >= b.total && b.test.best >= pm - 1e-9;
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
// Score and date come from the exam attempt itself, so they match what the exam showed.
const demoScore = b.test?.attempts ? Math.round(b.test.last * 100) / 100 : 0.9, demoDate = (b.test?.attempts && b.test.lastAt) || today();
const realScore = Math.round((b.test.best || 0) * 100) / 100, realDate = b.test.bestAt || today();
function show(c) {
  const demoOnly = DEMO && !b.certificate;
  box.innerHTML = (demoOnly ? '<p class="small"><strong>Demo preview</strong>: nothing is saved and nothing is unlocked.</p>' : '') +
    certificateHtml(c, BOARD, BOARD_NAMES[BOARD], b.total) +
    '<p class="certrotate">Tip: turn your phone sideways to see the certificate larger.</p>' +
    '<div class="actions"><button type="button" class="btn-run" id="pdf">Download PDF</button><a class="btn btn-ghost" href="/welcome/verify/?id=' + encodeURIComponent(c.id) + '">Verify this ID</a>' +
    (demoOnly ? '<a class="btn btn-ghost" href="/welcome/workbench/">Open the sandbox →</a>' : '<a class="btn btn-ghost" href="/welcome/workbench/">Intermediate unlocked: open the sandbox →</a>') +
    '</div><p class="small">Demo-grade ID: checked with a checksum in your browser, not by a server.</p>';
  box.classList.add('certview');
  $('#pdf').onclick = () => { const blob = new Blob([certificatePdf({ ...c, board: BOARD })], { type: 'application/pdf' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'circuit-sim-' + BOARD + '-certificate.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
}
if (b.certificate) show(b.certificate);
else if (DEMO) {
  let nm = ''; try { nm = localStorage.getItem('cs-learn-name') || ''; } catch {}
  box.innerHTML = '<p class="small"><strong>Demo preview</strong>: nothing is saved and nothing is unlocked.</p><h2>Well done! You passed with ' + Math.round(demoScore * 100) + '%</h2><form id="nf"><div class="field"><label for="nm">Your name as it should appear</label><input id="nm" maxlength="60" required aria-required="true" autocomplete="name" value="' + esc(nm) + '"></div><button class="btn-run" type="submit">Create my certificate</button></form>';
  $('#nf').onsubmit = (e) => { e.preventDefault(); const name = $('#nm').value.trim() || 'Demo Student'; const c = { name, date: demoDate, score: demoScore }; c.id = makeId({ ...c, board: BOARD }); show(c); };
}
else if (!eligible) box.innerHTML = '<h2>Not unlocked yet</h2><p>You need all ' + b.total + ' lessons (' + b.done + ' done) and ' + Math.round(pm * 100) + '% on the final test (best ' + Math.round((b.test.best || 0) * 100) + '%).</p><p><a class="btn btn-run" href="/welcome/learn/?board=' + BOARD + '">Back to the lessons</a></p>';
else {
  let nm = ''; try { nm = localStorage.getItem('cs-learn-name') || ''; } catch {}
  box.innerHTML = '<h2>Well done! You passed with ' + Math.round(realScore * 100) + '%</h2><form id="nf"><div class="field"><label for="nm">Your name as it should appear</label><input id="nm" maxlength="60" required aria-required="true" autocomplete="name" value="' + esc(nm) + '"></div><button class="btn-run" type="submit">Create my certificate</button></form>';
  $('#nm').addEventListener('input', () => $('#nm').setCustomValidity(''));
  $('#nf').onsubmit = (e) => { e.preventDefault(); const name = $('#nm').value.trim(); if (!name) { $('#nm').value = ''; $('#nm').setCustomValidity('Please type your name.'); $('#nm').reportValidity(); $('#nm').focus(); return; } try { localStorage.setItem('cs-learn-name', name); } catch {} const c = { name, date: realDate, score: realScore }; c.id = makeId({ ...c, board: BOARD }); setCertificate(BOARD, { id: c.id, name: c.name, date: c.date, score: c.score }); show(c); };
}
window.__cert = { ready: true };
