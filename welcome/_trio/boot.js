// Classic script in <head>: set the theme before first paint (no flash).
(function () {
  var T = ['cream', 'green', 'black'], k = 'cs-landing-theme', t = null;
  try { t = new URLSearchParams(location.search).get('theme'); if (T.indexOf(t) > -1) localStorage.setItem(k, t); else t = localStorage.getItem(k); } catch (e) {}
  document.documentElement.dataset.theme = T.indexOf(t) > -1 ? t : 'cream';
  document.documentElement.classList.add('js');
})();
