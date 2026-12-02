import { makePart } from '../../../core/parts.js';
export const id = 'servo';
export const name = 'Micro servo (SG90)';
export const source = 'src/core/parts.js#PARTS.servo.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('servo', { ...defaultOpts, ...opts });
}
