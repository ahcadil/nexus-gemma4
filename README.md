# 🌌 NEXUS CORE — AI Productivity Companion

> **Powered by Ollama Gemma4 · Local-First · 100% Offline & Private**

NEXUS is a desktop AI companion that reads your files, manages your documents, and plays your music — powered locally by Ollama Gemma4.

---

## ✨ Features

| Feature | Description |
| :--- | :--- |
| 🤖 **Ollama Gemma4 Local AI** | Conversational AI powered locally by Ollama Gemma4 (`http://localhost:11434`) |
| 📄 **PDF Reader** | Page-wise chunked reading — no data loss on large PDFs |
| 📊 **PPT / Word Reader** | Open, read, summarize & analyze PPTX and DOCX files |
| 💡 **AI Ideas & Error Finder** | Get ideas from documents, find logical/language errors |
| 📧 **Email Suite** | Connect Gmail/Outlook, read summaries, send replies |
| 🎵 **YouTube Music** | In-app YouTube player — agent plays music on command |
| 🎧 **Spotify Connect** | Link Spotify account — agent controls playback |

---

## 🏗️ Project Structure

```
nexus-core/
├── server.mjs             # Express REST API & SSE LLM streaming server
├── electron-main.mjs      # Electron desktop launcher & native window wrapper
├── package.json           # Project dependencies & scripts (npm run dev)
├── .env                   # Environment API keys (OpenAI / Gemini / Groq)
├── .env.example           # Environment template configuration
├── eng.traineddata        # Offline Tesseract OCR English trained model (5.19 MB)
├── ben.traineddata        # Offline Tesseract OCR Bengali trained model (1.78 MB)
│
├── lib/                   # Core modular backend engines
│   ├── config.mjs         # Environment & API key loader
│   ├── db.mjs             # SQLite database & vector chunk manager
│   ├── llm.mjs            # Smart LLM model router & Vision AI transcriber
│   ├── pdf.mjs            # Tesseract OCR & Full-spectrum PDF scanner
│   ├── rag.mjs            # Hybrid RAG vector chunking & search engine
│   ├── office.mjs         # PPTX slides & DOCX reader
│   └── music.mjs          # YouTube search & Audio studio API
│
├── web/                   # Client Web User Interface
│   ├── index.html         # Main HUD glassmorphic interface
│   ├── styles.css         # Cyberpunk design system & OCR CSS rules
│   ├── app.js             # Client UI logic, SSE stream reader & file handlers
│   └── overlay.html       # Desktop overlay vision widget
│
├── data/                  # Local storage & user upload directory
│   ├── nexus.db           # SQLite database file
│   └── uploads/           # PDF, PPTX, DOCX, and image file storage
│
└── docs/                  # Project Specifications & Documentation
    ├── ARCHITECTURE.md    # High-level architecture & data flow diagrams
    ├── SETUP.md           # Installation & environment setup guide
    ├── UI_DESIGN_SYSTEM.md# UI design tokens & glassmorphism guidelines
    ├── BACKEND_API.md     # Express REST API endpoints reference
    ├── PDF_OFFICE_READER.md# PDF spectrum scanner & OCR reader specs
    ├── MUSIC_INTEGRATION.md# YouTube music & player integration
    ├── LLM_CONFIG.md      # LLM tool definitions & system prompts
    ├── DATABASE_SCHEMA.md # SQLite schema & vector indexing tables
    └── ROADMAP.md         # Project development roadmap
```

---

## ⚡ Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure API key in .env file
cp .env.example .env

# 3. Run development server (Node + Web UI + Electron)
npm run dev
```

---

## 🛠️ Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Desktop Wrapper** | Electron |
| **Backend Server** | Node.js (ESM Express server & SSE Streams) |
| **Database** | SQLite (`better-sqlite3` / `node:sqlite`) |
| **OCR Engine** | Tesseract.js (Offline Local Trained Data + Vision AI Fallback) |
| **RAG & Vector Search** | Custom TF-IDF cosine vector similarity search |
| **Frontend UI** | Vanilla HTML5 / CSS3 (Cyberpunk Glassmorphism) / Modern JS |
| **LLM & Vision** | Ollama Gemma4 (`gemma4` running on `http://localhost:11434`) / Custom / OpenAI |
| **Office Readers** | `pdf-parse`, `mammoth` (DOCX), `pptx2json` (PPTX) |

---

## 📄 Documentation Index

| File | Description |
| :--- | :--- |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | System architecture diagrams and data flow |
| [docs/SETUP.md](./docs/SETUP.md) | Installation and API key configuration |
| [docs/UI_DESIGN_SYSTEM.md](./docs/UI_DESIGN_SYSTEM.md) | Glassmorphic CSS design tokens and component rules |
| [docs/BACKEND_API.md](./docs/BACKEND_API.md) | Express REST API endpoints |
| [docs/PDF_OFFICE_READER.md](./docs/PDF_OFFICE_READER.md) | PDF spectrum scanner & OCR reader implementation |
| [docs/MUSIC_INTEGRATION.md](./docs/MUSIC_INTEGRATION.md) | YouTube music player integration |
| [docs/LLM_CONFIG.md](./docs/LLM_CONFIG.md) | LLM configuration, tools, and prompts |
| [docs/DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md) | SQLite database tables & chunk schema |
| [docs/ROADMAP.md](./docs/ROADMAP.md) | Feature roadmap |

---

## 📜 License
MIT © 2026 NEXUS CORE Project

---

## 📜 License
MIT © 2026 NEXUS CORE Project
