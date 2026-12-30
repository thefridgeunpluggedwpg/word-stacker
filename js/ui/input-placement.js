/**
 * File: js/ui/input-placement.js
 * Owner: Frontend
 * Purpose: Individual-tile placement. User taps cells one at a time; each tap places the
 *          NEXT staged tile onto that cell. Engine validates at Submit (line, direction,
 *          word validity, mode consistency).
 * Depends on: state.js, board-data.js, board-view.js, rack-view.js, audio, haptics
 * Used by: input.js, turn-controller.js
 */

/**
 * Place ONE staged tile at (row, col). Uses the next un-placed staged tile in order.
 * Stack vs flat is auto-detected from whether the cell has a tile. "Mode" consistency
 * is enforced across a turn — first placement sets the mode, subsequent placements must match.
 * Tapping a cell that already has a pending placement recalls only that tile.
 */
/**
 * Non-first-move placement: place the currently SELECTED rack tile at (row, col).
 * Auto-detects flat vs stack. Enforces mode consistency across turn.
 * After placement, the rack selection clears so user has to tap a new rack tile next.
 */
function placeSelectedRackTileAtCell(row, col) {
  const rackIdx = INPUT.selectedRackIdx;
  if (rackIdx === null || rackIdx === undefined) return;

  const player = STATE.players[STATE.currentPlayer];
  const tile = player.rack[rackIdx];
  if (!tile) return;

  // Safety: if this rack tile is somehow already placed (shouldn't happen since selection
  // clears after placement), recall first.
  if (STATE.pending.some(p => p.rackIdx === rackIdx)) {
    showToast('Tile already placed — tap its cell to recall');
    return;
  }

  const top = getTopTile(row, col);
  const thisModeIsStack = !!top;

  // Need letter for placement — blanks prompt for a letter
  const completePlacement = (letter, value, isBlank) => {
    if (thisModeIsStack && top.letter === letter) {
      showToast('Stack must change the letter');
      return;
    }
    // Mixed mode allowed — track whether this turn has involved any stack for the indicator.
    if (thisModeIsStack) STATE.placementMode = 'stack';
    else if (STATE.pending.length === 0) STATE.placementMode = 'flat';

    STATE.pending.push({
      rackIdx, row, col,
      letter, value,
      blank: isBlank
    });
    showGhostAt(row, col, letter, isBlank);
    INPUT.selectedRackIdx = null;
    playSfx(thisModeIsStack ? 'stack' : 'place');
    haptic(thisModeIsStack ? 'stack' : 'place');
    updateStackIndicator();
    updateSubmitButton();
    renderRack();
  };

  if (tile.blank) {
    showBlankPicker((letter) => completePlacement(letter, 0, true));
  } else {
    completePlacement(tile.letter, tile.value, false);
  }
}

function recallAllPending() {
  clearGhosts();
  STATE.pending = [];
  STAGING.tiles = [];
  STATE.placementMode = 'flat';
  if (typeof INPUT !== 'undefined') INPUT.selectedRackIdx = null;
  updateStackIndicator();
  updateSubmitButton();
  renderRack();
}

/**
 * First-move word-at-once placement. Lays all staged tiles in a straight line from (tapRow, tapCol)
 * in the given direction. Centered on tap point. Only used on the first move of the game
 * (empty board), where per-tile tapping is unnecessary and error-prone.
 */
function placeWordAt(tapRow, tapCol, direction) {
  const tiles = STAGING.tiles;
  if (tiles.length === 0) return;

  const [dr, dc] = direction === 'horizontal' ? [0, 1] : [1, 0];

  // Center word on tap point
  const offset = Math.floor(tiles.length / 2);
  let startRow = tapRow - dr * offset;
  let startCol = tapCol - dc * offset;

  const endRow = startRow + dr * (tiles.length - 1);
  const endCol = startCol + dc * (tiles.length - 1);
  if (startRow < 0) startRow = 0;
  if (startCol < 0) startCol = 0;
  if (endRow >= BOARD_SIZE) startRow -= (endRow - BOARD_SIZE + 1);
  if (endCol >= BOARD_SIZE) startCol -= (endCol - BOARD_SIZE + 1);

  // Clear any prior pending to re-lay cleanly
  clearGhosts();
  STATE.pending = [];

  let r = startRow, c = startCol;
  for (let i = 0; i < tiles.length; i++) {
    if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) {
      showToast("Word doesn't fit — runs off board");
      clearGhosts();
      STATE.pending = [];
      return;
    }
    const t = tiles[i];
    STATE.pending.push({
      rackIdx: t.rackIdx,
      row: r, col: c,
      letter: t.letter,
      value: t.value,
      blank: t.blank,
      _stageIdx: i
    });
    showGhostAt(r, c, t.letter, t.blank);
    r += dr; c += dc;
  }

  STATE.placementMode = 'flat';  // first move is always flat — empty board
  playSfx('place');
  haptic('place');
  updateStackIndicator();
  updateSubmitButton();
  renderRack();
}

/**
 * Show in-DOM blank picker (replaces prompt()).
 */
function showBlankPicker(onPick) {
  const modal = document.getElementById('screen-blank-picker');
  const grid = document.getElementById('blank-grid');
  if (!modal || !grid) return;
  grid.innerHTML = '';
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(65 + i);
    const btn = document.createElement('button');
    btn.className = 'blank-letter';
    btn.textContent = letter;
    btn.addEventListener('click', () => {
      modal.classList.remove('active');
      onPick(letter);
    });
    grid.appendChild(btn);
  }
  modal.classList.add('active');
}

function closeBlankPicker() {
  const modal = document.getElementById('screen-blank-picker');
  if (modal) modal.classList.remove('active');
}
