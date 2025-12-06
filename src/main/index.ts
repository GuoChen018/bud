import { app, BrowserWindow, screen, ipcMain, clipboard } from 'electron';
import { registerHotkeys } from './hotkeys';
import { createOverlayWindow } from './overlay';
import { getOverlayConfig, getLLMConfig, setLLMConfig, setOverlayConfig } from '../shared/config';
import { streamChatResponse, shouldUseWebSearch } from './llm';
import { searchWeb, formatSearchResultsForLLM } from './web-search';
import { captureScreenRegion } from './screen-capture';
import { ChatMessage } from '../shared/types';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { guidanceOrchestrator } from './guidanceOrchestrator';
import { createGuideCursorWindow } from './guideCursor';
import { initVisionDetection, cleanupVisionDetection } from './visionDetection';

// Handle EPIPE errors at process level to prevent crashes
process.stdout.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EPIPE') return; // Ignore EPIPE
});
process.stderr.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EPIPE') return; // Ignore EPIPE
});

// Safe logging that won't crash on EPIPE errors
function safeLog(...args: any[]) {
  try {
    console.log(...args);
  } catch (err: any) {
    if (err?.code !== 'EPIPE') {
      // Only log non-EPIPE errors (if we can)
    }
  }
}

let overlayWindow: BrowserWindow | null = null;
let isFollowingCursor = false;
let cursorFollowInterval: NodeJS.Timeout | null = null;
let isInCaptureMode = false;
let justExitedCaptureMode = false; // Flag to prevent cursor following immediately after capture
let screenshotWatchInterval: NodeJS.Timeout | null = null;
let lastScreenshotTime = 0; // Track last screenshot we've seen

app.whenReady().then(async () => {
  setupIPC();
  
  // Initialize vision detection (OCR)
  await initVisionDetection();
  
  // Register global hotkeys
  registerHotkeys(() => {
    // Check if window is destroyed or doesn't exist
    if (!overlayWindow || overlayWindow.isDestroyed()) {
      overlayWindow = createOverlayWindow();
      setupWindowCloseHandler(overlayWindow);
      // Clear all flags when opening fresh
      justExitedCaptureMode = false;
      isInCaptureMode = false;
      
      showOverlayAtCursor(overlayWindow);
      // Don't start cursor following - window stays at bottom right
    } else if (overlayWindow.isVisible()) {
      stopFollowingCursor();
      overlayWindow.hide();
    } else {
      // Clear all flags when reopening
      justExitedCaptureMode = false;
      isInCaptureMode = false;
      
      showOverlayAtCursor(overlayWindow);
      // Don't start cursor following - window stays at bottom right
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      overlayWindow = createOverlayWindow();
    }
  });
  
  // TEST: Register IPC handler AGAIN after app is ready to ensure it's registered
  ipcMain.on('enter-capture-mode', () => {
    safeLog('🎯🎯🎯 ENTER CAPTURE MODE IPC RECEIVED (DUPLICATE HANDLER)!');
    // This will be handled by setupIPC, but this confirms IPC is working
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', async () => {
  await cleanupVisionDetection();
});

function setupWindowCloseHandler(window: BrowserWindow) {
  // Prevent window from being destroyed when closed - just hide it
  window.on('close', (event) => {
    event.preventDefault();
    stopFollowingCursor();
    window.hide();
  });
}

// Constants for consistent sizing and positioning
const SCREEN_EDGE_PADDING = 20; // Padding from screen edges
const RESIZE_THRESHOLD = 10; // Minimum pixel difference to trigger resize (unified)

function positionWindowAtBottomRight(window: BrowserWindow, width: number, height: number) {
  const display = screen.getPrimaryDisplay();
  
  // Validate display bounds haven't changed significantly (e.g., resolution change)
  const currentRightEdge = display.bounds.x + display.bounds.width - SCREEN_EDGE_PADDING;
  const currentBottomEdge = display.bounds.y + display.bounds.height - SCREEN_EDGE_PADDING;
  
  // Store the fixed bottom-right corner position ONCE - never recalculate once set
  // Only set if BOTH are missing (undefined) - this prevents recalculation
  // But recalculate if display bounds changed significantly (e.g., resolution change)
  if ((window as any).fixedRightEdge === undefined || 
      (window as any).fixedBottomEdge === undefined ||
      Math.abs((window as any).fixedRightEdge - currentRightEdge) > 50 ||
      Math.abs((window as any).fixedBottomEdge - currentBottomEdge) > 50) {
    (window as any).fixedRightEdge = currentRightEdge;
    (window as any).fixedBottomEdge = currentBottomEdge;
    safeLog('📍 Fixed bottom-right corner set to:', (window as any).fixedRightEdge, (window as any).fixedBottomEdge);
  }

  // ALWAYS calculate top-left from the fixed bottom-right corner
  // This keeps the bottom-right corner in the same place, window grows upward
  const x = (window as any).fixedRightEdge - width;
  const y = (window as any).fixedBottomEdge - height;
  
  window.setBounds({
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height)
  }, false);
  
  safeLog('📍 Positioned window at:', Math.round(x), Math.round(y), 'size:', Math.round(width), Math.round(height));
}

function startFollowingCursor() {
  if (!overlayWindow || isInCaptureMode || justExitedCaptureMode) return;
  
  // Stop any existing following first
  if (isFollowingCursor) {
    stopFollowingCursor();
  }
  
  isFollowingCursor = true;
  let lastX = -1;
  let lastY = -1;
  let frameCount = 0;
  
  const followCursor = () => {
    if (!isFollowingCursor || isInCaptureMode || justExitedCaptureMode) {
      stopFollowingCursor();
      return;
    }
    
    if (!overlayWindow || overlayWindow.isDestroyed() || !overlayWindow.isVisible()) {
      stopFollowingCursor();
      return;
    }
    
    const cursorPosition = screen.getCursorScreenPoint();
    const newX = Math.round(cursorPosition.x + 4);
    const newY = Math.round(cursorPosition.y + 4);
    
    // Update position immediately if changed - no throttling
    if (newX !== lastX || newY !== lastY) {
      (overlayWindow as any).initialX = newX;
      overlayWindow.setPosition(newX, newY, false);
      lastX = newX;
      lastY = newY;
    }
    
    // Check for fullscreen every 60 frames (~1 second at 60fps)
    frameCount++;
    if (frameCount >= 60) {
      frameCount = 0;
      try {
        const bounds = overlayWindow.getBounds();
        const display = screen.getPrimaryDisplay();
        if (bounds.width >= display.bounds.width * 0.95 && bounds.height >= display.bounds.height * 0.95) {
          stopFollowingCursor();
          isInCaptureMode = true;
        }
      } catch (e) {
        // Ignore
      }
    }
  };
  
  // Use 10ms interval for responsive following (~100fps)
  cursorFollowInterval = setInterval(followCursor, 10);
}

function stopFollowingCursor() {
  isFollowingCursor = false;
  if (cursorFollowInterval) {
    clearInterval(cursorFollowInterval);
    cursorFollowInterval = null;
  }
  // Don't set isInCaptureMode here - that should only be set when actually entering capture mode
}

function getScreenshotLocation(): string {
  try {
    const { execSync } = require('child_process');
    const location = execSync('defaults read com.apple.screencapture location 2>/dev/null || echo "Desktop"', { encoding: 'utf-8' }).trim();
    
    if (location === 'Desktop' || location === '') {
      return path.join(os.homedir(), 'Desktop');
    } else if (path.isAbsolute(location)) {
      return location;
    } else {
      // Relative path, resolve from home directory
      return path.join(os.homedir(), location);
    }
  } catch (error) {
    safeLog('⚠️ Could not read screenshot location preference, defaulting to Desktop');
    return path.join(os.homedir(), 'Desktop');
  }
}

function startWatchingScreenshots(window: BrowserWindow) {
  // Stop any existing watch
  stopWatchingScreenshots();
  
  // lastScreenshotTime is already set when window opens (to current time)
  // We only update it when we detect NEW screenshots
  
  // Poll for new screenshots every 200ms while window is open
  screenshotWatchInterval = setInterval(async () => {
    if (!window || window.isDestroyed() || !window.isVisible()) {
      stopWatchingScreenshots();
      return;
    }
    
    try {
      const now = Date.now();
      const locations = [
        getScreenshotLocation(),
        path.join(os.homedir(), 'Desktop'),
        path.join(os.homedir(), 'Documents'),
        path.join(os.homedir(), 'Downloads'),
      ];
      const uniqueLocations = [...new Set(locations)];
      
      // Check all locations for new screenshots
      for (const locationPath of uniqueLocations) {
        try {
          if (!fs.existsSync(locationPath)) continue;
          const files = fs.readdirSync(locationPath);
          
          for (const file of files) {
            const ext = path.extname(file).toLowerCase();
            if (ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.heic') {
              const filePath = path.join(locationPath, file);
              try {
                const stats = fs.statSync(filePath);
                const age = now - stats.mtimeMs;
                
                // If screenshot is very recent (within 2 seconds) and newer than last seen
                if (age < 2000 && stats.mtimeMs > lastScreenshotTime) {
                  lastScreenshotTime = stats.mtimeMs;
                  
                  // Check if file is readable and complete
                  if (stats.size >= 1024) {
                    const imageBuffer = fs.readFileSync(filePath);
                    const base64 = imageBuffer.toString('base64');
                    safeLog(`📸 New screenshot detected: ${file} - sending to renderer`);
                    window.webContents.send('new-screenshot-detected', base64);
                    return; // Found one, stop checking
                  }
                }
              } catch (e) {
                // File might be locked, skip it
              }
            }
          }
        } catch (e) {
          // Ignore errors
        }
      }
    } catch (error) {
      // Ignore errors
    }
  }, 200); // Check every 200ms
}

function stopWatchingScreenshots() {
  if (screenshotWatchInterval) {
    clearInterval(screenshotWatchInterval);
    screenshotWatchInterval = null;
  }
}

function showOverlayAtCursor(window: BrowserWindow) {
  // Set lastScreenshotTime FIRST, before showing window
  // This ensures we only detect NEW screenshots taken after window opens
  lastScreenshotTime = Date.now();
  safeLog(`⏰ Set lastScreenshotTime to: ${lastScreenshotTime} (${new Date(lastScreenshotTime).toISOString()})`);
  
  // Use correct initial size with fixed width approach
  // Fixed width: 300px (user requested)
  // Initial height: 21px (single line) + 16px (wrapper padding) + 40px (container padding) + 10px buffer = 87px
  const initialWidth = 300; // Fixed width: 300px
  const initialHeight = 87; // Single line: 21 + 16 + 40 + 10
  
  // Position window at bottom right BEFORE showing with correct initial size
  positionWindowAtBottomRight(window, initialWidth, initialHeight);
  safeLog('🪟 Showing window with initial bounds:', window.getBounds());
  
  // Show and set focus
  window.show();
  window.focus();
  
  // Ensure window is on top and visible
  window.setAlwaysOnTop(true);
  window.moveTop();
  window.setVisibleOnAllWorkspaces(true);
  
  // Ensure mouse events are NOT ignored (so user can interact with window)
  window.setIgnoreMouseEvents(false);
  
  // Start watching for new screenshots
  startWatchingScreenshots(window);
  
  // Notify renderer that window is shown (so it can check for screenshots)
  // The renderer will send a resize-window IPC with the correct size, which will position it correctly
  setTimeout(() => {
    if (!window.isDestroyed()) {
      window.webContents.focus();
      window.focus();
      window.webContents.send('window-shown');
    }
  }, 50);
}

function setupIPC() {
  // TEST: Simple IPC handler to verify IPC works
  ipcMain.on('test-ipc', () => {
    safeLog('✅✅✅ TEST IPC RECEIVED - IPC IS WORKING!');
  });
  
  // Config IPC handlers
  ipcMain.handle('get-llm-config', () => getLLMConfig());
  ipcMain.handle('set-llm-config', (_, config) => setLLMConfig(config));
  ipcMain.handle('get-overlay-config', () => getOverlayConfig());
  ipcMain.handle('set-overlay-config', (_, config) => setOverlayConfig(config));

  // Screen capture IPC handler
  ipcMain.handle('capture-screen-region', async (_, region) => {
    return await captureScreenRegion(region);
  });

  // Helper function to check multiple locations for recent screenshots
  async function getRecentDesktopScreenshot(): Promise<string | null> {
    try {
      const now = Date.now();
      const maxAge = 5000; // 5 seconds - recent screenshots
      
      // Check multiple locations: system preference, Desktop, Documents, Downloads
      const locations = [
        getScreenshotLocation(),
        path.join(os.homedir(), 'Desktop'),
        path.join(os.homedir(), 'Documents'),
        path.join(os.homedir(), 'Downloads'),
      ];
      
      // Remove duplicates
      const uniqueLocations = [...new Set(locations)];
      
      const allImageFiles: Array<{ file: string; filePath: string; mtime: number; location: string }> = [];
      
      for (const locationPath of uniqueLocations) {
        try {
          if (!fs.existsSync(locationPath)) {
            continue;
          }
          
          const files = fs.readdirSync(locationPath);
          
          // Filter for image files and get their stats
          const imageFiles = files
            .filter(file => {
              const ext = path.extname(file).toLowerCase();
              return ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.heic';
            })
            .map(file => {
              const filePath = path.join(locationPath, file);
              try {
                const stats = fs.statSync(filePath);
                return { file, filePath, mtime: stats.mtimeMs, location: locationPath };
              } catch (e) {
                return null;
              }
            })
            .filter((item): item is { file: string; filePath: string; mtime: number; location: string } => item !== null)
            .filter(item => {
              const age = now - item.mtime;
              const isNew = item.mtime > lastScreenshotTime;
              if (!isNew) {
                safeLog(`⏭️ Skipping old screenshot: ${item.file} (${Math.round(age/1000)}s old, lastSeen=${Math.round((now - lastScreenshotTime)/1000)}s ago)`);
              }
              return age < maxAge && isNew; // Only screenshots newer than last seen
            });
          
          allImageFiles.push(...imageFiles);
        } catch (error) {
          // Ignore errors for this location
        }
      }
      
      if (allImageFiles.length === 0) {
        return null;
      }
      
      // Sort by modification time, most recent first
      allImageFiles.sort((a, b) => b.mtime - a.mtime);
      const mostRecent = allImageFiles[0];
      
      try {
        const stats = fs.statSync(mostRecent.filePath);
        // Screenshots should be at least 1KB
        if (stats.size < 1024) {
          return null; // File incomplete
        }
        
        const imageBuffer = fs.readFileSync(mostRecent.filePath);
        safeLog(`✅ Found screenshot: ${mostRecent.file} (${imageBuffer.length} bytes)`);
        // Update last seen time so watcher doesn't re-detect it
        lastScreenshotTime = Math.max(lastScreenshotTime, mostRecent.mtime);
        return imageBuffer.toString('base64');
      } catch (error) {
        return null;
      }
    } catch (error) {
      safeLog('❌ Error checking for screenshots:', error);
      return null;
    }
  }

  // Check clipboard first (instant for Cmd+Shift+Control+4), then files (Cmd+Shift+4)
  ipcMain.handle('get-clipboard-image', async () => {
    try {
      // Only check clipboard if window was opened VERY recently (within 1 second)
      // This prevents old clipboard images from showing up, but still allows Cmd+Shift+Control+4
      const timeSinceWindowOpened = Date.now() - lastScreenshotTime;
      const windowJustOpened = timeSinceWindowOpened < 1000; // 1 second only
      
      safeLog(`⏰ Clipboard check: timeSinceWindowOpened=${timeSinceWindowOpened}ms, lastScreenshotTime=${lastScreenshotTime}, windowJustOpened=${windowJustOpened}`);
      
      if (windowJustOpened) {
        // Check clipboard FIRST (instant for Cmd+Shift+Control+4)
        safeLog('📋 Checking clipboard first (window opened very recently)...');
        const clipboardImage = clipboard.readImage();
        if (!clipboardImage.isEmpty()) {
          const pngBuffer = clipboardImage.toPNG();
          const base64 = pngBuffer.toString('base64');
          safeLog('✅ Found clipboard image (INSTANT)');
          return base64;
        } else {
          safeLog('📋 Clipboard is empty');
        }
      } else {
        safeLog(`⏭️ Skipping clipboard check (window opened ${Math.round(timeSinceWindowOpened/1000)}s ago, might be old image)`);
      }
      
      // Fallback: Check for screenshot files (Cmd+Shift+4)
      // Only check files if lastScreenshotTime is set (window was opened)
      if (lastScreenshotTime === 0) {
        safeLog('⏭️ Skipping file check - lastScreenshotTime not set yet');
        return null;
      }
      
      safeLog('📁 Clipboard empty, checking for recent screenshot files...');
      
      // Check immediately first (file might already be written)
      let fileImage = await getRecentDesktopScreenshot();
      if (fileImage) {
        safeLog('✅ Found screenshot file immediately');
        return fileImage;
      }
      
      // File might still be writing - retry quickly (macOS writes fast)
      safeLog('⏳ File not found yet, retrying quickly...');
      for (let i = 0; i < 5; i++) {
        await new Promise(resolve => setTimeout(resolve, 100)); // 100ms between retries
        fileImage = await getRecentDesktopScreenshot();
        if (fileImage) {
          safeLog(`✅ Found screenshot file after ${(i + 1) * 100}ms`);
          return fileImage;
        }
      }
      
      safeLog('❌ No screenshot found after retries');
      return null;
    } catch (error) {
      safeLog('❌ Error checking for screenshot:', error);
      return null;
    }
  });

  // Check web search IPC handler
  ipcMain.handle('check-web-search', async (_, message: string) => {
    return await shouldUseWebSearch(message);
  });

  // Chat IPC handler
  ipcMain.handle('send-message', async (_, message: string, imageBase64?: string) => {
    try {
      const config = getLLMConfig();
      
      const messages: ChatMessage[] = [
        {
          id: Date.now().toString(),
          role: 'user',
          content: message,
          image: imageBase64,
          timestamp: Date.now(),
        },
      ];

      // Check if web search is needed
      let searchContext = '';
      if (await shouldUseWebSearch(message)) {
        try {
          const searchResults = await searchWeb(message);
          searchContext = formatSearchResultsForLLM(searchResults);
        } catch (searchError) {
          // Continue without search results
        }
      }

      // Add search context to message if available
      if (searchContext) {
        messages[0].content = message + searchContext;
      }

      // Stream response
      const response: string[] = [];
      for await (const chunk of streamChatResponse(messages, imageBase64)) {
        response.push(chunk);
      }

      return response.join('');
    } catch (error) {
      throw error;
    }
  });

  // Window control
  ipcMain.on('close-overlay', () => {
    if (overlayWindow) {
      stopFollowingCursor(); // Stop cursor following when closing
      stopWatchingScreenshots(); // Stop watching for screenshots
      // Reset all flags when closing
      isInCaptureMode = false;
      justExitedCaptureMode = false;
      // Reset positioning flag so it repositions next time
      (overlayWindow as any).isPositioned = false;
      // Don't reset lastScreenshotTime - keep it so old screenshots stay filtered
      // It will be updated to current time when window reopens
      
      // Stop guidance if active
      guidanceOrchestrator.stopGuidance();
      
      overlayWindow.hide();
    }
  });

  // Window resize
  ipcMain.on('resize-window', (_, width: number, height: number, maintainLeft?: boolean) => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      
      // If maintainLeft is false, allow setting x/y freely (for fullscreen)
      if (maintainLeft === false) {
        safeLog('🎯 GOING FULLSCREEN - stopping cursor follow');
        // CRITICAL: Stop cursor following FIRST and set flag BEFORE anything else
        isInCaptureMode = true;
        stopFollowingCursor();
        safeLog('✅ Cursor follow stopped, isInCaptureMode:', isInCaptureMode);
        
        // Set bounds first
        const targetBounds = {
          x: 0,
          y: 0,
          width: Math.round(width),
          height: Math.round(height)
        };
        safeLog('📐 Setting bounds to:', targetBounds);
        
        overlayWindow.setBounds(targetBounds);
        
        // THEN set background to transparent (order matters on macOS)
        overlayWindow.setBackgroundColor('#00000000'); // Fully transparent
        overlayWindow.setOpacity(1.0);
        
        const actualBounds = overlayWindow.getBounds();
        safeLog('✅ Actual bounds after setBounds:', actualBounds);
        
        // CRITICAL: Ensure window captures mouse events
        overlayWindow.setIgnoreMouseEvents(false);
        overlayWindow.setAlwaysOnTop(true, 'screen-saver', 1);
        overlayWindow.setVisibleOnAllWorkspaces(true);
        overlayWindow.focus();
        overlayWindow.moveTop();
        
        // Force transparency again after a short delay
        setTimeout(() => {
          if (overlayWindow && !overlayWindow.isDestroyed()) {
            overlayWindow.setBackgroundColor('#00000000');
            overlayWindow.webContents.focus();
            overlayWindow.focus();
            const finalBounds = overlayWindow.getBounds();
            safeLog('🎬 FINAL bounds:', finalBounds);
          }
        }, 50);
      } else {
        // Check if size actually changed significantly before repositioning
        // Use smaller thresholds to match renderer for smoother resizing
        const currentBounds = overlayWindow.getBounds();
        const widthDiff = Math.abs(currentBounds.width - width);
        const heightDiff = Math.abs(currentBounds.height - height);
        
        // Since width is fixed, only check height changes
        // Use smaller threshold for smoother resizing
        if (heightDiff >= 3) {
          positionWindowAtBottomRight(overlayWindow, width, height);
        }
      }
    }
  });

  // Handle capture mode
  ipcMain.on('enter-capture-mode', () => {
    safeLog('🎯🎯🎯 ENTER CAPTURE MODE IPC RECEIVED!');
    safeLog('🎯 ENTER CAPTURE MODE CALLED');
    if (!overlayWindow) {
      safeLog('❌ No overlay window!');
      return;
    }
    
    safeLog('✅ Overlay window exists, stopping cursor follow...');
    // CRITICAL: Stop cursor following FIRST and set flag IMMEDIATELY
    isInCaptureMode = true;
    stopFollowingCursor();
    safeLog('✅ Cursor follow stopped, isInCaptureMode:', isInCaptureMode);
    
    // Store current bounds for restoration
    const bounds = overlayWindow.getBounds();
    (overlayWindow as any).preCaptureSize = bounds;
    safeLog('📏 Current bounds:', bounds);
    
    // Make fullscreen IMMEDIATELY (no setTimeout delay)
    const display = screen.getPrimaryDisplay();
    const { width, height } = display.bounds;
    safeLog('🖥️  Setting fullscreen to:', width, 'x', height);
    
    // Set bounds first
    overlayWindow.setBounds({
      x: 0,
      y: 0,
      width,
      height,
    });
    
    // Set background to transparent - use rgba format which works better on macOS
    overlayWindow.setBackgroundColor('rgba(0, 0, 0, 0)');
    overlayWindow.setOpacity(1.0);
    
    const actualBounds = overlayWindow.getBounds();
    safeLog('✅ Actual bounds after setBounds:', actualBounds);
    
    // CRITICAL: Ensure window captures mouse events
    overlayWindow.setIgnoreMouseEvents(false);
    overlayWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    overlayWindow.setVisibleOnAllWorkspaces(true);
    overlayWindow.focus();
    overlayWindow.moveTop();
    
    // Force transparency again after a short delay (macOS sometimes resets it)
    setTimeout(() => {
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.setBackgroundColor('rgba(0, 0, 0, 0)');
        overlayWindow.webContents.focus();
        overlayWindow.focus();
        const finalBounds = overlayWindow.getBounds();
        safeLog('🎬 FINAL bounds:', finalBounds);
      }
    }, 50);
  });

  ipcMain.on('exit-capture-mode', () => {
    if (!overlayWindow) return;
    
    // Clear capture mode flag FIRST
    isInCaptureMode = false;
    justExitedCaptureMode = true; // Set flag to prevent cursor following
    
    // Restore transparency
    overlayWindow.setBackgroundColor('rgba(0, 0, 0, 0)');
    overlayWindow.setOpacity(1.0);
    
    // Restore to pre-capture size if available, otherwise use current bounds
    // This prevents positioning with fullscreen dimensions
    const preCaptureSize = (overlayWindow as any).preCaptureSize;
    const restoreWidth = preCaptureSize ? preCaptureSize.width : overlayWindow.getBounds().width;
    const restoreHeight = preCaptureSize ? preCaptureSize.height : overlayWindow.getBounds().height;
    
    safeLog('🔄 Exiting capture mode, restoring size:', restoreWidth, 'x', restoreHeight);
    
    // Position at bottom right IMMEDIATELY with correct size
    // This prevents the window from appearing at wrong position
    positionWindowAtBottomRight(overlayWindow, restoreWidth, restoreHeight);
    
    // Clear the stored pre-capture size
    delete (overlayWindow as any).preCaptureSize;
    
    // Wait for renderer to resize if needed, then reposition to ensure it's correct
    setTimeout(() => {
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        const newBounds = overlayWindow.getBounds();
        justExitedCaptureMode = false; // Clear flag after resize settles
        // Reposition in case renderer changed the size
        positionWindowAtBottomRight(overlayWindow, newBounds.width, newBounds.height);
      }
    }, 100); // Shorter delay - just enough for renderer to update
  });

  // Guidance Mode IPC handlers
  ipcMain.handle('start-guidance', async (_, userQuestion: string, aiResponse: string) => {
    try {
      // Collapse the chat window to show task name
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        // Extract a short task name from the question
        const taskName = userQuestion.length > 40 
          ? userQuestion.substring(0, 37) + '...' 
          : userQuestion;
        
        overlayWindow.webContents.send('collapse-window', taskName);
        console.log(`📊 Chat window collapsed to task bar: "${taskName}"`);
        
        // Wait for collapse animation
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      
      // Create guide cursor window if it doesn't exist
      createGuideCursorWindow();
      
      // Start guidance (will detect app and show guide cursor)
      await guidanceOrchestrator.startGuidance(userQuestion, aiResponse);
      
      // Forward guidance events to renderer
      guidanceOrchestrator.on('step-started', (data) => {
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('guidance-step-started', data);
        }
      });
      
      guidanceOrchestrator.on('step-completed', (data) => {
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('guidance-step-completed', data);
        }
      });
      
      guidanceOrchestrator.on('guidance-completed', (data) => {
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('guidance-completed', data);
        }
      });
      
      guidanceOrchestrator.on('guidance-error', (error) => {
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('guidance-error', error);
        }
      });
      
      return { success: true };
    } catch (error: any) {
      safeLog('Error starting guidance:', error);
      return { success: false, error: error.message };
    }
  });
  
  ipcMain.on('stop-guidance', () => {
    guidanceOrchestrator.stopGuidance();
    // Restore the chat window when guidance stops
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send('restore-window');
      safeLog('💬 Chat window restored after guidance stopped');
    }
  });
  
  ipcMain.on('pause-guidance', () => {
    guidanceOrchestrator.pauseGuidance();
  });
  
  ipcMain.on('resume-guidance', () => {
    guidanceOrchestrator.resumeGuidance();
  });
  
  ipcMain.on('skip-step', () => {
    guidanceOrchestrator.skipStep();
  });
  
  ipcMain.handle('get-guidance-state', () => {
    return guidanceOrchestrator.getState();
  });

  // Window collapse/restore for screenshots
  ipcMain.handle('collapse-for-screenshot', async (event, taskName: string) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window) {
      const [width, height] = window.getSize();
      // Store original size
      (window as any).preCollapseSize = { width, height };
      // Collapse to 40px height
      window.setSize(width, 40);
      // Notify renderer to show collapsed UI
      window.webContents.send('set-collapsed-task', taskName);
      safeLog(`📦 Window collapsed to task bar: "${taskName}"`);
    }
  });

  ipcMain.handle('restore-after-screenshot', async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window) {
      const preCollapseSize = (window as any).preCollapseSize;
      if (preCollapseSize) {
        // Restore original size
        window.setSize(preCollapseSize.width, preCollapseSize.height);
        // Clean up stored size
        delete (window as any).preCollapseSize;
      }
      // Notify renderer to restore normal UI
      window.webContents.send('restore-from-collapse');
      safeLog('📦 Window restored from task bar');
    }
  });
}

