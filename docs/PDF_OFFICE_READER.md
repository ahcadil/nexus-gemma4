# 📄 NEXUS CORE — PDF, Image OCR & Office Document Intelligence

NEXUS CORE includes a hybrid OCR & document parsing pipeline that handles native PDFs, scanned PDFs, handwritten notes, PPTX slides, and Word documents.

---

## 📑 1. Full-Spectrum PDF & OCR Scanner (`lib/pdf.mjs`)

### Highlights
- **Full-Spectrum Uniform Sampling**: Sub-second extraction for 100+ to 500+ page PDFs.
- **Offline Tesseract OCR Engine**: Uses local `eng.traineddata` (5.19MB) and `ben.traineddata` (1.78MB) for offline English + Bengali OCR.
- **Vision AI Handwriting Fallback**: Automatically detects low text density (`< 40` characters, e.g. handwritten notes or LaTeX math formulas) and transcribes using OpenAI Vision AI (GPT-4o Vision).
- **Cancellation & Mid-Stream Abort**: Supports live cancellation via `POST /api/file/cancel-ocr/:id` and cleans partial vector chunks.

---

## 📊 2. Office Document Reader (`lib/office.mjs`)

### PPTX Slide Parser
Parses PowerPoint slides into structured text objects containing slide numbers, titles, and text contents.

```javascript
// lib/office.mjs
export async function readPptxSlides(filePath, startSlide = 1, endSlide = null) {
  // Extract slide text, shape labels, and tables
}
```

### DOCX Section Parser
Extracts paragraphs, headings, and tables from Word documents using `mammoth`.

```javascript
// lib/office.mjs
export async function readDocx(filePath) {
  // Extract full text & section headings
}
```

---

## ⚙️ 3. OCR Engine & Vision AI Pipeline Flow

```mermaid
flowchart TD
    FILE[Document / Image Uploaded] --> EXT{File Type?}
    EXT -->|PDF| PARSE[pdfParse Fast Text Extraction]
    EXT -->|Image| TESS[Tesseract.js OCR Scan]
    PARSE --> CHECK{Text Extracted?}
    CHECK -->|Normal PDF| RAG[Chunk & Index into SQLite Vector DB]
    CHECK -->|Scanned / 0 Text| TESS
    TESS --> DENSITY{Text Density > 40 Chars?}
    DENSITY -->|Yes| RAG
    DENSITY -->|Low / Handwriting| VISION[OpenAI Vision AI Transcriber]
    VISION --> RAG
```
