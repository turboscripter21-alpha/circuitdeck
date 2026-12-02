import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-safe';
export const name = 'Safe with a servo lock (includes SG90)';
export const source = 'function Bd; contains unexported ju() servo';
export const kitExport = 'Yt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.Yt());
}
