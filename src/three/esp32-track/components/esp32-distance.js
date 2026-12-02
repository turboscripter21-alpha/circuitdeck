import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-distance';
export const name = 'Distance (annotation)';
export const source = 'function zl';
export const kitExport = 'ht';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.ht());
}
