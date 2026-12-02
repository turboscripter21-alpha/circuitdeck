import { makePart } from '../../../core/parts.js';
export const id = 'soil';
export const name = 'Capacitive soil moisture sensor';
export const source = 'src/core/parts.js#PARTS.soil.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('soil', { ...defaultOpts, ...opts });
}
