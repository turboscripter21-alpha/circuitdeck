# Extracted 3D modules (Circuit Sim / CircuitDeck)

Standalone ES modules for every 3D model used on the live site. **Original site files under `src/core/`, `assets/`, and the page HTML were left untouched**, so production stays byte-for-byte safe until a later, flagged wiring change is approved.

## Why this shape

Geometry is imported from the existing builders (`src/core/pi5model.js`, `boards.js`, `parts.js`, `kit.js`, and the official ESP32-track bundle `/assets/kit-yWzg56Eq.js`) rather than rewritten. A hand rewrite would drift. The new files own the *scene* (renderer, lights, env, camera, controls, sizing) so a UI redesign cannot quietly change how a board looks.

three.js is pinned to **r186** at `/vendor/three/three.module.min.js`.

## API

```js
import { mount, loadComponent } from '/src/three/index.js';

const { mod } = await loadComponent('pi5');
const viewer = mount(document.querySelector('#stage'), {
  build: mod.build,
  clearColor: '#f8f1e6',   // set this when the page background changes
  theme: 'light',
});
// viewer.frame(), viewer.getView(), viewer.setView(v), viewer.snapshot(), viewer.dispose()
```

`mount(container, opts)` creates its own canvas, uses a `ResizeObserver` on that canvas, and runs the same orthographic camera, VSM shadows, RoomEnvironment IBL, hemisphere + key lights, floor grid and ink-outline pass as `src/core/stage.js`.

## What the UI may change

- Layout *around* the canvas: header, panels, column widths. The canvas should just fill its box.
- The page background, **if** you pass the new colour as `clearColor` (or a 3D backdrop) so the model does not pick up a new colour through the transparent clear.
- HTML/CSS typography, buttons, callouts, tags — those stay in the DOM, not in the WebGL scene.

## What the UI must not do

- CSS `transform`, `filter`, `mix-blend-mode`, or `zoom` on the canvas or a parent that wraps it.
- Stretch the canvas with CSS in a way that disagrees with its bitmap size (the manager sizes the drawing buffer from `clientWidth` × `devicePixelRatio`, capped at 2).
- Change lights, tone mapping, env intensity, or outline settings from CSS. Use `viewer.setAmbient(k)` or a theme flag if you need a dark stage.
- Dispose shared kit materials (`mat()` cache in `src/core/kit.js`). `dispose()` drops the renderer, geometries and unique textures only.

## Units

| Family | Units | Notes |
| --- | --- | --- |
| Pi 5, sandbox ESP32, ESP32-S3, parts, breadboard, wires | centimetres (1 unit = 1 cm) | Same as `src/core` |
| ESP32-track home-page models | millimetres in the kit bundle | Mount with `scale: 0.1` (`MM_TO_CM`) |

## File layout

```
src/three/
  index.js              public API
  catalog.js            every component id, source, module path
  scene-setup.js        renderer / lights / env / floor / outline preset
  scene-manager.js      mount() / dispose() / ResizeObserver
  controls.js           OrbitControls mapping
  materials.js          re-export of kit materials
  textures.js           re-export of canvas textures, silk, glow
  components/           Pi 5, ESP32, ESP32-S3, breadboard, wires
  components/parts/     one file per PARTS type
  esp32-track/          wrappers around /assets/kit-yWzg56Eq.js
```

Pages: `/pi-model-demo.html` (Pi 5 only), `/three-gallery.html` (every model), `/three-verify.html` (side-by-side diffs).

## Detailed boards in sandbox / canvas

`src/three/detailed-boards.js` swaps the simple ESP32 for the home-page DevKit V1 in the sandbox and canvas (the Pi 5 already uses the detailed `pi5model.js`). It is **on by default on every domain**. Opt out with `?detailedboards=0` (remembered in that browser) or `localStorage['circuitsim:detailedboards']='0'`; `?detailedboards=1` turns it back on. If the kit fails to load, the simple board is used. The ESP32-S3 uses the procedural detailed ESP32-S3-DevKitC-1 in `src/three/esp32s3-devkitc1.js` (canvas boards, and the TinyML track with `opts.cam` adding a 24-pin camera connector for the `CAM` pin); it honours the same opt-out and falls back to the simple S3 board if the build throws. Standalone close-up: `/s3-board-demo.html` (`?cam=1`, `?detailedboards=0`).
