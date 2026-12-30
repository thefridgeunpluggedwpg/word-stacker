/**
 * File: js/core/storage.js
 * Owner: Core
 * Purpose: Safe localStorage wrapper for persisting options. Fails silently if storage unavailable.
 * Depends on: none
 * Used by: options-ui.js, audio.js, haptics.js
 */

const STORAGE_KEY = 'word-stacker-options';

const DEFAULT_OPTIONS = {
  musicVolume: 60,
  sfxVolume: 80,
  vibrate: true
};

function loadOptions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_OPTIONS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_OPTIONS, ...parsed };
  } catch (e) {
    return { ...DEFAULT_OPTIONS };
  }
}

function saveOptions(opts) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(opts));
  } catch (e) {
    // silent
  }
}
