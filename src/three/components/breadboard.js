import { buildBreadboard } from '../../core/boards.js';
export const id = 'breadboard';
export const name = 'Breadboard';
export const source = 'src/core/boards.js#buildBreadboard';
export const units = 'cm';
export { buildBreadboard };
export function build(opts = {}) {
  const w = opts.w ?? 8.25, d = opts.d ?? 5.5;
  return buildBreadboard(w, d);
}
