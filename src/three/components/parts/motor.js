import { makePart } from '../../../core/parts.js';
export const id = 'motor';
export const name = 'DC gear motor + wheel';
export const source = 'src/core/parts.js#PARTS.motor.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('motor', { ...defaultOpts, ...opts });
}
