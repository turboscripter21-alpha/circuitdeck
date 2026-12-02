import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-solar-tracker';
export const name = 'Solar tracker';
export const source = 'function sd';
export const kitExport = 'xn';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.xn());
}
