import { makePart } from '../../../core/parts.js';
export const id = 'aikit';
export const name = 'AI Kit (M.2 HAT+ with Hailo-8L)';
export const source = 'src/core/parts.js#PARTS.aikit.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('aikit', { ...defaultOpts, ...opts });
}
