# 🛠️ NEXUS CORE — Setup & Installation Guide

---

## ✅ System Prerequisites

| Requirement | Supported Version | Details |
| :--- | :--- | :--- |
| **Node.js** | v20.0.0+ / v22+ | Required for ESM & SQLite engine |
| **npm** | v10+ | Standard package manager |
| **OS** | Windows 10/11, macOS, Linux | Cross-platform Electron & Node |

---

## 📦 Step 1: Install Dependencies

```bash
# 1. Open terminal in the project directory
cd agent

# 2. Install dependencies (Express, Electron, Tesseract.js, pdf-parse, mammoth, etc.)
npm install
```

---

## 🔐 Step 2: Environment Configuration (`.env`)

Create or update `.env` in the root directory:

```bash
# Copy template configuration
cp .env.example .env
```

### `.env` File Reference
```env
PORT=8000
OPENAI_API_KEY=sk-your-openai-api-key-here
MODEL_DEEP=gpt-4o
MODEL_FAST=gpt-4o-mini
```

---

## 🚀 Step 3: Run Development Environment

```bash
# Starts Node Express server + Web HUD Client + Electron Desktop Window
npm run dev
```

Open your browser at `http://localhost:8000` or use the launched Electron desktop window!
