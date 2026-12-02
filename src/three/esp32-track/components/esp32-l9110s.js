import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-l9110s';
export const name = 'L9110S motor driver';
export const source = 'function ru';
export const kitExport = 'Pt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Pt());
}
