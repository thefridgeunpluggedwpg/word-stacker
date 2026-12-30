/**
 * File: js/core/boot.js
 * Owner: Integrator
 * Purpose: Initialize all subsystems in dependency order on DOM ready. Kick off dictionary load + render loop.
 * Depends on: everything
 * Used by: index.html (last script)
 */

function boot() {
  initDebug();
  dbg('boot starting');

  // Audio + haptics
  initAudio();
  initHaptics();

  // Materials + Three.js scene + camera
  initScene();
  initMaterials();
  initCamera();

  // Board view (needs materials + scene + camera for raycast)
  initBoardView();

  // State
  initState();

  // UI
  initInput();
  initGestures();
  initOptionsUI();
  initHintButton();
  wireScreenButtons();

  // Start render loop
  startLoop();

  // Load dictionary in background; title screen is playable-looking while it loads
  loadDictionary().then(() => {
    console.log('Word Stacker ready.');
  });

  // Show title screen
  showScreen('screen-title');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
