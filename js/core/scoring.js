/**
 * File: js/core/scoring.js
 * Owner: Core
 * Purpose: Score a validated play — sum letters with premium squares, apply word multipliers, 50pt bingo bonus.
 *          CRITICAL: In stack mode, premium squares under the stacked tiles RE-ACTIVATE (full combo recount).
 * Depends on: state.js, board-data.js, letter-data.js
 * Used by: turn-controller.js
 */

const BINGO_BONUS = 50;

/**
 * Score all words formed by the pending placement.
 * @param {Array} words - from collectWords
 * @param {Array} pending - pending placements for this turn
 * @param {string} mode - 'flat' or 'stack'
 * @returns {Object} { total, breakdown: [{ word, letterTotal, wordMultiplier, subtotal }], bingo }
 */
function scorePlay(words, pending, mode) {
  const breakdown = [];
  let total = 0;

  for (const w of words) {
    let letterTotal = 0;
    let wordMultiplier = 1;

    for (const cell of w.cells) {
      const baseValue = getLetterValue(cell.letter);
      let letterValue = baseValue;

      // Handle blanks: blank tiles in pending score 0
      const pendingHere = pending.find(p => p.row === cell.row && p.col === cell.col);
      if (pendingHere && pendingHere.blank) letterValue = 0;

      // Premium squares apply ONLY to tiles placed this turn.
      // STACK MODE KEY RULE: even if there's a tile underneath, the stacked tile
      // re-activates the premium square (full combo recount).
      if (cell.fromPending) {
        const prem = getPremium(cell.row, cell.col);
        if (prem === PREMIUM.DL) letterValue *= 2;
        else if (prem === PREMIUM.TL) letterValue *= 3;
        else if (prem === PREMIUM.DW) wordMultiplier *= 2;
        else if (prem === PREMIUM.TW) wordMultiplier *= 3;
      }
      letterTotal += letterValue;
    }

    const subtotal = letterTotal * wordMultiplier;
    breakdown.push({ word: w.word, letterTotal, wordMultiplier, subtotal });
    total += subtotal;
  }

  // Bingo: using all 7 rack tiles in a single turn (flat mode, standard Scrabble rule)
  let bingo = false;
  if (mode === 'flat' && pending.length === 7) {
    total += BINGO_BONUS;
    bingo = true;
  }

  return { total, breakdown, bingo };
}

/**
 * Commit the pending placement to the board. Stack mode pushes onto stack;
 * flat mode places on empty cell.
 */
function commitPending(pending, mode, playerIdx) {
  for (const p of pending) {
    STATE.board[p.row][p.col].push({
      letter: p.letter,
      value: p.value,
      blank: p.blank,
      placedBy: playerIdx
    });
  }
}
