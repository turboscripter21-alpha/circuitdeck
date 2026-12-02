import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-radar';
export const name = 'Ultrasonic radar';
export const source = 'function wd';
export const kitExport = 'Gt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Gt());
}
