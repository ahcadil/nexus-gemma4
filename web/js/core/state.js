/* ═══════════════════════════════════════════════════════════════════
   NEXUS CORE — state.js
   Centralized state management, API constants, and DOM getters
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

// Use relative path for API calls if served from backend, or localhost for local desktop/file:// dev
export const API = (typeof window !== 'undefined' && window.location.origin !== 'file://' && window.location.origin !== 'null') ? '' : 'http://localhost:8000';
export const MAX_HISTORY = 40;

export const state = {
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
  // Docs panel state
  currentDocId: null,
  currentPage: 1,
  totalPages: 1,
  docFiles: [],
  ocrViewActive: false,
  // Feed panel state
  currentFeedPostId: null,
  _audio: null,
};

/* ── DOM Cache & Selectors ────────────────────────────────────────── */
export const $ = (id) => document.getElementById(id);
export const $$ = (sel, root = document) => root.querySelectorAll(sel);

export const dom = {
  get appShell() { return $('appShell'); },
  get sidebar() { return document.querySelector('.sidebar'); },
  get sidebarToggle() { return $('sidebarToggle'); },
  get mobileMenuBtn() { return $('mobileMenuBtn'); },

  // Nav
  get navBtns() { return $$('.nav-item'); },
  get panelTitle() { return $('panelTitle'); },

  // Avatar / status
  get avatarWrap() { return $('avatarWrap'); },
  get aiState() { return $('aiState'); },
  get statusDot() { return $('statusDot'); },
  get statusLabel() { return $('statusLabel'); },
  get modelName() { return $('modelName'); },
  get apiStatusText() { return $('apiStatusText'); },

  // Chat History
  get chatHistoryList() { return $('chatHistoryList'); },
  get btnNewChatSidebar() { return $('btnNewChatSidebar'); },
  get btnNewChatHeader() { return $('btnNewChatHeader'); },

  // Chat
  get chatMessages() { return $('chatMessages'); },
  get composer() { return $('composer'); },
  get chatInput() { return $('chatInput'); },
  get sendBtn() { return $('sendBtn'); },
  get charCount() { return $('charCount'); },
  get attachBtn() { return $('attachBtn'); },
  get attachImgBtn() { return $('attachImgBtn'); },
  get screenCapBtn() { return $('screenCapBtn'); },
  get ragToggleBtn() { return $('ragToggleBtn'); },
  get micBtn() { return $('micBtn'); },
  get fileInput() { return $('fileInput'); },
  get imageInput() { return $('imageInput'); },
  get fileChipBar() { return $('fileChipBar'); },
  get fileChip() { return $('fileChip'); },
  get fileChipName() { return $('fileChipName'); },
  get fileChipPages() { return $('fileChipPages'); },
  get fileChipRemove() { return $('fileChipRemove'); },
  get ttsBar() { return $('ttsBar'); },
  get ttsStop() { return $('ttsStop'); },

  // Docs
  get docsUploadBtn() { return $('docsUploadBtn'); },
  get uploadZone() { return $('uploadZone'); },
  get docsGrid() { return $('docsGrid'); },
  get docsCount() { return $('docsCount'); },
  get docViewer() { return $('docViewer'); },
  get docViewerName() { return $('docViewerName'); },
  get docViewerMeta() { return $('docViewerMeta'); },
  get docViewerIcon() { return $('docViewerIcon'); },
  get docViewerOutput() { return $('docViewerOutput'); },
  get docViewerClose() { return $('docViewerClose'); },
  get docAnalyzeBtn() { return $('docAnalyzeBtn'); },
  get docIdeasBtn() { return $('docIdeasBtn'); },
  get docErrorsBtn() { return $('docErrorsBtn'); },
  get docAskBtn() { return $('docAskBtn'); },
  get docPageControls() { return $('docPageControls'); },
  get pageStart() { return $('pageStart'); },
  get pageEnd() { return $('pageEnd'); },
  get readPagesBtn() { return $('readPagesBtn'); },

  // Settings
  get apiKeyInput() { return $('apiKeyInput'); },
  get apiKeyToggle() { return $('apiKeyToggle'); },
  get saveApiConfig() { return $('saveApiConfig'); },
  get autoSpeakToggle() { return $('autoSpeakToggle'); },

  // Global
  get toastContainer() { return $('toastContainer'); },
  get globalLoader() { return $('globalLoader'); },
};
