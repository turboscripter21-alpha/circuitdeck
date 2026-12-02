import { makePart } from '../../../core/parts.js';
export const id = 'ldr';
export const name = 'Photoresistor (LDR)';
export const source = 'src/core/parts.js#PARTS.ldr.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('ldr', { ...defaultOpts, ...opts });
}
