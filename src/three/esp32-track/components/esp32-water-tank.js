import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-water-tank';
export const name = 'Water tank';
export const source = 'function pl';
export const kitExport = 'Fn';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Fn());
}
