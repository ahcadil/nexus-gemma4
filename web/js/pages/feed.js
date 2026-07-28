/* ═══════════════════════════════════════════════════════════════════
   NEXUS PAGE — feed.js
   Community Feed Panel Logic (Posts, Upvotes, Bookmarks, Detail & Share Modals)
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

import { state, API, $, $$ } from '../core/state.js';
import { showToast, escapeHtml, renderMarkdown } from '../core/utils.js';
import { speakText } from '../modules/voice.js';
import { mindmapState, openMindmapStudio, renderMindmapGraph } from '../modules/mindmap.js';

export function bindFeedPanel() {
  const searchInput = $('feedSearchInput');
  const sortSelect = $('feedSortSelect');
  const shareForm = $('sharePostForm');
  const closeShare = $('closeShareModal');
  const cancelShare = $('btnCancelShare');
  const closeDetail = $('closeFeedDetailModal');
  const btnDetailClose = $('btnDetailClose');
  const btnUpvote = $('btnDetailUpvote');
  const btnDownvote = $('btnDetailDownvote');

  // Active category helper
  const getActiveCat = () => $('.feed-cat-chip--active')?.dataset.cat || 'all';

  searchInput?.addEventListener('input', () => loadFeedPosts(getActiveCat()));
  sortSelect?.addEventListener('change', () => loadFeedPosts(getActiveCat()));

  // Bind all share buttons (hero button + controls button)
  $$('#btnOpenShareModal, .btn-feed-share-hero, .btn-feed-share').forEach(btn => {
    btn.addEventListener('click', () => openShareModal());
  });

  closeShare?.addEventListener('click', () => closeShareModal());
  cancelShare?.addEventListener('click', () => closeShareModal());

  // Close modals when clicking backdrop overlay
  $('sharePostModal')?.addEventListener('click', (e) => {
    if (e.target === $('sharePostModal')) closeShareModal();
  });
  $('feedDetailModal')?.addEventListener('click', (e) => {
    if (e.target === $('feedDetailModal')) closeFeedDetailModal();
  });

  // Global ESC key listener to close feed modals
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if ($('feedDetailModal') && !$('feedDetailModal').hidden) closeFeedDetailModal();
      if ($('sharePostModal') && !$('sharePostModal').hidden) closeShareModal();
    }
  });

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
        loadFeedPosts(getActiveCat());
      }
    } catch {
      showToast('❌ Failed to publish post', 'error');
    }
  });

  // Category Chips — use closest() to handle icon-span clicks
  $$('.feed-cat-chip').forEach(chip => {
    chip.addEventListener('click', (e) => {
      const btn = e.target.closest('.feed-cat-chip');
      if (!btn) return;
      $$('.feed-cat-chip').forEach(c => c.classList.remove('feed-cat-chip--active'));
      btn.classList.add('feed-cat-chip--active');
      loadFeedPosts(btn.dataset.cat);
    });
  });

  // Trending Tag Pills
  $$('.feed-tag-pill').forEach(pill => {
    pill.addEventListener('click', (e) => {
      const tag = e.currentTarget.dataset.tag;
      if ($('feedSearchInput')) $('feedSearchInput').value = tag;
      loadFeedPosts(getActiveCat());
    });
  });

  // View Toggle Buttons
  const btnGrid = $('btnFeedViewGrid');
  const btnList = $('btnFeedViewList');
  const feedGrid = $('feedGridContainer');

  btnGrid?.addEventListener('click', () => {
    btnGrid.classList.add('feed-view-btn--active');
    btnList?.classList.remove('feed-view-btn--active');
    btnGrid.setAttribute('aria-pressed', 'true');
    btnList?.setAttribute('aria-pressed', 'false');
    feedGrid?.classList.remove('feed-grid--list');
  });

  btnList?.addEventListener('click', () => {
    btnList.classList.add('feed-view-btn--active');
    btnGrid?.classList.remove('feed-view-btn--active');
    btnList.setAttribute('aria-pressed', 'true');
    btnGrid?.setAttribute('aria-pressed', 'false');
    feedGrid?.classList.add('feed-grid--list');
  });

  // Keyboard navigation for feed grid cards
  feedGrid?.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('feed-card')) {
      e.preventDefault();
      const id = e.target.dataset.id;
      if (id) openFeedPostDetail(id);
    }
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

export function getSavedPosts() {
  try {
    return JSON.parse(localStorage.getItem('nexus_saved_posts') || '[]');
  } catch { return []; }
}

export function toggleBookmarkPost(id) {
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
window.toggleBookmarkPost = toggleBookmarkPost;

export function openShareModal(prefill = {}) {
  const modal = $('sharePostModal');
  if (!modal) return;
  modal.hidden = false;

  if (prefill.title && $('shareTitleInput')) $('shareTitleInput').value = prefill.title;
  if (prefill.type && $('shareTypeSelect')) $('shareTypeSelect').value = prefill.type;
  if (prefill.attachment && $('shareAttachmentInput')) $('shareAttachmentInput').value = prefill.attachment;
  if (prefill.response && $('shareResponseInput')) $('shareResponseInput').value = prefill.response;
}
window.openShareModal = openShareModal;

export function closeShareModal() {
  const modal = $('sharePostModal');
  if (modal) modal.hidden = true;
}
window.closeShareModal = closeShareModal;

export function closeFeedDetailModal() {
  const modal = $('feedDetailModal');
  if (modal) modal.hidden = true;
  state.currentFeedPostId = null;
}
window.closeFeedDetailModal = closeFeedDetailModal;

// Helper: relative time (e.g. "2 hours ago", "3 days ago")
export function getRelativeTime(ts) {
  if (!ts) return 'Recently';
  const t = new Date(ts).getTime();
  if (isNaN(t)) return 'Recently';
  const diff = Date.now() - t;
  const mins = Math.floor(diff / 60000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export const POST_TYPE_CONFIG = {
  mindmap:  { icon: '🧠', color: '#00d4ff', label: 'Mindmap',   glow: 'rgba(0,212,255,0.15)'  },
  document: { icon: '📄', color: '#a855f7', label: 'Document',  glow: 'rgba(168,85,247,0.15)' },
  image:    { icon: '🖼️', color: '#10d9a0', label: 'Image OCR', glow: 'rgba(16,217,160,0.15)' },
  chat:     { icon: '🤖', color: '#f59e0b', label: 'AI Chat',   glow: 'rgba(245,158,11,0.15)' },
};

export async function loadFeedPosts(cat) {
  const activeCat = cat || $('.feed-cat-chip--active')?.dataset.cat || 'all';
  const search = $('feedSearchInput')?.value.trim() || '';
  const sort = $('feedSortSelect')?.value || 'newest';
  const container = $('feedGridContainer');
  if (!container) return;

  // Loading skeleton
  container.innerHTML = `
    <div class="feed-skeleton" style="grid-column:1/-1;display:flex;flex-direction:column;gap:12px;">
      ${Array(3).fill('<div class="feed-skeleton-card"></div>').join('')}
    </div>
  `;

  try {
    const query = new URLSearchParams({ search, sort }).toString();
    const res = await fetch(`${API}/api/feed?${query}`);
    const data = await res.json();
    let posts = data.posts || [];
    const savedIds = getSavedPosts();

    const totalCount = posts.length;
    const mmCount = posts.filter(p => p.post_type === 'mindmap').length;

    // Update stat chips with new IDs
    const solEl = $('feedStatSolutions') || ($('chipSolutionsCount') && $('chipSolutionsCount').querySelector('span'));
    const mmEl  = $('feedStatMindmaps')  || ($('chipMindmapCount')   && $('chipMindmapCount').querySelector('span'));
    const matchEl = $('feedStatMatching') || ($('chipMatchingCount')  && $('chipMatchingCount').querySelector('span'));

    // Apply category filter
    if (activeCat === 'top') {
      posts = [...posts].sort((a, b) => ((b.upvotes||0)-(b.downvotes||0)) - ((a.upvotes||0)-(a.downvotes||0)));
    } else if (activeCat === 'saved') {
      posts = posts.filter(p => savedIds.includes(p.id));
    } else if (activeCat !== 'all') {
      posts = posts.filter(p => p.post_type === activeCat);
    }

    if (solEl)   solEl.textContent   = `${totalCount} Solutions`;
    if (mmEl)    mmEl.textContent    = `${mmCount} Mindmaps`;
    if (matchEl) matchEl.textContent = `${posts.length} Matching`;

    if (!posts.length) {
      const emptyMsg = activeCat === 'saved'
        ? 'No saved posts yet. Click ☆ on any post to save it!'
        : `No ${activeCat === 'all' ? 'community posts' : activeCat + ' posts'} found. Be the first to share!`;
      container.innerHTML = `
        <div class="feed-empty-state" style="grid-column:1/-1;">
          <div class="feed-empty-icon">${activeCat === 'saved' ? '🔖' : '🌐'}</div>
          <p class="feed-empty-text">${emptyMsg}</p>
          <button class="btn-neon btn-sm" onclick="openShareModal()" style="margin-top:12px;">+ Share First Post</button>
        </div>
      `;
      return;
    }

    container.innerHTML = posts.map(p => {
      const score    = (p.upvotes || 0) - (p.downvotes || 0);
      const scoreStr = score >= 0 ? `+${score}` : `${score}`;
      const scoreColor = score > 0 ? '#10d9a0' : score < 0 ? '#f87171' : 'var(--text-muted)';
      const relTime  = p.ts ? getRelativeTime(p.ts) : '';
      const dateStr  = p.ts ? new Date(p.ts).toLocaleDateString() : '';
      const isSaved  = savedIds.includes(p.id);
      const typeConf = POST_TYPE_CONFIG[p.post_type] || POST_TYPE_CONFIG.chat;
      const initials = (p.author_handle || '@?').replace('@','').slice(0,2).toUpperCase();

      // Preview text snippet
      const snippet = p.ai_response
        ? p.ai_response.replace(/[#*`>_~]/g,'').slice(0, 120) + (p.ai_response.length > 120 ? '...' : '')
        : '';

      // Media area
      let mediaHtml;
      if (p.attachment_url && p.attachment_url.startsWith('http')) {
        mediaHtml = `<img src="${escapeHtml(p.attachment_url)}" alt="Preview" onerror="this.parentElement.innerHTML=\`<div class=\'feed-card-media-inner\'><span style=\'font-size:32px;\'>${typeConf.icon}</span></div>\`" />`;
      } else {
        mediaHtml = `
          <div class="feed-card-media-inner" style="--type-glow:${typeConf.glow}">
            <span class="feed-card-type-icon">${typeConf.icon}</span>
            <span class="feed-card-type-label" style="color:${typeConf.color}">${typeConf.label}</span>
          </div>
        `;
      }

      return `
        <article class="feed-card" data-id="${p.id}" onclick="openFeedPostDetail('${p.id}')" role="button" tabindex="0" aria-label="View: ${escapeHtml(p.title || 'Post')}">

          <!-- Media / Type Banner -->
          <div class="feed-card-media" style="--type-color:${typeConf.color};">
            ${mediaHtml}
            <span class="feed-card-type-badge" style="background:${typeConf.glow}; color:${typeConf.color}; border-color:${typeConf.color}40;">${typeConf.icon} ${typeConf.label}</span>
          </div>

          <!-- Card Body -->
          <div class="feed-card-body">

            <!-- Author Row -->
            <div class="feed-card-author">
              <div class="feed-author-avatar" style="background: linear-gradient(135deg, ${typeConf.glow}, rgba(255,255,255,0.04))">${initials}</div>
              <div class="feed-author-info">
                <span class="feed-author-handle">${escapeHtml(p.author_handle || '@user')}</span>
                <span class="feed-author-time" title="${dateStr}">${relTime}</span>
              </div>
              <button class="feed-bookmark-btn ${isSaved ? 'feed-bookmark-btn--saved' : ''}" title="${isSaved ? 'Unsave' : 'Save post'}" onclick="event.stopPropagation(); toggleBookmarkPost('${p.id}')" aria-label="${isSaved ? 'Remove bookmark' : 'Save post'}">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="${isSaved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
              </button>
            </div>

            <!-- Title -->
            <h3 class="feed-card-title">${escapeHtml(p.title || 'Untitled Post')}</h3>

            <!-- Snippet (in list view) -->
            ${snippet ? `<p class="feed-card-snippet">${escapeHtml(snippet)}</p>` : ''}

            <!-- Footer: Score + Votes -->
            <div class="feed-card-footer">
              <div class="feed-score-row">
                <span class="feed-score-badge" style="color:${scoreColor}; border-color:${scoreColor}40;">${scoreStr} pts</span>
                <span class="feed-upvote-count"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="18 15 12 9 6 15"/></svg> ${p.upvotes||0}</span>
              </div>
              <div class="feed-card-actions">
                <button class="feed-vote-up" title="Upvote" onclick="event.stopPropagation(); voteFeedPost('${p.id}', 'up')" aria-label="Upvote">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"/></svg>
                </button>
                <button class="feed-vote-down" title="Downvote" onclick="event.stopPropagation(); voteFeedPost('${p.id}', 'down')" aria-label="Downvote">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
                </button>
                <button class="feed-view-btn-card" onclick="event.stopPropagation(); openFeedPostDetail('${p.id}')">
                  View
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
                </button>
              </div>
            </div>

          </div>
        </article>
      `;
    }).join('');

  } catch (err) {
    console.error("Failed to load feed posts:", err);
    container.innerHTML = `<div class="feed-empty-state" style="grid-column:1/-1;"><div class="feed-empty-icon">⚠️</div><p class="feed-empty-text">Failed to load posts. Please try again.</p></div>`;
  }
}

export async function voteFeedPost(id, dir) {
  try {
    const res = await fetch(`${API}/api/feed/${id}/vote`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dir })
    });
    if (res.ok) {
      const activeCat = $('.feed-cat-chip--active')?.dataset.cat || 'all';
      loadFeedPosts(activeCat);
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
window.voteFeedPost = voteFeedPost;

export async function openFeedPostDetail(id) {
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
    if ($('detailSolution')) {
      const solEl = $('detailSolution');
      solEl.innerHTML = renderMarkdown(p.ai_response || 'No response details.');
    }

    const btnCopy = $('btnDetailCopy');
    if (btnCopy) {
      btnCopy.onclick = () => {
        const rawText = p.ai_response || '';
        if (!rawText) return;
        navigator.clipboard.writeText(rawText).then(() => {
          showToast('📋 Solution copied to clipboard!', 'success');
        }).catch(() => {
          showToast('Failed to copy text', 'error');
        });
      };
    }

    const btnSpeak = $('btnDetailSpeak');
    if (btnSpeak) {
      btnSpeak.onclick = () => {
        const rawText = p.ai_response || '';
        if (rawText) speakText(rawText.slice(0, 600));
      };
    }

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
window.openFeedPostDetail = openFeedPostDetail;

export function renderFeedMindmap(id) {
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
window.renderFeedMindmap = renderFeedMindmap;
