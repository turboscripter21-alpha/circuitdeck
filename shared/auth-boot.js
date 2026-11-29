// Runs in <head> (classic script, no defer) so the auth gate can hide the app
// before the first paint. Keep this file tiny and free of Firebase imports.
// Logic is mirrored in shared/auth.js (isLocal, isForced, hasLocalBypass).
(function () {
  try {
    var h = location.hostname;
    var local = h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
    var force = false;
    try {
      force = /(?:^|[?&])auth=force(?:&|$)/.test(location.search)
        || localStorage.getItem('circuitdeck:auth-gate') === 'force';
    } catch (e) {}
    var bypass = false;
    try { bypass = sessionStorage.getItem('circuitdeck:local-bypass') === '1'; } catch (e) {}
    // Playwright (navigator.webdriver) on localhost auto-bypasses so the existing
    // tests still reach the app. Humans on localhost see the sign-in screen, with
    // a bypass button, unless they already chose it this session. ?auth=force
    // always shows the gate.
    if (local && !force && (bypass || navigator.webdriver)) {
      document.documentElement.classList.add('cd-auth-ok');
    }
  } catch (e) {}
})();
