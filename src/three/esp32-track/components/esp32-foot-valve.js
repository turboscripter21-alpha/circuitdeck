import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-foot-valve';
export const name = 'Foot valve';
export const source = 'function Fl';
export const kitExport = 'wn';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.wn());
}
