/**
 * File: js/ui/options-ui.js
 * Owner: Frontend
 * Purpose: Wire options panel sliders + vibrate toggle to audio/haptics subsystems, persist via storage.
 * Depends on: storage.js, audio.js, haptics.js
 * Used by: boot.js
 */

function initOptionsUI() {
  const opts = loadOptions();

  // Sliders
  const sliders = document.querySelectorAll('input[type="range"][data-option]');
  sliders.forEach(slider => {
    const key = slider.dataset.option;
    if (key === 'music-volume') slider.value = opts.musicVolume;
    if (key === 'sfx-volume') slider.value = opts.sfxVolume;
    const valueSpan = document.querySelector('[data-value-for="' + key + '"]');
    if (valueSpan) valueSpan.textContent = slider.value;

    slider.addEventListener('input', () => {
      const v = parseInt(slider.value, 10);
      if (valueSpan) valueSpan.textContent = v;
      if (key === 'music-volume') {
        opts.musicVolume = v;
        setMusicVolume(v);
      } else if (key === 'sfx-volume') {
        opts.sfxVolume = v;
        setSfxVolume(v);
      }
      saveOptions(opts);
    });

    // Play preview SFX on release for SFX slider
    if (key === 'sfx-volume') {
      slider.addEventListener('change', () => playSfx('tap'));
    }
  });

  // Vibrate toggle
  const toggle = document.querySelector('.toggle[data-option="vibrate"]');
  if (toggle) {
    const applyToggleState = () => {
      toggle.classList.toggle('on', !!opts.vibrate);
      toggle.textContent = opts.vibrate ? 'ON' : 'OFF';
    };
    applyToggleState();
    toggle.addEventListener('click', () => {
      opts.vibrate = !opts.vibrate;
      setVibrateEnabled(opts.vibrate);
      saveOptions(opts);
      applyToggleState();
      if (opts.vibrate) haptic('tap');
    });
  }
}
