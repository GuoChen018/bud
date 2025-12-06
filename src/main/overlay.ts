import { BrowserWindow, screen } from 'electron';
import path from 'path';
import { getOverlayConfig } from '../shared/config';

export function createOverlayWindow(): BrowserWindow {
  const config = getOverlayConfig();
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;

  const window = new BrowserWindow({
    width: config.width,
    height: config.height,
    minWidth: 80, // Absolute minimum to prevent macOS circular shape
    minHeight: 45,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    closable: true,
    focusable: true,
    hasShadow: false,
    acceptFirstMouse: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
      webSecurity: true,
      backgroundThrottling: false,
    },
    show: false,
  });

  // Load the renderer
  // Check if dist/renderer/index.html exists - if not, use dev server
  const fs = require('fs');
  const rendererPath = path.join(__dirname, '../renderer/index.html');
  const isDev = !fs.existsSync(rendererPath);
  
  if (isDev) {
    window.loadURL('http://localhost:5173');
  } else {
    window.loadFile(rendererPath);
  }

  window.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    console.error('Failed to load window:', errorCode, errorDescription);
  });

  // Handle window close
  window.on('closed', () => {
    // Window closed, but don't quit app
  });

  return window;
}

