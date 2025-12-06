import { globalShortcut } from 'electron';
import { getOverlayConfig } from '../shared/config';

export function registerHotkeys(toggleCallback: () => void): void {
  const config = getOverlayConfig();
  
  // Unregister all existing shortcuts
  globalShortcut.unregisterAll();

  // Register the overlay toggle hotkey
  const registered = globalShortcut.register(config.hotkey, () => {
    toggleCallback();
  });

  if (!registered) {
    console.error(`Failed to register hotkey: ${config.hotkey}`);
  } else {
    console.log(`Hotkey registered: ${config.hotkey}`);
  }
}

