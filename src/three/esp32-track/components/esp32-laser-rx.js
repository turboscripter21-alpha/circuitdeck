import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-laser-rx';
export const name = 'Laser receiver';
export const source = 'function Wu';
export const kitExport = 'wt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.wt());
}
