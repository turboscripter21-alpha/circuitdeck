import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-a4988';
export const name = 'A4988 stepper driver';
export const source = 'function Mf';
export const kitExport = 'Cn';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Cn());
}
