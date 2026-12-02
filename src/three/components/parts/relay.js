import { makePart } from '../../../core/parts.js';
export const id = 'relay';
export const name = 'Relay module (1 channel)';
export const source = 'src/core/parts.js#PARTS.relay.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('relay', { ...defaultOpts, ...opts });
}
