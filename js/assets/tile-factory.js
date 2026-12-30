/**
 * File: js/assets/tile-factory.js
 * Owner: Designer
 * Purpose: Build a 3D letter tile — wooden block with letter + point value rendered via canvas texture.
 *          Per-letter textures cached so rebuilds are cheap.
 * Depends on: THREE, materials.js, letter-data.js
 * Used by: board-view.js, tile-animator.js
 */

const TILE_SIZE = 0.9;
const TILE_HEIGHT = 0.22;
const TILE_BEVEL = 0.06;

const LETTER_TEXTURE_CACHE = {};

function makeLetterTexture(letter, blank) {
  const key = (blank ? 'B_' : '') + letter;
  if (LETTER_TEXTURE_CACHE[key]) return LETTER_TEXTURE_CACHE[key];

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Warm wood-grain gradient — amber to deep honey
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#d8a565');
  grad.addColorStop(0.5, '#c08048');
  grad.addColorStop(1, '#a56535');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Pronounced wood grain lines
  ctx.strokeStyle = 'rgba(90, 50, 18, 0.22)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 22; i++) {
    ctx.beginPath();
    const y = (i / 22) * size + (Math.random() - 0.5) * 4;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(size * 0.3, y + 5, size * 0.7, y - 5, size, y);
    ctx.stroke();
  }

  // A few darker knots/streaks
  ctx.strokeStyle = 'rgba(60, 30, 10, 0.15)';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    const y = Math.random() * size;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(size * 0.2, y + 8, size * 0.6, y - 3, size, y + 2);
    ctx.stroke();
  }

  // Letter
  ctx.fillStyle = blank ? 'rgba(50, 25, 10, 0.3)' : '#2a1608';
  ctx.font = 'bold 168px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const displayLetter = letter === '_' ? '' : letter;
  ctx.fillText(displayLetter, size * 0.5, size * 0.48);

  // Point value bottom-right
  if (!blank && letter !== '_') {
    const value = getLetterValue(letter);
    ctx.font = 'bold 48px -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#3a1e08';
    ctx.fillText(value, size * 0.94, size * 0.96);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  LETTER_TEXTURE_CACHE[key] = tex;
  return tex;
}

/**
 * Create a tile mesh group.
 * @param {string} letter - 'A'-'Z' or '_'
 * @param {boolean} blank
 * @param {number} placedBy - 0 or 1, or -1 for ghost
 * @param {number} premiumType - optional PREMIUM.* constant; adds a subtle colored rim
 * @returns THREE.Group
 */
function createTileMesh(letter, blank, placedBy, premiumType) {
  const g = new THREE.Group();

  const w = TILE_SIZE;
  const h = TILE_HEIGHT;

  // Main body (slightly inset from top+bottom bevel illusion)
  const bodyGeo = new THREE.BoxGeometry(w, h, w);
  const sideMat = MATERIALS.tileSide;
  const topTex = makeLetterTexture(letter, blank);
  const topMat = new THREE.MeshStandardMaterial({
    map: topTex,
    roughness: 0.55,
    metalness: 0.05
  });

  // Box materials: [+x, -x, +y (top), -y (bottom), +z, -z]
  const materials = [
    sideMat, sideMat,
    topMat, MATERIALS.tileBottom,
    sideMat, sideMat
  ];
  const body = new THREE.Mesh(bodyGeo, materials);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Thin edge band showing which player placed it (bottom edge)
  if (placedBy === 0 || placedBy === 1) {
    const bandGeo = new THREE.BoxGeometry(w * 1.01, h * 0.12, w * 1.01);
    const bandMat = placedBy === 0 ? MATERIALS.tileP1Edge : MATERIALS.tileP2Edge;
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.y = -h * 0.42;
    g.add(band);
  }

  // Premium rim on committed tiles — bright enough to read as a bonus indicator
  // when the board fills up with tiles covering all the DL/TL/DW/TW squares.
  if (premiumType && premiumType !== PREMIUM.NONE) {
    const rimColors = {
      [PREMIUM.DL]: 0x4a9be0,
      [PREMIUM.TL]: 0x1e4578,
      [PREMIUM.DW]: 0xe8768a,
      [PREMIUM.TW]: 0xd03040
    };
    const color = rimColors[premiumType] || 0xffd98b;
    const rimMat = new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 1.1,
      transparent: true, opacity: 0.95
    });
    // Rim hugs the top edge of the tile, visible from above
    const rimGeo = new THREE.BoxGeometry(w * 1.06, h * 0.14, w * 1.06);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.y = h * 0.42;  // near top of tile so overhead view sees it clearly
    g.add(rim);
  }

  g.userData.letter = letter;
  g.userData.blank = blank;
  g.userData.placedBy = placedBy;

  return g;
}

function createGhostTileMesh(letter, blank, premiumType) {
  const g = new THREE.Group();
  const w = TILE_SIZE;
  const h = TILE_HEIGHT;
  const geo = new THREE.BoxGeometry(w, h, w);
  const mat = MATERIALS.ghost.clone();
  const topTex = makeLetterTexture(letter, blank);
  const topMat = new THREE.MeshStandardMaterial({
    map: topTex, transparent: true, opacity: 0.65,
    emissive: 0x664020, emissiveIntensity: 0.3
  });
  const mesh = new THREE.Mesh(geo, [mat, mat, topMat, mat, mat, mat]);
  g.add(mesh);

  // Premium-bonus rim — a glowing ring around the tile that telegraphs the bonus
  // without needing the DL/TL/DW/TW text labels on the square.
  if (premiumType && premiumType !== PREMIUM.NONE) {
    const rimColors = {
      [PREMIUM.DL]: 0x4a9be0,  // light blue
      [PREMIUM.TL]: 0x1e4578,  // dark blue
      [PREMIUM.DW]: 0xe8768a,  // pink
      [PREMIUM.TW]: 0xd03040   // deep red
    };
    const color = rimColors[premiumType] || 0xffd98b;
    const rimMat = new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 1.2,
      transparent: true, opacity: 0.9
    });
    const rimGeo = new THREE.BoxGeometry(w * 1.08, h * 0.22, w * 1.08);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.y = -h * 0.22;
    g.add(rim);
  }

  g.userData.isGhost = true;
  return g;
}
