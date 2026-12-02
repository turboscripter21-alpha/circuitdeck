import { makePart } from '../../../core/parts.js';
export const id = 'cooler';
export const name = 'Raspberry Pi Active Cooler';
export const source = 'src/core/parts.js#PARTS.cooler.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('cooler', { ...defaultOpts, ...opts });
}
