/* ═══════════════════════════════════════════════════════════════════
   NEXUS MODULE — fileHandler.js
   File attachment, OCR processing & progress tracking
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

import { dom, state, API, $ } from '../core/state.js';
import { showToast, escapeHtml, truncateFileName } from '../core/utils.js';

export function bindFileHandling() {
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

export async function handleFileUpload(file) {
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
              setTimeout(() => {
                if (typeof window.refreshDocsList === 'function') window.refreshDocsList();
              }, 600);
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
              setTimeout(() => {
                if (typeof window.refreshDocsList === 'function') window.refreshDocsList();
              }, 1200);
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

export function renderUploadProgressCard(fileName, fileId = null) {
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
          setTimeout(() => {
            if (typeof window.refreshDocsList === 'function') window.refreshDocsList();
          }, 600);
        } catch {
          showToast('Failed to stop OCR', 'error');
        }
      });
    }
  }

  grid.insertBefore(card, grid.firstChild);
  return card;
}

export function updateUploadProgressCard(card, prog) {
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

export function showFileChip(data) {
  const typeIcon = { pdf: '📄', pptx: '📊', docx: '📝', doc: '📝', png: '🖼️', jpg: '🖼️', jpeg: '🖼️', webp: '🖼️', gif: '🖼️' };
  if (dom.fileChipBar) dom.fileChipBar.hidden = false;
  const rawName = data.original_name || data.name || '';
  if (dom.fileChipName) {
    dom.fileChipName.textContent = truncateFileName(rawName, 22);
    dom.fileChipName.title = rawName;
  }
  const isImg = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes((data.file_type || '').toLowerCase());
  if (dom.fileChipPages) {
    dom.fileChipPages.textContent = isImg ? '· Image OCR' : (data.page_count ? `· ${data.page_count}p` : '');
  }
  const ext = (data.file_type || '').toLowerCase();
  const chipIcon = dom.fileChipBar?.querySelector('.file-chip-icon');
  if (chipIcon) chipIcon.textContent = typeIcon[ext] || '📄';
}

export function clearAttachedFile() {
  state.attachedFile = null;
  if (dom.fileChipBar) dom.fileChipBar.hidden = true;
}
