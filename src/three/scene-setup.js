// Isolated renderer, camera, IBL, lights, floor and grid.
// Values are copied 1:1 from src/core/stage.js so the extracted models
// match the live site. The 3D layer owns clear color, environment and lighting.
// Page CSS must not be used to "fix" the look of the canvas.
import * as THREE from 'three';
import { RoomEnvironment } from '/vendor/three/RoomEnvironment.js';
import { OutlineComposer } from '../core/outline.js';

// Pinned to the copy vendored at /vendor/three/three.module.min.js (r186).
export const THREE_REVISION_EXPECTED = '186';

export const PRESET = {
  renderer: {
    antialias: false,
    alpha: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
    pixelRatioMax: 2,
    // Transparent by default, same as the live stage (page background shows through).
    // Pass clearColor on mount() when the UI background changes, so the 3D look stays put.
    clearColor: 0,
    clearAlpha: 0,
    toneMapping: THREE.NoToneMapping,
    toneMappingExposure: 1,
    outputColorSpace: THREE.SRGBColorSpace,
    shadowMapEnabled: true,
    shadowMapType: THREE.VSMShadowMap,
    shadowMapAutoUpdate: false,
  },
  outline: { lineColor: '#141a2c', thickness: 1.3 },
  camera: { near: 1, far: 300, zoom: 40, distance: 80 },
  view: { azimuth: 36 * Math.PI / 180, elevation: 43 * Math.PI / 180 },
  env: { epsilon: 0.04, intensity: 0.4 },
  hemi: { sky: '#fffaf3', ground: '#c2ae90', intensity: 0.5 },
  key: { color: '#fff6ea', intensity: 1.2, position: [-55, 100, 62] },
  shade: {
    color: '#ffffff', intensity: 0.001, mapSize: 2048, radius: 11,
    blurSamples: 20, bias: -4e-4, dir: [40, 104, -34],
  },
  floor: {
    colorLight: '#7a5532', opacityLight: 0.32,
    colorDark: '#000000', opacityDark: 0.5,
  },
  grid: {
    colorLight: '#e0d0b9', colorDark: '#3a4352',
    cell: 0.9, inner: 38, outer: 84, strength: 0.9,
  },
};

export function viewDir(az = PRESET.view.azimuth, el = PRESET.view.elevation) {
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
}

export function createRenderer(canvas, opts = {}) {
  const P = PRESET.renderer;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: P.antialias,
    alpha: P.alpha,
    premultipliedAlpha: P.premultipliedAlpha,
    preserveDrawingBuffer: opts.preserveDrawingBuffer ?? P.preserveDrawingBuffer,
    powerPreference: P.powerPreference,
  });
  const pr = opts.pixelRatio ?? Math.min((typeof devicePixelRatio === 'number' ? devicePixelRatio : 1) || 1, P.pixelRatioMax);
  renderer.setPixelRatio(pr);
  if (opts.clearColor != null) {
    renderer.setClearColor(new THREE.Color(opts.clearColor), opts.clearAlpha ?? 1);
  } else {
    renderer.setClearColor(P.clearColor, P.clearAlpha);
  }
  renderer.shadowMap.enabled = P.shadowMapEnabled;
  renderer.shadowMap.type = P.shadowMapType;
  renderer.shadowMap.autoUpdate = P.shadowMapAutoUpdate;
  renderer.toneMapping = P.toneMapping;
  renderer.toneMappingExposure = P.toneMappingExposure;
  renderer.outputColorSpace = P.outputColorSpace;
  return renderer;
}

export function createCamera() {
  const P = PRESET.camera;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, P.near, P.far);
  camera.zoom = P.zoom;
  camera.position.copy(viewDir()).multiplyScalar(P.distance);
  return camera;
}

export function createComposer(renderer, theme = 'light') {
  const composer = new OutlineComposer(renderer, { ...PRESET.outline });
  if (theme === 'dark') composer.setLineColor('#0b0e17');
  return composer;
}

export function setupEnvironment(renderer, scene, intensity = PRESET.env.intensity) {
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, PRESET.env.epsilon).texture;
    scene.environmentIntensity = intensity;
    room.dispose?.();
    pmrem.dispose();
  } catch {
    // RoomEnvironment failed (old WebGL); lights alone still match a no-IBL fallback.
  }
}

export function setupLights(scene) {
  const hemi = new THREE.HemisphereLight(PRESET.hemi.sky, PRESET.hemi.ground, PRESET.hemi.intensity);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(PRESET.key.color, PRESET.key.intensity);
  key.position.set(...PRESET.key.position);
  scene.add(key);
  const shade = new THREE.DirectionalLight(PRESET.shade.color, PRESET.shade.intensity);
  shade.castShadow = true;
  shade.shadow.mapSize.set(PRESET.shade.mapSize, PRESET.shade.mapSize);
  shade.shadow.radius = PRESET.shade.radius;
  shade.shadow.blurSamples = PRESET.shade.blurSamples;
  shade.shadow.bias = PRESET.shade.bias;
  const SHADOW_DIR = new THREE.Vector3(...PRESET.shade.dir).normalize();
  scene.add(shade, shade.target);
  function fitShadow(center, half) {
    half = Math.max(12, half);
    shade.target.position.copy(center);
    shade.position.copy(center).addScaledVector(SHADOW_DIR, half * 2.2);
    Object.assign(shade.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 2, far: half * 5 });
    shade.shadow.camera.updateProjectionMatrix();
    shade.target.updateMatrixWorld();
  }
  fitShadow(new THREE.Vector3(), 12);
  let ambientK = 1;
  function setAmbient(k = 1) {
    ambientK = k;
    hemi.intensity = PRESET.hemi.intensity * k;
    key.intensity = PRESET.key.intensity * k;
    if (scene.environment) scene.environmentIntensity = PRESET.env.intensity * k;
  }
  return { hemi, key, shade, fitShadow, setAmbient, getAmbient: () => ambientK };
}

export function setupFloor(scene, theme = 'light') {
  const shadowMat = new THREE.ShadowMaterial({
    color: new THREE.Color(PRESET.floor.colorLight),
    opacity: PRESET.floor.opacityLight,
    depthWrite: false,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), shadowMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.005;
  floor.receiveShadow = true;
  floor.layers.set(1);
  scene.add(floor);
  const gridMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      color: { value: new THREE.Color(PRESET.grid.colorLight) },
      cell: { value: PRESET.grid.cell },
      center: { value: new THREE.Vector2() },
      inner: { value: PRESET.grid.inner },
      outer: { value: PRESET.grid.outer },
      strength: { value: PRESET.grid.strength },
    },
    vertexShader: `
      varying vec2 vPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPos = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform float cell;
      uniform vec2 center;
      uniform float inner;
      uniform float outer;
      uniform float strength;
      varying vec2 vPos;
      void main() {
        vec2 g = abs(fract(vPos / cell - 0.5) - 0.5) / fwidth(vPos / cell);
        float line = 1.0 - min(min(g.x, g.y), 1.0);
        vec2 q = (vPos - center) / vec2(1.25, 1.0);
        float fade = 1.0 - smoothstep(inner, outer, length(q));
        float a = line * fade * strength;
        gl_FragColor = vec4(color, a);
        #include <colorspace_fragment>
      }`,
  });
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), gridMat);
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = -0.01;
  grid.layers.set(1);
  grid.renderOrder = -1;
  scene.add(grid);
  function applyTheme(next = theme) {
    const dark = next === 'dark';
    gridMat.uniforms.color.value.set(dark ? PRESET.grid.colorDark : PRESET.grid.colorLight);
    shadowMat.color.set(dark ? PRESET.floor.colorDark : PRESET.floor.colorLight);
    shadowMat.opacity = dark ? PRESET.floor.opacityDark : PRESET.floor.opacityLight;
  }
  applyTheme(theme);
  return { floor, grid, shadowMat, gridMat, applyTheme };
}

// Glow sprites, see-through parts and helper lines go on layer 1 (no outline).
export function assignLayers(roots) {
  for (const root of roots) root.traverse((o) => {
    if (o.userData.outline === true) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (o.isSprite || o.isLine || o.isPoints || o.userData.outline === false
      || (m && m.transparent && (m.opacity < 0.75 || m.blending === THREE.AdditiveBlending))) {
      if (o.layers.mask !== 2) o.layers.set(1);
    }
  });
}
