/**
 * File: js/core/dictionary.js
 * Owner: Core
 * Purpose: Load TWL-style word list from /assets/data/dictionary.txt into a Set, provide isValidWord().
 * Depends on: none
 * Used by: rules.js, ai-player.js, boot.js
 */

const DICT = {
  words: null,  // Set of uppercase strings
  ready: false,
  loading: null
};

function loadDictionary() {
  if (DICT.loading) return DICT.loading;
  DICT.loading = fetch('assets/data/dictionary.txt')
    .then(r => {
      if (!r.ok) throw new Error('dict fetch failed: ' + r.status);
      return r.text();
    })
    .then(txt => {
      const lines = txt.split(/\r?\n/);
      const set = new Set();
      for (let i = 0; i < lines.length; i++) {
        const w = lines[i].trim();
        if (w) set.add(w);
      }
      DICT.words = set;
      DICT.ready = true;
      console.log('Dictionary loaded:', set.size, 'words');
      return set;
    })
    .catch(err => {
      console.error('Dictionary load failed, falling back to minimal:', err);
      // Minimal fallback so game is still playable if dict file missing
      const fallback = new Set(['HELLO','WORLD','STACK','WORD','CAT','DOG','RUN','SUN',
        'YES','NO','IT','IS','AT','TO','GO','DO','BE','WE','HE','SHE','THE','AND',
        'OR','IF','OF','IN','ON','UP','AS','AN','A','I']);
      DICT.words = fallback;
      DICT.ready = true;
      return fallback;
    });
  return DICT.loading;
}

function isValidWord(word) {
  if (!DICT.ready || !word) return false;
  if (word.length < 2) return false;
  return DICT.words.has(word.toUpperCase());
}
