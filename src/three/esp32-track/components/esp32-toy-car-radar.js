import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-toy-car-radar';
export const name = 'Toy car (radar)';
export const source = 'function Md';
export const kitExport = 'Ht';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Ht());
}
