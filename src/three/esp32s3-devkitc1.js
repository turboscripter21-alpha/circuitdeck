// Detailed ESP32-S3-DevKitC-1 (v1.x) for the canvas / TinyML pages.
// Units: 1 = 1 cm, same API and orientation as src/core/boards.js#buildEsp32({ s3: true }):
// long axis along X, module + antenna on −X, USB end on +X, J1 (S3_LEFT) at +Z, J3 (S3_RIGHT) at −Z,
// pin 1 of each header at the module end. Real proportions: 62.74 × 25.40 mm board,
// 2.54 mm pitch, rows 22.86 mm apart, ESP32-S3-WROOM-1 module 18 × 25.5 × 3.1 mm.
// opts.cam adds a 24-pin DVP camera connector (TinyML "CAM" pin); not on the real DevKitC-1.
import * as THREE from 'three';
import { COLORS, mat, metal, box, cyl, slab, decal, canvasTexture, info } from '../core/kit.js';
import { S3_LEFT, S3_RIGHT } from '../core/boards.js';

export const S3_DIMS = { L: 6.274, W: 2.54, T: 0.16, pitch: 0.254, rowZ: 1.143, pinX0: -2.794, tipY: 0.86 };
const { L, W, T, pitch, rowZ, pinX0 } = S3_DIMS;
const STRIP_H = 0.25, PIN_UP = 0.45;

// silkscreen labels as printed on the board (J1 / J3)
const J1_SILK = ['3V3', '3V3', 'RST', '4', '5', '6', '7', '15', '16', '17', '18', '8', '3', '46', '9', '10', '11', '12', '13', '14', '5V', 'G'];
const J3_SILK = ['G', 'TX', 'RX', '1', '2', '42', '41', '40', '39', '38', '37', '36', '35', '0', '45', '48', '47', '21', '20', '19', 'G', 'G'];

export const pinX = (i) => pinX0 + i * pitch;

// module layout (x ranges)
const MOD = { x0: -L / 2 - 0.05, len: 2.55, w: 1.8, ant: 0.64 };
const SHIELD = { x0: MOD.x0 + MOD.ant + 0.04, x1: MOD.x0 + MOD.len - 0.04, w: 1.72, h: 0.24 };

const PX = 200; // texture pixels per cm
let _tex = null;
function textures(cam) {
  const key = cam ? 'cam' : 'kit';
  _tex ||= {};
  if (_tex[key]) return _tex[key];
  const pcb = canvasTexture(Math.round(L * PX), Math.round(W * PX), (ctx, cw, ch) => {
    const X = (x) => (x + L / 2) * PX, Z = (z) => (W / 2 - z) * PX; // +z (J1) at the top of the texture
    ctx.fillStyle = '#16191e'; ctx.fillRect(0, 0, cw, ch);
    // faint copper traces under the mask
    ctx.strokeStyle = 'rgba(70,84,96,0.55)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 9; i < 22; i += 1) {
      for (const [sz, s] of [[rowZ, 1], [-rowZ, -1]]) {
        const x = X(pinX(i));
        ctx.beginPath(); ctx.moveTo(x, Z(sz - s * 0.17)); ctx.lineTo(x, Z(sz - s * (0.3 + (i % 4) * 0.06)));
        ctx.lineTo(X(pinX(i) - 0.12), Z(sz - s * (0.42 + (i % 4) * 0.06))); ctx.stroke();
      }
    }
    for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(X(-0.45), Z(-0.62 + k * 0.08)); ctx.lineTo(X(1.55), Z(-0.62 + k * 0.08)); ctx.lineTo(X(2.0), Z(-0.4 + k * 0.05)); ctx.stroke(); }
    // header pads (silver rings)
    for (const z of [rowZ, -rowZ]) for (let i = 0; i < 22; i++) {
      ctx.fillStyle = '#b9bec4'; ctx.beginPath(); ctx.arc(X(pinX(i)), Z(z), 0.075 * PX, 0, Math.PI * 2); ctx.fill();
    }
    // pin labels in the band between header strips and module
    ctx.fillStyle = 'rgba(245,245,240,0.95)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(0.085 * PX)}px "Barlow Semi Condensed", "Barlow", sans-serif`;
    J1_SILK.forEach((t, i) => ctx.fillText(t, X(pinX(i)), Z(rowZ - 0.19)));
    J3_SILK.forEach((t, i) => ctx.fillText(t, X(pinX(i)), Z(-rowZ + 0.19)));
    // board name, port and button labels
    ctx.font = `700 ${Math.round(0.13 * PX)}px "Barlow Semi Condensed", "Barlow", sans-serif`;
    ctx.font = `700 ${Math.round(0.12 * PX)}px "Barlow Semi Condensed", "Barlow", sans-serif`;
    ctx.fillText(cam ? 'ESP32-S3 CAM' : 'ESP32-S3-DevKitC-1', X(cam ? 1.05 : 0.78), Z(cam ? -0.05 : 0.02));
    ctx.font = `700 ${Math.round(0.1 * PX)}px "Barlow Semi Condensed", "Barlow", sans-serif`;
    ctx.fillText('UART', X(2.2), Z(0.5)); ctx.fillText('USB', X(2.2), Z(-0.5));
    ctx.fillText('BOOT', X(1.6), Z(0.82)); ctx.fillText('RST', X(1.6), Z(-0.82));
    ctx.fillText('RGB', X(-0.3), Z(-0.36));
    ctx.fillText('J1', X(pinX(0) - 0.2), Z(rowZ)); ctx.fillText('J3', X(pinX(0) - 0.2), Z(-rowZ));
    // outline of the module footprint
    ctx.strokeStyle = 'rgba(245,245,240,0.6)'; ctx.lineWidth = 2;
    ctx.strokeRect(X(MOD.x0 + MOD.len) + 2, Z(MOD.w / 2) - 2, 6, (MOD.w) * PX + 4);
    // mounting-hole style corner marks
    ctx.fillStyle = '#c9a54e';
    for (const [x, z] of [[L / 2 - 0.12, W / 2 - 0.12], [L / 2 - 0.12, -W / 2 + 0.12]]) { ctx.beginPath(); ctx.arc(X(x), Z(z), 0.05 * PX, 0, Math.PI * 2); ctx.fill(); }
  });
  // module antenna area: black PCB with the meander antenna
  const ant = canvasTexture(Math.round(MOD.ant * PX), Math.round(MOD.w * PX), (ctx, cw, ch) => {
    ctx.fillStyle = '#121418'; ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#c8a24c'; ctx.lineWidth = 0.035 * PX; ctx.lineJoin = 'miter';
    ctx.beginPath();
    const x0 = cw * 0.22, x1 = cw * 0.82, y0 = ch * 0.1, steps = 7, dy = (ch * 0.8) / steps;
    ctx.moveTo(cw * 0.95, ch * 0.62); ctx.lineTo(x1, ch * 0.62); ctx.lineTo(x1, y0);
    for (let k = 0; k < steps; k++) { const y = y0 + k * dy; ctx.lineTo(k % 2 ? x1 : x0, y); ctx.lineTo(k % 2 ? x1 : x0, y + dy); }
    ctx.stroke();
  });
  // shield engraving
  const sh = canvasTexture(Math.round((SHIELD.x1 - SHIELD.x0) * PX), Math.round(SHIELD.w * PX), (ctx, cw, ch) => {
    ctx.clearRect(0, 0, cw, ch);
    ctx.save(); ctx.translate(cw / 2, ch / 2); ctx.rotate(-Math.PI / 2); // text reads along Z, like the real module
    ctx.fillStyle = 'rgba(70,76,84,0.85)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // Espressif-style swirl
    ctx.strokeStyle = 'rgba(70,76,84,0.85)'; ctx.lineWidth = 0.03 * PX;
    for (let r = 1; r <= 3; r++) { ctx.beginPath(); ctx.arc(-0.55 * PX, -0.42 * PX, r * 0.07 * PX, Math.PI * 1.0, Math.PI * 1.75); ctx.stroke(); }
    ctx.font = `800 ${Math.round(0.2 * PX)}px "Barlow Semi Condensed", "Barlow", sans-serif`;
    ctx.fillText('ESP32-S3', 0.08 * PX, -0.42 * PX);
    ctx.font = `700 ${Math.round(0.14 * PX)}px "Barlow Semi Condensed", "Barlow", sans-serif`;
    ctx.fillText('WROOM-1', 0, -0.17 * PX);
    ctx.font = `600 ${Math.round(0.085 * PX)}px "Barlow Semi Condensed", "Barlow", sans-serif`;
    ctx.fillText('N8R8 · 2.4 GHz Wi-Fi + BLE 5', 0, 0.06 * PX);
    ctx.fillText('FCC ID: 2AC7Z-ESPS3WROOM1', 0, 0.2 * PX);
    ctx.strokeRect(-0.62 * PX, 0.32 * PX, 0.3 * PX, 0.3 * PX); // CE / QR box
    ctx.fillText('CE', -0.47 * PX, 0.47 * PX);
    ctx.restore();
  });
  _tex[key] = { pcb, ant, sh };
  return _tex[key];
}

function usbC(x, z, label, desc) {
  // USB-C receptacle: rounded capsule, opening facing +X
  const g = new THREE.Group();
  const w = 0.894, h = 0.316, d = 0.735;
  const shape = new THREE.Shape();
  const r = h / 2;
  shape.moveTo(-w / 2 + r, -r); shape.lineTo(w / 2 - r, -r); shape.absarc(w / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2);
  shape.lineTo(-w / 2 + r, r); shape.absarc(-w / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 10 });
  geo.translate(0, 0, -d / 2);
  geo.rotateY(Math.PI / 2); // depth along X
  const body = new THREE.Mesh(geo, metal(0xcfd3d8));
  body.castShadow = true; body.receiveShadow = true;
  body.position.set(0, h / 2, 0);
  g.add(body);
  // dark opening + tongue on the +X face
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.1, h - 0.1), mat(0x15171b, { roughness: 0.9 }));
  hole.rotation.y = Math.PI / 2; hole.position.set(d / 2 + 0.002, h / 2, 0); g.add(hole);
  const tongue = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.6, 0.06), mat(0x2b2f36));
  tongue.rotation.y = Math.PI / 2; tongue.position.set(d / 2 + 0.004, h / 2, 0); g.add(tongue);
  g.position.set(x, T, z);
  info(body, { title: label, desc, rows: [['Connector', 'USB-C'], ['Power', '5 V']] });
  return { g, body };
}

function button(x, z, title, desc) {
  const g = new THREE.Group();
  g.add(box(0.42, 0.12, 0.36, metal(0xc4c9cf), 0, 0, 0));
  g.add(box(0.36, 0.04, 0.3, mat(0x2b2f36), 0, 0.12, 0));
  const cap = cyl(0.11, 0.11, 0.09, mat(0x1d2025, { roughness: 0.5 }), 0, 0.16, 0, 18);
  g.add(cap);
  g.position.set(x, T, z);
  info(g.children[0], { title, desc, rows: [] });
  info(cap, { title, desc, rows: [] });
  return g;
}

export function buildEsp32S3DevKitC1(opts = {}) {
  const cam = !!opts.cam;
  const tx = textures(cam);
  const g = new THREE.Group();
  g.name = 'esp32s3';
  const parts = [];
  const add = (o, d) => { if (d) info(o, d); g.add(o); parts.push(o); return o; };

  // PCB
  const pcb = slab(L, W, T, mat(0x1a1d22, { roughness: 0.72 }), 0.1);
  add(pcb, cam
    ? { title: 'ESP32-S3 CAM board', desc: 'An ESP32-S3-WROOM-1 board with 8 MB PSRAM and a camera connector. The S3’s vector instructions speed up the int8 maths of small neural networks.', rows: [['Chip', 'ESP32-S3-WROOM-1 (N8R8)'], ['Logic', '3.3 V'], ['Power', '5 V over USB-C']] }
    : { title: 'ESP32-S3-DevKitC-1', desc: 'Espressif’s ESP32-S3 development board: the WROOM-1 module, two USB-C ports (native USB and USB-to-UART), BOOT and RESET buttons and an addressable RGB LED.', rows: [['Chip', 'ESP32-S3-WROOM-1 (N8R8)'], ['Size', '62.7 × 25.4 mm'], ['Logic', '3.3 V'], ['Power', '5 V over USB-C or the 5V pin']] });
  const top = decal(L - 0.02, W - 0.02, tx.pcb, T + 0.001, { roughness: 0.75 });
  g.add(top); info(top, pcb.userData.info);

  // ESP32-S3-WROOM-1 module: thin PCB, antenna end, metal shield
  const mod = new THREE.Group();
  const modPcb = slab(MOD.len, MOD.w, 0.08, mat(0x121418, { roughness: 0.7 }), 0.03);
  modPcb.position.set(MOD.x0 + MOD.len / 2, 0, 0);
  mod.add(modPcb);
  const antDecal = decal(MOD.ant - 0.02, MOD.w - 0.04, tx.ant, 0.081, { transparent: false, roughness: 0.6 });
  antDecal.position.x = MOD.x0 + MOD.ant / 2;
  mod.add(antDecal);
  const shW = SHIELD.x1 - SHIELD.x0, shX = (SHIELD.x0 + SHIELD.x1) / 2;
  const shield = slab(shW, SHIELD.w, SHIELD.h, metal(0xc9cdd2), 0.04);
  shield.position.set(shX, 0.08, 0);
  mod.add(shield);
  const shDecal = decal(shW - 0.06, SHIELD.w - 0.06, tx.sh, 0.08 + SHIELD.h + 0.002);
  shDecal.position.x = shX;
  mod.add(shDecal);
  mod.position.y = T;
  const modInfo = { title: 'ESP32-S3-WROOM-1 module', desc: 'Two Xtensa LX7 cores at 240 MHz with vector (SIMD) instructions for neural networks, 512 KB SRAM, 8 MB flash and 8 MB PSRAM, Wi-Fi and Bluetooth LE under the metal shield. The zig-zag at the end is the PCB antenna.', rows: [['CPU', '2 × 240 MHz LX7'], ['PSRAM', '8 MB'], ['Flash', '8 MB'], ['Size', '18 × 25.5 × 3.1 mm']] };
  mod.traverse((o) => { if (o.isMesh) info(o, modInfo); });
  add(mod);

  // header strips + pins (pins up, like the detailed DevKit V1)
  const stripMat = mat(0x1d2025, { roughness: 0.55 });
  const pinMat = mat(COLORS.gold, { roughness: 0.3, metalness: 0.8 });
  const pinGeo = new THREE.BoxGeometry(0.064, STRIP_H + PIN_UP, 0.064);
  const tips = {};
  const byPhys = [null];
  const silkOf = {};
  for (const [names, silkNames, z, side] of [[S3_LEFT, J1_SILK, rowZ, 'J1'], [S3_RIGHT, J3_SILK, -rowZ, 'J3']]) {
    const strip = box(22 * pitch, STRIP_H, pitch, stripMat, pinX0 + 10.5 * pitch, T, z);
    add(strip, { title: `Header ${side}`, desc: side === 'J1' ? '22 pins: 3V3, RST, GPIO 4–18, 46, 3, 8–14, 5V and G.' : '22 pins: G, TX, RX, GPIO 0–2, 19–21, 35–48.', rows: [['Pitch', '2.54 mm']] });
    names.forEach((n, i) => {
      const x = pinX(i);
      const p = new THREE.Mesh(pinGeo, pinMat);
      p.position.set(x, T + (STRIP_H + PIN_UP) / 2, z);
      p.castShadow = true;
      g.add(p);
      const v = new THREE.Vector3(x, T + STRIP_H + PIN_UP, z);
      (tips[n] ||= []).push(v);
      byPhys.push(v);
      silkOf[n] = silkNames[i];
    });
  }

  // USB-C ports: UART (+Z side) and native USB (−Z side), opening on +X
  const px = L / 2 - 0.735 / 2 + 0.08;
  const uart = usbC(px, 0.5, 'USB-to-UART port (USB-C)', 'Power, flashing and the serial monitor through the on-board USB-to-UART bridge.');
  const usb = usbC(px, -0.5, 'ESP32-S3 USB port (USB-C)', 'The chip’s own full-speed USB: power, flashing, USB devices and JTAG debugging.');
  add(uart.g); add(usb.g);

  // BOOT / RESET buttons
  add(button(1.6, 0.55, 'BOOT button', 'Hold BOOT, then press RST, to enter download mode (GPIO 0).'));
  add(button(1.6, -0.55, 'RST button', 'Restarts the chip (EN).'));

  // addressable RGB LED (WS2812-style 5050 package) + power LED
  const rgb = new THREE.Group();
  rgb.add(box(0.5, 0.15, 0.5, mat(0xf3f1ec, { roughness: 0.4 }), 0, 0, 0));
  const lens = box(0.38, 0.02, 0.38, mat(0xfff7e0, { roughness: 0.2, emissive: 0x000000, unique: true }), 0, 0.15, 0);
  rgb.add(lens);
  rgb.position.set(-0.3, T, -0.62);
  rgb.traverse((o) => { if (o.isMesh) info(o, { title: 'RGB LED', desc: 'An addressable RGB LED (WS2812-style) driven by one GPIO (GPIO48 on v1.0, GPIO38 on v1.1).', rows: [['Type', 'WS2812 / SK68xx'], ['Pin', 'GPIO48 (v1.0) · GPIO38 (v1.1)']] }); });
  add(rgb);
  const pwr = box(0.16, 0.07, 0.08, mat(0xd8322c, { roughness: 0.3, emissive: 0x7a0f0a }), 2.55, T, 0.0);
  add(pwr, { title: '3.3 V power LED', desc: 'Lights when the board has USB power.', rows: [] });

  // USB-to-UART bridge (QFN) and 5 V → 3.3 V LDO (SOT-223)
  const bridge = box(0.5, 0.09, 0.5, mat(0x1d2025, { roughness: 0.45 }), 0.95, T, -0.45);
  add(bridge, { title: 'USB-to-UART bridge', desc: 'Turns USB from your computer into the chip’s serial port (up to 3 Mbps), and pulses BOOT/RST for automatic flashing.', rows: [['Chip', 'CP2102N']] });
  const ldo = new THREE.Group();
  ldo.add(box(0.65, 0.16, 0.35, mat(0x1d2025, { roughness: 0.45 }), 0, 0, 0.05));
  ldo.add(box(0.3, 0.02, 0.18, metal(0xc4c9cf), 0, 0, -0.22));
  for (const dx of [-0.23, 0, 0.23]) ldo.add(box(0.07, 0.02, 0.14, metal(0xc4c9cf), dx, 0, 0.27));
  ldo.position.set(-0.05, T, 0.45);
  ldo.traverse((o) => { if (o.isMesh) info(o, { title: '5 V → 3.3 V regulator', desc: 'An LDO that turns 5 V from USB or the 5V pin into 3.3 V for the module.', rows: [['Output', '3.3 V']] }); });
  add(ldo);
  // passives (0402 / 0603) around the bridge, LDO and ports
  const capMat = mat(0x9c7a52, { roughness: 0.5 }), resMat = mat(0x3a3e45, { roughness: 0.5 });
  const passive = (x, z, rot, cap) => {
    const p = box(0.16, 0.06, 0.08, cap ? capMat : resMat, x, T, z);
    p.rotation.y = rot; g.add(p);
  };
  [[0.45, -0.32, 0, 1], [0.45, -0.75, 0, 0], [1.35, -0.38, Math.PI / 2, 1], [1.3, 0.38, 0, 0], [0.55, 0.36, 0, 1], [0.55, 0.75, 0, 1],
    [-0.45, 0.05, Math.PI / 2, 0], [0.2, -0.6, 0, 0], [2.0, 0.0, Math.PI / 2, 1], [1.95, 0.95, 0, 0], [1.95, -0.95, 0, 0], [-0.4, -0.95, 0, 1], [0.15, -0.95, 0, 0]]
    .forEach(([x, z, r, c]) => passive(x, z, r, c));

  // optional camera connector (TinyML CAM variant)
  let camPt = null;
  if (cam) {
    const fpc = new THREE.Group();
    fpc.add(box(0.42, 0.2, 1.3, mat(0xf0ece2), 0, 0, 0));
    fpc.add(box(0.14, 0.05, 1.12, mat(0x2b2f36), -0.08, 0.2, 0));
    fpc.position.set(0.42, T, 0.0);
    fpc.traverse((o) => { if (o.isMesh) info(o, { title: 'Camera connector (24-pin DVP)', desc: 'The OV2640 / OV5640 camera’s flat cable clips in here. The S3 reads frames into PSRAM.', rows: [['Interface', 'DVP, 8-bit parallel'], ['Cameras', 'OV2640, OV5640']] }); });
    add(fpc);
    camPt = new THREE.Vector3(0.42, T + 0.3, 0);
    // keep the bridge / LDO clear of the connector
    bridge.position.x = 1.08; ldo.position.x = -0.12;
  }

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  const used = {};
  const alias = (name) => {
    if (!name) return name;
    if (name === 'TX' || name === 'TX0' || name === 'U0TXD') return 'GPIO43';
    if (name === 'RX' || name === 'RX0' || name === 'U0RXD') return 'GPIO44';
    if (name === 'G') return 'GND';
    if (name === 'EN') return 'RST';
    if (/^(IO|G|D)\d+$/.test(name)) return `GPIO${name.replace(/^\D+/, '')}`;
    return name;
  };
  return {
    group: g, parts,
    pinPoint(name) {
      if (name === 'CAM' && camPt) return camPt;
      const key = tips[name] ? name : alias(name);
      const l = tips[key];
      if (!l) return null;
      used[key] = (used[key] ?? -1) + 1;
      return l[used[key] % l.length];
    },
    physPoint(phys) { return byPhys[phys] || null; },
    resetPins() { for (const k of Object.keys(used)) delete used[k]; },
    rgbLed: lens,
    silkLabel: (n) => silkOf[n] || n,
    size: { w: L + 0.1, d: W, h: 0.9 },
    detailed: true,
  };
}

// Pin comparison against the simple S3 board (for the verify page / tests).
export function compareS3Pins() {
  const simpleW = 6.6, simpleD = 2.8;
  const rows = [];
  for (const [names, side] of [[S3_LEFT, 'left'], [S3_RIGHT, 'right']]) {
    names.forEach((n, i) => {
      const sx = -simpleW / 2 + 0.35 + i * 0.254 * 1.1, sz = side === 'left' ? simpleD / 2 - 0.15 : -simpleD / 2 + 0.15;
      const dx = pinX(i), dz = side === 'left' ? rowZ : -rowZ;
      rows.push({ phys: side === 'left' ? i + 1 : i + 23, name: n, silk: (side === 'left' ? J1_SILK : J3_SILK)[i], distXZ: +Math.hypot(dx - sx, dz - sz).toFixed(4) });
    });
  }
  return { count: rows.length, maxDistCm: Math.max(...rows.map((r) => r.distXZ)), rows };
}
