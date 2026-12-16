// Circuit Sim route map: the single source of truth for sign-in, onboarding,
// the dashboard and the guards. Other pages link to these constants (or the
// literal paths, which never change without updating this file).
//
// Owners: sign-in / onboarding / dashboard / guards = VSSD-11 (this file);
// landing = Athena; Learn, test, certificate, verify = Vladimir 3 Son.

export const BOARDS = ['esp32', 'pi5'];
export const LEVELS = ['beginner', 'intermediate'];

export const ROUTES = Object.freeze({
  LANDING: '/welcome/',
  SIGNIN: '/welcome/signin/',            // Google or emailed sign-in link; ?next=<same-site path>
  START: '/welcome/start/',              // onboarding: ?step=level | ?step=track
  START_LEVEL: '/welcome/start/?step=level',
  START_TRACK: '/welcome/start/?step=track',
  DASHBOARD: '/welcome/dashboard/',      // "My Dashboard", home after sign-in
  LEARN: '/welcome/learn/',              // ?board=esp32|pi5   (Vladimir 3 Son)
  TEST: '/welcome/learn/test/',          // ?board=esp32|pi5   (Vladimir 3 Son)
  CERTIFICATE: '/welcome/learn/certificate/', // ?board=esp32|pi5 (Vladimir 3 Son)
  VERIFY: '/welcome/verify/',            // ?id=XXXX, public  (Vladimir 3 Son)
  SANDBOX: '/sandbox/',                  // Intermediate: free 3D board (?board=esp32|pi5)
  PI_LAB: '/pi-ml/',                     // Pi AI Lab
});

const board = (b) => (BOARDS.includes(b) ? b : 'esp32');
export const learnUrl = (b) => ROUTES.LEARN + '?board=' + board(b);
export const testUrl = (b) => ROUTES.TEST + '?board=' + board(b);
export const certificateUrl = (b) => ROUTES.CERTIFICATE + '?board=' + board(b);
export const verifyUrl = (id) => ROUTES.VERIFY + '?id=' + encodeURIComponent(id);
export const sandboxUrl = (b) => ROUTES.SANDBOX + '?board=' + board(b);
export const signinUrl = (next) => ROUTES.SIGNIN + (next ? '?next=' + encodeURIComponent(next) : '');

// Only same-site absolute paths are allowed as ?next= (no open redirects).
export function safeNext(n) {
  if (typeof n !== 'string' || !n.startsWith('/') || n.startsWith('//') || n.includes('\\')) return null;
  if (n.startsWith(ROUTES.SIGNIN)) return null;
  return n;
}

export const isComplete = (p) => !!(p && LEVELS.includes(p.level) && BOARDS.includes(p.track));

// Where a freshly onboarded user goes: Beginner -> Learn path, Intermediate -> sandbox.
export const firstStop = (p) => (p.level === 'intermediate' ? sandboxUrl(p.track) : learnUrl(p.track));

// Where a signed-in user goes after sign-in (returning users -> dashboard).
export function afterSignIn(p, next) {
  if (!isComplete(p)) return ROUTES.START_LEVEL;
  return safeNext(next) || ROUTES.DASHBOARD;
}

// Route guard decision. Returns a URL to redirect to, or null to stay.
// page: 'signin' | 'start' | 'dashboard' | 'learn' | 'sandbox' | 'auth'
// s: { signedIn, profile: {level, track}, unlocked, here (current path+query), edit }
export function decide(page, s) {
  const here = s.here || '/';
  if (page === 'signin') return s.signedIn ? afterSignIn(s.profile, s.next) : null;
  if (!s.signedIn) return signinUrl(here);
  if (page === 'auth') return null;
  if (page === 'start') return isComplete(s.profile) && !s.edit ? ROUTES.DASHBOARD : null;
  if (!isComplete(s.profile)) return ROUTES.START_LEVEL;
  if (page === 'sandbox' && s.profile.level !== 'intermediate' && !s.unlocked) return ROUTES.DASHBOARD + '?locked=sandbox';
  return null;
}
