import { makePart } from '../../../core/parts.js';
export const id = 'mpu6050';
export const name = 'MPU-6050 accelerometer + gyro';
export const source = 'src/core/parts.js#PARTS.mpu6050.build via makePart';
export const units = 'cm';
export const defaultOpts = {};
export function build(opts = {}) {
  return makePart('mpu6050', { ...defaultOpts, ...opts });
}
