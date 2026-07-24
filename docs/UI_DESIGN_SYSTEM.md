# 🎨 NEXUS CORE — UI Design System (Cyberpunk Glassmorphism)

NEXUS CORE utilizes a custom cyberpunk glassmorphic design system with vibrant cyan-to-purple neon accents, HSL color tokens, shimmering progress bars, and responsive sidebar cards.

---

## 🎨 1. Design Tokens & Color Palette (`web/styles.css`)

```css
:root {
  /* Backgrounds */
  --bg-dark:        #080f1e;      /* Deep midnight space */
  --bg-panel:       rgba(14, 22, 42, 0.75); /* Glass panel */
  --bg-hover:       rgba(20, 32, 60, 0.85);

  /* Accents */
  --cyan-neon:      #00f3ff;
  --purple-neon:    #a855f7;
  --green-neon:     #00ff88;
  --red-neon:       #ff4d6d;

  /* Typography */
  --font-sans:      'Inter', system-ui, sans-serif;
  --font-mono:      'Fira Code', 'Courier New', monospace;
}
```

---

## 📑 2. Sidebar Document Cards (`.doc-card`)

Sleek horizontal row card layout (`display: flex; flex-direction: row; gap: 10px; align-items: center;`):

- **Active State Indicator**: Left neon border (`#00f3ff`, 3.5px width, `box-shadow: 0 0 8px #00f3ff`).
- **Glassmorphic Delete Button**: Positioned at `top: 8px; right: 8px;` to avoid text overlap.
- **Title Truncation**: `padding-right: 24px;` with `text-overflow: ellipsis;`.

```css
.doc-card {
  position: relative;
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: linear-gradient(135deg, rgba(14, 22, 42, 0.75), rgba(20, 32, 60, 0.55));
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  backdrop-filter: blur(12px);
}
```

---

## ⚡ 3. Live OCR Progress & Control Buttons

### Progress Shimmer Fill Bar (`.ocr-progress-bar-fill`)
Linear gradient shimmer fill animation (`linear-gradient(90deg, #00f3ff 0%, #a855f7 50%, #00ff88 100%)`).

### Stop OCR Button (`.ocr-stop-btn`)
```css
.ocr-stop-btn {
  background: rgba(255, 77, 109, 0.15);
  border: 1px solid rgba(255, 77, 109, 0.35);
  color: #ff6b6b;
  font-size: 9.5px;
  font-weight: 700;
  border-radius: 4px;
}
```

### Re-run OCR Button (`.btn-reocr`)
```css
.btn-reocr {
  background: linear-gradient(135deg, rgba(0, 243, 255, 0.15), rgba(168, 85, 247, 0.15));
  border: 1px solid rgba(0, 243, 255, 0.4);
  color: #00f3ff;
  font-size: 9px;
  font-weight: 700;
  border-radius: 4px;
}
```
