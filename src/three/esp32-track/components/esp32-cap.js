import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-cap';
export const name = 'Cap (covers the light sensor)';
export const source = 'function $d';
export const kitExport = 'Xt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Xt());
}
