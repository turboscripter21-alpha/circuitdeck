import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-level-probe';
export const name = 'Level probe (JSN-SR04T)';
export const source = 'function vl';
export const kitExport = 'Dt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Dt());
}
