import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-fridge';
export const name = 'Fridge with a reed switch';
export const source = 'function Yl';
export const kitExport = 'Mt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Mt());
}
