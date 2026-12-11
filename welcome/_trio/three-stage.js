// Live 3D for the trio layouts. Uses the app's own scene (src/three) and board/part
// builders as they are; only places them, frames the camera and renders on demand.
// DPR capped at 1.5, transparent canvas, no floor grid, renders paused off screen.
export function hasWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
let mods = null;
export async function load3D() {
  if (mods) return mods;
  const [THREE, sm, ss, bd, parts] = await Promise.all([
    import('three'), import('/src/three/scene-manager.js'), import('/src/three/scene-setup.js'), import('/welcome/lib/board.js'), import('/src/core/parts.js'),
  ]);
  mods = { THREE, mount: sm.mount, viewDir: ss.viewDir, PRESET: ss.PRESET, buildBoard: bd.buildBoard, builtOf: bd.builtOf, makePart: parts.makePart, drawScreen: parts.drawScreen };
  return mods;
}
export function hold(THREE, o) { const g = new THREE.Group(); g.add(o); return g; }
export function lift(THREE, g) { g.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(g); g.position.y -= bb.min.y; g.updateMatrixWorld(true); return g; }

/** A live 3D stage inside el. Returns helpers to frame, aim, render and project. */
export async function stage3d(el, { fill = 0.86, label = '3D board' } = {}) {
  const M = await load3D();
  const { THREE, mount, viewDir, PRESET } = M;
  const root = new THREE.Group();
  const viewer = mount(el, { object: root, theme: 'light', paused: true, controls: false, preserveDrawingBuffer: false, fill, label });
  viewer.ground.grid.visible = false;
  viewer.ground.shadowMat.color.set('#000000'); viewer.ground.shadowMat.opacity = 0.22;
  viewer.scene.traverse((l) => { if (l.isLight && l.castShadow && l.shadow) { l.shadow.mapSize.set(2048, 2048); l.shadow.radius = 4; l.shadow.map?.dispose(); l.shadow.map = null; } });
  viewer.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  viewer.resize();
  viewer.canvas.style.touchAction = 'pan-y';
  viewer.canvas.setAttribute('role', 'img');
  const cam = viewer.camera;
  const S = { M, THREE, viewer, root, canvas: viewer.canvas, center: new THREE.Vector3(), zoom: 40, az: 0, el: 0, zoomMul: 1 };
  /** frame these objects; returns { center, zoom } without changing the current aim */
  S.fit = (objs = [root], opts = {}) => {
    viewer.frame(objs, { fill: opts.fill ?? fill });
    const box = new THREE.Box3(); for (const o of objs) box.expandByObject(o);
    const c = box.getCenter(new THREE.Vector3()); c.y = Math.min(c.y, 1.2);
    return { center: c, zoom: cam.zoom };
  };
  S.home = (objs, opts) => { const f = S.fit(objs, opts); S.center.copy(f.center); S.zoom = f.zoom; return f; };
  S.aim = () => {
    cam.position.copy(S.center).addScaledVector(viewDir(PRESET.view.azimuth + S.az, PRESET.view.elevation + S.el), PRESET.camera.distance);
    cam.lookAt(S.center); cam.zoom = S.zoom * S.zoomMul; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  };
  S.render = () => { S.aim(); viewer.render(); };
  const v = new THREE.Vector3();
  S.project = (p) => { v.copy(p).project(cam); return [(v.x + 1) / 2 * el.clientWidth, (1 - v.y) / 2 * el.clientHeight]; };
  /** count painted pixels right after a render (works without preserveDrawingBuffer) */
  S.probe = () => {
    S.render();
    const gl = viewer.renderer.getContext(); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let n = 0; for (let i = 3; i < px.length; i += 16) if (px[i] > 20) n++;
    return { w, h, painted: n / (px.length / 16) };
  };
  S.snapshot = () => { S.render(); return viewer.canvas.toDataURL('image/png'); };
  // on-demand render loop: tick(now) returns true to keep animating; paused off screen
  let on = true, raf = 0, last = 0, tick = null;
  S.onTick = (f) => { tick = f; S.request(); };
  S.request = () => { if (!raf && on && !document.hidden) raf = requestAnimationFrame(loop); };
  function loop(now) {
    raf = 0;
    if (!on || document.hidden) return;
    if (now - last < 32) { raf = requestAnimationFrame(loop); return; }
    last = now;
    const more = tick ? tick(now) : false;
    S.render();
    if (more) raf = requestAnimationFrame(loop);
  }
  new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on) S.request(); }, { rootMargin: '20% 0px' }).observe(el);
  document.addEventListener('visibilitychange', () => S.request());
  new ResizeObserver(() => { viewer.resize(); S.onResize?.(); S.request(); }).observe(el);
  return S;
}
