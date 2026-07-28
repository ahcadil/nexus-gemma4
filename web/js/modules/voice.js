/* ═══════════════════════════════════════════════════════════════════
   NEXUS MODULE — voice.js
   Speech Recognition (STT) & Text-to-Speech (TTS) Engine
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

import { dom, state, API, $ } from '../core/state.js';
import { showToast, setAvatarState } from '../core/utils.js';

let recognition = null;

export function bindComposerMic() {
  dom.micBtn?.addEventListener('click', toggleRecording);
}

export async function toggleRecording() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (SpeechRecognition) {
    if (state.isRecording) {
      stopRecording(); return;
    }
    try {
      if (!recognition) {
        recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = true;

        recognition.onstart = () => {
          state.isRecording = true;
          dom.micBtn.classList.add('recording');
          dom.micBtn.setAttribute('aria-pressed', 'true');
          dom.micBtn.title = 'Stop recording';
          showToast('Voice input active. Speak now...', 'info');
        };

        recognition.onresult = (event) => {
          const resultText = Array.from(event.results)
            .map(result => result[0].transcript)
            .join('');
          dom.chatInput.value = resultText;
          dom.chatInput.dispatchEvent(new Event('input'));
        };

        recognition.onerror = (event) => {
          if (event.error !== 'no-speech') {
            console.error('Speech recognition error:', event.error);
            showToast(`Voice input error: ${event.error}`, 'error');
          }
          stopRecording();
        };

        recognition.onend = () => {
          stopRecording();
          dom.chatInput.focus();
        };
      }

      // Language detection heuristic: default to en-US, use bn-BD if user previously typed Bengali or browser locale is bn
      const hasBengaliMsg = state.messages && state.messages.some(m => m.role === 'user' && /[\u0980-\u09FF]/.test(m.content));
      const hasBengaliInput = /[\u0980-\u09FF]/.test(dom.chatInput.value);
      if (hasBengaliMsg || hasBengaliInput || navigator.language.startsWith('bn')) {
        recognition.lang = 'bn-BD';
      } else {
        recognition.lang = 'en-US';
      }

      recognition.start();
    } catch (err) {
      console.error(err);
      showToast('Speech recognition failed to start', 'error');
    }
    return;
  }

  // Fallback to MediaRecorder + Groq/OpenAI Backend transcribing
  if (state.isRecording) {
    stopRecording(); return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.mediaRecorder = new MediaRecorder(stream);
    state.audioChunks = [];
    state.mediaRecorder.addEventListener('dataavailable', e => state.audioChunks.push(e.data));
    state.mediaRecorder.addEventListener('stop', sendAudioForTranscription);
    state.mediaRecorder.start();
    state.isRecording = true;
    dom.micBtn.classList.add('recording');
    dom.micBtn.setAttribute('aria-pressed', 'true');
    dom.micBtn.title = 'Stop recording';
    showToast('Recording audio...', 'info');
  } catch {
    showToast('Microphone access denied', 'error');
  }
}

export function stopRecording() {
  if (recognition) {
    try { recognition.stop(); } catch {}
  }
  if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
    try { state.mediaRecorder.stop(); } catch {}
  }
  if (state.mediaRecorder?.stream) {
    state.mediaRecorder.stream.getTracks().forEach(t => t.stop());
  }
  state.isRecording = false;
  if (dom.micBtn) {
    dom.micBtn.classList.remove('recording');
    dom.micBtn.setAttribute('aria-pressed', 'false');
    dom.micBtn.title = 'Voice input';
  }
}

export async function sendAudioForTranscription() {
  const blob = new Blob(state.audioChunks, { type: 'audio/webm' });
  const formData = new FormData();
  formData.append('audio', blob, 'recording.webm');
  try {
    const res = await fetch(`${API}/api/transcribe`, { method: 'POST', body: formData });
    const data = await res.json();
    if (data.text) {
      dom.chatInput.value = data.text;
      dom.chatInput.dispatchEvent(new Event('input'));
      dom.chatInput.focus();
      showToast('Voice transcribed successfully', 'success');
    }
  } catch { showToast('Transcription failed (Groq/OpenAI keys not configured)', 'error'); }
}

export async function speakText(text) {
  if (state.isSpeaking) return;
  state.isSpeaking = true;
  if (dom.ttsBar) dom.ttsBar.hidden = false;
  setAvatarState('speaking');
  if (dom.ttsStop) dom.ttsStop.onclick = () => stopSpeaking();

  const selectedVoice = $('voiceSelect')?.value || 'en-US-JennyNeural';

  try {
    const res = await fetch(`${API}/api/tts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, voice: selectedVoice }),
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.onended = () => { stopSpeaking(); URL.revokeObjectURL(url); };
    audio.play();
    state._audio = audio;
  } catch { stopSpeaking(); }
}

export function stopSpeaking() {
  state.isSpeaking = false;
  state._audio?.pause();
  state._audio = null;
  if (dom.ttsBar) dom.ttsBar.hidden = true;
  setAvatarState('idle');
}
