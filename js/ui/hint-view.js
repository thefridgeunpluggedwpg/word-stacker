/**
 * File: js/ui/hint-view.js
 * Owner: Frontend
 * Purpose: Hint popup. When user taps the ? button, find 3-5 valid words they could play
 *          with their current rack and show them (word + score, no placement location).
 * Depends on: ai-player.js (reuses candidate search), state.js, screens.js
 * Used by: boot.js (init), screens.js (close-hint action)
 */

function showHintPopup() {
  if (STATE.phase !== 'playing') return;
  if (STATE.players[STATE.currentPlayer].isAI) return;

  const list = document.getElementById('hint-list');
  const subtitle = document.getElementById('hint-subtitle');
  if (!list) return;
  list.innerHTML = '';

  // Reuse AI candidate search — it already finds all valid moves from the current rack
  const candidates = findCandidateMovesForHint(STATE.currentPlayer);

  if (candidates.length === 0) {
    subtitle.textContent = 'No valid words found — try swapping tiles';
    const empty = document.createElement('div');
    empty.className = 'hint-empty';
    empty.textContent = '(none)';
    list.appendChild(empty);
  } else {
    subtitle.textContent = 'Words you could play';

    // First, dedup by word text — same word at different positions shows once.
    // Use the full word formed, not just the placed letters.
    const seen = new Map();  // word → best candidate (highest score)
    for (const c of candidates) {
      const word = c.word;
      if (!word) continue;
      if (word.length < 3) continue;  // Hide trivial 2-letter hints
      const existing = seen.get(word);
      if (!existing || c.score > existing.score) {
        seen.set(word, { word, score: c.score, len: word.length });
      }
    }

    // Sort: prefer longer words first, then by score within length groups.
    const unique = Array.from(seen.values());
    unique.sort((a, b) => {
      if (b.len !== a.len) return b.len - a.len;
      return b.score - a.score;
    });

    // Take a mix: top 3 longest, then top 3 by raw score (deduped against the longest set)
    const longest = unique.slice(0, 3);
    const longestSet = new Set(longest.map(u => u.word));
    const byScore = unique
      .filter(u => !longestSet.has(u.word))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    const display = [...longest, ...byScore].slice(0, 6);

    if (display.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'hint-empty';
      empty.textContent = 'Only 2-letter words available — try swapping';
      list.appendChild(empty);
    } else {
      display.forEach(u => {
        const row = document.createElement('div');
        row.className = 'hint-item';
        const w = document.createElement('span');
        w.className = 'hint-word';
        w.textContent = u.word;
        const s = document.createElement('span');
        s.className = 'hint-score';
        s.textContent = u.score + ' pts';
        row.appendChild(w);
        row.appendChild(s);
        list.appendChild(row);
      });
    }
  }

  showScreen('screen-hint');
}

function closeHintPopup() {
  hideAllScreens();
}

/**
 * Simplified version of findBestAIMove — returns all valid candidates without picking one.
 */
function findCandidateMovesForHint(playerIdx) {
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
          const scoreResult = scorePlay(result.words, candidate.pending, 'flat');
          // Pick the longest word formed as the "main" word for this candidate
          const mainWord = result.words
            .map(w => w.word)
            .reduce((longest, w) => w.length > longest.length ? w : longest, '');
          candidates.push({
            pending: candidate.pending,
            word: mainWord,
            score: scoreResult.total
          });
        }
      }
    }
  }
  return candidates;
}

function initHintButton() {
  const btn = document.getElementById('btn-hint');
  if (btn) btn.addEventListener('click', showHintPopup);
}
