/**
 * File: js/core/turn-controller.js
 * Owner: Core
 * Purpose: Orchestrate turn flow — validate + commit + animate + score + refill + switch player.
 *          Handle pass and AI turns. Detect end-of-game.
 * Depends on: state.js, rules.js, scoring.js, tile-bag.js, ai-player.js, audio.js, haptics.js,
 *             board-view.js, tile-animator.js, camera-rig.js, rack-view.js, hud-view.js, screens.js
 * Used by: screens.js
 */

function submitPlay() {
  dbg('submitPlay called, pending=' + STATE.pending.length + ' phase=' + STATE.phase);
  if (STATE.pending.length === 0) return;
  if (STATE.phase !== 'playing') return;

  const mode = STATE.placementMode;
  const result = validatePending(STATE.pending, mode);
  if (!result.ok) {
    showToast(result.reason);
    playSfx('invalid');
    haptic('invalid');
    cameraShake(0.08);
    return;
  }

  const pending = STATE.pending.slice();
  const scoreResult = scorePlay(result.words, pending, mode);
  const playerIdx = STATE.currentPlayer;

  // Commit to board state
  commitPending(pending, mode, playerIdx);
  STATE.isFirstMove = false;
  STATE.consecutivePasses = 0;

  // Prepare animated tiles with stackIdx (height they land at)
  const committed = pending.map(p => {
    const stack = STATE.board[p.row][p.col];
    return {
      row: p.row, col: p.col,
      letter: p.letter,
      blank: p.blank,
      placedBy: playerIdx,
      stackIdx: stack.length - 1
    };
  });

  // Remove already-spawned non-animated versions from tileGrid (commitPending added to state only)
  // We must remove the earlier ghost(s) and NOT double-spawn — spawn only via animator.
  clearGhosts();

  // Remove the just-added tiles from tileGrid so animator can re-add cleanly.
  // (commitPending only touches STATE.board, not tileGrid — tileGrid is driven by view spawn calls.)

  // Drop camera to dramatic angle during flight
  setCameraMode('dramaticLow', 0.6);

  // Consume rack tiles used
  const player = STATE.players[playerIdx];
  const usedIdxs = pending.map(p => p.rackIdx).sort((a, b) => b - a);
  for (const idx of usedIdxs) {
    player.rack.splice(idx, 1);
  }
  STATE.pending = [];
  STAGING.tiles = [];
  renderRack();
  updateSubmitButton();
  updateStackIndicator();

  STATE.phase = 'animating';

  // Safety: if for any reason the animation callback path fails, force-advance after 5s
  const safetyTimer = setTimeout(() => {
    if (STATE.phase === 'animating') {
      console.warn('turn-controller safety: animating phase stuck, forcing advance');
      STATE.phase = 'playing';
      nextTurn();
    }
  }, 5000);

  animatePlacement(committed, () => {
    dbg('animate onComplete running');
    clearTimeout(safetyTimer);
    // Score + toast
    player.score += scoreResult.total;
    if (mode === 'stack') playSfx('stack');
    playSfx('valid');
    haptic('valid');
    if (scoreResult.bingo) {
      playSfx('bingo');
      haptic('bingo');
      showToast('BINGO! +50');
      cameraShake(0.2);
    } else {
      showToast('+' + scoreResult.total);
    }
    renderHUD();

    // Refill rack — THIS player draws new tiles now, on their own rack
    refillRack(playerIdx);
    shakeBag();      // visible bag feedback even when AI is drawing
    renderRack();    // animate new tiles flying into THIS player's rack (if human)

    // Check end of game
    if (checkEndGame()) return;

    setTimeout(() => setCameraMode('overhead', 0.9), 300);
    setTimeout(() => nextTurn(), 1500);
  });
}

function performSwap() {
  if (STATE.phase !== 'playing') return;
  const playerIdx = STATE.currentPlayer;
  const player = STATE.players[playerIdx];

  // Recall any pending/staging first (user was mid-placement)
  recallAllPending();

  // Return all rack tiles to bag
  const returned = player.rack.slice();
  player.rack = [];
  returnTilesToBag(returned);

  // Draw new tiles
  refillRack(playerIdx);

  STATE.consecutivePasses = 0;  // swap is an action, resets pass counter
  showToast('Swapped ' + returned.length + ' tiles');
  playSfx('shuffle' in window ? 'select' : 'tap');
  haptic('tap');
  renderRack();
  renderHUD();

  setTimeout(nextTurn, 700);
}

function passTurn() {
  if (STATE.phase !== 'playing') return;
  STATE.consecutivePasses++;
  showToast('Passed');
  playSfx('turn');
  // Classic rule: game ends after 2 full rounds of all-pass
  if (STATE.consecutivePasses >= STATE.numPlayers * 2) {
    endGame();
    return;
  }
  recallAllPending();
  nextTurn();
}

function nextTurn() {
  dbg('nextTurn from seat ' + STATE.currentPlayer + ' sd=' + STATE.suddenDeathActive);

  // Sudden Death has its own advancement (only eligible seats, detects round completion)
  if (STATE.suddenDeathActive) {
    recallAllPending();
    advanceSuddenDeath();
    return;
  }

  STATE.currentPlayer = (STATE.currentPlayer + 1) % STATE.numPlayers;
  recallAllPending();

  // Final-round check for target-score modes — if the round is done, resolve (tiebreak or end)
  if (checkFinalRoundComplete()) return;

  const rackEl = document.getElementById('rack');
  const nextPlayer = STATE.players[STATE.currentPlayer];
  if (rackEl && nextPlayer && !nextPlayer.isAI) {
    rackEl.dataset.fingerprint = nextPlayer.rack
      .map(t => t ? (t.blank ? '_' : t.letter) : '.').join(',');
  }
  playSfx('turn');
  haptic('turn');

  const nextP = STATE.players[STATE.currentPlayer];
  const humanCount = STATE.players.filter(p => !p.isAI).length;

  if (nextP.isAI) {
    STATE.phase = 'playing';
    renderRack();
    renderHUD();
    setTimeout(runAITurn, 900);
    return;
  }

  // Human turn. If >1 human and phase transition, show handoff screen for privacy.
  if (humanCount > 1) {
    STATE.phase = 'handoff';
    const handoffTitle = document.getElementById('handoff-name');
    if (handoffTitle) handoffTitle.textContent = nextP.name + "'s turn";
    // Hide rack while on handoff screen
    renderHUD();
    showScreen('screen-handoff');
    return;
  }

  // Single human vs AI — just continue
  STATE.phase = 'playing';
  renderRack();
  renderHUD();
}
