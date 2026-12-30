/**
 * File: js/ui/screens.js
 * Owner: Frontend
 * Purpose: Manage which screens/overlays are visible, wire all screen buttons to actions.
 * Depends on: state.js, audio.js, hud-view.js, turn-controller.js
 * Used by: boot.js, turn-controller.js, input.js
 */

const SCREEN_IDS = ['screen-title', 'screen-setup', 'screen-handoff', 'screen-pause', 'screen-options', 'screen-rules', 'screen-gameover', 'screen-blank-picker', 'screen-confirm', 'screen-hint'];

// Pending setup choice — defaults to 2 players
const SETUP = {
  humans: 2,
  aiCount: 0,
  mode: 'standard',
  difficulty: 'easy'
};

const CONFIRM = {
  onYes: null
};

function askConfirm(title, body, onYes) {
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-body').textContent = body;
  CONFIRM.onYes = onYes;
  showScreen('screen-confirm');
}

function showScreen(id) {
  SCREEN_IDS.forEach(s => {
    const el = document.getElementById(s);
    if (!el) return;
    el.classList.toggle('active', s === id);
  });
}

function hideAllScreens() {
  SCREEN_IDS.forEach(s => {
    const el = document.getElementById(s);
    if (el) el.classList.remove('active');
  });
}

function showGameOverScreen() {
  const scores = document.getElementById('gameover-scores');
  const title = document.getElementById('gameover-title');

  const maxScore = Math.max(...STATE.players.map(p => p.score));
  const winners = STATE.players.filter(p => p.score === maxScore);
  if (winners.length > 1) title.textContent = 'Tie!';
  else title.textContent = winners[0].name + ' wins!';

  scores.innerHTML = '';
  const sorted = STATE.players.slice().sort((a, b) => b.score - a.score);
  sorted.forEach(p => {
    const row = document.createElement('div');
    row.className = 'go-score-row';
    if (p.score === maxScore) row.classList.add('winner');
    row.textContent = p.name + ': ' + p.score;
    scores.appendChild(row);
  });
  showScreen('screen-gameover');
  playSfx('game-over');
}

function wireScreenButtons() {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    handleScreenAction(action);
  });

  document.querySelector('#btn-pause').addEventListener('click', () => {
    if (STATE.phase === 'playing') {
      STATE.phase = 'paused';
      showScreen('screen-pause');
    }
  });
  document.querySelector('#btn-camera').addEventListener('click', toggleCameraMode);

  const handle = document.getElementById('drawer-handle');
  if (handle) handle.addEventListener('click', toggleDrawer);

  const dirBtn = document.getElementById('btn-direction');
  if (dirBtn) dirBtn.addEventListener('click', toggleDirection);
}

function handleScreenAction(action) {
  switch (action) {
    case 'open-setup':
      showScreen('screen-setup');
      initSetupChips();
      break;
    case 'close-setup':
      showScreen('screen-title');
      break;
    case 'start-game':
      startNewGame();
      break;
    case 'open-options':
      showScreen('screen-options');
      break;
    case 'close-options':
      // Return to whatever's appropriate
      if (STATE.phase === 'paused') showScreen('screen-pause');
      else if (STATE.phase === 'playing') hideAllScreens();
      else showScreen('screen-title');
      break;
    case 'open-rules':
      showScreen('screen-rules');
      break;
    case 'close-rules':
      showScreen('screen-title');
      break;
    case 'resume':
      if (STATE.phase === 'paused') {
        STATE.phase = 'playing';
        hideAllScreens();
      }
      break;
    case 'quit-to-title':
      endGameToTitle();
      break;
    case 'play-again':
      startNewGame();
      break;
    case 'handoff-ready':
      hideAllScreens();
      STATE.phase = 'playing';
      STAGING.tiles = [];
      setDrawerCollapsed(false);
      renderRack();
      renderHUD();
      break;
    case 'close-blank-picker':
      closeBlankPicker();
      break;
    case 'close-hint':
      closeHintPopup();
      break;
    case 'recall':     recallAllPending(); break;
    case 'swap':       requestSwap(); break;
    case 'pass':       passTurn(); break;
    case 'submit':     submitPlay(); break;
    case 'confirm-yes':
      hideAllScreens();
      if (STATE.phase === 'paused') showScreen('screen-pause');
      const fn = CONFIRM.onYes;
      CONFIRM.onYes = null;
      if (fn) fn();
      break;
    case 'confirm-no':
      hideAllScreens();
      if (STATE.phase === 'paused') showScreen('screen-pause');
      CONFIRM.onYes = null;
      break;
  }
}

function requestSwap() {
  if (STATE.phase !== 'playing') return;
  if (STATE.players[STATE.currentPlayer].isAI) return;
  askConfirm('Swap Tiles', 'Return all your tiles to the bag and draw new ones? This uses your turn.', () => {
    performSwap();
  });
}
