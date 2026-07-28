/* ═══════════════════════════════════════════════════════════════════
   NEXUS COMPONENT — sidebar.js
   Sidebar Navigation, Themes, Eye Tracking, Metrics & Matrix Rain
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

import { dom, state, API, $, $$ } from '../core/state.js';
import { setOnlineStatus } from '../core/utils.js';
import { loadFeedPosts } from '../pages/feed.js';
import { loadTeamsData } from '../pages/teams.js';

export function bindNavigation() {
  dom.navBtns?.forEach(btn => {
    btn.addEventListener('click', () => {
      const panel = btn.dataset.panel;
      if (panel) navigateTo(panel);
    });
  });
}

export function navigateTo(panelId) {
  if (state.activePanel === panelId) return;

  // Update nav
  dom.navBtns?.forEach(btn => {
    btn.classList.toggle('nav-item--active', btn.dataset.panel === panelId);
  });

  // Switch panels
  $$('.panel').forEach(p => { p.hidden = true; p.classList.remove('panel--active'); });
  const target = document.querySelector(`.panel--${panelId}`);
  if (target) { target.hidden = false; target.classList.add('panel--active'); }

  // Update topbar breadcrumb
  const labels = { chat: 'CHAT', docs: 'DOCUMENTS', feed: 'COMMUNITY FEED', teams: 'TEAMS HUB', settings: 'SETTINGS' };
  if (dom.panelTitle) dom.panelTitle.textContent = labels[panelId] || panelId.toUpperCase();

  state.activePanel = panelId;
  if (panelId === 'feed') loadFeedPosts();
  if (panelId === 'teams') loadTeamsData();

  // Close mobile sidebar
  if (dom.sidebar) dom.sidebar.classList.remove('open');
}

export function bindSidebar() {
  dom.sidebarToggle?.addEventListener('click', () => {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    dom.appShell?.classList.toggle('collapsed', state.sidebarCollapsed);
  });

  dom.mobileMenuBtn?.addEventListener('click', () => {
    const open = dom.sidebar?.classList.toggle('open');
    dom.mobileMenuBtn.setAttribute('aria-expanded', open);
  });

  // Close sidebar on backdrop click (mobile)
  document.addEventListener('click', (e) => {
    if (window.innerWidth <= 768 &&
        dom.sidebar &&
        !dom.sidebar.contains(e.target) &&
        dom.mobileMenuBtn &&
        !dom.mobileMenuBtn.contains(e.target)) {
      dom.sidebar.classList.remove('open');
    }
  });

  // Eye Tracking (mouse)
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
}

export function applyThemeAccent(accent) {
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

let matrixInterval = null;
export function startMatrixCodeRain() {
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
    canvas.style.opacity = '0.08';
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

export function stopMatrixCodeRain() {
  if (matrixInterval) {
    clearInterval(matrixInterval);
    matrixInterval = null;
  }
  const canvas = $('matrixCanvas');
  if (canvas) canvas.hidden = true;
}

export function initAudioVisualizer() {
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

export function startSystemMetricsPolling() {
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

export async function checkApiHealth() {
  try {
    const res = await fetch(`${API}/api/health`, { signal: AbortSignal.timeout(3000) });
    const data = await res.json();
    if (data.status === 'ok') {
      setOnlineStatus(true);
      if (data.model_deep && dom.modelName) {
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

export function startVersionPolling() {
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
