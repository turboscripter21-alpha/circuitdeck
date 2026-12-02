import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-pot';
export const name = '10 kΩ potentiometer';
export const source = 'function Ou';
export const kitExport = 'Vt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Vt());
}
