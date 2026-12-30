/**
 * File: js/ui/input-staging.js
 * Owner: Frontend
 * Purpose: First-move staging-strip specific input — drag-to-reorder a staged tile,
 *          and refresh callback when staging order changes.
 * Depends on: input.js (STAGING), state.js, audio, haptics
 * Used by: rack-view.js (wireStageReorder), input.js (refreshPendingFromStaging)
 */

function wireStageReorder(el, idx) {
  let startX = 0, dragging = false, moved = false;

  el.addEventListener('pointerdown', (e) => {
    startX = e.clientX;
    dragging = true;
    moved = false;
    el.setPointerCapture(e.pointerId);
  });

  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 8) moved = true;
    el.style.transform = 'translateX(' + dx + 'px) translateY(-2px) scale(1.05)';
    el.style.zIndex = 10;
  });

  el.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    el.style.transform = '';
    el.style.zIndex = '';
    if (moved) {
      const staging = document.getElementById('staging');
      const rect = staging.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const tileCount = STAGING.tiles.length;
      const targetIdx = Math.max(0, Math.min(tileCount - 1, Math.floor(x / (rect.width / tileCount))));
      if (targetIdx !== idx) {
        const [m] = STAGING.tiles.splice(idx, 1);
        STAGING.tiles.splice(targetIdx, 0, m);
        playSfx('tap');
        haptic('tap');
        renderRack();
        refreshPendingFromStaging();
      }
    }
  });

  el.addEventListener('pointercancel', () => {
    dragging = false;
    el.style.transform = '';
    el.style.zIndex = '';
  });
}

function refreshPendingFromStaging() {
  if (STATE.pending.length === 0) return;
  clearGhosts();
  STATE.pending = [];
  STATE.placementMode = 'flat';
  updateStackIndicator();
  updateSubmitButton();
}

/**
 * Drag-to-reorder rack tiles. Tap (no drag) falls through to stageTileFromRack.
 * Drag past threshold becomes a reorder gesture; on release, target rack slot is
 * inferred from horizontal position.
 */
function wireRackReorder(el, idx) {
  let startX = 0, startY = 0, dragging = false, moved = false, isDrag = false;

  el.addEventListener('pointerdown', (e) => {
    startX = e.clientX;
    startY = e.clientY;
    dragging = true;
    moved = false;
    isDrag = false;
    el.setPointerCapture(e.pointerId);
  });

  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!isDrag && Math.hypot(dx, dy) > 12) {
      isDrag = true;
      moved = true;
    }
    if (isDrag) {
      el.style.transform = 'translateX(' + dx + 'px) translateY(' + Math.min(dy, 0) + 'px) scale(1.08)';
      el.style.zIndex = 10;
      el.style.transition = 'none';
    }
  });

  el.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    el.style.transform = '';
    el.style.zIndex = '';
    el.style.transition = '';
    if (isDrag) {
      el.dataset.justDragged = '1';
      // Compute target slot from x position
      const rackEl = document.getElementById('rack');
      const rect = rackEl.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const targetIdx = Math.max(0, Math.min(6, Math.floor(x / (rect.width / 7))));
      if (targetIdx !== idx) {
        const player = STATE.players[STATE.currentPlayer];
        const moved = player.rack.splice(idx, 1)[0];
        player.rack.splice(targetIdx, 0, moved);
        // Update any pending placements that referenced the moved tile by rackIdx
        STATE.pending.forEach(p => {
          if (p.rackIdx === idx) p.rackIdx = targetIdx;
          else if (idx < targetIdx && p.rackIdx > idx && p.rackIdx <= targetIdx) p.rackIdx--;
          else if (idx > targetIdx && p.rackIdx >= targetIdx && p.rackIdx < idx) p.rackIdx++;
        });
        playSfx('tap');
        haptic('tap');
        renderRack();
      }
    }
  });

  el.addEventListener('pointercancel', () => {
    dragging = false;
    el.style.transform = '';
    el.style.zIndex = '';
    el.style.transition = '';
  });
}
