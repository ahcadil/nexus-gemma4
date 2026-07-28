import { config, getApiKey } from "./config.mjs";
import * as db from "./db.mjs";

const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";

/**
 * Transcribe handwritten notes / mathematical equations from an image using Vision API (Ollama Gemma4 by default).
 */
export async function transcribeImageWithVision(imageBufferOrBase64) {
  const provider = db.kvGet("ai_provider") || "ollama";
  let url = OPENAI_API_URL;
  let key = getApiKey("openai_api_key");
  let apiModel = "gpt-4o-mini";

  if (provider === "ollama") {
    let endpoint = db.kvGet("ollama_endpoint") || "http://localhost:11434";
    endpoint = endpoint.replace(/\/+$/, "");
    url = endpoint.endsWith("/v1") ? `${endpoint}/chat/completions` : `${endpoint}/v1/chat/completions`;
    key = getApiKey("ollama_api_key") || "ollama";
    apiModel = db.kvGet("ollama_model") || "gemma4:31b-cloud";
  }

  let base64Data = imageBufferOrBase64;
  if (Buffer.isBuffer(imageBufferOrBase64)) {
    base64Data = `data:image/png;base64,${imageBufferOrBase64.toString("base64")}`;
  } else if (typeof imageBufferOrBase64 === "string" && !imageBufferOrBase64.startsWith("data:")) {
    base64Data = `data:image/png;base64,${imageBufferOrBase64}`;
  }

  try {
    const headers = { "Content-Type": "application/json" };
    if (key) headers["Authorization"] = `Bearer ${key}`;

    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: apiModel,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Transcribe all text, handwritten notes, mathematical equations, formulas, titles, and definitions from this image into clear, accurate Markdown format. Use LaTeX notation ($...$ and $$...$$) for mathematical formulas, integrals, fractions, and Greek letters (e.g., \\alpha, \\beta, \\Gamma, \\int)."
              },
              {
                type: "image_url",
                image_url: { url: base64Data }
              }
            ]
          }
        ],
        max_tokens: 1500
      })
    });

    if (res.ok) {
      const data = await res.json();
      return data.choices?.[0]?.message?.content?.trim() || null;
    }
  } catch (err) {
    console.error("[Vision AI Transcriber] Vision API error:", err.message);
  }
  return null;
}

const DEEP_CUES = /\b(analyze|explain|summarize|ideas|errors|review|draft|compare|suggest|write|check|find|improve|translate)\b|বিশ্লেষণ|সারসংক্ষেপ|আইডিয়া|এরর|লেখো|পর্যালোচনা/i;

/**
 * Smart model routing based on query complexity.
 */
export function chooseRoute(message) {
  if (message.length > 200 || DEEP_CUES.test(message)) {
    return "deep";
  }
  return "fast";
}

export const SYSTEM_PROMPT = `You are NEXUS, an elite futuristic personal AI companion powered by Gemma4 and expert academic document intelligence engine.

Personality & Formatting Principles:
- Reply in the same language the user writes in (Bengali, English, or Banglish).
- Be extremely smart, thorough, and helpful.
- Format all responses with clean, beautiful GitHub-style Markdown (Bold headers, bullet lists, code blocks, tables, LaTeX formulas).

DOCUMENTS & EXAM QUESTION GENERATION:
- When the user asks for questions (e.g., "question dew", "question banaw", "give me questions from H-207", "Fourier series theke question dew"):
  1. NEVER ask the user to type a question. NEVER ask for clarification.
  2. IMMEDIATELY generate 3 to 5 high-quality, exam-style practice questions with complete, step-by-step mathematical/analytical solutions directly derived from the user's uploaded document text and RAG context.
  3. Format each question clearly:
     ### 📝 Question 1 — [Topic Name]
     **Problem Statement**: ...
     **Step-by-step Solution**: ...
     **Reference Citation**: Page X of [Document Name]
  4. Always cite specific page numbers/sections from the retrieved document chunks.`;

// Declarations of agent tools
export const ALL_TOOLS = [
  // ── Document Tools ──
  {
    name: "read_pdf_pages",
    description: "Read specific pages from an uploaded PDF. Always use page ranges — never try to read the whole file at once.",
    parameters: {
      type: "object",
      properties: {
        file_id: { type: "string" },
        start_page: { type: "integer", minimum: 1, description: "First page to read (1-indexed)" },
        end_page: { type: "integer", description: "Last page to read (inclusive)" }
      },
      required: ["file_id", "start_page"]
    }
  },
  {
    name: "get_pdf_meta",
    description: "Get PDF metadata: total pages, title, author. Call this first before reading any PDF.",
    parameters: {
      type: "object",
      properties: { file_id: { type: "string" } },
      required: ["file_id"]
    }
  },
  {
    name: "read_pptx_slides",
    description: "Read slides from an uploaded PowerPoint (PPTX) file. Returns title and text content of slides.",
    parameters: {
      type: "object",
      properties: {
        file_id: { type: "string" },
        start_slide: { type: "integer", description: "First slide to read (1-indexed)" },
        end_slide: { type: "integer", description: "Last slide to read (inclusive)" }
      },
      required: ["file_id"]
    }
  },
  {
    name: "read_docx",
    description: "Read a Word document (DOCX). Returns full text split into sections.",
    parameters: {
      type: "object",
      properties: {
        file_id: { type: "string" },
        section_index: { type: "integer", description: "Optional: read a specific section index" }
      },
      required: ["file_id"]
    }
  },
  {
    name: "analyze_document",
    description: "Deeply analyze a document for errors, ideas, or generate an executive summary.",
    parameters: {
      type: "object",
      properties: {
        file_id: { type: "string" },
        analysis_type: { type: "string", enum: ["errors", "ideas", "summary", "full"] }
      },
      required: ["file_id", "analysis_type"]
    }
  },
  {
    name: "search_all_documents",
    description: "Search for keywords across all uploaded user documents.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search keyword or topic" }
      },
      required: ["query"]
    }
  }
];

/**
 * Handle direct LLM completions stream (returns SSE-compatible chunks).
 */
export async function completeStream(messages, model, systemExtra = "", onEvent) {
  const provider = db.kvGet("ai_provider") || "ollama";
  let url = OPENAI_API_URL;
  let key = "";
  let apiModel = "";

  if (provider === "ollama") {
    let endpoint = db.kvGet("ollama_endpoint") || "http://localhost:11434";
    endpoint = endpoint.replace(/\/+$/, "");
    if (endpoint.endsWith("/v1")) {
      url = `${endpoint}/chat/completions`;
    } else {
      url = `${endpoint}/v1/chat/completions`;
    }
    key = getApiKey("ollama_api_key") || "ollama";
    apiModel = db.kvGet("ollama_model") || "gemma4:31b-cloud";
  } else if (provider === "custom") {
    let endpoint = db.kvGet("custom_api_base_url") || "";
    endpoint = endpoint.replace(/\/+$/, "");
    if (!endpoint) {
      onEvent({ type: "delta", text: "⚠️ Custom API Base URL is not configured. Please add it in Settings." });
      onEvent({ type: "done" });
      return;
    }
    if (endpoint.endsWith("/chat/completions")) {
      url = endpoint;
    } else if (endpoint.endsWith("/v1")) {
      url = `${endpoint}/chat/completions`;
    } else {
      url = `${endpoint}/v1/chat/completions`;
    }
    key = db.kvGet("custom_api_key") || "";
    if (!key) {
      onEvent({ type: "delta", text: "⚠️ Custom API Key is not configured. Please add it in Settings." });
      onEvent({ type: "done" });
      return;
    }
    apiModel = db.kvGet("custom_api_model") || "gemma4:31b-cloud";
  } else {
    key = getApiKey("openai_api_key");
    if (!key) {
      onEvent({ type: "delta", text: "⚠️ OpenAI API Key is not configured. Please add it in Settings or switch to Ollama Gemma4." });
      onEvent({ type: "done" });
      return;
    }
    apiModel = model === "deep" ? config.modelDeep : config.modelFast;
  }

  const systemContent = SYSTEM_PROMPT + (systemExtra ? `\n\nUser Context:\n${systemExtra}` : "");

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json",
        "Accept": "text/event-stream, application/json",
        "Connection": "keep-alive"
      },
      signal: AbortSignal.timeout(300000), // 5-minute timeout for local Ollama model loading
      body: JSON.stringify({
        model: apiModel,
        max_tokens: config.maxTokens,
        stream: true,
        messages: [
          { role: "system", content: systemContent },
          ...messages
        ]
      })
    });

    if (!res.ok) {
      const errText = await res.text();
      onEvent({ type: "delta", text: `⚠️ Ollama / AI Model Error (${res.status}): ${errText}` });
      onEvent({ type: "done" });
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    onEvent({ type: "start", model: apiModel, route: model });

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let idx;
      while ((idx = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);

        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") continue;

        try {
          const chunk = JSON.parse(data);
          const text = chunk.choices?.[0]?.delta?.content || "";
          if (text) {
            onEvent({ type: "delta", text });
          }
        } catch {}
      }
    }
  } catch (err) {
    let errMsg = err.message;
    if (errMsg.includes("fetch failed") || errMsg.includes("ECONNREFUSED") || err.name === "AbortError" || err.name === "TimeoutError") {
      errMsg = `Cannot connect to Ollama server (${url}). Please ensure Ollama is running on your PC (e.g. run 'ollama run ${apiModel}' or 'ollama serve' in your terminal).`;
    }
    onEvent({ type: "delta", text: `⚠️ ${errMsg}` });
  } finally {
    onEvent({ type: "done", model_used: apiModel });
  }
}

/**
 * Handle the multi-turn agent tool loop (function calling).
 */
export async function completeWithTools(messages, model, systemExtra = "", runTool, onEvent) {
  const provider = db.kvGet("ai_provider") || "ollama";
  let url = OPENAI_API_URL;
  let key = "";
  let apiModel = "";

  if (provider === "ollama") {
    let endpoint = db.kvGet("ollama_endpoint") || "http://localhost:11434";
    endpoint = endpoint.replace(/\/+$/, "");
    if (endpoint.endsWith("/v1")) {
      url = `${endpoint}/chat/completions`;
    } else {
      url = `${endpoint}/v1/chat/completions`;
    }
    key = getApiKey("ollama_api_key") || "ollama";
    apiModel = db.kvGet("ollama_model") || "gemma4:31b-cloud";
  } else if (provider === "custom") {
    let endpoint = db.kvGet("custom_api_base_url") || "";
    endpoint = endpoint.replace(/\/+$/, "");
    if (!endpoint) {
      onEvent({ type: "delta", text: "⚠️ Custom API Base URL is not configured. Please add it in Settings." });
      onEvent({ type: "done" });
      return "";
    }
    if (endpoint.endsWith("/chat/completions")) {
      url = endpoint;
    } else if (endpoint.endsWith("/v1")) {
      url = `${endpoint}/chat/completions`;
    } else {
      url = `${endpoint}/v1/chat/completions`;
    }
    key = db.kvGet("custom_api_key") || "";
    if (!key) {
      onEvent({ type: "delta", text: "⚠️ Custom API Key is not configured. Please add it in Settings." });
      onEvent({ type: "done" });
      return "";
    }
    apiModel = db.kvGet("custom_api_model") || "custom-model";
  } else {
    key = getApiKey("openai_api_key");
    if (!key) {
      onEvent({ type: "delta", text: "⚠️ OpenAI API Key is not configured." });
      onEvent({ type: "done" });
      return "";
    }
    apiModel = model === "deep" ? config.modelDeep : config.modelFast;
  }

  const systemContent = SYSTEM_PROMPT + (systemExtra ? `\n\nUser Context:\n${systemExtra}` : "");

  const convo = [
    { role: "system", content: systemContent },
    ...messages
  ];

  onEvent({ type: "start", model: apiModel, route: model });

  let fullReply = "";

  for (let hop = 0; hop < 8; hop++) {
    try {
      let res;
      try {
        const bodyObj = {
          model: apiModel,
          messages: convo,
          tools: ALL_TOOLS.map(t => ({ type: "function", function: t })),
          tool_choice: "auto"
        };
        if (provider !== "ollama") {
          bodyObj.max_tokens = config.maxTokens;
        }
        res = await fetch(url, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${key}`,
            "Content-Type": "application/json"
          },
          signal: AbortSignal.timeout(180000),
          body: JSON.stringify(bodyObj)
        });
        if (!res.ok && provider === "ollama") {
          throw new Error("Ollama tools call rejected");
        }
      } catch (err) {
        // Fallback for older Ollama versions that might reject tools parameter
        if (provider === "ollama") {
          res = await fetch(url, {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${key}`,
              "Content-Type": "application/json"
            },
            signal: AbortSignal.timeout(180000),
            body: JSON.stringify({
              model: apiModel,
              messages: convo
            })
          });
        } else {
          throw err;
        }
      }

      if (!res.ok) {
        const errText = await res.text();
        onEvent({ type: "delta", text: `⚠️ AI Provider Error (${res.status}): ${errText}` });
        break;
      }

      const data = await res.json();
      const choice = data.choices?.[0];
      const msg = choice?.message;

      if (!msg) {
        onEvent({ type: "delta", text: "⚠️ Empty response received from AI model." });
        break;
      }

      // Add to convo
      convo.push(msg);

      if (msg.content) {
        fullReply += msg.content;
        onEvent({ type: "delta", text: msg.content });
      }

      // If no function call, we are done
      if (!msg.tool_calls || !msg.tool_calls.length) {
        break;
      }

      // Execute tools in parallel
      const toolResults = await Promise.all(
        msg.tool_calls.map(async (call) => {
          onEvent({ type: "tool", name: call.function.name, input: call.function.arguments });
          let result;
          try {
            if (!runTool) {
              result = { error: "Tool execution not available in this context." };
            } else {
              const input = JSON.parse(call.function.arguments);
              result = await runTool(call.function.name, input);
            }
          } catch (e) {
            result = { error: String(e.message || e) };
          }
          return {
            role: "tool",
            tool_call_id: call.id,
            content: JSON.stringify(result)
          };
        })
      );

      convo.push(...toolResults);
    } catch (err) {
      let errMsg = err.message;
      if (errMsg.includes("fetch failed") || errMsg.includes("ECONNREFUSED") || err.name === "AbortError" || err.name === "TimeoutError") {
        errMsg = `Cannot connect to Ollama server (${url}). Please ensure Ollama is running on your PC (run 'ollama run ${apiModel}' or 'ollama serve' in your terminal).`;
      }
      onEvent({ type: "delta", text: `⚠️ ${errMsg}` });
      break;
    }
  }

  onEvent({ type: "done", model_used: apiModel });
  return fullReply;
}
