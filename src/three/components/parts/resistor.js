import { makePart } from '../../../core/parts.js';
export const id = 'resistor';
export const name = 'Resistor';
export const source = 'src/core/parts.js#PARTS.resistor.build via makePart';
export const units = 'cm';
export const defaultOpts = { ohms: '330' };
export function build(opts = {}) {
  return makePart('resistor', { ...defaultOpts, ...opts });
}
