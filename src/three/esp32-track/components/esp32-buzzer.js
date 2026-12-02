import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-buzzer';
export const name = 'Piezo buzzer';
export const source = 'function ku';
export const kitExport = 'lt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.lt());
}
