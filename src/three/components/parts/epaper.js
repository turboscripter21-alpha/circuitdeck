import { makePart } from '../../../core/parts.js';
export const id = 'epaper';
export const name = 'E-ink display 2.13" (SPI)';
export const source = 'src/core/parts.js#PARTS.epaper.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('epaper', { ...defaultOpts, ...opts });
}
