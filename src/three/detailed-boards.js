// Drop-in board builders for sandbox / canvas.
// The Pi 5 already uses the detailed src/core/pi5model.js everywhere.
// The main ESP32 track's DevKit V1 (assets/kit-yWzg56Eq.js) is more detailed
// than src/core/boards.js#buildEsp32; this module wraps that kit model with the
// same pinPoint / physPoint / resetPins / size API, in centimetres, with the
// same orientation as the simple board (USB on +X, module on −X, headers along X).
import * as THREE from 'three';
import { buildPi5, buildEsp32 as buildEsp32Simple } from '../core/boards.js';
import { loadKit, wrap, MM_TO_CM } from './esp32-track/kit.js';
import { buildEsp32S3DevKitC1 } from './esp32s3-devkitc1.js';

export const FLAG_QUERY = 'detailedboards';
export const FLAG_STORAGE = 'circuitsim:detailedboards';

// Detailed boards are ON by default everywhere (localhost and hosted domains).
// Opt out with ?detailedboards=0 (also remembered in this browser) or
// localStorage['circuitsim:detailedboards'] = '0'. ?detailedboards=1 turns it back on.
export function useDetailedBoards() {
  if (typeof location === 'undefined') return true;
  const q = new URLSearchParams(location.search).get(FLAG_QUERY);
  const off = q === '0' || q === 'off' || q === 'false';
  const on = q === '1' || q === 'on' || q === 'true';
  try {
    if (off) { localStorage.setItem(FLAG_STORAGE, '0'); return false; }
    if (on) { localStorage.removeItem(FLAG_STORAGE); return true; }
    const s = localStorage.getItem(FLAG_STORAGE);
    if (s === '0' || s === 'off' || s === 'false') return false;
  } catch {
    if (off) return false;
  }
  return true;
}

// ---- official DevKit V1 pin map (millimetres), copied from the kit bundle
const KIT_W = 28.3, KIT_L = 51.5, KIT_PIN_Y = 2.5, KIT_PITCH = 2.54;
const KIT_LEFT_X = 1.45, KIT_RIGHT_X = 26.85, KIT_TOP = 44.6;
const KIT_LEFT = ['EN', 'VP', 'VN', 'D34', 'D35', 'D32', 'D33', 'D25', 'D26', 'D27', 'D14', 'D12', 'D13', 'GND', 'VIN'];
const KIT_RIGHT = ['D23', 'D22', 'TX0', 'RX0', 'D21', 'D19', 'D18', 'D5', 'TX2', 'RX2', 'D4', 'D2', 'D15', 'GND', '3V3'];

// Sandbox / canvas names (src/core/boards.js ESP_LEFT / ESP_RIGHT)
const APP_LEFT = ['EN', 'GPIO36', 'GPIO39', 'GPIO34', 'GPIO35', 'GPIO32', 'GPIO33', 'GPIO25', 'GPIO26', 'GPIO27', 'GPIO14', 'GPIO12', 'GPIO13', 'GND', 'VIN'];
const APP_RIGHT = ['GPIO23', 'GPIO22', 'GPIO1', 'GPIO3', 'GPIO21', 'GPIO19', 'GPIO18', 'GPIO5', 'GPIO17', 'GPIO16', 'GPIO4', 'GPIO2', 'GPIO15', 'GND', '3V3'];

function kitLabelToApp(label, side) {
  if (label === 'GND') return 'GND';
  if (label === 'VP') return 'GPIO36';
  if (label === 'VN') return 'GPIO39';
  if (label === 'TX0') return 'GPIO1';
  if (label === 'RX0') return 'GPIO3';
  if (label === 'TX2') return 'GPIO17';
  if (label === 'RX2') return 'GPIO16';
  if (/^D\d+$/.test(label)) return `GPIO${label.slice(1)}`;
  return label; // EN, VIN, 3V3
}

function kitPinMm(side, i) {
  const x = side === 'left' ? KIT_LEFT_X : KIT_RIGHT_X;
  const y = KIT_TOP - i * KIT_PITCH;
  return { x: x - KIT_W / 2, y: KIT_PIN_Y, z: KIT_L / 2 - y };
}

// mm kit space → cm in the outer group, after scale 0.1 and rotateY(+90°)
export function kitPinToAppCm(mm) {
  return new THREE.Vector3(mm.z * MM_TO_CM, mm.y * MM_TO_CM, -mm.x * MM_TO_CM);
}

export function simpleEsp32PinCm(side, i) {
  const W = 5.15, D = 2.8, T = 0.16, pitch = 0.254;
  const z = side === 'left' ? D / 2 - 0.15 : -D / 2 + 0.15;
  const x = -W / 2 + 0.55 + i * pitch * 1.2;
  return new THREE.Vector3(x, T + 0.35, z);
}

export function compareEsp32Pins() {
  const rows = [];
  const sides = [['left', KIT_LEFT, APP_LEFT], ['right', KIT_RIGHT, APP_RIGHT]];
  for (const [side, kitNames, appNames] of sides) {
    for (let i = 0; i < 15; i++) {
      const phys = side === 'left' ? i + 1 : i + 16;
      const detailed = kitPinToAppCm(kitPinMm(side, i));
      const simple = simpleEsp32PinCm(side, i);
      const dx = detailed.x - simple.x, dy = detailed.y - simple.y, dz = detailed.z - simple.z;
      const dist = Math.hypot(dx, dy, dz);
      rows.push({
        phys,
        side,
        kitLabel: kitNames[i],
        appName: appNames[i],
        mappedName: kitLabelToApp(kitNames[i], side),
        nameMatch: kitLabelToApp(kitNames[i], side) === appNames[i],
        simple: { x: +simple.x.toFixed(4), y: +simple.y.toFixed(4), z: +simple.z.toFixed(4) },
        detailed: { x: +detailed.x.toFixed(4), y: +detailed.y.toFixed(4), z: +detailed.z.toFixed(4) },
        deltaCm: { x: +dx.toFixed(4), y: +dy.toFixed(4), z: +dz.toFixed(4) },
        distCm: +dist.toFixed(4),
      });
    }
  }
  const dists = rows.map((r) => r.distCm);
  return {
    notes: [
      'The detailed DevKit uses real 2.54 mm (0.1") header pitch; the simple sandbox model stretches pitch by 1.2× (0.3048 cm).',
      'The kit authors in millimetres with the long axis along Z; the adapter rotates +90° about Y and scales ×0.1 so USB sits on +X like the simple board.',
      'Pin names TX0/RX0 (GPIO1/GPIO3), TX2/RX2 (GPIO17/GPIO16), VP/VN (GPIO36/GPIO39) and Dnn → GPIOnn are aliased so existing wires still resolve.',
      'There is no detailed ESP32-S3 model in the home-page kit; canvas S3 boards keep the simple builder.',
      'The Pi 5 in sandbox/canvas already uses src/core/pi5model.js (the detailed Pi 5 page model). No second Pi mesh exists.',
    ],
    count: rows.length,
    nameMismatches: rows.filter((r) => !r.nameMatch),
    maxDistCm: Math.max(...dists),
    meanDistCm: +(dists.reduce((a, b) => a + b, 0) / dists.length).toFixed(4),
    rows,
  };
}

let _kitRootFactory = null;
let _ready = false;

export async function preloadDetailedBoards() {
  const on = useDetailedBoards();
  if (!on) { _ready = true; _kitRootFactory = null; return false; }
  const Kit = await loadKit();
  _kitRootFactory = () => assembleDetailedEsp32(Kit);
  _ready = true;
  return true;
}

function assembleDetailedEsp32(Kit) {
  const built = wrap(Kit.Ln ? Kit.Ln() : Kit.Rn('ESP32 DevKit V1', 'A dual-core 240 MHz microcontroller board with Wi-Fi and Bluetooth.'));
  const kitRoot = built.group;
  const inner = new THREE.Group();
  inner.name = 'esp32-kit-inner';
  inner.scale.setScalar(MM_TO_CM);
  inner.rotation.y = Math.PI / 2;
  inner.add(kitRoot);
  const g = new THREE.Group();
  g.name = 'esp32';
  g.add(inner);
  g.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    if (o.userData?.part && !o.userData.info) {
      const p = o.userData.part;
      o.userData.info = { title: p.name || p.title, desc: p.desc || '', rows: [] };
    }
  });

  const tips = {};
  const byPhys = [null];
  const sides = [['left', KIT_LEFT, APP_LEFT], ['right', KIT_RIGHT, APP_RIGHT]];
  for (const [side, kitNames, appNames] of sides) {
    for (let i = 0; i < 15; i++) {
      const v = kitPinToAppCm(kitPinMm(side, i));
      const app = appNames[i];
      (tips[app] ||= []).push(v);
      const mapped = kitLabelToApp(kitNames[i], side);
      if (mapped !== app) (tips[mapped] ||= []).push(v);
      // also accept kit raw labels and Gnn forms
      (tips[kitNames[i]] ||= []).push(v);
      const gname = mapped.startsWith('GPIO') ? `G${mapped.slice(4)}` : null;
      if (gname) (tips[gname] ||= []).push(v);
      byPhys.push(v);
    }
  }
  const used = {};
  const size = { w: KIT_L * MM_TO_CM, d: KIT_W * MM_TO_CM, h: 0.8 };
  return {
    group: g,
    parts: [g],
    pinPoint(name) {
      const key = aliases(name);
      const l = tips[key] || tips[name];
      if (!l) return null;
      used[key] = (used[key] ?? -1) + 1;
      return l[used[key] % l.length];
    },
    physPoint(phys) { return byPhys[phys] || null; },
    resetPins() { for (const k of Object.keys(used)) delete used[k]; },
    size,
    detailed: true,
  };
}

function aliases(name) {
  if (!name) return name;
  if (name === 'TX' || name === 'TX0') return 'GPIO1';
  if (name === 'RX' || name === 'RX0') return 'GPIO3';
  if (name === 'GND2') return 'GND';
  if (/^G\d+$/.test(name)) return `GPIO${name.slice(1)}`;
  if (name.startsWith('D') && /^\d+$/.test(name.slice(1))) return `GPIO${name.slice(1)}`;
  return name;
}

export function buildEsp32ForApp(opts = {}) {
  if (opts.s3) return buildEsp32S3ForApp(opts);
  if (!useDetailedBoards() || !_kitRootFactory) return buildEsp32Simple(opts);
  return _kitRootFactory();
}

// Detailed ESP32-S3-DevKitC-1 (procedural, no fetch). opts.cam adds the TinyML camera connector.
// Falls back to the simple S3 board if the opt-out is set or the build throws.
export function buildEsp32S3ForApp(opts = {}) {
  if (!useDetailedBoards()) return buildEsp32Simple({ ...opts, s3: true });
  try {
    return buildEsp32S3DevKitC1(opts);
  } catch (err) {
    console.error('detailed ESP32-S3 build failed, using the simple board', err);
    return buildEsp32Simple({ ...opts, s3: true });
  }
}

export function buildPi5ForApp() {
  // Already the detailed Pi 5 page model.
  return buildPi5();
}

// Back-compat name used by the preload call in page boot.
