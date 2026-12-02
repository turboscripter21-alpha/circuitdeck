import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-hcsr04p';
export const name = 'HC-SR04P ultrasonic sensor';
export const source = 'function Hl';
export const kitExport = 'Mn';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Mn({ withLabel: true }));
}
