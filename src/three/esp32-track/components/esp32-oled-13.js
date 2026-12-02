import { loadKit, loadThree, wrap, MM_TO_CM } from '../kit.js';
export const id = 'esp32-oled-13';
export const name = '1.3" OLED display';
export const source = 'function lu';
export const kitExport = 'It';
export const units = 'mm';
export const defaultScale = MM_TO_CM;
export async function build(opts = {}) {
  const Kit = await loadKit();
  return wrap(Kit.It({ big: true }));
}
