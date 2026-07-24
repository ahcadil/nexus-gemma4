import { app, BrowserWindow, globalShortcut, ipcMain, desktopCapturer, screen } from "electron";
import { spawn } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

let backendProcess = null;
let mainWindow = null;
let overlayWindow = null;

function startBackend(callback) {
  console.log("Starting backend server...");
  backendProcess = spawn("node", [resolve(here, "server.mjs")], {
    cwd: here,
    env: process.env
  });

  backendProcess.stdout.on("data", (data) => {
    const text = data.toString();
    console.log(`[Backend] ${text.trim()}`);
    if (text.includes("NEXUS CORE backend listening on http://localhost:8000")) {
      callback();
    }
  });

  backendProcess.stderr.on("data", (data) => {
    console.error(`[Backend Error] ${data.toString().trim()}`);
  });

  backendProcess.on("close", (code) => {
    console.log(`Backend process exited with code ${code}`);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    title: "NEXUS CORE",
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  mainWindow.loadURL("http://localhost:8000");

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function createOverlayWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;

  overlayWindow = new BrowserWindow({
    width: 760,
    height: 480,
    x: Math.round((width - 760) / 2),
    y: Math.round((height - 480) / 2),
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    resizable: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  overlayWindow.loadURL("http://localhost:8000/overlay.html");

  overlayWindow.on("blur", () => {
    overlayWindow.hide();
  });
}

function registerHotkeys() {
  const ret = globalShortcut.register("Alt+Space", () => {
    if (!overlayWindow) return;
    if (overlayWindow.isVisible()) {
      overlayWindow.hide();
    } else {
      overlayWindow.show();
      overlayWindow.focus();
    }
  });

  if (!ret) {
    console.warn("Alt+Space shortcut registration failed");
  } else {
    console.log("Registered Alt+Space global hotkey overlay");
  }
}

// ── IPC Handlers for Screen Capture & Overlay ──
ipcMain.handle("capture-screen", async () => {
  try {
    const sources = await desktopCapturer.getSources({
      types: ["screen"],
      thumbnailSize: { width: 1920, height: 1080 }
    });
    if (sources.length > 0) {
      return sources[0].thumbnail.toDataURL();
    }
    return null;
  } catch (err) {
    console.error("Failed to capture desktop screen:", err);
    return null;
  }
});

ipcMain.on("hide-overlay", () => {
  if (overlayWindow) overlayWindow.hide();
});

ipcMain.on("open-main-app", () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  startBackend(() => {
    createWindow();
    createOverlayWindow();
    registerHotkeys();
  });
});

app.on("window-all-closed", () => {
  if (backendProcess) {
    console.log("Killing backend server...");
    backendProcess.kill("SIGTERM");
  }
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  if (backendProcess) {
    console.log("Cleaning up backend process...");
    backendProcess.kill("SIGKILL");
  }
});

