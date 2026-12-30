/**
 * File: js/ui/rack-view.js
 * Owner: Frontend
 * Purpose: Bottom drawer UI — direction toggle, staging strip (word builder), rack, action bar.
 *          Drawer collapses so the board has the full viewport when picking a cell.
 * Depends on: state.js, letter-data.js, input.js (for stage/unstage functions), audio, haptics
 * Used by: turn-controller.js, input.js, screens.js
 */

const DRAWER = {
  collapsed: false,
  direction: 'horizontal'   // 'horizontal' | 'vertical'
};

function setDrawerCollapsed(c) {
  DRAWER.collapsed = !!c;
  const zone = document.getElementById('rack-zone');
  if (!zone) return;
  zone.classList.toggle('collapsed', DRAWER.collapsed);
  const handle = document.getElementById('drawer-handle');
  if (handle) handle.textContent = DRAWER.collapsed ? '▲' : '▼';
}

function toggleDrawer() {
  setDrawerCollapsed(!DRAWER.collapsed);
  playSfx('tap');
  haptic('tap');
}

function setDirection(dir) {
  DRAWER.direction = dir;
  const btn = document.getElementById('btn-direction');
  if (!btn) return;
  btn.textContent = dir === 'horizontal' ? '→' : '↓';
  btn.setAttribute('aria-label', dir === 'horizontal' ? 'Horizontal' : 'Vertical');
}

function toggleDirection() {
  setDirection(DRAWER.direction === 'horizontal' ? 'vertical' : 'horizontal');
  playSfx('select');
  haptic('tap');
  // Clear pending board placements — direction change means re-pick the cell
  if (STATE.pending.length > 0) {
    clearGhosts();
    STATE.pending = [];
    STATE.placementMode = 'flat';
    updateStackIndicator();
    updateSubmitButton();
  }
  renderRack();
}

function renderRack() {
  const rackEl = document.getElementById('rack');
  const stagingEl = document.getElementById('staging');
  if (!rackEl || !stagingEl) return;

  rackEl.innerHTML = '';
  stagingEl.innerHTML = '';

  const player = STATE.players[STATE.currentPlayer];
  if (!player) return;

  if (player.isAI) {
    rackEl.innerHTML = '<div class="rack-ai-note">Opponent playing…</div>';
    stagingEl.classList.add('hidden');
    const dirBtn = document.getElementById('btn-direction');
    if (dirBtn) dirBtn.classList.add('hidden');
    return;
  }

  // Staging strip + direction button only on first move
  const stagingZone = document.getElementById('drawer-top-row');
  if (STATE.isFirstMove) {
    if (stagingZone) stagingZone.classList.remove('hidden');
  } else {
    if (stagingZone) stagingZone.classList.add('hidden');
  }

  // Staging strip (first-move only)
  if (STATE.isFirstMove) {
    const placedStageIdxs = new Set();
    STATE.pending.forEach(p => { if (p._stageIdx !== undefined) placedStageIdxs.add(p._stageIdx); });

    for (let i = 0; i < STAGING.tiles.length; i++) {
      const entry = STAGING.tiles[i];
      const div = document.createElement('div');
      div.className = 'stage-tile';
      div.dataset.stageIdx = i;
      if (entry.blank) div.classList.add('blank');
      if (placedStageIdxs.has(i)) div.classList.add('placed');
      const letter = document.createElement('div');
      letter.className = 'stage-tile-letter';
      letter.textContent = entry.letter;
      div.appendChild(letter);
      if (!entry.blank) {
        const val = document.createElement('div');
        val.className = 'stage-tile-value';
        val.textContent = entry.value;
        div.appendChild(val);
      }
      div.addEventListener('click', () => unstageTile(i));
      wireStageReorder(div, i);
      stagingEl.appendChild(div);
    }

    if (STAGING.tiles.length === 0) {
      const ph = document.createElement('div');
      ph.className = 'stage-placeholder';
      ph.textContent = 'Tap rack → tap board to play word';
      stagingEl.appendChild(ph);
    }
  }

  // Rack — grey out used tiles, highlight selected tile
  const used = new Set([
    ...STAGING.tiles.map(t => t.rackIdx),
    ...STATE.pending.map(p => p.rackIdx)
  ]);

  // Track fingerprint so tile-enter animation only fires on newly-drawn tiles,
  // not on every re-render (otherwise tiles animate each time a tile is selected).
  const prevFingerprint = (rackEl.dataset.fingerprint || '').split(',');
  const currFingerprint = player.rack.map(t => t ? (t.blank ? '_' : t.letter) : '.');
  rackEl.dataset.fingerprint = currFingerprint.join(',');

  for (let i = 0; i < 7; i++) {
    const tile = player.rack[i];
    const div = document.createElement('div');
    div.className = 'rack-tile';
    if (!tile) { div.classList.add('empty'); rackEl.appendChild(div); continue; }
    if (tile.blank) div.classList.add('blank');
    if (used.has(i)) div.classList.add('placed');
    if (!STATE.isFirstMove && INPUT.selectedRackIdx === i) div.classList.add('selected');

    const wasDifferent = prevFingerprint[i] !== currFingerprint[i];
    if (wasDifferent) {
      div.style.animationDelay = (i * 60) + 'ms';
      div.classList.add('tile-enter');
    }

    const letter = document.createElement('div');
    letter.className = 'rack-tile-letter';
    letter.textContent = tile.blank ? '★' : tile.letter;
    div.appendChild(letter);
    if (!tile.blank) {
      const val = document.createElement('div');
      val.className = 'rack-tile-value';
      val.textContent = tile.value;
      div.appendChild(val);
    }

    // Click-vs-drag: only treat as a tap if no drag occurred between pointerdown and click
    div.addEventListener('click', (e) => {
      if (div.dataset.justDragged === '1') {
        delete div.dataset.justDragged;
        return;
      }
      stageTileFromRack(i);
    });
    wireRackReorder(div, i);

    rackEl.appendChild(div);
  }
}

function shuffleRack() {
  const player = STATE.players[STATE.currentPlayer];
  const used = new Set([
    ...STAGING.tiles.map(t => t.rackIdx),
    ...STATE.pending.map(p => p.rackIdx)
  ]);
  const free = [], freeIdxs = [];
  for (let i = 0; i < player.rack.length; i++) {
    if (!used.has(i)) { free.push(player.rack[i]); freeIdxs.push(i); }
  }
  for (let i = free.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [free[i], free[j]] = [free[j], free[i]];
  }
  for (let i = 0; i < freeIdxs.length; i++) player.rack[freeIdxs[i]] = free[i];
  renderRack();
}

function updateSubmitButton() {
  const btn = document.querySelector('.act-btn[data-action="submit"]');
  if (btn) btn.disabled = STATE.pending.length === 0 && STAGING.tiles.length === 0;
}

function updateStackIndicator() {
  const ind = document.getElementById('stack-indicator');
  if (!ind) return;
  if (STATE.pending.length > 0 && STATE.placementMode === 'stack') {
    ind.classList.remove('hidden');
  } else ind.classList.add('hidden');
}
