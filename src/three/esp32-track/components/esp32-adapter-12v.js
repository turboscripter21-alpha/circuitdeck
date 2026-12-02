import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-adapter-12v';
export const name = '12 V adapter';
export const source = 'function Lf';
export const kitExport = 'Nn';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Nn());
}
