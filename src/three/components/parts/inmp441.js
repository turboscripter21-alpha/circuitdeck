import { makePart } from '../../../core/parts.js';
export const id = 'inmp441';
export const name = 'INMP441 I2S microphone';
export const source = 'src/core/parts.js#PARTS.inmp441.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('inmp441', { ...defaultOpts, ...opts });
}
