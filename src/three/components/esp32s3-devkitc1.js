import { buildEsp32S3DevKitC1 } from '../esp32s3-devkitc1.js';
export const id = 'esp32s3-devkitc1';
export const name = 'ESP32-S3-DevKitC-1 (detailed)';
export const source = 'src/three/esp32s3-devkitc1.js#buildEsp32S3DevKitC1';
export const units = 'cm';
export { buildEsp32S3DevKitC1 };
export function build(opts = {}) {
  return buildEsp32S3DevKitC1(opts);
}
