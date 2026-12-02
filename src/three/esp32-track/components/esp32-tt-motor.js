import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-tt-motor';
export const name = 'TT gear motor and wheel';
export const source = 'function $l';
export const kitExport = 'yt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.yt());
}
