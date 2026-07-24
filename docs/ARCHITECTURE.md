# 🏛️ NEXUS CORE — System Architecture

---

## 🗺️ High-Level System Architecture

```mermaid
graph TD
    subgraph PC["🖥️ User Desktop & Server Workspace"]
        ELECTRON["Electron App Launcher\n(electron-main.mjs)"]
        WEB["Cyberpunk HUD Client\n(HTML5 / CSS3 / Vanilla JS)"]
        NODE["Node.js Express Server\n(server.mjs :8000)"]
        SQLITE[("SQLite Database & RAG Vector Store\n(nexus.db & doc_chunks)")]
        FILES["Upload Workspace\n(data/uploads/ PDF/PPTX/DOCX/PNG)"]
        TESSERACT["Offline Tesseract OCR Engine\n(eng.traineddata + ben.traineddata)"]
    end

    subgraph CLOUD["☁️ External AI & Streaming APIs"]
        OPENAI["OpenAI GPT-4o / GPT-4o-mini\n(Chat + SSE Streaming)"]
        VISION["OpenAI Vision AI Engine\n(Handwritten & Math Transcriber)"]
        YT["YouTube Audio Engine\n(Audio Stream Resolver & Web Player)"]
    end

    WEB <-->|HTTP / SSE Events| NODE
    ELECTRON --> WEB
    NODE <--> SQLITE
    NODE --> FILES
    NODE <--> TESSERACT
    NODE <--> OPENAI
    NODE <--> VISION
    NODE <--> YT
```

---

## 🧩 Request Flow — Document Indexing & Hybrid RAG

```mermaid
sequenceDiagram
    participant U as User
    participant FE as Frontend Client (app.js)
    participant BE as Backend Server (server.mjs)
    participant OCR as Tesseract OCR / Vision AI
    participant DB as SQLite Vector DB

    U->>FE: Upload PDF / Document / Image
    FE->>BE: POST /api/file/upload (Multipart FormData)
    BE->>BE: Initialize Upload Progress Map (15%)
    BE->>OCR: extractPdfSpectrum() / readImageFile()
    OCR-->>BE: Page text (or Vision AI transcribed math/handwriting)
    BE->>DB: rag.indexFileChunks() → Store TF-IDF Vector Chunks
    DB-->>BE: Chunks Indexed Count (100%)
    BE-->>FE: SSE Progress updates & Completed Card
    FE->>U: Display "✅ OCR Complete · X Vector Chunks"
```

---

## 🧩 Request Flow — Conversational RAG & Streaming

```mermaid
sequenceDiagram
    participant U as User
    participant FE as Frontend Client
    participant BE as Backend Server
    participant DB as SQLite Vector DB
    participant LLM as OpenAI GPT Engine

    U->>FE: Ask question ("Explain Fourier Series from page 5")
    FE->>BE: POST /api/chat/stream { prompt, file_id }
    BE->>DB: db.searchSimilarChunks(prompt, file_id)
    DB-->>BE: Top relevant document text chunks
    BE->>LLM: Stream completion request (System Prompt + Document Context)
    LLM-->>BE: SSE Text Delta Stream
    BE-->>FE: SSE Event Stream (data: { delta: "..." })
    FE->>U: Render live response with LaTeX formulas & markdown
```

---

## 📦 Backend Module Architecture

| Module | Location | Responsibility |
| :--- | :--- | :--- |
| **Express Server** | [server.mjs](file:///c:/Users/ahc%20adil/Downloads/agent/server.mjs) | REST API router, SSE streaming endpoints, progress polling, static asset server |
| **Database & Vector Store** | [lib/db.mjs](file:///c:/Users/ahc%20adil/Downloads/agent/lib/db.mjs) | SQLite schema initialization, chat history, file metadata, `doc_chunks` vector store |
| **OCR & PDF Reader** | [lib/pdf.mjs](file:///c:/Users/ahc%20adil/Downloads/agent/lib/pdf.mjs) | Tesseract OCR engine (eng+ben), full-spectrum PDF renderer, Vision AI handwriting fallback |
| **Hybrid RAG Engine** | [lib/rag.mjs](file:///c:/Users/ahc%20adil/Downloads/agent/lib/rag.mjs) | Document text chunking, TF-IDF term vectorization, cosine similarity search |
| **LLM & Vision Engine** | [lib/llm.mjs](file:///c:/Users/ahc%20adil/Downloads/agent/lib/llm.mjs) | Model routing (`fast`/`deep`), SSE event generator, Vision AI handwriting transcriber |
| **Office File Reader** | [lib/office.mjs](file:///c:/Users/ahc%20adil/Downloads/agent/lib/office.mjs) | PPTX slide parser and DOCX section/paragraph text reader |
| **Music & YouTube Engine**| [lib/music.mjs](file:///c:/Users/ahc%20adil/Downloads/agent/lib/music.mjs) | YouTube video/audio query resolver, stream URL builder |
| **Config Loader** | [lib/config.mjs](file:///c:/Users/ahc%20adil/Downloads/agent/lib/config.mjs) | `.env` environment variables loader & key validator |
| **Electron App Launcher** | [electron-main.mjs](file:///c:/Users/ahc%20adil/Downloads/agent/electron-main.mjs) | Electron desktop window manager & native application shell |

---

## 🔐 Security & Data Privacy

1. **Local-First Vector Database**:
   All vector chunks, chat history, and document metadata are stored locally inside `data/nexus.db` on the user's computer.
2. **Offline OCR Engine**:
   Tesseract language data files (`eng.traineddata` and `ben.traineddata`) are stored locally in the project root for offline OCR processing without external server calls.
3. **Environment Isolation**:
   All sensitive keys (e.g. OpenAI API key) are stored in `.env` and accessed exclusively by `lib/config.mjs`.
