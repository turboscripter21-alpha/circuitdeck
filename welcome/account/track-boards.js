// Real 3D boards on the "Pick your board" cards: the detailed ESP32-S3 and the
// Raspberry Pi 5 from the app's own builders (same helper as the landing pages).
// Light: the 3D code loads only when the track step is shown, each card gets a
// fixed three-quarter view (no animation loop), rendering stops off screen, and
// without WebGL the rendered still images stay.
import { liveBoard, webglOK, reduceMotion } from '/welcome/lib/board.js';

const slots = [...document.querySelectorAll('[data-board3d]')];
if (slots.length && webglOK() && !/[?&]gl=0/.test(location.search)) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const el = e.target;
      if (!e.isIntersecting) continue;
      if (!el.dataset.state) start(el);
      else if (el._st) el._st.settle(300);
    }
  }, { rootMargin: '30% 0px' });
  slots.forEach((s) => io.observe(s));
}

async function start(slot) {
  slot.dataset.state = 'loading';
  const stage = slot.querySelector('[data-stage]');
  try {
    const st = await liveBoard(stage, { id: slot.dataset.board3d, fill: 0.82, label: slot.dataset.label || '3D board' });
    slot._st = st;
    // a gentle fixed angle, slightly turned, so the board reads as 3D
    st.setTarget(reduceMotion ? 0.18 : 0.28, 0.02);
    slot.dataset.state = 'live';
    slot.classList.add('is-live');
  } catch (err) {
    slot.dataset.state = 'poster';
    console.warn('[start] board kept as a still:', err);
  }
}
