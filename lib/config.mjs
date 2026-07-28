import dotenv from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(here, "..", ".env") });

export const config = {
  port: process.env.PORT || 8000,
  aiProvider: process.env.AI_PROVIDER || "ollama",
  ollamaEndpoint: process.env.OLLAMA_ENDPOINT || "http://localhost:11434",
  ollamaModel: process.env.OLLAMA_MODEL || "gemma4:31b-cloud",
  ollamaApiKey: process.env.OLLAMA_API_KEY || "",
  openaiApiKey: process.env.OPENAI_API_KEY || "",
  modelDeep: process.env.MODEL_DEEP || "gemma4:31b-cloud",
  modelFast: process.env.MODEL_FAST || "gemma4:31b-cloud",
  maxTokens: parseInt(process.env.MAX_TOKENS || "4096", 10),

  // Google OAuth
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  googleRedirectUri: process.env.GOOGLE_REDIRECT_URI || "http://localhost:8000/api/oauth/google/callback",

  // Microsoft OAuth
  msClientId: process.env.MS_CLIENT_ID || "",
  msClientSecret: process.env.MS_CLIENT_SECRET || "",
  msRedirectUri: process.env.MS_REDIRECT_URI || "http://localhost:8000/api/oauth/microsoft/callback",
  msTenantId: process.env.MS_TENANT_ID || "common",

  // Spotify OAuth
  spotifyClientId: process.env.SPOTIFY_CLIENT_ID || "",
  spotifyClientSecret: process.env.SPOTIFY_CLIENT_SECRET || "",
  spotifyRedirectUri: process.env.SPOTIFY_REDIRECT_URI || "http://localhost:8000/api/oauth/spotify/callback",

  // Music APIs
  youtubeApiKey: process.env.YOUTUBE_API_KEY || "",

  // Voice APIs
  azureSpeechKey: process.env.AZURE_SPEECH_KEY || "",
  azureSpeechRegion: process.env.AZURE_SPEECH_REGION || "southeastasia",
  groqApiKey: process.env.GROQ_API_KEY || ""
};

import * as db from "./db.mjs";

export function getApiKey(name) {
  try {
    const val = db.kvGet(name);
    if (val) return val;
  } catch {}

  const mapping = {
    ollama_api_key: config.ollamaApiKey,
    openai_api_key: config.openaiApiKey,
    youtube_api_key: config.youtubeApiKey,
    groq_api_key: config.groqApiKey,
    azure_speech_key: config.azureSpeechKey,
  };
  return mapping[name] || "";
}
