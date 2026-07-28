/* ═══════════════════════════════════════════════════════════════════
   NEXUS COMPONENT — commandPalette.js
   Command Palette (Ctrl + K) Modal Controller
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

import { $ } from '../core/state.js';
import { escapeHtml } from '../core/utils.js';
import { navigateTo } from './sidebar.js';
import { exportChatHistory, clearChat, sendPrompt } from '../pages/chat.js';

export function bindCommandPalette() {
  const overlay = $('commandPalette');
  const input = $('cmdInput');
  const results = $('cmdResults');
  const launcher = $('btnOpenCmdPalette');
  let selectedIndex = 0;
  let currentFiltered = [];

  const commands = [
    { title: 'Go to Chat', cat: 'Navigation', icon: '💬', action: () => navigateTo('chat') },
    { title: 'Go to Documents', cat: 'Navigation', icon: '📄', action: () => navigateTo('docs') },
    { title: 'Go to Community Feed', cat: 'Navigation', icon: '🌐', action: () => navigateTo('feed') },
    { title: 'Go to Teams Hub', cat: 'Navigation', icon: '👥', action: () => navigateTo('teams') },
    { title: 'Go to Settings', cat: 'Navigation', icon: '⚙️', action: () => navigateTo('settings') },
    { title: 'Export Chat History (.md)', cat: 'Utilities', icon: '📥', action: () => exportChatHistory() },
    { title: 'Clear Chat Messages', cat: 'Utilities', icon: '🗑️', action: () => clearChat() },
    { title: 'Summarize Emails', cat: 'Email', icon: '⚡', action: () => { navigateTo('chat'); sendPrompt('Summarize my latest unread emails'); } },
  ];

  function openPalette() {
    if (!overlay) return;
    overlay.hidden = false;
    if (input) input.value = '';
    selectedIndex = 0;
    renderCommands('');
    setTimeout(() => input?.focus(), 50);
  }

  function closePalette() {
    if (overlay) overlay.hidden = true;
  }

  function updateSelection() {
    if (!results) return;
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
