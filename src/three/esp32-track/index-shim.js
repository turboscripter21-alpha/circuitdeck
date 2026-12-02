// The official kit bundle imports one helper from the ESP32-track home page
// bundle (`x as i`, an i18n function). Importing that page module would boot
// the lesson UI and crash on a page that has no ESP32 DOM. This shim is the
// same helper with no UI side effects (English source strings).
export function i(str, vars) {
  if (str == null || str === '') return str;
  let out = str;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return out;
}
