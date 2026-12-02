import { makePart } from '../../../core/parts.js';
export const id = 'bme280';
export const name = 'BME280 environment sensor';
export const source = 'src/core/parts.js#PARTS.bme280.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('bme280', { ...defaultOpts, ...opts });
}
