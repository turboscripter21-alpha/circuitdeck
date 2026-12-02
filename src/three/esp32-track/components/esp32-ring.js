import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-ring';
export const name = '12-LED ring (WS2812)';
export const source = 'function Gl';
export const kitExport = 'Bt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Bt());
}
