import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-wire-link';
export const name = 'Wire link';
export const source = 'needs two points';
export const kitExport = 'At';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  const THREE = await loadThree();
  const a = opts.a ?? new THREE.Vector3(-15, 0, 0);
  const b = opts.b ?? new THREE.Vector3(15, 0, 0);
  const color = opts.color ?? '#2b2f38';
  return wrap(Kit.At(a, b, color));
}
