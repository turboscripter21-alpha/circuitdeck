import * as THREE from 'three';
import { COMPONENTS, loadComponent } from './catalog.js';
import { buildEsp32S3DevKitC1 } from './esp32s3-devkitc1.js';
import { mount } from './scene-manager.js';
import { createStage } from '../core/stage.js';
import { buildPi5, buildEsp32, buildBreadboard } from '../core/boards.js';
import { makePart } from '../core/parts.js';
import { wire, ribbon } from '../core/kit.js';
import { loadKit, wrap, MM_TO_CM } from './esp32-track/kit.js';
import { waitFonts, nextFrames, diffDataUrls } from './pages-shared.js';

const W = 512, H = 320;
const CORE_ORIG = {
  pi5: () => buildPi5(),
  esp32: () => buildEsp32(),
  esp32s3: () => buildEsp32({ s3: true }),
  'esp32s3-devkitc1': () => buildEsp32S3DevKitC1(),
  breadboard: () => buildBreadboard(),
  wire: () => ({ group: wire(new THREE.Vector3(-1.5, 0.05, 0), new THREE.Vector3(1.5, 0.05, 0.8), 0xc45c26) }),
  ribbon: () => ({ group: ribbon(new THREE.Vector3(-1.2, 0.2, 0), new THREE.Vector3(1.2, 0.2, 0.6), 1.1, 0xe8e0d0) }),
};

function originalBuilder(entry) {
  if (CORE_ORIG[entry.id]) return CORE_ORIG[entry.id];
  if (entry.family === 'part') return () => makePart(entry.id);
  if (entry.family === 'esp32-track') {
    return async () => {
      const Kit = await loadKit();
      // The extracted module already knows the right factory call; we still
      // invoke the raw kit export through a fresh import of that module's
      // documented call by building with a direct clone of the wrapper's
      // default path: load the wrapper's build after all. For "original"
      // we call the kit export the same way the wrapper does, from a
      // side channel: import the wrapper source's kitExport and… actually
      // the cleanest "original" is a second load of the kit function used
      // by the wrapper, which is the wrapper itself minus the file. We
      // treat "original" as a direct Kit[kitExport] when the call is
      // parameter-free, otherwise we use a map below.
      return originalTrack(entry, Kit);
    };
  }
  return null;
}

async function originalTrack(entry, Kit) {
  const calls = {
    'esp32-devkit-v1': () => wrap(Kit.Rn('ESP32 DevKit V1', 'Hover the parts to learn what they do.')),
    'esp32-breadboard': () => wrap(Kit.st()),
    'esp32-led': () => wrap(Kit.Tt('#e8392e', { height: 9 })),
    'esp32-resistor-220': () => wrap(Kit.qt(220)),
    'esp32-resistor-1k': () => wrap(Kit.qt(1e3)),
    'esp32-resistor-10k': () => wrap(Kit.qt(1e4)),
    'esp32-jumper': () => wrap(Kit.xt(new THREE.Vector3(-20, 0, 0), new THREE.Vector3(20, 0, 15), '#c45c26')),
    'esp32-wire-link': () => wrap(Kit.At(new THREE.Vector3(-15, 0, 0), new THREE.Vector3(15, 0, 0), '#2b2f38')),
    'esp32-touch-keys': () => wrap(Kit.An()),
    'esp32-phone': () => wrap(Kit.Rt()),
    'esp32-water-tank': () => wrap(Kit.Fn()),
    'esp32-level-probe': () => wrap(Kit.Dt()),
    'esp32-jsn-sr04t': () => wrap(Kit.Et()),
    'esp32-relay': () => wrap(Kit.Kt()),
    'esp32-pump': () => wrap(Kit.Pn()),
    'esp32-well': () => wrap(Kit.Tn()),
    'esp32-foot-valve': () => wrap(Kit.wn()),
    'esp32-mains-socket': () => wrap(Kit.jt()),
    'esp32-distance': () => wrap(Kit.ht()),
    'esp32-hcsr04p': () => wrap(Kit.Mn({ withLabel: true })),
    'esp32-traffic': () => wrap(Kit.jn()),
    'esp32-ring': () => wrap(Kit.Bt()),
    'esp32-fridge': () => wrap(Kit.Mt()),
    'esp32-tt-motor': () => wrap(Kit.yt()),
    'esp32-l9110s': () => wrap(Kit.Pt()),
    'esp32-oled-096': () => wrap(Kit.It({ big: false })),
    'esp32-oled-13': () => wrap(Kit.It({ big: true })),
    'esp32-parking-bay': () => wrap(Kit.Lt(36, 70)),
    'esp32-button-pad': () => wrap(Kit.ct()),
    'esp32-pot': () => wrap(Kit.Vt()),
    'esp32-buzzer': () => wrap(Kit.lt()),
    'esp32-barrier': () => wrap(Kit.it()),
    'esp32-laser': () => wrap(Kit.Ct()),
    'esp32-laser-rx': () => wrap(Kit.wt()),
    'esp32-toy-car': () => wrap(Kit.vt()),
    'esp32-toy-car-radar': () => wrap(Kit.Ht()),
    'esp32-solar-tracker': () => wrap(Kit.xn()),
    'esp32-sun': () => wrap(Kit.En()),
    'esp32-track': () => wrap(Kit.Dn(200)),
    'esp32-radar': () => wrap(Kit.Gt()),
    'esp32-keypad': () => wrap(Kit.St()),
    'esp32-safe': () => wrap(Kit.Yt()),
    'esp32-mood-lamp': () => wrap(Kit.Nt()),
    'esp32-light-sensor': () => wrap(Kit.Ot()),
    'esp32-cap': () => wrap(Kit.Xt()),
    'esp32-table-lamp': () => wrap(Kit.On()),
    'esp32-linear-axis': () => wrap(Kit.kt()),
    'esp32-steel-ball': () => wrap(Kit.Sn()),
    'esp32-ball-feeder': () => wrap(Kit.rt()),
    'esp32-bins': () => wrap(Kit.nt()),
    'esp32-a4988': () => wrap(Kit.Cn()),
    'esp32-capacitor': () => wrap(Kit.dt()),
    'esp32-dc-jack': () => wrap(Kit.pt()),
    'esp32-adapter-12v': () => wrap(Kit.Nn()),
  };
  const fn = calls[entry.id];
  if (!fn) throw new Error(`No original kit call for ${entry.id}`);
  return fn();
}

function box(parent, label) {
  const el = document.createElement('div');
  el.className = 'stage';
  el.style.width = W + 'px';
  el.style.height = H + 'px';
  const wrapEl = document.createElement('div');
  wrapEl.className = 'pane';
  const t = document.createElement('div');
  t.className = 'pane-label';
  t.textContent = label;
  wrapEl.append(t, el);
  parent.append(wrapEl);
  return el;
}

async function renderOnce(stage, built, scale) {
  const group = built.group || built.root || built;
  const viewer = mount(stage, {
    object: group,
    clearColor: '#f8f1e6',
    pixelRatio: 1,
    theme: 'light',
    controls: false,
    paused: true,
    scale,
    autoframe: true,
    fill: 0.82,
    preserveDrawingBuffer: true,
  });
  viewer.render();
  await nextFrames(3);
  rendererShadowKick(viewer);
  viewer.render();
  await nextFrames(1);
  viewer.render();
  const url = viewer.snapshot();
  const view = viewer.getView();
  return { viewer, url, view };
}

function rendererShadowKick(viewer) {
  viewer.renderer.shadowMap.needsUpdate = true;
}

export async function verifyAll({ host, log } = {}) {
  await waitFonts();
  const params = new URLSearchParams(location.search);
  const family = params.get('family');
  const list = COMPONENTS.filter((c) => !family || c.family === family);
  const results = [];
  for (const entry of list) {
    const row = document.createElement('section');
    row.className = 'row';
    row.dataset.id = entry.id;
    const h = document.createElement('h3');
    h.textContent = `${entry.name}  ·  ${entry.id}`;
    const panes = document.createElement('div');
    panes.className = 'panes';
    row.append(h, panes);
    host.append(row);
    const left = box(panes, 'original');
    const right = box(panes, 'extracted');
    const diffBox = document.createElement('div');
    diffBox.className = 'pane';
    const dt = document.createElement('div');
    dt.className = 'pane-label';
    dt.textContent = 'diff';
    const dimg = document.createElement('img');
    dimg.width = W; dimg.height = H;
    diffBox.append(dt, dimg);
    panes.append(diffBox);
    const meta = document.createElement('p');
    meta.className = 'meta';
    row.append(meta);
    let va, vb;
    try {
      const origFn = originalBuilder(entry);
      if (!origFn) throw new Error('no original builder');
      const origBuilt = await Promise.resolve(origFn());
      const { mod } = await loadComponent(entry.id);
      const extBuilt = await Promise.resolve(mod.build(mod.defaultOpts || {}));
      const scale = entry.defaultScale ?? 1;
      // Sequential renders: kit materials are cached and cannot be used by two
      // WebGL renderers at the same time.
      const A = await renderOnce(left, origBuilt, scale);
      const view = A.view;
      const floorY = A.viewer.ground.floor.position.y;
      const gridY = A.viewer.ground.grid.position.y;
      const sA = A.viewer.lights.shade;
      const shadow = {
        pos: sA.position.clone(), target: sA.target.position.clone(),
        left: sA.shadow.camera.left, right: sA.shadow.camera.right,
        top: sA.shadow.camera.top, bottom: sA.shadow.camera.bottom,
        near: sA.shadow.camera.near, far: sA.shadow.camera.far,
      };
      const urlA = A.url;
      A.viewer.dispose();
      const ia = new Image(); ia.src = urlA; ia.width = W; ia.height = H;
      left.innerHTML = ''; left.append(ia);

      const B = await renderOnce(right, extBuilt, scale);
      B.viewer.setView(view);
      B.viewer.ground.floor.position.y = floorY;
      B.viewer.ground.grid.position.y = gridY;
      const sB = B.viewer.lights.shade;
      sB.position.copy(shadow.pos);
      sB.target.position.copy(shadow.target);
      Object.assign(sB.shadow.camera, {
        left: shadow.left, right: shadow.right, top: shadow.top, bottom: shadow.bottom,
        near: shadow.near, far: shadow.far,
      });
      sB.shadow.camera.updateProjectionMatrix();
      sB.target.updateMatrixWorld();
      B.viewer.renderer.shadowMap.needsUpdate = true;
      B.viewer.render();
      await nextFrames(1);
      B.viewer.render();
      const urlB = B.viewer.snapshot();
      B.viewer.dispose();
      const ib = new Image(); ib.src = urlB; ib.width = W; ib.height = H;
      right.innerHTML = ''; right.append(ib);
      const diff = await diffDataUrls(urlA, urlB);
      dimg.src = diff.diffDataUrl;
      const rec = {
        id: entry.id, name: entry.name, family: entry.family, ok: true,
        mismatch: diff.mismatch, mismatchPct: diff.mismatchPct, mae: diff.mae, max: diff.max,
        identical: diff.identical,
        originalDataUrl: urlA, extractedDataUrl: urlB, diffDataUrl: diff.diffDataUrl,
      };
      results.push(rec);
      meta.textContent = diff.identical
        ? `identical  (0 / ${diff.pixels} pixels)`
        : `mismatch ${diff.mismatch} px (${diff.mismatchPct}%), MAE ${diff.mae}, max Δ ${diff.max}`;
      meta.classList.toggle('bad', diff.mismatchPct > 0.5);
      log?.(rec);
    } catch (err) {
      try { va?.dispose(); } catch {}
      try { vb?.dispose(); } catch {}
      const rec = { id: entry.id, name: entry.name, family: entry.family, ok: false, error: String(err && err.stack || err) };
      results.push(rec);
      meta.textContent = 'ERROR: ' + rec.error;
      meta.classList.add('bad');
      log?.(rec);
      console.error(entry.id, err);
    }
  }
  return results;
}

// createStage vs extracted scene-manager, same Pi 5 model, same canvas size.
export async function verifyStageVsManager({ host } = {}) {
  await waitFonts();
  const row = document.createElement('section');
  row.className = 'row';
  const h = document.createElement('h3');
  h.textContent = 'Stage extraction: createStage (src/core/stage.js) vs mount() — Raspberry Pi 5';
  const panes = document.createElement('div');
  panes.className = 'panes';
  row.append(h, panes);
  host.append(row);

  const leftWrap = box(panes, 'createStage');
  const rightWrap = box(panes, 'scene-manager');
  // createStage needs a <canvas> already in the box, plus dummy DOM
  leftWrap.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:100%;';
  const tagsEl = document.createElement('div');
  const leadersEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const tipEl = document.createElement('div');
  tipEl.innerHTML = '<b></b><span></span>';
  const viewbar = document.createElement('div');
  const rigEl = document.createElement('div');
  const extras = document.createElement('div');
  extras.style.cssText = 'position:absolute;left:-9999px';
  extras.append(tagsEl, leadersEl, tipEl, viewbar, rigEl);
  leftWrap.append(canvas, extras);
  // parent for tipEl.getBoundingClientRect path
  const holder = document.createElement('div');
  holder.style.cssText = 'position:relative;width:100%;height:100%';
  // actually tipEl already has no special parent need if we never hover

  const stage = createStage({ canvas, tagsEl, leadersEl, tipEl, viewbar, rigEl });
  stage.renderer.setPixelRatio(1);
  stage.renderer.setClearColor(0xf8f1e6, 1);
  stage.resize();
  const pi = buildPi5();
  stage.content.add(pi.group);
  stage.frame([pi.group], { fill: 0.82 });
  stage.render();
  await nextFrames(3);
  stage.renderer.shadowMap.needsUpdate = true;
  stage.render();
  const urlA = canvas.toDataURL('image/png');

  const B = await (async () => {
    const built = buildPi5();
    return renderOnce(rightWrap, built, 1);
  })();
  B.viewer.setView(stage.getView());
  B.viewer.ground.floor.position.copy(stage.scene.children.find((c) => c.isMesh && c.receiveShadow)?.position || B.viewer.ground.floor.position);
  B.viewer.renderer.shadowMap.needsUpdate = true;
  B.viewer.render();
  await nextFrames(1);
  B.viewer.render();
  const urlB = B.viewer.snapshot();
  const diff = await diffDataUrls(urlA, urlB);

  const ia = new Image(); ia.src = urlA; ia.width = W; ia.height = H;
  const ib = new Image(); ib.src = urlB; ib.width = W; ib.height = H;
  try { stage.stop(); } catch {}
  B.viewer.dispose();
  leftWrap.innerHTML = ''; leftWrap.append(ia);
  rightWrap.innerHTML = ''; rightWrap.append(ib);
  const diffBox = document.createElement('div');
  diffBox.className = 'pane';
  diffBox.innerHTML = '<div class="pane-label">diff</div>';
  const dimg = new Image(); dimg.src = diff.diffDataUrl; dimg.width = W; dimg.height = H;
  diffBox.append(dimg);
  panes.append(diffBox);
  const meta = document.createElement('p');
  meta.className = 'meta';
  meta.textContent = `mismatch ${diff.mismatch} px (${diff.mismatchPct}%), MAE ${diff.mae}, max Δ ${diff.max}`;
  row.append(meta);
  return {
    id: 'pi5-stage-vs-manager',
    name: 'createStage vs mount() (Pi 5)',
    ok: true,
    mismatch: diff.mismatch,
    mismatchPct: diff.mismatchPct,
    mae: diff.mae,
    max: diff.max,
    originalDataUrl: urlA,
    extractedDataUrl: urlB,
    diffDataUrl: diff.diffDataUrl,
  };
}
