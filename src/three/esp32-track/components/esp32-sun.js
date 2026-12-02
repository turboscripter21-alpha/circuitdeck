import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-sun';
export const name = 'The sun';
export const source = 'function dd';
export const kitExport = 'En';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.En());
}
