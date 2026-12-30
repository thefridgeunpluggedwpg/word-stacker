/**
 * File: js/core/tile-bag.js
 * Owner: Core
 * Purpose: Tile bag — build from LETTER_DATA, shuffle, draw N, refill racks.
 * Depends on: letter-data.js, state.js
 * Used by: turn-controller.js, boot.js
 */

const BAG = {
  tiles: []  // array of { letter, value, blank }
};

function buildBag() {
  BAG.tiles = [];
  for (const letter in LETTER_DATA) {
    const data = LETTER_DATA[letter];
    for (let i = 0; i < data.count; i++) {
      BAG.tiles.push({
        letter: letter === '_' ? '_' : letter,
        value: data.value,
        blank: letter === '_'
      });
    }
  }
  shuffleBag();
  STATE.bagRemaining = BAG.tiles.length;
}

function shuffleBag() {
  for (let i = BAG.tiles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [BAG.tiles[i], BAG.tiles[j]] = [BAG.tiles[j], BAG.tiles[i]];
  }
}

function drawFromBag(n) {
  const drawn = [];
  for (let i = 0; i < n && BAG.tiles.length > 0; i++) {
    drawn.push(BAG.tiles.pop());
  }
  STATE.bagRemaining = BAG.tiles.length;
  return drawn;
}

function refillRack(playerIdx) {
  const player = STATE.players[playerIdx];
  const needed = 7 - player.rack.length;
  if (needed <= 0) return;
  const drawn = drawFromBag(needed);
  player.rack.push(...drawn);
}

function returnTilesToBag(tiles) {
  BAG.tiles.push(...tiles);
  shuffleBag();
  STATE.bagRemaining = BAG.tiles.length;
}

function bagIsEmpty() {
  return BAG.tiles.length === 0;
}
