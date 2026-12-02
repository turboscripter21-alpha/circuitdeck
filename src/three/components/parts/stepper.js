import { makePart } from '../../../core/parts.js';
export const id = 'stepper';
export const name = 'Stepper 28BYJ-48 + ULN2003';
export const source = 'src/core/parts.js#PARTS.stepper.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('stepper', { ...defaultOpts, ...opts });
}
