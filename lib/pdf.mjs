import pdfParse from "pdf-parse";
import { readFileSync } from "node:fs";
import { pdfConverter } from "pdf-image-converter";
import { createWorker } from "tesseract.js";
import * as db from "./db.mjs";

/**
 * Helper to safely initialize Tesseract OCR worker with eng+ben primary and eng fallback.
 * Utilizes local traineddata files in project root for fast, offline OCR.
 */
export async function getOcrWorker() {
  try {
    return await createWorker("eng+ben", 1, { langPath: ".", cachePath: "." });
  } catch (err1) {
    console.warn("[OCR Engine] eng+ben initialization failed, falling back to eng:", err1.message);
    try {
      return await createWorker("eng", 1, { langPath: ".", cachePath: "." });
    } catch (err2) {
      console.error("[OCR Engine] Failed to initialize Tesseract worker:", err2.message);
      return null;
    }
  }
}

/**
 * Extract text from specific pages of a PDF.
 * Pages are 1-indexed (page 1 = first page).
 */
export async function readPdfPages(filePath, startPage = 1, endPage = null) {
  // Check if SQLite DB already has OCR text indexed for this PDF!
  try {
    const cached = db.getDocChunksByPath(filePath);
    if (cached && cached.length > 0) {
      const pageMap = new Map();
      for (const c of cached) {
        if (!pageMap.has(c.page_num)) pageMap.set(c.page_num, []);
        pageMap.get(c.page_num).push(c.chunk_text);
      }
      const totalPages = Math.max(...cached.map(c => c.page_num), 1);
      const end = endPage ? Math.min(endPage, totalPages) : totalPages;
      const pages = [];
      for (let pNum = startPage; pNum <= end; pNum++) {
        const textParts = pageMap.get(pNum) || [];
        pages.push({ page: pNum, text: textParts.join("\n") || "No text available." });
      }
      return {
        filePath,
        totalPages,
        requestedPages: { start: startPage, end },
        pages
      };
    }
  } catch (err) {
    // proceed to raw PDF read if DB check fails
  }

  const buffer = readFileSync(filePath);

  // First pass: get total page count
  const meta = await pdfParse(buffer, { max: 1 });
  const totalPages = meta.numpages;

  const end = endPage ? Math.min(endPage, totalPages) : totalPages;
  const pages = [];
  let worker = null;

  try {
    // Extract each page individually using custom pagerender
    for (let pageNum = startPage; pageNum <= end; pageNum++) {
      const result = await pdfParse(buffer, {
        max: pageNum,
        pagerender: (pageData) => {
          // Only capture text for the current page
          return pageData.getTextContent().then((content) => {
            return content.items.map((item) => item.str).join(" ");
          });
        }
      });

      // result.text is cumulative — diff to get just this page
      const prevResult = pageNum > 1
        ? await pdfParse(buffer, {
            max: pageNum - 1,
            pagerender: (pageData) => {
              return pageData.getTextContent().then((content) => {
                return content.items.map((item) => item.str).join(" ");
              });
            }
          })
        : { text: "" };

      let pageText = result.text
        .slice(prevResult.text.length)
        .trim();

      const rawCleanLen = pageText.replace(/\s+/g, "").length;
      // If page text is short (< 250 chars) or contains scanned images with headers
      if (rawCleanLen < 250) {
        console.log(`[PDF Reader] Page ${pageNum} text density is low (${rawCleanLen} chars). Running OCR on page image content...`);
        try {
          if (!worker) {
            worker = await getOcrWorker();
          }
          if (worker) {
            const converted = await pdfConverter.convertPage(buffer, pageNum, { format: "png", scale: 2 });
            if (converted && converted.buffer) {
              const ocrResult = await worker.recognize(converted.buffer);
              if (ocrResult && ocrResult.data && ocrResult.data.text) {
                const ocrText = ocrResult.data.text.trim();
                console.log(`[PDF Reader] Page ${pageNum} OCR completed. Extracted ${ocrText.length} characters.`);
                if (ocrText.length > 10) {
                  if (rawCleanLen > 0) {
                    pageText = `${pageText}\n\n[OCR Image Text]:\n${ocrText}`;
                  } else {
                    pageText = ocrText;
                  }
                }
              }
            }
          }
        } catch (ocrError) {
          console.error(`OCR failed for page ${pageNum}:`, ocrError);
        }
      }

      pages.push({ page: pageNum, text: pageText });
    }
  } finally {
    if (worker) {
      await worker.terminate();
    }
  }

  return {
    filePath,
    totalPages,
    requestedPages: { start: startPage, end },
    pages
  };
}

/**
 * Get PDF metadata (title, author, page count) without reading content.
 */
export async function getPdfMeta(filePath) {
  const buffer = readFileSync(filePath);
  const result = await pdfParse(buffer, { max: 1 });
  return {
    totalPages: result.numpages,
    info: result.info,
    metadata: result.metadata
  };
}

/**
 * Search for a keyword across all pages — returns matching page numbers + snippets.
 */
export async function searchPdf(filePath, query) {
  const result = await readPdfPages(filePath, 1);
  const lq = query.toLowerCase();
  return result.pages
    .filter(p => p.text.toLowerCase().includes(lq))
    .map(p => ({
      page: p.page,
      snippet: p.text.slice(
        Math.max(0, p.text.toLowerCase().indexOf(lq) - 80),
        p.text.toLowerCase().indexOf(lq) + 200
      )
    }));
}

/**
 * Extract text from PNG/JPG image file using Tesseract OCR with automatic Vision AI fallback for handwriting & math.
 */
export async function readImageFile(filePath) {
  let worker = null;
  let text = "";
  try {
    const buffer = readFileSync(filePath);
    worker = await getOcrWorker();
    if (worker) {
      const ocrResult = await worker.recognize(buffer);
      text = ocrResult?.data?.text?.trim() || "";
    }
  } catch (err) {
    console.error("Image Tesseract OCR failed:", err);
  } finally {
    if (worker) {
      await worker.terminate();
    }
  }

  // Calculate clean text length excluding common watermark/logo words (like CamScanner)
  const cleanLen = text.replace(/camscanner|rupa|\s+/gi, "").length;

  // If Tesseract extracted low density text (< 40 chars) — e.g. handwritten notes or math formulas
  if (cleanLen < 40) {
    console.log(`[Image Reader] Low OCR text density detected (${cleanLen} chars). Invoking Vision AI Transcriber for handwriting/math...`);
    try {
      const buffer = readFileSync(filePath);
      const visionText = await llm.transcribeImageWithVision(buffer);
      if (visionText && visionText.length > 15) {
        console.log(`[Image Reader] Vision AI successfully transcribed ${visionText.length} characters of handwritten text & math!`);
        text = visionText;
      }
    } catch (visionErr) {
      console.error("[Image Reader] Vision AI transcription failed:", visionErr.message);
    }
  }

  return {
    filePath,
    totalPages: 1,
    pages: [{ page: 1, text }]
  };
}

/**
 * Fast single-pass full-spectrum text extractor for large 100+ to 500+ page PDFs.
 * Samples pages uniformly across the full document range in sub-second time.
 */
export async function extractPdfSpectrum(filePath, maxSampledPages = 60, onProgress = null, checkCancelled = null) {
  const buffer = readFileSync(filePath);
  const pageTexts = new Map();

  // Fast single-pass extraction of all pages
  let currentCounter = 0;
  const meta = await pdfParse(buffer, {
    pagerender: (pageData) => {
      currentCounter++;
      const pageNum = pageData.pageNumber || (pageData.pageIndex !== undefined ? pageData.pageIndex + 1 : currentCounter);
      return pageData.getTextContent().then((content) => {
        const text = content.items ? content.items.map((item) => item.str).join(" ").trim() : "";
        pageTexts.set(pageNum, text);
        return text;
      });
    }
  });

  const totalPages = meta.numpages || pageTexts.size || 1;
  let failedOcrPages = 0;
  let completedOcrPages = 0;

  if (onProgress) {
    onProgress({
      completed: 0,
      total: totalPages,
      failed: 0,
      stage: 'parsing',
      status: `Parsed ${totalPages} pages. Checking text & OCR...`
    });
  }

  // Fallback for 100% scanned PDFs (where native pdfParse returns no text layer)
  const totalExtractedLen = Array.from(pageTexts.values()).join("").replace(/\s+/g, "").length;
  if (pageTexts.size === 0 || totalExtractedLen < 100) {
    console.log(`[extractPdfSpectrum] Pure scanned PDF detected (${totalPages} pages). Running Smart Full-Spectrum OCR...`);
    const selectedPageNums = new Set();
    for (let p = 1; p <= Math.min(5, totalPages); p++) selectedPageNums.add(p);
    
    const maxOcrPages = 35;
    const step = Math.max(1, Math.floor(totalPages / maxOcrPages));
    for (let p = 6; p <= totalPages; p += step) selectedPageNums.add(p);
    selectedPageNums.add(totalPages);

    const sortedNums = Array.from(selectedPageNums).sort((a, b) => a - b);
    const ocrPages = [];
    let worker = null;

    try {
      worker = await getOcrWorker();
      for (const pNum of sortedNums) {
        if (checkCancelled && checkCancelled()) {
          console.log(`[extractPdfSpectrum] OCR task cancelled by signal at page ${pNum}.`);
          throw new Error("OCR_CANCELLED");
        }
        try {
          const converted = await pdfConverter.convertPage(buffer, pNum, { format: "png", scale: 2 });
          if (converted && converted.buffer) {
            const ocrResult = await worker.recognize(converted.buffer);
            let ocrText = ocrResult?.data?.text?.trim() || "";
            const cleanLen = ocrText.replace(/camscanner|rupa|\s+/gi, "").length;
            if (cleanLen < 40) {
              try {
                const visionText = await llm.transcribeImageWithVision(converted.buffer);
                if (visionText && visionText.length > 15) {
                  console.log(`[PDF Spectrum] Vision AI transcribed ${visionText.length} chars of handwriting/math for page ${pNum}.`);
                  ocrText = visionText;
                }
              } catch (vErr) {}
            }
            if (ocrText) {
              ocrPages.push(`[Page ${pNum} of ${totalPages}]:\n${ocrText.slice(0, 1500)}`);
              completedOcrPages++;
            } else {
              failedOcrPages++;
            }
          } else {
            failedOcrPages++;
          }
        } catch (e) {
          failedOcrPages++;
          console.error(`OCR failed for page ${pNum}:`, e);
        }

        if (onProgress) {
          const currentProgressPages = Math.min(totalPages, Math.round(( (completedOcrPages + failedOcrPages) / sortedNums.length ) * totalPages));
          onProgress({
            completed: currentProgressPages,
            total: totalPages,
            failed: failedOcrPages,
            stage: 'ocr',
            status: `OCR Scanning Page ${currentProgressPages} of ${totalPages}`
          });
        }
      }
    } finally {
      if (worker) await worker.terminate();
    }

    return {
      totalPages,
      sampledCount: ocrPages.length,
      failedCount: failedOcrPages,
      fullText: `SCANNED DOCUMENT FULL SPECTRUM (${totalPages} total pages, OCR sampled across entire document from start to end):\n\n` + ocrPages.join("\n\n")
    };
  }

  if (totalPages <= 40) {
    // Return all pages for smaller documents
    const pages = [];
    for (let p = 1; p <= totalPages; p++) {
      const txt = pageTexts.get(p) || "";
      if (txt) pages.push({ page: p, text: txt });
    }
    return {
      totalPages,
      sampledCount: pages.length,
      fullText: pages.map(p => `[Page ${p.page} of ${totalPages}]:\n${p.text}`).join("\n\n")
    };
  }

  // Smart Uniform Sampling Algorithm for 50+ to 500+ pages
  const selectedPageNums = new Set();
  
  // 1. Always include introductory pages 1-5 (Table of Contents / Overview)
  for (let p = 1; p <= Math.min(5, totalPages); p++) {
    selectedPageNums.add(p);
  }

  // 2. Uniformly sample pages across the full document spectrum
  const step = Math.max(1, Math.floor(totalPages / maxSampledPages));
  for (let p = 6; p <= totalPages; p += step) {
    selectedPageNums.add(p);
  }

  // 3. Always include the final conclusion page
  selectedPageNums.add(totalPages);

  const sortedPageNums = Array.from(selectedPageNums).sort((a, b) => a - b);
  const sampledPages = [];
  let worker = null;

  try {
    for (const pNum of sortedPageNums) {
      if (checkCancelled && checkCancelled()) {
        console.log(`[extractPdfSpectrum] OCR task cancelled by signal at page ${pNum}.`);
        throw new Error("OCR_CANCELLED");
      }
      let rawTxt = pageTexts.get(pNum) || "";
      const cleanLen = rawTxt.replace(/\s+/g, "").length;
      // If page text is short (< 250 chars) or contains scanned images with headers, run OCR
      if (cleanLen < 250) {
        try {
          if (!worker) {
            worker = await getOcrWorker();
          }
          if (worker) {
            const converted = await pdfConverter.convertPage(buffer, pNum, { format: "png", scale: 2 });
            if (converted && converted.buffer) {
              const ocrResult = await worker.recognize(converted.buffer);
              if (ocrResult && ocrResult.data && ocrResult.data.text) {
                const ocrText = ocrResult.data.text.trim();
                if (ocrText.length > 10) {
                  if (cleanLen > 0) {
                    rawTxt = `${rawTxt}\n\n[OCR Image Text]:\n${ocrText}`;
                  } else {
                    rawTxt = ocrText;
                  }
                }
              }
            }
          }
        } catch (ocrErr) {
          console.error(`[OCR Fallback] Page ${pNum} OCR failed:`, ocrErr);
        }
      }

      const cleanTxt = rawTxt.slice(0, 1200);
      if (cleanTxt) {
        sampledPages.push({ page: pNum, text: cleanTxt });
      }

      completedOcrPages++;
      if (onProgress) {
        const currentProgressPages = Math.min(totalPages, Math.round((completedOcrPages / sortedPageNums.length) * totalPages));
        onProgress({
          completed: currentProgressPages,
          total: totalPages,
          failed: 0,
          stage: 'ocr',
          status: `OCR Scanning Page ${currentProgressPages} of ${totalPages}`
        });
      }
    }
  } finally {
    if (worker) {
      await worker.terminate();
    }
  }

  const fullText = `DOCUMENT FULL SPECTRUM (${totalPages} total pages, sampled ${sampledPages.length} key pages across entire document):\n\n` +
    sampledPages.map(p => `[Page ${p.page} of ${totalPages}]:\n${p.text}`).join("\n\n");

  return {
    totalPages,
    sampledCount: sampledPages.length,
    fullText
  };
}
