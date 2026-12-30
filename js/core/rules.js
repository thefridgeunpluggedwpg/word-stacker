/**
 * File: js/core/rules.js
 * Owner: Core
 * Purpose: Validate a pending turn — geometry (line, one direction), connectivity, word validity (flat and stack modes).
 * Depends on: state.js, board-data.js, dictionary.js
 * Used by: turn-controller.js, ai-player.js
 */

/**
 * Effective letter at a cell given the board + pending placements.
 * In FLAT mode: pending covers empty cells.
 * In STACK mode: pending overrides top-of-stack.
 */
function effectiveLetterAt(row, col, pending, mode) {
  for (const p of pending) {
    if (p.row === row && p.col === col) return p.letter;
  }
  const top = getTopTile(row, col);
  return top ? top.letter : null;
}

/**
 * Main validation. Returns { ok: bool, reason: string, words: [{ word, cells, isMain }] }.
 * cells: [{ row, col, letter, fromPending, underneath }]
 */
function validatePending(pending, mode) {
  if (!pending || pending.length === 0) {
    return { ok: false, reason: 'No tiles placed' };
  }

  // 1. Geometric — one direction
  const geo = checkGeometry(pending);
  if (!geo.ok) return geo;
  const dir = geo.dir;

  // 2. Per-tile checks — stacks must change the letter. Mixed modes allowed.
  let hasStack = false;
  for (const p of pending) {
    if (!isEmptyCell(p.row, p.col)) {
      hasStack = true;
      const top = getTopTile(p.row, p.col);
      if (top.letter === p.letter) {
        return { ok: false, reason: 'Stacked tile must change the letter' };
      }
    }
  }

  // 3. First-move check — first move is all-flat (empty board, no stacks possible anyway)
  if (STATE.isFirstMove) {
    const hitsCenter = pending.some(p => isCenter(p.row, p.col));
    if (!hitsCenter) {
      return { ok: false, reason: 'First move must cross the center star' };
    }
  }

  // 4. Collect all words formed
  const words = collectWords(pending, mode, dir);
  if (words.length === 0) {
    return { ok: false, reason: 'No word formed' };
  }

  // 5. Connectivity — only enforce for pure-flat plays. Any stacked tile guarantees connection.
  if (!hasStack && !STATE.isFirstMove) {
    const touches = pending.some(p => hasAdjacentTile(p.row, p.col, pending));
    if (!touches) {
      return { ok: false, reason: 'Must connect to existing tiles' };
    }
  }

  // 6. If any stacking happened, the main word must differ from what was there before.
  if (hasStack) {
    const mainWord = words.find(w => w.isMain);
    if (mainWord && mainWord.originalWord && mainWord.word === mainWord.originalWord) {
      return { ok: false, reason: 'Stack must form a different word' };
    }
  }

  // 7. All words must be valid
  const invalid = words.filter(w => !isValidWord(w.word));
  if (invalid.length > 0) {
    return { ok: false, reason: 'Not a word: ' + invalid.map(w => w.word).join(', ') };
  }

  return { ok: true, words, dir, hasStack };
}

function checkGeometry(pending) {
  if (pending.length === 1) {
    return { ok: true, dir: 'single' };
  }
  const rows = new Set(pending.map(p => p.row));
  const cols = new Set(pending.map(p => p.col));
  if (rows.size === 1) return { ok: true, dir: 'horizontal' };
  if (cols.size === 1) return { ok: true, dir: 'vertical' };
  return { ok: false, reason: 'Tiles must be in one line' };
}

function hasAdjacentTile(row, col, pending) {
  const dirs = [[-1,0],[1,0],[0,-1],[0,1]];
  for (const [dr, dc] of dirs) {
    const nr = row + dr, nc = col + dc;
    if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
    if (!isEmptyCell(nr, nc)) {
      const inPending = pending.some(p => p.row === nr && p.col === nc);
      if (!inPending) return true;
    }
  }
  return false;
}
