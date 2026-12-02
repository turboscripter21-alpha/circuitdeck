import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-parking-bay';
export const name = 'Parking bay';
export const source = 'function xu';
export const kitExport = 'Lt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Lt(36, 70));
}
