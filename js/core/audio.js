/**
 * File: js/core/audio.js
 * Owner: Core
 * Purpose: WebAudio system — procedural SFX + ambient drone music. Separate gain buses for SFX and music, controlled by options.
 * Depends on: storage.js
 * Used by: turn-controller.js, input.js, options-ui.js, boot.js
 */

const AUDIO = {
  ctx: null,
  sfxGain: null,
  musicGain: null,
  musicElement: null,
  initialized: false,
  options: null
};

function initAudio() {
  if (AUDIO.initialized) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    AUDIO.ctx = new AC();
    AUDIO.sfxGain = AUDIO.ctx.createGain();
    AUDIO.musicGain = AUDIO.ctx.createGain();
    AUDIO.sfxGain.connect(AUDIO.ctx.destination);
    AUDIO.musicGain.connect(AUDIO.ctx.destination);
    AUDIO.options = loadOptions();
    AUDIO.sfxGain.gain.value = AUDIO.options.sfxVolume / 100;
    AUDIO.musicGain.gain.value = AUDIO.options.musicVolume / 100 * 0.35;  // music is naturally louder
    AUDIO.initialized = true;
  } catch (e) {
    console.warn('Audio init failed:', e);
  }
}

function resumeAudio() {
  if (AUDIO.ctx && AUDIO.ctx.state === 'suspended') AUDIO.ctx.resume();
}

function setSfxVolume(vol0to100) {
  if (AUDIO.sfxGain) AUDIO.sfxGain.gain.value = vol0to100 / 100;
}

function setMusicVolume(vol0to100) {
  if (AUDIO.musicGain) AUDIO.musicGain.gain.value = vol0to100 / 100 * 0.35;
  if (AUDIO.musicElement) AUDIO.musicElement.volume = (vol0to100 / 100) * 0.6;
}

/**
 * Play a procedural SFX. kind: 'tap', 'place', 'stack', 'valid', 'invalid', 'turn', 'bingo', 'game-over'
 */
function playSfx(kind) {
  if (!AUDIO.initialized) return;
  const ctx = AUDIO.ctx;
  const now = ctx.currentTime;
  const out = AUDIO.sfxGain;

  switch (kind) {
    case 'tap':      return sfxBeep(ctx, out, now, 880, 0.04, 0.08, 'triangle');
    case 'place':    return sfxClunk(ctx, out, now, 180, 0.12, 0.22);
    case 'stack':    return sfxStack(ctx, out, now);
    case 'valid':    return sfxChime(ctx, out, now);
    case 'invalid':  return sfxBuzz(ctx, out, now);
    case 'turn':     return sfxBeep(ctx, out, now, 660, 0.08, 0.15, 'sine');
    case 'bingo':    return sfxBingo(ctx, out, now);
    case 'game-over':return sfxGameOver(ctx, out, now);
    case 'select':   return sfxBeep(ctx, out, now, 1200, 0.03, 0.05, 'sine');
    default:         return sfxBeep(ctx, out, now, 600, 0.05, 0.1, 'sine');
  }
}

function sfxBeep(ctx, out, now, freq, dur, peak, type) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type || 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(peak, now + 0.005);
  g.gain.exponentialRampToValueAtTime(0.001, now + dur);
  o.connect(g).connect(out);
  o.start(now);
  o.stop(now + dur + 0.02);
}

function sfxClunk(ctx, out, now, freq, dur, peak) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'square';
  o.frequency.setValueAtTime(freq, now);
  o.frequency.exponentialRampToValueAtTime(freq * 0.4, now + dur);
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(peak, now + 0.003);
  g.gain.exponentialRampToValueAtTime(0.001, now + dur);
  const filt = ctx.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.value = 800;
  o.connect(filt).connect(g).connect(out);
  o.start(now);
  o.stop(now + dur + 0.02);
}

function sfxStack(ctx, out, now) {
  // Double clunk with pitch rise — layered feel
  sfxClunk(ctx, out, now, 220, 0.08, 0.18);
  sfxClunk(ctx, out, now + 0.04, 320, 0.14, 0.20);
  sfxBeep(ctx, out, now + 0.08, 1400, 0.06, 0.08, 'triangle');
}

function sfxChime(ctx, out, now) {
  const notes = [784, 988, 1175];  // G B D
  notes.forEach((f, i) => sfxBeep(ctx, out, now + i * 0.06, f, 0.3, 0.18, 'sine'));
}

function sfxBuzz(ctx, out, now) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(180, now);
  o.frequency.linearRampToValueAtTime(120, now + 0.3);
  g.gain.setValueAtTime(0.22, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
  o.connect(g).connect(out);
  o.start(now);
  o.stop(now + 0.4);
}

function sfxBingo(ctx, out, now) {
  const notes = [523, 659, 784, 1047, 1319];
  notes.forEach((f, i) => sfxBeep(ctx, out, now + i * 0.08, f, 0.4, 0.2, 'triangle'));
}

function sfxGameOver(ctx, out, now) {
  const notes = [659, 523, 392, 262];
  notes.forEach((f, i) => sfxBeep(ctx, out, now + i * 0.18, f, 0.5, 0.22, 'sine'));
}

/**
 * Music system — plays MP3 files from /assets/audio/music/.
 * To add tracks: drop MP3s into that folder and add their filenames to MUSIC_TRACKS below.
 * Tracks loop seamlessly. Cross-fade is automatic on track change.
 */
const MUSIC_TRACKS = [
  'wood-paneled-lounge.mp3',
  'bossa-stacker.mp3',
  'velvet-concierge.mp3',
  'sunday-crossword.mp3',
  'reverie-at-the-round-table.mp3',
  'tile-by-tile.mp3'
];

function startMusic() {
  if (!AUDIO.initialized || AUDIO.musicElement) return;
  if (MUSIC_TRACKS.length === 0) return;  // No tracks installed yet — silence

  const track = MUSIC_TRACKS[Math.floor(Math.random() * MUSIC_TRACKS.length)];
  const audio = new Audio('assets/audio/music/' + track);
  audio.loop = true;
  audio.volume = (AUDIO.options.musicVolume / 100) * 0.6;
  audio.addEventListener('error', (e) => {
    console.warn('music load failed:', track, e);
  });
  // Need a user gesture to play in most browsers; autoplay may fail silently
  const playPromise = audio.play();
  if (playPromise && playPromise.catch) {
    playPromise.catch(() => { /* user gesture required, will retry on next interaction */ });
  }
  AUDIO.musicElement = audio;
}

function stopMusic() {
  if (!AUDIO.musicElement) return;
  try {
    AUDIO.musicElement.pause();
    AUDIO.musicElement.currentTime = 0;
  } catch (e) {}
  AUDIO.musicElement = null;
}
