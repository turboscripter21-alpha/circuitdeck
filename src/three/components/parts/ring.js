import { makePart } from '../../../core/parts.js';
export const id = 'ring';
export const name = 'NeoPixel ring (12 × WS2812B)';
export const source = 'src/core/parts.js#PARTS.ring.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('ring', { ...defaultOpts, ...opts });
}
