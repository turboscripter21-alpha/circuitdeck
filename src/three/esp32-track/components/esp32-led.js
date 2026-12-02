import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-led';
export const name = '5 mm LED (ESP32 track)';
export const source = 'assets/kit-yWzg56Eq.js function Uc';
export const kitExport = 'Tt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Tt('#e8392e', { height: 9 }));
}
