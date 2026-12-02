import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-jsn-sr04t';
export const name = 'JSN-SR04T board';
export const source = 'function xl';
export const kitExport = 'Et';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Et());
}
