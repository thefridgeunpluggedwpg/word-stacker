/**
 * File: js/ui/debug-overlay.js
 * Owner: QA
 * Purpose: On-screen debug log so phone-testing can show what's happening.
 *          Toggled with ?debug=1 in URL or triple-tap the top-right corner.
 * Depends on: none
 * Used by: boot.js
 */

const DEBUG = {
  enabled: false,
  el: null,
  lines: [],
  maxLines: 14,
  cornerTaps: 0,
  cornerTapTimer: null
};

function initDebug() {
  // Default OFF for ship-clean builds. Add ?debug=1 to URL to enable.
  const params = new URLSearchParams(window.location.search);
  if (params.get('debug') === '1') DEBUG.enabled = true;

  const el = document.createElement('div');
  el.id = 'debug-overlay';
  el.style.cssText = [
    'position:fixed', 'top:0', 'left:0', 'right:0',
    'max-height:40vh', 'overflow-y:auto',
    'background:rgba(0,0,0,0.85)', 'color:#0f0',
    'font-family:monospace', 'font-size:10px',
    'padding:4px 8px', 'z-index:9999',
    'pointer-events:none',
    'border-bottom:1px solid #0f0',
    'display:none',
    'white-space:pre-wrap'
  ].join(';');
  document.body.appendChild(el);
  DEBUG.el = el;
  if (DEBUG.enabled) el.style.display = 'block';

  // Triple-tap top-right corner to toggle
  document.addEventListener('pointerdown', (e) => {
    if (e.clientX < window.innerWidth - 80) return;
    if (e.clientY > 80) return;
    DEBUG.cornerTaps++;
    clearTimeout(DEBUG.cornerTapTimer);
    DEBUG.cornerTapTimer = setTimeout(() => { DEBUG.cornerTaps = 0; }, 600);
    if (DEBUG.cornerTaps >= 3) {
      DEBUG.enabled = !DEBUG.enabled;
      el.style.display = DEBUG.enabled ? 'block' : 'none';
      DEBUG.cornerTaps = 0;
      dbg('debug toggled: ' + DEBUG.enabled);
    }
  }, { passive: true });

  dbg('debug ready');
  // Global error capture
  window.addEventListener('error', (e) => {
    dbg('ERR: ' + (e.message || 'unknown') + ' @ ' + (e.filename || '?') + ':' + (e.lineno || '?'));
  });
  window.addEventListener('unhandledrejection', (e) => {
    dbg('PROMISE-ERR: ' + (e.reason && e.reason.message ? e.reason.message : e.reason));
  });
}

function dbg(msg) {
  const ts = new Date().toTimeString().slice(0, 8);
  const line = ts + ' ' + msg;
  DEBUG.lines.push(line);
  if (DEBUG.lines.length > DEBUG.maxLines) DEBUG.lines.shift();
  if (DEBUG.el) DEBUG.el.textContent = DEBUG.lines.join('\n');
  if (typeof console !== 'undefined') console.log(line);
}
