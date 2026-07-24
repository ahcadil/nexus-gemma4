import { config, getApiKey } from "./config.mjs";
import * as db from "./db.mjs";

const YT_API = "https://www.googleapis.com/youtube/v3";
const SPOTIFY_API = "https://api.spotify.com/v1";
const TOKEN_URL = "https://accounts.spotify.com/api/token";

// ── 1. YouTube Data API ──────────────────────────────────────

/**
 * Search YouTube and return the best video match.
 */
export async function searchYoutube(query) {
  const key = getApiKey("youtube_api_key");
  if (!key) {
    throw new Error("YouTube API Key not configured. Please add it to your Settings / .env file.");
  }
  const url = `${YT_API}/search?` + new URLSearchParams({
    part: "snippet",
    q: query + " music",
    type: "video",
    videoCategoryId: "10",   // Music category
    maxResults: 5,
    key: key
  });

  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`YouTube API error: ${errText}`);
  }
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

/**
 * Search for a music playlist.
 */
export async function searchYoutubePlaylist(query) {
  const key = getApiKey("youtube_api_key");
  if (!key) throw new Error("YouTube API Key not configured.");
  const url = `${YT_API}/search?` + new URLSearchParams({
    part: "snippet",
    q: query,
    type: "playlist",
    maxResults: 3,
    key: key
  });

  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  const data = await res.json();

  if (!data.items?.length) return null;
  const item = data.items[0];
  return {
    playlistId: item.id.playlistId,
    title: item.snippet.title,
    channelTitle: item.snippet.channelTitle
  };
}

// ── 2. Spotify API OAuth & Playback ──────────────────────────

export function getSpotifyAuthUrl() {
  const scopes = [
    "streaming",
    "user-read-email",
    "user-read-private",
    "user-read-playback-state",
    "user-modify-playback-state",
    "user-read-currently-playing",
    "playlist-read-private",
    "playlist-read-collaborative",
    "user-library-read"
  ].join(" ");

  return "https://accounts.spotify.com/authorize?" + new URLSearchParams({
    client_id: config.spotifyClientId,
    response_type: "code",
    redirect_uri: config.spotifyRedirectUri,
    scope: scopes
  });
}

export async function handleSpotifyCallback(code) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Authorization": "Basic " + Buffer.from(
        `${config.spotifyClientId}:${config.spotifyClientSecret}`
      ).toString("base64")
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: config.spotifyRedirectUri
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Spotify OAuth exchange failed: ${errText}`);
  }

  const tokens = await res.json();
  db.kvSet("spotify_tokens", JSON.stringify(tokens));

  const profile = await spotifyGet("/me");
  db.kvSet("spotify_user", JSON.stringify({
    display_name: profile.display_name,
    email: profile.email,
    premium: profile.product === "premium"
  }));

  return {
    ok: true,
    display_name: profile.display_name,
    premium: profile.product === "premium"
  };
}

async function refreshSpotifyToken(refreshToken) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Authorization": "Basic " + Buffer.from(
        `${config.spotifyClientId}:${config.spotifyClientSecret}`
      ).toString("base64")
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken
    })
  });

  if (!res.ok) throw new Error("Failed to refresh Spotify token.");
  return res.json();
}

async function spotifyGet(path) {
  const raw = db.kvGet("spotify_tokens");
  if (!raw) throw new Error("Spotify not connected.");
  let tokens = typeof raw === "string" ? JSON.parse(raw) : raw;

  let res = await fetch(SPOTIFY_API + path, {
    headers: { Authorization: `Bearer ${tokens.access_token}` }
  });

  if (res.status === 401) {
    const newTokens = await refreshSpotifyToken(tokens.refresh_token);
    tokens = { ...tokens, ...newTokens };
    db.kvSet("spotify_tokens", JSON.stringify(tokens));
    res = await fetch(SPOTIFY_API + path, {
      headers: { Authorization: `Bearer ${tokens.access_token}` }
    });
  }

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Spotify API GET error: ${text}`);
  }

  return res.json();
}

async function spotifyPut(path, body = null) {
  const raw = db.kvGet("spotify_tokens");
  if (!raw) throw new Error("Spotify not connected.");
  let tokens = typeof raw === "string" ? JSON.parse(raw) : raw;

  const performRequest = async (token) => {
    return fetch(SPOTIFY_API + path, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: body ? JSON.stringify(body) : undefined
    });
  };

  let res = await performRequest(tokens.access_token);

  if (res.status === 401) {
    const newTokens = await refreshSpotifyToken(tokens.refresh_token);
    tokens = { ...tokens, ...newTokens };
    db.kvSet("spotify_tokens", JSON.stringify(tokens));
    res = await performRequest(tokens.access_token);
  }

  return res;
}

async function spotifyPost(path, body = null) {
  const raw = db.kvGet("spotify_tokens");
  if (!raw) throw new Error("Spotify not connected.");
  let tokens = typeof raw === "string" ? JSON.parse(raw) : raw;

  const performRequest = async (token) => {
    return fetch(SPOTIFY_API + path, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: body ? JSON.stringify(body) : undefined
    });
  };

  let res = await performRequest(tokens.access_token);

  if (res.status === 401) {
    const newTokens = await refreshSpotifyToken(tokens.refresh_token);
    tokens = { ...tokens, ...newTokens };
    db.kvSet("spotify_tokens", JSON.stringify(tokens));
    res = await performRequest(tokens.access_token);
  }

  return res;
}

// ── Search & Playback Actions ────────────────────────────────

export async function searchSpotify(query, type = "track") {
  const data = await spotifyGet(`/search?q=${encodeURIComponent(query)}&type=${type}&limit=5`);
  return data;
}

export async function playTrack(trackUri) {
  await spotifyPut("/me/player/play", { uris: [trackUri] });
  return { ok: true, playing: trackUri };
}

export async function playPlaylist(playlistUri) {
  await spotifyPut("/me/player/play", { context_uri: playlistUri });
  return { ok: true, playing: playlistUri };
}

export async function pauseSpotify() {
  await spotifyPut("/me/player/pause");
  return { ok: true, action: "paused" };
}

export async function resumeSpotify() {
  await spotifyPut("/me/player/play");
  return { ok: true, action: "resumed" };
}

export async function nextTrack() {
  await spotifyPost("/me/player/next");
  return { ok: true, action: "next" };
}

export async function prevTrack() {
  await spotifyPost("/me/player/previous");
  return { ok: true, action: "previous" };
}

export async function setVolume(percent) {
  await spotifyPut(`/me/player/volume?volume_percent=${Math.min(100, Math.max(0, percent))}`);
  return { ok: true, volume: percent };
}

export async function getCurrentlyPlaying() {
  try {
    return await spotifyGet("/me/player/currently-playing");
  } catch {
    return null;
  }
}

export async function getUserPlaylists() {
  const data = await spotifyGet("/me/playlists?limit=20");
  return (data.items || []).map(p => ({
    name: p.name,
    id: p.id,
    uri: p.uri,
    tracks: p.tracks?.total || 0
  }));
}
