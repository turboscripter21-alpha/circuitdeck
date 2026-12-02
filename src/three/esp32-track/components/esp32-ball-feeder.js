import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-ball-feeder';
export const name = 'Ball feeder';
export const source = 'function Tf';
export const kitExport = 'rt';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.rt());
}
