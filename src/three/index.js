// Public API for the extracted 3D layer.
export { mount, PRESET, THREE_REVISION_EXPECTED } from './scene-manager.js';
export { createControls, CONTROLS_PRESET } from './controls.js';
export {
  PRESET as SCENE_PRESET, viewDir, createRenderer, createCamera, createComposer,
  setupEnvironment, setupLights, setupFloor, assignLayers,
} from './scene-setup.js';
export { COLORS, mat, metal, box, cyl, slab, headerRow, chip, info } from './materials.js';
export { canvasTexture, decal, silk, glowSprite } from './textures.js';
export { wire } from './components/wire.js';
export { ribbon } from './components/ribbon.js';
export { COMPONENTS, UNEXPORTED_KIT_MODELS, byId, loadComponent } from './catalog.js';

export { build as buildPi5, PI, PI5_LAYOUT } from './components/pi5.js';
export { build as buildEsp32 } from './components/esp32.js';
export { build as buildEsp32S3 } from './components/esp32s3.js';
export { build as buildBreadboard } from './components/breadboard.js';
