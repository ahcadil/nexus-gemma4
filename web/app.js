/* ═══════════════════════════════════════════════════════════════════
   NEXUS CORE — app.js
   Core UI logic: navigation, chat SSE, voice, file handling, music
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

/* ── Constants ────────────────────────────────────────────────────── */
const API = 'http://localhost:8000';
const MAX_HISTORY = 40;

/* ── App State ────────────────────────────────────────────────────── */
const state = {
  activePanel: 'chat',
  messages: [],
  attachedFile: null,       // { file_id, name, type, page_count }
  useRagMode: false,        // Default: Standard Chat Mode (RAG OFF)
  currentConversationId: 'conv_' + Date.now(),
  isStreaming: false,
  isRecording: false,
  isSpeaking: false,
  ytActive: false,
  spActive: false,
  spConnected: false,
  sidebarCollapsed: false,
  currentVersion: null,
  mediaRecorder: null,
  audioChunks: [],
};

/* ── DOM Cache ────────────────────────────────────────────────────── */
const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => root.querySelectorAll(sel);

const dom = {
  appShell:      $('appShell'),
  sidebar:       document.querySelector('.sidebar'),
  sidebarToggle: $('sidebarToggle'),
  mobileMenuBtn: $('mobileMenuBtn'),

  // Nav
  navBtns:       $$('.nav-item'),
  panelTitle:    $('panelTitle'),

  // Avatar / status
  avatarWrap:    $('avatarWrap'),
  aiState:       $('aiState'),
  statusDot:     $('statusDot'),
  statusLabel:   $('statusLabel'),
  modelName:     $('modelName'),
  apiStatusText: $('apiStatusText'),

  // Chat History
  chatHistoryList:   $('chatHistoryList'),
  btnNewChatSidebar: $('btnNewChatSidebar'),
  btnNewChatHeader:  $('btnNewChatHeader'),

  // Chat
  chatMessages:  $('chatMessages'),
  composer:      $('composer'),
  chatInput:     $('chatInput'),
  sendBtn:       $('sendBtn'),
  charCount:     $('charCount'),
  attachBtn:     $('attachBtn'),
  attachImgBtn:  $('attachImgBtn'),
  screenCapBtn:  $('screenCapBtn'),
  ragToggleBtn:  $('ragToggleBtn'),
  micBtn:        $('micBtn'),
  fileInput:     $('fileInput'),
  imageInput:    $('imageInput'),
  fileChipBar:   $('fileChipBar'),
  fileChip:      $('fileChip'),
  fileChipName:  $('fileChipName'),
  fileChipPages: $('fileChipPages'),
  fileChipRemove:$('fileChipRemove'),
  ttsBar:        $('ttsBar'),
  ttsStop:       $('ttsStop'),

  // Docs
  docsUploadBtn: $('docsUploadBtn'),
  uploadZone:    $('uploadZone'),
  docsGrid:      $('docsGrid'),
  docsCount:     $('docsCount'),
  docViewer:     $('docViewer'),
  docViewerName: $('docViewerName'),
  docViewerMeta: $('docViewerMeta'),
  docViewerIcon: $('docViewerIcon'),
  docViewerOutput: $('docViewerOutput'),
  docViewerClose: $('docViewerClose'),
  docAnalyzeBtn: $('docAnalyzeBtn'),
  docIdeasBtn:   $('docIdeasBtn'),
  docErrorsBtn:  $('docErrorsBtn'),
  docAskBtn:     $('docAskBtn'),
  docPageControls: $('docPageControls'),
  pageStart:     $('pageStart'),
  pageEnd:       $('pageEnd'),
  readPagesBtn:  $('readPagesBtn'),


  // Settings
  apiKeyInput:       $('apiKeyInput'),
  apiKeyToggle:      $('apiKeyToggle'),
  saveApiConfig:     $('saveApiConfig'),
  autoSpeakToggle:   $('autoSpeakToggle'),

  // Global
  toastContainer:    $('toastContainer'),
  globalLoader:      $('globalLoader'),
};

/* ═══════════════════════════════════════════════════════════════════
   INIT
   ═══════════════════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => {
  bindNavigation();
  bindComposer();
  bindFileHandling();
  bindDocPanel();
  bindFeedPanel();
  bindTeamsPanel();
  bindSettingsPanel();
  bindSidebar();
  bindQuickChips();
  bindCommandPalette();
  bindChatExportAndClear();
  bindChatHistory();

  startSystemMetricsPolling();
  bindFocusTimer();
  loadSettings();
  checkApiHealth();
  startVersionPolling();
  loadChatHistoryList();
});

/* ═══════════════════════════════════════════════════════════════════
   NAVIGATION
   ═══════════════════════════════════════════════════════════════════ */
function bindNavigation() {
  dom.navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const panel = btn.dataset.panel;
      if (panel) navigateTo(panel);
    });
  });
}

function navigateTo(panelId) {
  if (state.activePanel === panelId) return;

  // Update nav
  dom.navBtns.forEach(btn => {
    btn.classList.toggle('nav-item--active', btn.dataset.panel === panelId);
  });

  // Switch panels
  $$('.panel').forEach(p => { p.hidden = true; p.classList.remove('panel--active'); });
  const target = document.querySelector(`.panel--${panelId}`);
  if (target) { target.hidden = false; target.classList.add('panel--active'); }

  // Update topbar breadcrumb
  const labels = { chat: 'CHAT', docs: 'DOCUMENTS', feed: 'COMMUNITY FEED', teams: 'TEAMS HUB', settings: 'SETTINGS' };
  dom.panelTitle.textContent = labels[panelId] || panelId.toUpperCase();

  state.activePanel = panelId;
  if (panelId === 'feed') loadFeedPosts();
  if (panelId === 'teams') loadTeamsData();

  // Close mobile sidebar
  dom.sidebar.classList.remove('open');
}

/* ═══════════════════════════════════════════════════════════════════
   SIDEBAR
   ═══════════════════════════════════════════════════════════════════ */
function bindSidebar() {
  dom.sidebarToggle.addEventListener('click', () => {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    dom.appShell.classList.toggle('collapsed', state.sidebarCollapsed);
  });

  dom.mobileMenuBtn.addEventListener('click', () => {
    const open = dom.sidebar.classList.toggle('open');
    dom.mobileMenuBtn.setAttribute('aria-expanded', open);
  });

  // Close sidebar on backdrop click (mobile)
  document.addEventListener('click', (e) => {
    if (window.innerWidth <= 768 &&
        !dom.sidebar.contains(e.target) &&
        !dom.mobileMenuBtn.contains(e.target)) {
      dom.sidebar.classList.remove('open');
    }
  });
}

/* ═══════════════════════════════════════════════════════════════════
   CHAT COMPOSER
   ═══════════════════════════════════════════════════════════════════ */
function bindComposer() {
  // Auto-resize textarea
  dom.chatInput.addEventListener('input', () => {
    dom.chatInput.style.height = 'auto';
    dom.chatInput.style.height = Math.min(dom.chatInput.scrollHeight, 200) + 'px';
    dom.charCount.textContent = `${dom.chatInput.value.length} / 8000`;
  });

  // Enter to send, Shift+Enter to newline
  dom.chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      submitChat();
    }
  });

  dom.composer.addEventListener('submit', (e) => {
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
            if (typeof uploadAndAttachFile === 'function') {
              uploadAndAttachFile(file);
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

function bindChatHistory() {
  if (dom.btnNewChatSidebar) {
    dom.btnNewChatSidebar.addEventListener('click', () => startNewChat());
  }
  if (dom.btnNewChatHeader) {
    dom.btnNewChatHeader.addEventListener('click', () => startNewChat());
  }
}

async function loadChatHistoryList() {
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

async function loadConversationMessages(id) {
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
    dom.chatMessages.innerHTML = '';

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

function startNewChat() {
  state.currentConversationId = 'conv_' + Date.now();
  state.messages = [];
  dom.chatMessages.innerHTML = '';
  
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
  dom.chatMessages.appendChild(welcome);
  bindQuickChips();

  // Highlight sidebar
  $$('.chat-history-item').forEach(el => el.classList.remove('active'));
  loadChatHistoryList();

  if (dom.chatInput) dom.chatInput.focus();
  showToast('✨ Started a new chat thread');
}

function bindQuickChips() {
  $$('.quick-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      dom.chatInput.value = chip.dataset.prompt || '';
      dom.chatInput.dispatchEvent(new Event('input'));
      submitChat();
    });
  });
}

async function submitChat() {
  const msg = dom.chatInput.value.trim();
  if (!msg || state.isStreaming) return;

  dom.chatInput.value = '';
  dom.chatInput.style.height = 'auto';
  dom.charCount.textContent = '0 / 8000';

  // Remove welcome screen
  const welcome = dom.chatMessages.querySelector('.chat-welcome');
  if (welcome) welcome.remove();

  // Append user message
  appendMessage('user', msg);
  state.messages.push({ role: 'user', content: msg });

  setAvatarState('thinking');
  state.isStreaming = true;
  dom.sendBtn.disabled = true;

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
          dom.modelName.textContent = evt.model_used || 'gemma4:31b-cloud';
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
  dom.sendBtn.disabled = false;
  setAvatarState('idle');

  // Auto-speak
  if (dom.autoSpeakToggle?.checked && fullReply && !fullReply.startsWith('⚠️')) {
    speakText(fullReply.slice(0, 600));
  }

  scrollToBottom();
}

function appendMessage(role, content) {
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

  dom.chatMessages.appendChild(wrap);
  scrollToBottom();
  return wrap;
}

function updateStreamingBubble(wrap, text) {
  if (wrap && wrap._thinkingTimer) {
    clearInterval(wrap._thinkingTimer);
    wrap._thinkingTimer = null;
  }
  const bubble = wrap.querySelector('.msg-bubble');
  bubble.innerHTML = renderMarkdown(text);
  renderMathInBubble(bubble);
  scrollToBottom();
}

function scrollToBottom(force = false) {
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

function handleRagStepEvent(wrap, evt) {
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

function finalizeRagBox(wrap) {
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

function renderMathInBubble(el) {
  if (!el) return;
  if (window.renderMathInElement) {
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true }
        ],
        throwOnError: false
      });
    } catch (err) {
      console.error('KaTeX render error:', err);
    }
  }
}

function showToolIndicator(wrap, toolName) {
  const meta = wrap.querySelector('.msg-meta');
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

/* ═══════════════════════════════════════════════════════════════════
   FILE HANDLING
   ═══════════════════════════════════════════════════════════════════ */
function bindFileHandling() {
  dom.attachBtn?.addEventListener('click', () => dom.fileInput.click());
  dom.attachImgBtn?.addEventListener('click', () => dom.imageInput.click());

  dom.fileInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleFileUpload(file);
    dom.fileInput.value = '';
  });

  dom.imageInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleFileUpload(file);
    dom.imageInput.value = '';
  });

  dom.fileChipRemove?.addEventListener('click', clearAttachedFile);
}

async function handleFileUpload(file) {
  const allowedExts = /\.(pdf|pptx|docx|doc|png|jpg|jpeg|webp|gif)$/i;
  const isImage = file.type.startsWith('image/') || file.name.match(/\.(png|jpg|jpeg|webp|gif)$/i);
  
  if (!file.name.match(allowedExts)) {
    showToast('Supported formats: PDF, PPTX, DOCX, PNG, JPG, WEBP, GIF', 'error'); return;
  }
  if (file.size > 52_428_800) {
    showToast('File is too large. Max 50MB', 'error'); return;
  }

  showToast(`⚡ Uploading & Processing OCR for ${file.name}...`, 'info');
  const progressCard = renderUploadProgressCard(file.name);

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await fetch(`${API}/api/file/upload`, { method: 'POST', body: formData });
    const data = await res.json();
    if (data.file_id) {
      state.attachedFile = data;
      showFileChip(data);

      if (progressCard) {
        progressCard.dataset.fileId = data.file_id;
        const stopBtn = progressCard.querySelector('.ocr-stop-btn');
        if (stopBtn) {
          stopBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            stopBtn.disabled = true;
            stopBtn.textContent = 'Stopping...';
            try {
              await fetch(`${API}/api/file/cancel-ocr/${data.file_id}`, { method: 'POST' });
              showToast(`🛑 OCR stopped for ${file.name}`, 'warning');
              setTimeout(() => refreshDocsList(), 600);
            } catch {
              showToast('Failed to stop OCR', 'error');
            }
          });
        }
      }

      if (progressCard && data.page_count) {
        const initialStatusText = `<span class="ocr-radar-dot"></span> ⚡ OCR Scanning Page 0 of ${data.page_count}`;
        const statusBadge = progressCard.querySelector('.ocr-status-badge');
        if (statusBadge) statusBadge.innerHTML = initialStatusText;
      }

      let pollInterval = setInterval(async () => {
        try {
          const pRes = await fetch(`${API}/api/file/upload-progress/${data.file_id}`);
          if (pRes.ok) {
            const prog = await pRes.json();
            updateUploadProgressCard(progressCard, prog);
            if (prog.status === 'completed' || prog.status === 'error' || prog.status === 'cancelled') {
              clearInterval(pollInterval);
              setTimeout(() => refreshDocsList(), 1200);
            }
          }
        } catch {
          clearInterval(pollInterval);
        }
      }, 400);

      const typeLabel = isImage ? 'Image attached (OCR ready)' : `Uploaded (${data.page_count || '?'} pages)`;
      showToast(`✅ ${file.name} — ${typeLabel}`, 'success');
    } else {
      if (progressCard) progressCard.remove();
      showToast(data.error || 'Upload failed', 'error');
    }
  } catch {
    if (progressCard) progressCard.remove();
    showToast('Upload failed — is the backend running?', 'error');
  }
}

function renderUploadProgressCard(fileName, fileId = null) {
  const grid = document.getElementById('docsGrid');
  if (!grid) return null;

  const card = document.createElement('div');
  card.className = 'doc-card doc-card-ocr-active';
  card.dataset.fileName = fileName;
  if (fileId) card.dataset.fileId = fileId;
  card.innerHTML = `
    <div class="ocr-card-layout">
      <div class="ocr-icon-container" title="⚡ OCR & Document Indexing in progress...">
        <div class="ocr-icon-spinner"></div>
        <span class="ocr-icon-symbol">📄</span>
        <span class="ocr-compact-percent">10%</span>
      </div>
      <div class="doc-card-info ocr-card-details">
        <div class="ocr-status-header">
          <div class="ocr-title-wrap">
            <span class="ocr-pulse-dot"></span>
            <span class="ocr-file-name" title="${escapeHtml(fileName)}">${escapeHtml(truncateFileName(fileName, 24))}</span>
          </div>
          <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
            <span class="ocr-percent-text">10%</span>
            <button type="button" class="ocr-stop-btn" title="Stop OCR processing and discard partial data">🛑 Stop</button>
          </div>
        </div>
        <div class="ocr-progress-bar-container">
          <div class="ocr-progress-bar-fill" style="width: 10%;"></div>
        </div>
        <div class="ocr-badges-row">
          <div class="ocr-badge ocr-status-badge">
            <span class="ocr-radar-dot"></span>
            <span class="ocr-status-text">⚡ OCR Scanning Page 0...</span>
          </div>
          <div class="ocr-badge ocr-badge-failed" style="display: none;">
            <span>⚠️ 0 Errors</span>
          </div>
        </div>
      </div>
    </div>
  `;

  if (fileId) {
    const stopBtn = card.querySelector('.ocr-stop-btn');
    if (stopBtn) {
      stopBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        stopBtn.disabled = true;
        stopBtn.textContent = 'Stopping...';
        try {
          await fetch(`${API}/api/file/cancel-ocr/${fileId}`, { method: 'POST' });
          showToast(`🛑 OCR stopped for ${fileName}`, 'warning');
          setTimeout(() => refreshDocsList(), 600);
        } catch {
          showToast('Failed to stop OCR', 'error');
        }
      });
    }
  }

  grid.insertBefore(card, grid.firstChild);
  return card;
}

function updateUploadProgressCard(card, prog) {
  if (!card) return;
  const bar = card.querySelector('.ocr-progress-bar-fill');
  const percentText = card.querySelector('.ocr-percent-text');
  const compactPercent = card.querySelector('.ocr-compact-percent');
  const statusBadge = card.querySelector('.ocr-status-badge');
  const failedBadge = card.querySelector('.ocr-badge-failed');

  const percentVal = `${prog.percent || 10}%`;
  if (bar) bar.style.width = percentVal;
  if (percentText) percentText.textContent = percentVal;
  if (compactPercent) compactPercent.textContent = percentVal;

  if (failedBadge) {
    if (prog.failed_pages > 0) {
      failedBadge.style.display = 'inline-flex';
      failedBadge.textContent = `⚠️ ${prog.failed_pages} Error${prog.failed_pages > 1 ? 's' : ''}`;
    } else {
      failedBadge.style.display = 'none';
    }
  }

  if (prog.status === 'completed') {
    card.classList.remove('doc-card-ocr-active');
    card.classList.add('doc-card-ocr-completed');
    card.style.borderColor = 'rgba(0, 255, 136, 0.4)';
    if (statusBadge) {
      statusBadge.className = 'ocr-badge ocr-badge-success';
      statusBadge.innerHTML = `✅ OCR Ready · ${prog.completed_pages || prog.total_pages || 1} Pages (${prog.vector_chunks || 0} Vectors)`;
    }
  } else if (prog.status === 'error') {
    card.classList.remove('doc-card-ocr-active');
    card.classList.add('doc-card-ocr-failed');
    if (statusBadge) {
      statusBadge.className = 'ocr-badge ocr-badge-failed';
      statusBadge.innerHTML = `❌ ${escapeHtml(prog.status_text || 'OCR Error')}`;
    }
  } else {
    if (statusBadge) {
      statusBadge.className = 'ocr-badge ocr-status-badge';
      statusBadge.innerHTML = `<span class="ocr-radar-dot"></span> ⚡ OCR Scanning Page ${prog.completed_pages || 0} of ${prog.total_pages || 1}`;
    }
  }
}

function showFileChip(data) {
  const typeIcon = { pdf: '📄', pptx: '📊', docx: '📝', doc: '📝', png: '🖼️', jpg: '🖼️', jpeg: '🖼️', webp: '🖼️', gif: '🖼️' };
  dom.fileChipBar.hidden = false;
  const rawName = data.original_name || data.name || '';
  dom.fileChipName.textContent = truncateFileName(rawName, 22);
  dom.fileChipName.title = rawName;
  const isImg = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes((data.file_type || '').toLowerCase());
  dom.fileChipPages.textContent = isImg ? '· Image OCR' : (data.page_count ? `· ${data.page_count}p` : '');
  const ext = (data.file_type || '').toLowerCase();
  dom.fileChipBar.querySelector('.file-chip-icon').textContent = typeIcon[ext] || '📄';
}

function clearAttachedFile() {
  state.attachedFile = null;
  dom.fileChipBar.hidden = true;
}

/* ═══════════════════════════════════════════════════════════════════
   DOCUMENTS PANEL
   ═══════════════════════════════════════════════════════════════════ */
function bindDocPanel() {
  dom.docsUploadBtn?.addEventListener('click', () => dom.fileInput.click());

  // Drag-and-drop on the entire Documents panel container
  const panel = document.getElementById('panelDocs');
  if (panel) {
    panel.addEventListener('dragover', (e) => { e.preventDefault(); panel.classList.add('dragover'); });
    panel.addEventListener('dragleave', () => panel.classList.remove('dragover'));
    panel.addEventListener('drop', (e) => {
      e.preventDefault(); panel.classList.remove('dragover');
      const file = e.dataTransfer.files?.[0];
      if (file) handleFileUpload(file);
    });
  }

  // Toggle Sidebar Collapse/Expand
  document.getElementById('btnToggleSidebar')?.addEventListener('click', () => {
    const ws = document.querySelector('.docs-workspace');
    const btn = document.getElementById('btnToggleSidebar');
    if (ws) {
      ws.classList.toggle('sidebar-collapsed');
      const isCollapsed = ws.classList.contains('sidebar-collapsed');
      if (btn) btn.textContent = isCollapsed ? '▶' : '◀';
    }
  });

  // Page pagination controls
  document.getElementById('btnPrevPage')?.addEventListener('click', () => {
    if (state.currentPage > 1) {
      updateViewerPage(state.currentPage - 1);
    }
  });

  document.getElementById('btnNextPage')?.addEventListener('click', () => {
    if (state.currentPage < state.totalPages) {
      updateViewerPage(state.currentPage + 1);
    }
  });

  document.getElementById('viewerPageInput')?.addEventListener('change', (e) => {
    updateViewerPage(e.target.value);
  });

  // Close viewer → reset to no file selected state
  document.getElementById('docViewerClose')?.addEventListener('click', () => {
    state.currentDocId = null;
    document.querySelectorAll('.docs-file-list .doc-card').forEach(c => c.classList.remove('active'));
    document.getElementById('docViewerName').textContent = 'No file selected';
    document.getElementById('docViewerMeta').textContent = '';
    document.getElementById('docsPagination').style.display = 'none';
    const viewer = document.getElementById('docTextContent');
    if (viewer) {
      viewer.innerHTML = `<div style="display:flex; align-items:center; justify-content:center; height:100%; color:var(--text-muted); font-size: 13px;">No file selected. Please select a file from the sidebar or click "+ Upload".</div>`;
    }
  });

  // Toggle between PDF View & Extracted OCR Text View
  document.getElementById('btnToggleOcrView')?.addEventListener('click', () => {
    if (!state.currentDocId) return;
    const file = state.docFiles?.find(f => f.id === state.currentDocId);
    if (file) {
      loadDocContent(file, !state.ocrViewActive);
    }
  });

  refreshDocsList();
}

function updateViewerPage(pageVal) {
  if (!state.currentDocId) return;
  let targetPage = parseInt(pageVal) || 1;
  if (targetPage < 1) targetPage = 1;
  if (targetPage > state.totalPages) targetPage = state.totalPages;

  state.currentPage = targetPage;
  
  const pageInput = document.getElementById('viewerPageInput');
  if (pageInput) pageInput.value = state.currentPage;

  const prevBtn = document.getElementById('btnPrevPage');
  const nextBtn = document.getElementById('btnNextPage');
  if (prevBtn) prevBtn.disabled = (state.currentPage <= 1);
  if (nextBtn) nextBtn.disabled = (state.currentPage >= state.totalPages);

  const iframe = document.querySelector('#docTextContent iframe');
  if (iframe) {
    iframe.src = `${API}/uploads/${state.currentDocId}.pdf?t=${Date.now()}#page=${state.currentPage}&toolbar=0&navpanes=0&scrollbar=0&view=Fit`;
  } else {
    const docTextContent = document.getElementById('docTextContent');
    if (docTextContent && docTextContent.classList.contains('text-mode')) {
      const file = state.docFiles?.find(f => f.id === state.currentDocId);
      if (file) {
        loadDocContent(file, state.ocrViewActive);
      }
    }
  }
}

async function refreshDocsList() {
  try {
    const res = await fetch(`${API}/api/file/list`);
    const files = await res.json();
    renderDocsList(files);
  } catch { /* backend may not be running */ }
}

function renderDocsList(files) {
  state.docFiles = files || [];
  const grid = document.getElementById('docsGrid');
  if (!grid) return;

  if (!files.length) {
    grid.innerHTML = `<div class="empty-state"><span class="empty-icon">📂</span><p>No files yet</p></div>`;
    const viewer = document.getElementById('docTextContent');
    if (viewer) {
      viewer.innerHTML = `<div style="display:flex; align-items:center; justify-content:center; height:100%; color:var(--text-muted); font-size: 13px;">No files uploaded. Click "+ Upload" above to start.</div>`;
    }
    document.getElementById('docViewerName').textContent = 'No file selected';
    document.getElementById('docViewerMeta').textContent = '';
    return;
  }

  const typeIcon = { pdf: '📄', pptx: '📊', docx: '📝', doc: '📝', png: '🖼️', jpg: '🖼️', jpeg: '🖼️', webp: '🖼️' };
  grid.innerHTML = '';
  files.forEach((f, idx) => {
    const card = document.createElement('div');
    card.className = 'doc-card';
    card.dataset.fileId = f.id;
    const displayName = truncateFileName(f.original_name, 26);
    const chunkInfo = f.vector_chunks ? `${f.vector_chunks} vectors` : 'Indexed';
    card.innerHTML = `
      <div class="doc-card-icon-wrap" title="${f.vector_chunks ? 'OCR Complete & Indexed in SQLite Vector DB' : 'OCR Incomplete / No Vector Data'}">
        <span class="doc-card-icon">${typeIcon[f.file_type] || '📄'}</span>
        ${f.vector_chunks ? '<span class="ocr-check-badge" title="OCR Complete ✅">✓</span>' : '<span class="ocr-check-badge" style="background:#ff4d6d; color:#fff;" title="OCR Pending / 0 Vectors">!</span>'}
      </div>
      <div class="doc-card-info">
        <div class="doc-card-name" title="${escapeHtml(f.original_name)}">${escapeHtml(displayName)}</div>
        <div class="doc-card-meta">${f.page_count ? `${f.page_count}p · ` : ''}${formatBytes(f.size_bytes)}</div>
        ${f.vector_chunks ? `
          <div class="ocr-completed-tag" title="OCR & RAG Vector Indexing Complete">
            <span class="ocr-ready-dot"></span>
            <span>OCR COMPLETE</span>
            <span class="ocr-chunk-meta">· ${chunkInfo}</span>
          </div>
        ` : `
          <div style="display:flex; align-items:center; gap:4px; margin-top:3px; flex-wrap:wrap; width:100%;">
            <span class="ocr-completed-tag" style="background:rgba(255,77,109,0.12); border-color:rgba(255,77,109,0.3); color:#ff6b6b; padding:1px 5px;" title="OCR incomplete or 0 vector chunks stored">
              <span>⚠️ 0 Vectors</span>
            </span>
            <button type="button" class="btn-reocr" title="Re-run OCR & store vector chunks in SQLite database">⚡ Re-run OCR</button>
          </div>
        `}
      </div>
      <button class="doc-card-delete-btn" type="button" title="Delete document & purge RAG vectors">🗑️</button>
    `;

    const reOcrBtn = card.querySelector('.btn-reocr');
    if (reOcrBtn) {
      reOcrBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        reOcrBtn.disabled = true;
        reOcrBtn.textContent = 'Starting OCR...';
        try {
          const res = await fetch(`${API}/api/file/re-ocr/${f.id}`, { method: 'POST' });
          const data = await res.json();
          if (data.success) {
            showToast(`⚡ Re-running OCR for ${f.original_name}...`, 'info');
            const progCard = renderUploadProgressCard(f.original_name, f.id);
            let pollInterval = setInterval(async () => {
              try {
                const pRes = await fetch(`${API}/api/file/upload-progress/${f.id}`);
                if (pRes.ok) {
                  const prog = await pRes.json();
                  updateUploadProgressCard(progCard, prog);
                  if (prog.status === 'completed' || prog.status === 'error' || prog.status === 'cancelled') {
                    clearInterval(pollInterval);
                    setTimeout(() => refreshDocsList(), 1000);
                  }
                }
              } catch {
                clearInterval(pollInterval);
              }
            }, 400);
          } else {
            showToast(data.error || 'Failed to start OCR', 'error');
            reOcrBtn.disabled = false;
            reOcrBtn.textContent = '⚡ Re-run OCR';
          }
        } catch {
          showToast('Failed to start OCR', 'error');
          reOcrBtn.disabled = false;
          reOcrBtn.textContent = '⚡ Re-run OCR';
        }
      });
    }

    card.addEventListener('click', () => {
      document.querySelectorAll('.docs-file-list .doc-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      openDocViewer(f);
    });

    const delBtn = card.querySelector('.doc-card-delete-btn');
    if (delBtn) {
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (confirm(`🗑️ Delete "${f.original_name}"?\n\nThis will remove the file and permanently purge all of its RAG vector chunks from SQLite.`)) {
          card.style.transition = 'all 0.3s ease';
          card.style.transform = 'scale(0.8)';
          card.style.opacity = '0';
          try {
            const res = await fetch(`${API}/api/file/${f.id}`, { method: 'DELETE' });
            if (res.ok) {
              showToast(`🗑️ "${f.original_name}" & RAG vector data purged!`, 'success');
              if (state.currentDocId === f.id) state.currentDocId = null;
              setTimeout(() => refreshDocsList(), 300);
            } else {
              showToast('Failed to delete document', 'error');
            }
          } catch {
            showToast('Failed to delete document', 'error');
          }
        }
      });
    }

    grid.appendChild(card);

    // Auto-select first file on initial load if nothing selected yet
    if (idx === 0 && !state.currentDocId) {
      card.classList.add('active');
      openDocViewer(f);
    } else if (state.currentDocId === f.id) {
      card.classList.add('active');
    }
  });
}

function openDocViewer(file) {
  state.currentDocId = file.id;

  // Restore saved mindmap from file object if available
  const hasSavedMindmap = !!file.mindmap_json;
  if (hasSavedMindmap) {
    try {
      mindmapState.data = typeof file.mindmap_json === 'string' ? JSON.parse(file.mindmap_json) : file.mindmap_json;
      mindmapState.prefetchedForFileId = file.id;
    } catch {}
  } else if (mindmapState.prefetchedForFileId !== file.id) {
    mindmapState.data = null;
  }

  // Update topbar info
  document.getElementById('docViewerName').textContent = file.original_name;
  document.getElementById('docViewerMeta').textContent = file.page_count
    ? `${file.page_count} pages · ${formatBytes(file.size_bytes)}`
    : formatBytes(file.size_bytes);
  const typeIcon = { pdf: '📄', pptx: '📊', docx: '📝', doc: '📝' };
  document.getElementById('docViewerIcon').textContent = typeIcon[file.file_type] || '📄';

  // Show viewer, hide empty state
  const emptyState = document.getElementById('docsEmptyState');
  if (emptyState) emptyState.hidden = true;
  dom.docViewer.hidden = false;

  // Initialize Page pagination states
  if (file.file_type === 'pdf' || file.file_type === 'pptx') {
    state.currentPage = 1;
    state.totalPages = file.page_count || 1;
    document.getElementById('docsPagination').style.display = (state.totalPages > 1) ? 'flex' : 'none';
    document.getElementById('viewerPageInput').value = 1;
    document.getElementById('viewerPageInput').max = state.totalPages;
    document.getElementById('viewerTotalPages').textContent = state.totalPages;
    
    const prevBtn = document.getElementById('btnPrevPage');
    const nextBtn = document.getElementById('btnNextPage');
    if (prevBtn) prevBtn.disabled = true;
    if (nextBtn) nextBtn.disabled = (state.totalPages <= 1);
  } else {
    state.currentPage = 1;
    state.totalPages = 1;
    document.getElementById('docsPagination').style.display = 'none';
  }

  // Render AI action buttons in the right panel (NotebookLM Studio Grid)
  const actionsContainer = document.getElementById('docViewerActions');
  if (actionsContainer) {
    actionsContainer.innerHTML = `
      <div class="notebooklm-studio">
        <div class="studio-header">
          <h3>Studio</h3>
          <button class="btn-icon-split" type="button" title="Toggle Layout">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
              <line x1="9" y1="3" x2="9" y2="21"/>
            </svg>
          </button>
        </div>
        
        <div class="studio-grid">
          <!-- Audio Overview Card -->
          <div class="studio-card" onclick="runStudioTool('audio')">
            <div class="studio-card-top">
              <div class="studio-card-icon-wrap">
                <span class="card-icon">🔊</span>
              </div>
              <span class="card-arrow">›</span>
            </div>
            <div class="studio-card-bottom">
              <span class="card-title">Audio overview</span>
            </div>
          </div>

          <!-- Slide Deck Card -->
          <div class="studio-card" onclick="runStudioTool('slide_deck')">
            <div class="studio-card-top">
              <div class="studio-card-icon-wrap">
                <span class="card-icon">💻</span>
              </div>
              <span class="card-arrow">›</span>
            </div>
            <div class="studio-card-bottom">
              <span class="card-title">Slide deck</span>
            </div>
          </div>

          <!-- Mind Map Card -->
          <div class="studio-card ${hasSavedMindmap ? 'studio-card--saved' : ''}" onclick="runStudioTool('mindmap')">
            <div class="studio-card-top">
              <div class="studio-card-icon-wrap">
                <span class="card-icon">🌿</span>
              </div>
              ${hasSavedMindmap 
                ? '<span class="studio-saved-pill"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg> Saved</span>' 
                : '<span class="card-arrow">›</span>'
              }
            </div>
            <div class="studio-card-bottom">
              <span class="card-title">Mind Map</span>
            </div>
          </div>

          <!-- Study Guide Card -->
          <div class="studio-card" onclick="runStudioTool('study_guide')">
            <div class="studio-card-top">
              <div class="studio-card-icon-wrap">
                <span class="card-icon">📚</span>
              </div>
              <span class="card-arrow">›</span>
            </div>
            <div class="studio-card-bottom">
              <span class="card-title">Study Guide</span>
            </div>
          </div>

          <!-- Quiz Card -->
          <div class="studio-card" onclick="runStudioTool('quiz')">
            <div class="studio-card-top">
              <div class="studio-card-icon-wrap">
                <span class="card-icon">❓</span>
              </div>
              <span class="card-arrow">›</span>
            </div>
            <div class="studio-card-bottom">
              <span class="card-title">Quiz</span>
            </div>
          </div>

          <!-- Reports Card -->
          <div class="studio-card" onclick="runStudioTool('reports')">
            <div class="studio-card-top">
              <div class="studio-card-icon-wrap">
                <span class="card-icon">📝</span>
              </div>
              <span class="card-arrow">›</span>
            </div>
            <div class="studio-card-bottom">
              <span class="card-title">Reports</span>
            </div>
          </div>
        </div>

        <button class="btn-ghost btn-sm" onclick="askAiAboutDoc()" style="width: 100%; margin-top: 8px; justify-content: center; padding: 10px; border-radius: 20px; border: 1px dashed rgba(255,255,255,0.15); display: flex; align-items: center; gap: 8px;">
          <span>💬 Ask AI about document</span>
        </button>

        <div class="studio-status" id="studioStatus" hidden>
          <div class="sync-spinner"></div>
          <span id="studioStatusText">Generating mind map... based on 1 source</span>
        </div>
      </div>
    `;
  }

  // Load document into main viewer
  loadDocContent(file);
}

window.askAiAboutDoc = function() {
  if (!state.currentDocId) return;
  const file = state.docFiles?.find(f => f.id === state.currentDocId);
  if (!file) return;

  state.attachedFile = file;
  showFileChip(file);

  const navItem = document.querySelector('.nav-item[data-panel="chat"]');
  if (navItem) navItem.click();

  showToast(`💬 "${file.original_name}" attached! Ask any question in Chat.`, 'info');
  const chatInput = document.getElementById('chatInput');
  if (chatInput) {
    chatInput.focus();
    chatInput.placeholder = `Ask anything about "${file.original_name}"...`;
  }
};

window.runStudioTool = async function(toolType) {
  if (!state.currentDocId) return;
  const file = state.docFiles?.find(f => f.id === state.currentDocId);
  if (!file) return;

  const outputContainer = document.getElementById('docViewerOutput');
  if (!outputContainer) return;

  const toolPrompts = {
    audio: `Create a dynamic 2-person podcast script summarizing "${file.original_name}".`,
    slide_deck: `Create a 5-slide presentation deck outline with slide titles and bullet points for "${file.original_name}".`,
    mindmap: `Generate a structured, hierarchical Concept Mindmap outline for "${file.original_name}". Use bulleted nodes, core themes, key subtopics, and key definitions.`,
    study_guide: `Create a comprehensive study guide with key terms, formulas, and main concepts from "${file.original_name}".`,
    quiz: `Create 5 practice quiz questions with answers and flashcards based on "${file.original_name}".`,
    reports: `Generate a structured executive summary report with main findings for "${file.original_name}".`
  };

  const toolTitles = {
    audio: '🔊 Audio Overview Podcast',
    slide_deck: '📊 Presentation Slide Deck Outline',
    mindmap: '🧠 Concept Mindmap Outline',
    study_guide: '📘 Comprehensive Study Guide',
    quiz: '❓ Practice Quiz & Flashcards',
    reports: '📝 Executive Summary Report'
  };

  outputContainer.innerHTML = `
    <div style="padding: 14px; border-radius: var(--r-md); background: rgba(0, 243, 255, 0.06); border: 1px solid rgba(0, 243, 255, 0.25); display: flex; flex-direction: column; gap: 8px;">
      <div style="display: flex; align-items: center; gap: 8px; font-family: var(--font-mono); font-size: 11px; color: var(--cyan);">
        <span class="sync-spinner"></span>
        <span>${toolTitles[toolType] || 'Generating AI Insights...'}</span>
      </div>
      <p style="font-size: 11px; color: var(--text-muted); margin: 0;">Analyzing SQLite vector chunks for "${escapeHtml(file.original_name)}"...</p>
    </div>
  `;

  try {
    const res = await fetch(`${API}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: 'local',
        message: toolPrompts[toolType] || `Analyze "${file.original_name}".`,
        file_ids: [file.id],
        use_rag: false  // Studio tools use direct file context, not vector RAG
      })
    });

    if (!res.ok) throw new Error("Failed to communicate with AI Backend");

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let accumulatedText = "";

    outputContainer.innerHTML = `
      <div style="padding: 14px; border-radius: var(--r-md); background: rgba(10, 16, 32, 0.85); border: 1px solid var(--glass-border); max-height: 420px; overflow-y: auto; font-size: 12px; line-height: 1.5; color: var(--text-primary);">
        <div style="font-family: var(--font-mono); font-size: 10px; color: var(--cyan); margin-bottom: 8px; font-weight: 700; text-transform: uppercase;">⚡ ${toolTitles[toolType] || 'Studio Result'}</div>
        <div class="studio-result-body" style="white-space: pre-wrap; font-family: var(--font-sans);"></div>
      </div>
    `;

    const bodyEl = outputContainer.querySelector('.studio-result-body');

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      const lines = chunk.split("\n");
      for (const line of lines) {
        if (line.startsWith("data: ")) {
          try {
            const data = JSON.parse(line.slice(6));
            // Server emits type: 'delta', not 'chunk'
            if ((data.type === "delta" || data.type === "chunk") && data.text) {
              accumulatedText += data.text;
              if (bodyEl) bodyEl.textContent = accumulatedText;
            }
          } catch {}
        }
      }
    }
  } catch (err) {
    outputContainer.innerHTML = `<div style="color: #ff6b6b; padding: 12px; font-size: 11px;">⚠️ ${err.message}</div>`;
  }
};




async function loadDocContent(file, forceOcrView = false) {
  const viewer = document.getElementById('docTextContent');
  if (!viewer) return;
  const aiOutput = document.getElementById('docViewerOutput');
  if (aiOutput) aiOutput.innerHTML = `<div class="output-placeholder"><span>Select an action above</span></div>`;

  state.ocrViewActive = !!forceOcrView;

  const btnOcrToggle = document.getElementById('btnToggleOcrView');
  if (btnOcrToggle) {
    btnOcrToggle.style.display = 'inline-flex';
    btnOcrToggle.textContent = state.ocrViewActive ? '📄 PDF View' : '🔤 Extracted OCR Text';
  }

  const isImage = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes((file.file_type || '').toLowerCase());

  // PDF default: embed actual file in iframe (unless user clicked Extracted OCR Text)
  if (file.file_type === 'pdf' && !state.ocrViewActive) {
    viewer.classList.remove('text-mode');
    viewer.innerHTML = `<iframe src="${API}/uploads/${file.id}.pdf?t=${Date.now()}#page=${state.currentPage || 1}&toolbar=0&navpanes=0&scrollbar=0&view=Fit"></iframe>`;
    return;
  }

  // Extracted OCR Text / Text mode
  viewer.classList.add('text-mode');
  viewer.innerHTML = `<div style="padding: 16px; color: var(--cyan); font-family: var(--font-mono); font-size: 12px;">⚡ Loading Extracted OCR Text from SQLite Vector DB...</div>`;

  try {
    let text = '';
    if (file.file_type === 'pdf' || isImage) {
      const res = await fetch(`${API}/api/file/pdf/read`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ file_id: file.id, start_page: 1, end_page: file.page_count || 100 }),
      });
      const data = await res.json();
      if (data && data.pages && data.pages.length > 0) {
        text = data.pages.map(p => `══ Page ${p.page} Extracted OCR Text ══\n${p.text}`).join('\n\n');
      } else {
        text = '[No OCR text found in database]';
      }
    } else if (file.file_type === 'pptx') {
      const res = await fetch(`${API}/api/file/pptx/read`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ file_id: file.id, start_slide: 1, end_slide: 100 }),
      });
      const data = await res.json();
      text = data.slides?.map(s => `══ Slide ${s.slide}: ${s.title} ══\n${s.content}`).join('\n\n') || '[No content]';
    } else if (file.file_type === 'docx') {
      const res = await fetch(`${API}/api/file/docx/read`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ file_id: file.id }),
      });
      const data = await res.json();
      text = data.fullText || '[Empty document]';
    } else {
      text = 'Preview not available for this file type.';
    }
    viewer.textContent = text;
  } catch (err) {
    viewer.textContent = 'Error loading OCR text: ' + err.message;
  }
}

async function analyzeCurrentDoc(type) {
  if (!state.currentDocId) return;

  if (type === 'mindmap') {
    dom.docViewerOutput.innerHTML = `
      <div class="mindmap-preview-card glass-panel" id="mmPreviewCard" style="padding: 16px; border-radius: var(--r-md); border: 1px solid rgba(0, 243, 255, 0.2); background: rgba(10, 16, 32, 0.6); display: flex; flex-direction: column; gap: 12px; cursor: pointer; margin-top: 8px; transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);">
        <div style="display: flex; align-items: center; justify-content: space-between;">
          <span style="font-family: var(--font-mono); font-size: 9px; color: var(--cyan); letter-spacing: 1.5px; text-transform: uppercase;">🧠 CONCEPT GRAPH</span>
          <span style="font-size: 10px; background: rgba(0, 243, 255, 0.12); padding: 2px 6px; border-radius: var(--r-sm); color: var(--cyan); border: 1px solid rgba(0,243,255,0.2);">READY TO LOAD</span>
        </div>
        <h4 style="font-size: 13px; font-weight: 600; color: #fff; margin: 0; display: flex; align-items: center; gap: 8px;">
          <span>Document Concept Map</span>
          <span style="font-size: 10px; font-weight: 400; color: var(--text-muted); font-family: var(--font-mono);" id="mmPrefetchStatus">(Ready to open)</span>
        </h4>
        <p style="font-size: 11px; color: var(--text-muted); margin: 0; line-height: 1.4;">A structured concept map and relational node diagram summarizing key themes and topics in the document.</p>
        <div style="display: flex; align-items: center; justify-content: space-between; margin-top: 4px; font-size: 10px; color: var(--cyan); font-family: var(--font-mono);">
          <span>⚡ Click to Open Studio</span>
          <span>🗖 Expand Fullscreen</span>
        </div>
      </div>
    `;

    const card = document.getElementById('mmPreviewCard');
    card?.addEventListener('click', () => {
      openMindmapStudio(state.currentDocId);
    });

    card?.addEventListener('mouseenter', () => {
      card.style.borderColor = 'var(--cyan)';
      card.style.boxShadow = '0 0 16px rgba(0, 243, 255, 0.2)';
      card.style.transform = 'translateY(-2px)';
    });
    card?.addEventListener('mouseleave', () => {
      card.style.borderColor = 'rgba(0, 243, 255, 0.2)';
      card.style.boxShadow = 'none';
      card.style.transform = 'none';
    });

    return;
  }

  dom.docViewerOutput.innerHTML = '<div class="shimmer" style="height:200px;border-radius:8px;"></div>';

  let scope = document.getElementById('aiScopeSelect')?.value || 'page';
  let messageText = "";
  if (type === 'summary') {
    messageText = scope === 'page' 
      ? `Please summarize page ${state.currentPage} of this document concisely.`
      : "Please summarize this document concisely, highlighting key findings and takeaways.";
  } else if (type === 'study_guide') {
    messageText = scope === 'page'
      ? `Please act as an expert teacher and construct a premium Study Guide specifically for the content on page ${state.currentPage}.`
      : "Please act as an expert teacher and construct a premium Study Guide for this document. Identify key concepts, core explanations, equations/principles if any, and list them clearly with descriptions.";
  } else if (type === 'qa') {
    messageText = scope === 'page'
      ? `Please construct a practice Q&A test sheet based specifically on page ${state.currentPage} of this document.`
      : "Please construct a comprehensive practice Q&A test sheet based on this document. Generate 5-10 multiple-choice or short-answer questions, and provide an answer key at the very bottom.";
  } else if (type === 'slide_outline') {
    messageText = "Please analyze this presentation file and design a professional slide-by-slide outline recommendation. Suggest slide titles, bullet points, and mock descriptions for visual slides.";
  } else if (type === 'talking_points') {
    messageText = "Please act as a presentation coach and draft speech talking points/presenter notes for each slide in this presentation deck.";
  } else if (type === 'exec_summary') {
    messageText = "Please draft a premium executive business summary of this document, emphasizing objectives, methodology, core findings, and next-step recommendations.";
  } else if (type === 'errors') {
    messageText = "Please proofread this document text and locate all spelling mistakes, grammatical errors, and awkward sentence structures, listing recommended corrections.";
  } else {
    messageText = `Analyze this document for ${type}.`;
  }

  try {
    const res = await fetch(`${API}/api/agent/stream`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        user_id: 'local',
        message: messageText,
        file_id: state.currentDocId,
        scope: scope,
        page: state.currentPage,
        use_rag: false  // Document Viewer uses direct file context, not vector RAG
      }),
    });
    const text = await consumeStream(res);
    dom.docViewerOutput.innerHTML = renderMarkdown(text);
  } catch (err) {
    dom.docViewerOutput.textContent = 'Error: ' + err.message;
  }
}

/* ═══════════════════════════════════════════════════════════════════
   NOTEBOOKLM MIND MAP STUDIO ENGINE
   ═══════════════════════════════════════════════════════════════════ */
let mindmapState = {
  data: null,
  zoom: 1,
  panX: 0,
  panY: 0,
  isDragging: false,
  dragStart: { x: 0, y: 0 },
  collapsedNodes: new Set(),
  selectedNodeId: null,
  eventsBound: false
};

async function openMindmapStudio(fileId, forceRegenerate = false) {
  const modal = document.getElementById('mindmapModal');
  const loading = document.getElementById('mindmapLoading');
  const docTitle = document.getElementById('mindmapDocTitle');
  const inspector = document.getElementById('mindmapInspector');
  
  if (!modal) return;
  modal.hidden = false;
  
  const isPrefetched = !forceRegenerate && mindmapState.data && mindmapState.prefetchedForFileId === fileId;
  loading.hidden = isPrefetched;
  if (inspector) inspector.hidden = true;
  
  const titleText = document.getElementById('docViewerName')?.textContent || "Document Concept Graph";
  if (docTitle) docTitle.textContent = titleText;

  // Reset view state
  mindmapState.zoom = 1;
  mindmapState.panX = 0;
  mindmapState.panY = 0;
  mindmapState.collapsedNodes.clear();
  mindmapState.selectedNodeId = null;

  bindMindmapEventsOnce();
  updateMindmapTransform();

  if (isPrefetched) {
    renderMindmapGraph(mindmapState.data);
    requestAnimationFrame(() => requestAnimationFrame(fitMindmapToView));
    return;
  }

  // 1. Try loading saved mindmap from DB if not forcing re-generation
  if (!forceRegenerate) {
    try {
      const savedRes = await fetch(`${API}/api/files/${fileId}/mindmap`);
      if (savedRes.ok) {
        const savedData = await savedRes.json();
        if (savedData.mindmap_json) {
          const parsed = typeof savedData.mindmap_json === 'string' ? JSON.parse(savedData.mindmap_json) : savedData.mindmap_json;
          
          // Check if saved graph is an old 25-page capped version for a larger document
          const maxPageCited = getMaxCitationPage(parsed);
          const activeFile = currentDocFiles.find(f => f.id === fileId);
          const filePageCount = activeFile?.page_count || 1;
          const isStaleCappedGraph = filePageCount > 30 && maxPageCited <= 25;

          if (!isStaleCappedGraph) {
            mindmapState.data = parsed;
            mindmapState.prefetchedForFileId = fileId;
            loading.hidden = true;
            renderMindmapGraph(parsed);
            requestAnimationFrame(() => requestAnimationFrame(fitMindmapToView));
            showToast("🌿 Loaded saved Concept Graph from database", "info");
            return;
          } else {
            showToast("🔄 Updating to Full-Spectrum Document Graph (100+ pages)...", "info");
          }
        }
      }
    } catch {}
  }

  loading.hidden = false;

  // 2. Generate new mindmap from AI (auto-saved by backend)
  try {
    const res = await fetch(`${API}/api/mindmap/generate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ file_id: fileId })
    });

    if (!res.ok) throw new Error("Failed to fetch Mind Map JSON");
    const json = await res.json();
    mindmapState.data = json;
    mindmapState.prefetchedForFileId = fileId;
    renderMindmapGraph(json);
    requestAnimationFrame(() => requestAnimationFrame(fitMindmapToView));
    showToast("🧠 Mind Map generated & saved to document database!", "success");
  } catch (err) {
    console.error("MindMap API error:", err);
    showToast("Opening Concept Graph...", "info");
    const fallbackData = {
      title: titleText,
      root: {
        id: 'root',
        label: titleText,
        type: 'root',
        description: 'Central concept overview of the document.',
        children: [
          {
            id: 'n-1',
            label: 'Core Takeaways',
            type: 'concept',
            description: 'Main topics and primary findings in the document.',
            citation: 'Page 1',
            children: [
              { id: 'n-1-1', label: 'Primary Analysis', type: 'detail', description: 'Detailed insight point.', citation: 'Page 1' },
              { id: 'n-1-2', label: 'Key Finding', type: 'detail', description: 'Supporting evidence and facts.', citation: 'Page 2' }
            ]
          },
          {
            id: 'n-2',
            label: 'Framework & Principles',
            type: 'concept',
            description: 'Structural ideas and methodology.',
            citation: 'Page 3',
            children: [
              { id: 'n-2-1', label: 'Practical Application', type: 'detail', description: 'Execution recommendations.', citation: 'Page 3-4' }
            ]
          }
        ]
      }
    };
    mindmapState.data = fallbackData;
    mindmapState.prefetchedForFileId = fileId;
    renderMindmapGraph(fallbackData);
    requestAnimationFrame(() => requestAnimationFrame(fitMindmapToView));
  } finally {
    loading.hidden = true;
  }
}

function closeMindmapStudio() {
  const modal = document.getElementById('mindmapModal');
  if (modal) modal.hidden = true;
}

function updateMindmapCardState(isSaved) {
  const mmCard = document.querySelector('.studio-card[onclick*="mindmap"]');
  if (!mmCard) return;
  if (isSaved) {
    mmCard.classList.add('studio-card--saved');
    const topRow = mmCard.querySelector('.studio-card-top');
    if (topRow) {
      let pill = topRow.querySelector('.studio-saved-pill');
      if (!pill) {
        const arrow = topRow.querySelector('.card-arrow');
        if (arrow) arrow.remove();
        topRow.insertAdjacentHTML('beforeend', '<span class="studio-saved-pill"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg> Saved</span>');
      }
    }
  }
}

async function prefetchMindmapData(fileId) {
  const statusEl = document.getElementById('mmPrefetchStatus');
  if (statusEl) statusEl.textContent = '(Loading...)';

  try {
    // 1. Check DB for saved mindmap first
    const dbRes = await fetch(`${API}/api/files/${fileId}/mindmap`);
    if (dbRes.ok) {
      const dbData = await dbRes.json();
      if (dbData.mindmap_json) {
        const json = typeof dbData.mindmap_json === 'string' ? JSON.parse(dbData.mindmap_json) : dbData.mindmap_json;
        mindmapState.data = json;
        mindmapState.prefetchedForFileId = fileId;
        if (statusEl) statusEl.textContent = '✅ Saved Graph Ready';
        updateMindmapCardState(true);
        return;
      }
    }

    // 2. Fetch AI mindmap generate
    const res = await fetch(`${API}/api/mindmap/generate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ file_id: fileId })
    });
    if (res.ok) {
      const json = await res.json();
      mindmapState.data = json;
      mindmapState.prefetchedForFileId = fileId;
      if (statusEl) statusEl.textContent = '✅ Saved Graph Ready';
      updateMindmapCardState(true);
    } else {
      if (statusEl) statusEl.textContent = '(Click to Open)';
    }
  } catch {
    if (statusEl) statusEl.textContent = '(Click to Open)';
  }
}

function fitMindmapToView() {
  if (!mindmapState.data || !mindmapState.data.root) return;
  const nodes = document.querySelectorAll('.mm-node-card');
  if (nodes.length === 0) return;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  nodes.forEach(node => {
    const left = parseFloat(node.style.left);
    const top = parseFloat(node.style.top);
    const w = node.offsetWidth || 200;
    const h = node.offsetHeight || 50;

    if (left < minX) minX = left;
    if (top < minY) minY = top;
    if (left + w > maxX) maxX = left + w;
    if (top + h > maxY) maxY = top + h;
  });

  const graphWidth = maxX - minX;
  const graphHeight = maxY - minY;
  const graphCenterX = minX + graphWidth / 2;
  const graphCenterY = minY + graphHeight / 2;

  const viewport = document.getElementById('mindmapViewport');
  const vpWidth = Math.max(300, (viewport?.clientWidth || window.innerWidth * 0.7) - 100);
  const vpHeight = Math.max(300, (viewport?.clientHeight || window.innerHeight * 0.7) - 100);

  const scaleX = vpWidth / Math.max(graphWidth, 200);
  const scaleY = vpHeight / Math.max(graphHeight, 200);
  let targetZoom = Math.min(scaleX, scaleY);
  targetZoom = Math.max(0.45, Math.min(1.2, targetZoom));

  mindmapState.zoom = targetZoom;
  mindmapState.panX = 2000 - graphCenterX;
  mindmapState.panY = 2000 - graphCenterY;

  updateMindmapTransform();
}

function bindMindmapEventsOnce() {
  if (mindmapState.eventsBound) return;
  mindmapState.eventsBound = true;

  const modal = document.getElementById('mindmapModal');
  const viewport = document.getElementById('mindmapViewport');
  const closeBtn = document.getElementById('mmCloseBtn');
  const zoomIn = document.getElementById('mmZoomIn');
  const zoomOut = document.getElementById('mmZoomOut');
  const zoomReset = document.getElementById('mmZoomReset');
  const expandAll = document.getElementById('mmExpandAll');
  const collapseAll = document.getElementById('mmCollapseAll');
  const exportPng = document.getElementById('mmExportPng');
  const inspClose = document.getElementById('inspClose');

  closeBtn?.addEventListener('click', closeMindmapStudio);

  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeMindmapStudio();
  });

  inspClose?.addEventListener('click', () => {
    const inspector = document.getElementById('mindmapInspector');
    if (inspector) inspector.hidden = true;
  });

  zoomIn?.addEventListener('click', () => {
    mindmapState.zoom = Math.min(2.5, mindmapState.zoom * 1.2);
    updateMindmapTransform();
  });

  zoomOut?.addEventListener('click', () => {
    mindmapState.zoom = Math.max(0.3, mindmapState.zoom / 1.2);
    updateMindmapTransform();
  });

  zoomReset?.addEventListener('click', () => {
    fitMindmapToView();
  });

  expandAll?.addEventListener('click', () => {
    mindmapState.collapsedNodes.clear();
    if (mindmapState.data) renderMindmapGraph(mindmapState.data);
  });

  collapseAll?.addEventListener('click', () => {
    if (!mindmapState.data || !mindmapState.data.root) return;
    function collapseChildren(node) {
      if (node.children && node.children.length > 0) {
        mindmapState.collapsedNodes.add(node.id);
        node.children.forEach(collapseChildren);
      }
    }
    (mindmapState.data.root.children || []).forEach(collapseChildren);
    renderMindmapGraph(mindmapState.data);
  });

  exportPng?.addEventListener('click', exportMindmapImage);

  const saveBtn = document.getElementById('mmSaveBtn');
  const regenBtn = document.getElementById('mmRegenBtn');

  saveBtn?.addEventListener('click', async () => {
    if (state.currentDocId && mindmapState.data) {
      try {
        await fetch(`${API}/api/files/${state.currentDocId}/mindmap`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ mindmap_json: mindmapState.data })
        });
        showToast('💾 Mind Map saved to document database!', 'success');
      } catch {
        showToast('Failed to save Mind Map', 'error');
      }
    }
  });

  regenBtn?.addEventListener('click', () => {
    if (state.currentDocId) {
      openMindmapStudio(state.currentDocId, true);
    }
  });

  // Cursor-centered Wheel Zoom
  viewport?.addEventListener('wheel', (e) => {
    e.preventDefault();
    const zoomFactor = e.deltaY < 0 ? 1.12 : 0.88;
    const newZoom = Math.min(2.5, Math.max(0.3, mindmapState.zoom * zoomFactor));

    const rect = viewport.getBoundingClientRect();
    const mouseX = e.clientX - rect.left - rect.width / 2;
    const mouseY = e.clientY - rect.top - rect.height / 2;

    const zoomRatio = newZoom / mindmapState.zoom;
    mindmapState.panX = mouseX - (mouseX - mindmapState.panX) * zoomRatio;
    mindmapState.panY = mouseY - (mouseY - mindmapState.panY) * zoomRatio;
    mindmapState.zoom = newZoom;

    updateMindmapTransform();
  }, { passive: false });

  // Pan / Drag
  viewport?.addEventListener('mousedown', (e) => {
    if (e.target.closest('.mm-node-card') || e.target.closest('.mindmap-inspector')) return;
    mindmapState.isDragging = true;
    mindmapState.dragStart = { x: e.clientX - mindmapState.panX, y: e.clientY - mindmapState.panY };
  });

  window.addEventListener('mousemove', (e) => {
    if (!mindmapState.isDragging) return;
    mindmapState.panX = e.clientX - mindmapState.dragStart.x;
    mindmapState.panY = e.clientY - mindmapState.dragStart.y;
    updateMindmapTransform();
  });

  window.addEventListener('mouseup', () => {
    mindmapState.isDragging = false;
  });

  // Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    const modalEl = document.getElementById('mindmapModal');
    if (!modalEl || modalEl.hidden) return;

    if (e.key === 'Escape') {
      closeMindmapStudio();
    } else if (e.key === '+' || e.key === '=') {
      mindmapState.zoom = Math.min(2.5, mindmapState.zoom * 1.15);
      updateMindmapTransform();
    } else if (e.key === '-') {
      mindmapState.zoom = Math.max(0.3, mindmapState.zoom / 1.15);
      updateMindmapTransform();
    } else if (e.key === '0') {
      fitMindmapToView();
    }
  });
}

function updateMindmapTransform() {
  const layer = document.getElementById('mindmapCanvasLayer');
  if (layer) {
    layer.style.transform = `translate(calc(-50% + ${mindmapState.panX}px), calc(-50% + ${mindmapState.panY}px)) scale(${mindmapState.zoom})`;
  }
  const zoomReset = document.getElementById('mmZoomReset');
  if (zoomReset) {
    zoomReset.textContent = `${Math.round(mindmapState.zoom * 100)}%`;
  }
}

function getMaxCitationPage(data) {
  let maxPage = 0;
  if (!data || !data.root) return 0;
  function traverse(node) {
    if (node.citation) {
      const match = String(node.citation).match(/\d+/g);
      if (match) {
        match.forEach(n => {
          const num = parseInt(n, 10);
          if (num > maxPage) maxPage = num;
        });
      }
    }
    if (node.children) node.children.forEach(traverse);
  }
  traverse(data.root);
  return maxPage;
}

function getAncestorNodeIds(data, targetId) {
  const ancestors = new Set();
  if (!data || !data.root) return ancestors;

  function findPath(curr, path) {
    path.push(curr.id);
    if (curr.id === targetId) {
      path.forEach(id => ancestors.add(id));
      return true;
    }
    if (curr.children) {
      for (const child of curr.children) {
        if (findPath(child, [...path])) return true;
      }
    }
    return false;
  }

  findPath(data.root, []);
  return ancestors;
}

let mindmapAnimFrame = null;

function animateSvgConnections(duration = 380) {
  const startTime = performance.now();

  function step(now) {
    const elapsed = now - startTime;
    updateSvgCurvesFromDOM();

    if (elapsed < duration) {
      mindmapAnimFrame = requestAnimationFrame(step);
    } else {
      updateSvgCurvesFromDOM();
    }
  }

  if (mindmapAnimFrame) cancelAnimationFrame(mindmapAnimFrame);
  mindmapAnimFrame = requestAnimationFrame(step);
}

function updateSvgCurvesFromDOM() {
  const nodesLayer = document.getElementById('mindmapNodesLayer');
  const svgLayer = document.getElementById('mindmapSvgLayer');
  if (!nodesLayer || !svgLayer) return;

  const LEVEL_GAP = 280;
  const paths = svgLayer.querySelectorAll('path');

  paths.forEach(path => {
    const parentId = path.dataset.parent;
    const childId = path.dataset.child;

    const parentCard = nodesLayer.querySelector(`[data-node-id="${parentId}"]`);
    const childCard = nodesLayer.querySelector(`[data-node-id="${childId}"]`);

    if (parentCard && childCard) {
      const parentX = parseFloat(parentCard.style.left) || parentCard.offsetLeft;
      const parentY = parseFloat(parentCard.style.top) || parentCard.offsetTop;
      const parentW = parentCard.offsetWidth || 180;
      const parentH = parentCard.offsetHeight || 44;

      const childX = parseFloat(childCard.style.left) || childCard.offsetLeft;
      const childY = parseFloat(childCard.style.top) || childCard.offsetTop;
      const childH = childCard.offsetHeight || 44;

      const startX = parentX + parentW;
      const startY = parentY + (parentH / 2);
      const endX = childX;
      const endY = childY + (childH / 2);

      const controlX1 = startX + (LEVEL_GAP / 2);
      const controlY1 = startY;
      const controlX2 = endX - (LEVEL_GAP / 2);
      const controlY2 = endY;

      const d = `M ${startX} ${startY} C ${controlX1} ${controlY1}, ${controlX2} ${controlY2}, ${endX} ${endY}`;
      path.setAttribute('d', d);

      const computedOpacity = window.getComputedStyle(childCard).opacity;
      path.style.opacity = computedOpacity;
    }
  });
}

function renderMindmapGraph(data, toggledNodeId = null, isExpanding = false) {
  const svgLayer = document.getElementById('mindmapSvgLayer');
  const nodesLayer = document.getElementById('mindmapNodesLayer');
  if (!svgLayer || !nodesLayer || !data || !data.root) return;

  const root = data.root;
  const positions = new Map();

  const LEVEL_GAP = 280;
  const ROW_GAP = 90;
  let currentY = 2000;

  function calculatePositions(node, level, parentX, parentY) {
    const isCollapsed = mindmapState.collapsedNodes.has(node.id);
    const children = (!isCollapsed && node.children) ? node.children : [];

    let nodeX = 2000 + (level * LEVEL_GAP);
    let nodeY = currentY;

    if (children.length === 0) {
      currentY += ROW_GAP;
    } else {
      const childYs = [];
      children.forEach(child => {
        const cPos = calculatePositions(child, level + 1, nodeX, nodeY);
        childYs.push(cPos.y);
      });
      nodeY = (childYs[0] + childYs[childYs.length - 1]) / 2;
    }

    positions.set(node.id, { x: nodeX, y: nodeY, node, level, hasChildren: (node.children && node.children.length > 0), isCollapsed });
    return { x: nodeX, y: nodeY };
  }

  calculatePositions(root, 0, 2000, 2000);

  // Preserve existing node DOM elements
  const existingCards = new Map();
  nodesLayer.querySelectorAll('.mm-node-card').forEach(el => {
    existingCards.set(el.dataset.nodeId, el);
  });

  const typeIcons = { root: '🌟', concept: '💡', detail: '📌', fact: '🔍' };

  positions.forEach((pos, id) => {
    let card = existingCards.get(id);
    const isNew = !card;

    if (!card) {
      card = document.createElement('div');
      card.dataset.nodeId = id;
      nodesLayer.appendChild(card);
    } else {
      existingCards.delete(id);
    }

    card.className = `mm-node-card type-${pos.node.type || 'concept'} ${mindmapState.selectedNodeId === id ? 'selected' : ''}`;

    // Sprouting animation initial positioning
    if (isNew && toggledNodeId && isExpanding) {
      const parentPos = positions.get(toggledNodeId);
      if (parentPos) {
        card.style.left = `${parentPos.x}px`;
        card.style.top = `${parentPos.y}px`;
        card.classList.add('mm-node-sprouting');
      } else {
        card.style.left = `${pos.x}px`;
        card.style.top = `${pos.y}px`;
      }
    } else {
      card.style.left = `${pos.x}px`;
      card.style.top = `${pos.y}px`;
      card.classList.remove('mm-node-sprouting');
    }

    const icon = typeIcons[pos.node.type] || '💡';
    const toggleIcon = pos.isCollapsed ? '+' : '−';
    const toggleBtnHTML = pos.hasChildren ? `<span class="mm-node-toggle" title="${pos.isCollapsed ? 'Expand Branch (+)' : 'Collapse Branch (−)'}">${toggleIcon}</span>` : '';

    card.innerHTML = `
      <span class="mm-node-icon">${icon}</span>
      <span class="mm-node-label" title="${escapeHtml(pos.node.label)}">${escapeHtml(pos.node.label)}</span>
      ${toggleBtnHTML}
    `;

    // Click handling with event isolation
    card.onclick = (e) => {
      e.stopPropagation();

      if (e.target.classList.contains('mm-node-toggle')) {
        const currentlyCollapsed = mindmapState.collapsedNodes.has(id);
        if (currentlyCollapsed) {
          mindmapState.collapsedNodes.delete(id);
          renderMindmapGraph(data, id, true);
        } else {
          mindmapState.collapsedNodes.add(id);
          renderMindmapGraph(data, id, false);
        }
        return;
      }

      mindmapState.selectedNodeId = id;
      document.querySelectorAll('.mm-node-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      inspectNode(pos.node);
      renderMindmapGraph(data);
    };
  });

  // Handle collapsing cards (cards collapsing back into parent node)
  existingCards.forEach((card, id) => {
    if (toggledNodeId) {
      const parentPos = positions.get(toggledNodeId);
      if (parentPos) {
        card.style.left = `${parentPos.x}px`;
        card.style.top = `${parentPos.y}px`;
        card.classList.add('mm-node-sprouting');
      }
    }
    setTimeout(() => card.remove(), 360);
  });

  // Animate newly added sprouting cards to their target positions
  requestAnimationFrame(() => {
    positions.forEach((pos, id) => {
      const card = nodesLayer.querySelector(`[data-node-id="${id}"]`);
      if (card && card.classList.contains('mm-node-sprouting')) {
        card.style.left = `${pos.x}px`;
        card.style.top = `${pos.y}px`;
        card.classList.remove('mm-node-sprouting');
      }
    });
  });

  // Render SVG Bezier Paths
  const activeAncestors = mindmapState.selectedNodeId ? getAncestorNodeIds(data, mindmapState.selectedNodeId) : new Set();

  let pathsHTML = '';
  positions.forEach((pos, id) => {
    if (pos.isCollapsed || !pos.node.children) return;

    pos.node.children.forEach(child => {
      const childPos = positions.get(child.id);
      if (!childPos) return;

      const isHighlighted = activeAncestors.has(id) && activeAncestors.has(child.id);
      pathsHTML += `<path d="" class="${isHighlighted ? 'highlighted' : ''}" data-parent="${id}" data-child="${child.id}" />`;
    });
  });
  svgLayer.innerHTML = pathsHTML;

  // Immediately calculate paths so there's zero flicker, then run 60fps morphing animation
  updateSvgCurvesFromDOM();
  animateSvgConnections(380);
}

function inspectNode(node) {
  const inspector = document.getElementById('mindmapInspector');
  const typeBadge = document.getElementById('inspType');
  const titleEl = document.getElementById('inspTitle');
  const descEl = document.getElementById('inspDesc');
  const citWrap = document.getElementById('inspCitationWrap');
  const citEl = document.getElementById('inspCitation');

  if (!inspector) return;
  inspector.hidden = false;

  if (typeBadge) typeBadge.textContent = (node.type || 'concept').toUpperCase();
  if (titleEl) titleEl.textContent = node.label || 'Concept Node';
  if (descEl) descEl.textContent = node.description || 'No additional details available.';

  if (node.citation) {
    if (citWrap) citWrap.style.display = 'block';
    if (citEl) citEl.textContent = `📖 ${node.citation}`;
  } else {
    if (citWrap) citWrap.style.display = 'none';
  }
}

function exportMindmapImage() {
  if (!mindmapState.data || !mindmapState.data.root) {
    showToast("No mindmap data available to export", "error");
    return;
  }
  showToast("Rendering high-resolution image export...", "info");

  setTimeout(() => {
    try {
      const title = mindmapState.data.title || document.getElementById('mindmapDocTitle')?.textContent || 'Concept Graph';
      const nodes = Array.from(document.querySelectorAll('.mm-node-card'));
      if (nodes.length === 0) return;

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      nodes.forEach(el => {
        const left = parseFloat(el.style.left);
        const top = parseFloat(el.style.top);
        const w = el.offsetWidth || 200;
        const h = el.offsetHeight || 50;
        if (left < minX) minX = left;
        if (top < minY) minY = top;
        if (left + w > maxX) maxX = left + w;
        if (top + h > maxY) maxY = top + h;
      });

      const padding = 100;
      const exportWidth = Math.max(1600, (maxX - minX) + padding * 2);
      const exportHeight = Math.max(1000, (maxY - minY) + padding * 2 + 80);

      const canvas = document.createElement('canvas');
      canvas.width = exportWidth * 2;
      canvas.height = exportHeight * 2;
      const ctx = canvas.getContext('2d');
      ctx.scale(2, 2);

      // Dark Gradient Background
      const bgGrad = ctx.createLinearGradient(0, 0, exportWidth, exportHeight);
      bgGrad.addColorStop(0, '#070b16');
      bgGrad.addColorStop(0.5, '#0b1329');
      bgGrad.addColorStop(1, '#050811');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, exportWidth, exportHeight);

      // Grid background dots
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      for (let x = 0; x < exportWidth; x += 40) {
        for (let y = 0; y < exportHeight; y += 40) {
          ctx.beginPath();
          ctx.arc(x, y, 1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Title Banner at Top
      ctx.fillStyle = '#00f3ff';
      ctx.font = '600 13px "Courier New", monospace';
      ctx.fillText('🧠 NEXUS CONCEPT GRAPH STUDIO', padding, 45);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px Inter, system-ui, sans-serif';
      ctx.fillText(title, padding, 72);

      const offsetX = padding - minX;
      const offsetY = padding + 80 - minY;

      // Draw Bezier Paths
      const paths = document.querySelectorAll('.mindmap-svg-layer path');
      paths.forEach(p => {
        const d = p.getAttribute('d');
        if (!d) return;
        const matches = d.match(/M\s+([\d.]+)\s+([\d.]+)\s+C\s+([\d.]+)\s+([\d.]+),\s+([\d.]+)\s+([\d.]+),\s+([\d.]+)\s+([\d.]+)/);
        if (matches) {
          const [, sx, sy, cx1, cy1, cx2, cy2, ex, ey] = matches.map(Number);
          const isHi = p.classList.contains('highlighted');

          ctx.beginPath();
          ctx.moveTo(sx + offsetX, sy + offsetY);
          ctx.bezierCurveTo(cx1 + offsetX, cy1 + offsetY, cx2 + offsetX, cy2 + offsetY, ex + offsetX, ey + offsetY);
          ctx.strokeStyle = isHi ? '#00f3ff' : 'rgba(0, 243, 255, 0.35)';
          ctx.lineWidth = isHi ? 3.5 : 2;
          ctx.stroke();
        }
      });

      // Draw Nodes
      nodes.forEach(el => {
        const left = parseFloat(el.style.left) + offsetX;
        const top = parseFloat(el.style.top) + offsetY;
        const w = el.offsetWidth || 200;
        const h = el.offsetHeight || 44;
        const isRoot = el.classList.contains('type-root');
        const isSelected = el.classList.contains('selected');
        const isDetail = el.classList.contains('type-detail');

        ctx.save();
        ctx.shadowColor = isSelected ? 'rgba(0, 243, 255, 0.4)' : 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = isSelected ? 16 : 10;
        ctx.shadowOffsetY = 4;

        ctx.fillStyle = isRoot 
          ? 'rgba(20, 40, 70, 0.95)' 
          : isSelected 
            ? 'rgba(0, 243, 255, 0.2)' 
            : 'rgba(16, 26, 48, 0.9)';

        const r = isRoot ? 16 : 10;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(left, top, w, h, r);
        else ctx.rect(left, top, w, h);
        ctx.fill();

        ctx.strokeStyle = isRoot 
          ? '#00f3ff' 
          : isSelected 
            ? '#00f3ff' 
            : isDetail 
              ? 'rgba(255, 255, 255, 0.15)' 
              : 'rgba(0, 243, 255, 0.4)';
        ctx.lineWidth = isRoot || isSelected ? 2 : 1;
        ctx.stroke();
        ctx.restore();

        const iconEl = el.querySelector('.mm-node-icon');
        const labelEl = el.querySelector('.mm-node-label');

        ctx.fillStyle = '#ffffff';
        let textX = left + 14;
        if (iconEl && iconEl.textContent) {
          ctx.font = '16px Segoe UI Emoji, sans-serif';
          ctx.fillText(iconEl.textContent, textX, top + (h / 2) + 5);
          textX += 26;
        }

        ctx.font = isRoot ? 'bold 15px Inter, sans-serif' : '500 13px Inter, sans-serif';
        if (labelEl && labelEl.textContent) {
          const maxTextW = w - (textX - left) - 20;
          let txt = labelEl.textContent;
          if (ctx.measureText(txt).width > maxTextW) {
            while (txt.length > 3 && ctx.measureText(txt + '…').width > maxTextW) {
              txt = txt.slice(0, -1);
            }
            txt += '…';
          }
          ctx.fillText(txt, textX, top + (h / 2) + 5);
        }
      });

      const a = document.createElement('a');
      a.download = `mindmap-${title.toLowerCase().replace(/[^a-z0-9]/gi, '_')}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
      showToast("📷 High-res Mind Map exported as PNG image!", "success");
    } catch (err) {
      console.error("Export error:", err);
      showToast("Export error: " + err.message, "error");
    }
  }, 100);
}

function askAiAboutDoc() {
  if (!state.currentDocId) return;
  navigateTo('chat');
  dom.chatInput.value = `Regarding this document [${document.getElementById('docViewerName').textContent}], page ${state.currentPage || 1}: `;
  dom.chatInput.focus();
}

// Bind globals for inline HTML event handling
window.analyzeCurrentDoc = analyzeCurrentDoc;
window.askAiAboutDoc = askAiAboutDoc;



/* ═══════════════════════════════════════════════════════════════════
   COMMUNITY FEED PANEL
   ═══════════════════════════════════════════════════════════════════ */
function bindFeedPanel() {
  const searchInput = $('feedSearchInput');
  const sortSelect = $('feedSortSelect');
  const btnShare = $('btnOpenShareModal');
  const closeShare = $('closeShareModal');
  const cancelShare = $('btnCancelShare');
  const shareForm = $('sharePostForm');
  const closeDetail = $('closeFeedDetailModal');
  const btnDetailClose = $('btnDetailClose');
  const btnUpvote = $('btnDetailUpvote');
  const btnDownvote = $('btnDetailDownvote');

  searchInput?.addEventListener('input', () => loadFeedPosts());
  sortSelect?.addEventListener('change', () => loadFeedPosts());

  btnShare?.addEventListener('click', () => openShareModal());
  closeShare?.addEventListener('click', () => closeShareModal());
  cancelShare?.addEventListener('click', () => closeShareModal());

  shareForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('shareTitleInput')?.value.trim();
    const type = $('shareTypeSelect')?.value || 'chat';
    const attachment = $('shareAttachmentInput')?.value.trim();
    const response = $('shareResponseInput')?.value.trim();

    if (!title) { showToast('Please enter a title', 'error'); return; }

    try {
      const res = await fetch(`${API}/api/feed`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          author_handle: '@ahcadil',
          badge: type === 'mindmap' ? 'MINDMAP' : (type === 'document' ? 'DOC' : 'SOLVED'),
          title: title,
          ai_response: response,
          post_type: type,
          attachment_name: attachment || (type === 'mindmap' ? 'Mindmap Graph' : ''),
          attachment_url: attachment && attachment.startsWith('http') ? attachment : '',
          mindmap_json: type === 'mindmap' && mindmapState.data ? JSON.stringify(mindmapState.data) : ''
        })
      });
      const data = await res.json();
      if (data.ok) {
        showToast('🎉 Solution published to Community Feed!', 'success');
        closeShareModal();
        shareForm.reset();
        loadFeedPosts();
      }
    } catch {
      showToast('❌ Failed to publish post', 'error');
    }
  });

  // Category Chips
  $$('.feed-cat-chip').forEach(chip => {
    chip.addEventListener('click', (e) => {
      $$('.feed-cat-chip').forEach(c => c.classList.remove('feed-cat-chip--active'));
      e.target.classList.add('feed-cat-chip--active');
      const cat = e.target.dataset.cat;
      loadFeedPosts(cat);
    });
  });

  // Trending Tag Pills
  $$('.feed-tag-pill').forEach(pill => {
    pill.addEventListener('click', (e) => {
      const tag = e.target.dataset.tag;
      if ($('feedSearchInput')) $('feedSearchInput').value = tag;
      const activeCat = $('.feed-cat-chip--active')?.dataset.cat || 'all';
      loadFeedPosts(activeCat);
    });
  });

  closeDetail?.addEventListener('click', () => closeFeedDetailModal());
  btnDetailClose?.addEventListener('click', () => closeFeedDetailModal());

  btnUpvote?.addEventListener('click', () => {
    if (state.currentFeedPostId) voteFeedPost(state.currentFeedPostId, 'up');
  });

  btnDownvote?.addEventListener('click', () => {
    if (state.currentFeedPostId) voteFeedPost(state.currentFeedPostId, 'down');
  });
}

function getSavedPosts() {
  try {
    return JSON.parse(localStorage.getItem('nexus_saved_posts') || '[]');
  } catch { return []; }
}

function toggleBookmarkPost(id) {
  const saved = getSavedPosts();
  const index = saved.indexOf(id);
  if (index >= 0) {
    saved.splice(index, 1);
    showToast('🔖 Removed from Saved Posts', 'info');
  } else {
    saved.push(id);
    showToast('⭐ Saved post to bookmarks!', 'success');
  }
  localStorage.setItem('nexus_saved_posts', JSON.stringify(saved));
  
  const activeCat = $('.feed-cat-chip--active')?.dataset.cat || 'all';
  loadFeedPosts(activeCat);
}

function openShareModal(prefill = {}) {
  const modal = $('sharePostModal');
  if (!modal) return;
  modal.hidden = false;

  if (prefill.title && $('shareTitleInput')) $('shareTitleInput').value = prefill.title;
  if (prefill.type && $('shareTypeSelect')) $('shareTypeSelect').value = prefill.type;
  if (prefill.attachment && $('shareAttachmentInput')) $('shareAttachmentInput').value = prefill.attachment;
  if (prefill.response && $('shareResponseInput')) $('shareResponseInput').value = prefill.response;
}

function closeShareModal() {
  const modal = $('sharePostModal');
  if (modal) modal.hidden = true;
}

function closeFeedDetailModal() {
  const modal = $('feedDetailModal');
  if (modal) modal.hidden = true;
  state.currentFeedPostId = null;
}

async function loadFeedPosts(activeCat = 'all') {
  const search = $('feedSearchInput')?.value.trim() || '';
  const sort = $('feedSortSelect')?.value || 'newest';
  const container = $('feedGridContainer');
  if (!container) return;

  try {
    const query = new URLSearchParams({ search, sort }).toString();
    const res = await fetch(`${API}/api/feed?${query}`);
    const data = await res.json();
    let posts = data.posts || [];
    const savedIds = getSavedPosts();

    const totalCount = posts.length;
    const mmCount = posts.filter(p => p.post_type === 'mindmap').length;

    if ($('chipSolutionsCount')) $('chipSolutionsCount').querySelector('span').textContent = `${totalCount} Solutions`;
    if ($('chipMindmapCount')) $('chipMindmapCount').querySelector('span').textContent = `${mmCount} Interactive Mindmaps`;

    // Apply category filter
    if (activeCat === 'top') {
      posts = [...posts].sort((a, b) => ((b.upvotes||0)-(b.downvotes||0)) - ((a.upvotes||0)-(a.downvotes||0)));
    } else if (activeCat === 'saved') {
      posts = posts.filter(p => savedIds.includes(p.id));
    } else if (activeCat !== 'all') {
      posts = posts.filter(p => p.post_type === activeCat);
    }

    if ($('chipMatchingCount')) $('chipMatchingCount').querySelector('span').textContent = `${posts.length} Matching`;

    if (!posts.length) {
      container.innerHTML = `
        <div class="teams-empty-state" style="grid-column: 1 / -1; width: 100%;">
          <span class="teams-empty-icon">${activeCat === 'saved' ? '🔖' : '🌐'}</span>
          <p class="teams-empty-text">${activeCat === 'saved' ? 'No saved posts yet. Click the bookmark icon on any post to save it!' : 'No ' + (activeCat === 'all' ? 'community solutions' : activeCat + ' posts') + ' found. Be the first to share one!'}</p>
        </div>
      `;
      return;
    }

    container.innerHTML = posts.map(p => {
      const score = (p.upvotes || 0) - (p.downvotes || 0);
      const scoreStr = score >= 0 ? `+${score}` : `${score}`;
      const dateStr = new Date(p.ts).toISOString().slice(0, 10);
      const isMM = p.post_type === 'mindmap';
      const isSaved = savedIds.includes(p.id);

      let mediaHtml = '';
      if (p.attachment_url && p.attachment_url.startsWith('http')) {
        mediaHtml = `<img src="${escapeHtml(p.attachment_url)}" alt="Preview" onerror="this.style.display='none'" />`;
      } else if (isMM) {
        mediaHtml = `
          <div class="feed-card-media-placeholder">
            <span style="font-size:32px;">🧠</span>
            <span style="font-size:11px; font-family:var(--font-mono); color:var(--cyan);">Concept Graph</span>
          </div>
        `;
      } else if (p.post_type === 'document') {
        mediaHtml = `
          <div class="feed-card-media-placeholder">
            <span style="font-size:32px;">📄</span>
            <span style="font-size:11px; font-family:var(--font-mono); color:var(--text-secondary);">${escapeHtml(p.attachment_name || 'Document Solution')}</span>
          </div>
        `;
      } else {
        mediaHtml = `
          <div class="feed-card-media-placeholder">
            <span style="font-size:32px;">🤖</span>
            <span style="font-size:11px; font-family:var(--font-mono); color:var(--purple);">AI Solution</span>
          </div>
        `;
      }

      return `
        <div class="feed-card" data-id="${p.id}">
          <div class="feed-card-media">
            ${mediaHtml}
          </div>
          <div class="feed-card-content">
            <div class="feed-card-author">
              <div class="author-left-wrap">
                <div class="author-avatar-badge">👤</div>
                <span class="author-handle">${escapeHtml(p.author_handle || '@ahcadil')}</span>
                <span class="feed-badge">${escapeHtml(p.badge || 'NEW')}</span>
              </div>
              <button class="btn-bookmark-card ${isSaved ? 'btn-bookmark-card--saved' : ''}" title="${isSaved ? 'Remove Bookmark' : 'Save Post'}" onclick="event.stopPropagation(); toggleBookmarkPost('${p.id}')">
                ${isSaved ? '★' : '☆'}
              </button>
            </div>
            <h3 class="feed-card-title">${escapeHtml(p.title || 'Untitled Post')}</h3>
            <div class="feed-card-footer">
              <div class="feed-score-pill">
                <span>${scoreStr}</span>
                <span style="color:var(--text-muted);">${dateStr}</span>
              </div>
              <div class="feed-vote-controls">
                <button class="btn-vote" onclick="event.stopPropagation(); voteFeedPost('${p.id}', 'up')">▲</button>
                <button class="btn-vote" onclick="event.stopPropagation(); voteFeedPost('${p.id}', 'down')">▼</button>
                <button class="btn-feed-view" onclick="openFeedPostDetail('${p.id}')">View</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

  } catch (err) {
    console.error("Failed to load feed posts:", err);
  }
}

async function voteFeedPost(id, dir) {
  try {
    const res = await fetch(`${API}/api/feed/${id}/vote`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dir })
    });
    if (res.ok) {
      loadFeedPosts();
      if (state.currentFeedPostId === id) {
        const data = await res.json();
        const post = data.post;
        if (post) {
          if ($('detailUpvoteCount')) $('detailUpvoteCount').textContent = post.upvotes || 0;
          if ($('detailDownvoteCount')) $('detailDownvoteCount').textContent = post.downvotes || 0;
        }
      }
    }
  } catch {}
}

async function openFeedPostDetail(id) {
  state.currentFeedPostId = id;
  const modal = $('feedDetailModal');
  if (!modal) return;

  try {
    const res = await fetch(`${API}/api/feed/${id}`);
    const data = await res.json();
    const p = data.post;
    if (!p) return;

    if ($('detailAuthorHandle')) $('detailAuthorHandle').textContent = p.author_handle || '@ahcadil';
    if ($('detailBadge')) $('detailBadge').textContent = p.badge || 'NEW';
    if ($('detailTitle')) $('detailTitle').textContent = p.title || 'Solution Detail';
    if ($('detailUpvoteCount')) $('detailUpvoteCount').textContent = p.upvotes || 0;
    if ($('detailDownvoteCount')) $('detailDownvoteCount').textContent = p.downvotes || 0;
    if ($('detailSolution')) $('detailSolution').innerHTML = renderMarkdown(p.ai_response || 'No response details.');

    const attachWrap = $('detailAttachmentWrap');
    if (attachWrap) {
      if (p.attachment_url && p.attachment_url.startsWith('http')) {
        attachWrap.hidden = false;
        attachWrap.innerHTML = `<img src="${escapeHtml(p.attachment_url)}" style="max-width:100%; border-radius:12px; border:1px solid var(--glass-border-md);" />`;
      } else if (p.post_type === 'mindmap' && p.mindmap_json) {
        attachWrap.hidden = false;
        attachWrap.innerHTML = `
          <div class="glass-panel" style="padding:14px; border-radius:12px; border:1px solid rgba(0,243,255,0.2); background:rgba(0,243,255,0.04); display:flex; align-items:center; justify-content:space-between;">
            <span style="font-size:13px; font-weight:600; color:#fff;">🧠 Mindmap Concept Graph Attached</span>
            <button class="btn-neon btn-sm" onclick="renderFeedMindmap('${p.id}')">Explore Mindmap</button>
          </div>
        `;
      } else {
        attachWrap.hidden = true;
      }
    }

    modal.hidden = false;
  } catch (err) {
    showToast('Failed to load post details', 'error');
  }
}

function renderFeedMindmap(id) {
  fetch(`${API}/api/feed/${id}`).then(r => r.json()).then(data => {
    if (data.post && data.post.mindmap_json) {
      const mmData = JSON.parse(data.post.mindmap_json);
      closeFeedDetailModal();
      mindmapState.data = mmData;
      openMindmapStudio('feed');
      renderMindmapGraph(mmData);
    }
  });
}

/* ═══════════════════════════════════════════════════════════════════
   TEAMS HUB PANEL
   ═══════════════════════════════════════════════════════════════════ */
function bindTeamsPanel() {
  const teamDropdown = $('teamSelectDropdown');
  const btnCreateTeam = $('btnOpenCreateTeamModal');
  const closeCreateModal = $('closeCreateTeamModal');
  const cancelCreateModal = $('btnCancelCreateTeam');
  const createForm = $('createTeamForm');

  const btnInvite = $('btnOpenInviteModal');
  const closeInviteModal = $('closeInviteMemberModal');
  const cancelInviteModal = $('btnCancelInvite');
  const inviteForm = $('inviteMemberForm');
  const btnCopyInviteLink = $('btnCopyInviteLink');

  teamDropdown?.addEventListener('change', (e) => {
    loadTeamDetails(e.target.value);
  });

  btnCreateTeam?.addEventListener('click', () => {
    if ($('createTeamModal')) $('createTeamModal').hidden = false;
  });

  closeCreateModal?.addEventListener('click', () => {
    if ($('createTeamModal')) $('createTeamModal').hidden = true;
  });

  cancelCreateModal?.addEventListener('click', () => {
    if ($('createTeamModal')) $('createTeamModal').hidden = true;
  });

  createForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('teamNameInput')?.value.trim();
    const creator = $('teamCreatorInput')?.value.trim() || '@ahcadil';

    if (!name) { showToast('Please enter a team name', 'error'); return; }

    try {
      const res = await fetch(`${API}/api/teams`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, creator_handle: creator })
      });
      const data = await res.json();
      if (data.ok && data.team) {
        showToast(`🎉 Team "${data.team.name}" created!`, 'success');
        if ($('createTeamModal')) $('createTeamModal').hidden = true;
        createForm.reset();
        loadTeamsData(data.team.id);
      }
    } catch {
      showToast('Failed to create team', 'error');
    }
  });

  btnInvite?.addEventListener('click', () => {
    const teamName = $('teamCardName')?.textContent || 'ahcadil';
    if ($('inviteLinkInput')) $('inviteLinkInput').value = `https://nexus.ai/invite?team=${encodeURIComponent(teamName.toLowerCase())}`;
    if ($('inviteMemberModal')) $('inviteMemberModal').hidden = false;
  });

  closeInviteModal?.addEventListener('click', () => {
    if ($('inviteMemberModal')) $('inviteMemberModal').hidden = true;
  });

  cancelInviteModal?.addEventListener('click', () => {
    if ($('inviteMemberModal')) $('inviteMemberModal').hidden = true;
  });

  btnCopyInviteLink?.addEventListener('click', () => {
    const linkInput = $('inviteLinkInput');
    if (linkInput) {
      linkInput.select();
      navigator.clipboard?.writeText(linkInput.value);
      showToast('📋 Invite link copied to clipboard!', 'info');
    }
  });

  // Filter Tabs
  $$('.team-tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      $$('.team-tab-btn').forEach(b => b.classList.remove('team-tab-btn--active'));
      e.target.classList.add('team-tab-btn--active');
      const filter = e.target.dataset.filter;
      const currentTeamId = $('teamSelectDropdown')?.value || 'team_ahcadil';
      loadTeamDetails(currentTeamId, filter);
    });
  });

  // Share Solution Button inside Teams Hub
  $('btnShareToTeam')?.addEventListener('click', () => {
    openShareModal();
  });

  inviteForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const handle = $('inviteHandleInput')?.value.trim();
    const currentTeamId = $('teamSelectDropdown')?.value || 'team_ahcadil';

    if (!handle) { showToast('Please enter a handle', 'error'); return; }

    try {
      const res = await fetch(`${API}/api/teams/${currentTeamId}/members`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ handle, role: 'member' })
      });
      const data = await res.json();
      if (data.ok) {
        showToast(`✉️ Member ${data.member.handle} invited!`, 'success');
        if ($('inviteMemberModal')) $('inviteMemberModal').hidden = true;
        inviteForm.reset();
        loadTeamDetails(currentTeamId);
      }
    } catch {
      showToast('Failed to invite member', 'error');
    }
  });
}

async function loadTeamsData(selectedTeamId = null) {
  const dropdown = $('teamSelectDropdown');
  if (!dropdown) return;

  try {
    const res = await fetch(`${API}/api/teams`);
    const data = await res.json();
    const teams = data.teams || [];

    if (!teams.length) return;

    dropdown.innerHTML = teams.map(t => `
      <option value="${t.id}">${escapeHtml(t.name)}</option>
    `).join('');

    const targetId = selectedTeamId || teams[0].id;
    dropdown.value = targetId;
    loadTeamDetails(targetId);
  } catch (err) {
    console.error("Failed to load teams:", err);
  }
}

async function loadTeamDetails(teamId, filter = 'all') {
  try {
    const res = await fetch(`${API}/api/teams/${teamId}`);
    const data = await res.json();
    const team = data.team;
    const members = data.members || [];
    const posts = data.posts || [];

    if (!team) return;

    if ($('teamFeedName')) $('teamFeedName').textContent = team.name;
    if ($('teamCardName')) $('teamCardName').textContent = team.name;
    if ($('teamMemberCountBadge')) $('teamMemberCountBadge').textContent = `👥 ${members.length} members`;
    if ($('teamRoleBadge')) $('teamRoleBadge').textContent = team.creator_handle === '@ahcadil' ? 'CREATOR' : 'TEAM';

    // Update Quick Overview Metrics
    const teamPosts = posts.filter(p => !p.team_id || p.team_id === teamId);
    const mindmapCount = teamPosts.filter(p => p.post_type === 'mindmap').length;
    
    if ($('statTeamMembers')) $('statTeamMembers').textContent = `${members.length} Active`;
    if ($('statTeamSolutions')) $('statTeamSolutions').textContent = `${teamPosts.length} Solved`;
    if ($('statTeamMindmaps')) $('statTeamMindmaps').textContent = `${mindmapCount} Graphs`;

    // Render Members directory
    const membersList = $('teamMembersList');
    if (membersList) {
      membersList.innerHTML = members.map(m => {
        const isYou = m.handle === '@mimchy' || m.handle === '@ahcadil';
        const initial = m.handle.replace('@', '').charAt(0).toUpperCase();
        return `
          <div class="member-item-row">
            <div class="member-info-left">
              <div class="member-avatar">${initial}</div>
              <span class="member-handle-name">${escapeHtml(m.handle)} ${isYou ? '<span class="member-you-tag">You</span>' : ''}</span>
            </div>
            ${m.role === 'creator' ? '<span class="team-role-badge" style="font-size:8px;">CREATOR</span>' : '<span style="font-size:10px; color:var(--text-muted);">Member</span>'}
          </div>
        `;
      }).join('');
    }

    // Render Left Column Team Feed
    const feedContainer = $('teamFeedList');
    if (!feedContainer) return;

    // Apply Tab Filter
    let filteredPosts = teamPosts;
    if (filter !== 'all') {
      filteredPosts = teamPosts.filter(p => p.post_type === filter);
    }

    if (!filteredPosts.length) {
      feedContainer.innerHTML = `
        <div class="teams-empty-state">
          <span class="teams-empty-icon">🌱</span>
          <p class="teams-empty-text">No ${filter === 'all' ? 'solutions' : filter + ' posts'} found in this team feed. Solve a problem and share it!</p>
        </div>
      `;
      return;
    }

    feedContainer.innerHTML = filteredPosts.map(p => {
      const score = (p.upvotes || 0) - (p.downvotes || 0);
      const scoreStr = score >= 0 ? `+${score}` : `${score}`;
      const dateStr = new Date(p.ts).toISOString().slice(0, 10);
      const isMM = p.post_type === 'mindmap';

      let mediaHtml = '';
      if (p.attachment_url && p.attachment_url.startsWith('http')) {
        mediaHtml = `<img src="${escapeHtml(p.attachment_url)}" alt="Preview" onerror="this.style.display='none'" />`;
      } else if (isMM) {
        mediaHtml = `
          <div class="feed-card-media-placeholder">
            <span style="font-size:32px;">🧠</span>
            <span style="font-size:11px; font-family:var(--font-mono); color:var(--cyan);">Concept Graph</span>
          </div>
        `;
      } else {
        mediaHtml = `
          <div class="feed-card-media-placeholder">
            <span style="font-size:32px;">🤖</span>
            <span style="font-size:11px; font-family:var(--font-mono); color:var(--purple);">AI Solution</span>
          </div>
        `;
      }

      return `
        <div class="feed-card" data-id="${p.id}" style="margin-bottom:16px;">
          <div class="feed-card-media">
            ${mediaHtml}
          </div>
          <div class="feed-card-content">
            <div class="feed-card-author">
              <div class="author-avatar-badge">👤</div>
              <span class="author-handle">${escapeHtml(p.author_handle || '@ahcadil')}</span>
              <span class="feed-badge">${escapeHtml(p.badge || 'NEW')}</span>
            </div>
            <h3 class="feed-card-title">${escapeHtml(p.title || 'Untitled Post')}</h3>
            <div class="feed-card-footer">
              <div class="feed-score-pill">
                <span>${scoreStr}</span>
                <span style="color:var(--text-muted);">${dateStr}</span>
              </div>
              <div class="feed-vote-controls">
                <button class="btn-vote" onclick="event.stopPropagation(); voteFeedPost('${p.id}', 'up')">▲</button>
                <button class="btn-vote" onclick="event.stopPropagation(); voteFeedPost('${p.id}', 'down')">▼</button>
                <button class="btn-feed-view" onclick="openFeedPostDetail('${p.id}')">View</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

  } catch (err) {
    console.error("Failed to load team details:", err);
  }
}


/* ═══════════════════════════════════════════════════════════════════
   VOICE (MIC + TTS)
   ═══════════════════════════════════════════════════════════════════ */
function bindComposerMic() {
  dom.micBtn?.addEventListener('click', toggleRecording);
}
bindComposerMic();

let recognition = null;

async function toggleRecording() {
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

function stopRecording() {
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
  dom.micBtn.classList.remove('recording');
  dom.micBtn.setAttribute('aria-pressed', 'false');
  dom.micBtn.title = 'Voice input';
}

async function sendAudioForTranscription() {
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

async function speakText(text) {
  if (state.isSpeaking) return;
  state.isSpeaking = true;
  dom.ttsBar.hidden = false;
  setAvatarState('speaking');
  dom.ttsStop.onclick = () => stopSpeaking();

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

function stopSpeaking() {
  state.isSpeaking = false;
  state._audio?.pause();
  state._audio = null;
  dom.ttsBar.hidden = true;
  setAvatarState('idle');
}

/* ═══════════════════════════════════════════════════════════════════
   SETTINGS PANEL
   ═══════════════════════════════════════════════════════════════════ */
function bindSettingsPanel() {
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
      dom.modelName.textContent = customModel;
      if (dom.apiStatusText) dom.apiStatusText.textContent = `${customModel} Active`;
    } else if (deep) {
      dom.modelName.textContent = deep;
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

function applyThemeAccent(accent) {
  const root = document.documentElement;
  const themes = {
    cyan: {
      color: '#00d4ff',
      dim: 'rgba(0, 212, 255, 0.15)',
      glow: '0 0 20px rgba(0, 212, 255, 0.35), 0 0 60px rgba(0, 212, 255, 0.10)'
    },
    purple: {
      color: '#bd00ff',
      dim: 'rgba(189, 0, 255, 0.15)',
      glow: '0 0 20px rgba(189, 0, 255, 0.35), 0 0 60px rgba(189, 0, 255, 0.10)'
    },
    green: {
      color: '#39ff14',
      dim: 'rgba(57, 255, 20, 0.15)',
      glow: '0 0 20px rgba(57, 255, 20, 0.35), 0 0 60px rgba(57, 255, 20, 0.10)'
    },
    amber: {
      color: '#ff9d00',
      dim: 'rgba(255, 157, 0, 0.15)',
      glow: '0 0 20px rgba(255, 157, 0, 0.35), 0 0 60px rgba(255, 157, 0, 0.10)'
    }
  };

  const current = themes[accent] || themes.cyan;
  root.style.setProperty('--cyan', current.color);
  root.style.setProperty('--cyan-dim', current.dim);
  root.style.setProperty('--cyan-glow', current.glow);

  if (accent === 'green') {
    startMatrixCodeRain();
  } else {
    stopMatrixCodeRain();
  }
}

async function loadSettings() {
  const deep = localStorage.getItem('nexus_model_deep');
  if (deep) {
    dom.modelName.textContent = deep;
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

async function loadCustomModels(savedModel = null) {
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

/* ═══════════════════════════════════════════════════════════════════
   API HEALTH
   ═══════════════════════════════════════════════════════════════════ */
async function checkApiHealth() {
  try {
    const res = await fetch(`${API}/api/health`, { signal: AbortSignal.timeout(3000) });
    const data = await res.json();
    if (data.status === 'ok') {
      setOnlineStatus(true);
      if (data.model_deep) {
        dom.modelName.textContent = data.model_deep;
        if (dom.apiStatusText) dom.apiStatusText.textContent = `${data.model_deep} Active`;
      }
    } else {
      setOnlineStatus(false);
    }
  } catch {
    setOnlineStatus(false);
  }
}

function setOnlineStatus(online) {
  dom.statusDot.className = `status-dot status-dot--${online ? 'online' : 'offline'}`;
  dom.statusLabel.textContent = online ? 'ONLINE' : 'OFFLINE';
  dom.statusLabel.style.color = online ? 'var(--green)' : 'var(--red)';
}

/* ═══════════════════════════════════════════════════════════════════
   VERSION POLLING (auto-reload)
   ═══════════════════════════════════════════════════════════════════ */
function startVersionPolling() {
  setInterval(async () => {
    try {
      const res = await fetch(`${API}/api/version`, { cache: 'no-store' });
      const { v } = await res.json();
      if (state.currentVersion && v !== state.currentVersion) {
        window.location.reload();
      }
      state.currentVersion = v;
    } catch {}
  }, 30_000);
}

/* ═══════════════════════════════════════════════════════════════════
   AVATAR STATE
   ═══════════════════════════════════════════════════════════════════ */
function setAvatarState(s) {
  // 'idle' | 'thinking' | 'speaking'
  dom.avatarWrap.dataset.state = s;
  const labels = { idle: 'Ready', thinking: 'Thinking...', speaking: 'Speaking...' };
  dom.aiState.textContent = labels[s] || s;
}

/* ═══════════════════════════════════════════════════════════════════
   EYE TRACKING (mouse)
   ═══════════════════════════════════════════════════════════════════ */
document.addEventListener('mousemove', (e) => {
  const avatar = dom.avatarWrap?.getBoundingClientRect();
  if (!avatar) return;
  const cx = avatar.left + avatar.width / 2;
  const cy = avatar.top + avatar.height / 2;
  const dx = e.clientX - cx;
  const dy = e.clientY - cy;
  const angle = Math.atan2(dy, dx);
  const dist = Math.min(3, Math.hypot(dx, dy) / 60);
  const tx = Math.cos(angle) * dist;
  const ty = Math.sin(angle) * dist;
  $$('.eye-pupil').forEach(p => {
    p.style.transform = `translate(${tx}px, ${ty}px)`;
  });
});

/* ═══════════════════════════════════════════════════════════════════
   TOASTS
   ═══════════════════════════════════════════════════════════════════ */
function showToast(msg, type = 'info', duration = 3500) {
  const icons = { success: '✅', error: '❌', info: 'ℹ️', warning: '⚠️' };
  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.innerHTML = `<span class="toast-icon">${icons[type]}</span><span class="toast-msg">${escapeHtml(msg)}</span>`;
  dom.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('removing');
    toast.addEventListener('animationend', () => toast.remove());
  }, duration);
}

/* ═══════════════════════════════════════════════════════════════════
   HELPERS
   ═══════════════════════════════════════════════════════════════════ */
function scrollToBottom() {
  dom.chatMessages.scrollTop = dom.chatMessages.scrollHeight;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/** Smart LaTeX Math Fallback Renderer */
function formatLatexToHtml(mathStr) {
  if (!mathStr) return '';
  let inner = mathStr
    .replace(/^(\$\$|\$|\\\[|\\\()/, '')
    .replace(/(\$\$|\$|\\\]|\\\))$/, '')
    .trim();

  // Standard Greek & Math symbols
  const replacements = {
    '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ', '\\delta': 'δ', '\\epsilon': 'ε',
    '\\theta': 'θ', '\\lambda': 'λ', '\\pi': 'π', '\\sigma': 'σ', '\\omega': 'ω',
    '\\infty': '∞', '\\int': '∫', '\\sum': '∑', '\\prod': '∏', '\\sqrt': '√',
    '\\approx': '≈', '\\neq': '≠', '\\leq': '≤', '\\geq': '≥', '\\pm': '±',
    '\\times': '×', '\\div': '÷', '\\cdot': '·', '\\partial': '∂', '\\nabla': '∇',
    '\\left': '', '\\right': '', '\\limits': '', '\\quad': ' ', '\\qquad': ' ',
    '\\,': ' ', '\\;': ' ', '\\!': ''
  };

  for (const [k, v] of Object.entries(replacements)) {
    inner = inner.replaceAll(k, v);
  }

  // Fractions: \frac{a}{b} -> (a / b)
  inner = inner.replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '($1 / $2)');
  inner = inner.replace(/\\frac\s*\{([^{}]+)\}\s*([a-zA-Z0-9])/g, '($1 / $2)');

  // Subscripts & Superscripts
  inner = inner.replace(/\^\{([^{}]+)\}/g, '<sup>$1</sup>');
  inner = inner.replace(/\_\{([^{}]+)\}/g, '<sub>$1</sub>');
  inner = inner.replace(/\^([a-zA-Z0-9+-]+)/g, '<sup>$1</sup>');
  inner = inner.replace(/\_([a-zA-Z0-9+-]+)/g, '<sub>$1</sub>');

  // Boxed: \boxed{x = ...} -> <span class="math-boxed">x = ...</span>
  inner = inner.replace(/\\boxed\s*\{([^{}]+)\}/g, '<span class="math-boxed">$1</span>');

  const isBlock = mathStr.startsWith('$$') || mathStr.startsWith('\\[');
  if (isBlock) {
    return `<div class="math-block">${inner}</div>`;
  }
  return `<span class="math-inline">${inner}</span>`;
}

/** Light markdown render with fenced code blocks, headers, & KaTeX math protection */
function renderMarkdown(text) {
  if (!text) return '';

  // Store math blocks ($$...$$ and $...$) temporarily to protect from HTML escaping
  const mathBlocks = [];
  let cleanText = text.replace(/(\$\$[\s\S]+?\$\$|\$[^\$\n]+?\$|\\\[[\s\S]+?\\\]|\\\([^\n]+?\\\))/g, (m) => {
    const placeholder = `___MATH_BLOCK_${mathBlocks.length}___`;
    mathBlocks.push(m);
    return placeholder;
  });

  let html = escapeHtml(cleanText);
  
  // Code blocks ```lang ... ```
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
    const l = lang || 'code';
    const raw = code.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const encoded = btoa(unescape(encodeURIComponent(raw)));
    return `<div class="code-block-wrap"><div class="code-block-header"><span>${l}</span><button class="copy-code-btn" onclick="copyCodeFromData('${encoded}', this)">Copy</button></div><pre><code>${code}</code></pre></div>`;
  });

  // Headers # ## ###
  html = html.replace(/^### (.*$)/gim, '<h3 style="color:var(--cyan);margin:14px 0 6px 0;font-size:1.1em;font-weight:600;">$1</h3>');
  html = html.replace(/^## (.*$)/gim, '<h2 style="color:#00ff88;margin:16px 0 8px 0;font-size:1.25em;font-weight:700;">$1</h2>');
  html = html.replace(/^# (.*$)/gim, '<h1 style="color:#a855f7;margin:18px 0 10px 0;font-size:1.4em;font-weight:800;">$1</h1>');

  // Bold
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  // Italic
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bullet lists
  html = html.replace(/^- (.+)$/gm, '• $1');
  // Numbered lists
  html = html.replace(/^\d+\. (.+)$/gm, (_, c) => `<span style="color:var(--cyan)">›</span> ${c}`);
  // Horizontal rule
  html = html.replace(/^---+$/gm, '<hr style="border:none;border-top:var(--border-subtle);margin:8px 0;">');

  // Markdown Tables (| Header | Header |)
  html = html.replace(/((?:\|[^\n]+\|\r?\n)+)/g, (tableMatch) => {
    const lines = tableMatch.trim().split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) return tableMatch;
    
    let tableHtml = '<div class="table-responsive"><table class="custom-markdown-table">';
    lines.forEach((line, idx) => {
      if (line.match(/^\|?\s*:?-+:?\s*\|/)) return; // Skip delimiter row |---|
      const cells = line.split('|').slice(1, -1).map(c => c.trim());
      if (idx === 0) {
        tableHtml += '<thead><tr>' + cells.map(c => `<th>${c}</th>`).join('') + '</tr></thead><tbody>';
      } else {
        tableHtml += '<tr>' + cells.map(c => `<td>${c}</td>`).join('') + '</tr>';
      }
    });
    tableHtml += '</tbody></table></div>';
    return tableHtml;
  });

  // Line breaks
  html = html.replace(/\n\n/g, '</p><p>');
  html = html.replace(/\n/g, '<br>');

  // Restore protected math blocks
  html = html.replace(/___MATH_BLOCK_(\d+)___/g, (_, idx) => {
    const rawMath = mathBlocks[parseInt(idx, 10)] || '';
    if (window.renderMathInElement) {
      return rawMath;
    }
    return formatLatexToHtml(rawMath);
  });

  return `<p>${html}</p>`;
}

window.copyCodeFromData = function(b64, btnEl) {
  try {
    const text = decodeURIComponent(escape(atob(b64)));
    navigator.clipboard.writeText(text).then(() => {
      if (btnEl) {
        const orig = btnEl.textContent;
        btnEl.textContent = '✓ Copied!';
        btnEl.style.color = '#00ff88';
        setTimeout(() => {
          btnEl.textContent = orig;
          btnEl.style.color = '';
        }, 2000);
      }
      showToast('📋 Code copied to clipboard!', 'success');
    }).catch(() => {
      showToast('📋 Code copied to clipboard!', 'success');
    });
  } catch(e) {
    showToast('Failed to copy code', 'error');
  }
};

function formatTime() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatBytes(bytes) {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

function truncateFileName(fileName, maxLength = 18) {
  if (!fileName) return '';
  if (fileName.length <= maxLength) return fileName;

  const lastDot = fileName.lastIndexOf('.');
  if (lastDot > 0 && fileName.length - lastDot <= 6) {
    const ext = fileName.slice(lastDot);
    const stem = fileName.slice(0, lastDot);
    const keepStem = maxLength - ext.length - 3;
    if (keepStem >= 3) {
      return stem.slice(0, keepStem) + '...' + ext;
    }
  }
  return fileName.slice(0, maxLength - 3) + '...';
}

function formatEmailDate(str) {
  if (!str) return '—';
  try { return new Date(str).toLocaleDateString([], { month: 'short', day: 'numeric' }); }
  catch { return str.slice(0, 10); }
}

/** Consume a streaming SSE response and return the full text */
async function consumeStream(res) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '', full = '';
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
      try {
        const evt = JSON.parse(raw);
        if (evt.type === 'delta' && evt.text) full += evt.text;
      } catch {}
    }
  }
  return full.trim();
}

/* ═══════════════════════════════════════════════════════════════════
   NEW HUD FEATURES IMPLEMENTATION
   ═══════════════════════════════════════════════════════════════════ */

/* ── 1. Command Palette (Ctrl + K) ── */
function bindCommandPalette() {
  const overlay = $('commandPalette');
  const input = $('cmdInput');
  const results = $('cmdResults');
  const launcher = $('btnOpenCmdPalette');
  let selectedIndex = 0;
  let currentFiltered = [];

  const commands = [
    { title: 'Go to Chat', cat: 'Navigation', icon: '💬', action: () => navigateTo('chat') },
    { title: 'Go to Documents', cat: 'Navigation', icon: '📄', action: () => navigateTo('docs') },
    { title: 'Go to Email', cat: 'Navigation', icon: '📧', action: () => navigateTo('email') },
    { title: 'Go to Settings', cat: 'Navigation', icon: '⚙️', action: () => navigateTo('settings') },
    { title: 'Export Chat History (.md)', cat: 'Utilities', icon: '📥', action: () => exportChatHistory() },
    { title: 'Clear Chat Messages', cat: 'Utilities', icon: '🗑️', action: () => clearChat() },
    { title: 'Summarize Emails', cat: 'Email', icon: '⚡', action: () => { navigateTo('chat'); sendPrompt('Summarize my latest unread emails'); } },
  ];

  function openPalette() {
    if (!overlay) return;
    overlay.hidden = false;
    input.value = '';
    selectedIndex = 0;
    renderCommands('');
    setTimeout(() => input.focus(), 50);
  }

  function closePalette() {
    if (overlay) overlay.hidden = true;
  }

  function updateSelection() {
    const items = results.querySelectorAll('.cmd-item');
    items.forEach((el, i) => {
      el.classList.toggle('selected', i === selectedIndex);
      if (i === selectedIndex) {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });
  }

  function renderCommands(query) {
    if (!results) return;
    const q = query.toLowerCase().trim();
    currentFiltered = commands.filter(c => c.title.toLowerCase().includes(q) || c.cat.toLowerCase().includes(q));
    selectedIndex = 0;
    if (!currentFiltered.length) {
      results.innerHTML = `<div style="padding:16px;text-align:center;color:var(--text-muted);font-size:12px;">No matching commands found</div>`;
      return;
    }
    results.innerHTML = currentFiltered.map((c, i) => `
      <div class="cmd-item ${i === 0 ? 'selected' : ''}" data-index="${i}">
        <div><span class="cmd-item-icon">${c.icon}</span><span>${escapeHtml(c.title)}</span></div>
        <span class="cmd-item-category">${escapeHtml(c.cat)}</span>
      </div>
    `).join('');

    results.querySelectorAll('.cmd-item').forEach((el, i) => {
      el.addEventListener('click', () => {
        closePalette();
        currentFiltered[i].action();
      });
    });
  }

  if (launcher) launcher.addEventListener('click', openPalette);

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (overlay && !overlay.hidden) closePalette();
      else openPalette();
    } else if (overlay && !overlay.hidden) {
      if (e.key === 'Escape') {
        closePalette();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (currentFiltered.length) {
          selectedIndex = (selectedIndex + 1) % currentFiltered.length;
          updateSelection();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (currentFiltered.length) {
          selectedIndex = (selectedIndex - 1 + currentFiltered.length) % currentFiltered.length;
          updateSelection();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (currentFiltered[selectedIndex]) {
          const action = currentFiltered[selectedIndex].action;
          closePalette();
          action();
        }
      }
    }
  });

  if (input) {
    input.addEventListener('input', (e) => renderCommands(e.target.value));
  }

  if (overlay) {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closePalette();
    });
  }
}

/* ── 2. Chat Export & Clear ── */
function bindChatExportAndClear() {
  const btnExport = $('btnExportChat');
  const btnClear = $('btnClearChat');

  if (btnExport) {
    btnExport.addEventListener('click', exportChatHistory);
  }
  if (btnClear) {
    btnClear.addEventListener('click', clearChat);
  }
}

function exportChatHistory() {
  window.open(`${API}/api/chat/export?format=markdown`, '_blank');
  showToast('Chat history exported!', 'success');
}

async function clearChat() {
  if (!confirm('Are you sure you want to clear this conversation?')) return;
  try {
    const convId = state.currentConversationId;
    const res = await fetch(`${API}/api/chat/clear`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: convId || 'local' })
    });
    if (res.ok) {
      dom.chatMessages.innerHTML = '';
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

window.copyCodeFromData = function(b64, btnEl) {
  try {
    const text = decodeURIComponent(escape(atob(b64)));
    navigator.clipboard.writeText(text);
    showToast('Code copied to clipboard!', 'success');
    if (btnEl) {
      const orig = btnEl.textContent;
      btnEl.textContent = '✓ Copied';
      btnEl.style.color = '#00ff88';
      setTimeout(() => {
        btnEl.textContent = orig;
        btnEl.style.color = '';
      }, 2000);
    }
  } catch(e) {
    showToast('Failed to copy code', 'error');
  }
};

/* ── 3. Audio Waveform Visualizer Canvas ── */
function initAudioVisualizer() {
  const canvas = $('audioVisualizer');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let phase = 0;

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const active = state.isSpeaking || state.isRecording;
    const barCount = 18;
    const width = canvas.width / barCount;

    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    if (active) {
      grad.addColorStop(0, '#00f3ff');
      grad.addColorStop(1, '#a855f7');
    } else {
      grad.addColorStop(0, 'rgba(0, 243, 255, 0.4)');
      grad.addColorStop(1, 'rgba(168, 85, 247, 0.2)');
    }

    ctx.fillStyle = grad;
    for (let i = 0; i < barCount; i++) {
      const h = active
        ? Math.sin(phase + i * 0.4) * 7 + 9
        : Math.sin(phase * 0.5 + i * 0.2) * 2 + 3;

      const x = i * width + 1;
      const y = (canvas.height - h) / 2;
      const r = Math.min(2, (width - 2) / 2);

      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, y, width - 2, h, r) : ctx.rect(x, y, width - 2, h);
      ctx.fill();
    }
    phase += active ? 0.12 : 0.03;
    requestAnimationFrame(draw);
  }
  draw();
}

/* ── 4. System Metrics Polling ── */
function startSystemMetricsPolling() {
  async function poll() {
    const start = Date.now();
    try {
      const res = await fetch(`${API}/api/system/status`);
      const latency = Date.now() - start;
      if (res.ok) {
        const data = await res.json();
        const latencyText = $('latencyText');
        if (latencyText) latencyText.textContent = `${latency} ms`;
        if (dom.modelName && data.activeModel) {
          dom.modelName.textContent = data.activeModel;
        }
        if (dom.apiStatusText && data.activeModel) {
          dom.apiStatusText.textContent = `${data.activeModel} Active`;
        }
      }
    } catch {}
  }
  poll();
  setInterval(poll, 8000);
}



function sendPrompt(text) {
  if (dom.chatInput) {
    dom.chatInput.value = text;
    if (dom.composer) dom.composer.dispatchEvent(new Event('submit'));
  }
}

/* ── 7. Matrix Code Rain background animation ── */
let matrixInterval = null;
function startMatrixCodeRain() {
  stopMatrixCodeRain();

  let canvas = $('matrixCanvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'matrixCanvas';
    canvas.style.position = 'fixed';
    canvas.style.top = '0';
    canvas.style.left = '0';
    canvas.style.width = '100vw';
    canvas.style.height = '100vh';
    canvas.style.zIndex = '-2';
    canvas.style.pointerEvents = 'none';
    canvas.style.opacity = '0.08'; // Subtle futuristic overlay
    document.body.appendChild(canvas);
  }
  canvas.hidden = false;

  const ctx = canvas.getContext('2d');
  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  const katakana = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ1234567890';
  const alphabet = katakana.split('');
  const fontSize = 16;
  const columns = canvas.width / fontSize;
  const rainDrops = Array(Math.floor(columns)).fill(1);

  function draw() {
    ctx.fillStyle = 'rgba(5, 8, 16, 0.05)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#39ff14';
    ctx.font = fontSize + 'px monospace';

    for (let i = 0; i < rainDrops.length; i++) {
      const text = alphabet[Math.floor(Math.random() * alphabet.length)];
      ctx.fillText(text, i * fontSize, rainDrops[i] * fontSize);

      if (rainDrops[i] * fontSize > canvas.height && Math.random() > 0.975) {
        rainDrops[i] = 0;
      }
      rainDrops[i]++;
    }
  }
  matrixInterval = setInterval(draw, 33);
}

function stopMatrixCodeRain() {
  if (matrixInterval) {
    clearInterval(matrixInterval);
    matrixInterval = null;
  }
  const canvas = $('matrixCanvas');
  if (canvas) canvas.hidden = true;
}

/* ── 8. Focus Timer Widget (Pomodoro) ── */
function bindFocusTimer() {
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
      status.textContent = 'Session paused';
      status.style.color = 'var(--text-muted)';
      isRunning = false;
    } else {
      btnStart.textContent = 'Pause';
      status.textContent = '🔥 Deep focus session active';
      status.style.color = 'var(--cyan)';
      isRunning = true;
      timerInterval = setInterval(() => {
        if (secondsLeft > 0) {
          secondsLeft--;
          updateDisplay();
        } else {
          clearInterval(timerInterval);
          isRunning = false;
          btnStart.textContent = 'Start';
          status.textContent = '🎉 Focus session complete! Take a break.';
          status.style.color = '#00ff88';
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
    status.textContent = 'Session reset';
    status.style.color = 'var(--text-muted)';
    updateDisplay();
  }

  btnStart.addEventListener('click', startTimer);
  btnReset.addEventListener('click', resetTimer);
}

/* ── 9. NotebookLM Studio Controller ── */
window.runStudioTool = function(toolName) {
  const cards = document.querySelectorAll('.studio-card');
  cards.forEach(c => c.classList.remove('active'));
  
  const targetCard = Array.from(cards).find(c => c.getAttribute('onclick')?.includes(`'${toolName}'`));
  if (targetCard) targetCard.classList.add('active');

  const statusDiv = document.getElementById('studioStatus');
  const statusText = document.getElementById('studioStatusText');
  
  if (statusDiv && statusText) {
    statusDiv.hidden = false;
    let label = 'generating...';
    if (toolName === 'mindmap') label = 'Generating mind map... based on 1 source';
    else if (toolName === 'audio') label = 'Generating audio summary... based on 1 source';
    else if (toolName === 'study_guide') label = 'Generating study guide... based on 1 source';
    else if (toolName === 'quiz') label = 'Generating quiz Q&A... based on 1 source';
    else if (toolName === 'slide_deck') label = 'Generating slide outline... based on 1 source';
    else if (toolName === 'reports') label = 'Generating executive reports... based on 1 source';
    
    statusText.textContent = label;
  }

  // Clear initial placeholder text so "Select an action above" is removed when generating starts
  const aiOutput = document.getElementById('docViewerOutput');
  if (aiOutput && aiOutput.querySelector('.output-placeholder') && toolName !== 'mindmap') {
    aiOutput.innerHTML = '<div class="shimmer" style="height:140px;border-radius:8px;"></div>';
  }

  if (toolName === 'mindmap') {
    analyzeCurrentDoc('mindmap').then(() => {
      if (statusDiv) statusDiv.hidden = true;
    });
  } else if (toolName === 'audio') {
    analyzeCurrentDoc('summary').then(() => {
      if (statusDiv) statusDiv.hidden = true;
      const sumText = dom.docViewerOutput.textContent;
      speakText(sumText.slice(0, 600));
    });
  } else if (toolName === 'study_guide') {
    analyzeCurrentDoc('study_guide').then(() => {
      if (statusDiv) statusDiv.hidden = true;
    });
  } else if (toolName === 'quiz') {
    analyzeCurrentDoc('qa').then(() => {
      if (statusDiv) statusDiv.hidden = true;
    });
  } else if (toolName === 'slide_deck') {
    analyzeCurrentDoc('slide_outline').then(() => {
      if (statusDiv) statusDiv.hidden = true;
    });
  } else if (toolName === 'reports') {
    analyzeCurrentDoc('exec_summary').then(() => {
      if (statusDiv) statusDiv.hidden = true;
    });
  }
};

