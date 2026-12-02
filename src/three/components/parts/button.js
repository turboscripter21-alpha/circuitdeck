import { makePart } from '../../../core/parts.js';
export const id = 'button';
export const name = 'Push button';
export const source = 'src/core/parts.js#PARTS.button.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('button', { ...defaultOpts, ...opts });
}
