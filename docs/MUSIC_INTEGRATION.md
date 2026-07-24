# 🎵 NEXUS CORE — YouTube Music Integration

NEXUS CORE includes an in-app YouTube Music engine that allows users to search, play, and control music streams directly via conversational voice/text commands.

---

## 🎬 YouTube Music Engine Architecture

```mermaid
flowchart LR
    U["User: 'Play lofi hip hop'"] --> LLM["GPT Engine\nsearchYoutube(query)"]
    LLM --> BE["Backend Server\nserver.mjs & lib/music.mjs"]
    BE --> YTAPI["YouTube Data API v3\nSearch Music Video"]
    YTAPI --> BE2["Return videoId & Embed Stream URL"]
    BE2 --> FE["HUD Client (app.js)\nEmbed IFrame Audio Player"]
```

---

## 📡 API Endpoint Reference (`server.mjs`)

### `GET /api/music/search`

Search YouTube for music videos and return the best audio stream match.

**Query Parameter:** `?q=lofi+hip+hop+radio`

**Response:**
```json
{
  "videoId": "jfKfPfyJRdk",
  "title": "lofi hip hop radio 📚 - beats to relax/study to",
  "channelTitle": "Lofi Girl",
  "thumbnail": "https://i.ytimg.com/vi/jfKfPfyJRdk/mqdefault.jpg",
  "streamUrl": "https://www.youtube.com/embed/jfKfPfyJRdk?autoplay=1"
}
```

---

## 🛠️ Implementation (`lib/music.mjs`)

```javascript
import { getApiKey } from "./config.mjs";

const YT_API = "https://www.googleapis.com/youtube/v3";

export async function searchYoutube(query) {
  const key = getApiKey("youtube_api_key");
  if (!key) {
    throw new Error("YouTube API Key not configured.");
  }

  const url = `${YT_API}/search?` + new URLSearchParams({
    part: "snippet",
    q: query + " music",
    type: "video",
    videoCategoryId: "10",
    maxResults: 5,
    key: key
  });

  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  const data = await res.json();

  if (!data.items?.length) return null;

  const best = data.items[0];
  return {
    videoId: best.id.videoId,
    title: best.snippet.title,
    channelTitle: best.snippet.channelTitle,
    thumbnail: best.snippet.thumbnails.medium?.url || ""
  };
}
```
