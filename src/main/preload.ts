import { contextBridge, ipcRenderer } from 'electron';

export interface ElectronAPI {
  sendMessage: (message: string, image?: string) => Promise<string>;
  checkWebSearch: (message: string) => Promise<boolean>;
  getLLMConfig: () => Promise<any>;
  setLLMConfig: (config: any) => Promise<void>;
  getOverlayConfig: () => Promise<any>;
  setOverlayConfig: (config: any) => Promise<void>;
  captureScreenRegion: (region: any) => Promise<string>;
  getClipboardImage: () => Promise<string | null>;
  closeWindow: () => void;
  resizeWindow: (width: number, height: number, maintainLeft?: boolean) => void;
  enterCaptureMode: () => void;
  exitCaptureMode: () => void;
  onWindowShown: (callback: () => void) => () => void;
  onNewScreenshotDetected: (callback: (imageBase64: string) => void) => () => void;
  // Guide cursor API
  onUpdateCursorMessage?: (callback: (event: any, message: string) => void) => () => void;
  onUpdateCursorPosition?: (callback: (event: any, data: { x: number; y: number; message: string; stepInfo?: string }) => void) => () => void;
  startGuidance?: (userQuestion: string, aiResponse: string) => Promise<{ success: boolean; error?: string }>;
  stopGuidance?: () => void;
  pauseGuidance?: () => void;
  resumeGuidance?: () => void;
  skipStep?: () => void;
  getGuidanceState?: () => Promise<any>;
  // Guide cursor mouse events (for click-through)
  guideCursorMouseEnter?: () => void;
  guideCursorMouseLeave?: () => void;
  // Window collapse for screenshots
  collapseForScreenshot?: (taskName: string) => Promise<void>;
  restoreAfterScreenshot?: () => Promise<void>;
  onCollapseForScreenshot?: (callback: (event: any, taskName: string) => void) => () => void;
  onRestoreAfterScreenshot?: (callback: () => void) => () => void;
  // Window collapse for guidance mode
  onCollapseWindow?: (callback: (event: any, taskName: string) => void) => () => void;
  onRestoreWindow?: (callback: () => void) => () => void;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

contextBridge.exposeInMainWorld('electronAPI', {
  // Chat API
  sendMessage: (message: string, image?: string) =>
    ipcRenderer.invoke('send-message', message, image),
  checkWebSearch: (message: string) =>
    ipcRenderer.invoke('check-web-search', message),
  
  // Config API
  getLLMConfig: () => ipcRenderer.invoke('get-llm-config'),
  setLLMConfig: (config: any) => ipcRenderer.invoke('set-llm-config', config),
  getOverlayConfig: () => ipcRenderer.invoke('get-overlay-config'),
  setOverlayConfig: (config: any) => ipcRenderer.invoke('set-overlay-config', config),
  
  // Screen capture API
  captureScreenRegion: (region: any) =>
    ipcRenderer.invoke('capture-screen-region', region),
  getClipboardImage: () =>
    ipcRenderer.invoke('get-clipboard-image'),
  
  // Window control
  closeWindow: () => ipcRenderer.send('close-overlay'),
  resizeWindow: (width: number, height: number, maintainLeft?: boolean) => {
    console.log('📡 PRELOAD: resizeWindow called with:', { width, height, maintainLeft });
    ipcRenderer.send('resize-window', width, height, maintainLeft);
    console.log('📡 PRELOAD: resizeWindow IPC sent');
  },
  enterCaptureMode: () => {
    console.log('📡 PRELOAD: enterCaptureMode called');
    ipcRenderer.send('enter-capture-mode');
    console.log('📡 PRELOAD: enterCaptureMode IPC sent');
  },
  exitCaptureMode: () => ipcRenderer.send('exit-capture-mode'),
  onWindowShown: (callback: () => void) => {
    ipcRenderer.on('window-shown', callback);
    // Return cleanup function
    return () => {
      ipcRenderer.removeListener('window-shown', callback);
    };
  },
  onNewScreenshotDetected: (callback: (imageBase64: string) => void) => {
    const handler = (_: any, imageBase64: string) => callback(imageBase64);
    ipcRenderer.on('new-screenshot-detected', handler);
    // Return cleanup function
    return () => {
      ipcRenderer.removeListener('new-screenshot-detected', handler);
    };
  },
  
  // Guide cursor API
  onUpdateCursorMessage: (callback: (event: any, message: string) => void) => {
    ipcRenderer.on('update-cursor-message', callback);
    return () => {
      ipcRenderer.removeListener('update-cursor-message', callback);
    };
  },
  onUpdateCursorPosition: (callback: (event: any, data: { x: number; y: number; message: string; stepInfo?: string }) => void) => {
    ipcRenderer.on('update-cursor-position', callback);
    return () => {
      ipcRenderer.removeListener('update-cursor-position', callback);
    };
  },
  startGuidance: (userQuestion: string, aiResponse: string) => 
    ipcRenderer.invoke('start-guidance', userQuestion, aiResponse),
  stopGuidance: () => ipcRenderer.send('stop-guidance'),
  pauseGuidance: () => ipcRenderer.send('pause-guidance'),
  resumeGuidance: () => ipcRenderer.send('resume-guidance'),
  skipStep: () => ipcRenderer.send('skip-step'),
  getGuidanceState: () => ipcRenderer.invoke('get-guidance-state'),
  
  // Guide cursor mouse events (for click-through)
  guideCursorMouseEnter: () => ipcRenderer.send('guide-cursor-mouse-enter'),
  guideCursorMouseLeave: () => ipcRenderer.send('guide-cursor-mouse-leave'),
  
  // Window collapse for screenshots
  collapseForScreenshot: (taskName: string) =>
    ipcRenderer.invoke('collapse-for-screenshot', taskName),
  restoreAfterScreenshot: () =>
    ipcRenderer.invoke('restore-after-screenshot'),
  onCollapseForScreenshot: (callback: (event: any, taskName: string) => void) => {
    ipcRenderer.on('set-collapsed-task', callback);
    return () => {
      ipcRenderer.removeListener('set-collapsed-task', callback);
    };
  },
  onRestoreAfterScreenshot: (callback: () => void) => {
    ipcRenderer.on('restore-from-collapse', callback);
    return () => {
      ipcRenderer.removeListener('restore-from-collapse', callback);
    };
  },
  
  // Window collapse for guidance mode
  onCollapseWindow: (callback: (event: any, taskName: string) => void) => {
    ipcRenderer.on('collapse-window', callback);
    return () => {
      ipcRenderer.removeListener('collapse-window', callback);
    };
  },
  onRestoreWindow: (callback: () => void) => {
    ipcRenderer.on('restore-window', callback);
    return () => {
      ipcRenderer.removeListener('restore-window', callback);
    };
  },
});

