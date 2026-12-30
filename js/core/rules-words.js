/**
 * File: js/core/rules-words.js
 * Owner: Core
 * Purpose: Collect all words formed by a pending placement — main word along direction + perpendicular cross-words.
 * Depends on: state.js, board-data.js
 * Used by: rules.js, scoring.js
 */

/**
 * After pending placement (flat or stack), find:
 *  - The main word (along the placement direction, if any).
 *  - Every perpendicular word that has >=2 letters at any pending cell.
 * Returns array of { word, cells, isMain, originalWord? }.
 * cells = [{ row, col, letter, fromPending, underneath }]
 * For stack mode: originalWord = word as it read BEFORE the stack was placed (for "must differ" check).
 */
function collectWords(pending, mode, dir) {
  const words = [];

  // Determine main direction. Single tile = prefer horizontal then vertical if >=2 letters.
  if (dir === 'horizontal' || dir === 'single') {
    const anchor = pending[0];
    const w = scanLine(anchor.row, anchor.col, 'horizontal', pending, mode);
    if (w && w.cells.length >= 2 && w.cells.some(c => c.fromPending)) {
      w.isMain = dir === 'horizontal';
      words.push(w);
    }
  }
  if (dir === 'vertical' || dir === 'single') {
    const anchor = pending[0];
    const w = scanLine(anchor.row, anchor.col, 'vertical', pending, mode);
    if (w && w.cells.length >= 2 && w.cells.some(c => c.fromPending)) {
      w.isMain = dir === 'vertical' || (dir === 'single' && !words.some(x => x.isMain));
      words.push(w);
    }
  }

  // Perpendicular cross-words — one per pending tile, if it forms >=2 letters perpendicular to main
  const crossDir = (dir === 'horizontal') ? 'vertical' : 'horizontal';
  if (dir !== 'single') {
    for (const p of pending) {
      const w = scanLine(p.row, p.col, crossDir, pending, mode);
      if (w && w.cells.length >= 2 && !words.some(existing => sameWord(existing, w))) {
        w.isMain = false;
        words.push(w);
      }
    }
  }

  // Mark main explicitly if not set
  if (words.length > 0 && !words.some(w => w.isMain)) {
    words[0].isMain = true;
  }

  return words;
}

/**
 * Walk left/up from (row,col) to find word start, then walk right/down building the word.
 * Returns { word: string, cells: [...] } or null if only 1 cell.
 */
function scanLine(row, col, direction, pending, mode) {
  const [dr, dc] = direction === 'horizontal' ? [0, 1] : [1, 0];

  // Walk backward
  let r = row, c = col;
  while (true) {
    const pr = r - dr, pc = c - dc;
    if (pr < 0 || pc < 0) break;
    if (!cellHasLetter(pr, pc, pending)) break;
    r = pr; c = pc;
  }

  // Walk forward building the word
  const cells = [];
  let word = '';
  let originalWord = '';
  while (r < BOARD_SIZE && c < BOARD_SIZE && cellHasLetter(r, c, pending)) {
    const pendingHere = pending.find(p => p.row === r && p.col === c);
    const topTile = getTopTile(r, c);

    let letter, fromPending, underneath;
    if (pendingHere) {
      letter = pendingHere.letter;
      fromPending = true;
      underneath = topTile ? topTile.letter : null;
    } else {
      letter = topTile.letter;
      fromPending = false;
      underneath = null;
    }

    word += letter;
    // Original word = what's on the board ignoring pending overrides
    originalWord += topTile ? topTile.letter : (pendingHere ? '?' : '');

    cells.push({ row: r, col: c, letter, fromPending, underneath });
    r += dr; c += dc;
  }

  if (cells.length < 2) return null;
  return { word, cells, originalWord };
}

function cellHasLetter(row, col, pending) {
  if (pending.some(p => p.row === row && p.col === col)) return true;
  return !isEmptyCell(row, col);
}

function sameWord(a, b) {
  if (a.cells.length !== b.cells.length) return false;
  for (let i = 0; i < a.cells.length; i++) {
    if (a.cells[i].row !== b.cells[i].row) return false;
    if (a.cells[i].col !== b.cells[i].col) return false;
  }
  return true;
}
