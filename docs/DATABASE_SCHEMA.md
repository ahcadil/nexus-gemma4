# 🗄️ NEXUS CORE — Database Schema

All application state, document vector chunks, and conversation histories are stored locally inside `data/nexus.db` using Node's built-in SQLite engine (`node:sqlite` / `DatabaseSync`).

---

## 📋 SQLite Production Schema (`lib/db.mjs`)

```sql
-- ─────────────────────────────────────────────────
-- 1. CONVERSATION THREADS (Chat Threads)
-- ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS conversations (
  id         TEXT PRIMARY KEY,
  title      TEXT,
  user_id    TEXT DEFAULT 'local',
  updated_at INTEGER,
  created_at INTEGER
);
CREATE INDEX IF NOT EXISTS ix_conv_user ON conversations(user_id, updated_at);


-- ─────────────────────────────────────────────────
-- 2. CHAT MESSAGES (Conversation Memory)
-- ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS messages (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id  TEXT DEFAULT 'local',
  role     TEXT CHECK (role IN ('user', 'assistant')),
  content  TEXT,
  ts       INTEGER   -- Unix timestamp (ms)
);
CREATE INDEX IF NOT EXISTS ix_msg_user ON messages(user_id, ts);



-- ─────────────────────────────────────────────────
-- 2. UPLOADED FILES (File Metadata)
-- ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS files (
  id            TEXT PRIMARY KEY,   -- 8-char random ID
  user_id       TEXT DEFAULT 'local',
  original_name TEXT,
  file_type     TEXT,   -- "pdf" | "pptx" | "docx" | "png" | "jpg" | "webp"
  file_path     TEXT,   -- absolute path in data/uploads/
  size_bytes    INTEGER,
  page_count    INTEGER,
  mindmap_json  TEXT,   -- concept graph JSON object
  ts            INTEGER
);
CREATE INDEX IF NOT EXISTS ix_files_user ON files(user_id, ts);


-- ─────────────────────────────────────────────────
-- 3. DOCUMENT VECTOR CHUNKS (RAG Vector Database)
-- ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS doc_chunks (
  id          TEXT PRIMARY KEY,   -- chunk UUID
  file_id     TEXT,
  file_name   TEXT,
  file_type   TEXT,
  page_num    INTEGER,
  chunk_text  TEXT,
  terms_json  TEXT,   -- JSON array of token frequency pairs for TF-IDF vectorization
  ts          INTEGER
);
CREATE INDEX IF NOT EXISTS ix_chunks_file ON doc_chunks(file_id);


-- ─────────────────────────────────────────────────
-- 4. MEMORIES (Personal AI Memory Store)
-- ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS memories (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  kind    TEXT,      -- "goal" | "preference" | "note"
  content TEXT,
  ts      INTEGER
);


-- ─────────────────────────────────────────────────
-- 5. KEY-VALUE STORE (KV Configuration State)
-- ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS kv (
  k   TEXT PRIMARY KEY,
  v   TEXT,   -- JSON string
  ts  INTEGER
);


-- ─────────────────────────────────────────────────
-- 6. MUSIC FAVORITES (Audio Tracks)
-- ─────────────────────────────────────────────────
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



-- ─────────────────────────────────────────────────
-- 6. COMMUNITY FEED POSTS (Solutions & Mindmaps)
-- ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS feed_posts (
  id              TEXT PRIMARY KEY,
  author_handle   TEXT DEFAULT '@ahcadil',
  badge           TEXT DEFAULT 'NEW',
  title           TEXT,
  ai_response     TEXT,
  post_type       TEXT DEFAULT 'chat',   -- "image" | "mindmap" | "chat"
  attachment_name TEXT,
  attachment_url  TEXT,
  mindmap_json    TEXT,
  team_id         TEXT DEFAULT 'team_ahcadil',
  upvotes         INTEGER DEFAULT 0,
  downvotes       INTEGER DEFAULT 0,
  ts              INTEGER
);
CREATE INDEX IF NOT EXISTS ix_feed_ts ON feed_posts(ts);


-- ─────────────────────────────────────────────────
-- 7. TEAMS & MEMBERS (Workspace Teams)
-- ─────────────────────────────────────────────────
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
  role      TEXT DEFAULT 'creator' | 'member',
  ts        INTEGER
);
CREATE INDEX IF NOT EXISTS ix_tm_team ON team_members(team_id);
```

---

## 🛠️ Database CRUD API Reference (`lib/db.mjs`)

| Function | Purpose |
| :--- | :--- |
| `addMessage(userId, role, content)` | Insert chat message into `messages` |
| `recentMessages(userId, limit)` | Retrieve latest chat history messages |
| `saveFile(fileMeta)` | Save uploaded document record into `files` |
| `listFiles()` | List uploaded files with `vector_chunks` count and `ocr_completed` status |
| `deleteFile(id)` | Delete file record and purge associated `doc_chunks` |
| `deleteDocChunks(fileId)` | Purge vector chunks for a file |
| `deleteDocChunksByPath(filePath)` | Delete doc chunks matching exact disk path |
| `saveFileMindmap(fileId, json)` | Update mindmap JSON string for a document |
| `kvSet(key, value)` / `kvGet(key)` | Save or retrieve JSON config values |
