# 🤖 NEXUS CORE — LLM & Vision AI Configuration

NEXUS CORE utilizes OpenAI GPT models (`gpt-4o`, `gpt-4o-mini`) and local fallback models for intelligent document intelligence, question generation, and Vision AI transcription.

---

## ⚙️ 1. Environment Configuration (`.env`)

```env
OPENAI_API_KEY=sk-your-openai-api-key-here
MODEL_DEEP=gpt-4o            # For complex reasoning: analysis, proof generation, RAG
MODEL_FAST=gpt-4o-mini      # For quick chat replies & Vision AI transcription
```

---

## 🔀 2. Smart Model Routing (`lib/llm.mjs`)

```mermaid
flowchart LR
    MSG[User Message] --> ROUTER{chooseRoute}
    ROUTER -->|Short / simple| FAST["gpt-4o-mini\n(fast & responsive)"]
    ROUTER -->|Complex / deep reasoning| DEEP["gpt-4o\n(deep analytical reasoning)"]
```

```javascript
// lib/llm.mjs
const DEEP_CUES = /\b(analyze|explain|summarize|ideas|errors|review|draft|
                      compare|suggest|write|check|find|improve|translate)\b
                   |বিশ্লেষণ|সারসংক্ষেপ|আইডিয়া|এরর|লেখো|পর্যালোচনা/i;

export function chooseRoute(message) {
  if (message.length > 200 || DEEP_CUES.test(message)) return "deep";
  return "fast";
}
```

---

## 👁️ 3. Vision AI Handwriting & Math Transcriber

When Tesseract OCR detects low text density (`< 40` characters) on scanned pages or handwritten notes, NEXUS automatically invokes the **Vision AI Transcriber**:

```javascript
// lib/llm.mjs
export async function transcribeImageWithVision(imageBufferOrBase64) {
  const apiKey = getApiKey();
  if (!apiKey) return null;

  // Convert buffer to Base64 Data URL
  let base64Data = Buffer.isBuffer(imageBufferOrBase64)
    ? `data:image/png;base64,${imageBufferOrBase64.toString("base64")}`
    : imageBufferOrBase64;

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Transcribe all text, handwritten notes, mathematical equations, formulas, titles, and definitions from this image into clear, accurate Markdown format. Use LaTeX notation ($...$ and $$...$$) for mathematical formulas, integrals, fractions, and Greek letters."
            },
            { type: "image_url", image_url: { url: base64Data } }
          ]
        }
      ],
      max_tokens: 1500
    })
  });

  const data = await res.json();
  return data.choices?.[0]?.message?.content?.trim() || null;
}
```

---

## 🧠 4. System Prompt & Persona (`lib/llm.mjs`)

```javascript
export const SYSTEM_PROMPT = `You are NEXUS, an elite futuristic personal AI companion and expert academic document intelligence engine.

Personality & Formatting Principles:
- Reply in the same language the user writes in (Bengali, English, or Banglish).
- Be extremely smart, thorough, and helpful.
- Format all responses with clean, beautiful GitHub-style Markdown (Bold headers, bullet lists, code blocks, tables, LaTeX formulas).

DOCUMENTS & EXAM QUESTION GENERATION:
- When the user asks for questions or solutions:
  1. NEVER ask for clarification.
  2. IMMEDIATELY generate 3 to 5 high-quality, exam-style practice questions with complete, step-by-step mathematical/analytical solutions directly derived from the user's uploaded document text and RAG context.
  3. Format each question clearly:
     ### 📝 Question 1 — [Topic Name]
     **Problem Statement**: ...
     **Step-by-step Solution**: ...
     **Reference Citation**: Page X of [Document Name]
  4. Always cite specific page numbers/sections from the retrieved document chunks.`;
```

---

## 📄 5. RAG Document Vector Tools (`lib/llm.mjs`)

```javascript
export const ALL_TOOLS = [
  {
    name: "read_pdf_pages",
    description: "Read specific pages from an uploaded PDF document.",
    parameters: {
      type: "object",
      properties: {
        file_id: { type: "string" },
        start_page: { type: "integer", minimum: 1 },
        end_page: { type: "integer" }
      },
      required: ["file_id", "start_page"]
    }
  },
  {
    name: "get_pdf_meta",
    description: "Get PDF metadata: total pages, title, author.",
    parameters: {
      type: "object",
      properties: { file_id: { type: "string" } },
      required: ["file_id"]
    }
  },
  {
    name: "read_pptx_slides",
    description: "Read slides from an uploaded PowerPoint (PPTX) file.",
    parameters: {
      type: "object",
      properties: {
        file_id: { type: "string" },
        start_slide: { type: "integer" },
        end_slide: { type: "integer" }
      },
      required: ["file_id"]
    }
  },
  {
    name: "read_docx",
    description: "Read Word document sections and text paragraphs.",
    parameters: {
      type: "object",
      properties: { file_id: { type: "string" } },
      required: ["file_id"]
    }
  }
];
```
