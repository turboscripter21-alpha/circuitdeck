import { currentUser, startSync, setProfile } from '/shared/account.js';
import { decide, firstStop, ROUTES, isComplete } from '/shared/routes.js';

const q = new URLSearchParams(location.search);
const edit = q.get('edit') === '1';
const $ = (id) => document.getElementById(id);

async function main() {
  const user = await currentUser();
  const s = user ? await startSync(user) : null;
  const to = decide('start', { signedIn: !!user, profile: s && s.profile, here: location.pathname + location.search, edit });
  if (to) return location.replace(to);
  let step = q.get('step') === 'track' ? 'track' : 'level';
  if (step === 'track' && !(s.profile && s.profile.level)) step = 'level';
  $('step-' + step).hidden = false;
  $('back').hidden = !isComplete(s.profile);
  const p = s.profile || {};
  document.querySelectorAll('[data-level]').forEach((b) => b.classList.toggle('is-on', b.dataset.level === p.level));
  document.querySelectorAll('[data-track]').forEach((b) => b.classList.toggle('is-on', b.dataset.track === p.track));
  document.documentElement.classList.remove('cs-guard');
  (document.querySelector('#step-' + step + ' .choice.is-on') || document.querySelector('#step-' + step + ' .choice')).focus();
}

document.querySelectorAll('[data-level]').forEach((b) => b.addEventListener('click', async () => {
  await setProfile({ level: b.dataset.level });
  location.href = ROUTES.START_TRACK + (edit ? '&edit=1' : '');
}));
document.querySelectorAll('[data-track]').forEach((b) => b.addEventListener('click', async () => {
  const p = await setProfile({ track: b.dataset.track });
  location.href = edit ? ROUTES.DASHBOARD : firstStop(p);
}));

document.getElementById('toLevel').addEventListener('click', () => { location.href = ROUTES.START_LEVEL + (edit ? '&edit=1' : ''); });

main().catch(() => { document.documentElement.classList.remove('cs-guard'); $('msg').textContent = 'Could not load your account. Check your connection and reload.'; });
