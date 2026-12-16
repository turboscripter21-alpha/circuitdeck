// Circuit Sim landing, PCB v2: the live Pi 5 on the test bench (rendered on
// demand by the app's own scene code, camera only, model untouched), the
// matte black / PCB green switch, and one copper pulse along the track bus.
import { liveBoard, webglOK, reduceMotion } from '../lib/board.js';

// ------------------------------------------------------------ board colour
const root = document.documentElement;
const themeBtns = [...document.querySelectorAll('[data-set-theme]')];
const metaTheme = document.querySelector('meta[name="theme-color"]');
function setTheme(t, save = true) {
  root.dataset.theme = t;
  themeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.setTheme === t)));
  metaTheme?.setAttribute('content', t === 'green' ? '#0f3d2e' : '#0a0d0c');
  if (save) { try { localStorage.setItem('cs-pcb-theme', t); } catch {} }
}
themeBtns.forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.setTheme)));
setTheme(root.dataset.theme === 'green' ? 'green' : 'black', false);

// ------------------------------------------------------- the Pi 5 on the bench
const fig = document.querySelector('.bench');
const stage = fig.querySelector('[data-stage]');
const degEl = fig.querySelector('[data-deg]');
const stateEl = fig.querySelector('[data-state-label]');
const user = { az: 0, v: 0, fling: 0 };
let st = null;
const RAD_PER_PX = 1 / 170;

function showDeg() {
  let d = Math.round((user.az * 180) / Math.PI) % 360;
  if (d > 180) d -= 360; if (d < -180) d += 360;
  degEl.textContent = d + '\u00B0';
}
function aim() { showDeg(); st?.setTarget(user.az, 0); }

window.__pcb = { view: () => ({ user: +user.az.toFixed(3), live: !!st, theme: root.dataset.theme }) };

function wireDrag() {
  let id = null, x0 = 0, az0 = 0, lastX = 0, lastT = 0;
  stage.addEventListener('pointerdown', (e) => {
    if (id !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    id = e.pointerId; x0 = lastX = e.clientX; lastT = e.timeStamp; az0 = user.az; user.v = 0;
    cancelAnimationFrame(user.fling); user.fling = 0;
    if (st) st.k = 0.5;
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0;
    if (Math.abs(dx) > 4 && !stage.hasPointerCapture(e.pointerId)) {
      try { stage.setPointerCapture(e.pointerId); } catch {}
      fig.classList.add('was-dragged');
    }
    const dt = Math.max(1, e.timeStamp - lastT);
    user.v = 0.8 * user.v + 0.2 * ((e.clientX - lastX) * RAD_PER_PX / dt);
    lastX = e.clientX; lastT = e.timeStamp;
    user.az = az0 + dx * RAD_PER_PX;
    aim();
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    if (reduceMotion || Math.abs(user.v) < 0.0004 || e.type === 'pointercancel') return;
    let v = Math.max(-0.006, Math.min(0.006, user.v)), t = performance.now();
    const fling = (now) => {
      const dt = Math.min(32, now - t); t = now;
      user.az += v * dt; v *= Math.pow(0.994, dt);
      aim();
      user.fling = Math.abs(v) > 0.00005 ? requestAnimationFrame(fling) : 0;
    };
    user.fling = requestAnimationFrame(fling);
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  const nudge = (d) => { cancelAnimationFrame(user.fling); user.az += d * 0.26; fig.classList.add('was-dragged'); aim(); };
  stage.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return; e.preventDefault(); nudge(d);
  });
  fig.querySelectorAll('[data-turn]').forEach((b) => b.addEventListener('click', () => nudge(+b.dataset.turn)));
}
wireDrag();

if (webglOK()) {
  fig.dataset.state = 'loading';
  liveBoard(stage, { id: 'pi5', theme: 'dark', fill: 0.8, label: 'Raspberry Pi 5 in 3D' })
    .then((s) => {
      st = s;
      // the shared helper shows the board straight on; start a little turned so it reads as 3D
      if (!user.az) user.az = -0.35;
      aim();
      fig.dataset.state = 'live'; fig.classList.add('is-live');
    })
    .catch((err) => { fig.dataset.state = 'poster'; stateEl.textContent = 'Still image'; console.warn('[pcb] board kept as a still:', err); });
} else {
  fig.dataset.state = 'poster'; stateEl.textContent = 'Still image';
}

// --------------------------------------------- one copper pulse along the bus
const bus = document.querySelector('.bus__list');
if (bus) {
  bus.querySelectorAll('.chip-mod').forEach((el, i) => el.style.setProperty('--i', String(i)));
  const replay = () => { bus.classList.remove('is-pulsing'); void bus.offsetWidth; bus.classList.add('is-pulsing'); };
  if (!reduceMotion) {
    new IntersectionObserver((es, io) => { if (es[0].isIntersecting) { replay(); io.disconnect(); } }, { threshold: 0.4 }).observe(bus);
    bus.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') replay(); });
  }
}

// ============================================================ bento: pinout explorer
const BOARDS = {
  esp32: {
    name: 'ESP32 DevKit V1', hd: 'J1 \u00B7 SELECTED PINS',
    spec: [['Chip', 'ESP32-WROOM-32, dual-core Xtensa LX6 at 240 MHz', 1], ['Logic', '3.3 V'], ['GPIO', '25 on a 30-pin board'], ['Power', 'USB or VIN, 5 V'], ['Wireless', 'Wi-Fi and Bluetooth'], ['Interfaces', 'I2C, SPI, UART, PWM, ADC, DAC', 1]],
    def: 4,
    pins: [
      ['3V3', '3V3', 'pwr', '3.3 V rail. Powers sensors and sets the logic level.'], ['GND', 'GND', 'gnd', 'Ground. Every circuit shares this return rail.'],
      ['GPIO2', 'I/O', 'gpio', 'GPIO 2. Drives the onboard LED on most DevKit V1 boards.'], ['GPIO4', 'PWM', 'pwm', 'GPIO 4. Any output can make PWM through the LEDC timers.'],
      ['GPIO21', 'I2C', 'i2c', 'GPIO 21. I2C SDA, the default data line.'], ['GPIO22', 'I2C', 'i2c', 'GPIO 22. I2C SCL, the default clock line.'],
      ['GPIO5', 'SPI', 'spi', 'GPIO 5. SPI chip select (VSPI CS).'], ['GPIO18', 'SPI', 'spi', 'GPIO 18. SPI clock (VSPI SCK).'],
      ['GPIO19', 'SPI', 'spi', 'GPIO 19. SPI data in (VSPI MISO).'], ['GPIO23', 'SPI', 'spi', 'GPIO 23. SPI data out (VSPI MOSI).'],
      ['GPIO25', 'PWM', 'pwm', 'GPIO 25. PWM output, also DAC channel 1.'], ['VIN', '5V', 'v5', 'VIN. 5 V from USB, before the 3.3 V regulator.'],
    ],
  },
  s3: {
    name: 'ESP32-S3-DevKitC-1', hd: 'J1 \u00B7 SELECTED PINS',
    spec: [['Chip', 'ESP32-S3, dual-core Xtensa LX7 at 240 MHz', 1], ['Logic', '3.3 V'], ['GPIO', '45 on the chip'], ['Power', 'USB-C, 5 V'], ['Wireless', 'Wi-Fi and Bluetooth LE'], ['Interfaces', 'I2C, SPI, UART, PWM, USB, camera', 1]],
    def: 2,
    pins: [
      ['3V3', '3V3', 'pwr', '3.3 V rail. Powers sensors and sets the logic level.'], ['GND', 'GND', 'gnd', 'Ground. Every circuit shares this return rail.'],
      ['GPIO4', 'I/O', 'gpio', 'GPIO 4. A plain digital input or output.'], ['GPIO5', 'PWM', 'pwm', 'GPIO 5. Any output can make PWM through the LEDC timers.'],
      ['GPIO8', 'I2C', 'i2c', 'GPIO 8. I2C SDA, the Arduino default data line.'], ['GPIO9', 'I2C', 'i2c', 'GPIO 9. I2C SCL, the Arduino default clock line.'],
      ['GPIO10', 'SPI', 'spi', 'GPIO 10. SPI chip select.'], ['GPIO12', 'SPI', 'spi', 'GPIO 12. SPI clock.'],
      ['GPIO11', 'SPI', 'spi', 'GPIO 11. SPI data out (MOSI).'], ['GPIO13', 'SPI', 'spi', 'GPIO 13. SPI data in (MISO).'],
      ['GPIO43', 'UART', 'uart', 'GPIO 43. UART0 TX, the serial monitor line.'], ['5V', '5V', 'v5', '5 V from USB.'],
    ],
  },
  pi5: {
    name: 'Raspberry Pi 5', hd: 'J8 \u00B7 40-PIN HEADER, PINS 1\u201320',
    spec: [['SoC', 'Broadcom BCM2712, quad-core Cortex-A76 at 2.4 GHz', 1], ['Logic', '3.3 V'], ['GPIO', '28 on a 40-pin header'], ['Power', 'USB-C, 5 V 5 A'], ['Wireless', 'Wi-Fi and Bluetooth'], ['Interfaces', 'I2C, SPI, UART, PWM, PCIe, Gigabit Ethernet', 1]],
    def: 2,
    pins: [
      ['3V3', '3V3', 'pwr', 'Pin 1. 3.3 V rail.'], ['5V', '5V', 'v5', 'Pin 2. 5 V rail from the power supply.'],
      ['GPIO2', 'I2C', 'i2c', 'Pin 3. GPIO 2, I2C1 SDA (data).'], ['5V', '5V', 'v5', 'Pin 4. 5 V rail from the power supply.'],
      ['GPIO3', 'I2C', 'i2c', 'Pin 5. GPIO 3, I2C1 SCL (clock).'], ['GND', 'GND', 'gnd', 'Pin 6. Ground.'],
      ['GPIO4', 'I/O', 'gpio', 'Pin 7. GPIO 4, a plain digital pin.'], ['GPIO14', 'UART', 'uart', 'Pin 8. GPIO 14, UART TXD.'],
      ['GND', 'GND', 'gnd', 'Pin 9. Ground.'], ['GPIO15', 'UART', 'uart', 'Pin 10. GPIO 15, UART RXD.'],
      ['GPIO17', 'I/O', 'gpio', 'Pin 11. GPIO 17, a plain digital pin.'], ['GPIO18', 'PWM', 'pwm', 'Pin 12. GPIO 18, hardware PWM capable.'],
      ['GPIO27', 'I/O', 'gpio', 'Pin 13. GPIO 27, a plain digital pin.'], ['GND', 'GND', 'gnd', 'Pin 14. Ground.'],
      ['GPIO22', 'I/O', 'gpio', 'Pin 15. GPIO 22, a plain digital pin.'], ['GPIO23', 'I/O', 'gpio', 'Pin 16. GPIO 23, a plain digital pin.'],
      ['3V3', '3V3', 'pwr', 'Pin 17. 3.3 V rail.'], ['GPIO24', 'I/O', 'gpio', 'Pin 18. GPIO 24, a plain digital pin.'],
      ['GPIO10', 'SPI', 'spi', 'Pin 19. GPIO 10, SPI0 MOSI (data out).'], ['GND', 'GND', 'gnd', 'Pin 20. Ground.'],
    ],
  },
};
const RAIL = { pwr: '3.3 V rail', v5: '5 V rail', gnd: 'ground rail', gpio: 'GPIO', pwm: 'PWM', i2c: 'I2C bus', spi: 'SPI bus', uart: 'UART' };
const ex = document.querySelector('[data-explorer]');
if (ex) {
  const tabs = [...ex.querySelectorAll('[data-board-tab]')];
  const panel = ex.querySelector('#bpanel');
  const specEl = ex.querySelector('[data-spec]');
  const pinsEl = ex.querySelector('[data-pins]');
  const hdEl = ex.querySelector('[data-strip-hd]');
  const out = ex.querySelector('[data-readout]');
  let cur = 'esp32', sel = BOARDS.esp32.def, shown = sel;
  const esc = (t) => t.replace(/[&<>]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[m]));
  function paint(i) {
    shown = i;
    const b = BOARDS[cur], p = b.pins[i];
    [...pinsEl.children].forEach((el, n) => {
      el.classList.toggle('is-sel', n === i);
      el.classList.toggle('is-rail', n !== i && b.pins[n][2] === p[2]);
      el.setAttribute('aria-pressed', String(n === sel));
    });
    const mates = b.pins.filter((q, n) => n !== i && q[2] === p[2]).length;
    out.innerHTML = '<b>' + esc(p[0]) + '</b> \u00B7 ' + esc(p[3]) + ' <span>' + (mates ? 'Same ' + RAIL[p[2]] + ' on ' + mates + ' other pin' + (mates > 1 ? 's' : '') + ', shown in copper.' : 'Only one on this strip.') + '</span>';
  }
  function build(id) {
    cur = id; const b = BOARDS[id]; sel = b.def;
    tabs.forEach((t) => { const on = t.dataset.boardTab === id; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
    panel.setAttribute('aria-labelledby', 'bt-' + id);
    specEl.innerHTML = b.spec.map(([k, v, w]) => '<div' + (w ? ' class="wide"' : '') + '><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>').join('');
    hdEl.textContent = b.hd;
    pinsEl.dataset.board = id;
    pinsEl.innerHTML = b.pins.map(([l, t, k], n) => '<button type="button" class="pin" data-k="' + k + '" data-i="' + n + '" aria-pressed="false" aria-label="' + (id === 'pi5' ? 'Pin ' + (n + 1) + ', ' : '') + l + ', ' + RAIL[k] + '"><span class="pin__t">' + t + '</span><span class="pin__l">' + l + '</span></button>').join('');
    // the Pi header reads down the two columns: odd pins on the top row
    if (id === 'pi5') [...pinsEl.children].forEach((el, n) => { el.style.order = ''; });
    paint(sel);
  }
  tabs.forEach((t) => {
    t.addEventListener('click', () => build(t.dataset.boardTab));
    t.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
      e.preventDefault(); const n = tabs[(tabs.indexOf(t) + d + tabs.length) % tabs.length]; n.focus(); build(n.dataset.boardTab);
    });
  });
  pinsEl.addEventListener('click', (e) => { const b = e.target.closest('.pin'); if (!b) return; sel = +b.dataset.i; paint(sel); });
  pinsEl.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const b = e.target.closest('.pin'); if (b) paint(+b.dataset.i); });
  pinsEl.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') paint(sel); });
  pinsEl.addEventListener('focusin', (e) => { const b = e.target.closest('.pin'); if (b) paint(+b.dataset.i); });
  pinsEl.addEventListener('focusout', () => paint(sel));
  build('esp32');
}

// ============================================================ bento: code and LED bench
const SRC = {
  cpp: { file: 'blink.ino', code: [
    '// GPIO 2 and GPIO 4 take turns', 'const int LED_A = 2;', 'const int LED_B = 4;', '', 'void setup() {', '  pinMode(LED_A, OUTPUT);', '  pinMode(LED_B, OUTPUT);', '}', '',
    'void loop() {', '  digitalWrite(LED_A, HIGH);', '  digitalWrite(LED_B, LOW);', '  delay(500);', '  digitalWrite(LED_A, LOW);', '  digitalWrite(LED_B, HIGH);', '  delay(500);', '}'].join('\n'),
    kw: /^(const|void|int|if|else|for|while|return)$/, ty: /^(HIGH|LOW|OUTPUT|INPUT)$/ },
  py: { file: 'blink.py', code: [
    '# GPIO 2 and GPIO 4 take turns', 'from machine import Pin', 'from time import sleep', '', 'led_a = Pin(2, Pin.OUT)', 'led_b = Pin(4, Pin.OUT)', '',
    'while True:', '    led_a.value(1)', '    led_b.value(0)', '    sleep(0.5)', '    led_a.value(0)', '    led_b.value(1)', '    sleep(0.5)'].join('\n'),
    kw: /^(from|import|while|True|False|if|else|for|def|return)$/, ty: /^(Pin|OUT|IN)$/ },
};
function highlight(src, lang) {
  const esc = (t) => t.replace(/[&<>]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[m]));
  const re = /(\/\/.*$|#.*$)|(\d+(?:\.\d+)?)|([A-Za-z_]\w*)(\s*\()?/g;
  return src.split('\n').map((line) => {
    let o = '', i = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(line))) {
      o += esc(line.slice(i, m.index)); i = re.lastIndex;
      if (m[1]) o += '<span class="c">' + esc(m[1]) + '</span>';
      else if (m[2]) o += '<span class="n">' + m[2] + '</span>';
      else {
        const w = m[3], cls = lang.kw.test(w) ? 'k' : lang.ty.test(w) ? 't' : m[4] ? 'f' : '';
        o += (cls ? '<span class="' + cls + '">' + w + '</span>' : w) + (m[4] ? esc(m[4]) : '');
      }
    }
    return '<span class="ln">' + o + esc(line.slice(i)) + '</span>';
  }).join('');
}
const cb = document.querySelector('[data-codebench]');
if (cb) {
  const ctabs = [...cb.querySelectorAll('[data-code-tab]')];
  const cpanel = cb.querySelector('#cpanel');
  const codeEl = cb.querySelector('[data-code]');
  const fileEl = cb.querySelector('[data-filename]');
  const runBtn = cb.querySelector('[data-run]');
  const runT = cb.querySelector('[data-run-t]');
  const ico = cb.querySelector('[data-ico]');
  const status = cb.querySelector('[data-status]');
  const leds = { a: cb.querySelector('[data-led="a"]'), b: cb.querySelector('[data-led="b"]') };
  let lang = 'cpp', timer = 0, phase = 0, running = false;
  function setLed(k, on) { leds[k].classList.toggle('is-on', on); leds[k].querySelector('.ledx__st').textContent = on ? 'HIGH' : 'LOW'; }
  function tick() {
    const a = phase === 0; phase ^= 1;
    setLed('a', a); setLed('b', !a);
    status.textContent = 'serial> GPIO2=' + (a ? 1 : 0) + ' GPIO4=' + (a ? 0 : 1) + ' \u00B7 500 ms';
  }
  function stop() {
    running = false; clearInterval(timer); timer = 0; phase = 0; setLed('a', false); setLed('b', false);
    runT.textContent = 'Run'; runBtn.setAttribute('aria-label', 'Run the sketch'); ico.innerHTML = '<path d="M4.5 3v10l8-5z" fill="currentColor"/>';
    status.textContent = 'serial> stopped. Press Run.';
  }
  function start() {
    running = true; runT.textContent = 'Stop'; runBtn.setAttribute('aria-label', 'Stop the sketch'); ico.innerHTML = '<rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor"/>';
    tick(); timer = setInterval(tick, 500);
  }
  runBtn.addEventListener('click', () => (running ? stop() : start()));
  function setLang(id) {
    lang = id; const l = SRC[id];
    ctabs.forEach((t) => { const on = t.dataset.codeTab === id; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
    cpanel.setAttribute('aria-labelledby', 'ct-' + id);
    codeEl.innerHTML = highlight(l.code, l); fileEl.textContent = l.file;
    codeEl.closest('pre').setAttribute('aria-label', l.file + ' source code');
  }
  ctabs.forEach((t) => {
    t.addEventListener('click', () => setLang(t.dataset.codeTab));
    t.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
      e.preventDefault(); const n = ctabs[(ctabs.indexOf(t) + d + ctabs.length) % ctabs.length]; n.focus(); setLang(n.dataset.codeTab);
    });
  });
  setLang('cpp');
  window.__pcbBench = { running: () => running };
}

