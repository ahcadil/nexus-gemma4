/* ═══════════════════════════════════════════════════════════════════
   NEXUS CORE — main.js
   Master Application Orchestrator & Initialization Sequence
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

// Core State & Utilities
import { state, API, $, $$ } from './core/state.js';
import { showToast, escapeHtml, copyCodeFromData } from './core/utils.js';

// Components & Widgets
import {
  bindNavigation,
  bindSidebar,
  initAudioVisualizer,
  startSystemMetricsPolling,
  checkApiHealth,
  startVersionPolling
} from './components/sidebar.js';
import { bindCommandPalette } from './components/commandPalette.js';
import { bindFocusTimer } from './components/focusTimer.js';

// Modules
import { bindComposerMic } from './modules/voice.js';
import { bindFileHandling, handleFileUpload } from './modules/fileHandler.js';
import { openMindmapStudio } from './modules/mindmap.js';

// Pages
import {
  bindComposer,
  bindChatHistory,
  bindQuickChips,
  bindChatExportAndClear,
  loadChatHistoryList
} from './pages/chat.js';
import {
  bindDocPanel,
  askAiAboutDoc,
  analyzeCurrentDoc,
  runStudioTool
} from './pages/docs.js';
import {
  bindFeedPanel,
  openShareModal,
  closeShareModal,
  closeFeedDetailModal,
  toggleBookmarkPost,
  voteFeedPost,
  openFeedPostDetail,
  renderFeedMindmap
} from './pages/feed.js';
import { bindTeamsPanel } from './pages/teams.js';
import { bindSettingsPanel, loadSettings } from './pages/settings.js';

/* ── Expose Window Globals for Dynamic HTML Event Handlers ───────── */
window.copyCodeFromData = copyCodeFromData;
window.askAiAboutDoc = askAiAboutDoc;
window.analyzeCurrentDoc = analyzeCurrentDoc;
window.runStudioTool = runStudioTool;
window.openShareModal = openShareModal;
window.closeShareModal = closeShareModal;
window.closeFeedDetailModal = closeFeedDetailModal;
window.toggleBookmarkPost = toggleBookmarkPost;
window.voteFeedPost = voteFeedPost;
window.openFeedPostDetail = openFeedPostDetail;
window.renderFeedMindmap = renderFeedMindmap;
window.uploadAndAttachFile = handleFileUpload;

/* ═══════════════════════════════════════════════════════════════════
   INIT SEQUENCE
   ═══════════════════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => {
  bindNavigation();
  bindComposer();
  bindComposerMic();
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
  initAudioVisualizer();
});
