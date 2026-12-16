// Builds the beginner course data: welcome/learn/lessons-esp32.json and lessons-pi5.json
// (20 lessons + a 5-project final test per board) and tests/learn-answers.json (reference wiring).
//   node tools/learn-build.mjs
import fs from 'node:fs';

const PIN_LABEL = {
  led: { A: '+ (long leg)', K: '− (short leg)' }, resistor: { 1: 'leg 1', 2: 'leg 2' }, button: { 1: 'leg 1', 2: 'leg 2' },
  buzzer: { '+': '+', '-': '−' }, pot: { 1: 'left pin', W: 'middle pin (wiper)', 3: 'right pin' }, ldr: { 1: 'leg 1', 2: 'leg 2' },
  rgbled: { R: 'R', G: 'G', B: 'B', GND: 'GND (long leg)' }, pir: { VCC: 'VCC', OUT: 'OUT', GND: 'GND' }, servo: { GND: 'GND (brown)', 'V+': 'V+ (red)', SIG: 'signal (orange)' },
  hcsr04: { VCC: 'VCC', TRIG: 'TRIG', ECHO: 'ECHO', GND: 'GND' },
};

// ---- circuit blocks: parts + wiring groups (P = 'esp' | 'pi')
function course(P) {
  const B = (x) => P + '.' + x;
  return function build(blocks) {
    const parts = [], groups = [], gnd = [], v33 = [], v5 = [];
    const lab = {};
    const add = (id, type, label, extra = {}) => { parts.push({ id, type, label, ...extra }); lab[id] = { type, label }; };
    for (const b of blocks) {
      const [kind, id, ...a] = b;
      if (kind === 'led') { const [color, gpio, rid] = a; add(id, 'led', color[0].toUpperCase() + color.slice(1) + ' LED', { color }); add(rid, 'resistor', 'Resistor ' + rid.replace(/^r/, '').toUpperCase() || '220 Ω resistor'); groups.push({ t: [B(gpio), id + '.A'] }, { t: [id + '.K', rid + '.1'] }); gnd.push(rid + '.2'); }
      if (kind === 'button') { add(id, 'button', a[1] || 'Push button'); groups.push({ t: [B(a[0]), id + '.1'] }); gnd.push(id + '.2'); }
      if (kind === 'buzzer') { add(id, 'buzzer', 'Buzzer'); groups.push({ t: [B(a[0]), id + '.+'] }); gnd.push(id + '.-'); }
      if (kind === 'pot') { add(id, 'pot', 'Potentiometer'); v33.push(id + '.3'); groups.push({ t: [B(a[0]), id + '.W'] }); gnd.push(id + '.1'); }
      if (kind === 'ldr') { const [adc, rid] = a; add(id, 'ldr', 'Light sensor (LDR)'); add(rid, 'resistor', '10 kΩ resistor', { opts: { ohms: '10k' } }); v33.push(id + '.1'); groups.push({ t: [B(adc), id + '.2', rid + '.1'] }); gnd.push(rid + '.2'); }
      if (kind === 'rgb') { add(id, 'rgbled', 'RGB LED'); groups.push({ t: [B(a[0]), id + '.R'] }, { t: [B(a[1]), id + '.G'] }, { t: [B(a[2]), id + '.B'] }); gnd.push(id + '.GND'); }
      if (kind === 'pir') { add(id, 'pir', 'Motion sensor (PIR)'); v5.push(id + '.VCC'); groups.push({ t: [B(a[0]), id + '.OUT'] }); gnd.push(id + '.GND'); }
      if (kind === 'servo') { add(id, 'servo', 'Servo'); v5.push(id + '.V+'); groups.push({ t: [B(a[0]), id + '.SIG'] }); gnd.push(id + '.GND'); }
      if (kind === 'sonar') { add(id, 'hcsr04', 'Distance sensor'); v5.push(id + '.VCC'); groups.push({ t: [B(a[0]), id + '.TRIG'] }, { t: [B(a[1]), id + '.ECHO'] }); gnd.push(id + '.GND'); }
    }
    if (v33.length) groups.push({ t: [B('3V3'), ...v33] });
    if (v5.length) groups.push({ t: [B('5V'), ...v5] });
    if (gnd.length) groups.push({ t: [B('GND'), ...gnd] });
    const L = (term) => { const [o, p] = term.split('.'); if (o === P) return /^\d+$/.test(p) ? 'GPIO ' + p : p === '5V' && P === 'esp' ? 'VIN (5V)' : p; return lab[o].label + ' ' + (PIN_LABEL[lab[o].type]?.[p] || p); };
    const wiring = { groups: groups.map(({ t }) => {
      const names = t.map(L);
      const goal = t.length === 2 ? 'Wire ' + names[0] + ' to ' + names[1] + '.' : 'Wire ' + names.slice(1).join(', ') + ' to ' + names[0] + '.';
      const why = t[0] === B('GND') ? 'Current has to get back to the board through GND.' : t[0] === B('3V3') || t[0] === B('5V') ? 'This part needs power.' : t[0].startsWith(P + '.') ? 'The board talks to the part through a GPIO pin.' : 'These two legs must be joined.';
      return { terminals: t, goal, hint: [why, 'Connect ' + names.join(' and ') + '.', 'Tap ' + names[0] + ', then ' + names.slice(1).join('; then tap ' + names[0] + ' again and ') + '. Each tap pair makes one wire.'] };
    }) };
    const answer = groups.flatMap(({ t }) => t.slice(1).map((x) => [t[0], x]));
    return { parts, wiring, answer };
  };
}

const esp = course('esp'), pi = course('pi');
const H = (a, b, c) => [a, b, c];
const C = 'cpp', PY = 'py';

// ---- lessons. Each: id, title, idea (the one new thing), goal, blocks, lang, template with {{n}} blanks,
//      blanks [{answer, accept?, tip}], outputs, checks, hints for the main check.
const ESP = [
  { id: 'blink', title: 'Blink an LED', idea: 'pinMode, digitalWrite and delay', goal: 'Make the LED on GPIO 2 flash on and off.', blocks: [['led', 'led1', 'red', 2, 'r1']],
    template: '// Blink the LED on GPIO 2\nvoid setup() {\n  pinMode({{1}}, OUTPUT);   // which pin is the LED on?\n}\n\nvoid loop() {\n  digitalWrite(2, {{2}});   // HIGH = on\n  delay(500);\n  digitalWrite(2, LOW);     // LOW = off\n  delay({{3}});             // wait half a second (ms)\n}\n',
    blanks: [{ answer: '2', tip: 'the GPIO number' }, { answer: 'HIGH' }, { answer: '500' }], outputs: [2], checks: [{ type: 'blink', pin: 2, minMs: 200, maxMs: 2000 }],
    hints: { 'code:blink': H('The LED has to turn on and off.', 'digitalWrite(2, HIGH) turns it on.', '') , 'code:timing': H('The blink is too fast or slow.', 'Use a delay between 200 and 2000 ms.', '') } },
  { id: 'blink-fast', title: 'Blink faster', idea: 'changing delay values', goal: 'Make the LED on GPIO 4 blink fast: on and off every 0.1 s.', blocks: [['led', 'led1', 'green', 4, 'r1']],
    template: 'void setup() {\n  pinMode(4, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(4, HIGH);\n  delay({{1}});   // 100 ms on\n  digitalWrite(4, LOW);\n  delay({{2}});   // 100 ms off\n}\n',
    blanks: [{ answer: '100' }, { answer: '100' }], outputs: [4], checks: [{ type: 'blink', pin: 4, minMs: 50, maxMs: 200 }],
    hints: { 'code:timing': H('Smaller delays make a faster blink.', 'Each delay should be about 100 ms.', ''), 'code:blink': H('The LED must go on and off.', 'Keep both digitalWrite lines.', '') } },
  { id: 'two-leds', title: 'Flash two LEDs', idea: 'two outputs taking turns', goal: 'Red (GPIO 2) and green (GPIO 4) take turns.', blocks: [['led', 'ledR', 'red', 2, 'rR'], ['led', 'ledG', 'green', 4, 'rG']],
    template: 'void setup() {\n  pinMode(2, OUTPUT);\n  pinMode(4, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(2, HIGH);   // red on\n  digitalWrite(4, {{1}});  // green off\n  delay(500);\n  digitalWrite(2, LOW);    // red off\n  digitalWrite({{2}}, HIGH); // green on\n  delay(500);\n}\n',
    blanks: [{ answer: 'LOW' }, { answer: '4' }], outputs: [2, 4], checks: [{ type: 'sequence', pins: [2, 4], states: [[1, 0], [0, 1]] }],
    hints: { 'code:sequence-mix': H('Both LEDs are on together.', 'When red is on, green must be LOW.', ''), 'code:sequence-order': H('The LEDs don\'t take turns yet.', 'Turn GPIO 4 on in the second half.', '') } },
  { id: 'traffic', title: 'Traffic light', idea: 'a sequence of steps', goal: 'Green (27), then yellow (26), then red (25).', blocks: [['led', 'ledG', 'green', 27, 'rG'], ['led', 'ledY', 'yellow', 26, 'rY'], ['led', 'ledR', 'red', 25, 'rR']],
    template: 'void setup() {\n  pinMode(25, OUTPUT);\n  pinMode(26, OUTPUT);\n  pinMode({{1}}, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(27, HIGH);    // green\n  delay(2000);\n  digitalWrite(27, LOW);\n  digitalWrite({{2}}, HIGH); // yellow\n  delay(1000);\n  digitalWrite(26, LOW);\n  digitalWrite(25, {{3}});   // red\n  delay(2000);\n  digitalWrite(25, LOW);\n}\n',
    blanks: [{ answer: '27' }, { answer: '26' }, { answer: 'HIGH' }], outputs: [25, 26, 27], checks: [{ type: 'sequence', pins: [27, 26, 25], states: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }],
    hints: { 'code:sequence-order': H('The order or a light is wrong.', 'Green is 27, yellow 26, red 25.', ''), 'code:sequence-mix': H('Two lights are on at once.', 'Turn the last light LOW before the next.', '') } },
  { id: 'button', title: 'Button lights an LED', idea: 'reading an input with if/else', goal: 'The LED on GPIO 2 is on only while the button on GPIO 4 is held.', blocks: [['led', 'led1', 'green', 2, 'r1'], ['button', 'btn', 4]],
    template: 'void setup() {\n  pinMode(2, OUTPUT);\n  pinMode(4, {{1}});   // button with the built-in pull-up\n}\n\nvoid loop() {\n  if (digitalRead(4) == {{2}}) {   // a pressed button reads LOW\n    digitalWrite(2, HIGH);\n  } else {\n    digitalWrite(2, LOW);\n  }\n}\n',
    blanks: [{ answer: 'INPUT_PULLUP' }, { answer: 'LOW' }], outputs: [2],
    checks: [{ type: 'value', scn: { digital: { 4: { act: true } } }, at: 500, expect: { 2: 1 } }, { type: 'value', scn: { digital: { 4: { act: false } } }, at: 500, expect: { 2: 0 } }],
    hints: { 'code:case': H('The LED doesn\'t follow the button.', 'Use INPUT_PULLUP, and pressed means LOW.', '') } },
  { id: 'button-buzzer', title: 'Doorbell buzzer', idea: 'a buzzer is an output too', goal: 'The buzzer on GPIO 25 sounds while the button on GPIO 4 is held.', blocks: [['buzzer', 'bz', 25], ['button', 'btn', 4]],
    template: 'void setup() {\n  pinMode(25, {{1}});\n  pinMode(4, INPUT_PULLUP);\n}\n\nvoid loop() {\n  if (digitalRead(4) == LOW) {\n    digitalWrite({{2}}, HIGH);   // buzz\n  } else {\n    digitalWrite(25, LOW);\n  }\n}\n',
    blanks: [{ answer: 'OUTPUT' }, { answer: '25' }], outputs: [25],
    checks: [{ type: 'value', scn: { digital: { 4: { act: true } } }, at: 500, expect: { 25: 1 } }, { type: 'value', scn: { digital: { 4: { act: false } } }, at: 500, expect: { 25: 0 } }],
    hints: { 'code:case': H('The buzzer doesn\'t follow the button.', 'Write HIGH to the buzzer pin (25) when pressed.', '') } },
  { id: 'hello-serial', title: 'Say hello', idea: 'printing to the Serial Monitor', goal: 'Turn the LED on GPIO 2 on and print "Hello".', blocks: [['led', 'led1', 'blue', 2, 'r1']],
    template: 'void setup() {\n  Serial.{{1}}(115200);   // start the Serial Monitor\n  pinMode(2, OUTPUT);\n  digitalWrite(2, HIGH);\n  Serial.println("{{2}}");\n}\n\nvoid loop() {\n}\n',
    blanks: [{ answer: 'begin' }, { answer: 'Hello' }], outputs: [2], checks: [{ type: 'serial', re: 'hello' }, { type: 'value', at: 500, expect: { 2: 1 } }],
    hints: { 'code:serial': H('Nothing says Hello yet.', 'Put Hello inside the quotes.', '') } },
  { id: 'variables', title: 'Use variables', idea: 'naming numbers with variables', goal: 'Blink the LED on GPIO 4 every 300 ms using two variables.', blocks: [['led', 'led1', 'yellow', 4, 'r1']],
    template: 'int ledPin = {{1}};     // the LED\'s GPIO\nint waitMs = {{2}};     // 300 ms\n\nvoid setup() {\n  pinMode(ledPin, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(ledPin, HIGH);\n  delay(waitMs);\n  digitalWrite(ledPin, LOW);\n  delay(waitMs);\n}\n',
    blanks: [{ answer: '4' }, { answer: '300' }], outputs: [4], checks: [{ type: 'blink', pin: 4, minMs: 200, maxMs: 500 }],
    hints: { 'code:blink': H('The LED doesn\'t blink.', 'ledPin must be the GPIO you wired (4).', ''), 'code:timing': H('Wrong speed.', 'waitMs should be 300.', '') } },
  { id: 'for-loop', title: 'Blink 5 times', idea: 'a for loop that counts', goal: 'Blink the LED on GPIO 2 exactly 5 times, then stop.', blocks: [['led', 'led1', 'red', 2, 'r1']],
    template: 'void setup() {\n  pinMode(2, OUTPUT);\n  for (int i = 0; i < {{1}}; i++) {   // how many times?\n    digitalWrite(2, HIGH);\n    delay(300);\n    digitalWrite(2, {{2}});\n    delay(300);\n  }\n}\n\nvoid loop() {\n}\n',
    blanks: [{ answer: '5' }, { answer: 'LOW' }], outputs: [2], checks: [{ type: 'pulses', pin: 2, count: 5 }],
    hints: { 'code:pulses': H('The LED blinks the wrong number of times.', 'The loop runs while i < 5.', '') } },
  { id: 'toggle', title: 'Toggle with a button', idea: 'remembering state in a variable', goal: 'Each press of the button (GPIO 4) switches the LED (GPIO 2) on or off.', blocks: [['led', 'led1', 'green', 2, 'r1'], ['button', 'btn', 4]],
    template: 'bool ledOn = false;\nbool wasPressed = false;\n\nvoid setup() {\n  pinMode(2, OUTPUT);\n  pinMode(4, INPUT_PULLUP);\n}\n\nvoid loop() {\n  bool pressed = digitalRead(4) == LOW;\n  if (pressed && !wasPressed) {   // a new press\n    ledOn = {{1}};                // flip it\n    digitalWrite(2, ledOn ? HIGH : LOW);\n  }\n  wasPressed = {{2}};\n  delay(20);\n}\n',
    blanks: [{ answer: '!ledOn' }, { answer: 'pressed' }], outputs: [2],
    checks: [{ type: 'value', scn: { digital: { 4: { act: [[300, 450]] } } }, at: 900, expect: { 2: 1 } }, { type: 'value', scn: { digital: { 4: { act: [[300, 450], [1200, 1350]] } } }, at: 1800, expect: { 2: 0 } }],
    hints: { 'code:case': H('One press should switch the LED.', '!ledOn means "the opposite of ledOn".', '') } },
  { id: 'counter', title: 'Count presses', idea: 'adding to a counter', goal: 'Print how many times the button on GPIO 4 was pressed.', blocks: [['button', 'btn', 4]],
    template: 'int count = 0;\nbool wasPressed = false;\n\nvoid setup() {\n  Serial.begin(115200);\n  pinMode(4, INPUT_PULLUP);\n}\n\nvoid loop() {\n  bool pressed = digitalRead(4) == LOW;\n  if (pressed && !wasPressed) {\n    count = count + {{1}};\n    Serial.println({{2}});\n  }\n  wasPressed = pressed;\n  delay(20);\n}\n',
    blanks: [{ answer: '1' }, { answer: 'count' }], outputs: [],
    checks: [{ type: 'value', scn: { digital: { 4: { act: [[200, 300], [600, 700], [1000, 1100]] } } }, at: 1500, serialLast: 3 }],
    hints: { 'code:case': H('The count is wrong.', 'Add 1 each press and print count.', '') } },
  { id: 'fade', title: 'Fade an LED', idea: 'PWM brightness with analogWrite', goal: 'Fade the LED on GPIO 2 up and down.', blocks: [['led', 'led1', 'blue', 2, 'r1']],
    template: 'void setup() {\n}\n\nvoid loop() {\n  for (int b = 0; b <= 255; b += 5) {   // brighter\n    analogWrite({{1}}, b);\n    delay(10);\n  }\n  for (int b = 255; b >= 0; b -= 5) {   // dimmer\n    analogWrite(2, {{2}});\n    delay(10);\n  }\n}\n',
    blanks: [{ answer: '2' }, { answer: 'b' }], outputs: [2], checks: [{ type: 'pwm', pin: 2, levels: 10, fade: true }],
    hints: { 'code:pwm': H('The brightness doesn\'t change smoothly.', 'analogWrite(2, b) sets brightness 0 to 255.', ''), 'code:fade': H('It must go up AND down.', 'Use b in both loops.', '') } },
  { id: 'read-knob', title: 'Read a knob', idea: 'analogRead gives 0 to 4095', goal: 'Print the knob\'s value (potentiometer on GPIO 34).', blocks: [['pot', 'pot1', 34]],
    template: 'void setup() {\n  Serial.begin(115200);\n}\n\nvoid loop() {\n  int value = {{1}}(34);   // read the knob\n  Serial.println(value);\n  delay({{2}});            // 500 ms\n}\n',
    blanks: [{ answer: 'analogRead' }, { answer: '500' }], outputs: [], scn: { analog: { 34: 0.5 } }, checks: [{ type: 'serial', re: '(^|\\D)2048(\\D|$)' }],
    hints: { 'code:serial': H('The value isn\'t printed.', 'analogRead(34) reads the knob.', '') } },
  { id: 'dimmer', title: 'Knob dimmer', idea: 'map one range to another', goal: 'Turn the knob (GPIO 34) to set the LED (GPIO 2) brightness.', blocks: [['pot', 'pot1', 34], ['led', 'led1', 'yellow', 2, 'r1']],
    template: 'void setup() {\n}\n\nvoid loop() {\n  int value = analogRead(34);                      // 0 to 4095\n  int level = map(value, 0, 4095, 0, {{1}});  // to 0 to 255\n  analogWrite({{2}}, level);\n  delay(20);\n}\n',
    blanks: [{ answer: '255' }, { answer: '2' }], outputs: [2],
    checks: [{ type: 'value', scn: { analog: { 34: 0.1 } }, at: 500, expect: { 2: 0.1 } }, { type: 'value', scn: { analog: { 34: 0.9 } }, at: 500, expect: { 2: 0.9 } }],
    hints: { 'code:case': H('The LED doesn\'t follow the knob.', 'Map to 0..255 and write to GPIO 2.', '') } },
  { id: 'night-light', title: 'Night light', idea: 'compare a reading with a threshold', goal: 'The LED (GPIO 2) turns on when it\'s dark (light sensor on GPIO 35).', blocks: [['ldr', 'ldr1', 35, 'r10k'], ['led', 'led1', 'white', 2, 'r1']],
    template: 'void setup() {\n  pinMode(2, OUTPUT);\n}\n\nvoid loop() {\n  int light = analogRead(35);\n  if (light < {{1}}) {          // dark below 1500\n    digitalWrite(2, HIGH);\n  } else {\n    digitalWrite(2, {{2}});\n  }\n  delay(100);\n}\n',
    blanks: [{ answer: '1500' }, { answer: 'LOW' }], outputs: [2],
    checks: [{ type: 'value', scn: { analog: { 35: 0.1 } }, at: 500, expect: { 2: 1 } }, { type: 'value', scn: { analog: { 35: 0.8 } }, at: 500, expect: { 2: 0 } }],
    hints: { 'code:case': H('The light comes on at the wrong time.', 'On when light < 1500, otherwise LOW.', '') } },
  { id: 'rgb', title: 'RGB colours', idea: 'a function with parameters', goal: 'Show red, then green, then blue on the RGB LED (25, 26, 27).', blocks: [['rgb', 'rgb1', 25, 26, 27]],
    template: 'void setColor(int r, int g, int b) {\n  digitalWrite(25, r);\n  digitalWrite(26, g);\n  digitalWrite({{1}}, b);\n}\n\nvoid setup() {\n  pinMode(25, OUTPUT);\n  pinMode(26, OUTPUT);\n  pinMode(27, OUTPUT);\n}\n\nvoid loop() {\n  setColor(HIGH, LOW, LOW);  delay(1000);   // red\n  setColor(LOW, HIGH, LOW);  delay(1000);   // green\n  setColor({{2}}, {{3}}, HIGH); delay(1000); // blue\n}\n',
    blanks: [{ answer: '27' }, { answer: 'LOW' }, { answer: 'LOW' }], outputs: [25, 26, 27], checks: [{ type: 'rgb', pins: [25, 26, 27], colors: 3 }],
    hints: { 'code:rgb': H('You need 3 different colours.', 'Blue is LOW, LOW, HIGH.', '') } },
  { id: 'motion', title: 'Motion alarm', idea: 'a sensor that gives HIGH or LOW', goal: 'When the PIR (GPIO 27) sees motion, light the LED (2) and sound the buzzer (25).', blocks: [['pir', 'pir1', 27], ['led', 'led1', 'red', 2, 'r1'], ['buzzer', 'bz', 25]],
    template: 'void setup() {\n  pinMode(2, OUTPUT);\n  pinMode(25, OUTPUT);\n  pinMode(27, {{1}});   // the PIR is an input\n}\n\nvoid loop() {\n  int motion = digitalRead(27);\n  digitalWrite(2, motion);\n  digitalWrite({{2}}, motion);\n  delay(50);\n}\n',
    blanks: [{ answer: 'INPUT' }, { answer: '25' }], outputs: [2, 25],
    checks: [{ type: 'value', scn: { digital: { 27: { kind: 'high', act: true } } }, at: 500, expect: { 2: 1, 25: 1 } }, { type: 'value', scn: { digital: { 27: { kind: 'high', act: false } } }, at: 500, expect: { 2: 0, 25: 0 } }],
    hints: { 'code:case': H('The alarm doesn\'t follow the sensor.', 'Copy motion to GPIO 2 and GPIO 25.', '') } },
  { id: 'servo', title: 'Move a servo', idea: 'a servo turns to an angle', goal: 'Turn the servo (GPIO 13) to 0°, 90° and 180°.', blocks: [['servo', 'sv', 13]],
    template: '#include <ESP32Servo.h>\nServo arm;\n\nvoid setup() {\n  arm.{{1}}(13);   // connect the servo to GPIO 13\n}\n\nvoid loop() {\n  arm.write(0);    delay(1000);\n  arm.write({{2}});  delay(1000);   // the middle\n  arm.write(180);  delay(1000);\n}\n',
    blanks: [{ answer: 'attach' }, { answer: '90' }], outputs: [13], checks: [{ type: 'servo', pin: 13, at: [0, 0.5, 1] }],
    hints: { 'code:servo': H('The servo doesn\'t reach every angle.', 'The middle is 90.', '') } },
  { id: 'distance', title: 'Measure distance', idea: 'time an echo to get centimetres', goal: 'Print the distance from the sensor (TRIG 5, ECHO 18) in cm.', blocks: [['sonar', 'son', 5, 18]],
    template: 'void setup() {\n  Serial.begin(115200);\n  pinMode(5, OUTPUT);\n  pinMode(18, INPUT);\n}\n\nvoid loop() {\n  digitalWrite(5, HIGH);       // a 10 µs ping\n  delayMicroseconds(10);\n  digitalWrite(5, LOW);\n  long us = pulseIn({{1}}, HIGH);   // the echo pin\n  int cm = us / {{2}};               // 58 µs per cm\n  Serial.println(cm);\n  delay(500);\n}\n',
    blanks: [{ answer: '18' }, { answer: '58' }], outputs: [5], scn: { distance: 42 }, checks: [{ type: 'serial', re: '(^|\\D)42(\\D|$)' }],
    hints: { 'code:serial': H('The distance is wrong.', 'Read ECHO (18) and divide by 58.', '') } },
  { id: 'sos', title: 'SOS signal', idea: 'reuse code with your own function', goal: 'Beep SOS on the buzzer (GPIO 25): 3 short, 3 long, 3 short.', blocks: [['buzzer', 'bz', 25]],
    template: 'void beep(int ms) {\n  digitalWrite(25, HIGH);\n  delay(ms);\n  digitalWrite(25, LOW);\n  delay(200);\n}\n\nvoid setup() {\n  pinMode(25, OUTPUT);\n}\n\nvoid loop() {\n  for (int i = 0; i < 3; i++) beep({{1}});   // short: 200\n  for (int i = 0; i < 3; i++) beep({{2}});   // long: 600\n  for (int i = 0; i < 3; i++) beep(200);\n  delay(1500);\n}\n',
    blanks: [{ answer: '200' }, { answer: '600' }], outputs: [25], checks: [{ type: 'pulses', pin: 25, pattern: 'sos' }],
    hints: { 'code:sos': H('Long beeps must be much longer than short ones.', 'Short 200, long 600.', ''), 'code:pulses': H('Not enough beeps.', 'Each group has 3 beeps.', '') } },
];

const PI = [
  { id: 'pi-blink', title: 'Blink an LED', idea: 'gpiozero LED, on, off and sleep', goal: 'Flash the LED on GPIO 17.', blocks: [['led', 'led1', 'red', 17, 'r1']],
    template: 'from gpiozero import LED\nfrom time import sleep\n\nled = LED({{1}})      # the GPIO number\n\nwhile True:\n    led.{{2}}()       # turn it on\n    sleep(0.5)\n    led.off()\n    sleep({{3}})      # half a second\n',
    blanks: [{ answer: '17' }, { answer: 'on' }, { answer: '0.5' }], outputs: [17], checks: [{ type: 'blink', pin: 17, minMs: 200, maxMs: 2000 }],
    hints: { 'code:blink': H('The LED must go on and off.', 'led.on() turns it on.', ''), 'code:timing': H('Too fast or slow.', 'sleep(0.5) waits half a second.', '') } },
  { id: 'pi-blink-fast', title: 'Blink faster', idea: 'shorter sleeps', goal: 'Blink the LED on GPIO 27 every 0.1 s.', blocks: [['led', 'led1', 'green', 27, 'r1']],
    template: 'from gpiozero import LED\nfrom time import sleep\n\nled = LED(27)\n\nwhile True:\n    led.on()\n    sleep({{1}})   # 0.1 s\n    led.off()\n    sleep({{2}})\n',
    blanks: [{ answer: '0.1' }, { answer: '0.1' }], outputs: [27], checks: [{ type: 'blink', pin: 27, minMs: 50, maxMs: 200 }],
    hints: { 'code:timing': H('Smaller sleeps blink faster.', 'Use 0.1 in both.', ''), 'code:blink': H('It must turn on and off.', 'Keep both lines.', '') } },
  { id: 'pi-blink-builtin', title: 'Blink by itself', idea: 'led.blink() runs in the background', goal: 'Let the LED on GPIO 22 blink by itself: 1 s on, 1 s off.', blocks: [['led', 'led1', 'yellow', 22, 'r1']],
    template: 'from gpiozero import LED\nfrom signal import pause\n\nled = LED(22)\nled.blink({{1}}, {{2}})   # on time, off time (seconds)\npause()                   # keep the program running\n',
    blanks: [{ answer: '1' }, { answer: '1' }], outputs: [22], checks: [{ type: 'blink', pin: 22, minMs: 800, maxMs: 1200 }],
    hints: { 'code:timing': H('The timing is off.', 'Use 1 and 1.', ''), 'code:blink': H('It doesn\'t blink.', 'Call led.blink(1, 1).', '') } },
  { id: 'pi-two-leds', title: 'Flash two LEDs', idea: 'two LED objects', goal: 'Red (17) and green (27) take turns.', blocks: [['led', 'ledR', 'red', 17, 'rR'], ['led', 'ledG', 'green', 27, 'rG']],
    template: 'from gpiozero import LED\nfrom time import sleep\n\nred = LED(17)\ngreen = LED({{1}})\n\nwhile True:\n    red.on()\n    green.off()\n    sleep(0.5)\n    red.{{2}}()\n    green.on()\n    sleep(0.5)\n',
    blanks: [{ answer: '27' }, { answer: 'off' }], outputs: [17, 27], checks: [{ type: 'sequence', pins: [17, 27], states: [[1, 0], [0, 1]] }],
    hints: { 'code:sequence-mix': H('Both are on together.', 'Turn red off before green goes on.', ''), 'code:sequence-order': H('They don\'t take turns.', 'green is LED(27).', '') } },
  { id: 'pi-traffic', title: 'Traffic lights', idea: 'steps in order', goal: 'Green (17), then amber (27), then red (22).', blocks: [['led', 'ledG', 'green', 17, 'rG'], ['led', 'ledA', 'yellow', 27, 'rA'], ['led', 'ledR', 'red', 22, 'rR']],
    template: 'from gpiozero import LED\nfrom time import sleep\n\nred = LED(22)\namber = LED(27)\ngreen = LED({{1}})\n\nwhile True:\n    green.on()\n    sleep(2)\n    green.off()\n    amber.{{2}}()\n    sleep(1)\n    amber.off()\n    red.on()\n    sleep({{3}})   # 2 seconds\n    red.off()\n',
    blanks: [{ answer: '17' }, { answer: 'on' }, { answer: '2' }], outputs: [17, 22, 27], checks: [{ type: 'sequence', pins: [17, 27, 22], states: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }],
    hints: { 'code:sequence-order': H('Wrong order or a light missing.', 'Green is 17; amber.on() comes second.', ''), 'code:sequence-mix': H('Two lights are on.', 'Turn each light off before the next.', '') } },
  { id: 'pi-button', title: 'Button lights an LED', idea: 'if/else with button.is_pressed', goal: 'The LED (17) is on only while the button (GPIO 27) is held.', blocks: [['led', 'led1', 'green', 17, 'r1'], ['button', 'btn', 27]],
    template: 'from gpiozero import LED, Button\nfrom time import sleep\n\nled = LED(17)\nbutton = Button({{1}})\n\nwhile True:\n    if button.{{2}}:\n        led.on()\n    else:\n        led.off()\n    sleep(0.05)\n',
    blanks: [{ answer: '27' }, { answer: 'is_pressed' }], outputs: [17],
    checks: [{ type: 'value', scn: { digital: { 27: { act: true } } }, at: 500, expect: { 17: 1 } }, { type: 'value', scn: { digital: { 27: { act: false } } }, at: 500, expect: { 17: 0 } }],
    hints: { 'code:case': H('The LED doesn\'t follow the button.', 'button = Button(27), then check button.is_pressed.', '') } },
  { id: 'pi-events', title: 'Button events', idea: 'run code when something happens', goal: 'Use when_pressed and when_released to drive the LED (17) from the button (27).', blocks: [['led', 'led1', 'blue', 17, 'r1'], ['button', 'btn', 27]],
    template: 'from gpiozero import LED, Button\nfrom signal import pause\n\nled = LED(17)\nbutton = Button(27)\n\nbutton.when_pressed = led.{{1}}\nbutton.when_released = led.{{2}}\npause()\n',
    blanks: [{ answer: 'on' }, { answer: 'off' }], outputs: [17],
    checks: [{ type: 'value', scn: { digital: { 27: { act: [[200, 2000]] } } }, at: 1000, expect: { 17: 1 } }, { type: 'value', scn: { digital: { 27: { act: [[200, 600]] } } }, at: 1000, expect: { 17: 0 } }],
    hints: { 'code:case': H('The LED doesn\'t react.', 'Pressed → led.on, released → led.off (no brackets).', '') } },
  { id: 'pi-hello', title: 'Say hello', idea: 'print() shows text', goal: 'Turn the LED (17) on and print a hello message.', blocks: [['led', 'led1', 'white', 17, 'r1']],
    template: 'from gpiozero import LED\n\nled = LED(17)\nled.on()\n{{1}}("Hello from the Pi")\n',
    blanks: [{ answer: 'print' }], outputs: [17], checks: [{ type: 'serial', re: 'hello' }, { type: 'value', at: 300, expect: { 17: 1 }, ms: 600 }],
    hints: { 'code:serial': H('Nothing is printed.', 'Use print(...).', '') } },
  { id: 'pi-for-loop', title: 'Blink 5 times', idea: 'for i in range()', goal: 'Blink the LED (17) exactly 5 times.', blocks: [['led', 'led1', 'red', 17, 'r1']],
    template: 'from gpiozero import LED\nfrom time import sleep\n\nled = LED(17)\n\nfor i in range({{1}}):\n    led.on()\n    sleep(0.3)\n    led.{{2}}()\n    sleep(0.3)\n',
    blanks: [{ answer: '5' }, { answer: 'off' }], outputs: [17], checks: [{ type: 'pulses', pin: 17, count: 5 }],
    hints: { 'code:pulses': H('Wrong number of blinks.', 'range(5) counts 5 times.', '') } },
  { id: 'pi-toggle', title: 'Toggle with a button', idea: 'led.toggle()', goal: 'Each press of the button (27) switches the LED (17).', blocks: [['led', 'led1', 'green', 17, 'r1'], ['button', 'btn', 27]],
    template: 'from gpiozero import LED, Button\nfrom signal import pause\n\nled = LED(17)\nbutton = Button(27)\nbutton.when_pressed = led.{{1}}\n{{2}}()\n',
    blanks: [{ answer: 'toggle' }, { answer: 'pause' }], outputs: [17],
    checks: [{ type: 'value', scn: { digital: { 27: { act: [[300, 450]] } } }, at: 900, expect: { 17: 1 } }, { type: 'value', scn: { digital: { 27: { act: [[300, 450], [1200, 1350]] } } }, at: 1800, expect: { 17: 0 } }],
    hints: { 'code:case': H('A press should switch the LED.', 'Use led.toggle and keep running with pause().', '') } },
  { id: 'pi-counter', title: 'Count presses', idea: 'a function and a global counter', goal: 'Print how many times the button (27) was pressed.', blocks: [['button', 'btn', 27]],
    template: 'from gpiozero import Button\nfrom signal import pause\n\nbutton = Button(27)\ncount = 0\n\ndef pressed():\n    global count\n    count = count + {{1}}\n    print(count)\n\nbutton.when_pressed = {{2}}\npause()\n',
    blanks: [{ answer: '1' }, { answer: 'pressed' }], outputs: [],
    checks: [{ type: 'value', scn: { digital: { 27: { act: [[200, 300], [600, 700], [1000, 1100]] } } }, at: 1500, serialLast: 3 }],
    hints: { 'code:case': H('The count is wrong.', 'Add 1 and set when_pressed to your function name.', '') } },
  { id: 'pi-buzzer', title: 'Doorbell buzzer', idea: 'the Buzzer device', goal: 'Sound the buzzer (GPIO 18) while the button (27) is held.', blocks: [['buzzer', 'bz', 18], ['button', 'btn', 27]],
    template: 'from gpiozero import Buzzer, Button\nfrom signal import pause\n\nbuzzer = {{1}}(18)\nbutton = Button(27)\nbutton.when_pressed = buzzer.on\nbutton.when_released = buzzer.{{2}}\npause()\n',
    blanks: [{ answer: 'Buzzer' }, { answer: 'off' }], outputs: [18],
    checks: [{ type: 'value', scn: { digital: { 27: { act: [[200, 2000]] } } }, at: 1000, expect: { 18: 1 } }, { type: 'value', scn: { digital: { 27: { act: [[200, 600]] } } }, at: 1000, expect: { 18: 0 } }],
    hints: { 'code:case': H('The buzzer doesn\'t follow the button.', 'Released → buzzer.off.', '') } },
  { id: 'pi-fade', title: 'Fade an LED', idea: 'PWMLED value from 0 to 1', goal: 'Fade the LED on GPIO 18 up and down.', blocks: [['led', 'led1', 'blue', 18, 'r1']],
    template: 'from gpiozero import PWMLED\nfrom time import sleep\n\nled = PWMLED(18)\n\nwhile True:\n    for i in range(0, 21):\n        led.value = i / {{1}}     # 0.0 to 1.0\n        sleep(0.02)\n    for i in range(20, -1, -1):\n        led.{{2}} = i / 20\n        sleep(0.02)\n',
    blanks: [{ answer: '20' }, { answer: 'value' }], outputs: [18], checks: [{ type: 'pwm', pin: 18, levels: 10, fade: true }],
    hints: { 'code:pwm': H('The brightness doesn\'t change smoothly.', 'Divide i by 20 to get 0.0 to 1.0.', ''), 'code:fade': H('It must fade up and down.', 'Set led.value in both loops.', '') } },
  { id: 'pi-levels', title: 'Brightness levels', idea: 'a list of values', goal: 'Step the LED (18) through 3 brightness levels from a list.', blocks: [['led', 'led1', 'yellow', 18, 'r1']],
    template: 'from gpiozero import PWMLED\nfrom time import sleep\n\nled = PWMLED(18)\nlevels = [0.2, 0.5, {{1}}]   # last one is full brightness\n\nwhile True:\n    for level in {{2}}:\n        led.value = level\n        sleep(0.5)\n',
    blanks: [{ answer: '1', accept: ['1', '1.0'] }, { answer: 'levels' }], outputs: [18], checks: [{ type: 'pwm', pin: 18, levels: 2 }, { type: 'value', at: 1200, expect: { 18: 1 } }],
    hints: { 'code:pwm': H('The levels don\'t change.', 'Loop over the list called levels.', ''), 'code:case': H('The last level should be full.', 'Full brightness is 1.', '') } },
  { id: 'pi-rgb', title: 'RGB colours', idea: 'colours as (red, green, blue)', goal: 'Show red, green, then blue on the RGB LED (17, 27, 22).', blocks: [['rgb', 'rgb1', 17, 27, 22]],
    template: 'from gpiozero import RGBLED\nfrom time import sleep\n\nled = RGBLED(17, 27, {{1}})\n\nwhile True:\n    led.color = (1, 0, 0)   # red\n    sleep(1)\n    led.color = (0, 1, 0)   # green\n    sleep(1)\n    led.color = ({{2}}, {{3}}, 1)   # blue\n    sleep(1)\n',
    blanks: [{ answer: '22' }, { answer: '0' }, { answer: '0' }], outputs: [17, 22, 27], checks: [{ type: 'rgb', pins: [17, 27, 22], colors: 3 }],
    hints: { 'code:rgb': H('You need 3 colours.', 'Blue is (0, 0, 1).', '') } },
  { id: 'pi-motion', title: 'Motion light', idea: 'a MotionSensor (PIR)', goal: 'Light the LED (17) while the PIR (GPIO 4) sees motion.', blocks: [['pir', 'pir1', 4], ['led', 'led1', 'red', 17, 'r1']],
    template: 'from gpiozero import LED, MotionSensor\nfrom signal import pause\n\nled = LED(17)\npir = {{1}}(4)\npir.when_motion = led.on\npir.when_no_motion = led.{{2}}\npause()\n',
    blanks: [{ answer: 'MotionSensor' }, { answer: 'off' }], outputs: [17],
    checks: [{ type: 'value', scn: { digital: { 4: { kind: 'high', act: [[200, 2000]] } } }, at: 1000, expect: { 17: 1 } }, { type: 'value', scn: { digital: { 4: { kind: 'high', act: [[200, 600]] } } }, at: 1000, expect: { 17: 0 } }],
    hints: { 'code:case': H('The LED doesn\'t follow motion.', 'No motion → led.off.', '') } },
  { id: 'pi-alarm', title: 'Motion alarm', idea: 'waiting for an event', goal: 'Sound the buzzer (18) while the PIR (4) sees motion, using wait_for_motion.', blocks: [['pir', 'pir1', 4], ['buzzer', 'bz', 18]],
    template: 'from gpiozero import Buzzer, MotionSensor\n\nbuzzer = Buzzer(18)\npir = MotionSensor(4)\n\nwhile True:\n    pir.{{1}}()          # wait until motion\n    buzzer.on()\n    pir.wait_for_no_motion()\n    buzzer.{{2}}()\n',
    blanks: [{ answer: 'wait_for_motion' }, { answer: 'off' }], outputs: [18],
    checks: [{ type: 'value', scn: { digital: { 4: { kind: 'high', act: [[500, 1500]] } } }, at: 1000, expect: { 18: 1 } }, { type: 'value', scn: { digital: { 4: { kind: 'high', act: [[500, 1500]] } } }, at: 2000, expect: { 18: 0 } }],
    hints: { 'code:case': H('The alarm doesn\'t follow motion.', 'Wait for motion first, then switch off after.', '') } },
  { id: 'pi-servo', title: 'Move a servo', idea: 'Servo min, mid, max', goal: 'Move the servo (GPIO 17) to its min, middle and max.', blocks: [['servo', 'sv', 17]],
    template: 'from gpiozero import Servo\nfrom time import sleep\n\nservo = Servo({{1}})\n\nwhile True:\n    servo.min()\n    sleep(1)\n    servo.{{2}}()    # the middle\n    sleep(1)\n    servo.max()\n    sleep(1)\n',
    blanks: [{ answer: '17' }, { answer: 'mid' }], outputs: [17], checks: [{ type: 'servo', pin: 17, at: [0, 0.5, 1] }],
    hints: { 'code:servo': H('The servo misses a position.', 'servo.mid() is the middle.', '') } },
  { id: 'pi-distance', title: 'Measure distance', idea: 'DistanceSensor gives metres', goal: 'Print the distance (echo 24, trigger 23) in cm.', blocks: [['sonar', 'son', 23, 24]],
    template: 'from gpiozero import DistanceSensor\nfrom time import sleep\n\nsensor = DistanceSensor(24, 23)   # echo, trigger\n\nwhile True:\n    cm = sensor.distance * {{1}}    # metres to cm\n    print(round(cm), "cm")\n    sleep({{2}})\n',
    blanks: [{ answer: '100' }, { answer: '0.5' }], outputs: [23], scn: { distance: 42 }, checks: [{ type: 'serial', re: '(^|\\D)42 cm' }],
    hints: { 'code:serial': H('The distance is wrong.', '1 metre = 100 cm.', '') } },
  { id: 'pi-sos', title: 'SOS signal', idea: 'def your own function', goal: 'Beep SOS on the buzzer (18): 3 short, 3 long, 3 short.', blocks: [['buzzer', 'bz', 18]],
    template: 'from gpiozero import Buzzer\nfrom time import sleep\n\nbuzzer = Buzzer(18)\n\ndef beep(seconds):\n    buzzer.on()\n    sleep(seconds)\n    buzzer.off()\n    sleep(0.2)\n\nwhile True:\n    for i in range(3):\n        beep({{1}})    # short: 0.2\n    for i in range(3):\n        beep({{2}})    # long: 0.6\n    for i in range(3):\n        beep(0.2)\n    sleep(1.5)\n',
    blanks: [{ answer: '0.2' }, { answer: '0.6' }], outputs: [18], checks: [{ type: 'pulses', pin: 18, pattern: 'sos' }],
    hints: { 'code:sos': H('Long must be much longer than short.', 'Short 0.2, long 0.6.', ''), 'code:pulses': H('Not enough beeps.', 'Three beeps in each group.', '') } },
];

// ---- final tests: 5 small projects per board, minimal hints, links to the lessons behind them
const ESP_TEST = [
  { id: 't-blink', title: 'Project 1: Slow blink', lessons: ['blink', 'variables'], goal: 'Blink an LED on GPIO 4: 1 s on, 1 s off.', blocks: [['led', 'led1', 'red', 4, 'r1']],
    template: 'void setup() {\n  pinMode({{1}}, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(4, {{2}});\n  delay({{3}});\n  digitalWrite(4, LOW);\n  delay(1000);\n}\n',
    blanks: [{ answer: '4' }, { answer: 'HIGH' }, { answer: '1000' }], outputs: [4], checks: [{ type: 'blink', pin: 4, minMs: 800, maxMs: 1200 }] },
  { id: 't-doorbell', title: 'Project 2: Doorbell', lessons: ['button', 'button-buzzer'], goal: 'Buzzer on GPIO 25 sounds while the button on GPIO 4 is held.', blocks: [['buzzer', 'bz', 25], ['button', 'btn', 4]],
    template: 'void setup() {\n  pinMode(25, OUTPUT);\n  pinMode(4, {{1}});\n}\n\nvoid loop() {\n  if (digitalRead(4) == {{2}}) {\n    digitalWrite({{3}}, HIGH);\n  } else {\n    digitalWrite(25, LOW);\n  }\n}\n',
    blanks: [{ answer: 'INPUT_PULLUP' }, { answer: 'LOW' }, { answer: '25' }], outputs: [25],
    checks: [{ type: 'value', scn: { digital: { 4: { act: true } } }, at: 500, expect: { 25: 1 } }, { type: 'value', scn: { digital: { 4: { act: false } } }, at: 500, expect: { 25: 0 } }] },
  { id: 't-crossing', title: 'Project 3: Crossing light', lessons: ['two-leds', 'traffic'], goal: 'Green LED (GPIO 26) on for 2 s, then red LED (GPIO 25) on for 2 s, repeating.', blocks: [['led', 'ledG', 'green', 26, 'rG'], ['led', 'ledR', 'red', 25, 'rR']],
    template: 'void setup() {\n  pinMode(25, OUTPUT);\n  pinMode(26, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite({{1}}, HIGH);\n  delay(2000);\n  digitalWrite(26, LOW);\n  digitalWrite(25, {{2}});\n  delay(2000);\n  digitalWrite(25, {{3}});\n}\n',
    blanks: [{ answer: '26' }, { answer: 'HIGH' }, { answer: 'LOW' }], outputs: [25, 26], checks: [{ type: 'sequence', pins: [26, 25], states: [[1, 0], [0, 1]] }] },
  { id: 't-night', title: 'Project 4: Night light', lessons: ['read-knob', 'night-light'], goal: 'LED on GPIO 2 turns on when the light sensor on GPIO 35 reads below 1500.', blocks: [['ldr', 'ldr1', 35, 'r10k'], ['led', 'led1', 'white', 2, 'r1']],
    template: 'void setup() {\n  pinMode(2, OUTPUT);\n}\n\nvoid loop() {\n  int light = {{1}}(35);\n  if (light < 1500) {\n    digitalWrite(2, {{2}});\n  } else {\n    digitalWrite(2, {{3}});\n  }\n  delay(100);\n}\n',
    blanks: [{ answer: 'analogRead' }, { answer: 'HIGH' }, { answer: 'LOW' }], outputs: [2],
    checks: [{ type: 'value', scn: { analog: { 35: 0.1 } }, at: 500, expect: { 2: 1 } }, { type: 'value', scn: { analog: { 35: 0.8 } }, at: 500, expect: { 2: 0 } }] },
  { id: 't-alarm', title: 'Project 5: Motion buzzer', lessons: ['motion', 'button-buzzer'], goal: 'Buzzer on GPIO 25 sounds while the PIR on GPIO 27 sees motion.', blocks: [['pir', 'pir1', 27], ['buzzer', 'bz', 25]],
    template: 'void setup() {\n  pinMode(25, OUTPUT);\n  pinMode({{1}}, INPUT);\n}\n\nvoid loop() {\n  int motion = digitalRead(27);\n  digitalWrite({{2}}, motion);\n  delay(50);\n}\n',
    blanks: [{ answer: '27' }, { answer: '25' }], outputs: [25],
    checks: [{ type: 'value', scn: { digital: { 27: { kind: 'high', act: true } } }, at: 500, expect: { 25: 1 } }, { type: 'value', scn: { digital: { 27: { kind: 'high', act: false } } }, at: 500, expect: { 25: 0 } }] },
];
const PI_TEST = [
  { id: 'pt-blink', title: 'Project 1: Slow blink', lessons: ['pi-blink', 'pi-blink-fast'], goal: 'Blink the LED on GPIO 27: 1 s on, 1 s off.', blocks: [['led', 'led1', 'red', 27, 'r1']],
    template: 'from gpiozero import LED\nfrom time import sleep\n\nled = LED({{1}})\n\nwhile True:\n    led.on()\n    sleep({{2}})\n    led.{{3}}()\n    sleep(1)\n',
    blanks: [{ answer: '27' }, { answer: '1' }, { answer: 'off' }], outputs: [27], checks: [{ type: 'blink', pin: 27, minMs: 800, maxMs: 1200 }] },
  { id: 'pt-button', title: 'Project 2: Button light', lessons: ['pi-button', 'pi-events'], goal: 'The LED (17) follows the button (27) using events.', blocks: [['led', 'led1', 'green', 17, 'r1'], ['button', 'btn', 27]],
    template: 'from gpiozero import LED, Button\nfrom signal import pause\n\nled = LED(17)\nbutton = {{1}}(27)\nbutton.when_pressed = led.{{2}}\nbutton.when_released = led.{{3}}\npause()\n',
    blanks: [{ answer: 'Button' }, { answer: 'on' }, { answer: 'off' }], outputs: [17],
    checks: [{ type: 'value', scn: { digital: { 27: { act: [[200, 2000]] } } }, at: 1000, expect: { 17: 1 } }, { type: 'value', scn: { digital: { 27: { act: [[200, 600]] } } }, at: 1000, expect: { 17: 0 } }] },
  { id: 'pt-fade', title: 'Project 3: Breathing light', lessons: ['pi-fade', 'pi-for-loop'], goal: 'Fade the LED on GPIO 18 up and down.', blocks: [['led', 'led1', 'blue', 18, 'r1']],
    template: 'from gpiozero import PWMLED\nfrom time import sleep\n\nled = {{1}}(18)\n\nwhile True:\n    for i in range(0, 11):\n        led.value = i / 10\n        sleep(0.05)\n    for i in range(10, -1, -1):\n        led.value = i / {{2}}\n        sleep(0.05)\n',
    blanks: [{ answer: 'PWMLED' }, { answer: '10' }], outputs: [18], checks: [{ type: 'pwm', pin: 18, levels: 5, fade: true }] },
  { id: 'pt-alarm', title: 'Project 4: Motion buzzer', lessons: ['pi-motion', 'pi-buzzer'], goal: 'The buzzer (18) sounds while the PIR (4) sees motion.', blocks: [['pir', 'pir1', 4], ['buzzer', 'bz', 18]],
    template: 'from gpiozero import Buzzer, MotionSensor\nfrom signal import pause\n\nbuzzer = Buzzer({{1}})\npir = MotionSensor(4)\npir.when_motion = buzzer.{{2}}\npir.when_no_motion = buzzer.off\npause()\n',
    blanks: [{ answer: '18' }, { answer: 'on' }], outputs: [18],
    checks: [{ type: 'value', scn: { digital: { 4: { kind: 'high', act: [[200, 2000]] } } }, at: 1000, expect: { 18: 1 } }, { type: 'value', scn: { digital: { 4: { kind: 'high', act: [[200, 600]] } } }, at: 1000, expect: { 18: 0 } }] },
  { id: 'pt-distance', title: 'Project 5: Distance readout', lessons: ['pi-distance', 'pi-hello'], goal: 'Print the distance (echo 24, trigger 23) in cm.', blocks: [['sonar', 'son', 23, 24]],
    template: 'from gpiozero import DistanceSensor\nfrom time import sleep\n\nsensor = {{1}}(24, 23)\n\nwhile True:\n    print(round(sensor.distance * {{2}}), "cm")\n    sleep(0.5)\n',
    blanks: [{ answer: 'DistanceSensor' }, { answer: '100' }], outputs: [23], scn: { distance: 42 }, checks: [{ type: 'serial', re: '(^|\\D)42 cm' }] },
];

function finish(list, build, lang, board, isTest) {
  const answers = {};
  const out = list.map((L, i) => {
    const { parts, wiring, answer } = build(L.blocks);
    answers[L.id] = { wires: answer, values: L.blanks.map((b) => b.answer) };
    const hints = {};
    for (const [k, v] of Object.entries(L.hints || {})) hints[k] = isTest ? [v[0]] : [v[0], v[1], 'Look at the blanks again.'];
    if (isTest) for (const g of wiring.groups) g.hint = [g.hint[0]];
    const level = isTest ? 'Final test' : i < 7 ? 'Beginner 1' : i < 14 ? 'Beginner 2' : 'Beginner 3';
    const steps = [...parts.map((p) => 'Place the ' + p.label + '.'), ...wiring.groups.map((g) => g.goal), 'Fill in the blanks in the code.', 'Press Check.'];
    return { id: L.id, n: i + 1, board, level, title: L.title, idea: L.idea, intro: L.goal, goal: L.goal, xp: isTest ? 0 : 50 + 10 * Math.floor(i / 7) * 5, lessons: L.lessons, parts, wiring, steps,
      code: { lang, template: L.template, blanks: L.blanks, outputs: L.outputs, checks: L.checks, scn: L.scn },
      codeGoal: isTest ? 'Fill in the blanks.' : 'Fill in the blanks: ' + L.idea + '.', hints };
  });
  return { out, answers };
}

const e = finish(ESP, esp, C, 'esp32'), et = finish(ESP_TEST, esp, C, 'esp32', true);
const p = finish(PI, pi, PY, 'pi5'), pt = finish(PI_TEST, pi, PY, 'pi5', true);
const meta = (board, name, lessons, test) => ({ board, name, lang: board === 'esp32' ? 'Arduino C' : 'Python', passMark: 0.8, lessons, finalTest: test });
const W = new URL('../welcome/learn/', import.meta.url);
fs.writeFileSync(new URL('lessons-esp32.json', W), JSON.stringify(meta('esp32', 'ESP32', e.out, et.out), null, 1));
fs.writeFileSync(new URL('lessons-pi5.json', W), JSON.stringify(meta('pi5', 'Raspberry Pi 5', p.out, pt.out), null, 1));
fs.writeFileSync(new URL('../tests/learn-answers.json', import.meta.url), JSON.stringify({ ...e.answers, ...et.answers, ...p.answers, ...pt.answers }, null, 1));
console.log('esp32', e.out.length, '+', et.out.length, ' pi5', p.out.length, '+', pt.out.length);
