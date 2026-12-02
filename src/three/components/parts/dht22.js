import { makePart } from '../../../core/parts.js';
export const id = 'dht22';
export const name = 'DHT22 temperature & humidity';
export const source = 'src/core/parts.js#PARTS.dht22.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('dht22', { ...defaultOpts, ...opts });
}
