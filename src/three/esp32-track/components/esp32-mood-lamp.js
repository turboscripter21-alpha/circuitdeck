import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-mood-lamp';
export const name = 'Mood lamp';
export const source = 'function Kd';
export const kitExport = 'Nt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Nt());
}
