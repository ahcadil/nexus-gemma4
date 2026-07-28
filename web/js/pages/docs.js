/* ═══════════════════════════════════════════════════════════════════
   NEXUS PAGE — docs.js
   Documents Panel Logic (PDF Viewer, Extracted OCR Text, Studio Actions)
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

import { dom, state, API, $ } from '../core/state.js';
import { showToast, escapeHtml, formatBytes, truncateFileName, renderMarkdown } from '../core/utils.js';
import { handleFileUpload, showFileChip, renderUploadProgressCard, updateUploadProgressCard } from '../modules/fileHandler.js';
import { openMindmapStudio, mindmapState } from '../modules/mindmap.js';
import { speakText } from '../modules/voice.js';
import { navigateTo } from '../components/sidebar.js';

export function bindDocPanel() {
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

export function updateViewerPage(pageVal) {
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

export async function refreshDocsList() {
  try {
    const res = await fetch(`${API}/api/file/list`);
    const files = await res.json();
    renderDocsList(files);
  } catch { /* backend may not be running */ }
}
window.refreshDocsList = refreshDocsList;

export function renderDocsList(files) {
  state.docFiles = files || [];
  const grid = document.getElementById('docsGrid');
  if (!grid) return;

  if (!files.length) {
    grid.innerHTML = `<div class="empty-state"><span class="empty-icon">📂</span><p>No files yet</p></div>`;
    const viewer = document.getElementById('docTextContent');
    if (viewer) {
      viewer.innerHTML = `<div style="display:flex; align-items:center; justify-content:center; height:100%; color:var(--text-muted); font-size: 13px;">No files uploaded. Click "+ Upload" above to start.</div>`;
    }
    const docName = document.getElementById('docViewerName');
    const docMeta = document.getElementById('docViewerMeta');
    if (docName) docName.textContent = 'No file selected';
    if (docMeta) docMeta.textContent = '';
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

export function openDocViewer(file) {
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
  const nameEl = document.getElementById('docViewerName');
  const metaEl = document.getElementById('docViewerMeta');
  const iconEl = document.getElementById('docViewerIcon');
  if (nameEl) nameEl.textContent = file.original_name;
  if (metaEl) metaEl.textContent = file.page_count
    ? `${file.page_count} pages · ${formatBytes(file.size_bytes)}`
    : formatBytes(file.size_bytes);
  const typeIcon = { pdf: '📄', pptx: '📊', docx: '📝', doc: '📝' };
  if (iconEl) iconEl.textContent = typeIcon[file.file_type] || '📄';

  // Show viewer, hide empty state
  const emptyState = document.getElementById('docsEmptyState');
  if (emptyState) emptyState.hidden = true;
  if (dom.docViewer) dom.docViewer.hidden = false;

  // Initialize Page pagination states
  const docsPagination = document.getElementById('docsPagination');
  const viewerPageInput = document.getElementById('viewerPageInput');
  const viewerTotalPages = document.getElementById('viewerTotalPages');
  if (file.file_type === 'pdf' || file.file_type === 'pptx') {
    state.currentPage = 1;
    state.totalPages = file.page_count || 1;
    if (docsPagination) docsPagination.style.display = (state.totalPages > 1) ? 'flex' : 'none';
    if (viewerPageInput) {
      viewerPageInput.value = 1;
      viewerPageInput.max = state.totalPages;
    }
    if (viewerTotalPages) viewerTotalPages.textContent = state.totalPages;
    
    const prevBtn = document.getElementById('btnPrevPage');
    const nextBtn = document.getElementById('btnNextPage');
    if (prevBtn) prevBtn.disabled = true;
    if (nextBtn) nextBtn.disabled = (state.totalPages <= 1);
  } else {
    state.currentPage = 1;
    state.totalPages = 1;
    if (docsPagination) docsPagination.style.display = 'none';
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

export function askAiAboutDoc() {
  if (!state.currentDocId) return;
  const file = state.docFiles?.find(f => f.id === state.currentDocId);
  if (!file) return;

  state.attachedFile = file;
  showFileChip(file);

  navigateTo('chat');

  showToast(`💬 "${file.original_name}" attached! Ask any question in Chat.`, 'info');
  const chatInput = document.getElementById('chatInput');
  if (chatInput) {
    chatInput.focus();
    chatInput.placeholder = `Ask anything about "${file.original_name}"...`;
  }
}
window.askAiAboutDoc = askAiAboutDoc;

export async function loadDocContent(file, forceOcrView = false) {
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

export async function analyzeCurrentDoc(type) {
  if (!state.currentDocId) return;

  if (type === 'mindmap') {
    if (dom.docViewerOutput) {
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
    }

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

  if (dom.docViewerOutput) dom.docViewerOutput.innerHTML = '<div class="shimmer" style="height:200px;border-radius:8px;"></div>';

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
    if (dom.docViewerOutput) dom.docViewerOutput.innerHTML = renderMarkdown(text);
  } catch (err) {
    if (dom.docViewerOutput) dom.docViewerOutput.textContent = 'Error: ' + err.message;
  }
}
window.analyzeCurrentDoc = analyzeCurrentDoc;

export function runStudioTool(toolName) {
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
      if (dom.docViewerOutput) {
        const sumText = dom.docViewerOutput.textContent;
        speakText(sumText.slice(0, 600));
      }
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
}
window.runStudioTool = runStudioTool;
