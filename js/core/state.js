/**
 * File: js/core/state.js
 * Owner: Core
 * Purpose: Central game state — board (with stacks), racks, scores, turn, phase, pending placements.
 * Depends on: board-data.js
 * Used by: everything
 */

const STATE = {
  // board[r][c] = array of tiles (stack). Bottom of stack is index 0. Empty cell = [].
  // Each tile: { letter: 'A', value: 1, blank: false, placedBy: 0|1 }
  board: null,

  // Dynamic — [P1..Pn]. Size set by numPlayers at game start. Each: { rack, score, name, isAI }
  players: [],

  // Number of players this game (2-4). Set at game start.
  numPlayers: 2,

  // 0-indexed seat; wraps modulo numPlayers on turn advance.
  currentPlayer: 0,

  // 'menu' | 'playing' | 'paused' | 'animating' | 'gameover'
  phase: 'menu',

  // 'flat' | 'stack' — what this turn's placement does
  placementMode: 'flat',

  // Pending placements this turn: [{ rackIdx, row, col, letter, value, blank }]
  pending: [],

  // First move must cross center
  isFirstMove: true,

  // Consecutive passes (game ends after 6)
  consecutivePasses: 0,

  // Tile bag remaining count (driven by tile-bag.js)
  bagRemaining: 100,

  // Game mode: 'standard' (bag-empty end) | 'quick' (first to 200) | 'blitz' (first to 100)
  gameMode: 'standard',

  // Target score for quick/blitz modes. 0 for standard.
  targetScore: 0,

  // When target is crossed, we enter "final round" — every remaining player still gets
  // a turn to reply. Stored as the seat index that MUST be the next turn-start, and
  // triggers endGame after wrap-around to that seat.
  finalRoundStartedBy: -1,

  // Sudden Death: after Final Round ties at top, only tied players play one turn each.
  // suddenDeathActive: bool. eligibleSeats: Set of seat indexes still in contention.
  // sdRoundStartSeat: first seat to play in the current SD round (round ends when we loop back).
  suddenDeathActive: false,
  eligibleSeats: null,
  sdRoundStartSeat: -1,

  // AI difficulty for 1-Player mode: 'easy' | 'medium' | 'hard'
  aiDifficulty: 'easy',

  // Subscribers
  listeners: []
};

function initState(numPlayers) {
  const n = Math.max(2, Math.min(4, numPlayers || 2));
  const board = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    const row = [];
    for (let c = 0; c < BOARD_SIZE; c++) row.push([]);
    board.push(row);
  }
  STATE.board = board;
  STATE.numPlayers = n;
  STATE.players = [];
  for (let i = 0; i < n; i++) {
    STATE.players.push({ rack: [], score: 0, name: 'P' + (i + 1), isAI: false });
  }
  STATE.currentPlayer = 0;
  STATE.placementMode = 'flat';
  STATE.pending = [];
  STATE.isFirstMove = true;
  STATE.consecutivePasses = 0;
  STATE.finalRoundStartedBy = -1;
  STATE.suddenDeathActive = false;
  STATE.eligibleSeats = null;
  STATE.sdRoundStartSeat = -1;
}

function getTopTile(row, col) {
  const stack = STATE.board[row][col];
  return stack.length === 0 ? null : stack[stack.length - 1];
}

function getStackHeight(row, col) {
  return STATE.board[row][col].length;
}

function isEmptyCell(row, col) {
  return STATE.board[row][col].length === 0;
}

function subscribe(fn) {
  STATE.listeners.push(fn);
}

function notify(event, payload) {
  STATE.listeners.forEach(fn => {
    try { fn(event, payload); } catch (e) { console.error('listener', e); }
  });
}

/**
 * Net-ready serializer. Returns a plain object representing the whole game state.
 * A future networking layer can broadcast/receive this. Not used in-session today.
 */
function serializeState() {
  return {
    numPlayers: STATE.numPlayers,
    currentPlayer: STATE.currentPlayer,
    phase: STATE.phase,
    isFirstMove: STATE.isFirstMove,
    consecutivePasses: STATE.consecutivePasses,
    bagRemaining: STATE.bagRemaining,
    board: STATE.board.map(row => row.map(stack => stack.map(t => ({
      letter: t.letter, value: t.value, blank: t.blank, placedBy: t.placedBy
    })))),
    players: STATE.players.map(p => ({
      name: p.name, score: p.score, isAI: p.isAI,
      rack: p.rack.map(t => ({ letter: t.letter, value: t.value, blank: t.blank }))
    }))
  };
}

/**
 * Net-ready: serialize a turn event for broadcast. Future-use hook.
 */
function serializeTurn(playerIdx, pending, mode) {
  return { type: 'turn', playerIdx, mode, pending: pending.map(p => ({
    row: p.row, col: p.col, letter: p.letter, value: p.value, blank: p.blank
  })) };
}
