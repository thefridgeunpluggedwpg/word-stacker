/**
 * File: js/core/turn-ai-end.js
 * Owner: Core
 * Purpose: AI turn execution + end-of-game detection and final scoring.
 * Depends on: state.js, ai-player.js, board-view.js, camera-rig.js, screens.js, hud-view.js, audio
 * Used by: turn-controller.js (runAITurn called from nextTurn; checkEndGame called after submitPlay)
 */

function runAITurn() {
  if (STATE.phase !== 'playing') return;
  const best = findBestAIMove(STATE.currentPlayer);
  if (!best) {
    // Can't find a move. Prefer swapping tiles over passing — gives AI new letters to
    // try next turn instead of just stalling the game.
    if (!bagIsEmpty()) {
      performAISwap();
      return;
    }
    // Bag empty, nothing else to do — pass
    showToast(STATE.players[STATE.currentPlayer].name + ' passed');
    STATE.consecutivePasses++;
    if (STATE.consecutivePasses >= STATE.numPlayers * 2) { endGame(); return; }
    setTimeout(nextTurn, 800);
    return;
  }

  STATE.pending = best.pending;
  STATE.placementMode = best.mode;
  best.pending.forEach(p => showGhostAt(p.row, p.col, p.letter, p.blank));
  setCameraMode('tablesideLeft', 0.9);
  setTimeout(() => {
    submitPlay();
  }, 700);
}

/**
 * AI swap: return all rack tiles to bag, draw new ones, end turn. Costs the turn but
 * gives AI a better hand than hitting pass again next round.
 */
function performAISwap() {
  const playerIdx = STATE.currentPlayer;
  const player = STATE.players[playerIdx];
  const returned = player.rack.slice();
  player.rack = [];
  returnTilesToBag(returned);
  refillRack(playerIdx);

  STATE.consecutivePasses = 0;  // swap is an action, not a pass
  showToast(player.name + ' swapped tiles');
  shakeBag();
  renderRack();
  renderHUD();
  setTimeout(nextTurn, 900);
}

function checkEndGame() {
  // Bag-empty ending — standard mode or target modes that actually used all tiles
  const anyEmpty = STATE.players.some(p => p.rack.length === 0);
  if (bagIsEmpty() && anyEmpty) {
    finalizeScoresWithRackPenalty();
    renderHUD();
    handlePostRoundResolution();
    return true;
  }

  // Target-score modes: enter "final round" when any player crosses the target
  if (STATE.targetScore > 0 && STATE.finalRoundStartedBy < 0 && !STATE.suddenDeathActive) {
    const crosser = STATE.players.findIndex(p => p.score >= STATE.targetScore);
    if (crosser >= 0) {
      STATE.finalRoundStartedBy = crosser;
      showToast('Final round! Target reached by ' + STATE.players[crosser].name);
      playSfx('bingo');
    }
  }

  return false;
}

function checkFinalRoundComplete() {
  if (STATE.finalRoundStartedBy < 0) return false;
  if (STATE.suddenDeathActive) return false;  // SD has its own flow
  const nextWouldBe = STATE.currentPlayer;
  const roundEndsAt = (STATE.finalRoundStartedBy + 1) % STATE.numPlayers;
  if (nextWouldBe === roundEndsAt) {
    renderHUD();
    handlePostRoundResolution();
    return true;
  }
  return false;
}

function finalizeScoresWithRackPenalty() {
  const remain = STATE.players.map(p =>
    p.rack.reduce((s, t) => s + (t.blank ? 0 : t.value), 0)
  );
  STATE.players.forEach((p, i) => { p.score -= remain[i]; });
  const emptyIdx = STATE.players.findIndex(p => p.rack.length === 0);
  if (emptyIdx >= 0) {
    const bonus = remain.reduce((s, r, i) => i === emptyIdx ? s : s + r, 0);
    STATE.players[emptyIdx].score += bonus;
  }
}

function endGame() {
  STATE.phase = 'gameover';
  hideHUD();
  stopMusic();
  showGameOverScreen();
}
