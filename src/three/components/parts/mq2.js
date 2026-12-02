import { makePart } from '../../../core/parts.js';
export const id = 'mq2';
export const name = 'MQ-2 gas sensor module';
export const source = 'src/core/parts.js#PARTS.mq2.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('mq2', { ...defaultOpts, ...opts });
}
