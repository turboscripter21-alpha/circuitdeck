// Circuit Sim, "Scroll" landing (/welcome/scroll/): one live desk, one continuous camera.
// The real ESP32 and Raspberry Pi 5 from the app's own builders (welcome/lib/board.js ->
// src/three/detailed-boards.js), the app's scene (src/three/scene-manager.js) and parts
// (src/core/parts.js, kit.js wire). This file only places things on the desk, moves the
// camera from a scroll-driven pose value and renders on demand.
// One WebGL context, DPR capped at 1.5 (drops to 1 on slow frames), no frames while idle,
// hidden or off-screen. Model files are never modified, only placed.
import * as THREE from 'three';
import { mount } from '/src/three/scene-manager.js';
import { viewDir, assignLayers } from '/src/three/scene-setup.js';
import { makePart, drawScreen } from '/src/core/parts.js';
import { wire } from '/src/core/kit.js';
import { buildBoard, builtOf } from '../lib/board.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const DEG = Math.PI / 180;

// ---------------- the desk (centimetres, like the app)
const ESP_AT = V(0, 0, 0);
const PI_AT = V(13.6, 0, -2.6);
const OLED_AT = V(5.0, 0, 1.5);
const CAM_AT = V(10.7, 1.3, 2.5);   // on a small riser, so it looks slightly down at the OLED
const WIRE = { led: 0xe5484d, dht22: 0xf0b429, sda: 0x2f7cf6, scl: 0x30b36b, neo: 0x30b36b, ribbon: 0xe9e4d8 };
const NEO = [[255, 77, 109], [61, 220, 151], [77, 163, 255]];

export async function createDesk(stage, opts = {}) {
  const S = { visible: true, hidden: document.hidden, raf: 0, frames: 0, calls: 0, renderMs: 10, slow: 0, g: -1, pose: null,
    poses: [], scene: { led: 'off', oled: 'off', ring: false }, timers: {}, shadowDirty: true, dpr: Math.min(window.devicePixelRatio || 1, 1.5) };
  const viewer = mount(stage, {
    object: new THREE.Group(), theme: 'light', clearColor: opts.clearColor || '#f8f1e6', clearAlpha: 1,
    pixelRatio: S.dpr, paused: true, controls: false, autoframe: false, preserveDrawingBuffer: false, label: '3D desk',
  });
  const { canvas, camera, renderer, composer, scene } = viewer;
  canvas.style.touchAction = 'pan-y';
  canvas.setAttribute('aria-hidden', 'true');
  viewer.ground.grid.visible = false;
  renderer.info.autoReset = false;

  // ---------------- boards
  const [espG, piG] = await Promise.all([buildBoard('esp32'), buildBoard('pi5')]);
  const esp = builtOf('esp32'), pi = builtOf('pi5');
  const place = (g, at) => { g.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(g); g.position.set(at.x, at.y - b.min.y, at.z); g.updateMatrixWorld(true); viewer.content.add(g); };
  place(espG, ESP_AT); place(piG, PI_AT);
  const espBox = new THREE.Box3().setFromObject(espG), piBox = new THREE.Box3().setFromObject(piG);
  const pinW = (built, g, name) => { built.resetPins?.(); const p = built.pinPoint(name); return p ? p.clone().applyMatrix4(g.matrixWorld) : null; };
  // board pin points are in the board's own frame; the builders return them relative to the group
  const P = {
    gpio2: pinW(esp, espG, 'GPIO2'), gpio4: pinW(esp, espG, 'GPIO4'), gpio21: pinW(esp, espG, 'GPIO21'), gpio22: pinW(esp, espG, 'GPIO22'),
    pi18: pinW(pi, piG, 'GPIO18'),
  };
  let cam0 = null; piG.traverse((x) => { if (!cam0 && x.userData?.info?.title === 'CAM/DISP 0') cam0 = x; });
  const cam0B = cam0 ? new THREE.Box3().setFromObject(cam0) : null;
  P.cam0 = cam0B ? cam0B.getCenter(V(0, 0, 0)).setY(cam0B.max.y) : V(PI_AT.x + 1.7, 0.5, PI_AT.z + 2);

  // ---------------- parts
  const parts = {};
  function addPart(key, type, at, o = {}) {
    const inst = makePart(type, o.opts || {});
    const h = new THREE.Group(); h.name = 'part-' + key;
    const inner = new THREE.Group(); inner.add(inst.group); h.add(inner);
    if (o.tilt) inner.rotation.x = o.tilt;
    if (o.lift) inner.position.y = o.lift;
    h.rotation.y = o.yaw || 0; h.scale.setScalar(o.scale || 1);
    h.position.copy(at); h.updateMatrixWorld(true);
    viewer.content.add(h);
    parts[key] = { inst, h };
    return parts[key];
  }
  const pinOf = (key, name) => parts[key].inst.pins[name].clone().applyMatrix4(parts[key].inst.group.matrixWorld);
  const wires = [];
  const addWire = (a, b, col, lift) => { const w = wire(a, b, col, lift ? { lift } : {}); w.traverse((o) => { if (o.isMesh) o.castShadow = true; }); viewer.content.add(w); wires.push(w); return w; };

  addPart('led', 'led', V(2.7, 0, -3.3), { opts: { color: 'red' } });
  addPart('dht22', 'dht22', V(0.25, 0, -4.4));
  // the OLED stands up on its pin edge, screen turned to the Pi camera
  const toCam = Math.atan2(CAM_AT.x - OLED_AT.x, CAM_AT.z - OLED_AT.z);
  addPart('oled', 'oled', OLED_AT, { tilt: Math.PI / 2 - 0.2, lift: 1.4, yaw: toCam });
  // the camera module looks back at the OLED
  const toOled = Math.atan2(OLED_AT.x - CAM_AT.x, OLED_AT.z - CAM_AT.z);
  addPart('cam', 'cam3', CAM_AT, { yaw: toOled });
  const riser = new THREE.Mesh(new THREE.BoxGeometry(2.6, CAM_AT.y, 2.2), new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.85 }));
  riser.position.set(CAM_AT.x, CAM_AT.y / 2, CAM_AT.z); riser.rotation.y = toOled; riser.castShadow = true; riser.receiveShadow = true;
  viewer.content.add(riser);
  addPart('neo', 'ring', V(PI_AT.x - 1.6, 0, PI_AT.z - 6.4), { scale: 0.75, yaw: Math.PI });

  addWire(pinOf('led', 'A'), P.gpio2, WIRE.led);
  addWire(pinOf('dht22', 'DATA'), P.gpio4, WIRE.dht22);
  addWire(pinOf('oled', 'SDA'), P.gpio21, WIRE.sda, 1.1);
  addWire(pinOf('oled', 'SCL'), P.gpio22, WIRE.scl, 1.3);
  addWire(pinOf('cam', 'CSI'), P.cam0, WIRE.ribbon, 1.2);
  if (P.pi18) addWire(pinOf('neo', 'DIN'), P.pi18, WIRE.neo);
  assignLayers([viewer.content]);

  // world anchors the page uses (labels, viewfinder, framing)
  const boxOf = (o) => new THREE.Box3().setFromObject(o);
  const B = {
    esp: espBox, pi: piBox, led: boxOf(parts.led.h), dht22: boxOf(parts.dht22.h), oled: boxOf(parts.oled.h), cam: boxOf(parts.cam.h), neo: boxOf(parts.neo.h),
  };
  B.desk = new THREE.Box3(); for (const k of ['esp', 'pi', 'led', 'dht22', 'oled', 'cam', 'neo']) B.desk.union(B[k]);
  B.espSide = new THREE.Box3(); for (const k of ['esp', 'led', 'dht22', 'oled']) B.espSide.union(B[k]);
  B.piSide = new THREE.Box3(); for (const k of ['pi', 'cam', 'neo']) B.piSide.union(B[k]);
  B.blink = new THREE.Box3().setFromPoints([P.gpio2.clone().add(V(-1.2, 0, 1.2)), B.led.max.clone().add(V(0.6, 0, 0)), B.led.min.clone().add(V(-0.4, 0, -0.4))]);
  B.chip = new THREE.Box3(V(espBox.min.x, espBox.min.y, espBox.min.z), V(espBox.max.x, espBox.max.y, espBox.max.z)).union(B.led);
  // the OLED screen: the module's top face, in world space
  const screenPts = [[-1.15, -0.32], [1.15, -0.32], [-1.15, 0.83], [1.15, 0.83]].map(([x, z]) => V(x, 0.3, z).applyMatrix4(parts.oled.inst.group.matrixWorld));
  const screenC = screenPts.reduce((a, p) => a.add(p), V(0, 0, 0)).multiplyScalar(0.25);
  // the lens: centre of the module's glass, nudged forward along its view line
  const lensLocal = V(0, 0.96, -0.15);
  let glass = null; parts.cam.inst.group.traverse((o) => { if (!glass && o.isMesh && o.geometry?.type === 'CircleGeometry') glass = o; });
  const lens = glass ? glass.getWorldPosition(V(0, 0, 0)) : lensLocal.applyMatrix4(parts.cam.inst.group.matrixWorld);
  const lensDir = screenC.clone().sub(lens).normalize();
  const eye = lens.clone().addScaledVector(lensDir, 1.5);   // just past the module's own base

  viewer.ground.floor.position.y = -0.01;
  viewer.lights.fitShadow(B.desk.getCenter(V(0, 0, 0)).setY(0), 15);

  // ---------------- scene states the page asks for
  function setOled(mode) {
    const inst = parts.oled.inst;
    drawScreen(inst, (ctx, w, h) => {
      ctx.fillStyle = '#05070a'; ctx.fillRect(0, 0, w, h);
      if (mode === 'temp') {
        ctx.fillStyle = '#8fdcff'; ctx.textBaseline = 'top';
        ctx.font = '700 22px ui-monospace, Menlo, monospace'; ctx.fillText('DHT22  GPIO4', 14, 14);
        ctx.font = '700 54px ui-monospace, Menlo, monospace'; ctx.fillText('24.0 C', 14, 50);
      } else if (mode === 'qr') {
        // a code drawn the way the app's QR code reader project draws its sample (src/pi5/projects-b.js)
        const s = 112, x0 = (w - s) / 2, y0 = (h - s) / 2, n = 21, c = s / n;
        ctx.fillStyle = '#e8f6ff';
        let seed = 7919;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          const inF = (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9);
          if (!inF && rnd() > 0.52) ctx.fillRect(x0 + x * c, y0 + y * c, Math.ceil(c), Math.ceil(c));
        }
        const finder = (fx, fy) => { ctx.fillRect(x0 + fx * c, y0 + fy * c, 7 * c, 7 * c); ctx.fillStyle = '#05070a'; ctx.fillRect(x0 + (fx + 1) * c, y0 + (fy + 1) * c, 5 * c, 5 * c); ctx.fillStyle = '#e8f6ff'; ctx.fillRect(x0 + (fx + 2) * c, y0 + (fy + 2) * c, 3 * c, 3 * c); };
        finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
      }
    });
  }
  setOled('off');
  const neoLeds = []; parts.neo.inst.group.traverse((o) => { if (o.isMesh && o.material?.emissive && o.geometry?.type === 'BoxGeometry' && o.material !== parts.neo.inst.group.children[0]?.material) neoLeds.push(o.material); });
  const neoOff = () => { parts.neo.inst.set({ pixels: [] }); neoLeds.forEach((m) => m.color.set(0xf3f1ec)); };
  const neoShow = (i) => { const col = NEO[i % 3]; parts.neo.inst.set({ pixels: Array.from({ length: 12 }, () => col) }); neoLeds.forEach((m) => m.color.setRGB(col[0] / 255, col[1] / 255, col[2] / 255)); };
  neoOff();

  function setScene(next) {
    const cur = S.scene;
    if (next.led !== undefined && next.led !== cur.led) {
      cur.led = next.led; clearInterval(S.timers.led);
      if (cur.led === 'blink' && !reduce.matches) {
        let on = true; parts.led.inst.set({ on });
        S.timers.led = setInterval(() => { if (!live()) return; on = !on; parts.led.inst.set({ on }); kick(); }, 600);
      } else parts.led.inst.set({ on: cur.led !== 'off' });
    }
    if (next.oled !== undefined && next.oled !== cur.oled) { cur.oled = next.oled; setOled(cur.oled); }
    if (next.ring !== undefined && next.ring !== cur.ring) {
      cur.ring = next.ring; clearInterval(S.timers.ring);
      if (cur.ring) { let i = 0; neoShow(i); if (!reduce.matches) S.timers.ring = setInterval(() => { if (!live()) return; neoShow(++i); kick(); }, 900); }
      else neoOff();
    }
    S.shadowDirty = true; kick();
  }

  // ---------------- camera poses
  // A pose: look-at point t, azimuth/elevation of the view direction, distance, zoom.
  function basis(az, el) {
    const dir = viewDir(az, el);
    const right = new THREE.Vector3().crossVectors(V(0, 1, 0), dir).normalize();
    const up = new THREE.Vector3().crossVectors(dir, right).normalize();
    return { dir, right, up };
  }
  const corners = (b) => { const o = []; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) o.push(V(x, y, z)); return o; };
  // fit a box into a screen rectangle {x,y,w,h} (stage px) from a direction
  function fit(box, az, el, r, fill = 0.92, dist = 80) {
    const W = stage.clientWidth || 1, H = stage.clientHeight || 1;
    const { right, up } = basis(az, el);
    const pts = corners(box); const c = box.getCenter(V(0, 0, 0));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { const d = p.clone().sub(c); const a = d.dot(right), b = d.dot(up); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
    const zoom = Math.min(r.w / (x1 - x0), r.h / (y1 - y0)) * fill;
    const mid = c.clone().addScaledVector(right, (x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2);
    const fx = r.x + r.w / 2, fy = r.y + r.h / 2;
    const t = mid.addScaledVector(right, -(fx - W / 2) / zoom).addScaledVector(up, (fy - H / 2) / zoom);
    return { t, az, el, dist, zoom };
  }
  const lensAz = Math.atan2(-lensDir.x, -lensDir.z), lensEl = Math.asin(-lensDir.y);
  const SHOTS = {
    // hero a: a plan view of the whole desk, like reading a map
    heroA: (r) => fit(B.desk, 24 * DEG, 80 * DEG, r, 1.2),
    // hero b: low and close on the ESP32's module end, cropped by the frame
    heroB: (r) => fit(B.chip, -38 * DEG, 24 * DEG, r, 1.0),
    blink: (r) => fit(B.blink, -22 * DEG, 38 * DEG, r, 0.8),
    sensors: (r) => fit(B.espSide, 62 * DEG, 42 * DEG, r, 0.92),
    cross: (r) => fit(B.desk, 64 * DEG, 30 * DEG, r, 0.8),
    pi5: (r) => fit(B.piSide, 30 * DEG, 44 * DEG, r, 0.9),
    // the peak: from just in front of the Camera Module 3 lens, along its view line
    lens: (r) => { const box = new THREE.Box3().setFromPoints(screenPts).expandByScalar(0.25); return fit(box, lensAz, lensEl, r, 0.6, eye.distanceTo(screenC)); },
    range: (r) => fit(B.desk, -8 * DEG, 34 * DEG, r, 0.92),
    close: (r) => fit(B.desk, 36 * DEG, 34 * DEG, r, 1.0),
  };
  // the page hands over one {shot, region} per waypoint
  function layout(list) { S.poses = list.map(({ shot, region }) => SHOTS[shot](region)); S.g = -1; }

  const lerpA = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };
  const ease = (k) => k * k * (3 - 2 * k);
  function poseAt(g) {
    const n = S.poses.length; if (!n) return null;
    const i = Math.max(0, Math.min(n - 1, Math.floor(g))), j = Math.min(n - 1, i + 1);
    const k = ease(Math.max(0, Math.min(1, g - i)));
    const a = S.poses[i], b = S.poses[j];
    // keep height while travelling: elevation leads on the way up and lags on the way down
    const kEl = b.el > a.el ? Math.min(1, k * 1.25) : Math.max(0, (k - 0.2) / 0.8);
    return {
      t: a.t.clone().lerp(b.t, k), az: lerpA(a.az, b.az, k), el: a.el + (b.el - a.el) * kEl,
      dist: Math.exp(Math.log(a.dist) + (Math.log(b.dist) - Math.log(a.dist)) * k),
      zoom: Math.exp(Math.log(a.zoom) + (Math.log(b.zoom) - Math.log(a.zoom)) * k),
    };
  }
  function applyPose(p) {
    camera.up.set(0, 1, 0);
    camera.position.copy(p.t).addScaledVector(viewDir(p.az, p.el), p.dist);
    camera.near = p.dist < 30 ? 0.05 : 1; camera.far = p.dist + 220;
    camera.lookAt(p.t); camera.zoom = p.zoom; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    S.pose = p;
  }

  // ---------------- render on demand
  function render() {
    const t0 = performance.now();
    renderer.info.reset();
    if (S.shadowDirty) { renderer.shadowMap.needsUpdate = true; S.shadowDirty = false; }
    composer.setLineScale(Math.min(1, Math.max(0.6, Math.sqrt(camera.zoom / 60))));
    composer.render(scene, camera, null);
    const ms = performance.now() - t0;
    S.renderMs = S.renderMs * 0.85 + ms * 0.15; S.calls = renderer.info.render.calls; S.frames++;
    opts.onRender?.(S);
  }
  const live = () => S.visible && !S.hidden;
  function step() { S.raf = 0; if (!live()) return; if (S.pose) applyPose(S.pose); render(); }
  function kick() { if (!S.raf && live()) S.raf = requestAnimationFrame(step); }
  // the page calls this from its own rAF with the smoothed pose value; it renders in that frame
  function frame(g) {
    if (!live() || !S.poses.length) return false;
    if (Math.abs(g - S.g) < 1e-4 && S.pose) return false;
    S.g = g; applyPose(poseAt(g));
    if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; }
    render(); return true;
  }

  new IntersectionObserver((es) => { S.visible = es[es.length - 1].isIntersecting; if (live()) { S.g = -1; opts.onWake?.(); } }).observe(stage);
  document.addEventListener('visibilitychange', () => { S.hidden = document.hidden; if (live()) { S.g = -1; opts.onWake?.(); } });

  // stage px of a world point, for the page's labels and the viewfinder
  function project(p) { const v = p.clone().project(camera); return { x: (v.x + 1) / 2 * stage.clientWidth, y: (1 - v.y) / 2 * stage.clientHeight, z: v.z }; }
  const topOf = (b) => V((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2);
  function anchors() {
    return {
      dht22: project(topOf(B.dht22)), oled: project(topOf(B.oled)), led: project(topOf(B.led)), neo: project(topOf(B.neo)), cam: project(topOf(B.cam)),
      screen: screenPts.map(project),
    };
  }
  // adaptive quality: the page drops a struggling phone from 1.5x to 1x pixels, once
  function setDpr(d) { d = Math.min(d, 1.5); if (d === S.dpr) return; S.dpr = d; renderer.setPixelRatio(d); viewer.resize(); S.g = -1; kick(); }
  function setClear(col) { renderer.setClearColor(new THREE.Color(col), 1); S.g = -1; kick(); }

  // count non-background pixels straight after a render (no preserveDrawingBuffer needed)
  function sample() {
    if (S.pose) applyPose(S.pose); render();
    const gl = renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const r0 = px[0], g0 = px[1], b0 = px[2];
    let n = 0; for (let i = 0; i < px.length; i += 16) if (Math.abs(px[i] - r0) + Math.abs(px[i + 1] - g0) + Math.abs(px[i + 2] - b0) > 30) n++;
    return { nonBg: n, total: px.length / 16, calls: S.calls, w, h };
  }
  const r3 = (v) => +v.toFixed(3);
  return {
    layout, frame, setScene, setClear, setDpr, anchors, sample, kick,
    state: () => ({ frames: S.frames, calls: S.calls, g: r3(S.g), visible: S.visible, hidden: S.hidden, dpr: renderer.getPixelRatio(), renderMs: r3(S.renderMs),
      cam: S.pose ? { az: r3(S.pose.az), el: r3(S.pose.el), zoom: r3(S.pose.zoom), dist: r3(S.pose.dist), t: S.pose.t.toArray().map(r3) } : null,
      scene: { ...S.scene }, contexts: document.querySelectorAll('canvas').length }),
    canvas,
  };
}
