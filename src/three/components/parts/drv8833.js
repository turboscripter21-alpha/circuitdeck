import { makePart } from '../../../core/parts.js';
export const id = 'drv8833';
export const name = 'H-bridge driver (DRV8833)';
export const source = 'src/core/parts.js#PARTS.drv8833.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('drv8833', { ...defaultOpts, ...opts });
}
