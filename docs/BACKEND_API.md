# 🌐 NEXUS CORE — Backend REST API Reference

All backend API endpoints are served on `http://localhost:8000`.

---

## 🤖 1. AI Chat & SSE Streaming

### `POST /api/agent/stream` (Alias: `POST /api/chat/stream`)
Main conversational AI endpoint. Processes user prompts with local RAG vector search context and returns a **Server-Sent Event (SSE)** stream.

**Request Body:**
```json
{
  "message": "Summarize the key mathematical formulas from page 3 of my PDF",
  "user_id": "local",
  "file_id": "c3f7964c",
  "use_rag": true,
  "history": []
}
```

**SSE Event Response:**
```
data: {"type":"delta","text":"Based on page 3 of your uploaded document..."}
data: {"type":"delta","text":"\n\n$$\\beta(l, m) = \\int_0^1 x^{l-1}(1-x)^{m-1}dx$$"}
data: {"type":"done"}
```

---

## 📁 2. File Upload, OCR & Vector DB Indexing

### `POST /api/file/upload`
Upload a document or image (`.pdf`, `.pptx`, `.docx`, `.png`, `.jpg`, `.webp`). Automatically triggers background Tesseract OCR spectrum scanning and SQLite RAG vector chunking.

**Request:** `multipart/form-data` with `file` field  

**Response:**
```json
{
  "file_id": "c3f7964c",
  "original_name": "Calculus_Notes.pdf",
  "file_type": "pdf",
  "size_bytes": 213873,
  "page_count": 12
}
```

### `GET /api/file/upload-progress/:id`
Poll live background OCR scanning percentage, completed pages, and status.

**Response:**
```json
{
  "id": "c3f7964c",
  "status": "processing",
  "total_pages": 12,
  "completed_pages": 6,
  "failed_pages": 0,
  "vector_chunks": 0,
  "percent": 50,
  "status_text": "⚡ OCR Scanning Page 6 of 12"
}
```

### `POST /api/file/cancel-ocr/:id`
Immediately stop active background OCR processing and purge partial vector chunks from SQLite.

**Response:**
```json
{ "success": true, "message": "OCR task cancelled." }
```

### `POST /api/file/re-ocr/:id`
Clear cancelled/failed state, purge old chunks, and re-trigger full OCR spectrum scanning and SQLite vector DB indexing.

**Response:**
```json
{ "success": true, "file_id": "c3f7964c", "message": "Re-OCR initiated." }
```

### `GET /api/file/list`
List all uploaded documents with page count, file size, vector chunk counts, and OCR status.

**Response:**
```json
[
  {
    "id": "c3f7964c",
    "original_name": "Calculus_Notes.pdf",
    "file_type": "pdf",
    "page_count": 12,
    "size_bytes": 213873,
    "vector_chunks": 28,
    "ocr_completed": true
  }
]
```

### `GET /api/file/viewer/:id`
Retrieve full document text content and page chunks for the client document viewer.

**Response:**
```json
{
  "id": "c3f7964c",
  "original_name": "Calculus_Notes.pdf",
  "text": "[Page 1 of 12]: ...",
  "mindmap": { ... }
}
```

### `DELETE /api/file/:id`
Permanently delete a file from disk and purge all of its RAG vector chunks from SQLite.

**Response:**
```json
{ "ok": true }
```

---

## 📸 3. Vision AI Screen Analysis

### `POST /api/vision/analyze`
Analyze desktop screenshot or image data using OpenAI Vision AI (GPT-4o Vision).

**Request Body:**
```json
{
  "image_data": "data:image/png;base64,...",
  "prompt": "Analyze this math diagram in detail"
}
```

**Response:** SSE event stream with live Vision AI analysis.

---

## 🎵 4. YouTube Music Engine

### `GET /api/music/search`
Search YouTube for audio playback.

**Query Parameters:** `?q=lofi+hip+hop`

**Response:**
```json
{
  "title": "Lofi Girl — Beats to relax/study to",
  "videoId": "jfKfPfyJRdk",
  "streamUrl": "https://www.youtube.com/embed/jfKfPfyJRdk?autoplay=1"
}
```

---

## 🌐 5. Community Feed & Mindmap

### `GET /api/feed/list`
List community feed posts, solution cards, and mindmap shares.

### `POST /api/feed/post`
Create a new community feed post.

### `GET /api/mindmap/:fileId`
Get generated concept mindmap graph JSON for a document.
