import crypto from "node:crypto";
import * as db from "./db.mjs";

/**
 * Clean & tokenize text into lowercased words (alphanumeric with hyphen support).
 */
export function tokenize(text) {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\-\_]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

/**
 * Compute normalized term frequency map for vector matching.
 */
export function computeTermFreq(tokens) {
  const tf = {};
  if (!tokens.length) return tf;
  for (const token of tokens) {
    tf[token] = (tf[token] || 0) + 1;
  }
  const total = tokens.length;
  for (const k in tf) {
    tf[k] = tf[k] / total;
  }
  return tf;
}

/**
 * Calculate Cosine Similarity score between query terms, chunk terms, and file name.
 */
export function computeSimilarity(queryTokens, chunkTermsMap, chunkText, fileName = "") {
  if (!queryTokens.length || !chunkTermsMap) return 0;
  let score = 0;
  const qtf = computeTermFreq(queryTokens);
  const lowerChunk = (chunkText || "").toLowerCase();
  const lowerFileName = (fileName || "").toLowerCase();

  for (const qToken of queryTokens) {
    if (chunkTermsMap[qToken]) {
      score += (qtf[qToken] || 1) * chunkTermsMap[qToken] * 12;
    }
    // Substring bonus match in chunk text
    if (lowerChunk.includes(qToken)) {
      score += 1.0;
    }
    // File Name match bonus (e.g. H-207 matches H-207.pdf)
    if (lowerFileName && lowerFileName.includes(qToken)) {
      score += 15.0; // HUGE BONUS for matching target document name!
    }
  }

  // Exact phrase match bonus
  const queryPhrase = queryTokens.join(" ");
  if (queryPhrase.length > 3 && lowerChunk.includes(queryPhrase)) {
    score += 8.0;
  }

  return score;
}

/**
 * Split text content into overlapping chunks.
 */
export function chunkText(text, fileName, fileType, pageNum = 1, chunkSize = 600, overlap = 150) {
  if (!text || !text.trim()) return [];

  const chunks = [];
  const clean = text.trim();
  let start = 0;

  while (start < clean.length) {
    const end = Math.min(start + chunkSize, clean.length);
    let chunkSnippet = clean.substring(start, end);

    // Don't cut in the middle of a sentence if possible
    if (end < clean.length) {
      const lastPeriod = chunkSnippet.lastIndexOf(".");
      if (lastPeriod > 200) {
        chunkSnippet = chunkSnippet.substring(0, lastPeriod + 1);
      }
    }

    const tokens = tokenize(chunkSnippet);
    const terms = computeTermFreq(tokens);
    const chunkId = "chk_" + crypto.randomUUID().slice(0, 8);

    chunks.push({
      id: chunkId,
      file_name: fileName,
      file_type: fileType,
      page_num: pageNum,
      chunk_text: chunkSnippet,
      terms
    });

    start += Math.max(chunkSnippet.length - overlap, chunkSize / 2);
  }

  return chunks;
}

/**
 * Index a file's pages into SQLite doc_chunks.
 */
export function indexFileChunks(fileRecord, pages) {
  if (!fileRecord || !Array.isArray(pages)) return [];

  const allChunks = [];
  for (let i = 0; i < pages.length; i++) {
    const pageObj = pages[i];
    const pageNum = pageObj.page || (i + 1);
    const pageText = pageObj.text || pageObj.content || "";
    if (!pageText.trim()) continue;

    const pageChunks = chunkText(
      pageText,
      fileRecord.original_name,
      fileRecord.file_type,
      pageNum
    );
    allChunks.push(...pageChunks);
  }

  if (allChunks.length > 0) {
    db.saveDocChunks(fileRecord.id, allChunks);
  }

  return allChunks;
}

/**
 * Search across all document chunks stored in SQLite using hybrid RAG similarity.
 */
export function searchRAG(query, fileIds = null, topK = 5) {
  const queryTokens = tokenize(query);
  if (!queryTokens.length) return [];

  const rawChunks = db.getAllDocChunks(fileIds);
  const scoredResults = [];

  for (const raw of rawChunks) {
    let terms = {};
    try {
      terms = JSON.parse(raw.terms_json || "{}");
    } catch {
      terms = computeTermFreq(tokenize(raw.chunk_text));
    }

    const score = computeSimilarity(queryTokens, terms, raw.chunk_text, raw.file_name);
    if (score > 0) {
      scoredResults.push({
        id: raw.id,
        file_id: raw.file_id,
        file_name: raw.file_name,
        file_type: raw.file_type,
        page_num: raw.page_num,
        chunk_text: raw.chunk_text,
        score
      });
    }
  }

  // Sort descending by score
  scoredResults.sort((a, b) => b.score - a.score);
  return scoredResults.slice(0, topK);
}
