/**
 * File: js/ui/hud-view.js
 * Owner: Frontend
 * Purpose: Render score cards, bag count, turn banner. Highlights active player.
 * Depends on: state.js
 * Used by: turn-controller.js
 */

function renderHUD() {
  const top = document.getElementById('hud-top');
  if (!top) return;

  // Build/update score cards for current numPlayers
  const cards = top.querySelectorAll('.score-card');
  const existingCount = cards.length;
  const want = STATE.numPlayers || 2;

  // Remove extras
  for (let i = existingCount - 1; i >= want; i--) {
    cards[i].remove();
  }
  // Add missing cards — all just appended; bag-count is a separate floating element
  for (let i = existingCount; i < want; i++) {
    const card = document.createElement('div');
    card.className = 'score-card';
    card.dataset.player = i;
    card.innerHTML = '<div class="score-name"></div><div class="score-value">0</div>';
    top.appendChild(card);
  }

  // Update content
  STATE.players.forEach((p, i) => {
    const card = top.querySelector('.score-card[data-player="' + i + '"]');
    if (!card) return;
    card.querySelector('.score-value').textContent = p.score;
    card.querySelector('.score-name').textContent = p.name;
    card.classList.toggle('active', STATE.currentPlayer === i && STATE.phase === 'playing');
    card.classList.toggle('is-ai', !!p.isAI);
  });

  const bag = document.querySelector('#bag-count .bag-value');
  if (bag) bag.textContent = STATE.bagRemaining;

  const banner = document.getElementById('turn-banner');
  if (banner) {
    if (STATE.phase === 'playing') {
      const cur = STATE.players[STATE.currentPlayer];
      let text = cur.isAI ? cur.name + ' thinking…' : cur.name + "'s turn";
      if (STATE.suddenDeathActive) {
        text = 'SUDDEN DEATH — ' + text;
      } else if (STATE.finalRoundStartedBy >= 0) {
        text = 'Final round — ' + text;
      } else if (STATE.targetScore > 0) {
        text += ' · target ' + STATE.targetScore;
      }
      banner.textContent = text;
      banner.style.display = '';
    } else {
      banner.style.display = 'none';
    }
  }
}

function showHUD() {
  document.getElementById('hud').classList.remove('hidden');
  document.getElementById('rack-zone').classList.remove('hidden');
  const bag = document.getElementById('bag-count');
  if (bag) bag.classList.remove('hidden');
}

function hideHUD() {
  document.getElementById('hud').classList.add('hidden');
  document.getElementById('rack-zone').classList.add('hidden');
  const bag = document.getElementById('bag-count');
  if (bag) bag.classList.add('hidden');
}

function shakeBag() {
  const bag = document.getElementById('bag-count');
  if (!bag) return;
  bag.classList.remove('bag-shake');
  void bag.offsetWidth;
  bag.classList.add('bag-shake');
}
