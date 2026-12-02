import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-pump';
export const name = 'Water pump (230 V)';
export const source = 'function kl';
export const kitExport = 'Pn';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Pn());
}
