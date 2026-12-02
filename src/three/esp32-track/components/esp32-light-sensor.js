import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-light-sensor';
export const name = 'Light sensor';
export const source = 'function Qd';
export const kitExport = 'Ot';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Ot());
}
