import { makePart } from '../../../core/parts.js';
export const id = 'levelshift';
export const name = 'Logic level shifter (4-ch, BSS138)';
export const source = 'src/core/parts.js#PARTS.levelshift.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('levelshift', { ...defaultOpts, ...opts });
}
