/**
 * File: js/data/ai-casual-blocklist.js
 * Owner: Core
 * Purpose: Words Easy and Medium AI should not play — valid in dictionary but casually
 *          recognized as abbreviations, acronyms, or obscure Scrabble-only words.
 *          Hard AI uses everything. Keep this list tight: only words a casual player
 *          would not recognize as a real word.
 * Depends on: none
 * Used by: ai-player.js (aiWordAllowed)
 */

const AI_CASUAL_BLOCKLIST = new Set([
  // Weird 2-letter Scrabble-only words (abbreviations, obscure particles, Hawaiian lava, etc.)
  'AA', 'AE', 'AG', 'AI', 'AL', 'AR', 'AY',
  'BA', 'BI',
  'DA', 'DE',
  'ED', 'EF', 'EH', 'EL', 'EM', 'EN', 'ER', 'ES', 'ET',
  'FA', 'FE',
  'HM',
  'ID', 'IO',
  'JO',
  'KA', 'KI',
  'LA', 'LI',
  'MA', 'MI', 'MM', 'MU',
  'NA', 'NE', 'NU',
  'OD', 'OE', 'OI', 'OM', 'OO', 'OP', 'OS', 'OU', 'OY',
  'PA', 'PE', 'PI',
  'QI',
  'RE',
  'SH', 'SI',
  'TA', 'TI',
  'UH', 'UM', 'UN', 'UR', 'UT',
  'WO',
  'XI', 'XU',
  'YA', 'YE',
  'ZA',
  // Obscure 3-letter Scrabble words (technical biology/geography/foreign loanwords)
  'MOR', 'MOA', 'UDO', 'URD', 'OCA', 'OKA', 'ORA', 'ORC',
  'AAH', 'AAL', 'ABA', 'AGA', 'AHI', 'AIT', 'ALA',
  'AMA', 'ANE', 'ANI', 'ARB', 'ARF', 'AUA', 'AVA', 'AVO', 'AWA',
  'BAL', 'BAP', 'BIS',
  'DAK', 'DIF', 'DSO', 'DUI',
  'EAU', 'EFS', 'ERN', 'ERS', 'ETH', 'EUK',
  'FAH', 'FAP', 'FAS', 'FAW', 'FEG', 'FES', 'FEU', 'FEZ', 'FID',
  'FON', 'FOU', 'FOY', 'FRA', 'FUB', 'FUD', 'FUG',
  'GAE', 'GAM', 'GAU', 'GED', 'GEO', 'GEY', 'GHI', 'GIB', 'GID',
  'GIE', 'GIF', 'GIO', 'GIP', 'GIS', 'GJU', 'GOA', 'GOE', 'GON',
  'GOR', 'GOS', 'GOV', 'GOX', 'GOY', 'GUL'
]);

function aiWordAllowed(word, difficulty) {
  if (difficulty === 'hard') return true;
  return !AI_CASUAL_BLOCKLIST.has(word.toUpperCase());
}
