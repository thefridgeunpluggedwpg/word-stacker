/**
 * File: js/assets/board-factory.js
 * Owner: Designer
 * Purpose: Build the 3D board — felt plate, grid of 225 premium-square insets, frame border, center star.
 * Depends on: THREE, materials.js, board-data.js
 * Used by: board-view.js
 */

const CELL_SIZE = 1.0;
const BOARD_HALF = (BOARD_SIZE * CELL_SIZE) / 2;
const FRAME_THICKNESS = 0.6;

function cellToWorld(row, col) {
  // Row 0 is at -Z (top), row 14 at +Z (bottom) in table space
  const x = (col - (BOARD_SIZE - 1) / 2) * CELL_SIZE;
  const z = (row - (BOARD_SIZE - 1) / 2) * CELL_SIZE;
  return { x, z };
}

function createBoardMesh() {
  const root = new THREE.Group();

  // Extended table surface — large wooden plane that fills the viewport around the board
  // so there's no black void on portrait orientations when looking overhead.
  const tableMat = new THREE.MeshStandardMaterial({
    color: 0x2a1a0c,
    roughness: 0.88,
    metalness: 0.05
  });
  const tableGeo = new THREE.PlaneGeometry(60, 60);
  const table = new THREE.Mesh(tableGeo, tableMat);
  table.rotation.x = -Math.PI / 2;
  table.position.y = -0.25;
  table.receiveShadow = true;
  root.add(table);

  // Felt base plate
  const feltGeo = new THREE.BoxGeometry(BOARD_SIZE * CELL_SIZE, 0.2, BOARD_SIZE * CELL_SIZE);
  const felt = new THREE.Mesh(feltGeo, MATERIALS.boardFelt);
  felt.position.y = -0.12;
  felt.receiveShadow = true;
  root.add(felt);

  // Wood frame (four rails)
  const frameMat = MATERIALS.boardFrame;
  const frameH = 0.35;
  const frameRail = (len) => new THREE.BoxGeometry(len, frameH, FRAME_THICKNESS);

  const halfPlusFrame = BOARD_HALF + FRAME_THICKNESS * 0.5;
  const frameLen = BOARD_SIZE * CELL_SIZE + FRAME_THICKNESS * 2;

  const top = new THREE.Mesh(frameRail(frameLen), frameMat);
  top.position.set(0, frameH * 0.5 - 0.12, -halfPlusFrame);
  top.castShadow = true; top.receiveShadow = true;
  root.add(top);

  const bot = new THREE.Mesh(frameRail(frameLen), frameMat);
  bot.position.set(0, frameH * 0.5 - 0.12, halfPlusFrame);
  bot.castShadow = true; bot.receiveShadow = true;
  root.add(bot);

  const railZLen = BOARD_SIZE * CELL_SIZE;
  const left = new THREE.Mesh(new THREE.BoxGeometry(FRAME_THICKNESS, frameH, railZLen), frameMat);
  left.position.set(-halfPlusFrame, frameH * 0.5 - 0.12, 0);
  left.castShadow = true; left.receiveShadow = true;
  root.add(left);

  const right = new THREE.Mesh(new THREE.BoxGeometry(FRAME_THICKNESS, frameH, railZLen), frameMat);
  right.position.set(halfPlusFrame, frameH * 0.5 - 0.12, 0);
  right.castShadow = true; right.receiveShadow = true;
  root.add(right);

  // Premium square tiles (raised insets)
  const cellGeo = new THREE.BoxGeometry(CELL_SIZE * 0.92, 0.04, CELL_SIZE * 0.92);
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const prem = getPremium(r, c);
      if (prem === PREMIUM.NONE && !isCenter(r, c)) {
        // Plain cell — subtle grid line via thin square
        const plainGeo = new THREE.BoxGeometry(CELL_SIZE * 0.88, 0.02, CELL_SIZE * 0.88);
        const plain = new THREE.Mesh(plainGeo, MATERIALS.boardFelt);
        const pos = cellToWorld(r, c);
        plain.position.set(pos.x, -0.01, pos.z);
        plain.receiveShadow = true;
        root.add(plain);
        continue;
      }

      let mat;
      if (isCenter(r, c)) {
        mat = MATERIALS.premCenter;
      } else {
        mat = getPremiumMaterial(prem);
      }
      const inset = new THREE.Mesh(cellGeo, mat);
      const pos = cellToWorld(r, c);
      inset.position.set(pos.x, 0.0, pos.z);
      inset.receiveShadow = true;
      root.add(inset);

      // Premium label — tiny canvas texture
      const label = makePremiumLabel(prem, isCenter(r, c));
      if (label) {
        label.position.set(pos.x, 0.025, pos.z);
        label.rotation.x = -Math.PI / 2;
        root.add(label);
      }
    }
  }

  return root;
}

function makePremiumLabel(premType, center) {
  let text = '';
  if (center) text = '★';
  else if (premType === PREMIUM.DL) text = 'DL';
  else if (premType === PREMIUM.TL) text = 'TL';
  else if (premType === PREMIUM.DW) text = 'DW';
  else if (premType === PREMIUM.TW) text = 'TW';
  if (!text) return null;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.font = center ? 'bold 96px sans-serif' : 'bold 56px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, size * 0.5, size * 0.5);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  const geo = new THREE.PlaneGeometry(CELL_SIZE * 0.75, CELL_SIZE * 0.75);
  return new THREE.Mesh(geo, mat);
}
