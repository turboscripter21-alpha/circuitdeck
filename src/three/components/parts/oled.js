import { makePart } from '../../../core/parts.js';
export const id = 'oled';
export const name = 'OLED 0.96" (SSD1306, I2C)';
export const source = 'src/core/parts.js#PARTS.oled.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('oled', { ...defaultOpts, ...opts });
}
