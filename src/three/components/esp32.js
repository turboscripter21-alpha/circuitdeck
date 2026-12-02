import { buildEsp32 } from '../../core/boards.js';
export const id = 'esp32';
export const name = 'ESP32 DevKit';
export const source = 'src/core/boards.js#buildEsp32';
export const units = 'cm';
export { buildEsp32 };
export function build(opts = {}) {
  return buildEsp32({ ...opts, s3: false });
}
