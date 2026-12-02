// Shared materials and low-level mesh helpers.
// Re-exports the site's kit so model geometry cannot drift. Materials are
// cached in kit.js; do not dispose a cached material when unloading one model.
export {
  COLORS, mat, metal, box, cyl, slab, headerRow, chip, info,
} from '../core/kit.js';
