# Circuit Sim

Interactive 3D electronics projects in the browser: wire parts to a 3D board, run the code, and watch it work.

- **ESP32 track** (`/`): 20 lessons, Arduino C++.
- **Raspberry Pi 5 track** (`/pi5/`): 29 projects, Python (gpiozero, picamera2 and the AI Kit). Each has a 3D scene, a simulated run, tabs, a "What to buy" list and a difficulty tag.
- **Sandbox** (`/sandbox/`): build your own ESP32 or Pi 5 circuit.
  - Add parts from 33 types and wire them by clicking pins.
  - Voltage and pin-conflict checks, generated code (C++ or Python), a simulated run, a wiring list and a parts list.
  - Saves in localStorage, exports and imports JSON, and makes share links (a compressed circuit in the URL hash).
  - 12 starter templates, including traffic light, weather station, robot car, door lock and AI camera.
- **Welcome page** (`/welcome/`): a public, scroll-driven landing page with the real 3D boards (ESP32, ESP32-S3, Pi 5), rendered on demand. It loads no Firebase code and is not behind the sign-in gate; its sign-in buttons go to the gated app. Built with the scroll-craft engine (`welcome/scrollcraft/`, MIT, unmodified). Test: `BASE=http://127.0.0.1:8099 node tests/welcome.mjs`.
- **Gallery** (`/gallery/`): every lesson, project and template, filterable by track and difficulty.
- A light/dark theme (light by default, remembered per browser), plus a track switcher on every page.

Live: https://circuitsim-app.vercel.app

## Credit
Circuit Sim is based on **Learn ESP32** by **Dilum Sanjaya** ([x.com/DilumSanjaya](https://x.com/DilumSanjaya)) and is republished with permission.
The ESP32 track, the 3D style and the page layout are his work. The Pi 5 track, the sandbox and the gallery are new.

## Run locally
    python3 serve.py 8080      # then open http://localhost:8080/

The site itself is static (no build step). Progress and settings live in `localStorage` / IndexedDB, and when someone signs in they are also kept in the cloud (see Sign-in and Cloud sync below).
`serve.py` (Python 3 standard library) behaves like the static host: it serves `index.html` for directories and `404.html` with an HTTP 404 status.

## Sign-in
The site uses [Firebase Authentication](https://console.firebase.google.com/project/circuitsim-app) with the Google provider. Email + OTP can be added later; the sign-in screen already has a slot for it.

- Firebase project: **`circuitsim-app`** (display name "Circuit Sim"), web app "Circuit Sim Web". The web config in `shared/firebase-config.js` is a public client identifier, not a secret.
- Authorized domains: `circuitsim-app.vercel.app`, `circuitdeck.vercel.app`, `localhost` (plus the two Firebase default domains). Provider and domains live in `firebase.json` (`auth` block) and are applied with `npx -y firebase-tools@latest deploy --only auth`.
- If a value in `shared/firebase-config.js` is ever reset to `REPLACE_ME`, the sign-in screen shows a developer notice and, on localhost only, a bypass button.
- Automated browsers (Playwright) on localhost are bypassed automatically so the offline test suite still works; `?auth=force` shows the real gate.
- This is a client-side gate on a static site: it hides the UI, but the page files are still publicly fetchable. It identifies people and keys their cloud data; it does not protect the code.

## Cloud sync (Firestore)
Signed-in users get their learning progress and saved circuits stored in Firestore, in the default database (Standard edition, `asia-south1`):

    users/{uid}                  progress: { esp32 | pi5 | tinyml | sandbox | canvas: { raw, at } }, migratedAt, updatedAt
    users/{uid}/circuits/{cid}   cid = sandbox-current | canvas-current | <kind>-<20 hex of the name hash>

- `firestore.rules`: each user can read and write only their own `users/{uid}/**`; every field is type-checked and size-limited; everything else is denied. No email, name or photo is stored in Firestore. Treat the rules as a reviewed prototype; harden them before a big public launch.
- `shared/sync.js` (no Firebase imports) is a three-way reconcile between local storage, the cloud and the last-synced state. `shared/sync-firestore.js` is the Firestore adapter. `shared/auth.js` starts sync after sign-in. The app's own modules and the 3D scenes are not touched: sync reads and writes the same storage keys the app already uses.
- First sign-in on a device **migrates** what is already there: progress is unioned, saves are merged (newest wins per name) and a different working circuit from the cloud is kept as a save named "<name> (cloud copy)". Local data is never deleted by signing in or out. Deleting a save in the app deletes it in the cloud too.
- Changes are sent within a few seconds. Remote changes are applied when a page loads (the page reloads once if that changed what the app read at startup), never under a running editor.
- Not synced: Train-panel samples and trained models (large IndexedDB / tfjs data), theme, sound and per-track settings.
- Limits: a circuit larger than 900 000 characters is skipped with a console warning; Firestore documents are capped at 1 MiB.
- Deploy only the backend config: `npx -y firebase-tools@latest deploy --only firestore:rules,firestore:indexes`.

### Tests
    node tests/sync-unit.mjs                      # reconcile logic, no browser
    export PATH=<a Java 11+ bin dir>:$PATH
    npx -y firebase-tools@latest emulators:exec --only firestore --project circuitsim-app "node tests/firestore-rules.mjs"
    python3 serve.py 8099 &
    BASE=http://127.0.0.1:8099 npx -y firebase-tools@latest emulators:exec --only auth,firestore --project circuitsim-app "node tests/sync.mjs"
    BASE=http://127.0.0.1:8099 node tests/auth-gate.mjs

The rules and end-to-end tests need `npm i --no-save @firebase/rules-unit-testing firebase`, Playwright, and Java for the emulators. They never talk to the production project.

## Layout
- `index.html`, `assets/`: the ESP32 track (a prebuilt Vite + three.js r186 bundle, with only branding strings changed)
- `pi5/`, `sandbox/`: page shells generated by `_tools/mkpage.py`
- `src/core/`: the shared stage, UI, boards and parts
- `src/pi5/`: Pi 5 projects
- `src/sandbox/`: circuit model, checks, codegen, simulation, templates and storage
- `gallery/`: the gallery page, `data.json` and the ESP32 thumbnails
- `shared/`: the track switcher and theme toggle (`chrome.js`, `cd.css`), sign-in (`auth.js`, `firebase-config.js`), cloud sync (`sync.js`, `sync-firestore.js`), plus page and gallery CSS
- `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`: Firebase backend config (auth provider + domains, Firestore rules)
- `vendor/three/`: three.js module and OrbitControls (used by the new pages through an importmap)
- `_raw/`, `_compare/`, `_tools/`: local capture, test and build material (not deployed, git-ignored)

## Deploy
This is a static site: Vercel needs no framework preset and no build command, with the repo root as the output directory.


## Pi Model Lab (`/pi-ml/`): train-and-load to a Raspberry Pi 5, and our own image generator
Everything in `ml/` is written for Circuit Sim (no third-party ML apps or pretrained models).

    ml/server/   FastAPI ML server: CSV checks, training, model versions, pairing, WebSocket hub (hosted on Render)
    ml/pi/       Pi helper (outbound WebSocket), versioned model store, LiteRT runner, local image-generator API
    ml/gen/      keyword-conditioned DDPM: vocabulary, prompt parser, U-Net, training, ONNX export, DDIM sampler
    ml/colab/    train_circuitsim_ddpm.ipynb (free Colab GPU)
    ml/tests/    pytest suite (server + simulated Pi + DDPM smoke run)
    pi-ml/       the web page (static, on Vercel); the server URL is in pi-ml/config.js

### How it works
* **Train:** upload a CSV (header row, 20+ rows, numeric or text columns, pick the target). The server trains a
  small dense network (Dense-ReLU, Dense-ReLU, Dense, plus softmax for classes), checks the .tflite against the trained
  model with LiteRT, and stores it as v1, v2, … with `meta.json` (input order, scaling, labels, accuracy, sha256).
  On the free 512 MB server it uses our own NumPy trainer plus our own TFLite writer (`ml/server/tflite_writer.py`),
  because TensorFlow needs about 600 MB just to import. With TensorFlow installed, the same code trains with Keras instead.
* **Load:** "Load on Pi" sends `load_model` over the Pi's own outbound WebSocket. The Pi downloads it through a signed URL
  that lasts 120 s, works once and only for that device. It then checks the sha256, stages the version, loads it with
  ai-edge-litert and runs a test prediction. Only then does it switch `current` (an atomic symlink replace). If any step
  fails, it keeps the previous model. The page shows the stages live: queued → downloading → verifying → loading →
  running, or failed.
* **Pairing:** the page shows a 6-digit code (valid 10 min, single use; claims are rate-limited). The Pi swaps it for a
  device token, saved in `~/.circuitsim/device.json` (mode 600). The server stores only token hashes. The Pi opens no ports.
* **Images:** a DDPM with our own U-Net, conditioned on a fixed vocabulary of 142 words (CIFAR-10 + CIFAR-100 classes,
  group words such as tree/flower/vehicle/animal/person, 11 colours, and UTKFace age/gender/ethnicity). The condition is
  the sum of the learned embeddings of the prompt's words. The parser shows which words it understood and which it
  ignored ("a red car" → automobile, vehicle, colour red). It runs on the Pi with onnxruntime and DDIM (20 steps,
  classifier-free guidance), behind a FastAPI on 127.0.0.1. Requests reach it through the same outbound socket.

### Server (Render, free web service)
    pip install -r ml/server/requirements.txt
    uvicorn ml.server.app:app --host 0.0.0.0 --port $PORT
Env: `ML_SIGNING_SECRET` (random, set in Render), `ML_DATA_DIR`, optional `ML_PUBLIC_URL`, `ML_ALLOWED_ORIGIN_REGEX`.
The free instance sleeps after 15 min without traffic and its disk is not persistent. A restart or redeploy clears
models and paired devices, so after that, train again and pair again.

### Raspberry Pi 5 setup (Raspberry Pi OS 64-bit, Bookworm)
    sudo apt update && sudo apt install -y git python3-venv
    git clone --depth 1 https://github.com/turboscripter21-alpha/circuitdeck.git ~/circuitdeck
    python3 -m venv ~/circuitsim-venv && source ~/circuitsim-venv/bin/activate
    pip install -r ~/circuitdeck/ml/pi/requirements.txt
    # image model from the Colab notebook: copy BOTH files (the .json holds the sha256 and vocabulary)
    mkdir -p ~/circuitsim-models   # then e.g. scp circuitsim-gen.onnx circuitsim-gen.json pi@<pi>:~/circuitsim-models/
    # pair: on the Pi Model Lab page press "Get a pairing code", then
    cd ~/circuitdeck && python -m ml.pi.helper pair --server https://circuitsim-ml.onrender.com --code 123456
    # run both as services (start on boot, restart on crash)
    sudo cp ml/pi/systemd/circuitsim-*@.service /etc/systemd/system/
    sudo systemctl daemon-reload
    sudo systemctl enable --now circuitsim-gen@$USER circuitsim-helper@$USER
    journalctl -u circuitsim-helper@$USER -f     # logs
Models live in `~/.circuitsim/models/versions/vN`, with `current` pointing at the loaded one (the newest 3 are kept).

### Train the image model (free Colab GPU)
Open `ml/colab/train_circuitsim_ddpm.ipynb` in Colab (File → Open notebook → GitHub), pick a T4 GPU, and run all cells.
It downloads CIFAR-10/100 and UTKFace, trains for about 1 h at 32 px (resumable, checkpoints in Drive), exports
`circuitsim-gen.onnx` + `.json`, and shows samples. UTKFace is licensed for non-commercial research only.

### Tests
    pip install -r ml/server/requirements.txt -r ml/pi/requirements.txt pytest httpx torch onnx
    python -m pytest ml/tests -q

