import { makePart } from '../../../core/parts.js';
export const id = 'battery';
export const name = 'Battery pack (4 × AA)';
export const source = 'src/core/parts.js#PARTS.battery.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('battery', { ...defaultOpts, ...opts });
}
