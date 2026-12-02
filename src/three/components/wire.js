import * as THREE from 'three';
import { wire } from '../../core/kit.js';
export const id = 'wire';
export const name = 'Jumper wire';
export const source = 'src/core/kit.js#wire';
export const units = 'cm';
export { wire };
export function build(opts = {}) {
  const a = opts.a ?? new THREE.Vector3(-1.5, 0.05, 0);
  const b = opts.b ?? new THREE.Vector3(1.5, 0.05, 0.8);
  const color = opts.color ?? 0xc45c26;
  return { group: wire(a, b, color, opts) };
}
