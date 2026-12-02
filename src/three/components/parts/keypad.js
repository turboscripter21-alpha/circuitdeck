import { makePart } from '../../../core/parts.js';
export const id = 'keypad';
export const name = 'Keypad 3×4 (membrane)';
export const source = 'src/core/parts.js#PARTS.keypad.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('keypad', { ...defaultOpts, ...opts });
}
