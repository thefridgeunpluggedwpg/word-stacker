/**
 * File: js/world/camera-rig.js
 * Owner: Core
 * Purpose: Dynamic camera system — overhead (strategy) and tableside (drama) angles. Smooth cubic-ease transitions.
 * Depends on: THREE, scene.js
 * Used by: game-loop.js, input.js, turn-controller.js
 */

const CAMERA = {
  cam: null,
  mode: 'overhead',
  tween: null,
  current: null,
  shake: 0,
  // User-controlled zoom and pan (compose on top of preset)
  zoom: 1.0,        // 1 = preset distance; <1 zoom in, >1 zoom out
  panX: 0, panZ: 0  // lateral offsets in world units
};

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2.0;
const PAN_MAX = 10;

function applyZoom(factor) {
  CAMERA.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, CAMERA.zoom * factor));
}

function setZoom(z) {
  CAMERA.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
}

function applyPan(dx, dz) {
  CAMERA.panX = Math.max(-PAN_MAX, Math.min(PAN_MAX, CAMERA.panX + dx));
  CAMERA.panZ = Math.max(-PAN_MAX, Math.min(PAN_MAX, CAMERA.panZ + dz));
}

function resetUserCamera() {
  CAMERA.zoom = 1.0;
  CAMERA.panX = 0;
  CAMERA.panZ = 0;
}

// Named angle presets, sized for a 15-cell board.
// Presets get rebuilt on aspect change so portrait vs landscape both frame cleanly.
let CAMERA_PRESETS = {};

function buildCameraPresets() {
  const aspect = window.innerWidth / window.innerHeight;
  const isLandscape = aspect > 1;

  // Frame the ENTIRE 15x15 board at default zoom.
  // Board is ~16 units wide INCLUDING frame/rails. Use 16 to be safe.
  // For a vertical FOV f at distance d, visible height = 2*d*tan(f/2).
  // Visible width = height * aspect.
  // We want BOTH width and height to fit 16 units with some margin (92%).

  const BOARD_FIT = 16;
  const FIT_FACTOR = 0.92;
  const targetSpan = BOARD_FIT / FIT_FACTOR;

  let overheadY, overheadFov;

  if (isLandscape) {
    // Height is typically the constraint in landscape since board is square.
    // Pick a distance, derive FOV that frames the span vertically.
    overheadY = 14;
    overheadFov = 2 * Math.atan((targetSpan / 2) / overheadY) * 180 / Math.PI;
  } else {
    // Portrait: width is the constraint. Derive vertical FOV so horizontal FOV frames targetSpan.
    overheadY = 14;
    const targetHfov = 2 * Math.atan((targetSpan / 2) / overheadY);
    const vFov = 2 * Math.atan(Math.tan(targetHfov / 2) / aspect);
    overheadFov = vFov * 180 / Math.PI;
  }

  CAMERA_PRESETS = {
    overhead: {
      pos: new THREE.Vector3(0, overheadY, 0.001),
      target: new THREE.Vector3(0, 0, 0),
      fov: Math.min(overheadFov, 100)
    },
    tableside: {
      pos: new THREE.Vector3(0, isLandscape ? 7 : 9, isLandscape ? 14 : 13),
      target: new THREE.Vector3(0, 0, 0),
      fov: isLandscape ? 44 : Math.min(overheadFov * 0.85, 75)
    },
    tablesideLeft: {
      pos: new THREE.Vector3(isLandscape ? -12 : -10, isLandscape ? 6 : 8, isLandscape ? 10 : 9),
      target: new THREE.Vector3(0, 0.5, 0),
      fov: isLandscape ? 46 : Math.min(overheadFov * 0.9, 80)
    },
    dramaticLow: {
      pos: new THREE.Vector3(0, isLandscape ? 3.5 : 4, isLandscape ? 12 : 11),
      target: new THREE.Vector3(0, 1.5, 0),
      fov: isLandscape ? 50 : Math.min(overheadFov, 85)
    }
  };
}

function initCamera() {
  buildCameraPresets();
  const aspect = window.innerWidth / window.innerHeight;
  CAMERA.cam = new THREE.PerspectiveCamera(45, aspect, 0.1, 100);
  const p = CAMERA_PRESETS.overhead;
  CAMERA.cam.position.copy(p.pos);
  CAMERA.cam.lookAt(p.target);
  CAMERA.current = {
    pos: p.pos.clone(),
    target: p.target.clone(),
    fov: p.fov
  };
}

function updateCameraAspect() {
  if (!CAMERA.cam) return;
  buildCameraPresets();
  CAMERA.cam.aspect = window.innerWidth / window.innerHeight;
  CAMERA.cam.updateProjectionMatrix();
  // Re-seat to current mode's preset for new aspect
  const p = CAMERA_PRESETS[CAMERA.mode] || CAMERA_PRESETS.overhead;
  CAMERA.current.pos.copy(p.pos);
  CAMERA.current.target.copy(p.target);
  CAMERA.current.fov = p.fov;
}

function setCameraMode(mode, duration = 1.1) {
  if (!CAMERA_PRESETS[mode]) return;
  CAMERA.mode = mode;
  const to = CAMERA_PRESETS[mode];
  CAMERA.tween = {
    from: {
      pos: CAMERA.current.pos.clone(),
      target: CAMERA.current.target.clone(),
      fov: CAMERA.current.fov
    },
    to: {
      pos: to.pos.clone(),
      target: to.target.clone(),
      fov: to.fov
    },
    t: 0,
    duration
  };
}

function toggleCameraMode() {
  setCameraMode(CAMERA.mode === 'overhead' ? 'tableside' : 'overhead');
}

function cameraShake(amount = 0.15) {
  CAMERA.shake = amount;
}

function updateCamera(dt) {
  if (!CAMERA.cam) return;

  if (CAMERA.tween) {
    CAMERA.tween.t += dt;
    let k = Math.min(CAMERA.tween.t / CAMERA.tween.duration, 1);
    k = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    CAMERA.current.pos.lerpVectors(CAMERA.tween.from.pos, CAMERA.tween.to.pos, k);
    CAMERA.current.target.lerpVectors(CAMERA.tween.from.target, CAMERA.tween.to.target, k);
    CAMERA.current.fov = CAMERA.tween.from.fov + (CAMERA.tween.to.fov - CAMERA.tween.from.fov) * k;
    if (CAMERA.tween.t >= CAMERA.tween.duration) CAMERA.tween = null;
  }

  // Compose user controls: zoom raises/lowers camera along its view axis,
  // pan shifts both camera and target laterally.
  const dir = new THREE.Vector3()
    .subVectors(CAMERA.current.pos, CAMERA.current.target);
  const zoomedDir = dir.clone().multiplyScalar(CAMERA.zoom);

  const finalPos = new THREE.Vector3()
    .addVectors(CAMERA.current.target, zoomedDir);
  finalPos.x += CAMERA.panX;
  finalPos.z += CAMERA.panZ;

  const finalTarget = CAMERA.current.target.clone();
  finalTarget.x += CAMERA.panX;
  finalTarget.z += CAMERA.panZ;

  CAMERA.cam.position.copy(finalPos);
  if (CAMERA.shake > 0.001) {
    CAMERA.cam.position.x += (Math.random() - 0.5) * CAMERA.shake;
    CAMERA.cam.position.y += (Math.random() - 0.5) * CAMERA.shake * 0.6;
    CAMERA.shake *= 0.85;
  }
  CAMERA.cam.fov = CAMERA.current.fov;
  CAMERA.cam.updateProjectionMatrix();
  CAMERA.cam.lookAt(finalTarget);
}
