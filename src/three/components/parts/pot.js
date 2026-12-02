import { makePart } from '../../../core/parts.js';
export const id = 'pot';
export const name = 'Potentiometer (10 kΩ)';
export const source = 'src/core/parts.js#PARTS.pot.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('pot', { ...defaultOpts, ...opts });
}
