import { makePart } from '../../../core/parts.js';
export const id = 'buzzer';
export const name = 'Active buzzer';
export const source = 'src/core/parts.js#PARTS.buzzer.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('buzzer', { ...defaultOpts, ...opts });
}
