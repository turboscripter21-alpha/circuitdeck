import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-jumper';
export const name = 'Jumper wire (ESP32 track)';
export const source = 'needs two points';
export const kitExport = 'xt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  const THREE = await loadThree();
  const a = opts.a ?? new THREE.Vector3(-20, 0, 0);
  const b = opts.b ?? new THREE.Vector3(20, 0, 15);
  const color = opts.color ?? '#c45c26';
  return wrap(Kit.xt(a, b, color, opts));
}
