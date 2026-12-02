import { makePart } from '../../../core/parts.js';
export const id = 'lamp';
export const name = '12 V lamp';
export const source = 'src/core/parts.js#PARTS.lamp.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('lamp', { ...defaultOpts, ...opts });
}
