/**
 * File: js/world/board-view.js
 * Owner: Core
 * Purpose: 3D visualization of the board state — spawns tile meshes, manages ghost previews, raycasts touches to cells.
 * Depends on: THREE, scene.js, board-data.js, state.js, board-factory.js, tile-factory.js
 * Used by: boot.js, input.js, tile-animator.js
 */

const BOARD_VIEW = {
  root: null,
  boardMesh: null,
  tilesRoot: null,              // group holding all placed tile meshes
  ghostRoot: null,              // group holding ghost preview tiles
  cellGrid: [],                 // [row][col] = invisible plane mesh for raycast
  tileGrid: [],                 // [row][col] = array of meshes matching STATE.board stack
  ghostGrid: {},                // key 'r,c' -> ghost mesh
  raycaster: null,
  hoverHighlight: null
};

function initBoardView() {
  BOARD_VIEW.root = new THREE.Group();
  WORLD.scene.add(BOARD_VIEW.root);

  BOARD_VIEW.boardMesh = createBoardMesh();
  BOARD_VIEW.root.add(BOARD_VIEW.boardMesh);

  BOARD_VIEW.tilesRoot = new THREE.Group();
  BOARD_VIEW.root.add(BOARD_VIEW.tilesRoot);

  BOARD_VIEW.ghostRoot = new THREE.Group();
  BOARD_VIEW.root.add(BOARD_VIEW.ghostRoot);

  // Invisible planes per cell for raycast hit-testing
  const planeGeo = new THREE.PlaneGeometry(CELL_SIZE, CELL_SIZE);
  const planeMat = new THREE.MeshBasicMaterial({ visible: false });
  for (let r = 0; r < BOARD_SIZE; r++) {
    BOARD_VIEW.cellGrid.push([]);
    BOARD_VIEW.tileGrid.push([]);
    for (let c = 0; c < BOARD_SIZE; c++) {
      const plane = new THREE.Mesh(planeGeo, planeMat);
      const pos = cellToWorld(r, c);
      plane.position.set(pos.x, 0.5, pos.z);
      plane.rotation.x = -Math.PI / 2;
      plane.userData.row = r;
      plane.userData.col = c;
      BOARD_VIEW.root.add(plane);
      BOARD_VIEW.cellGrid[r].push(plane);
      BOARD_VIEW.tileGrid[r].push([]);
    }
  }

  // Hover highlight square
  const hoverGeo = new THREE.PlaneGeometry(CELL_SIZE * 0.95, CELL_SIZE * 0.95);
  BOARD_VIEW.hoverHighlight = new THREE.Mesh(hoverGeo, MATERIALS.cellHover);
  BOARD_VIEW.hoverHighlight.rotation.x = -Math.PI / 2;
  BOARD_VIEW.hoverHighlight.visible = false;
  BOARD_VIEW.root.add(BOARD_VIEW.hoverHighlight);

  BOARD_VIEW.raycaster = new THREE.Raycaster();
}

/**
 * Spawn a tile mesh at board position (optionally at a specific stack height for visual stacking).
 */
function spawnTileAt(row, col, letter, blank, placedBy, stackIdx) {
  const mesh = createTileMesh(letter, blank, placedBy);
  const pos = cellToWorld(row, col);
  const y = 0.15 + stackIdx * TILE_HEIGHT;
  mesh.position.set(pos.x, y, pos.z);
  BOARD_VIEW.tilesRoot.add(mesh);
  BOARD_VIEW.tileGrid[row][col].push(mesh);
  return mesh;
}

/**
 * Show or update a ghost preview at a cell. If cell occupied, ghost sits on top of stack.
 */
function showGhostAt(row, col, letter, blank) {
  const key = row + ',' + col;
  const prem = getPremium(row, col);
  let ghost = BOARD_VIEW.ghostGrid[key];
  if (!ghost) {
    ghost = createGhostTileMesh(letter, blank, prem);
    BOARD_VIEW.ghostRoot.add(ghost);
    BOARD_VIEW.ghostGrid[key] = ghost;
  } else {
    // Replace if letter changed
    BOARD_VIEW.ghostRoot.remove(ghost);
    ghost = createGhostTileMesh(letter, blank, prem);
    BOARD_VIEW.ghostRoot.add(ghost);
    BOARD_VIEW.ghostGrid[key] = ghost;
  }
  const pos = cellToWorld(row, col);
  const stackH = getStackHeight(row, col);
  const y = 0.15 + stackH * TILE_HEIGHT;
  ghost.position.set(pos.x, y, pos.z);
}

function clearGhosts() {
  for (const key in BOARD_VIEW.ghostGrid) {
    BOARD_VIEW.ghostRoot.remove(BOARD_VIEW.ghostGrid[key]);
  }
  BOARD_VIEW.ghostGrid = {};
}

function clearGhostAt(row, col) {
  const key = row + ',' + col;
  if (BOARD_VIEW.ghostGrid[key]) {
    BOARD_VIEW.ghostRoot.remove(BOARD_VIEW.ghostGrid[key]);
    delete BOARD_VIEW.ghostGrid[key];
  }
}

function setHover(row, col) {
  if (row == null) {
    BOARD_VIEW.hoverHighlight.visible = false;
    return;
  }
  const pos = cellToWorld(row, col);
  BOARD_VIEW.hoverHighlight.position.set(pos.x, 0.04, pos.z);
  BOARD_VIEW.hoverHighlight.visible = true;
}

/**
 * Raycast screen coords (0-1 NDC) to a cell. Returns {row, col} or null.
 */
function raycastCell(ndcX, ndcY) {
  if (!CAMERA.cam) return null;
  BOARD_VIEW.raycaster.setFromCamera({ x: ndcX, y: ndcY }, CAMERA.cam);
  const planes = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) planes.push(BOARD_VIEW.cellGrid[r][c]);
  }
  const hits = BOARD_VIEW.raycaster.intersectObjects(planes, false);
  if (hits.length === 0) return null;
  return { row: hits[0].object.userData.row, col: hits[0].object.userData.col };
}

function resetBoardView() {
  // Clear all placed tile meshes
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      for (const m of BOARD_VIEW.tileGrid[r][c]) BOARD_VIEW.tilesRoot.remove(m);
      BOARD_VIEW.tileGrid[r][c] = [];
    }
  }
  clearGhosts();
  setHover(null);
}
