import { mountThemeMenu } from './theme.js';
import { getBoard, getProgress, setCertificate } from './progress.js';
import { makeId, certificatePdf, BOARD_NAMES } from './cert.js';
import { certificateEligible } from './checker.js';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
mountThemeMenu($('#themeMenu'));
const QS = new URLSearchParams(location.search);
const BOARD = QS.get('board') === 'pi5' ? 'pi5' : 'esp32';
const DEMO = QS.has('demo'); // demo preview: shows the certificate view without saving progress or unlocking anything
const box = $('#certBox'), b = getBoard(BOARD), pm = getProgress().passMark || 0.8;
const eligible = b.done >= b.total && b.test.best >= pm - 1e-9;
const today = () => new Date().toISOString().slice(0, 10);
function show(c) {
  box.innerHTML = '<div class="cert"><p class="small">Circuit Sim · Beginner certificate</p><p class="muted">This certifies that</p><p class="nm">' + esc(c.name) + '</p><p>completed all ' + b.total + ' beginner ' + esc(BOARD_NAMES[BOARD]) + ' lessons and passed the final test with <strong>' + Math.round(c.score * 100) + '%</strong>.</p><p class="small">' + c.date + ' · ID <code id="cid">' + esc(c.id) + '</code></p></div>' +
    '<div class="actions"><button type="button" class="btn-run" id="pdf">Download PDF</button><a class="btn btn-ghost" href="/welcome/verify/?id=' + encodeURIComponent(c.id) + '">Verify this ID</a><a class="btn btn-ghost" href="/welcome/workbench/">Intermediate unlocked: open the sandbox →</a></div><p class="small">Demo-grade ID: checked with a checksum in your browser, not by a server.</p>';
  $('#pdf').onclick = () => { const blob = new Blob([certificatePdf({ ...c, board: BOARD })], { type: 'application/pdf' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'circuit-sim-' + BOARD + '-certificate.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
}
if (b.certificate) show(b.certificate);
else if (DEMO) {
  let nm = ''; try { nm = localStorage.getItem('cs-learn-name') || ''; } catch {}
  box.innerHTML = '<p class="small"><strong>Demo preview</strong>: nothing is saved and nothing is unlocked.</p><h2>Well done! You passed with 90%</h2><form id="nf"><div class="field"><label for="nm">Your name as it should appear</label><input id="nm" maxlength="60" required aria-required="true" autocomplete="name" value="' + esc(nm) + '"></div><button class="btn-run" type="submit">Create my certificate</button></form>';
  $('#nf').onsubmit = (e) => { e.preventDefault(); const name = $('#nm').value.trim() || 'Demo Student'; const c = { name, date: today(), score: 0.9 }; c.id = makeId({ ...c, board: BOARD }); show(c); };
}
else if (!eligible) box.innerHTML = '<h2>Not unlocked yet</h2><p>You need all ' + b.total + ' lessons (' + b.done + ' done) and ' + Math.round(pm * 100) + '% on the final test (best ' + Math.round((b.test.best || 0) * 100) + '%).</p><p><a class="btn btn-run" href="/welcome/learn/?board=' + BOARD + '">Back to the lessons</a></p>';
else {
  let nm = ''; try { nm = localStorage.getItem('cs-learn-name') || ''; } catch {}
  box.innerHTML = '<h2>Well done! You passed with ' + Math.round(b.test.best * 100) + '%</h2><form id="nf"><div class="field"><label for="nm">Your name as it should appear</label><input id="nm" maxlength="60" required aria-required="true" autocomplete="name" value="' + esc(nm) + '"></div><button class="btn-run" type="submit">Create my certificate</button></form>';
  $('#nm').addEventListener('input', () => $('#nm').setCustomValidity(''));
  $('#nf').onsubmit = (e) => { e.preventDefault(); const name = $('#nm').value.trim(); if (!name) { $('#nm').value = ''; $('#nm').setCustomValidity('Please type your name.'); $('#nm').reportValidity(); $('#nm').focus(); return; } try { localStorage.setItem('cs-learn-name', name); } catch {} const c = { name, date: today(), score: Math.round(b.test.best * 100) / 100 }; c.id = makeId({ ...c, board: BOARD }); setCertificate(BOARD, { id: c.id, name: c.name, date: c.date, score: c.score }); show(c); };
}
window.__cert = { ready: true };
