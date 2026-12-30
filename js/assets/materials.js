/**
 * File: js/assets/materials.js
 * Owner: Designer
 * Purpose: Shared THREE.Material instances for tiles, board, premium squares. Single look source of truth.
 * Depends on: THREE (global)
 * Used by: tile-factory.js, board-factory.js
 */

const MATERIALS = {};

function initMaterials() {
  // Wooden tile top face — warm richer wood tone, less pale cream
  MATERIALS.tileTop = new THREE.MeshStandardMaterial({
    color: 0xc4935a,
    roughness: 0.65,
    metalness: 0.05
  });
  MATERIALS.tileTopHighlight = new THREE.MeshStandardMaterial({
    color: 0xd4a566,
    roughness: 0.55,
    metalness: 0.1,
    emissive: 0x664020,
    emissiveIntensity: 0.15
  });
  MATERIALS.tileSide = new THREE.MeshStandardMaterial({
    color: 0x8b5a2b,
    roughness: 0.8,
    metalness: 0.05
  });
  MATERIALS.tileBottom = new THREE.MeshStandardMaterial({
    color: 0x5a3410,
    roughness: 0.92
  });

  // Player colors for the thin edge band that shows who placed a tile
  MATERIALS.tileP1Edge = new THREE.MeshStandardMaterial({
    color: 0x4a8fd0, roughness: 0.6, metalness: 0.3
  });
  MATERIALS.tileP2Edge = new THREE.MeshStandardMaterial({
    color: 0xd04a4a, roughness: 0.6, metalness: 0.3
  });

  // Board felt
  MATERIALS.boardFelt = new THREE.MeshStandardMaterial({
    color: 0x1a3418,
    roughness: 0.95,
    metalness: 0
  });
  MATERIALS.boardFrame = new THREE.MeshStandardMaterial({
    color: 0x3a2410,
    roughness: 0.8,
    metalness: 0.15
  });

  // Premium square tints
  MATERIALS.premDL = new THREE.MeshStandardMaterial({
    color: 0x3a6db3, roughness: 0.9, transparent: true, opacity: 0.85
  });
  MATERIALS.premTL = new THREE.MeshStandardMaterial({
    color: 0x1e4578, roughness: 0.9, transparent: true, opacity: 0.85
  });
  MATERIALS.premDW = new THREE.MeshStandardMaterial({
    color: 0xc05868, roughness: 0.9, transparent: true, opacity: 0.85
  });
  MATERIALS.premTW = new THREE.MeshStandardMaterial({
    color: 0x8a2030, roughness: 0.9, transparent: true, opacity: 0.85
  });
  MATERIALS.premCenter = new THREE.MeshStandardMaterial({
    color: 0xffd98b, roughness: 0.7, metalness: 0.4,
    emissive: 0x664020, emissiveIntensity: 0.3
  });

  // Cursor/ghost highlight
  MATERIALS.ghost = new THREE.MeshStandardMaterial({
    color: 0xffd98b, roughness: 0.5, metalness: 0.3,
    transparent: true, opacity: 0.55,
    emissive: 0x664020, emissiveIntensity: 0.4
  });
  MATERIALS.cellHover = new THREE.MeshBasicMaterial({
    color: 0xffd98b, transparent: true, opacity: 0.25
  });
}

function getPremiumMaterial(premType) {
  switch (premType) {
    case PREMIUM.DL: return MATERIALS.premDL;
    case PREMIUM.TL: return MATERIALS.premTL;
    case PREMIUM.DW: return MATERIALS.premDW;
    case PREMIUM.TW: return MATERIALS.premTW;
    default: return MATERIALS.boardFelt;
  }
}
