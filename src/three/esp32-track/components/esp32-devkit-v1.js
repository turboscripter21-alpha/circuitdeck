import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-devkit-v1';
export const name = 'ESP32 DevKit V1';
export const source = 'assets/kit-yWzg56Eq.js function Oc (export Rn) wrapping Dc';
export const kitExport = 'Rn';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Rn('ESP32 DevKit V1', 'Hover the parts to learn what they do.'));
}
