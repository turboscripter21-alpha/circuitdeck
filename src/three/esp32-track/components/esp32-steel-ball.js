import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-steel-ball';
export const name = 'Steel ball';
export const source = 'function wf';
export const kitExport = 'Sn';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Sn());
}
