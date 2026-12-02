// Small scene manager: the UI talks to 3D only through this API.
// Owns the canvas, renderer, camera, lights, env, floor, outline pass and loop.
// Sizes with ResizeObserver from the canvas's client box (no CSS transforms
// or filters on the canvas — those would distort the 3D).
import * as THREE from 'three';
import {
  PRESET, THREE_REVISION_EXPECTED, viewDir,
  createRenderer, createCamera, createComposer,
  setupEnvironment, setupLights, setupFloor, assignLayers,
} from './scene-setup.js';
import { createControls } from './controls.js';

export { PRESET, THREE_REVISION_EXPECTED };

function asObject3D(built) {
  if (!built) return null;
  if (built.isObject3D) return built;
  if (built.group?.isObject3D) return built.group;
  if (built.root?.isObject3D) return built.root;
  return null;
}

function disposeObject(root) {
  if (!root) return;
  root.traverse((o) => {
    o.geometry?.dispose?.();
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    for (const m of mats) {
      // Cached kit materials are reused across models — never dispose those.
      if (m.userData?.shared || m.userData?.cached) continue;
      // Unique maps (silkscreen, body texture) are safe to dispose with the mesh
      // only if they are not the shared glow sprite. The kit glow texture is
      // module-global; skip maps without a canvas (the glow is 64×64 shared).
      if (m.map?.userData?.canvas && m.map.userData.disposable !== false) {
        m.map.dispose?.();
      }
      // MeshStandardMaterials created uniquely (opts.unique) can be disposed.
      if (m.userData?.unique || m.transparent) {
        // still skip if it might be cached; kit.mat() does not mark cache entries.
        // Safer: never dispose materials here. Geometries are unique per build.
      }
    }
  });
}

/**
 * Mount a self-contained 3D viewer in a container element.
 *
 * @param {HTMLElement} container
 * @param {object} [opts]
 * @param {Function} [opts.build]  builder that returns a THREE.Group or { group }
 * @param {THREE.Object3D} [opts.object]  already-built object to show
 * @param {string} [opts.clearColor]  opaque clear (use this when the page background changes)
 * @param {number} [opts.clearAlpha]
 * @param {number} [opts.pixelRatio]  override (tests should pass 1)
 * @param {'light'|'dark'} [opts.theme]
 * @param {boolean} [opts.controls=true]
 * @param {boolean} [opts.autoframe=true]
 * @param {number} [opts.fill=0.8]  framing fill factor, same as stage.js
 * @param {number} [opts.scale=1]  e.g. 0.1 to bring ESP32-track (mm) models into the cm world
 * @returns {object} viewer API
 */
export function mount(container, opts = {}) {
  if (typeof THREE.REVISION === 'string' && THREE.REVISION !== THREE_REVISION_EXPECTED) {
    console.warn(`[circuit-sim 3d] expected three.js r${THREE_REVISION_EXPECTED}, got r${THREE.REVISION}`);
  }
  const theme = opts.theme === 'dark' ? 'dark' : 'light';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', opts.label || '3D model');
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none;';
  container.appendChild(canvas);

  const renderer = createRenderer(canvas, {
    clearColor: opts.clearColor,
    clearAlpha: opts.clearAlpha,
    pixelRatio: opts.pixelRatio,
    preserveDrawingBuffer: opts.preserveDrawingBuffer ?? true,
  });
  const composer = createComposer(renderer, theme);
  const scene = new THREE.Scene();
  const camera = createCamera();
  setupEnvironment(renderer, scene);
  const lights = setupLights(scene);
  const ground = setupFloor(scene, theme);
  if (theme === 'dark') composer.setLineColor('#0b0e17');

  const content = new THREE.Group();
  scene.add(content);
  const controls = (opts.controls === false) ? null : createControls(camera, canvas);

  const built = opts.object ? { group: opts.object, instance: null }
    : (opts.build ? { instance: opts.build(opts.buildOpts || {}), group: null } : { instance: null, group: null });
  if (built.instance) built.group = asObject3D(built.instance);
  if (built.group) {
    if (opts.scale && opts.scale !== 1) built.group.scale.setScalar(opts.scale);
    content.add(built.group);
  }
  assignLayers([content]);

  let running = true;
  let raf = 0;
  let shadowAt = 0;

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const pr = renderer.getPixelRatio();
    if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) {
      renderer.setSize(w, h, false);
      composer.setSize(w, h, pr);
    }
    camera.left = -w / 2; camera.right = w / 2; camera.top = h / 2; camera.bottom = -h / 2;
    camera.updateProjectionMatrix();
  }

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  let home = { pos: camera.position.clone(), target: new THREE.Vector3(), zoom: camera.zoom };

  function frame(objects = [content], frameOpts = {}) {
    const box = new THREE.Box3();
    for (const o of objects) box.expandByObject(o);
    if (box.isEmpty()) return;
    resize();
    const center = box.getCenter(new THREE.Vector3());
    center.y = Math.min(center.y, 1.2);
    if (frameOpts.offset) center.add(new THREE.Vector3(...frameOpts.offset));
    const dir = viewDir(PRESET.view.azimuth + (frameOpts.azimuth || 0), frameOpts.elevation ?? PRESET.view.elevation);
    camera.position.copy(center).addScaledVector(dir, PRESET.camera.distance);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    const inv = camera.matrixWorldInverse, p = new THREE.Vector3();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      p.set(x, y, z).applyMatrix4(inv);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    const W = canvas.clientWidth || 800, H = canvas.clientHeight || 500;
    const fill = frameOpts.fill ?? opts.fill ?? 0.8;
    camera.zoom = Math.min(W / Math.max(1e-6, x1 - x0), H / Math.max(1e-6, y1 - y0)) * fill;
    camera.updateProjectionMatrix();
    const look = center.clone();
    if (controls) {
      controls.minZoom = camera.zoom * 0.3;
      controls.maxZoom = camera.zoom * 8;
      controls.target.copy(look);
      controls.update();
    }
    home = { pos: camera.position.clone(), target: look.clone(), zoom: camera.zoom };
    const size = box.getSize(new THREE.Vector3());
    ground.floor.position.y = box.min.y - 0.4;
    ground.grid.position.y = box.min.y - 0.405;
    lights.fitShadow(center.clone().setY(box.min.y), Math.max(size.x, size.z) * 0.62 + 2.4);
    renderer.shadowMap.needsUpdate = true;
  }

  function setView(v) {
    if (!v) return;
    camera.position.copy(v.pos);
    if (controls) controls.target.copy(v.target);
    camera.zoom = v.zoom;
    camera.updateProjectionMatrix();
    controls?.update();
  }
  function getView() {
    return { pos: camera.position.clone(), target: (controls ? controls.target : new THREE.Vector3()).clone(), zoom: camera.zoom };
  }

  function render() {
    assignLayers([content]);
    composer.setLineScale(Math.min(1, Math.max(0.6, Math.sqrt(camera.zoom / 60))));
    const now = performance.now();
    if (now > shadowAt) { shadowAt = now + 300; renderer.shadowMap.needsUpdate = true; }
    composer.render(scene, camera, null);
  }

  function loop() {
    if (!running) return;
    controls?.update();
    render();
    raf = requestAnimationFrame(loop);
  }

  resize();
  if (opts.autoframe !== false) frame();
  if (opts.view) setView(opts.view);
  if (opts.paused) {
    render();
  } else {
    loop();
  }

  function dispose() {
    running = false;
    cancelAnimationFrame(raf);
    ro.disconnect();
    controls?._cdDisposeExtras?.();
    controls?.dispose?.();
    disposeObject(content);
    composer.colorTarget?.dispose?.();
    composer.normalTarget?.dispose?.();
    composer.normalMaterial?.dispose?.();
    composer.material?.dispose?.();
    ground.floor.geometry.dispose();
    ground.grid.geometry.dispose();
    ground.shadowMat.dispose();
    ground.gridMat.dispose();
    renderer.dispose();
    canvas.remove();
  }

  return {
    canvas, scene, camera, controls, renderer, composer, content,
    instance: built.instance, group: built.group,
    lights, ground,
    frame, render, resize, setView, getView, setAmbient: lights.setAmbient,
    snapshot() { return canvas.toDataURL('image/png'); },
    dispose,
  };
}
