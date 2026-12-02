import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-mains-socket';
export const name = 'Mains socket';
export const source = 'function Ll';
export const kitExport = 'jt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.jt());
}
