/* ═══════════════════════════════════════════════════════════════════
   NEXUS CORE — utils.js
   Helper functions, formatting, markdown rendering, toasts & avatar
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

import { dom, state } from './state.js';

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/** Smart LaTeX Math Fallback Renderer */
export function formatLatexToHtml(mathStr) {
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

/** Markdown render with fenced code blocks, purple headers, step blockquotes, citation badges & KaTeX math protection */
export function renderMarkdown(text) {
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

  // Headers (# ## ###) -> Purple headings
  html = html.replace(/^### (.*$)/gim, '<h3 class="md-heading-3">$1</h3>');
  html = html.replace(/^## (.*$)/gim, '<h2 class="md-heading-2">$1</h2>');
  html = html.replace(/^# (.*$)/gim, '<h1 class="md-heading-1">$1</h1>');

  // Purple Section Labels (Problem Statement:, Step-by-step Solution:, Definition:, Concept:, etc.)
  html = html.replace(/\b(Problem Statement|Step-by-step Solution|Definition|Concept|Unique Cluster Point|Analytical Note|Conclusion|Analysis of \([^)]+\)):\b/g, '<span class="md-purple-label">$1:</span>');

  // Blockquotes / Step Rows (&gt; Label: text or &gt; text)
  html = html.replace(/^&gt;\s*([^:\n]+:)?\s*(.*$)/gim, (match, label, text) => {
    if (label) {
      return `<div class="md-step-row"><span class="md-step-bullet">›</span> <strong class="md-step-title">${label}</strong> ${text}</div>`;
    }
    return `<div class="md-step-row"><span class="md-step-bullet">›</span> ${text}</div>`;
  });

  // Reference Citation: Page X of Y.pdf -> Purple label + Cyan Pill Badge
  html = html.replace(/Reference Citation:\s*(.*$)/gim, '<div class="md-ref-row"><span class="md-ref-label">Reference Citation:</span> <span class="md-ref-pill">$1</span></div>');

  // Bold & Italic
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
  
  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  
  // Bullet lists (- item)
  html = html.replace(/^- (.+)$/gm, '<div class="md-list-item"><span class="md-list-bullet">•</span> $1</div>');
  
  // Numbered lists (1. item)
  html = html.replace(/^\d+\. (.+)$/gm, (_, c) => `<div class="md-list-item"><span class="md-list-num">›</span> ${c}</div>`);
  
  // Horizontal rule (---)
  html = html.replace(/^---+$/gm, '<hr class="md-divider">');

  // Markdown Tables (| Header | Header |)
  html = html.replace(/((?:\|[^\n]+\|\r?\n)+)/g, (tableMatch) => {
    const lines = tableMatch.trim().split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) return tableMatch;
    
    let tableHtml = '<div class="table-responsive"><table class="custom-markdown-table">';
    lines.forEach((line, idx) => {
      if (line.match(/^\|?\s*:?-+:?\s*\|/)) return;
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
      return rawMath.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    return formatLatexToHtml(rawMath);
  });

  return `<div class="md-rendered-body"><p>${html}</p></div>`;
}

export function copyCodeFromData(b64, btnEl) {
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
}

export function formatTime() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatBytes(bytes) {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

export function truncateFileName(fileName, maxLength = 18) {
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

export function formatEmailDate(str) {
  if (!str) return '—';
  try { return new Date(str).toLocaleDateString([], { month: 'short', day: 'numeric' }); }
  catch { return str.slice(0, 10); }
}

/** Consume a streaming SSE response and return the full text */
export async function consumeStream(res) {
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

/* ── Toasts ────────────────────────────────────────────────────────── */
export function showToast(msg, type = 'info', duration = 3500) {
  const container = dom.toastContainer || document.getElementById('toastContainer');
  if (!container) return;

  const icons = { success: '✅', error: '❌', info: 'ℹ️', warning: '⚠️' };
  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.innerHTML = `<span class="toast-icon">${icons[type]}</span><span class="toast-msg">${escapeHtml(msg)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('removing');
    toast.addEventListener('animationend', () => toast.remove());
  }, duration);
}

/* ── Avatar & Online Status ────────────────────────────────────────── */
export function setAvatarState(s) {
  if (dom.avatarWrap) dom.avatarWrap.dataset.state = s;
  const labels = { idle: 'Ready', thinking: 'Thinking...', speaking: 'Speaking...' };
  if (dom.aiState) dom.aiState.textContent = labels[s] || s;
}

export function setOnlineStatus(online) {
  if (dom.statusDot) dom.statusDot.className = `status-dot status-dot--${online ? 'online' : 'offline'}`;
  if (dom.statusLabel) {
    dom.statusLabel.textContent = online ? 'ONLINE' : 'OFFLINE';
    dom.statusLabel.style.color = online ? 'var(--green)' : 'var(--red)';
  }
}
