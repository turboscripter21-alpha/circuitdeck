import { makePart } from '../../../core/parts.js';
export const id = 'lcd1602';
export const name = 'LCD 16×2 with I2C backpack';
export const source = 'src/core/parts.js#PARTS.lcd1602.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('lcd1602', { ...defaultOpts, ...opts });
}
