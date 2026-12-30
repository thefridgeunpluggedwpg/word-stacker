/**
 * File: js/world/scene.js
 * Owner: Core
 * Purpose: Three.js scene, renderer, lighting. Portrait-vertical aspect aware.
 * Depends on: THREE
 * Used by: boot.js, game-loop.js, camera-rig.js
 */

const WORLD = {
  renderer: null,
  scene: null,
  canvas: null,
  ambient: null,
  keyLight: null,
  fillLight: null,
  rimLight: null
};

function initScene() {
  WORLD.canvas = document.getElementById('game-canvas');
  WORLD.renderer = new THREE.WebGLRenderer({
    canvas: WORLD.canvas,
    antialias: true,
    alpha: false
  });
  WORLD.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  WORLD.renderer.setSize(window.innerWidth, window.innerHeight, false);
  WORLD.renderer.shadowMap.enabled = true;
  WORLD.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  WORLD.renderer.outputEncoding = THREE.sRGBEncoding;
  WORLD.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  WORLD.renderer.toneMappingExposure = 1.1;

  WORLD.scene = new THREE.Scene();
  WORLD.scene.background = new THREE.Color(0x1a0f08);
  WORLD.scene.fog = new THREE.Fog(0x1a0f08, 30, 60);

  // Warm ambient
  WORLD.ambient = new THREE.AmbientLight(0x604030, 0.55);
  WORLD.scene.add(WORLD.ambient);

  // Key light — warm, from above-front
  WORLD.keyLight = new THREE.DirectionalLight(0xfff0d0, 1.1);
  WORLD.keyLight.position.set(6, 14, 8);
  WORLD.keyLight.castShadow = true;
  WORLD.keyLight.shadow.mapSize.set(1024, 1024);
  WORLD.keyLight.shadow.camera.left = -14;
  WORLD.keyLight.shadow.camera.right = 14;
  WORLD.keyLight.shadow.camera.top = 14;
  WORLD.keyLight.shadow.camera.bottom = -14;
  WORLD.keyLight.shadow.camera.near = 0.5;
  WORLD.keyLight.shadow.camera.far = 40;
  WORLD.keyLight.shadow.bias = -0.0005;
  WORLD.scene.add(WORLD.keyLight);

  // Fill light — cool, from opposite side
  WORLD.fillLight = new THREE.DirectionalLight(0x8090b0, 0.3);
  WORLD.fillLight.position.set(-8, 6, -4);
  WORLD.scene.add(WORLD.fillLight);

  // Rim — accent highlight from below-behind for tile edges
  WORLD.rimLight = new THREE.PointLight(0xffa860, 0.4, 25);
  WORLD.rimLight.position.set(0, 2, -8);
  WORLD.scene.add(WORLD.rimLight);

  window.addEventListener('resize', onResize, { passive: true });
  onResize();
}

function onResize() {
  if (!WORLD.renderer) return;
  WORLD.renderer.setSize(window.innerWidth, window.innerHeight, false);
  if (typeof updateCameraAspect === 'function') updateCameraAspect();
}
