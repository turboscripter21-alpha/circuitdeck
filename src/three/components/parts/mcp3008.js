import { makePart } from '../../../core/parts.js';
export const id = 'mcp3008';
export const name = 'MCP3008 ADC';
export const source = 'src/core/parts.js#PARTS.mcp3008.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('mcp3008', { ...defaultOpts, ...opts });
}
