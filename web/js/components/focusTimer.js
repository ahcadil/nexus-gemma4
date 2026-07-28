/* ═══════════════════════════════════════════════════════════════════
   NEXUS COMPONENT — focusTimer.js
   Pomodoro Focus Timer Widget
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

import { $ } from '../core/state.js';
import { showToast } from '../core/utils.js';

export function bindFocusTimer() {
  const display = $('focusTimerDisplay');
  const btnStart = $('btnStartFocus');
  const btnReset = $('btnResetFocus');
  const status = $('focusTimerStatus');

  if (!display || !btnStart || !btnReset) return;

  let timerInterval = null;
  let secondsLeft = 25 * 60;
  let isRunning = false;

  function updateDisplay() {
    const mins = Math.floor(secondsLeft / 60).toString().padStart(2, '0');
    const secs = (secondsLeft % 60).toString().padStart(2, '0');
    display.textContent = `${mins}:${secs}`;
  }

  function startTimer() {
    if (isRunning) {
      clearInterval(timerInterval);
      btnStart.textContent = 'Start';
      if (status) {
        status.textContent = 'Session paused';
        status.style.color = 'var(--text-muted)';
      }
      isRunning = false;
    } else {
      btnStart.textContent = 'Pause';
      if (status) {
        status.textContent = '🔥 Deep focus session active';
        status.style.color = 'var(--cyan)';
      }
      isRunning = true;
      timerInterval = setInterval(() => {
        if (secondsLeft > 0) {
          secondsLeft--;
          updateDisplay();
        } else {
          clearInterval(timerInterval);
          isRunning = false;
          btnStart.textContent = 'Start';
          if (status) {
            status.textContent = '🎉 Focus session complete! Take a break.';
            status.style.color = '#00ff88';
          }
          showToast('Pomodoro session finished! Time for a short break.', 'success');
          
          try {
            const context = new (window.AudioContext || window.webkitAudioContext)();
            const osc = context.createOscillator();
            const gain = context.createGain();
            osc.connect(gain);
            gain.connect(context.destination);
            osc.frequency.setValueAtTime(880, context.currentTime);
            gain.gain.setValueAtTime(0.1, context.currentTime);
            osc.start();
            osc.stop(context.currentTime + 0.3);
          } catch {}
        }
      }, 1000);
    }
  }

  function resetTimer() {
    clearInterval(timerInterval);
    secondsLeft = 25 * 60;
    isRunning = false;
    btnStart.textContent = 'Start';
    if (status) {
      status.textContent = 'Session reset';
      status.style.color = 'var(--text-muted)';
    }
    updateDisplay();
  }

  btnStart.addEventListener('click', startTimer);
  btnReset.addEventListener('click', resetTimer);
}
