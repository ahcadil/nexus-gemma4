/* ═══════════════════════════════════════════════════════════════════
   NEXUS PAGE — chat.js
   AI Chat Panel Logic (Streaming SSE, RAG Vector Search & History)
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

import { dom, state, API, MAX_HISTORY, $, $$ } from '../core/state.js';
import { showToast, escapeHtml, renderMarkdown, formatTime, setAvatarState, truncateFileName } from '../core/utils.js';
import { speakText } from '../modules/voice.js';
import { openShareModal } from './feed.js';

export function bindComposer() {
  // Auto-resize textarea
  dom.chatInput?.addEventListener('input', () => {
    dom.chatInput.style.height = 'auto';
    dom.chatInput.style.height = Math.min(dom.chatInput.scrollHeight, 200) + 'px';
    if (dom.charCount) dom.charCount.textContent = `${dom.chatInput.value.length} / 8000`;
  });

  // Enter to send, Shift+Enter to newline
  dom.chatInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      submitChat();
    }
  });

  dom.composer?.addEventListener('submit', (e) => {
    e.preventDefault();
    submitChat();
  });

  // Screen Snapshot Capture handler
  if (dom.screenCapBtn) {
    dom.screenCapBtn.addEventListener('click', async () => {
      if (typeof window.require !== 'undefined') {
        try {
          const ipcRenderer = window.require('electron').ipcRenderer;
          showToast('📸 Capturing desktop screen...');
          const dataUrl = await ipcRenderer.invoke('capture-screen');
          if (dataUrl) {
            const imgBlob = await (await fetch(dataUrl)).blob();
            const file = new File([imgBlob], 'screen_snapshot.png', { type: 'image/png' });
            if (typeof window.uploadAndAttachFile === 'function') {
              window.uploadAndAttachFile(file);
            }
            showToast('📸 Screen captured & attached!');
          }
        } catch (e) {
          showToast('Failed to capture screen: ' + e.message, 'error');
        }
      } else {
        showToast('Desktop screen capture requires Electron app mode.', 'warning');
      }
    });
  }

  // Multi-Doc RAG Mode Toggle
  if (dom.ragToggleBtn) {
    dom.ragToggleBtn.addEventListener('click', () => {
      state.useRagMode = !state.useRagMode;
      if (state.useRagMode) {
        dom.ragToggleBtn.classList.add('rag-active');
        showToast('🧠 Multi-Doc RAG Vector Mode Enabled');
      } else {
        dom.ragToggleBtn.classList.remove('rag-active');
        showToast('Standard Chat Mode Enabled');
      }
    });
  }
}

export function bindChatHistory() {
  if (dom.btnNewChatSidebar) {
    dom.btnNewChatSidebar.addEventListener('click', () => startNewChat());
  }
  if (dom.btnNewChatHeader) {
    dom.btnNewChatHeader.addEventListener('click', () => startNewChat());
  }
}

export async function loadChatHistoryList() {
  if (!dom.chatHistoryList) return;
  try {
    const res = await fetch(`${API}/api/conversations?user_id=local`);
    if (!res.ok) return;
    const data = await res.json();
    const list = data.conversations || [];

    dom.chatHistoryList.innerHTML = '';
    if (list.length === 0) {
      dom.chatHistoryList.innerHTML = `<span style="font-size:10px; color:var(--text-muted); font-family:var(--font-mono); padding:6px 8px;">No past chats yet</span>`;
      return;
    }

    list.forEach(c => {
      const item = document.createElement('div');
      const isActive = c.id === state.currentConversationId;
      item.className = `chat-history-item ${isActive ? 'active' : ''}`;
      item.dataset.id = c.id;
      item.innerHTML = `
        <div class="history-item-left">
          <span class="history-item-icon">💬</span>
          <span class="history-item-title" title="${escapeHtml(c.title || 'New Chat')}">${escapeHtml(c.title || 'New Chat')}</span>
        </div>
        <button type="button" class="history-item-del" title="Delete conversation" data-id="${c.id}">🗑️</button>
      `;

      item.addEventListener('click', (e) => {
        if (e.target.classList.contains('history-item-del')) return;
        loadConversationMessages(c.id);
      });

      const delBtn = item.querySelector('.history-item-del');
      if (delBtn) {
        delBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (confirm('Delete this conversation thread?')) {
            await fetch(`${API}/api/conversations/${c.id}`, { method: 'DELETE' });
            if (state.currentConversationId === c.id) {
              startNewChat();
            } else {
              loadChatHistoryList();
            }
          }
        });
      }

      dom.chatHistoryList.appendChild(item);
    });
  } catch (err) {
    console.error("Failed to load chat history list:", err);
  }
}

export async function loadConversationMessages(id) {
  try {
    state.currentConversationId = id;
    state.messages = [];

    // Highlight selected item in sidebar
    $$('.chat-history-item').forEach(el => {
      el.classList.toggle('active', el.dataset.id === id);
    });

    const res = await fetch(`${API}/api/conversations/${id}/messages`);
    if (!res.ok) return;
    const data = await res.json();
    const msgs = data.messages || [];

    // Clear current chat container
    if (dom.chatMessages) dom.chatMessages.innerHTML = '';

    if (msgs.length === 0) {
      startNewChat();
      return;
    }

    msgs.forEach(m => {
      state.messages.push({ role: m.role, content: m.content });
      const wrap = appendMessage(m.role, m.role === 'user' ? m.content : '');
      if (m.role === 'assistant') {
        const bubble = wrap.querySelector('.msg-bubble');
        bubble.innerHTML = renderMarkdown(m.content);
        renderMathInBubble(bubble);
      }
    });

    scrollToBottom();
  } catch (err) {
    console.error("Failed to load conversation messages:", err);
  }
}

export function startNewChat() {
  state.currentConversationId = 'conv_' + Date.now();
  state.messages = [];
  if (dom.chatMessages) dom.chatMessages.innerHTML = '';
  
  // Create welcome element
  const welcome = document.createElement('div');
  welcome.className = 'chat-welcome';
  welcome.innerHTML = `
    <div class="welcome-icon">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
        <polygon points="12,2 22,7 22,17 12,22 2,17 2,7" fill="none" stroke="currentColor" stroke-width="1"/>
        <circle cx="12" cy="12" r="3" fill="currentColor"/>
      </svg>
    </div>
    <h1 class="welcome-title" data-text="NEXUS ONLINE">NEXUS ONLINE</h1>
    <p class="welcome-sub">Powered by Gemma4 · Ask me anything or attach files.</p>
    <div class="quick-actions">
      <button class="quick-chip" data-prompt="I want to upload a PDF and analyze it">📄 Analyze a document</button>
      <button class="quick-chip" data-prompt="Give me ideas to improve my last document">💡 Get ideas</button>
    </div>
  `;
  if (dom.chatMessages) dom.chatMessages.appendChild(welcome);
  bindQuickChips();

  // Highlight sidebar
  $$('.chat-history-item').forEach(el => el.classList.remove('active'));
  loadChatHistoryList();

  if (dom.chatInput) dom.chatInput.focus();
  showToast('✨ Started a new chat thread');
}

export function bindQuickChips() {
  $$('.quick-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      if (dom.chatInput) {
        dom.chatInput.value = chip.dataset.prompt || '';
        dom.chatInput.dispatchEvent(new Event('input'));
      }
      submitChat();
    });
  });
}

export async function submitChat() {
  const msg = dom.chatInput?.value.trim();
  if (!msg || state.isStreaming) return;

  if (dom.chatInput) {
    dom.chatInput.value = '';
    dom.chatInput.style.height = 'auto';
  }
  if (dom.charCount) dom.charCount.textContent = '0 / 8000';

  // Remove welcome screen
  const welcome = dom.chatMessages?.querySelector('.chat-welcome');
  if (welcome) welcome.remove();

  // Append user message
  appendMessage('user', msg);
  state.messages.push({ role: 'user', content: msg });

  setAvatarState('thinking');
  state.isStreaming = true;
  if (dom.sendBtn) dom.sendBtn.disabled = true;

  // Create assistant message bubble with live thinking indicator
  const assistantBubble = appendMessage('assistant', '');
  const bubbleEl = assistantBubble.querySelector('.msg-bubble');
  bubbleEl.classList.add('msg-streaming');
  bubbleEl.innerHTML = `
    <div class="ai-thinking-indicator">
      <div class="thinking-dots-wrap">
        <span class="thinking-dot-wave"></span>
        <span class="thinking-dot-wave"></span>
        <span class="thinking-dot-wave"></span>
      </div>
      <span class="thinking-status-text">Thinking with Gemma4...</span>
    </div>
  `;

  let thinkingTimer = setInterval(() => {
    const statusEl = assistantBubble.querySelector('.thinking-status-text');
    if (!statusEl) return clearInterval(thinkingTimer);
    const phases = [
      "Thinking with Gemma4...",
      "Synthesizing response & academic context...",
      "Analyzing markdown & mathematical formulas...",
      "Formulating solution steps..."
    ];
    const curr = statusEl.textContent;
    const nextIdx = (phases.indexOf(curr) + 1) % phases.length;
    statusEl.textContent = phases[nextIdx];
  }, 1400);
  assistantBubble._thinkingTimer = thinkingTimer;

  let fullReply = '';

  try {
    const body = {
      user_id: state.currentConversationId || 'local',
      message: msg,
      history: state.messages.slice(-MAX_HISTORY),
      use_rag: !!state.useRagMode,
      file_ids: []  // file_ids is only used in Document panel multi-file mode
    };
    // Only attach a file context if there is explicitly an attached file
    if (state.attachedFile && state.attachedFile.file_id) {
      body.file_id = state.attachedFile.file_id;
    }

    const res = await fetch(`${API}/api/agent/stream`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) throw new Error(`Server error: ${res.status}`);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';

    setAvatarState('speaking');

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });

      let idx;
      while ((idx = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        if (raw === '[DONE]') continue;

        let evt;
        try { evt = JSON.parse(raw); } catch { continue; }

        if (evt.type === 'delta' && evt.text) {
          fullReply += evt.text;
          updateStreamingBubble(assistantBubble, fullReply);
        } else if (evt.type === 'rag_step') {
          handleRagStepEvent(assistantBubble, evt);
        } else if (evt.type === 'tool') {
          showToolIndicator(assistantBubble, evt.name);
        } else if (evt.type === 'done') {
          if (dom.modelName) dom.modelName.textContent = evt.model_used || 'gemma4:31b-cloud';
          finalizeRagBox(assistantBubble);
        }
      }
    }
  } catch (err) {
    fullReply = `⚠️ Error: ${err.message}`;
    updateStreamingBubble(assistantBubble, fullReply);
    showToast('Connection error — is the backend running?', 'error');
  }

  // Finalize message
  if (assistantBubble._thinkingTimer) {
    clearInterval(assistantBubble._thinkingTimer);
    assistantBubble._thinkingTimer = null;
  }
  finalizeRagBox(assistantBubble);
  const finalBubble = assistantBubble.querySelector('.msg-bubble');
  finalBubble.classList.remove('msg-streaming');
  renderMathInBubble(finalBubble);
  state.messages.push({ role: 'assistant', content: fullReply });
  state.isStreaming = false;
  if (dom.sendBtn) dom.sendBtn.disabled = false;
  setAvatarState('idle');

  // Auto-speak
  if (dom.autoSpeakToggle?.checked && fullReply && !fullReply.startsWith('⚠️')) {
    speakText(fullReply.slice(0, 600));
  }

  scrollToBottom();
}

export function appendMessage(role, content) {
  const wrap = document.createElement('div');
  wrap.className = `message message--${role}`;
  wrap.innerHTML = `
    <div class="msg-avatar msg-avatar--${role === 'user' ? 'user' : 'nexus'}">
      ${role === 'user' ? '👤' : '⬡'}
    </div>
    <div class="msg-content">
      <div class="msg-bubble">${role === 'assistant' ? '' : escapeHtml(content)}</div>
      <div class="msg-meta">
        <span class="msg-time">${formatTime()}</span>
        ${role === 'assistant' ? `
          <button class="msg-speak-btn" title="Read aloud">🔊</button>
          <button class="msg-share-btn" title="Share to Community Feed" style="background:none; border:none; color:var(--text-muted); cursor:pointer; font-size:11px; margin-left:6px; transition:color 0.2s;">🌐 Share</button>
        ` : ''}
      </div>
    </div>
  `;

  if (role === 'user') {
    wrap.querySelector('.msg-bubble').textContent = content;
  }

  const speakBtn = wrap.querySelector('.msg-speak-btn');
  if (speakBtn) {
    speakBtn.addEventListener('click', () => {
      const text = wrap.querySelector('.msg-bubble').textContent;
      speakText(text.slice(0, 600));
    });
  }

  const shareBtn = wrap.querySelector('.msg-share-btn');
  if (shareBtn) {
    shareBtn.addEventListener('click', () => {
      const text = wrap.querySelector('.msg-bubble').textContent;
      // Get preceding user prompt if available
      const prevMsg = wrap.previousElementSibling;
      const userPrompt = prevMsg?.classList.contains('message--user') ? prevMsg.querySelector('.msg-bubble')?.textContent : 'AI Generated Solution';
      openShareModal({
        title: userPrompt || 'AI Generated Solution',
        type: 'chat',
        response: text
      });
    });
  }

  if (dom.chatMessages) dom.chatMessages.appendChild(wrap);
  scrollToBottom();
  return wrap;
}

export function updateStreamingBubble(wrap, text) {
  if (wrap && wrap._thinkingTimer) {
    clearInterval(wrap._thinkingTimer);
    wrap._thinkingTimer = null;
  }
  const bubble = wrap.querySelector('.msg-bubble');
  bubble.innerHTML = renderMarkdown(text);
  renderMathInBubble(bubble);
  scrollToBottom();
}

export function scrollToBottom(force = false) {
  const container = dom.chatMessages || document.getElementById('chatMessages');
  if (!container) return;
  const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 250;
  if (force || isNearBottom) {
    container.scrollTo({
      top: container.scrollHeight,
      behavior: force ? 'instant' : 'smooth'
    });
  }
}

export function handleRagStepEvent(wrap, evt) {
  const content = wrap.querySelector('.msg-content');
  if (!content) return;

  let ragBox = content.querySelector('.rag-reasoning-box');
  if (!ragBox) {
    ragBox = document.createElement('div');
    ragBox.className = 'rag-reasoning-box';
    ragBox.innerHTML = `
      <div class="rag-reasoning-header">
        <div class="rag-header-left">
          <span class="rag-brain-icon">🧠</span>
          <span class="rag-header-title">NEXUS RAG Vector Search</span>
          <span class="rag-header-pulse"></span>
        </div>
        <div class="rag-header-right">
          <span class="rag-time-badge">3ms</span>
          <span class="rag-chevron">▾</span>
        </div>
      </div>
      <div class="rag-reasoning-body">
        <div class="rag-steps-list"></div>
        <div class="rag-citations-grid"></div>
      </div>
    `;

    const header = ragBox.querySelector('.rag-reasoning-header');
    if (header) {
      header.addEventListener('click', () => {
        ragBox.classList.toggle('collapsed');
      });
    }

    content.insertBefore(ragBox, content.firstChild);
  }

  const stepsList = ragBox.querySelector('.rag-steps-list');
  const citationsGrid = ragBox.querySelector('.rag-citations-grid');
  const timeBadge = ragBox.querySelector('.rag-time-badge');

  if (evt.elapsed_ms !== undefined && timeBadge) {
    timeBadge.textContent = `${evt.elapsed_ms}ms`;
  }

  if (evt.status && stepsList) {
    const stepEl = document.createElement('div');
    stepEl.className = 'rag-step-item';
    stepEl.innerHTML = `
      <span class="rag-step-dot"></span>
      <span class="rag-step-text">${escapeHtml(evt.status)}</span>
    `;
    stepsList.appendChild(stepEl);
  }

  if (evt.citations && Array.isArray(evt.citations) && citationsGrid) {
    citationsGrid.innerHTML = '';
    evt.citations.forEach(c => {
      const citeCard = document.createElement('div');
      citeCard.className = 'rag-cite-card';
      citeCard.innerHTML = `
        <div class="rag-cite-top">
          <span class="rag-cite-file" title="${escapeHtml(c.file_name)}">📄 ${escapeHtml(truncateFileName(c.file_name, 16))}</span>
          <span class="rag-cite-page">Page ${c.page_num}</span>
        </div>
        <div class="rag-cite-snippet">"${escapeHtml(c.snippet || '')}"</div>
      `;
      citationsGrid.appendChild(citeCard);
    });
  }
  scrollToBottom();
}

export function finalizeRagBox(wrap) {
  if (!wrap) return;
  const ragBox = wrap.querySelector('.rag-reasoning-box');
  if (!ragBox || ragBox.dataset.finalized === 'true') return;
  ragBox.dataset.finalized = 'true';

  const pulse = ragBox.querySelector('.rag-header-pulse');
  if (pulse) pulse.remove();

  const title = ragBox.querySelector('.rag-header-title');
  if (title) {
    title.textContent = 'NEXUS RAG Search Complete';
  }

  // Smooth auto-collapse after stream completes
  setTimeout(() => {
    ragBox.classList.add('collapsed');
  }, 1200);
}

export function renderMathInBubble(el) {
  if (!el) return;
  if (window.renderMathInElement) {
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '\\[', right: '\\]', display: true },
          { left: '\\begin{equation}', right: '\\end{equation}', display: true },
          { left: '\\begin{align}', right: '\\end{align}', display: true },
          { left: '\\begin{matrix}', right: '\\end{matrix}', display: true },
          { left: '\\begin{bmatrix}', right: '\\end{bmatrix}', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false }
        ],
        throwOnError: false,
        errorColor: '#f87171'
      });
    } catch (err) {
      console.error('KaTeX render error:', err);
    }
  }
}

export function showToolIndicator(wrap, toolName) {
  const meta = wrap.querySelector('.msg-meta');
  if (!meta) return;
  const existing = meta.querySelector('.tool-indicator');
  if (existing) existing.remove();

  const toolLabels = {
    read_pdf_pages: '📄 Reading PDF pages...',
    read_pptx_slides: '📊 Reading slides...',
    read_docx: '📝 Reading document...',
    analyze_document: '🔍 Analyzing document...',
    web_search: '🌐 Searching the web...',
  };

  const indicator = document.createElement('span');
  indicator.className = 'tool-indicator';
  indicator.style.cssText = 'font-size:11px;color:var(--cyan);font-family:var(--font-mono);';
  indicator.textContent = toolLabels[toolName] || `⚙️ Running ${toolName}...`;
  meta.appendChild(indicator);
}

export function bindChatExportAndClear() {
  const btnExport = $('btnExportChat');
  const btnClear = $('btnClearChat');

  if (btnExport) {
    btnExport.addEventListener('click', exportChatHistory);
  }
  if (btnClear) {
    btnClear.addEventListener('click', clearChat);
  }
}

export function exportChatHistory() {
  window.open(`${API}/api/chat/export?format=markdown`, '_blank');
  showToast('Chat history exported!', 'success');
}

export async function clearChat() {
  if (!confirm('Are you sure you want to clear this conversation?')) return;
  try {
    const convId = state.currentConversationId;
    const res = await fetch(`${API}/api/chat/clear`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: convId || 'local' })
    });
    if (res.ok) {
      if (dom.chatMessages) dom.chatMessages.innerHTML = '';
      state.messages = [];
      // Delete the current conversation entry from sidebar and start fresh
      if (convId) {
        await fetch(`${API}/api/conversations/${convId}`, { method: 'DELETE' }).catch(() => {});
      }
      startNewChat();
      showToast('Chat history cleared ✓', 'success');
    }
  } catch (err) {
    showToast('Failed to clear chat history', 'error');
  }
}

export function sendPrompt(text) {
  if (dom.chatInput) {
    dom.chatInput.value = text;
    if (dom.composer) dom.composer.dispatchEvent(new Event('submit'));
  }
}
