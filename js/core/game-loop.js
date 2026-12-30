/**
 * File: js/core/game-loop.js
 * Owner: Core
 * Purpose: requestAnimationFrame loop — updates camera rig, tile animator, renders scene.
 * Depends on: scene.js, camera-rig.js, tile-animator.js
 * Used by: boot.js
 */

const LOOP = {
  running: false,
  lastTime: 0
};

function startLoop() {
  if (LOOP.running) return;
  LOOP.running = true;
  LOOP.lastTime = performance.now();
  requestAnimationFrame(tick);
}

function tick(now) {
  if (!LOOP.running) return;
  const dt = Math.min((now - LOOP.lastTime) / 1000, 0.1);
  LOOP.lastTime = now;

  updateCamera(dt);
  updateAnimator(dt);

  WORLD.renderer.render(WORLD.scene, CAMERA.cam);
  requestAnimationFrame(tick);
}
