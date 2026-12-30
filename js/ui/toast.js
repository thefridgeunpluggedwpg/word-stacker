/**
 * File: js/ui/toast.js
 * Owner: Frontend
 * Purpose: Show a transient toast message (invalid word, game notifications).
 * Depends on: none
 * Used by: input.js, turn-controller.js
 */

let TOAST_TIMER = null;

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  // Restart animation
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  clearTimeout(TOAST_TIMER);
  TOAST_TIMER = setTimeout(() => {
    el.classList.add('hidden');
  }, 1800);
}
