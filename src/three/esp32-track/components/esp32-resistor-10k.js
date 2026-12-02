import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-resistor-10k';
export const name = '10 kΩ resistor';
export const source = 'assets/kit-yWzg56Eq.js function pu';
export const kitExport = 'qt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.qt(1e4));
}
