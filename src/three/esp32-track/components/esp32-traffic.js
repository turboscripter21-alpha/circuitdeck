import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-traffic';
export const name = 'Traffic light module (ESP32 track)';
export const source = 'function Ul';
export const kitExport = 'jn';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.jn());
}
