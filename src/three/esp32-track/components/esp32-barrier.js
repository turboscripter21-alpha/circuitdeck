import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-barrier';
export const name = 'Barrier gate (includes SG90 servo)';
export const source = 'function Lu; contains unexported ju() servo';
export const kitExport = 'it';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.it());
}
