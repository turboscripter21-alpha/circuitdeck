import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-breadboard';
export const name = 'Breadboard (ESP32 track)';
export const source = 'assets/kit-yWzg56Eq.js function Hc';
export const kitExport = 'st';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.st());
}
