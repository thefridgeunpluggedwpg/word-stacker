/**
 * File: js/core/ai-player.js
 * Owner: Core
 * Purpose: Greedy AI move finder — searches flat placements, picks highest-scoring valid move.
 *          Skips stack mode for v1 (too combinatorial); falls back to pass or exchange.
 * Depends on: state.js, board-data.js, rules.js, rules-words.js, scoring.js, tile-bag.js, dictionary.js
 * Used by: turn-controller.js
 */

const AI_MAX_WORD_LEN = 7;
const AI_MAX_CANDIDATES = 1200;

/**
 * Find a move for the AI at the given difficulty.
 * 'easy'   — picks from low-scoring valid moves (prefers shorter words, ignores bonuses)
 * 'medium' — picks from middle-scoring moves (no max, no min, middle 50%)
 * 'hard'   — picks the highest-scoring valid move (original behavior)
 * Returns { pending, mode, score } or null if no move.
 */
function findBestAIMove(playerIdx, difficulty) {
  const diff = difficulty || STATE.aiDifficulty || 'hard';
  const rack = STATE.players[playerIdx].rack.slice();
  const anchors = findAnchors();

  const candidates = [];
  let tried = 0;

  for (const anchor of anchors) {
    if (tried > AI_MAX_CANDIDATES) break;
    for (const dir of ['horizontal', 'vertical']) {
      const [dr, dc] = dir === 'horizontal' ? [0, 1] : [1, 0];
      for (let len = 2; len <= AI_MAX_WORD_LEN; len++) {
        for (let offset = 0; offset < len; offset++) {
          const startR = anchor.row - dr * offset;
          const startC = anchor.col - dc * offset;
          if (startR < 0 || startC < 0) continue;
          const endR = startR + dr * (len - 1);
          const endC = startC + dc * (len - 1);
          if (endR >= BOARD_SIZE || endC >= BOARD_SIZE) continue;

          tried++;
          if (tried > AI_MAX_CANDIDATES) break;

          const candidate = tryBuildPlacement(startR, startC, dr, dc, len, rack);
          if (!candidate) continue;

          const result = validatePending(candidate.pending, 'flat');
          if (!result.ok) continue;

          // Easy/Medium AI: reject candidates whose formed words are in the casual blocklist
          if (diff !== 'hard') {
            const anyBlocked = result.words.some(w => !aiWordAllowed(w.word, diff));
            if (anyBlocked) continue;
          }

          const scoreResult = scorePlay(result.words, candidate.pending, 'flat');
          candidates.push({
            pending: candidate.pending,
            mode: 'flat',
            score: scoreResult.total,
            wordLen: candidate.pending.length
          });
        }
      }
    }
  }

  if (candidates.length === 0) return null;
  return pickAIMoveByDifficulty(candidates, diff);
}

/**
 * Given a list of valid candidate moves sorted by score, pick one based on difficulty.
 */
function pickAIMoveByDifficulty(candidates, diff) {
  candidates.sort((a, b) => a.score - b.score);  // ascending

  if (diff === 'hard') {
    // Pick highest score
    return candidates[candidates.length - 1];
  }

  if (diff === 'easy') {
    // Pick from the bottom half, preferring shorter words (so grandma builds 2-3 letter words)
    const bottomHalf = candidates.slice(0, Math.max(1, Math.floor(candidates.length * 0.4)));
    // Among those, prefer shorter words
    bottomHalf.sort((a, b) => a.wordLen - b.wordLen);
    const shortest = bottomHalf.slice(0, Math.max(1, Math.floor(bottomHalf.length * 0.5)));
    return shortest[Math.floor(Math.random() * shortest.length)];
  }

  // Medium: pick from middle 40-70% band — not obviously optimal, but not dumb either
  const low = Math.floor(candidates.length * 0.4);
  const high = Math.floor(candidates.length * 0.7);
  const mid = candidates.slice(low, Math.max(low + 1, high));
  return mid[Math.floor(Math.random() * mid.length)];
}

/**
 * Anchor squares: empty cells adjacent to existing tiles (or center on first move).
 */
function findAnchors() {
  const anchors = [];
  if (STATE.isFirstMove) {
    anchors.push({ row: CENTER, col: CENTER });
    return anchors;
  }
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!isEmptyCell(r, c)) continue;
      const adj = [[-1,0],[1,0],[0,-1],[0,1]];
      for (const [dr, dc] of adj) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
        if (!isEmptyCell(nr, nc)) {
          anchors.push({ row: r, col: c });
          break;
        }
      }
    }
  }
  return anchors;
}

/**
 * Try to build a placement starting at (startR, startC) extending len cells in (dr, dc).
 * Uses rack tiles for empty cells, accepts existing tiles in-line (they don't consume rack).
 */
function tryBuildPlacement(startR, startC, dr, dc, len, rack) {
  const pending = [];
  const usedRack = new Set();
  let placedAny = false;

  for (let i = 0; i < len; i++) {
    const r = startR + dr * i;
    const c = startC + dc * i;

    if (!isEmptyCell(r, c)) {
      // Existing tile on board — use its letter, no rack consumption
      continue;
    }

    // Need a rack letter
    let chosenIdx = -1;
    for (let j = 0; j < rack.length; j++) {
      if (usedRack.has(j)) continue;
      if (rack[j].blank) {
        // Pick a sensible letter for blank — try most common first
        chosenIdx = j;
        break;
      }
    }
    if (chosenIdx === -1) {
      for (let j = 0; j < rack.length; j++) {
        if (usedRack.has(j)) continue;
        chosenIdx = j;
        break;
      }
    }
    if (chosenIdx === -1) return null;

    const tile = rack[chosenIdx];
    let letter = tile.letter;
    // If blank, try each letter of alphabet — but for speed, just try 'E' then 'S' then 'A'
    if (tile.blank) letter = 'E';

    pending.push({
      rackIdx: chosenIdx,
      row: r,
      col: c,
      letter,
      value: tile.value,
      blank: tile.blank
    });
    usedRack.add(chosenIdx);
    placedAny = true;
  }

  if (!placedAny) return null;
  return { pending };
}
