import { COMPONENTS, UNEXPORTED_KIT_MODELS, loadComponent } from './catalog.js';
import { mount } from './scene-manager.js';
import { waitFonts, nextFrames } from './pages-shared.js';

const W = 360, H = 240;

export async function runGallery({ host, onItem, sequential = true } = {}) {
  await waitFonts();
  const params = new URLSearchParams(location.search);
  const family = params.get('family');
  const list = COMPONENTS.filter((c) => !family || c.family === family);
  const shots = [];
  for (const entry of list) {
    const cell = document.createElement('figure');
    cell.className = 'cell';
    cell.dataset.id = entry.id;
    const stage = document.createElement('div');
    stage.className = 'stage';
    stage.style.width = W + 'px';
    stage.style.height = H + 'px';
    const cap = document.createElement('figcaption');
    cap.innerHTML = `<strong>${entry.name}</strong><span>${entry.id}</span>`;
    cell.append(stage, cap);
    host.append(cell);
    let viewer;
    try {
      const { mod } = await loadComponent(entry.id);
      const built = await Promise.resolve(mod.build(mod.defaultOpts || {}));
      viewer = mount(stage, {
        object: built.group || built,
        instance: built,
        clearColor: '#f8f1e6',
        pixelRatio: 1,
        theme: 'light',
        controls: false,
        paused: true,
        scale: entry.defaultScale ?? 1,
        autoframe: true,
        fill: 0.82,
        preserveDrawingBuffer: true,
        label: entry.name,
      });
      // give VSM shadows a couple of frames
      viewer.render();
      await nextFrames(2);
      viewer.render();
      const url = viewer.snapshot();
      shots.push({ id: entry.id, name: entry.name, family: entry.family, ok: true, dataUrl: url });
      // replace the live canvas with a still so we don't keep a WebGL context
      const img = new Image();
      img.src = url;
      img.alt = entry.name;
      img.width = W; img.height = H;
      viewer.dispose();
      stage.innerHTML = '';
      stage.append(img);
      onItem?.(shots[shots.length - 1]);
    } catch (err) {
      if (viewer) try { viewer.dispose(); } catch {}
      cap.insertAdjacentHTML('beforeend', `<em class="err">${String(err.message || err)}</em>`);
      shots.push({ id: entry.id, name: entry.name, family: entry.family, ok: false, error: String(err && err.stack || err) });
      onItem?.(shots[shots.length - 1]);
      console.error(entry.id, err);
    }
  }
  const notes = UNEXPORTED_KIT_MODELS.map((u) => `${u.name}: ${u.reason}`);
  return { shots, notes, width: W, height: H };
}

export function stitchContactSheet(shots, { cols = 8, cellW = 360, cellH = 240, pad = 8, labelH = 28 } = {}) {
  const ok = shots.filter((s) => s.ok && s.dataUrl);
  const rows = Math.ceil(ok.length / cols);
  const canvas = document.createElement('canvas');
  canvas.width = cols * (cellW + pad) + pad;
  canvas.height = rows * (cellH + labelH + pad) + pad;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f8f1e6';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = '600 13px "Barlow Semi Condensed", sans-serif';
  ctx.fillStyle = '#3A2A22';
  return Promise.all(ok.map((s) => new Promise((res) => {
    const i = new Image();
    i.onload = () => res({ s, i });
    i.src = s.dataUrl;
  }))).then((items) => {
    items.forEach(({ s, i }, n) => {
      const c = n % cols, r = Math.floor(n / cols);
      const x = pad + c * (cellW + pad), y = pad + r * (cellH + labelH + pad);
      ctx.drawImage(i, x, y, cellW, cellH);
      ctx.fillStyle = '#3A2A22';
      ctx.fillText(s.name, x + 4, y + cellH + 18);
    });
    return canvas.toDataURL('image/png');
  });
}
