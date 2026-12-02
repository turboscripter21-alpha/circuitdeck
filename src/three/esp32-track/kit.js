// Lazy-load the official ESP32-track kit bundle (three.js r186, Dilum Sanjaya).
// Geometry stays in /assets/kit-yWzg56Eq.js so it cannot drift from the live home page.
// The kit imports an i18n helper from the home-page bundle; importing that module
// would boot the lesson UI. We inline the helper and drop that import.
let _kit = null;
let _three = null;
export const KIT_URL = '/assets/kit-yWzg56Eq.js';

const I18N_SHIM = `
function __cdI18n(e,t){if(e==null||e==="")return e;let n=e;if(t)n=n.replace(/\{(\w+)\}/g,(m,k)=>k in t?String(t[k]):m);return n}
const e=__cdI18n;
`;

export async function loadKit() {
  if (_kit) return _kit;
  const src = await fetch(KIT_URL).then((r) => {
    if (!r.ok) throw new Error(`Failed to fetch ${KIT_URL}: ${r.status}`);
    return r.text();
  });
  const needle = 'import{i as e}from"./index-DO8QxAnQ.js";';
  if (!src.includes(needle)) throw new Error('kit bundle import rewrite failed');
  const rewritten = src.replace(needle, I18N_SHIM);
  const blob = new Blob([rewritten], { type: 'text/javascript' });
  const url = URL.createObjectURL(blob);
  _kit = await import(url);
  return _kit;
}

export async function loadThree() {
  if (_three) return _three;
  _three = await import('three');
  return _three;
}

export function wrap(result) {
  if (!result) return { group: result, instance: result };
  if (result.isObject3D) return { group: result, instance: result };
  if (result.group?.isObject3D) return result;
  if (result.root?.isObject3D) return { group: result.root, instance: result };
  return { group: result, instance: result };
}

// The ESP32 track authors models in millimetres. The Pi / sandbox stage is in centimetres.
// Mount with scale 0.1 so lighting, outlines and shadows from scene-setup.js stay correct.
export const MM_TO_CM = 0.1;
