import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-capacitor';
export const name = '100 µF capacitor';
export const source = 'function Nf';
export const kitExport = 'dt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.dt());
}
