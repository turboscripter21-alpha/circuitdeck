import { makePart } from '../../../core/parts.js';
export const id = 'psu12';
export const name = '12 V DC supply';
export const source = 'src/core/parts.js#PARTS.psu12.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('psu12', { ...defaultOpts, ...opts });
}
