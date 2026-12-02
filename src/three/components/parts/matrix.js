import { makePart } from '../../../core/parts.js';
export const id = 'matrix';
export const name = '8×8 LED matrix (MAX7219)';
export const source = 'src/core/parts.js#PARTS.matrix.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('matrix', { ...defaultOpts, ...opts });
}
