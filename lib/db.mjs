import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const FILE = resolve(here, "..", "data", "nexus.db");

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS conversations (
  id         TEXT PRIMARY KEY,
  title      TEXT,
  user_id    TEXT DEFAULT 'local',
  updated_at INTEGER,
  created_at INTEGER
);
CREATE INDEX IF NOT EXISTS ix_conv_user ON conversations(user_id, updated_at);

CREATE TABLE IF NOT EXISTS messages (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id  TEXT DEFAULT 'local',
  role     TEXT CHECK (role IN ('user', 'assistant')),
  content  TEXT,
  ts       INTEGER
);
CREATE INDEX IF NOT EXISTS ix_msg_user ON messages(user_id, ts);

CREATE TABLE IF NOT EXISTS memories (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  kind    TEXT,      -- "goal" | "preference" | "note"
  content TEXT,
  ts      INTEGER
);

CREATE TABLE IF NOT EXISTS files (
  id            TEXT PRIMARY KEY,
  user_id       TEXT DEFAULT 'local',
  original_name TEXT,
  file_type     TEXT,   -- "pdf" | "pptx" | "docx"
  file_path     TEXT,
  size_bytes    INTEGER,
  page_count    INTEGER,
  mindmap_json  TEXT,
  ts            INTEGER
);
CREATE INDEX IF NOT EXISTS ix_files_user ON files(user_id, ts);

CREATE TABLE IF NOT EXISTS doc_chunks (
  id          TEXT PRIMARY KEY,
  file_id     TEXT,
  file_name   TEXT,
  file_type   TEXT,
  page_num    INTEGER,
  chunk_text  TEXT,
  terms_json  TEXT,
  ts          INTEGER
);
CREATE INDEX IF NOT EXISTS ix_chunks_file ON doc_chunks(file_id);

CREATE TABLE IF NOT EXISTS kv (
  k   TEXT PRIMARY KEY,
  v   TEXT,   -- JSON string
  ts  INTEGER
);

CREATE TABLE IF NOT EXISTS music_favorites (
  id         TEXT PRIMARY KEY,
  title      TEXT,
  artist     TEXT DEFAULT '',
  source     TEXT DEFAULT 'youtube',
  source_id  TEXT DEFAULT '',
  thumbnail  TEXT DEFAULT '',
  ts         INTEGER
);
CREATE INDEX IF NOT EXISTS ix_music_ts ON music_favorites(ts);

CREATE TABLE IF NOT EXISTS feed_posts (
  id              TEXT PRIMARY KEY,
  author_handle   TEXT DEFAULT '@ahcadil',
  badge           TEXT DEFAULT 'NEW',
  title           TEXT,
  ai_response     TEXT,
  post_type       TEXT DEFAULT 'chat',
  attachment_name TEXT,
  attachment_url  TEXT,
  mindmap_json    TEXT,
  team_id         TEXT DEFAULT 'team_ahcadil',
  upvotes         INTEGER DEFAULT 0,
  downvotes       INTEGER DEFAULT 0,
  ts              INTEGER
);
CREATE INDEX IF NOT EXISTS ix_feed_ts ON feed_posts(ts);

CREATE TABLE IF NOT EXISTS teams (
  id             TEXT PRIMARY KEY,
  name           TEXT,
  creator_handle TEXT DEFAULT '@ahcadil',
  ts             INTEGER
);

CREATE TABLE IF NOT EXISTS team_members (
  id        TEXT PRIMARY KEY,
  team_id   TEXT,
  handle    TEXT,
  role      TEXT DEFAULT 'member',
  ts        INTEGER
);
CREATE INDEX IF NOT EXISTS ix_tm_team ON team_members(team_id);
`;

let _db = null;
export function getDb() {
  if (_db) return _db;
  try {
    mkdirSync(dirname(FILE), { recursive: true });
    _db = new DatabaseSync(FILE);
    _db.exec(SCHEMA_SQL);
    migrateFilesTable(_db);
    seedFeedPosts(_db);
    seedTeams(_db);
  } catch (err) {
    console.error("Failed to initialize database:", err);
    throw err;
  }
  return _db;
}

function migrateFilesTable(db) {
  try {
    const cols = db.prepare("PRAGMA table_info(files)").all().map(c => c.name);
    if (!cols.includes("mindmap_json")) {
      db.exec("ALTER TABLE files ADD COLUMN mindmap_json TEXT");
    }
  } catch (e) {
    console.error("Migration files table error:", e);
  }

  // Ensure music_favorites table exists for older databases
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS music_favorites (
      id         TEXT PRIMARY KEY,
      title      TEXT,
      artist     TEXT DEFAULT '',
      source     TEXT DEFAULT 'youtube',
      source_id  TEXT DEFAULT '',
      thumbnail  TEXT DEFAULT '',
      ts         INTEGER
    )`);
    db.exec("CREATE INDEX IF NOT EXISTS ix_music_ts ON music_favorites(ts)");
  } catch (e) {
    // Table already exists — ignore
  }
}

function seedFeedPosts(db) {
  try {
    const columns = db.prepare("PRAGMA table_info(feed_posts)").all().map(c => c.name);
    if (!columns.includes("author_handle")) {
      db.exec("DROP TABLE IF EXISTS feed_posts");
      db.exec(`
        CREATE TABLE IF NOT EXISTS feed_posts (
          id              TEXT PRIMARY KEY,
          author_handle   TEXT DEFAULT '@ahcadil',
          badge           TEXT DEFAULT 'NEW',
          title           TEXT,
          ai_response     TEXT,
          post_type       TEXT DEFAULT 'chat',
          attachment_name TEXT,
          attachment_url  TEXT,
          mindmap_json    TEXT,
          upvotes         INTEGER DEFAULT 0,
          downvotes       INTEGER DEFAULT 0,
          ts              INTEGER
        );
        CREATE INDEX IF NOT EXISTS ix_feed_ts ON feed_posts(ts);
      `);
    }

    const row = db.prepare("SELECT COUNT(*) as count FROM feed_posts").get();
    if (row && row.count === 0) {
      const stmt = db.prepare(`
        INSERT INTO feed_posts(id, author_handle, badge, title, ai_response, post_type, attachment_name, attachment_url, mindmap_json, upvotes, downvotes, ts)
        VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      stmt.run(
        "feed_sample_1",
        "@ahcadil",
        "NEW",
        "what is show the img ?",
        "Based on the analysis of the DSE Top 10 Stocks historical chart (2024-2026):\n\n1. **Trend Analysis**: Daily OHLC data shows consistent bullish momentum across major market caps.\n2. **Key Performers**: Companies like GP, BATBC, and SQURPHARMA demonstrate stable trading volumes.\n3. **Recommendation**: Strong support zone detected around the 200-day moving average.",
        "image",
        "DSE Top 10 Stocks Historical Data",
        "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?q=80&w=800&auto=format&fit=crop",
        "",
        0,
        0,
        Date.now() - 86400000 * 2
      );

      stmt.run(
        "feed_sample_2",
        "@ahcadil",
        "MINDMAP",
        "AI Agent Architecture & Concept Graph",
        "### Mindmap Overview\nThis interactive concept graph outlines the structural framework of NEXUS Core, detailing the multi-agent execution loop, local memory persistence, PDF OCR parsers, and custom LLM SSE stream integration.",
        "mindmap",
        "Agent Architecture Concept Graph",
        "",
        JSON.stringify({
          title: "AI Agent Architecture",
          root: {
            id: "root",
            label: "NEXUS Core Agent",
            type: "root",
            description: "Central AI Orchestrator with Tool Calling Engine",
            children: [
              {
                id: "c1",
                label: "LLM Streaming",
                type: "concept",
                description: "SSE Event-Stream chunk parser & Tool loop controller",
                citation: "lib/llm.mjs",
                children: [
                  { id: "c1-1", label: "OpenAI Compatible", type: "detail", description: "Direct REST stream reader", citation: "v1/chat/completions" },
                  { id: "c1-2", label: "Ollama Local", type: "detail", description: "Local Ollama server proxy", citation: "localhost:11434" }
                ]
              },
              {
                id: "c2",
                label: "Knowledge & Storage",
                type: "concept",
                description: "SQLite Database & Local Vector Memory",
                citation: "lib/db.mjs",
                children: [
                  { id: "c2-1", label: "Community Feed", type: "detail", description: "Shared solutions & Mindmap posts", citation: "feed_posts table" }
                ]
              }
            ]
          }
        }),
        5,
        0,
        Date.now() - 86400000
      );
    }
  } catch (e) {
    console.error("Failed to seed feed posts:", e);
  }
}

function seedTeams(db) {
  try {
    const row = db.prepare("SELECT COUNT(*) as count FROM teams").get();
    if (row && row.count === 0) {
      db.prepare(`
        INSERT INTO teams(id, name, creator_handle, ts)
        VALUES('team_ahcadil', 'ahcadil', '@ahcadil', ?)
      `).run(Date.now() - 86400000 * 5);

      const stmtMem = db.prepare(`
        INSERT INTO team_members(id, team_id, handle, role, ts)
        VALUES(?, ?, ?, ?, ?)
      `);
      stmtMem.run("mem_1", "team_ahcadil", "@ahcadil", "creator", Date.now() - 86400000 * 5);
      stmtMem.run("mem_2", "team_ahcadil", "@mimchy", "member", Date.now() - 86400000 * 3);
      stmtMem.run("mem_3", "team_ahcadil", "@cyberdev", "member", Date.now() - 86400000 * 1);
    }
  } catch (e) {
    console.error("Failed to seed teams:", e);
  }
}

// Ensure database is initialized immediately when module is imported
getDb();

// ── Conversations & Multi-Thread History ─────────────────
export function createConversation(title = "New Chat", userId = "local", customId = null) {
  const db = getDb();
  const id = customId || "conv_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  const now = Date.now();
  db.prepare(`
    INSERT INTO conversations(id, title, user_id, updated_at, created_at)
    VALUES(?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title, updated_at=excluded.updated_at
  `).run(id, title.slice(0, 100), userId, now, now);
  return { id, title, user_id: userId, updated_at: now, created_at: now };
}

export function listConversations(userId = "local") {
  const db = getDb();
  return db.prepare("SELECT * FROM conversations WHERE user_id=? ORDER BY updated_at DESC LIMIT 60").all(userId);
}

export function getConversationMessages(conversationId) {
  const db = getDb();
  return db.prepare("SELECT id, user_id, role, content, ts FROM messages WHERE user_id=? ORDER BY ts ASC").all(conversationId);
}

export function updateConversationTitle(id, title) {
  const db = getDb();
  db.prepare("UPDATE conversations SET title=?, updated_at=? WHERE id=?").run(title.slice(0, 100), Date.now(), id);
}

export function touchConversation(id) {
  const db = getDb();
  db.prepare("UPDATE conversations SET updated_at=? WHERE id=?").run(Date.now(), id);
}

export function deleteConversation(id) {
  const db = getDb();
  db.prepare("DELETE FROM conversations WHERE id=?").run(id);
  db.prepare("DELETE FROM messages WHERE user_id=?").run(id);
  return { ok: true };
}

// ── Messages (chat history) ──────────────────────────────
export function addMessage(userId, role, content) {
  const db = getDb();
  db.prepare("INSERT INTO messages(user_id, role, content, ts) VALUES(?, ?, ?, ?)")
    .run(userId, role, content.slice(0, 32000), Date.now());
  touchConversation(userId);
}

export function recentMessages(userId, limit = 20) {
  const db = getDb();
  const rows = db.prepare("SELECT role, content FROM messages WHERE user_id=? ORDER BY ts DESC LIMIT ?")
    .all(userId, limit);
  return rows.reverse(); // oldest first
}

// ── KV Store ─────────────────────────────────────────────
export function kvSet(key, value) {
  const db = getDb();
  const valStr = typeof value === "string" ? value : JSON.stringify(value);
  db.prepare(`
    INSERT INTO kv(k, v, ts) VALUES(?, ?, ?)
    ON CONFLICT(k) DO UPDATE SET v=excluded.v, ts=excluded.ts
  `).run(key, valStr, Date.now());
}

export function kvGet(key) {
  const db = getDb();
  const row = db.prepare("SELECT v FROM kv WHERE k=?").get(key);
  if (!row || !row.v) return null;
  try {
    return JSON.parse(row.v);
  } catch {
    return row.v;
  }
}

export function kvDelete(key) {
  const db = getDb();
  db.prepare("DELETE FROM kv WHERE k=?").run(key);
}

// ── Uploaded Files ────────────────────────────────────────
export function saveFile({ id, originalName, fileType, filePath, sizeBytes, pageCount }) {
  const db = getDb();
  db.prepare(`
    INSERT INTO files(id, original_name, file_type, file_path, size_bytes, page_count, ts)
    VALUES(?, ?, ?, ?, ?, ?, ?)
  `).run(id, originalName, fileType, filePath, sizeBytes, pageCount || null, Date.now());
  // Return snake_case row (matching DB columns) so rag.indexFileChunks can use original_name, file_type etc.
  return getFile(id);
}

export function getFile(id) {
  const db = getDb();
  const file = db.prepare("SELECT * FROM files WHERE id=?").get(id);
  return file || null;
}

export function saveFileMindmap(fileId, mindmapJson) {
  const db = getDb();
  const jsonStr = typeof mindmapJson === "object" ? JSON.stringify(mindmapJson) : mindmapJson;
  db.prepare("UPDATE files SET mindmap_json=? WHERE id=?").run(jsonStr, fileId);
  return getFile(fileId);
}

export function getFileMindmap(fileId) {
  const db = getDb();
  const file = db.prepare("SELECT mindmap_json FROM files WHERE id=?").get(fileId);
  return file?.mindmap_json || null;
}

export function listFiles() {
  const db = getDb();
  const files = db.prepare("SELECT id, original_name, file_type, file_path, page_count, size_bytes, mindmap_json, ts FROM files ORDER BY ts DESC LIMIT 50").all();
  return files.map(f => {
    try {
      const row = db.prepare("SELECT COUNT(*) as cnt FROM doc_chunks WHERE file_id=?").get(f.id);
      const chunkCount = row ? row.cnt : 0;
      return {
        ...f,
        vector_chunks: chunkCount,
        ocr_completed: chunkCount > 0 || f.page_count !== null
      };
    } catch {
      return { ...f, vector_chunks: 0, ocr_completed: true };
    }
  });
}

export function deleteFile(id) {
  const db = getDb();
  db.prepare("DELETE FROM files WHERE id=?").run(id);
  db.prepare("DELETE FROM doc_chunks WHERE file_id=?").run(id);
  return { ok: true };
}

export function deleteDocChunks(fileId) {
  const db = getDb();
  db.prepare("DELETE FROM doc_chunks WHERE file_id=?").run(fileId);
  return { ok: true };
}

export function deleteDocChunksByPath(filePath) {
  const db = getDb();
  const file = db.prepare("SELECT id FROM files WHERE file_path=?").get(filePath);
  if (file) {
    db.prepare("DELETE FROM doc_chunks WHERE file_id=?").run(file.id);
  }
  return { ok: true };
}

export function getDocChunksByPath(filePath) {
  const db = getDb();
  const file = db.prepare("SELECT id FROM files WHERE file_path=?").get(filePath);
  if (!file) return [];
  return db.prepare("SELECT page_num, chunk_text FROM doc_chunks WHERE file_id=? ORDER BY page_num ASC").all(file.id);
}

// ── Memories ──────────────────────────────────────────────
export function remember(kind, content) {
  const db = getDb();
  db.prepare("INSERT INTO memories(kind, content, ts) VALUES(?, ?, ?)")
    .run(kind || "note", content.slice(0, 2000), Date.now());
  return { ok: true };
}

export function recall(query, limit = 10) {
  const db = getDb();
  if (query) {
    return db.prepare("SELECT * FROM memories WHERE content LIKE ? ORDER BY ts DESC LIMIT ?")
      .all(`%${query}%`, limit);
  }
  return db.prepare("SELECT * FROM memories ORDER BY ts DESC LIMIT ?").all(limit);
}

// ── Music Favorites ─────────────────────────────────────────
export function getMusicFavorites() {
  const db = getDb();
  return db.prepare("SELECT * FROM music_favorites ORDER BY ts DESC").all();
}

export function addMusicFavorite({ id, title, artist, source, source_id, thumbnail }) {
  const db = getDb();
  const favId = id || "fav_" + Date.now();
  db.prepare(`
    INSERT INTO music_favorites(id, title, artist, source, source_id, thumbnail, ts)
    VALUES(?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title, artist=excluded.artist, thumbnail=excluded.thumbnail, ts=excluded.ts
  `).run(favId, title, artist || "", source || "youtube", source_id || "", thumbnail || "", Date.now());
  return { id: favId, title, artist, source, source_id, thumbnail };
}

export function deleteMusicFavorite(id) {
  const db = getDb();
  db.prepare("DELETE FROM music_favorites WHERE id=?").run(id);
  return { ok: true };
}

// ── Chat Clear & Export ─────────────────────────────────────
export function clearChatHistory(userId = "local") {
  const db = getDb();
  db.prepare("DELETE FROM messages WHERE user_id=?").run(userId);
  db.prepare("DELETE FROM conversations WHERE user_id=?").run(userId);
  return { ok: true, cleared: userId };
}

export function getAllMessages(userId = "local") {
  const db = getDb();
  return db.prepare("SELECT role, content, ts FROM messages WHERE user_id=? ORDER BY ts ASC").all(userId);
}

// ── Feed Posts ──────────────────────────────────────────────
export function getFeedPosts(search = "", sort = "newest") {
  const db = getDb();
  let sql = "SELECT * FROM feed_posts";
  const params = [];

  if (search && search.trim()) {
    const q = `%${search.trim().toLowerCase()}%`;
    sql += " WHERE (LOWER(title) LIKE ? OR LOWER(author_handle) LIKE ? OR LOWER(ai_response) LIKE ? OR LOWER(post_type) LIKE ?)";
    params.push(q, q, q, q);
  }

  if (sort === "top") {
    sql += " ORDER BY (upvotes - downvotes) DESC, ts DESC";
  } else {
    sql += " ORDER BY ts DESC";
  }

  return db.prepare(sql).all(...params);
}

export function getFeedPostById(id) {
  const db = getDb();
  return db.prepare("SELECT * FROM feed_posts WHERE id=?").get(id);
}

export function createFeedPost({ author_handle, badge, title, ai_response, post_type, attachment_name, attachment_url, mindmap_json }) {
  const db = getDb();
  const postId = "feed_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  db.prepare(`
    INSERT INTO feed_posts(id, author_handle, badge, title, ai_response, post_type, attachment_name, attachment_url, mindmap_json, upvotes, downvotes, ts)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    postId,
    author_handle || "@ahcadil",
    badge || "NEW",
    title || "Community Shared Solution",
    ai_response || "",
    post_type || "chat",
    attachment_name || "",
    attachment_url || "",
    mindmap_json || "",
    0,
    0,
    Date.now()
  );
  return getFeedPostById(postId);
}

export function voteFeedPost(id, dir = "up") {
  const db = getDb();
  if (dir === "up") {
    db.prepare("UPDATE feed_posts SET upvotes = upvotes + 1 WHERE id=?").run(id);
  } else {
    db.prepare("UPDATE feed_posts SET downvotes = downvotes + 1 WHERE id=?").run(id);
  }
  return getFeedPostById(id);
}

export function deleteFeedPost(id) {
  const db = getDb();
  db.prepare("DELETE FROM feed_posts WHERE id=?").run(id);
  return { ok: true };
}

// ── Teams Hub ───────────────────────────────────────────────
export function getTeams() {
  const db = getDb();
  return db.prepare("SELECT * FROM teams ORDER BY ts ASC").all();
}

export function getTeamById(teamId) {
  const db = getDb();
  return db.prepare("SELECT * FROM teams WHERE id=?").get(teamId);
}

export function createTeam(name, creatorHandle = "@ahcadil") {
  const db = getDb();
  const teamId = "team_" + name.toLowerCase().replace(/[^a-z0-9]/g, "_") + "_" + Math.random().toString(36).slice(2, 6);
  db.prepare(`
    INSERT INTO teams(id, name, creator_handle, ts)
    VALUES(?, ?, ?, ?)
  `).run(teamId, name, creatorHandle, Date.now());

  db.prepare(`
    INSERT INTO team_members(id, team_id, handle, role, ts)
    VALUES(?, ?, ?, ?, ?)
  `).run("mem_" + Date.now(), teamId, creatorHandle, "creator", Date.now());

  return getTeamById(teamId);
}

export function getTeamMembers(teamId) {
  const db = getDb();
  return db.prepare("SELECT * FROM team_members WHERE team_id=? ORDER BY ts ASC").all(teamId);
}

export function addTeamMember(teamId, handle, role = "member") {
  const db = getDb();
  const cleanHandle = handle.startsWith("@") ? handle : `@${handle}`;
  const memId = "mem_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  
  const existing = db.prepare("SELECT * FROM team_members WHERE team_id=? AND LOWER(handle)=LOWER(?)").get(teamId, cleanHandle);
  if (existing) return existing;

  db.prepare(`
    INSERT INTO team_members(id, team_id, handle, role, ts)
    VALUES(?, ?, ?, ?, ?)
  `).run(memId, teamId, cleanHandle, role, Date.now());

  return { id: memId, team_id: teamId, handle: cleanHandle, role };
}

// ── RAG Document Chunks ────────────────────────────────────
export function saveDocChunks(fileId, chunks) {
  const db = getDb();
  const deleteStmt = db.prepare("DELETE FROM doc_chunks WHERE file_id=?");
  deleteStmt.run(fileId);

  const insertStmt = db.prepare(`
    INSERT INTO doc_chunks(id, file_id, file_name, file_type, page_num, chunk_text, terms_json, ts)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const c of chunks) {
    insertStmt.run(
      c.id,
      fileId,
      c.file_name || "",
      c.file_type || "",
      c.page_num || 1,
      c.chunk_text,
      JSON.stringify(c.terms || {}),
      Date.now()
    );
  }
}

export function getDocChunksByFile(fileId) {
  const db = getDb();
  return db.prepare("SELECT * FROM doc_chunks WHERE file_id=? ORDER BY page_num ASC").all(fileId);
}

export function getDocChunks(fileId) {
  return getDocChunksByFile(fileId);
}

export function getAllDocChunks(fileIds = null) {
  const db = getDb();
  if (Array.isArray(fileIds) && fileIds.length > 0) {
    const placeholders = fileIds.map(() => "?").join(",");
    return db.prepare(`SELECT * FROM doc_chunks WHERE file_id IN (${placeholders}) ORDER BY file_id, page_num`).all(...fileIds);
  }
  return db.prepare("SELECT * FROM doc_chunks ORDER BY file_id, page_num").all();
}

