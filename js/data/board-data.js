/**
 * File: js/data/board-data.js
 * Owner: Core
 * Purpose: 15x15 board dimensions and premium-square layout (TW, DW, TL, DL).
 * Depends on: none
 * Used by: scoring.js, board-view.js, rules.js
 */

const BOARD_SIZE = 15;
const CENTER = 7;

// Premium square types
const PREMIUM = {
  NONE: 0,
  DL: 1,  // double letter
  TL: 2,  // triple letter
  DW: 3,  // double word
  TW: 4   // triple word
};

// Standard Scrabble premium layout (row, col)
const PREMIUM_LAYOUT = (() => {
  const grid = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    grid.push(new Array(BOARD_SIZE).fill(PREMIUM.NONE));
  }
  // Triple word — corners, midpoints of edges
  const tw = [[0,0],[0,7],[0,14],[7,0],[7,14],[14,0],[14,7],[14,14]];
  tw.forEach(([r,c]) => grid[r][c] = PREMIUM.TW);
  // Double word — diagonals
  const dw = [
    [1,1],[2,2],[3,3],[4,4],[10,10],[11,11],[12,12],[13,13],
    [1,13],[2,12],[3,11],[4,10],[10,4],[11,3],[12,2],[13,1],
    [7,7]  // center
  ];
  dw.forEach(([r,c]) => grid[r][c] = PREMIUM.DW);
  // Triple letter
  const tl = [
    [1,5],[1,9],[5,1],[5,5],[5,9],[5,13],
    [9,1],[9,5],[9,9],[9,13],[13,5],[13,9]
  ];
  tl.forEach(([r,c]) => grid[r][c] = PREMIUM.TL);
  // Double letter
  const dl = [
    [0,3],[0,11],[2,6],[2,8],[3,0],[3,7],[3,14],
    [6,2],[6,6],[6,8],[6,12],
    [7,3],[7,11],
    [8,2],[8,6],[8,8],[8,12],
    [11,0],[11,7],[11,14],[12,6],[12,8],[14,3],[14,11]
  ];
  dl.forEach(([r,c]) => grid[r][c] = PREMIUM.DL);
  return grid;
})();

function getPremium(row, col) {
  if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return PREMIUM.NONE;
  return PREMIUM_LAYOUT[row][col];
}

function isCenter(row, col) {
  return row === CENTER && col === CENTER;
}
