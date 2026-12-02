import { makePart } from '../../../core/parts.js';
export const id = 'cam3';
export const name = 'Camera Module 3';
export const source = 'src/core/parts.js#PARTS.cam3.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('cam3', { ...defaultOpts, ...opts });
}
