// Footer nav on the Learn pages: Final exam and Certificate links follow the page's ?board (default esp32).
(function () {
  var b = new URLSearchParams(location.search).get('board') === 'pi5' ? 'pi5' : 'esp32';
  var e = document.querySelector('[data-foot="exam"]'), c = document.querySelector('[data-foot="cert"]');
  if (e) e.href = '/welcome/learn/test/?board=' + b + '&force';
  if (c) c.href = '/welcome/learn/certificate/?board=' + b + '&demo';
})();
