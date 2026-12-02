import * as THREE from 'three';
import { ribbon } from '../../core/kit.js';
export const id = 'ribbon';
export const name = 'Ribbon / FPC cable';
export const source = 'src/core/kit.js#ribbon';
export const units = 'cm';
export { ribbon };
export function build(opts = {}) {
  const a = opts.a ?? new THREE.Vector3(-1.2, 0.2, 0);
  const b = opts.b ?? new THREE.Vector3(1.2, 0.2, 0.6);
  const width = opts.width ?? 1.1;
  const color = opts.color ?? 0xe8e0d0;
  return { group: ribbon(a, b, width, color) };
}
