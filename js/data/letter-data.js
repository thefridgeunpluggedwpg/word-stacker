/**
 * File: js/data/letter-data.js
 * Owner: Core
 * Purpose: Letter distribution (count in bag) and point values per standard English Scrabble.
 * Depends on: none
 * Used by: tile-bag.js, scoring.js, rack-view.js
 */

const LETTER_DATA = {
  A: { count: 9,  value: 1 },
  B: { count: 2,  value: 3 },
  C: { count: 2,  value: 3 },
  D: { count: 4,  value: 2 },
  E: { count: 12, value: 1 },
  F: { count: 2,  value: 4 },
  G: { count: 3,  value: 2 },
  H: { count: 2,  value: 4 },
  I: { count: 9,  value: 1 },
  J: { count: 1,  value: 8 },
  K: { count: 1,  value: 5 },
  L: { count: 4,  value: 1 },
  M: { count: 2,  value: 3 },
  N: { count: 6,  value: 1 },
  O: { count: 8,  value: 1 },
  P: { count: 2,  value: 3 },
  Q: { count: 1,  value: 10 },
  R: { count: 6,  value: 1 },
  S: { count: 4,  value: 1 },
  T: { count: 6,  value: 1 },
  U: { count: 4,  value: 1 },
  V: { count: 2,  value: 4 },
  W: { count: 2,  value: 4 },
  X: { count: 1,  value: 8 },
  Y: { count: 2,  value: 4 },
  Z: { count: 1,  value: 10 },
  _: { count: 2,  value: 0 }  // blank tiles
};

function getLetterValue(letter) {
  if (!letter) return 0;
  const upper = letter.toUpperCase();
  return LETTER_DATA[upper] ? LETTER_DATA[upper].value : 0;
}
