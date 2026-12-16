// Plain-English notes for each line of a lesson's code ("Show the code").
const C = [
  [/^\s*$/, ''], [/^\s*\/\/\s*(.*)/, (m) => 'A comment for people: ' + m[1]], [/^\s*#\s*(.*)/, (m) => 'A comment for people: ' + m[1]],
  [/#include\s*<(.+)>/, (m) => 'Load the ' + m[1] + ' library.'],
  [/^\s*Servo\s+(\w+)/, (m) => 'Make a servo called ' + m[1] + '.'],
  [/void setup\(\)/, 'setup() runs once when the board starts.'], [/void loop\(\)/, 'loop() runs again and again, forever.'],
  [/void (\w+)\((.*)\)/, (m) => 'Make your own function ' + m[1] + (m[2] ? ' that takes ' + m[2] : '') + '.'],
  [/pinMode\((\w+),\s*(\w+)\)/, (m) => 'Set pin ' + m[1] + ' as ' + (m[2] === 'OUTPUT' ? 'an output (it sends power out).' : m[2] === 'INPUT_PULLUP' ? 'an input with the built-in pull-up (reads HIGH until pressed).' : 'an input (it reads a signal).')],
  [/digitalWrite\((\w+),\s*(\w+)\)/, (m) => 'Set pin ' + m[1] + ' to ' + (m[2] === 'HIGH' ? 'HIGH: on.' : m[2] === 'LOW' ? 'LOW: off.' : m[2] + '.')],
  [/analogWrite\((\w+),\s*(\w+)\)/, (m) => 'Set pin ' + m[1] + ' to brightness ' + m[2] + ' (0 to 255).'],
  [/digitalRead\((\w+)\)/, (m) => 'Read pin ' + m[1] + ': HIGH or LOW.'], [/analogRead\((\w+)\)/, (m) => 'Read pin ' + m[1] + ' as a number from 0 to 4095.'],
  [/delayMicroseconds\((\w+)\)/, (m) => 'Wait ' + m[1] + ' microseconds.'], [/delay\((\w+)\)/, (m) => 'Wait ' + m[1] + ' milliseconds (1000 = 1 second).'],
  [/Serial\.begin/, 'Start the Serial Monitor so the board can print text.'], [/Serial\.println\((.*)\)/, (m) => 'Print ' + m[1] + ' on a new line.'],
  [/pulseIn\((\w+)/, (m) => 'Time how long the echo on pin ' + m[1] + ' lasts.'], [/map\(/, 'Scale the number from one range to another.'],
  [/\.attach\((\w+)\)/, (m) => 'Connect the servo to pin ' + m[1] + '.'], [/\.write\((\w+)\)/, (m) => 'Turn the servo to ' + m[1] + ' degrees.'],
  [/for \(int (\w+) = (\w+); \w+ (<|<=|>=) ([\w.]+);/, (m) => 'Repeat, counting ' + m[1] + ' from ' + m[2] + ' while ' + m[1] + ' ' + m[3] + ' ' + m[4] + '.'],
  [/^\s*if \((.*)\)/, (m) => 'If ' + m[1] + ', do the next part.'], [/^\s*\}?\s*else/, 'Otherwise, do this part.'],
  [/^\s*(?:bool|int|long)\s+(\w+)\s*=\s*(.+);/, (m) => 'Make a variable ' + m[1] + ' that holds ' + m[2] + '.'],
  [/^\s*(\w+)\s*=\s*(.+);/, (m) => 'Store ' + m[2] + ' in ' + m[1] + '.'], [/^\s*(\w+)\((.*)\);/, (m) => 'Run ' + m[1] + '(' + m[2] + ').'],
  [/^\s*\}\s*$/, 'End of this block.'],
];
const PY = [
  [/^\s*$/, ''], [/^\s*#\s*(.*)/, (m) => 'A comment for people: ' + m[1]],
  [/^from gpiozero import (.+)/, (m) => 'Load ' + m[1] + ' from gpiozero, the Pi\'s parts library.'], [/^from time import sleep/, 'Load sleep, to wait.'],
  [/^from signal import pause/, 'Load pause, to keep the program running.'], [/^(\w+) = (LED|PWMLED|Buzzer|Button|MotionSensor|Servo|RGBLED|DistanceSensor)\((.*)\)/, (m) => 'Make a ' + m[2] + ' called ' + m[1] + ' on GPIO ' + m[3] + '.'],
  [/^while True:/, 'Repeat the indented lines forever.'], [/^\s*for (\w+) in range\((.*)\):/, (m) => 'Repeat the indented lines, counting ' + m[1] + ' through range(' + m[2] + ').'],
  [/^\s*for (\w+) in (\w+):/, (m) => 'For each ' + m[1] + ' in ' + m[2] + ', run the indented lines.'],
  [/^\s*def (\w+)\((.*)\):/, (m) => 'Make your own function ' + m[1] + (m[2] ? ' that takes ' + m[2] : '') + '.'], [/^\s*global (\w+)/, (m) => 'Use the ' + m[1] + ' made outside the function.'],
  [/^\s*if (.*):/, (m) => 'If ' + m[1] + ', run the indented lines.'], [/^\s*else:/, 'Otherwise, run these lines.'],
  [/\.(on|off|toggle)\(\)/, (m) => 'Turn it ' + (m[1] === 'toggle' ? 'the other way (on↔off).' : m[1] + '.')], [/\.blink\((.*)\)/, (m) => 'Blink by itself: ' + m[1] + ' seconds on/off.'],
  [/sleep\((.*)\)/, (m) => 'Wait ' + m[1] + ' seconds.'], [/^\s*pause\(\)/, 'Wait here forever, so the events keep working.'], [/print\((.*)\)/, (m) => 'Show ' + m[1] + ' as text.'],
  [/\.when_(\w+) = (.+)/, (m) => 'When it is ' + m[1].replace(/_/g, ' ') + ', run ' + m[2] + '.'], [/\.wait_for_(\w+)\(\)/, (m) => 'Wait until ' + m[1].replace(/_/g, ' ') + '.'],
  [/\.value = (.+)/, (m) => 'Set the brightness to ' + m[1] + ' (0.0 to 1.0).'], [/\.color = (.+)/, (m) => 'Set the colour to ' + m[1] + ' (red, green, blue).'],
  [/\.(min|mid|max)\(\)/, (m) => 'Move the servo to its ' + { min: 'lowest', mid: 'middle', max: 'highest' }[m[1]] + ' position.'],
  [/^\s*(\w+) = (.+)/, (m) => 'Store ' + m[2] + ' in ' + m[1] + '.'], [/^\s*(\w+)\((.*)\)/, (m) => 'Run ' + m[1] + '(' + m[2] + ').'],
];
export function explainLine(line, lang) {
  const code = line.replace(lang === 'py' ? /\s+#.*$/ : /\s*\/\/.*$/, (c) => (line.trim().startsWith(lang === 'py' ? '#' : '//') ? c : ''));
  const comment = (line.match(lang === 'py' ? /\s#\s*(.*)$/ : /\/\/\s*(.*)$/) || [])[1];
  for (const [re, t] of lang === 'py' ? PY : C) { const m = code.match(re); if (m) { const s = typeof t === 'function' ? t(m) : t; return s + (comment && !/^\s*(\/\/|#)/.test(line) ? ' (' + comment + ')' : ''); } }
  return comment || 'Part of the program.';
}
