import { buildPi5 } from '../../core/boards.js';
import { PI, PI5_LAYOUT } from '../../core/pi5model.js';
export const id = 'pi5';
export const name = 'Raspberry Pi 5';
export const source = 'src/core/pi5model.js#buildPi5Model via src/core/boards.js#buildPi5';
export const units = 'cm';
export { PI, PI5_LAYOUT, buildPi5 };
export function build(opts = {}) {
  return buildPi5(opts);
}
