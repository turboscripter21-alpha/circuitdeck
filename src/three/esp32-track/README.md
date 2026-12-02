# ESP32-track 3D models

These models live in the official prebuilt bundle `/assets/kit-yWzg56Eq.js` (Learn ESP32 by Dilum Sanjaya, used with permission). The wrappers here call the bundle's exported factories so geometry, materials and textures stay identical to the live home page.

Units in the bundle are millimetres. `src/core` models (Pi 5, sandbox, canvas) use centimetres. The gallery and `mount()` pass `scale: 0.1` (`MM_TO_CM`) so one lighting and outline preset works for both.

**Not separately exported** from the kit (still present inside parent scenes):

- `ju()` — standalone SG90 servo (used inside Barrier gate and Safe with a servo lock)
- `du()` — one toy-car variant (other cars `Ju` / `Md` are exported)

Do not rewrite or pretty-print the bundle; a rewrite would drift from production.
