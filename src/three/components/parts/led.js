import { makePart } from '../../../core/parts.js';
export const id = 'led';
export const name = 'LED';
export const source = 'src/core/parts.js#PARTS.led.build via makePart';
export const units = 'cm';
export const defaultOpts = { color: 'red' };
export function build(opts = {}) {
  return makePart('led', { ...defaultOpts, ...opts });
}
