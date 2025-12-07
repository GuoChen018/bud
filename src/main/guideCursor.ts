import { BrowserWindow, screen, ipcMain } from 'electron';
import path from 'path';

let guideCursorWindow: BrowserWindow | null = null;
let ipcHandlersRegistered = false;

// Register IPC handlers for mouse event toggling
function registerMouseEventHandlers() {
  if (ipcHandlersRegistered) return;
  
  // When mouse enters clickable area, enable mouse events
  ipcMain.on('guide-cursor-mouse-enter', () => {
    if (guideCursorWindow && !guideCursorWindow.isDestroyed()) {
      guideCursorWindow.setIgnoreMouseEvents(false);
    }
  });
  
  // When mouse leaves clickable area, ignore mouse events again
  ipcMain.on('guide-cursor-mouse-leave', () => {
    if (guideCursorWindow && !guideCursorWindow.isDestroyed()) {
      guideCursorWindow.setIgnoreMouseEvents(true, { forward: true });
    }
  });
  
  ipcHandlersRegistered = true;
}

export interface CursorPosition {
  x: number;
  y: number;
  message: string;
}

/**
 * Creates the floating guide cursor overlay window
 */
export function createGuideCursorWindow(): BrowserWindow {
  if (guideCursorWindow && !guideCursorWindow.isDestroyed()) {
    return guideCursorWindow;
  }

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;

  // Create fullscreen transparent window so cursor can smoothly animate anywhere
  guideCursorWindow = new BrowserWindow({
    width: width,
    height: height,
    x: 0,
    y: 0,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    focusable: false, // Don't steal focus from the target app
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // Make transparent parts click-through, but forward events so we can detect hover
  guideCursorWindow.setIgnoreMouseEvents(true, { forward: true });
  
  // Register IPC handlers for mouse event toggling
  registerMouseEventHandlers();

  // Set window to be visible on all workspaces
  guideCursorWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  // Load the guide cursor UI
  // Check if dist/renderer exists - if not, use dev server
  const fs = require('fs');
  const rendererPath = path.join(__dirname, '../renderer/guide-cursor.html');
  const isDev = !fs.existsSync(rendererPath);
  
  if (isDev) {
    guideCursorWindow.loadURL('http://localhost:5173/guide-cursor.html');
  } else {
    guideCursorWindow.loadFile(rendererPath);
  }

  // Start hidden - will be shown when guidance starts
  guideCursorWindow.hide();

  guideCursorWindow.on('closed', () => {
    guideCursorWindow = null;
  });

  return guideCursorWindow;
}

/**
 * Shows the guide cursor at a specific position with a message
 */
export function showGuideCursor(position: CursorPosition): void {
  if (!guideCursorWindow || guideCursorWindow.isDestroyed()) {
    createGuideCursorWindow();
  }

  if (guideCursorWindow) {
    // Send position and message to renderer - let CSS handle the animation
    guideCursorWindow.webContents.send('update-cursor-position', {
      x: position.x,
      y: position.y,
      message: position.message,
      stepInfo: (position as any).stepInfo || ''
    });

    if (!guideCursorWindow.isVisible()) {
      guideCursorWindow.show();
    }
  }
}

/**
 * Hides the guide cursor
 */
export function hideGuideCursor(): void {
  if (guideCursorWindow && !guideCursorWindow.isDestroyed()) {
    guideCursorWindow.hide();
  }
}

/**
 * Resets the guide cursor position to center of screen
 */
export function resetGuideCursorPosition(): void {
  if (guideCursorWindow && !guideCursorWindow.isDestroyed()) {
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.workAreaSize;
    guideCursorWindow.webContents.send('update-cursor-position', {
      x: Math.round(width / 2),
      y: Math.round(height / 2),
      message: 'Preparing guidance...',
      stepInfo: ''
    });
  }
}

/**
 * Moves the guide cursor to a new position
 */
export function moveGuideCursor(position: { x: number; y: number; message?: string; stepInfo?: string }): void {
  if (guideCursorWindow && !guideCursorWindow.isDestroyed()) {
    // Send new position to renderer - CSS will animate the movement
    guideCursorWindow.webContents.send('update-cursor-position', {
      x: position.x,
      y: position.y,
      message: position.message || '',
      stepInfo: position.stepInfo || ''
    });
  }
}

/**
 * Updates the message in the guide cursor bubble
 */
export function updateGuideCursorMessage(message: string, stepInfo?: string): void {
  if (guideCursorWindow && !guideCursorWindow.isDestroyed()) {
    guideCursorWindow.webContents.send('update-cursor-message', {
      message,
      stepInfo: stepInfo || ''
    });
  }
}

/**
 * Destroys the guide cursor window
 */
export function destroyGuideCursor(): void {
  if (guideCursorWindow && !guideCursorWindow.isDestroyed()) {
    guideCursorWindow.close();
    guideCursorWindow = null;
  }
}

/**
 * Gets the guide cursor window instance
 */
export function getGuideCursorWindow(): BrowserWindow | null {
  return guideCursorWindow;
}

