/**
 * File: js/ui/input.js
 * Owner: Frontend
 * Purpose: Word-first input flow. Stage tiles from rack into staging strip (reorderable),
 *          then tap a board cell to place the whole word in the chosen direction.
 *          Auto-collapses drawer on cell-select for full board view.
 * Depends on: state.js, board-view.js, camera-rig.js, audio.js, haptics.js, rack-view.js
 * Used by: boot.js
 */

const INPUT = {
  selectedRackIdx: null  // for non-first-move direct rack->board flow
};

const STAGING = {
  tiles: []  // only used on first move (board empty)
};

function initInput() {
  // Canvas input flows through input-gestures.js which forwards taps to onCanvasPointer.

  document.addEventListener('click', (e) => {
    if (e.target.closest('button')) {
      resumeAudio();
      playSfx('tap');
      haptic('tap');
    }
  });
}

/**
 * Rack tile tap. Behavior depends on game phase:
 *  - First move: stages the tile (goes into STAGING, visible in staging strip)
 *  - Subsequent moves: selects the tile for direct rack->board placement
 *  - If already placed pending: tapping rack tile recalls that placement
 */
function stageTileFromRack(rackIdx) {
  const player = STATE.players[STATE.currentPlayer];
  const tile = player.rack[rackIdx];
  if (!tile) return;

  // If this rack tile is already placed as pending, recall it
  const pendingFromThis = STATE.pending.find(p => p.rackIdx === rackIdx);
  if (pendingFromThis) {
    clearGhostAt(pendingFromThis.row, pendingFromThis.col);
    const i = STATE.pending.indexOf(pendingFromThis);
    STATE.pending.splice(i, 1);
    if (STATE.pending.length === 0) STATE.placementMode = 'flat';
    INPUT.selectedRackIdx = null;
    playSfx('tap');
    haptic('tap');
    updateStackIndicator();
    updateSubmitButton();
    renderRack();
    return;
  }

  // First move: stage it (goes to staging strip)
  if (STATE.isFirstMove) {
    if (STAGING.tiles.some(t => t.rackIdx === rackIdx)) return;
    if (tile.blank) {
      showBlankPicker((letter) => {
        STAGING.tiles.push({ letter, value: 0, blank: true, rackIdx });
        playSfx('select'); haptic('tap');
        renderRack(); updateSubmitButton();
      });
      return;
    }
    STAGING.tiles.push({
      letter: tile.letter, value: tile.value, blank: false, rackIdx
    });
    playSfx('select');
    haptic('tap');
    renderRack();
    updateSubmitButton();
    return;
  }

  // Subsequent moves: toggle-select this tile. Next board tap places it.
  if (INPUT.selectedRackIdx === rackIdx) INPUT.selectedRackIdx = null;
  else INPUT.selectedRackIdx = rackIdx;
  playSfx('select');
  haptic('tap');
  renderRack();
}

function unstageTile(stageIdx) {
  // Only meaningful on first move. Recall pending that used this stage idx.
  const pIdx = STATE.pending.findIndex(p => p._stageIdx === stageIdx);
  if (pIdx >= 0) {
    const p = STATE.pending[pIdx];
    clearGhostAt(p.row, p.col);
    STATE.pending.splice(pIdx, 1);
  }

  STAGING.tiles.splice(stageIdx, 1);

  STATE.pending.forEach(p => {
    if (p._stageIdx !== undefined && p._stageIdx > stageIdx) p._stageIdx--;
  });

  if (STATE.pending.length === 0) STATE.placementMode = 'flat';

  playSfx('tap');
  haptic('tap');
  renderRack();
  updateSubmitButton();
  updateStackIndicator();
}

function onCanvasPointer(e) {
  if (STATE.phase !== 'playing') return;
  if (STATE.players[STATE.currentPlayer].isAI) return;
  resumeAudio();

  const rect = WORLD.canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  const hit = raycastCell(x, y);
  if (!hit) return;

  // First move: stage-then-place-whole-word flow
  if (STATE.isFirstMove) {
    if (STAGING.tiles.length === 0) {
      showToast('Tap rack tiles first to build a word');
      return;
    }
    placeWordAt(hit.row, hit.col, DRAWER.direction);
    return;
  }

  // Subsequent moves: direct rack→board. Must have a rack tile selected.
  // Tapping a cell that already has a pending tile = recall it.
  const existingIdx = STATE.pending.findIndex(p => p.row === hit.row && p.col === hit.col);
  if (existingIdx >= 0) {
    const p = STATE.pending[existingIdx];
    STATE.pending.splice(existingIdx, 1);
    clearGhostAt(hit.row, hit.col);
    if (STATE.pending.length === 0) STATE.placementMode = 'flat';
    playSfx('tap'); haptic('tap');
    updateStackIndicator();
    updateSubmitButton();
    renderRack();
    return;
  }

  if (INPUT.selectedRackIdx === null) {
    showToast('Tap a rack tile first');
    return;
  }

  placeSelectedRackTileAtCell(hit.row, hit.col);
}

function onCanvasMove(e) {
  if (STATE.phase !== 'playing') return;
  if (STAGING.tiles.length === 0) { setHover(null); return; }
  const rect = WORLD.canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  const hit = raycastCell(x, y);
  if (hit) setHover(hit.row, hit.col);
  else setHover(null);
}
