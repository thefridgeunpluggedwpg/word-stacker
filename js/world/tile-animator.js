/**
 * File: js/world/tile-animator.js
 * Owner: Core
 * Purpose: Animate tile flights — parabolic arc from rack position (or spawn point) to target board cell.
 *          Batches animations for a multi-tile placement. Runs callback when all complete.
 * Depends on: THREE, board-view.js, tile-factory.js
 * Used by: turn-controller.js
 */

const ANIMATOR = {
  active: []   // [{ mesh, from, to, t, duration, onArrive }]
};

const FLIGHT_DURATION = 0.55;
const ARC_HEIGHT = 2.8;
const SAFETY_MULT = 3;  // if animation exceeds duration * this, force-complete

/**
 * Animate placement of a committed set of tiles onto the board.
 * Tiles are spawned at fly-in starting points then moved into place.
 * @param {Array} committed [{ row, col, letter, blank, placedBy, stackIdx }]
 * @param {Function} onComplete
 */
function animatePlacement(committed, onComplete) {
  dbg('animatePlacement start: ' + committed.length + ' tiles');
  if (committed.length === 0) { onComplete && onComplete(); return; }

  let remaining = committed.length;
  let completed = false;
  const finish = (source) => {
    dbg('animatePlacement finish from ' + source + ' remaining=' + remaining);
    if (completed) { dbg('  already completed, skip'); return; }
    completed = true;
    if (onComplete) onComplete();
  };

  committed.forEach((t, i) => {
    const prem = getPremium(t.row, t.col);
    const mesh = createTileMesh(t.letter, t.blank, t.placedBy, prem);

    const target = cellToWorld(t.row, t.col);
    const startX = target.x + (Math.random() - 0.5) * 0.4;
    const startZ = target.z + 5 + i * 0.2;
    const startY = -1.5;
    mesh.position.set(startX, startY, startZ);

    const endY = 0.15 + t.stackIdx * TILE_HEIGHT;
    BOARD_VIEW.tilesRoot.add(mesh);
    BOARD_VIEW.tileGrid[t.row][t.col].push(mesh);

    ANIMATOR.active.push({
      mesh,
      from: new THREE.Vector3(startX, startY, startZ),
      to: new THREE.Vector3(target.x, endY, target.z),
      t: -i * 0.08,
      duration: FLIGHT_DURATION,
      done: false,
      idx: i,
      onArrive: () => {
        remaining--;
        dbg('tile ' + i + ' arrived, remaining=' + remaining);
        mesh.scale.set(1.12, 0.85, 1.12);
        setTimeout(() => { if (mesh.scale) mesh.scale.set(1, 1, 1); }, 120);
        if (remaining === 0) finish('last-tile');
      }
    });
  });

  const maxTime = (FLIGHT_DURATION + committed.length * 0.08) * SAFETY_MULT * 1000;
  setTimeout(() => {
    if (!completed) {
      dbg('WATCHDOG firing, forcing finish; active=' + ANIMATOR.active.length);
      for (let i = ANIMATOR.active.length - 1; i >= 0; i--) {
        const a = ANIMATOR.active[i];
        if (!a.done) {
          a.mesh.rotation.set(0, 0, 0);
          a.mesh.position.copy(a.to);
          a.mesh.scale.set(1, 1, 1);
          ANIMATOR.active.splice(i, 1);
        }
      }
      finish('watchdog');
    }
  }, maxTime);
}

function updateAnimator(dt) {
  for (let i = ANIMATOR.active.length - 1; i >= 0; i--) {
    const a = ANIMATOR.active[i];
    if (a.done) { ANIMATOR.active.splice(i, 1); continue; }
    a.t += dt;
    if (a.t < 0) continue;
    const k = Math.min(a.t / a.duration, 1);
    const eased = 1 - Math.pow(1 - k, 3);

    const arc = Math.sin(k * Math.PI) * ARC_HEIGHT;
    a.mesh.position.x = a.from.x + (a.to.x - a.from.x) * eased;
    a.mesh.position.z = a.from.z + (a.to.z - a.from.z) * eased;
    a.mesh.position.y = a.from.y + (a.to.y - a.from.y) * eased + arc;

    if (k >= 1) {
      // Snap final state — rotation zeroed, position exact
      a.mesh.rotation.set(0, 0, 0);
      a.mesh.position.copy(a.to);
      a.done = true;
      if (a.onArrive) a.onArrive();
      ANIMATOR.active.splice(i, 1);
    }
  }
}

function animatorBusy() {
  return ANIMATOR.active.length > 0;
}
