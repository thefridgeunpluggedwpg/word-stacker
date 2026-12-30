/**
 * File: js/core/haptics.js
 * Owner: Core
 * Purpose: Wrapper around navigator.vibrate with options-driven on/off toggle.
 * Depends on: storage.js
 * Used by: turn-controller.js, input.js, options-ui.js
 */

const HAPTICS = {
  enabled: true
};

function initHaptics() {
  const opts = loadOptions();
  HAPTICS.enabled = !!opts.vibrate;
}

function setVibrateEnabled(on) {
  HAPTICS.enabled = !!on;
}

function vibrate(pattern) {
  if (!HAPTICS.enabled) return;
  if (!navigator.vibrate) return;
  try { navigator.vibrate(pattern); } catch(e) {}
}

const HAPTIC_PATTERNS = {
  tap: 10,
  place: 20,
  stack: [20, 40, 30],
  valid: [30, 50, 50],
  invalid: [80, 30, 80],
  turn: 15,
  bingo: [50, 40, 50, 40, 100]
};

function haptic(kind) {
  const p = HAPTIC_PATTERNS[kind];
  if (p !== undefined) vibrate(p);
}
