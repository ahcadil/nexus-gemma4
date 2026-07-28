/* ═══════════════════════════════════════════════════════════════════
   NEXUS PAGE — settings.js
   Settings Panel Logic (AI Provider, API Keys, Themes & Custom Models)
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

import { dom, API, $ } from '../core/state.js';
import { showToast, escapeHtml } from '../core/utils.js';
import { checkApiHealth, applyThemeAccent } from '../components/sidebar.js';

export function bindSettingsPanel() {
  dom.apiKeyToggle?.addEventListener('click', () => {
    const isPass = dom.apiKeyInput.type === 'password';
    dom.apiKeyInput.type = isPass ? 'text' : 'password';
    dom.apiKeyToggle.textContent = isPass ? 'Hide' : 'Show';
  });

  dom.saveApiConfig?.addEventListener('click', async () => {
    const key = dom.apiKeyInput?.value.trim();
    const azure = $('azureKeyInput')?.value.trim();
    const deep = $('modelDeepSelect')?.value;
    const fast = $('modelFastSelect')?.value;
    const provider = $('aiProviderSelect')?.value || 'openai';
    const ollamaEndpoint = $('ollamaEndpointInput')?.value.trim();
    const ollamaModel = $('ollamaModelInput')?.value.trim();
    const ollamaApiKey = $('ollamaApiKeyInput')?.value.trim();
    const customBaseUrl = $('customBaseUrlInput')?.value.trim();
    const customApiKey = $('customApiKeyInput')?.value.trim();
    const customModel = $('customModelSelect')?.value || '';

    if (deep) localStorage.setItem('nexus_model_deep', deep);
    if (fast) localStorage.setItem('nexus_model_fast', fast);
    if (provider === 'custom' && customModel) {
      if (dom.modelName) dom.modelName.textContent = customModel;
      if (dom.apiStatusText) dom.apiStatusText.textContent = `${customModel} Active`;
    } else if (deep) {
      if (dom.modelName) dom.modelName.textContent = deep;
      if (dom.apiStatusText) dom.apiStatusText.textContent = `${deep} Active`;
    }

    const ttsVoice = $('voiceSelect')?.value || 'en-US-JennyNeural';

    try {
      const res = await fetch(`${API}/api/settings`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          openai_api_key: key,
          azure_speech_key: azure,
          ai_provider: provider,
          ollama_endpoint: ollamaEndpoint,
          ollama_model: ollamaModel,
          ollama_api_key: ollamaApiKey,
          custom_api_base_url: customBaseUrl,
          custom_api_key: customApiKey,
          custom_api_model: customModel,
          tts_voice: ttsVoice
        })
      });
      const data = await res.json();
      if (data.ok) {
        showToast('✅ Configuration saved successfully', 'success');
        checkApiHealth();
      }
    } catch {
      showToast('❌ Failed to sync settings with backend', 'error');
    }
  });

  // Fetch Custom Models
  const btnFetchCustom = $('btnFetchCustomModels');
  const customModelSelect = $('customModelSelect');
  btnFetchCustom?.addEventListener('click', async () => {
    const url = $('customBaseUrlInput')?.value.trim();
    const key = $('customApiKeyInput')?.value.trim();
    if (!url || !key) {
      showToast('Please enter custom Base URL and API Key first', 'warning');
      return;
    }
    showToast('Fetching custom models...', 'info');
    try {
      const res = await fetch(`${API}/api/settings/fetch-custom-models`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ custom_api_base_url: url, custom_api_key: key })
      });
      const data = await res.json();
      if (res.ok && data.models && data.models.length) {
        customModelSelect.innerHTML = data.models.map(m => `<option value="${m.id}">${escapeHtml(m.name)}</option>`).join('');
        showToast(`Successfully loaded ${data.models.length} models!`, 'success');
      } else {
        showToast(data.error || 'Failed to fetch custom models', 'error');
      }
    } catch {
      showToast('Error connecting to backend model fetcher', 'error');
    }
  });

  const providerSelect = $('aiProviderSelect');
  providerSelect?.addEventListener('change', () => {
    const val = providerSelect.value;
    const openaiF = $('openaiFields');
    const ollamaF = $('ollamaFields');
    const customF = $('customFields');
    if (openaiF && ollamaF && customF) {
      openaiF.hidden = val !== 'openai';
      ollamaF.hidden = val !== 'ollama';
      customF.hidden = val !== 'custom';
    }
  });

  const themeSelect = $('themeSelect');
  themeSelect?.addEventListener('change', () => {
    const val = themeSelect.value;
    localStorage.setItem('nexus_theme_accent', val);
    applyThemeAccent(val);
  });
}

export async function loadSettings() {
  const deep = localStorage.getItem('nexus_model_deep');
  if (deep) {
    if (dom.modelName) dom.modelName.textContent = deep;
    if (dom.apiStatusText) dom.apiStatusText.textContent = `${deep} Active`;
    const sel = $('modelDeepSelect');
    if (sel) sel.value = deep;
  }
  const fast = localStorage.getItem('nexus_model_fast');
  if (fast) {
    const sel = $('modelFastSelect');
    if (sel) sel.value = fast;
  }

  const theme = localStorage.getItem('nexus_theme_accent') || 'cyan';
  applyThemeAccent(theme);
  const themeSel = $('themeSelect');
  if (themeSel) themeSel.value = theme;

  try {
    const res = await fetch(`${API}/api/settings`);
    const data = await res.json();
    if (dom.apiKeyInput) dom.apiKeyInput.value = data.openai_api_key || "";
    const azure = $('azureKeyInput');
    if (azure) azure.value = data.azure_speech_key || "";

    const prov = $('aiProviderSelect');
    if (prov) {
      prov.value = data.ai_provider || 'openai';
      const openaiF = $('openaiFields');
      const ollamaF = $('ollamaFields');
      const customF = $('customFields');
      if (openaiF && ollamaF && customF) {
        openaiF.hidden = data.ai_provider !== 'openai';
        ollamaF.hidden = data.ai_provider !== 'ollama';
        customF.hidden = data.ai_provider !== 'custom';
      }
    }
    const oEnd = $('ollamaEndpointInput');
    if (oEnd) oEnd.value = data.ollama_endpoint || 'http://localhost:11434';
    const oMod = $('ollamaModelInput');
    if (oMod) oMod.value = data.ollama_model || 'gemma4:31b-cloud';
    const oKey = $('ollamaApiKeyInput');
    if (oKey) oKey.value = data.ollama_api_key || "";

    const cEnd = $('customBaseUrlInput');
    if (cEnd) cEnd.value = data.custom_api_base_url || "";
    const cKey = $('customApiKeyInput');
    if (cKey) cKey.value = data.custom_api_key || "";

    if (data.custom_api_base_url && data.custom_api_key) {
      await loadCustomModels(data.custom_api_model);
    }

    const voice = $('voiceSelect');
    if (voice) voice.value = data.tts_voice || 'en-US-JennyNeural';
  } catch {}
}

export async function loadCustomModels(savedModel = null) {
  const url = $('customBaseUrlInput')?.value.trim();
  const key = $('customApiKeyInput')?.value.trim();
  const select = $('customModelSelect');
  if (!url || !key || !select) return;

  try {
    const res = await fetch(`${API}/api/settings/fetch-custom-models`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ custom_api_base_url: url, custom_api_key: key })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.models && data.models.length) {
        select.innerHTML = data.models.map(m => `<option value="${m.id}">${escapeHtml(m.name)}</option>`).join('');
        if (savedModel) {
          select.value = savedModel;
        }
      }
    }
  } catch {}
}
