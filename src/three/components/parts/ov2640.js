import { makePart } from '../../../core/parts.js';
export const id = 'ov2640';
export const name = 'OV2640 camera (2 MP)';
export const source = 'src/core/parts.js#PARTS.ov2640.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('ov2640', { ...defaultOpts, ...opts });
}
