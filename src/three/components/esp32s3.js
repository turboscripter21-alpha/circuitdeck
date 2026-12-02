import { buildEsp32 } from '../../core/boards.js';
export const id = 'esp32s3';
export const name = 'ESP32-S3 CAM board';
export const source = 'src/core/boards.js#buildEsp32({ s3: true })';
export const units = 'cm';
export { buildEsp32 };
export function build(opts = {}) {
  return buildEsp32({ ...opts, s3: true });
}
