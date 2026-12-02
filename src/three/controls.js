// OrbitControls config copied from src/core/stage.js (ESP32 / Pi 5 stage).
import * as THREE from 'three';
import { OrbitControls } from '/vendor/three/OrbitControls.min.js';

export const CONTROLS_PRESET = {
  enableDamping: true,
  dampingFactor: 0.09,
  minZoom: 6,
  maxZoom: 600,
  maxPolarAngle: Math.PI * 0.47,
  screenSpacePanning: true,
  // left or right drag pans, middle drag rotates; one finger pans, two fingers pinch-zoom and pan
  mouseButtons: { LEFT: 'PAN', MIDDLE: 'ROTATE', RIGHT: 'PAN' },
  touches: { ONE: 'PAN', TWO: 'DOLLY_PAN' },
};

export function createControls(camera, canvas, opts = {}) {
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = opts.enableDamping ?? CONTROLS_PRESET.enableDamping;
  controls.dampingFactor = opts.dampingFactor ?? CONTROLS_PRESET.dampingFactor;
  controls.minZoom = opts.minZoom ?? CONTROLS_PRESET.minZoom;
  controls.maxZoom = opts.maxZoom ?? CONTROLS_PRESET.maxZoom;
  controls.maxPolarAngle = opts.maxPolarAngle ?? CONTROLS_PRESET.maxPolarAngle;
  controls.screenSpacePanning = opts.screenSpacePanning ?? CONTROLS_PRESET.screenSpacePanning;
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.PAN,
    MIDDLE: THREE.MOUSE.ROTATE,
    RIGHT: THREE.MOUSE.PAN,
  };
  controls.touches = {
    ONE: THREE.TOUCH.PAN,
    TWO: THREE.TOUCH.DOLLY_PAN,
  };
  const onAux = (e) => { if (e.button === 1) e.preventDefault(); };
  const onMenu = (e) => e.preventDefault();
  canvas.addEventListener('auxclick', onAux);
  canvas.addEventListener('contextmenu', onMenu);
  controls._cdDisposeExtras = () => {
    canvas.removeEventListener('auxclick', onAux);
    canvas.removeEventListener('contextmenu', onMenu);
  };
  return controls;
}
