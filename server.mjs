import express from "express";
import cors from "cors";
import multer from "multer";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, existsSync, writeFileSync, unlinkSync, readFileSync, copyFileSync } from "node:fs";
import crypto from "node:crypto";

import { config, getApiKey } from "./lib/config.mjs";
import * as db from "./lib/db.mjs";
import * as pdf from "./lib/pdf.mjs";
import * as office from "./lib/office.mjs";
import * as llm from "./lib/llm.mjs";
import * as rag from "./lib/rag.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = join(here, "data", "uploads");
mkdirSync(UPLOADS_DIR, { recursive: true });

const app = express();
app.use(cors());
app.use(express.json());

// Serve frontend static files
app.use(express.static(join(here, "web")));
app.use("/uploads", express.static(UPLOADS_DIR));

// File uploads using multer
const upload = multer({ dest: UPLOADS_DIR });

// Hold current SSE streams
const activeConnections = new Set();

function broadcastSSE(event) {
  for (const client of activeConnections) {
    if (!client.writableEnded) {
      client.write(`data: ${JSON.stringify(event)}\n\n`);
    } else {
      activeConnections.delete(client);
    }
  }
}

async function ensureAllFilesIndexed() {
  try {
    const rawFiles = db.listFiles();
    for (const rawFile of rawFiles) {
      const file = db.getFile(rawFile.id) || rawFile;
      if (!file.file_path || !existsSync(file.file_path)) continue;

      const existing = db.getDocChunks(file.id);
      if (!existing || existing.length === 0) {
        console.log(`[RAG Auto-Indexer] Indexing file "${file.original_name}" (${file.id}) into vector DB...`);
        let pagesForIndexing = [];
        if (file.file_type === "pdf") {
          const pdfData = await pdf.extractPdfSpectrum(file.file_path, 50);
          if (pdfData.fullText) {
            const blocks = pdfData.fullText.split(/\[Page (\d+) of \d+\]:\n/);
            for (let i = 1; i < blocks.length; i += 2) {
              const pNum = parseInt(blocks[i], 10);
              const pTxt = blocks[i + 1]?.trim() || "";
              if (pTxt) pagesForIndexing.push({ page: pNum, text: pTxt });
            }
            if (!pagesForIndexing.length) {
              pagesForIndexing = [{ page: 1, text: pdfData.fullText }];
            }
          }
        } else if (file.file_type === "pptx") {
          const pptxData = await office.readPptxSlides(file.file_path, 1, file.page_count || 50);
          pagesForIndexing = (pptxData.slides || []).map(s => ({ page: s.slide, text: `${s.title}\n${s.content}` }));
        } else if (file.file_type === "docx") {
          const docxData = await office.readDocx(file.file_path);
          pagesForIndexing = (docxData.sections || []).map((sec, idx) => ({ page: idx + 1, text: sec.content || sec.text || sec.heading || "" }));
          if (!pagesForIndexing.length && docxData.fullText) {
            pagesForIndexing = [{ page: 1, text: docxData.fullText }];
          }
        } else if (["png", "jpg", "jpeg", "webp", "gif"].includes(file.file_type)) {
          const imgData = await pdf.readImageFile(file.file_path);
          const text = imgData.pages?.[0]?.text || "";
          if (text) pagesForIndexing = [{ page: 1, text }];
        }

        if (pagesForIndexing.length > 0) {
          const indexed = rag.indexFileChunks(file, pagesForIndexing);
          console.log(`[RAG Auto-Indexer] Successfully indexed ${indexed.length} vector chunks for "${file.original_name}".`);
        }
      }
    }
  } catch (err) {
    console.error("Auto RAG indexer error:", err);
  }
}

// ── 1. AI Chat & SSE Streaming Endpoints ─────────────────────

async function handleAgentStream(req, res) {
  const {
    user_id = "local",
    message,
    file_id = null,
    file_ids = [],
    history = [],
    use_rag = false   // ← parse use_rag from body
  } = req.body;


  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  activeConnections.add(res);

  // Clean up on client disconnect to avoid memory leaks and write-after-close errors
  req.on("close", () => {
    activeConnections.delete(res);
  });

  const sendEvent = (evt) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(evt)}\n\n`);
    }
  };

  const cleanHistory = history.map(h => ({
    role: h.role,
    content: h.content
  }));

  if (!message || typeof message !== "string" || !message.trim()) {
    sendEvent({ type: "delta", text: "⚠️ Please enter a message." });
    sendEvent({ type: "done" });
    activeConnections.delete(res);
    if (!res.writableEnded) res.end();
    return;
  }

  cleanHistory.push({ role: "user", content: message });

  // Record user message and ensure conversation thread exists
  db.addMessage(user_id, "user", message);
  db.createConversation(message.slice(0, 45), user_id);

  const route = llm.chooseRoute(message);

  // System extra context
  let systemExtra = "";

  // ── Attached file context ──────────────────────────────────────────────
  // Only inject document context if the user has explicitly attached a file
  // to THIS chat message (file_id or file_ids). NOT from library when RAG OFF.
  const idsToProcess = Array.isArray(file_ids) && file_ids.length > 0
    ? file_ids
    : (file_id ? [file_id] : []);

  for (const targetId of idsToProcess) {
    const file = db.getFile(targetId);
    if (!file) continue;

    systemExtra += `Attached Document: ID=${file.id}, Name="${file.original_name}", Type="${file.file_type}", Pages=${file.page_count || "N/A"}.\n`;

    // Check if document text was ALREADY indexed in SQLite DB (Instant 0ms read, NO re-OCR!)
    const cachedChunks = db.getDocChunks(file.id);
    if (cachedChunks && cachedChunks.length > 0) {
      // Only inject the first 3 pages worth of content to keep context small
      const previewChunks = cachedChunks.slice(0, 6);
      const previewText = previewChunks.map(c => `[Page ${c.page_num}]:\n${c.chunk_text}`).join("\n\n");
      systemExtra += `\n[CONTEXT - Document "${file.original_name}" (User Attached)]: \n${previewText}\n[END CONTEXT]\n`;
      continue;
    }

    const scope = req.body.scope || "page";
    const page = parseInt(req.body.page) || 1;

    try {
      if (["png", "jpg", "jpeg", "webp", "gif"].includes(file.file_type)) {
        const imgData = await pdf.readImageFile(file.file_path);
        const text = imgData.pages?.[0]?.text || "";
        systemExtra += `\n[CONTEXT - Image OCR Text ("${file.original_name}")]:\n${text}\n[END CONTEXT]\n`;
      } else if (scope === "page" && idsToProcess.length === 1) {
        if (file.file_type === "pdf") {
          const data = await pdf.readPdfPages(file.file_path, page, page);
          const pageText = data.pages?.[0]?.text || "";
          systemExtra += `\n[CONTEXT - Page ${page} of "${file.original_name}"]: \n${pageText}\n[END CONTEXT]\n`;
        } else if (file.file_type === "pptx") {
          const data = await office.readPptxSlides(file.file_path, page, page);
          const slideText = data.slides?.[0]?.content || "";
          systemExtra += `\n[CONTEXT - Slide ${page} of "${file.original_name}"]: \n${slideText}\n[END CONTEXT]\n`;
        } else if (file.file_type === "docx") {
          const data = await office.readDocxSection(file.file_path, page - 1);
          const sectionText = data ? (data.content || data.text || "") : "";
          systemExtra += `\n[CONTEXT - Section ${page} of "${file.original_name}"]: \n${sectionText}\n[END CONTEXT]\n`;
        }
      } else {
        // Full / Multi document scope
        if (file.file_type === "pdf") {
          const data = await pdf.readPdfPages(file.file_path, 1, Math.min(60, file.page_count || 60));
          const fullText = data.pages?.map(p => `Page ${p.page}:\n${p.text}`).join("\n\n") || "";
          systemExtra += `\n[CONTEXT - Document "${file.original_name}"]: \n${fullText}\n[END CONTEXT]\n`;
        } else if (file.file_type === "pptx") {
          const data = await office.readPptxSlides(file.file_path, 1, Math.min(20, file.page_count || 20));
          const fullText = data.slides?.map(s => `Slide ${s.slide} (${s.title}):\n${s.content}`).join("\n\n") || "";
          systemExtra += `\n[CONTEXT - Presentation "${file.original_name}"]: \n${fullText}\n[END CONTEXT]\n`;
        } else if (file.file_type === "docx") {
          const data = await office.readDocx(file.file_path);
          const fullText = data.fullText || "";
          systemExtra += `\n[CONTEXT - Document "${file.original_name}"]: \n${fullText}\n[END CONTEXT]\n`;
        }
      }
    } catch (err) {
      console.error(`Failed to extract context for ${file.original_name}:`, err);
    }
  }

  // ── RAG Vector Retrieval ────────────────────────────────────────────────
  // ONLY execute when RAG Mode is explicitly enabled by the user toggle!
  // When RAG is OFF: no vector search, no library list, no rag_step events.
  const useRAG = Boolean(use_rag);
  if (useRAG) {
    const libraryFiles = db.listFiles();
    if (libraryFiles.length > 0) {
      systemExtra += `\n[USER DOCUMENT LIBRARY (${libraryFiles.length} files stored in database)]:\n`;
      for (const f of libraryFiles) {
        systemExtra += `- ID: "${f.id}", File Name: "${f.original_name}", Type: ${f.file_type}, Total Pages: ${f.page_count || 1}\n`;
      }
      systemExtra += `[END LIBRARY LIST]\n\n`;
    }

    try {
      const startTime = Date.now();
      sendEvent({
        type: "rag_step",
        step: "init",
        status: "⚡ Initializing Local SQLite Vector DB Engine..."
      });

      const ragMatches = rag.searchRAG(message, idsToProcess.length ? idsToProcess : null, 10);
      const elapsedMs = Date.now() - startTime;

      if (ragMatches.length > 0) {
        const uniqueFiles = [...new Set(ragMatches.map(m => m.file_name))];
        const pageNums = [...new Set(ragMatches.map(m => m.page_num))];

        sendEvent({
          type: "rag_step",
          step: "search",
          status: `🔍 Searched ${ragMatches.length} vector chunks across ${uniqueFiles.length} document(s)...`
        });

        sendEvent({
          type: "rag_step",
          step: "matched",
          status: `🎯 Matched ${ragMatches.length} passages from "${uniqueFiles.join(', ')}" (Pages ${pageNums.slice(0, 5).join(', ')})`,
          elapsed_ms: elapsedMs,
          files: uniqueFiles,
          matches_count: ragMatches.length,
          citations: ragMatches.slice(0, 4).map(m => ({
            file_name: m.file_name,
            page_num: m.page_num,
            score: m.score ? Math.round(m.score * 100) / 100 : 0.95,
            snippet: (m.chunk_text || "").trim().slice(0, 140) + "..."
          }))
        });

        systemExtra += `[LOCAL RAG VECTOR MATCHES FROM USER DOCUMENTS]:\n`;
        systemExtra += `CRITICAL INSTRUCTION: Use the document chunks below to directly answer the user's question. Cite page numbers.\n\n`;
        for (const m of ragMatches) {
          systemExtra += `--- Start Match (File: "${m.file_name}", Page ${m.page_num}) ---\n${m.chunk_text}\n--- End Match ---\n\n`;
        }
        systemExtra += `[END RAG MATCHES]\n\n`;
      } else {
        sendEvent({
          type: "rag_step",
          step: "no_match",
          status: "ℹ️ No direct RAG vector matches found; utilizing general knowledge & document context.",
          elapsed_ms: elapsedMs
        });
      }
    } catch (ragErr) {
      console.error("RAG context retrieval error:", ragErr);
      sendEvent({
        type: "rag_step",
        step: "error",
        status: `⚠️ RAG Retrieval Notice: ${ragErr.message}`
      });
    }
  }

  const spotifyUser = db.kvGet("spotify_user");
  systemExtra += `Spotify Connected: ${spotifyUser ? "YES (" + spotifyUser.display_name + ")" : "NO"}\n`;

  // Define the tool runner
  const runTool = async (name, args) => {
    try {
      if (name === "get_pdf_meta") {
        const file = db.getFile(args.file_id);
        if (!file) throw new Error("File not found.");
        return await pdf.getPdfMeta(file.file_path);
      }

      if (name === "read_pdf_pages") {
        const file = db.getFile(args.file_id);
        if (!file) throw new Error("File not found.");
        const endPage = args.end_page || args.start_page + 4; // limit to 5 pages max to save token count
        return await pdf.readPdfPages(file.file_path, args.start_page, endPage);
      }

      if (name === "read_pptx_slides") {
        const file = db.getFile(args.file_id);
        if (!file) throw new Error("File not found.");
        return await office.readPptxSlides(file.file_path, args.start_slide, args.end_slide);
      }

      if (name === "read_docx") {
        const file = db.getFile(args.file_id);
        if (!file) throw new Error("File not found.");
        if (args.section_index !== undefined) {
          return await office.readDocxSection(file.file_path, args.section_index);
        }
        return await office.readDocx(file.file_path);
      }

      if (name === "analyze_document") {
        const file = db.getFile(args.file_id);
        if (!file) throw new Error("File not found.");

        let docText = "";
        if (file.file_type === "pdf") {
          const meta = await pdf.getPdfMeta(file.file_path);
          const total = meta.totalPages;
          const startResult = await pdf.readPdfPages(file.file_path, 1, Math.min(3, total));
          const endResult = total > 3
            ? await pdf.readPdfPages(file.file_path, Math.max(1, total - 2), total)
            : { pages: [] };
          docText = [...startResult.pages, ...endResult.pages].map(p => p.text).join("\n");
        } else if (file.file_type === "pptx") {
          const res = await office.readPptx(file.file_path);
          docText = res.slides.map(s => s.content).join("\n");
        } else if (file.file_type === "docx") {
          const res = await office.readDocx(file.file_path);
          docText = res.fullText;
        }

        // Use configured AI provider instead of hardcoded OpenAI
        const aiProvider = db.kvGet("ai_provider") || "ollama";
        let analysisUrl = "https://api.openai.com/v1/chat/completions";
        let analysisKey = getApiKey("openai_api_key") || "";
        let analysisModel = config.modelFast;

        if (aiProvider === "ollama") {
          const ollamaEndpoint = (db.kvGet("ollama_endpoint") || "http://localhost:11434").replace(/\/+$/, "");
          analysisUrl = ollamaEndpoint.endsWith("/v1") ? `${ollamaEndpoint}/chat/completions` : `${ollamaEndpoint}/v1/chat/completions`;
          analysisKey = getApiKey("ollama_api_key") || "ollama";
          analysisModel = db.kvGet("ollama_model") || "gemma4:31b-cloud";
        } else if (aiProvider === "custom") {
          const customEndpoint = (db.kvGet("custom_api_base_url") || "").replace(/\/+$/, "");
          analysisUrl = customEndpoint.endsWith("/v1") ? `${customEndpoint}/chat/completions` : `${customEndpoint}/v1/chat/completions`;
          analysisKey = db.kvGet("custom_api_key") || "";
          analysisModel = db.kvGet("custom_api_model") || "custom-model";
        }

        try {
          const response = await fetch(analysisUrl, {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${analysisKey}`,
              "Content-Type": "application/json",
              "Connection": "keep-alive"
            },
            signal: AbortSignal.timeout(120000),
            body: JSON.stringify({
              model: analysisModel,
              messages: [
                {
                  role: "system",
                  content: `You are an expert document analyst. Analyze this text content for "${args.analysis_type}". Be concise and structured.`
                },
                { role: "user", content: docText.slice(0, 12000) }
              ]
            })
          });
          const resData = await response.json();
          return { analysis: resData.choices?.[0]?.message?.content || "Analysis completed." };
        } catch (analysisErr) {
          console.error("analyze_document fetch error:", analysisErr);
          return { analysis: `Document analysis failed: ${analysisErr.message}` };
        }
      }



      if (name === "search_all_documents") {
        const files = db.listFiles();
        const results = [];
        for (const file of files) {
          try {
            if (file.file_type === "pdf") {
              const matches = await pdf.searchPdf(file.file_path, args.query);
              if (matches.length) {
                results.push({ file_name: file.original_name, matches });
              }
            } else if (file.file_type === "docx") {
              const data = await office.readDocx(file.file_path);
              if (data.fullText?.toLowerCase().includes(args.query.toLowerCase())) {
                results.push({ file_name: file.original_name, snippet: data.fullText.slice(0, 300) });
              }
            } else if (file.file_type === "pptx") {
              const data = await office.readPptx(file.file_path);
              const matchingSlides = data.slides?.filter(s => s.content.toLowerCase().includes(args.query.toLowerCase()));
              if (matchingSlides?.length) {
                results.push({ file_name: file.original_name, slides: matchingSlides.map(s => s.slide) });
              }
            }
          } catch (e) {
            console.error("Error searching document:", file.original_name, e);
          }
        }
        return { results };
      }




    } catch (err) {
      console.error(`Error running tool ${name}:`, err);
      return { error: err.message };
    }
  };

  let fullResponse = "";
  const collector = (evt) => {
    if (evt.type === "delta" && evt.text) {
      fullResponse += evt.text;
    }
    sendEvent(evt);
  };

  const provider = db.kvGet("ai_provider") || "ollama";
  if (provider === "ollama") {
    await llm.completeStream(cleanHistory, route, systemExtra, collector);
  } else {
    await llm.completeWithTools(cleanHistory, route, systemExtra, runTool, collector);
  }

  // Add Assistant reply to db
  if (fullResponse) {
    db.addMessage(user_id, "assistant", fullResponse);
  }

  activeConnections.delete(res);
  if (!res.writableEnded) {
    res.end();
  }
}

app.post("/api/agent/stream", handleAgentStream);
app.post("/api/chat/stream", handleAgentStream);


// ── 2. File Upload & Extraction API ──────────────────────────

const uploadProgressMap = new Map();
const cancelledOcrIds = new Set();

app.get("/api/file/upload-progress/:id", (req, res) => {
  const progress = uploadProgressMap.get(req.params.id);
  if (!progress) {
    const file = db.getFile(req.params.id);
    if (file) {
      const chunks = db.getDocChunks(file.id);
      return res.json({
        id: file.id,
        status: "completed",
        total_pages: file.page_count || 1,
        completed_pages: file.page_count || 1,
        failed_pages: 0,
        vector_chunks: chunks.length,
        percent: 100,
        status_text: `✅ Ready · ${chunks.length} Vector Chunks`
      });
    }
    return res.status(404).json({ error: "Upload progress not found." });
  }
  res.json(progress);
});

app.post("/api/file/cancel-ocr/:id", (req, res) => {
  const { id } = req.params;
  cancelledOcrIds.add(id);
  const file = db.getFile(id);
  if (file && file.file_path) {
    db.deleteDocChunksByPath(file.file_path);
  }
  uploadProgressMap.set(id, {
    id,
    status: "cancelled",
    total_pages: 1,
    completed_pages: 0,
    failed_pages: 0,
    vector_chunks: 0,
    percent: 0,
    status_text: "🛑 OCR Stopped by User"
  });
  res.json({ success: true, message: "OCR task cancelled." });
});

app.post("/api/file/re-ocr/:id", async (req, res) => {
  const { id } = req.params;
  const fileRecord = db.getFile(id);
  if (!fileRecord || !fileRecord.file_path || !existsSync(fileRecord.file_path)) {
    return res.status(404).json({ error: "File not found." });
  }

  cancelledOcrIds.delete(id);
  db.deleteDocChunksByPath(fileRecord.file_path);

  const targetExt = (fileRecord.file_type || "").toLowerCase();
  const pageCount = fileRecord.page_count || 1;

  uploadProgressMap.set(id, {
    id,
    status: "processing",
    total_pages: pageCount,
    completed_pages: 0,
    failed_pages: 0,
    vector_chunks: 0,
    percent: 15,
    status_text: `⚡ Re-running OCR Scanning...`
  });

  res.json({ success: true, file_id: id, message: "Re-OCR initiated." });

  // Run background OCR extraction & RAG indexing
  (async () => {
    try {
      let pagesForIndexing = [];
      if (targetExt === "pdf") {
        const totalP = pageCount || 1;
        const pdfData = await pdf.extractPdfSpectrum(fileRecord.file_path, 50, (prog) => {
          const completedP = prog.completed || 0;
          const totalPgs = prog.total || totalP;
          const failedPgs = prog.failed || 0;
          const pct = Math.min(90, Math.max(15, Math.round((completedP / totalPgs) * 100)));
          uploadProgressMap.set(id, {
            id,
            status: "processing",
            total_pages: totalPgs,
            completed_pages: completedP,
            failed_pages: failedPgs,
            vector_chunks: 0,
            percent: pct,
            status_text: `⚡ OCR Scanning Page ${completedP} of ${totalPgs}`
          });
        }, () => cancelledOcrIds.has(id));

        if (pdfData.fullText) {
          const blocks = pdfData.fullText.split(/\[Page (\d+) of \d+\]:\n/);
          for (let i = 1; i < blocks.length; i += 2) {
            const pNum = parseInt(blocks[i], 10);
            const pTxt = blocks[i + 1]?.trim() || "";
            if (pTxt) pagesForIndexing.push({ page: pNum, text: pTxt });
          }
          if (!pagesForIndexing.length) {
            pagesForIndexing = [{ page: 1, text: pdfData.fullText }];
          }
        }
      } else if (targetExt === "pptx") {
        const pptxData = await office.readPptxSlides(fileRecord.file_path, 1, pageCount || 50);
        pagesForIndexing = (pptxData.slides || []).map(s => ({ page: s.slide, text: `${s.title}\n${s.content}` }));
      } else if (targetExt === "docx") {
        const docxData = await office.readDocx(fileRecord.file_path);
        pagesForIndexing = (docxData.sections || []).map((sec, idx) => ({ page: idx + 1, text: sec.content || sec.text || sec.heading || "" }));
        if (!pagesForIndexing.length && docxData.fullText) {
          pagesForIndexing = [{ page: 1, text: docxData.fullText }];
        }
      } else if (["png", "jpg", "jpeg", "webp", "gif"].includes(targetExt)) {
        const imgData = await pdf.readImageFile(fileRecord.file_path);
        const text = imgData.pages?.[0]?.text || "";
        if (text) pagesForIndexing = [{ page: 1, text }];
      }

      if (cancelledOcrIds.has(id)) {
        uploadProgressMap.set(id, {
          id, status: "cancelled", total_pages: pageCount, completed_pages: 0, failed_pages: 0, vector_chunks: 0, percent: 0, status_text: "🛑 OCR Stopped by User"
        });
        return;
      }

      if (pagesForIndexing.length > 0) {
        const chunks = rag.indexFileChunks(fileRecord, pagesForIndexing);
        uploadProgressMap.set(id, {
          id,
          status: "completed",
          total_pages: pageCount || pagesForIndexing.length || 1,
          completed_pages: pagesForIndexing.length || pageCount || 1,
          failed_pages: 0,
          vector_chunks: chunks.length,
          percent: 100,
          status_text: `✅ OCR Completed · ${chunks.length} Vector Chunks Indexed`
        });
        console.log(`[Re-OCR Indexer] Stored ${chunks.length} vector chunks for "${fileRecord.original_name}" into SQLite.`);
      } else {
        uploadProgressMap.set(id, {
          id, status: "completed", total_pages: pageCount || 1, completed_pages: pageCount || 1, failed_pages: 0, vector_chunks: 0, percent: 100, status_text: `⚠️ OCR Extracted 0 Characters`
        });
      }
    } catch (ragErr) {
      if (ragErr.message === "OCR_CANCELLED" || cancelledOcrIds.has(id)) {
        uploadProgressMap.set(id, { id, status: "cancelled", total_pages: pageCount, completed_pages: 0, failed_pages: 0, vector_chunks: 0, percent: 0, status_text: "🛑 OCR Stopped by User" });
      } else {
        console.error("Re-OCR failed:", ragErr);
        uploadProgressMap.set(id, { id, status: "error", total_pages: pageCount || 1, completed_pages: 0, failed_pages: 1, vector_chunks: 0, percent: 100, status_text: `⚠️ Re-OCR Failed: ${ragErr.message}` });
      }
    }
  })();
});

app.post("/api/file/upload", upload.single("file"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded." });
  }

  const { originalname, path, size } = req.file;
  const id = crypto.randomUUID().slice(0, 8);
  const ext = originalname.split(".").pop().toLowerCase();

  let targetExt = ext;
  if (!["pdf", "pptx", "docx", "doc", "png", "jpg", "jpeg", "webp", "gif"].includes(ext)) {
    try { unlinkSync(path); } catch {}
    return res.status(400).json({ error: "Invalid file type. Supported: PDF, PPTX, DOCX, PNG, JPG, WEBP, GIF." });
  }

  const finalPath = join(UPLOADS_DIR, `${id}.${targetExt}`);
  copyFileSync(path, finalPath);
  try {
    unlinkSync(path);
  } catch (e) {
    setTimeout(() => {
      try { unlinkSync(path); } catch {}
    }, 1000);
  }

  uploadProgressMap.set(id, {
    id,
    status: "processing",
    total_pages: 1,
    completed_pages: 0,
    failed_pages: 0,
    vector_chunks: 0,
    percent: 10,
    status_text: "Parsing file structure & extracting pages..."
  });

  let pageCount = null;
  try {
    if (targetExt === "pdf") {
      const meta = await pdf.getPdfMeta(finalPath);
      pageCount = meta.totalPages;
    } else if (targetExt === "pptx") {
      const meta = await office.readPptx(finalPath);
      pageCount = meta.totalSlides;
    } else if (targetExt === "docx") {
      const meta = await office.readDocx(finalPath);
      pageCount = meta.totalSections;
    } else if (["png", "jpg", "jpeg", "webp", "gif"].includes(targetExt)) {
      pageCount = 1;
    }
  } catch (err) {
    console.error("Failed to parse file metadata:", err);
  }

  const fileRecord = db.saveFile({
    id,
    originalName: originalname,
    fileType: targetExt,
    filePath: finalPath,
    sizeBytes: size,
    pageCount
  });

  // Respond IMMEDIATELY to frontend UI in sub-second time!
  res.json({
    file_id: id,
    original_name: originalname,
    file_type: targetExt,
    size_bytes: size,
    page_count: pageCount
  });

  // Run Auto RAG Chunk & OCR Indexing asynchronously in background!
  (async () => {
    try {
      let pagesForIndexing = [];
      if (targetExt === "pdf") {
        const totalP = pageCount || 1;
        const pdfData = await pdf.extractPdfSpectrum(finalPath, 50, (prog) => {
          const completedP = prog.completed || 0;
          const totalPgs = prog.total || totalP;
          const failedPgs = prog.failed || 0;
          const pct = Math.min(90, Math.max(15, Math.round((completedP / totalPgs) * 100)));
          uploadProgressMap.set(id, {
            id,
            status: "processing",
            total_pages: totalPgs,
            completed_pages: completedP,
            failed_pages: failedPgs,
            vector_chunks: 0,
            percent: pct,
            status_text: `⚡ OCR Scanning Page ${completedP} of ${totalPgs}`
          });
        }, () => cancelledOcrIds.has(id));

        if (pdfData.fullText) {
          const blocks = pdfData.fullText.split(/\[Page (\d+) of \d+\]:\n/);
          for (let i = 1; i < blocks.length; i += 2) {
            const pNum = parseInt(blocks[i], 10);
            const pTxt = blocks[i + 1]?.trim() || "";
            if (pTxt) pagesForIndexing.push({ page: pNum, text: pTxt });
          }
          if (!pagesForIndexing.length) {
            pagesForIndexing = [{ page: 1, text: pdfData.fullText }];
          }
        }
      } else if (targetExt === "pptx") {
        const pptxData = await office.readPptxSlides(finalPath, 1, pageCount || 50);
        pagesForIndexing = (pptxData.slides || []).map(s => ({ page: s.slide, text: `${s.title}\n${s.content}` }));
      } else if (targetExt === "docx") {
        const docxData = await office.readDocx(finalPath);
        pagesForIndexing = (docxData.sections || []).map((sec, idx) => ({ page: idx + 1, text: sec.content || sec.text || sec.heading || "" }));
        if (!pagesForIndexing.length && docxData.fullText) {
          pagesForIndexing = [{ page: 1, text: docxData.fullText }];
        }
      } else if (["png", "jpg", "jpeg", "webp", "gif"].includes(targetExt)) {
        const imgData = await pdf.readImageFile(finalPath);
        const text = imgData.pages?.[0]?.text || "";
        if (text) pagesForIndexing = [{ page: 1, text }];
      }

      if (cancelledOcrIds.has(id)) {
        uploadProgressMap.set(id, {
          id, status: "cancelled", total_pages: pageCount || 1, completed_pages: 0, failed_pages: 0, vector_chunks: 0, percent: 0, status_text: "🛑 OCR Stopped by User"
        });
        return;
      }

      if (pagesForIndexing.length > 0) {
        const chunks = rag.indexFileChunks(fileRecord, pagesForIndexing);
        uploadProgressMap.set(id, {
          id,
          status: "completed",
          total_pages: pageCount || pagesForIndexing.length || 1,
          completed_pages: pagesForIndexing.length || pageCount || 1,
          failed_pages: 0,
          vector_chunks: chunks.length,
          percent: 100,
          status_text: `✅ OCR Completed · ${chunks.length} Vector Chunks Indexed`
        });
        console.log(`[Background OCR Indexer] Stored ${chunks.length} vector chunks for "${originalname}" into SQLite doc_chunks.`);
      } else {
        uploadProgressMap.set(id, {
          id,
          status: "completed",
          total_pages: pageCount || 1,
          completed_pages: pageCount || 1,
          failed_pages: 0,
          vector_chunks: 0,
          percent: 100,
          status_text: `✅ Document Uploaded`
        });
      }
    } catch (ragErr) {
      if (ragErr.message === "OCR_CANCELLED" || cancelledOcrIds.has(id)) {
        uploadProgressMap.set(id, {
          id, status: "cancelled", total_pages: pageCount || 1, completed_pages: 0, failed_pages: 0, vector_chunks: 0, percent: 0, status_text: "🛑 OCR Stopped by User"
        });
      } else {
        console.error("Failed to index file chunks upon upload:", ragErr);
        uploadProgressMap.set(id, {
          id,
          status: "error",
          total_pages: pageCount || 1,
          completed_pages: 0,
          failed_pages: pageCount || 1,
          vector_chunks: 0,
          percent: 100,
          status_text: `⚠️ Indexing Failed: ${ragErr.message}`
        });
      }
    }
  })();
});

// ── RAG Search API Endpoint ──────────────────────────────────
app.post("/api/rag/search", (req, res) => {
  const { query, file_ids = null, top_k = 5 } = req.body;
  if (!query) return res.status(400).json({ error: "Query parameter is required." });
  try {
    const results = rag.searchRAG(query, file_ids, parseInt(top_k) || 5);
    res.json({ query, count: results.length, results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Screen Vision Analysis API Endpoint ──────────────────────
app.post("/api/vision/analyze", async (req, res) => {
  const { image_data, prompt = "Analyze this screen screenshot in detail and explain what you see." } = req.body;
  if (!image_data) return res.status(400).json({ error: "image_data is required" });

  try {
    const route = llm.chooseRoute(prompt);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const collector = (evt) => {
      res.write(`data: ${JSON.stringify(evt)}\n\n`);
    };

    // Use completeStream (not completeWithTools) for Ollama vision — avoids null runTool crash
    const visionMessages = [
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: image_data } }
        ]
      }
    ];
    await llm.completeStream(visionMessages, route, "You are analyzing a desktop screenshot. Describe what is visible.", collector);
    res.end();
  } catch (err) {
    console.error("Vision analysis failed:", err);
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  }
});

app.get("/api/file/list", (req, res) => {
  res.json(db.listFiles());
});

// Duplicate route removed (already defined at line 438)

// ── Music Favorites API ──────────────────────────────────────
app.get("/api/music/favorites", (req, res) => {
  try {
    res.json(db.getMusicFavorites());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/music/favorites", (req, res) => {
  try {
    const { id, title, artist, source, source_id, thumbnail } = req.body;
    if (!title) return res.status(400).json({ error: "title is required" });
    const fav = db.addMusicFavorite({ id, title, artist, source, source_id, thumbnail });
    res.json({ ok: true, favorite: fav });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/music/favorites/:id", (req, res) => {
  try {
    db.deleteMusicFavorite(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/file/:id", (req, res) => {
  const file = db.getFile(req.params.id);
  if (file && file.file_path && existsSync(file.file_path)) {
    try { unlinkSync(file.file_path); } catch {}
  }
  uploadProgressMap.delete(req.params.id);
  db.deleteFile(req.params.id);
  db.deleteDocChunks(req.params.id);
  console.log(`[File Delete] Successfully removed file & purged RAG vector chunks for ID ${req.params.id}`);
  res.json({ ok: true, deleted_id: req.params.id });
});

app.post("/api/file/pdf/read", async (req, res) => {
  const { file_id, start_page = 1, end_page = 10 } = req.body;
  const file = db.getFile(file_id);
  if (!file) return res.status(404).json({ error: "File not found" });
  try {
    const data = await pdf.readPdfPages(file.file_path, start_page, end_page);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/file/pptx/read", async (req, res) => {
  const { file_id, start_slide = 1, end_slide = 10 } = req.body;
  const file = db.getFile(file_id);
  if (!file) return res.status(404).json({ error: "File not found" });
  try {
    const data = await office.readPptxSlides(file.file_path, start_slide, end_slide);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/file/docx/read", async (req, res) => {
  const { file_id, section_index } = req.body;
  const file = db.getFile(file_id);
  if (!file) return res.status(404).json({ error: "File not found" });
  try {
    if (section_index !== undefined) {
      const data = await office.readDocxSection(file.file_path, section_index);
      res.json(data);
    } else {
      const data = await office.readDocx(file.file_path);
      res.json(data);
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── NotebookLM MindMap Generation API ─────────────────────────
app.post("/api/mindmap/generate", async (req, res) => {
  const { file_id } = req.body;
  const file = db.getFile(file_id);
  if (!file) return res.status(404).json({ error: "File not found" });

  try {
    let docText = "";
    const totalPages = file.page_count || 1;

    if (file.file_type === "pdf") {
      const spectrum = await pdf.extractPdfSpectrum(file.file_path, 60);
      docText = spectrum.fullText;
    } else if (file.file_type === "pptx") {
      const data = await office.readPptxSlides(file.file_path, 1, Math.min(60, totalPages));
      docText = data.slides?.map(s => `Slide ${s.slide} (${s.title}):\n${s.content}`).join("\n\n") || "";
    } else if (file.file_type === "docx") {
      const data = await office.readDocx(file.file_path);
      docText = data.fullText || "";
    }

    const provider = db.kvGet("ai_provider") || "ollama";
    let url = "http://localhost:11434/v1/chat/completions";
    let key = getApiKey("ollama_api_key") || "ollama";
    let model = db.kvGet("ollama_model") || "gemma4:31b-cloud";

    if (provider === "ollama") {
      let endpoint = db.kvGet("ollama_endpoint") || "http://localhost:11434";
      endpoint = endpoint.replace(/\/+$/, "");
      url = endpoint.endsWith("/v1") ? `${endpoint}/chat/completions` : `${endpoint}/v1/chat/completions`;
      key = getApiKey("ollama_api_key") || "ollama";
      model = db.kvGet("ollama_model") || "gemma4:31b-cloud";
    } else if (provider === "custom") {
      let endpoint = db.kvGet("custom_api_base_url") || "";
      endpoint = endpoint.replace(/\/+$/, "");
      url = endpoint.endsWith("/chat/completions") ? endpoint : (endpoint.endsWith("/v1") ? `${endpoint}/chat/completions` : `${endpoint}/v1/chat/completions`);
      key = db.kvGet("custom_api_key") || "";
      model = db.kvGet("custom_api_model") || "custom-model";
    }

    const systemPrompt = `You are Google NotebookLM Mind Map Engine. Analyze the document text and return a comprehensive, highly-structured hierarchical Mind Map.
Return ONLY raw JSON (no markdown ticks, no extra text). Exact JSON format:
{
  "title": "${file.original_name}",
  "root": {
    "id": "root",
    "label": "Document Central Subject",
    "type": "root",
    "description": "Core overview of the document.",
    "children": [
      {
        "id": "node-1",
        "label": "Main Concept 1",
        "type": "concept",
        "description": "Detailed explanation of Main Concept 1.",
        "citation": "Page 1",
        "children": [
          {
            "id": "node-1-1",
            "label": "Sub-detail / Key Finding",
            "type": "detail",
            "description": "Specific insight, formula, or fact.",
            "citation": "Page 1-2"
          }
        ]
      }
    ]
  }
}`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: docText.slice(0, 14000) }
        ],
        ...(provider === "openai" ? { response_format: { type: "json_object" } } : {})
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`LLM Error: ${errText}`);
    }

    const resData = await response.json();
    let rawContent = resData.choices?.[0]?.message?.content || "{}";
    rawContent = rawContent.replace(/```json/g, "").replace(/```/g, "").trim();

    const mindmapJson = JSON.parse(rawContent);
    // Auto-save generated mindmap to SQLite for this document (NotebookLM behavior)
    try {
      db.saveFileMindmap(file_id, mindmapJson);
    } catch (e) {
      console.error("Failed to auto-save file mindmap:", e);
    }
    res.json(mindmapJson);
  } catch (err) {
    console.error("Mindmap generation failed:", err);
    res.status(500).json({ error: err.message });
  }
});

// GET saved mindmap for document
app.get("/api/files/:id/mindmap", (req, res) => {
  const { id } = req.params;
  const mindmapJson = db.getFileMindmap(id);
  res.json({ id, mindmap_json: mindmapJson });
});

// POST save / update mindmap for document
app.post("/api/files/:id/mindmap", (req, res) => {
  const { id } = req.params;
  const { mindmap_json } = req.body;
  if (!id || !mindmap_json) {
    return res.status(400).json({ error: "Missing file ID or mindmap_json" });
  }
  const updated = db.saveFileMindmap(id, mindmap_json);
  res.json({ ok: true, file: updated });
});




// ── 5. TTS / STT Voice Endpoints ─────────────────────────────

app.post("/api/tts", async (req, res) => {
  const { text, voice } = req.body;
  const selectedVoice = voice || db.kvGet("tts_voice") || "en-US-JennyNeural";
  const azureKey = getApiKey("azure_speech_key");
  // If Azure speech key is not configured, fall back to Google Translate TTS (free, no key required)
  if (!azureKey) {
    try {
      // Helper to chunk text under 180 characters to fit Google Translate TTS limit
      const chunkText = (str, maxLength = 180) => {
        const sentences = str.match(/[^.!?。！？\n]+[.!?。！？\n]*/g) || [str];
        const resChunks = [];
        let current = "";
        for (const sentence of sentences) {
          if ((current + sentence).length > maxLength) {
            if (current) resChunks.push(current.trim());
            if (sentence.length > maxLength) {
              let temp = sentence;
              while (temp.length > maxLength) {
                let cutIdx = temp.lastIndexOf(" ", maxLength);
                if (cutIdx === -1) cutIdx = maxLength;
                resChunks.push(temp.substring(0, cutIdx).trim());
                temp = temp.substring(cutIdx).trim();
              }
              current = temp;
            } else {
              current = sentence;
            }
          } else {
            current += sentence;
          }
        }
        if (current) resChunks.push(current.trim());
        return resChunks.filter(c => c.length > 0);
      };

      const chunks = chunkText(text, 180);
      const buffers = [];
      // Auto-detect language (Bengali characters test)
      const isBengali = /[\u0980-\u09FF]/.test(text);
      const langCode = isBengali ? "bn" : "en";

      for (const chunk of chunks) {
        const googleTtsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${langCode}&client=tw-ob&q=${encodeURIComponent(chunk)}`;
        const response = await fetch(googleTtsUrl, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
          }
        });
        if (response.ok) {
          const arrayBuffer = await response.arrayBuffer();
          buffers.push(Buffer.from(arrayBuffer));
        }
      }

      if (buffers.length === 0) {
        throw new Error("No TTS chunks were successfully retrieved.");
      }

      const combinedBuffer = Buffer.concat(buffers);
      res.setHeader("Content-Type", "audio/mpeg");
      res.send(combinedBuffer);
    } catch (err) {
      console.error("Google fallback TTS failed:", err);
      res.status(500).json({ error: "Google fallback TTS failed." });
    }
    return;
  }

  // Azure Cognitive Speech API Call
  const azureUrl = `https://${config.azureSpeechRegion}.tts.speech.microsoft.com/cognitiveservices/v1`;
  const xmlBody = `<speak version='1.0' xml:lang='en-US'><voice xml:lang='en-US' name='${selectedVoice}'>${text}</voice></speak>`;

  try {
    const response = await fetch(azureUrl, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": azureKey,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-16khz-128kbitrate-mono-mp3",
        "User-Agent": "NEXUS"
      },
      body: xmlBody
    });

    if (!response.ok) throw new Error("Azure speech synthesis failed.");
    const arrayBuffer = await response.arrayBuffer();
    res.setHeader("Content-Type", "audio/mpeg");
    res.send(Buffer.from(arrayBuffer));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/transcribe", upload.single("audio"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No audio file provided." });
  const { path } = req.file;

  const groqKey = getApiKey("groq_api_key");
  // Groq Whisper API Transcription (free tier)
  if (groqKey) {
    const formData = new FormData();
    const fileBlob = new Blob([readFileSync(path)], { type: "audio/webm" });
    formData.append("file", fileBlob, "recording.webm");
    formData.append("model", "whisper-large-v3");

    try {
      const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${groqKey}`
        },
        body: formData
      });

      if (response.ok) {
        unlinkSync(path);
        const data = await response.json();
        if (data && data.text) {
          res.json({ text: data.text });
          return;
        }
      }
    } catch (err) {
      console.error("Groq Whisper transcription failed:", err);
    }
  }

  // Fallback to OpenAI Whisper API
  const openaiKey = getApiKey("openai_api_key");
  if (openaiKey) {
    const formData = new FormData();
    const fileBlob = new Blob([readFileSync(path)], { type: "audio/webm" });
    formData.append("file", fileBlob, "recording.webm");
    formData.append("model", "whisper-1");

    try {
      const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${openaiKey}`
        },
        body: formData
      });

      if (response.ok) {
        unlinkSync(path);
        const data = await response.json();
        res.json({ text: data.text });
        return;
      }
    } catch (err) {
      console.error("OpenAI Whisper transcription failed:", err);
    }
  }

  unlinkSync(path);
  res.status(500).json({ error: "Transcription engine not configured (Groq/OpenAI keys missing)." });
});

// ── 6. Health & Version Endpoints ────────────────────────────

const START_TIMESTAMP = Date.now().toString();

app.get("/api/version", (req, res) => {
  res.json({ v: START_TIMESTAMP });
});

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    model_deep: config.modelDeep,
    model_fast: config.modelFast,
    openai_configured: !!getApiKey("openai_api_key"),
    gmail_connected: !!db.kvGet("gmail_account"),
    spotify_connected: !!db.kvGet("spotify_user")
  });
});




// ── Community Feed Endpoints ─────────────────────────────────
app.get("/api/feed", (req, res) => {
  try {
    const search = req.query.search || "";
    const sort = req.query.sort || "newest";
    const posts = db.getFeedPosts(search, sort);
    res.json({ posts, totalCount: posts.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/feed/:id", (req, res) => {
  try {
    const post = db.getFeedPostById(req.params.id);
    if (!post) return res.status(404).json({ error: "Feed post not found" });
    res.json({ post });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/feed", (req, res) => {
  try {
    const { author_handle, badge, title, ai_response, post_type, attachment_name, attachment_url, mindmap_json } = req.body;
    if (!title) return res.status(400).json({ error: "Title is required" });
    const post = db.createFeedPost({
      author_handle,
      badge,
      title,
      ai_response,
      post_type,
      attachment_name,
      attachment_url,
      mindmap_json
    });
    res.json({ ok: true, post });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/feed/:id/vote", (req, res) => {
  try {
    const { dir } = req.body;
    const post = db.voteFeedPost(req.params.id, dir || "up");
    res.json({ ok: true, post });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/feed/:id", (req, res) => {
  try {
    const result = db.deleteFeedPost(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Teams Hub Endpoints ──────────────────────────────────────
app.get("/api/teams", (req, res) => {
  try {
    const teams = db.getTeams();
    res.json({ teams });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/teams", (req, res) => {
  try {
    const { name, creator_handle } = req.body;
    if (!name) return res.status(400).json({ error: "Team name is required" });
    const team = db.createTeam(name, creator_handle || "@ahcadil");
    res.json({ ok: true, team });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/teams/:id", (req, res) => {
  try {
    const team = db.getTeamById(req.params.id);
    if (!team) return res.status(404).json({ error: "Team not found" });
    const members = db.getTeamMembers(team.id);
    const posts = db.getFeedPosts("", "newest");
    res.json({ team, members, posts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/teams/:id/members", (req, res) => {
  try {
    const { handle, role } = req.body;
    if (!handle) return res.status(400).json({ error: "Member handle is required" });
    const member = db.addTeamMember(req.params.id, handle, role || "member");
    res.json({ ok: true, member });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Conversations & Multi-Thread History Endpoints ──────────
app.get("/api/conversations", (req, res) => {
  try {
    const list = db.listConversations(req.query.user_id || "local");
    res.json({ conversations: list });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/conversations/new", (req, res) => {
  try {
    const { title = "New Chat", user_id = "local" } = req.body;
    const conv = db.createConversation(title, user_id);
    res.json({ conversation: conv });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/conversations/:id/messages", (req, res) => {
  try {
    const messages = db.getConversationMessages(req.params.id);
    res.json({ messages });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch("/api/conversations/:id", (req, res) => {
  try {
    const { title } = req.body;
    if (title) db.updateConversationTitle(req.params.id, title);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/conversations/:id", (req, res) => {
  try {
    db.deleteConversation(req.params.id);
    res.json({ ok: true, deleted_id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Chat Clear & Export ─────────────────────────────────────
app.post("/api/chat/clear", (req, res) => {
  res.json(db.clearChatHistory(req.body.user_id || "local"));
});

app.get("/api/chat/export", (req, res) => {
  const messages = db.getAllMessages(req.query.user_id || "local");
  const format = req.query.format || "markdown";
  if (format === "json") {
    return res.json(messages);
  }
  let md = "# NEXUS CORE — Conversation Export\n\n";
  messages.forEach(m => {
    const time = new Date(m.ts).toLocaleString();
    md += `### ${m.role === "user" ? "👤 User" : "🤖 NEXUS CORE"} (${time})\n${m.content}\n\n---\n\n`;
  });
  res.setHeader("Content-Type", "text/markdown");
  res.setHeader("Content-Disposition", 'attachment; filename="nexus-chat-export.md"');
  res.send(md);
});

// ── System Status Endpoint ──────────────────────────────────
app.get("/api/system/status", (req, res) => {
  const provider = db.kvGet("ai_provider") || "ollama";
  const files = db.listFiles();
  let activeModel = db.kvGet("ollama_model") || "gemma4:31b-cloud";
  if (provider === "ollama") {
    activeModel = db.kvGet("ollama_model") || "gemma4:31b-cloud";
  } else if (provider === "custom") {
    activeModel = db.kvGet("custom_api_model") || "custom-model";
  }

  res.json({
    status: "online",
    provider,
    activeModel,
    openaiConnected: !!getApiKey("openai_api_key"),
    groqConnected: !!getApiKey("groq_api_key"),
    azureConnected: !!getApiKey("azure_speech_key"),
    gmailConnected: !!db.kvGet("gmail_account"),
    spotifyConnected: !!db.kvGet("spotify_user"),
    filesCount: files.length,
    uptimeSeconds: Math.floor((Date.now() - parseInt(START_TIMESTAMP)) / 1000)
  });
});

app.post("/api/settings/fetch-custom-models", async (req, res) => {
  const { custom_api_base_url, custom_api_key } = req.body;
  if (!custom_api_base_url || !custom_api_key) {
    return res.status(400).json({ error: "Custom Base URL and API Key are required." });
  }

  let endpoint = custom_api_base_url.replace(/\/+$/, "");
  const modelsUrl = endpoint.endsWith("/models") ? endpoint : `${endpoint}/models`;

  try {
    const response = await fetch(modelsUrl, {
      headers: {
        "Authorization": `Bearer ${custom_api_key}`,
        "User-Agent": "NEXUS-CORE"
      }
    });

    if (!response.ok) {
      throw new Error(`Endpoint returned status ${response.status}`);
    }

    const data = await response.json();
    if (data && Array.isArray(data.data)) {
      const models = data.data.map(m => ({
        id: m.id,
        name: m.display_name || m.id
      }));
      res.json({ ok: true, models });
    } else {
      res.json({ ok: true, models: [] });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/settings", (req, res) => {
  const { 
    openai_api_key, groq_api_key, azure_speech_key,
    ai_provider, ollama_endpoint, ollama_model, ollama_api_key,
    custom_api_base_url, custom_api_key, custom_api_model, tts_voice
  } = req.body;
  if (openai_api_key !== undefined) db.kvSet("openai_api_key", openai_api_key);
  if (groq_api_key !== undefined) db.kvSet("groq_api_key", groq_api_key);
  if (azure_speech_key !== undefined) db.kvSet("azure_speech_key", azure_speech_key);
  if (ai_provider !== undefined) db.kvSet("ai_provider", ai_provider);
  if (ollama_endpoint !== undefined) db.kvSet("ollama_endpoint", ollama_endpoint);
  if (ollama_model !== undefined) db.kvSet("ollama_model", ollama_model);
  if (ollama_api_key !== undefined) db.kvSet("ollama_api_key", ollama_api_key);
  if (custom_api_base_url !== undefined) db.kvSet("custom_api_base_url", custom_api_base_url);
  if (custom_api_key !== undefined) db.kvSet("custom_api_key", custom_api_key);
  if (custom_api_model !== undefined) db.kvSet("custom_api_model", custom_api_model);
  if (tts_voice !== undefined) db.kvSet("tts_voice", tts_voice);
  res.json({ ok: true });
});

app.get("/api/settings", (req, res) => {
  res.json({
    openai_api_key: db.kvGet("openai_api_key") || "",
    azure_speech_key: db.kvGet("azure_speech_key") || "",
    groq_api_key: db.kvGet("groq_api_key") || "",
    ai_provider: db.kvGet("ai_provider") || "ollama",
    ollama_endpoint: db.kvGet("ollama_endpoint") || "http://localhost:11434",
    ollama_model: db.kvGet("ollama_model") || "gemma4:31b-cloud",
    ollama_api_key: getApiKey("ollama_api_key") || "",
    custom_api_base_url: db.kvGet("custom_api_base_url") || "",
    custom_api_key: db.kvGet("custom_api_key") || "",
    custom_api_model: db.kvGet("custom_api_model") || "",
    tts_voice: db.kvGet("tts_voice") || "en-US-JennyNeural"
  });
});

// Start Express server
const server = app.listen(config.port, () => {
  console.log(`\n🚀 NEXUS CORE backend listening on http://localhost:${config.port}`);
  console.log(`📂 Serving frontend from web/`);
  console.log(`🗄️ Database connected: data/nexus.db\n`);

  // Run background RAG pre-indexer on server bootup
  setTimeout(() => {
    ensureAllFilesIndexed().then(() => {
      console.log("⚡ [RAG Engine] All library documents pre-indexed in SQLite vector DB.");
    }).catch(e => console.error("Startup RAG indexer error:", e));
  }, 1000);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`\n❌ ERROR: Port ${config.port} is already in use by another process.`);
    console.error(`👉 Please free port ${config.port} and try again.\n`);
    process.exit(1);
  } else {
    console.error("Server error:", err);
  }
});
