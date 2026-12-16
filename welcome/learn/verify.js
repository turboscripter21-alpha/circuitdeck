import { mountThemeMenu } from './theme.js';
import { verifyId } from './cert.js';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
mountThemeMenu($('#themeMenu'));
function run(id) {
  const r = verifyId(id), box = $('#vres'); box.hidden = false;
  box.className = 'card ' + (r.ok ? 'ok-box' : 'bad-box');
  box.innerHTML = r.ok ? '<h2>✓ Valid certificate ID</h2><p><strong>' + esc(r.name) + '</strong> · ' + esc(r.boardName) + ' beginner · ' + Math.round(r.score * 100) + '% · ' + esc(r.date) + '</p>' : '<h2>✕ Not a valid ID</h2><p>This ID does not match its checksum. It may be mistyped or changed.</p>';
  box.dataset.ok = String(!!r.ok);
}
const id = new URLSearchParams(location.search).get('id');
if (id) { $('#vid').value = id; run(id); }
$('#vform').onsubmit = (e) => { e.preventDefault(); const v = $('#vid').value.trim(); history.replaceState(null, '', '?id=' + encodeURIComponent(v)); run(v); };
window.__verify = { ready: true };
