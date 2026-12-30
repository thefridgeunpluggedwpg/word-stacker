/**
 * File: js/ui/setup-flow.js
 * Owner: Frontend
 * Purpose: Setup screen chip pickers + startNewGame initialization.
 *          Single unified setup: humans, AI count (constrained so total ≤ 4),
 *          game mode, AI difficulty (auto-hidden when aiCount === 0).
 * Depends on: state.js, tile-bag.js, audio, haptics, screens.js
 * Used by: screens.js (handleScreenAction → open-setup, start-game, play-again)
 */

const MAX_SEATS = 4;

function initSetupChips() {
  wireChipGroup('#setup-human-count', 'humans', (val) => parseInt(val, 10));
  wireChipGroup('#setup-ai-count', 'ai', (val) => parseInt(val, 10), 'aiCount');
  wireChipGroup('#setup-mode', 'mode', (v) => v);
  wireChipGroup('#setup-difficulty', 'difficulty', (v) => v);
  applyConstraints();
  updateSetupHint();
}

/**
 * Wire a chip group — clicking a chip sets SETUP[settingKey] from the data attribute.
 */
function wireChipGroup(selector, dataAttr, parse, settingKey) {
  const key = settingKey || dataAttr;
  const chips = document.querySelectorAll(selector + ' .chip');
  chips.forEach(chip => {
    const val = parse(chip.dataset[dataAttr]);
    chip.classList.toggle('selected', val === SETUP[key]);
    chip.onclick = () => {
      if (chip.classList.contains('disabled')) return;
      SETUP[key] = val;
      chips.forEach(c => c.classList.toggle('selected', c === chip));
      applyConstraints();
      updateSetupHint();
      playSfx('select');
      haptic('tap');
    };
  });
}

/**
 * Enforce humans + aiCount ≤ 4 by disabling chips that would violate. Also
 * auto-adjust aiCount if the new humans value pushes the total over.
 * Difficulty section shows only when aiCount > 0.
 */
function applyConstraints() {
  // If humans + aiCount > 4, reduce aiCount
  if (SETUP.humans + SETUP.aiCount > MAX_SEATS) {
    SETUP.aiCount = MAX_SEATS - SETUP.humans;
    const aiChips = document.querySelectorAll('#setup-ai-count .chip');
    aiChips.forEach(c => c.classList.toggle('selected', parseInt(c.dataset.ai, 10) === SETUP.aiCount));
  }

  // Disable AI chips that would exceed the cap
  const aiChips = document.querySelectorAll('#setup-ai-count .chip');
  aiChips.forEach(chip => {
    const val = parseInt(chip.dataset.ai, 10);
    chip.classList.toggle('disabled', SETUP.humans + val > MAX_SEATS);
  });

  // Also require at least 1 total player (1 human + 0 AI is valid — vs AI-only not allowed here)
  // (Humans=1 with aiCount=0 means single-player no-opponent — that's meaningless but harmless;
  // it just won't let the game progress. Constrain humans+ai >= 2.)

  // Show/hide difficulty
  const wrap = document.getElementById('setup-difficulty-wrap');
  if (wrap) wrap.classList.toggle('hidden-section', SETUP.aiCount === 0);
}

function updateSetupHint() {
  const hint = document.getElementById('setup-hint');
  if (!hint) return;
  const h = SETUP.humans;
  const a = SETUP.aiCount;
  const total = h + a;

  let who;
  if (h === 1 && a === 0) who = 'Solo practice';
  else if (h === 1 && a === 1) who = 'You vs ' + SETUP.difficulty + ' AI';
  else if (h === 1 && a > 1) who = 'You vs ' + a + ' ' + SETUP.difficulty + ' AI';
  else if (a === 0) who = h + ' players pass & play';
  else who = h + ' humans + ' + a + ' ' + SETUP.difficulty + ' AI';

  let modeText;
  if (SETUP.mode === 'blitz') modeText = 'first to 100';
  else if (SETUP.mode === 'quick') modeText = 'first to 200';
  else modeText = 'play til bag empties';

  hint.textContent = who + ' · ' + modeText;
  // Warn on invalid configurations
  if (total < 2) hint.textContent = 'Need at least 2 players';

  const startBtn = document.querySelector('.setup-panel .btn-primary[data-action="start-game"]');
  if (startBtn) startBtn.disabled = total < 2;
}

function startNewGame() {
  const humans = SETUP.humans;
  const aiCount = SETUP.aiCount;
  const totalSeats = humans + aiCount;
  if (totalSeats < 2) return;  // Start button should be blocked, but safety

  initState(totalSeats);

  STATE.gameMode = SETUP.mode || 'standard';
  if (STATE.gameMode === 'blitz') STATE.targetScore = 100;
  else if (STATE.gameMode === 'quick') STATE.targetScore = 200;
  else STATE.targetScore = 0;

  STATE.aiDifficulty = SETUP.difficulty || 'easy';

  // Assign seats — humans first, then AI. Names: P1..Pn for humans, AI1..AIn for AI.
  let seatIdx = 0;
  for (let i = 0; i < humans; i++) {
    STATE.players[seatIdx].name = humans === 1 && aiCount > 0 ? 'You' : ('P' + (i + 1));
    STATE.players[seatIdx].isAI = false;
    seatIdx++;
  }
  for (let i = 0; i < aiCount; i++) {
    STATE.players[seatIdx].name = aiCount === 1 ? 'AI' : ('AI ' + (i + 1));
    STATE.players[seatIdx].isAI = true;
    seatIdx++;
  }

  buildBag();
  for (let i = 0; i < totalSeats; i++) refillRack(i);

  STAGING.tiles = [];
  setDrawerCollapsed(false);
  setDirection('horizontal');
  resetUserCamera();

  STATE.phase = 'playing';
  resetBoardView();
  hideAllScreens();
  showHUD();
  renderRack();
  renderHUD();
  updateSubmitButton();
  updateStackIndicator();
  setCameraMode('overhead', 0.8);
  startMusic();
  playSfx('turn');

  // If seat 0 happens to be an AI (possible if humans=0, though we prevent that),
  // kick off AI turn. Otherwise wait for human input.
  if (STATE.players[0].isAI) setTimeout(runAITurn, 900);
}

function endGameToTitle() {
  STATE.phase = 'menu';
  hideHUD();
  stopMusic();
  showScreen('screen-title');
}
