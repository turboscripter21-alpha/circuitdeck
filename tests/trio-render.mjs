// Renders the stills used by /welcome/dial/ and /welcome/inside/ from the app's own
// 3D builders (no model files are changed): posters for each board, the ESP32 split
// into layers for the exploded view, and single parts. Output: PNGs in OUT, then
// tests/trio-pack.py crops and converts them to WebP in welcome/_trio/img/.
//   python3 serve.py 8351 &  BASE=http://127.0.0.1:8351 OUT=/tmp/trio-raw node tests/trio-render.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const OUT = process.env.OUT || '/tmp/trio-raw';
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1400, height: 1100 }, deviceScaleFactor: 1 });
p.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.route('**/__trio_render.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><script type="importmap">{"imports":{"three":"/vendor/three/three.module.min.js"}}</script></head><body style="margin:0;background:transparent"><div id="s" style="width:1400px;height:1050px"></div></body></html>' }));
await p.goto(BASE + '/__trio_render.html');
const shots = await p.evaluate(async () => {
  const THREE = await import('three');
  const { mount } = await import('/src/three/scene-manager.js');
  const { makePart, drawScreen } = await import('/src/core/parts.js');
  const { buildBoard } = await import('/welcome/lib/board.js');
  const out = {};
  const stage = document.getElementById('s');
  const shoot = (root, name, { fill = 0.86, shadow = true, layers = null, setup = null, view = null } = {}) => {
    const v = mount(stage, { object: root, theme: 'light', paused: true, controls: false, fill, pixelRatio: 1, preserveDrawingBuffer: true });
    v.ground.grid.visible = false;
    v.ground.shadowMat.color.set('#000000'); v.ground.shadowMat.opacity = 0.22;
    v.scene.traverse((l) => { if (l.isLight && l.castShadow && l.shadow) { l.shadow.mapSize.set(4096, 4096); l.shadow.radius = 4; l.shadow.map?.dispose(); l.shadow.map = null; } });
    if (view) { v.setView(view); }
    setup?.(v);
    v.frame?.();
    v.renderer.shadowMap.needsUpdate = true;
    if (!layers) { v.ground.floor.visible = shadow; v.render(); v.render(); out[name] = v.snapshot(); }
    else {
      v.ground.floor.visible = false;
      for (const [ln, objs] of Object.entries(layers)) {
        root.traverse((o) => { if (o.isMesh || o.isSprite) o.visible = false; });
        for (const ob of objs) ob.traverse((o) => { if (o.isMesh || o.isSprite) o.visible = true; });
        v.renderer.shadowMap.needsUpdate = true; v.render(); v.render(); out[name + '-' + ln] = v.snapshot();
      }
      root.traverse((o) => { if (o.isMesh || o.isSprite) o.visible = true; });
      v.ground.floor.visible = true; v.renderer.shadowMap.needsUpdate = true; v.render(); v.render(); out[name + '-shadow-full'] = v.snapshot();
    }
    v.dispose();
  };
  const hold = (o) => { const g = new THREE.Group(); g.add(o); return g; };
  const lift = (g) => { g.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(g); g.position.y -= bb.min.y; return g; };
  // boards
  const esp = await buildBoard('esp32');
  shoot(lift(hold(esp)), 'esp32');
  const pi = await buildBoard('pi5');
  shoot(lift(hold(pi)), 'pi5');
  // both, side by side (one Object3D per scene, so build again)
  {
    const g = new THREE.Group();
    const a = lift(hold(await buildBoard('esp32'))); const c = lift(hold(await buildBoard('pi5')));
    a.updateMatrixWorld(true); c.updateMatrixWorld(true);
    const ba = new THREE.Box3().setFromObject(a), bc = new THREE.Box3().setFromObject(c);
    a.position.x = -(ba.max.x - ba.min.x) / 2 - 0.9 - (ba.min.x + ba.max.x) / 2 - 1.6; a.position.z = 1.2;
    c.position.x = (bc.max.x - bc.min.x) / 2 - (bc.min.x + bc.max.x) / 2 - 0.4; c.position.z = -0.6;
    g.add(a, c); shoot(g, 'both', { fill: 0.9 });
  }
  // sandbox: an ESP32 with parts around it
  {
    const g = new THREE.Group();
    g.add(lift(hold(await buildBoard('esp32'))));
    const put = (type, x, z, deg, opts = {}) => { const inst = makePart(type, opts); const h = lift(hold(inst.group)); h.position.x = x; h.position.z = z; h.rotation.y = deg * Math.PI / 180; g.add(h); return inst; };
    put('dht22', -3.9, -3.2, 14); const o = put('oled', 4.4, -2.6, -14); put('led', -3.7, 2.6, 0, { color: 'red' }); put('ring', 4.3, 2.8, 0);
    try { drawScreen(o, (ctx, w, h) => { ctx.fillStyle = '#05070a'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#9fe8ff'; ctx.font = 'bold 34px monospace'; ctx.fillText('Hello', 24, 76); }); } catch (e) { console.log('screen', e.message); }
    shoot(g, 'sandbox', { fill: 0.92 });
  }
  // ESP32 layers for the exploded view
  {
    const r = lift(hold(await buildBoard('esp32')));
    let leaf = r; while (leaf.children.length === 1) leaf = leaf.children[0];
    const kids = leaf.children;
    const z = (o) => { const bb = new THREE.Box3().setFromObject(o); return (bb.min.z + bb.max.z) / 2; };
    const mod = kids[3]; const mm = []; mod.traverse((o) => { if (o.isMesh) mm.push(o); });
    const hgt = (o) => { const bb = new THREE.Box3().setFromObject(o); return bb.max.y - bb.min.y; };
    mm.sort((x, y) => hgt(x) - hgt(y));
    const pinsA = kids[1], pinsB = kids[2];
    const front = z(pinsA) > z(pinsB) ? pinsA : pinsB, back = front === pinsA ? pinsB : pinsA;
    const pcb = kids.filter((k, i) => i !== 1 && i !== 2 && i !== 3);
    window.__layerInfo = { mm: mm.map(hgt), frontZ: z(front) };
    shoot(r, 'xp', { layers: { pcb, back: [back], front: [front], module: [mm[0]], shield: mm.slice(1) } });
  }
  // parts
  const parts = [['led', { color: 'red' }], ['dht22', {}], ['oled', {}], ['cam3', {}], ['ring', {}]];
  for (const [t, o] of parts) {
    const inst = makePart(t, o);
    if (t === 'ring') inst.set({ pixels: Array.from({ length: 12 }, (_, i) => i % 3 === 0 ? [255, 120, 40] : null) });
    shoot(lift(hold(inst.group)), 'part-' + t, { fill: 0.8 });
  }
  {
    const inst = makePart('oled', {});
    drawScreen(inst, (ctx, w, h) => { ctx.fillStyle = '#05070a'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#bfefff'; ctx.font = 'bold 60px monospace'; ctx.textBaseline = 'middle'; ctx.fillText('Hello', 34, h / 2 + 4); });
    shoot(lift(hold(inst.group)), 'part-oled-hello', { fill: 0.8 });
  }
  return { out, info: window.__layerInfo };
});
for (const [k, v] of Object.entries(shots.out)) fs.writeFileSync(OUT + '/' + k + '.png', Buffer.from(v.split(',')[1], 'base64'));
console.log(Object.keys(shots.out).join(' '), JSON.stringify(shots.info));
await b.close();
