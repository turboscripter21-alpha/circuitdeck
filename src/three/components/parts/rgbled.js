import { makePart } from '../../../core/parts.js';
export const id = 'rgbled';
export const name = 'RGB LED (common cathode)';
export const source = 'src/core/parts.js#PARTS.rgbled.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('rgbled', { ...defaultOpts, ...opts });
}
