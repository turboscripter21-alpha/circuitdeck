import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-oled-096';
export const name = '0.96" OLED display';
export const source = 'function lu';
export const kitExport = 'It';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.It({ big: false }));
}
