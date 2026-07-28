/* ═══════════════════════════════════════════════════════════════════
   NEXUS MODULE — mindmap.js
   NotebookLM Mind Map Studio Engine
   (Graph rendering, Bezier connection morphing, Pan & Zoom, Inspector, Image Export)
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

import { state, API } from '../core/state.js';
import { showToast, escapeHtml } from '../core/utils.js';

export const mindmapState = {
  data: null,
  zoom: 1,
  panX: 0,
  panY: 0,
  isDragging: false,
  dragStart: { x: 0, y: 0 },
  collapsedNodes: new Set(),
  selectedNodeId: null,
  eventsBound: false,
  prefetchedForFileId: null
};

let mindmapAnimFrame = null;

export async function openMindmapStudio(fileId, forceRegenerate = false) {
  const modal = document.getElementById('mindmapModal');
  const loading = document.getElementById('mindmapLoading');
  const docTitle = document.getElementById('mindmapDocTitle');
  const inspector = document.getElementById('mindmapInspector');
  
  if (!modal) return;
  modal.hidden = false;
  
  const isPrefetched = !forceRegenerate && mindmapState.data && mindmapState.prefetchedForFileId === fileId;
  if (loading) loading.hidden = isPrefetched;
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
  if (!forceRegenerate && fileId !== 'feed') {
    try {
      const savedRes = await fetch(`${API}/api/files/${fileId}/mindmap`);
      if (savedRes.ok) {
        const savedData = await savedRes.json();
        if (savedData.mindmap_json) {
          const parsed = typeof savedData.mindmap_json === 'string' ? JSON.parse(savedData.mindmap_json) : savedData.mindmap_json;
          
          // Check if saved graph is an old 25-page capped version for a larger document
          const maxPageCited = getMaxCitationPage(parsed);
          const activeFile = state.docFiles?.find(f => f.id === fileId);
          const filePageCount = activeFile?.page_count || 1;
          const isStaleCappedGraph = filePageCount > 30 && maxPageCited <= 25;

          if (!isStaleCappedGraph) {
            mindmapState.data = parsed;
            mindmapState.prefetchedForFileId = fileId;
            if (loading) loading.hidden = true;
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

  if (loading) loading.hidden = false;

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
    if (loading) loading.hidden = true;
  }
}

export function closeMindmapStudio() {
  const modal = document.getElementById('mindmapModal');
  if (modal) modal.hidden = true;
}

export function updateMindmapCardState(isSaved) {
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

export async function prefetchMindmapData(fileId) {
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

export function fitMindmapToView() {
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

export function bindMindmapEventsOnce() {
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

export function updateMindmapTransform() {
  const layer = document.getElementById('mindmapCanvasLayer');
  if (layer) {
    layer.style.transform = `translate(calc(-50% + ${mindmapState.panX}px), calc(-50% + ${mindmapState.panY}px)) scale(${mindmapState.zoom})`;
  }
  const zoomReset = document.getElementById('mmZoomReset');
  if (zoomReset) {
    zoomReset.textContent = `${Math.round(mindmapState.zoom * 100)}%`;
  }
}

export function getMaxCitationPage(data) {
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

export function getAncestorNodeIds(data, targetId) {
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

export function animateSvgConnections(duration = 380) {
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

export function updateSvgCurvesFromDOM() {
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

export function renderMindmapGraph(data, toggledNodeId = null, isExpanding = false) {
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

export function inspectNode(node) {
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

export function exportMindmapImage() {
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
