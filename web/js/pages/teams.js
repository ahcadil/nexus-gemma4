/* ═══════════════════════════════════════════════════════════════════
   NEXUS PAGE — teams.js
   Teams Hub Panel Logic (Team Creation, Members, Invites & Feed)
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

import { API, $, $$ } from '../core/state.js';
import { showToast, escapeHtml } from '../core/utils.js';
import { openShareModal } from './feed.js';

export function bindTeamsPanel() {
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

export async function loadTeamsData(selectedTeamId = null) {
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

export async function loadTeamDetails(teamId, filter = 'all') {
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
