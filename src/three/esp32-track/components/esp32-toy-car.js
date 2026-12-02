import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-toy-car';
export const name = 'Toy car';
export const source = 'function Ju (other variants du unexported, Md=Ht)';
export const kitExport = 'vt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.vt());
}
