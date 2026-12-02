import { makePart } from '../../../core/parts.js';
export const id = 'pir';
export const name = 'PIR motion sensor (HC-SR501)';
export const source = 'src/core/parts.js#PARTS.pir.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('pir', { ...defaultOpts, ...opts });
}
