/**
 * File: js/core/sudden-death.js
 * Owner: Core
 * Purpose: Sudden Death tiebreaker. After Final Round ends with a tie at the top,
 *          only tied players play one turn each. Scores are cumulative. Repeats until
 *          one player has a strict high score.
 * Depends on: state.js, hud-view, audio, screens
 * Used by: turn-ai-end.js (called instead of endGame when tied), turn-controller.js (nextTurn path)
 */

/**
 * Called when Final Round ends OR an SD round ends. Determines:
 *  - if there's a unique top score → game over
 *  - if there's a tie at the top → start (or continue) sudden death with those players
 */
function handlePostRoundResolution() {
  const tiedSeats = findTopTiedSeats();
  if (tiedSeats.length <= 1) {
    // Clear winner
    STATE.suddenDeathActive = false;
    endGame();
    return true;  // game over
  }

  // Tie at the top — enter or continue Sudden Death with just these seats
  STATE.suddenDeathActive = true;
  STATE.eligibleSeats = new Set(tiedSeats);

  // The SD round starts with the lowest-indexed tied seat — deterministic
  const firstSeat = Math.min(...tiedSeats);
  STATE.sdRoundStartSeat = firstSeat;
  STATE.currentPlayer = firstSeat;

  showToast('Sudden Death — ' + tiedSeats.map(i => STATE.players[i].name).join(' & ') + ' tied!');
  playSfx('bingo');
  haptic('bingo');

  // Start the SD round directly for the first tied player
  STATE.phase = 'playing';
  renderRack();
  renderHUD();

  if (STATE.players[firstSeat].isAI) {
    setTimeout(runAITurn, 900);
  }
  return false;  // game continues
}

function findTopTiedSeats() {
  const max = Math.max(...STATE.players.map(p => p.score));
  const tied = [];
  STATE.players.forEach((p, i) => { if (p.score === max) tied.push(i); });
  return tied;
}

/**
 * In Sudden Death, advance to the next eligible seat (skipping non-tied players).
 * If we've looped back to sdRoundStartSeat, the SD round is complete — resolve again.
 * Returns true if the round completed and resolution was triggered.
 */
function advanceSuddenDeath() {
  if (!STATE.suddenDeathActive) return false;
  // Find next eligible seat after currentPlayer
  let next = (STATE.currentPlayer + 1) % STATE.numPlayers;
  let safety = 0;
  while (!STATE.eligibleSeats.has(next) && safety < STATE.numPlayers + 1) {
    next = (next + 1) % STATE.numPlayers;
    safety++;
  }
  STATE.currentPlayer = next;

  // If we've wrapped back to the round start seat, the round is complete — re-evaluate
  if (next === STATE.sdRoundStartSeat) {
    renderHUD();
    handlePostRoundResolution();
    return true;
  }

  // Continue SD — set up this seat's turn
  const rackEl = document.getElementById('rack');
  const p = STATE.players[next];
  if (rackEl && !p.isAI) {
    rackEl.dataset.fingerprint = p.rack.map(t => t ? (t.blank ? '_' : t.letter) : '.').join(',');
  }
  playSfx('turn');
  haptic('turn');

  if (p.isAI) {
    STATE.phase = 'playing';
    renderRack();
    renderHUD();
    setTimeout(runAITurn, 900);
  } else {
    // If this player has no tiles to play, auto-pass
    if (p.rack.length === 0) {
      showToast(p.name + ' has no tiles — auto-pass');
      setTimeout(() => { if (typeof nextTurn === 'function') nextTurn(); }, 800);
      return false;
    }
    const humanCount = STATE.players.filter(pl => !pl.isAI && STATE.eligibleSeats.has(STATE.players.indexOf(pl))).length;
    if (humanCount > 1) {
      STATE.phase = 'handoff';
      const handoffTitle = document.getElementById('handoff-name');
      if (handoffTitle) handoffTitle.textContent = p.name + "'s turn (SD)";
      renderHUD();
      showScreen('screen-handoff');
    } else {
      STATE.phase = 'playing';
      renderRack();
      renderHUD();
    }
  }
  return false;
}
