/**
 * File: js/ui/input-gestures.js
 * Owner: Frontend
 * Purpose: Canvas multi-touch gestures — pinch-spread zooms camera; tap-hold-drag pans.
 *          Single tap still falls through to onCanvasPointer for tile placement.
 * Depends on: camera-rig.js, state.js
 * Used by: boot.js
 */

const GESTURES = {
  active: new Map(),
  pinchStartDist: 0,
  pinchStartZoom: 1,
  panning: false,
  panStartX: 0,
  panStartZ: 0,
  panAnchorX: 0,
  panAnchorY: 0,
  holdTimer: null,
  HOLD_MS: 180,              // shorter so pan feels responsive
  MOVE_THRESHOLD: 8,         // px — tap if movement under this
  PAN_ACTIVATE_DIST: 16      // moving this much with one finger down enters pan immediately
};

function initGestures() {
  const canvas = WORLD.canvas;
  canvas.addEventListener('pointerdown', onGesturePointerDown, { passive: false });
  canvas.addEventListener('pointermove', onGesturePointerMove, { passive: false });
  canvas.addEventListener('pointerup', onGesturePointerUp, { passive: false });
  canvas.addEventListener('pointercancel', onGesturePointerUp, { passive: false });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.08 : 0.92;
    applyZoom(factor);
  }, { passive: false });
}

function onGesturePointerDown(e) {
  const rec = {
    x: e.clientX, y: e.clientY,
    startX: e.clientX, startY: e.clientY,
    startTime: performance.now()
  };
  GESTURES.active.set(e.pointerId, rec);

  // Two pointers down = start pinch + two-finger pan
  if (GESTURES.active.size === 2) {
    const pts = Array.from(GESTURES.active.values());
    GESTURES.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    GESTURES.pinchStartZoom = CAMERA.zoom;
    GESTURES.twoFingerPanStartMid = {
      x: (pts[0].x + pts[1].x) / 2,
      y: (pts[0].y + pts[1].y) / 2
    };
    GESTURES.twoFingerPanStartX = CAMERA.panX;
    GESTURES.twoFingerPanStartZ = CAMERA.panZ;
    cancelHoldTimer();
    GESTURES.panning = false;
  } else if (GESTURES.active.size === 1) {
    // Arm hold-to-pan
    GESTURES.holdTimer = setTimeout(() => {
      if (GESTURES.active.size === 1) {
        GESTURES.panning = true;
        GESTURES.panStartX = CAMERA.panX;
        GESTURES.panStartZ = CAMERA.panZ;
        GESTURES.panAnchorX = rec.x;
        GESTURES.panAnchorY = rec.y;
        haptic('tap');
      }
    }, GESTURES.HOLD_MS);
  }
}

function onGesturePointerMove(e) {
  const rec = GESTURES.active.get(e.pointerId);
  if (!rec) return;
  rec.x = e.clientX;
  rec.y = e.clientY;

  const dx = rec.x - rec.startX;
  const dy = rec.y - rec.startY;
  const moved = Math.hypot(dx, dy);

  // Two-finger gesture: pinch AND pan together
  if (GESTURES.active.size === 2) {
    const pts = Array.from(GESTURES.active.values());
    const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    const midX = (pts[0].x + pts[1].x) / 2;
    const midY = (pts[0].y + pts[1].y) / 2;

    // Pinch → zoom
    if (GESTURES.pinchStartDist > 0) {
      const scale = GESTURES.pinchStartDist / d;
      setZoom(GESTURES.pinchStartZoom * scale);
    }

    // Pan → midpoint-drag behaves like one-finger pan
    if (GESTURES.twoFingerPanStartMid) {
      const px = midX - GESTURES.twoFingerPanStartMid.x;
      const py = midY - GESTURES.twoFingerPanStartMid.y;
      const scale = 0.04 * CAMERA.zoom;
      CAMERA.panX = GESTURES.twoFingerPanStartX - px * scale;
      CAMERA.panZ = GESTURES.twoFingerPanStartZ - py * scale;
      CAMERA.panX = Math.max(-PAN_MAX, Math.min(PAN_MAX, CAMERA.panX));
      CAMERA.panZ = Math.max(-PAN_MAX, Math.min(PAN_MAX, CAMERA.panZ));
    }
    return;
  }

  // One-finger: auto-activate pan if moved far enough, regardless of hold timer
  if (!GESTURES.panning && GESTURES.active.size === 1 && moved > GESTURES.PAN_ACTIVATE_DIST) {
    cancelHoldTimer();
    GESTURES.panning = true;
    GESTURES.panStartX = CAMERA.panX;
    GESTURES.panStartZ = CAMERA.panZ;
    GESTURES.panAnchorX = rec.startX;
    GESTURES.panAnchorY = rec.startY;
    dbg('pan auto-activated via drag');
  }

  if (GESTURES.panning && GESTURES.active.size === 1) {
    const px = rec.x - GESTURES.panAnchorX;
    const py = rec.y - GESTURES.panAnchorY;
    const scale = 0.04 * CAMERA.zoom;
    CAMERA.panX = GESTURES.panStartX - px * scale;
    CAMERA.panZ = GESTURES.panStartZ - py * scale;
    CAMERA.panX = Math.max(-PAN_MAX, Math.min(PAN_MAX, CAMERA.panX));
    CAMERA.panZ = Math.max(-PAN_MAX, Math.min(PAN_MAX, CAMERA.panZ));
  }
}

function onGesturePointerUp(e) {
  const rec = GESTURES.active.get(e.pointerId);
  GESTURES.active.delete(e.pointerId);
  cancelHoldTimer();

  // Was this a tap (not a pan, not a pinch)? Forward to placement handler.
  if (rec && !GESTURES.panning && GESTURES.active.size === 0) {
    const dx = rec.x - rec.startX;
    const dy = rec.y - rec.startY;
    const moved = Math.hypot(dx, dy);
    const elapsed = performance.now() - rec.startTime;
    if (moved < GESTURES.MOVE_THRESHOLD && elapsed < GESTURES.HOLD_MS) {
      // Deliver the tap to the tile-placement handler
      onCanvasPointer({
        clientX: rec.x,
        clientY: rec.y
      });
    }
  }

  if (GESTURES.active.size < 2) {
    GESTURES.pinchStartDist = 0;
    GESTURES.twoFingerPanStartMid = null;
  }
  if (GESTURES.active.size === 0) GESTURES.panning = false;
}

function cancelHoldTimer() {
  if (GESTURES.holdTimer) {
    clearTimeout(GESTURES.holdTimer);
    GESTURES.holdTimer = null;
  }
}
