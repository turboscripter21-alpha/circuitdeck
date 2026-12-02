import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-track';
export const name = 'Track (solar path)';
export const source = 'function md(t)';
export const kitExport = 'Dn';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Dn(200));
}
