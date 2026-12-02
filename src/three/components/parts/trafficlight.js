import { makePart } from '../../../core/parts.js';
export const id = 'trafficlight';
export const name = 'Traffic light module';
export const source = 'src/core/parts.js#PARTS.trafficlight.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('trafficlight', { ...defaultOpts, ...opts });
}
