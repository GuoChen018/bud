import { systemPreferences, dialog } from 'electron';

/**
 * Checks if the app has accessibility permissions on macOS
 */
export function checkAccessibilityPermissions(): boolean {
  if (process.platform !== 'darwin') {
    // Not macOS, assume permissions are granted
    return true;
  }

  try {
    // Check if we have accessibility permissions
    const hasAccess = systemPreferences.isTrustedAccessibilityClient(false);
    console.log('🔐 Accessibility permission check:', hasAccess);
    return hasAccess;
  } catch (error) {
    console.error('Error checking accessibility permissions:', error);
    return false;
  }
}

/**
 * Requests accessibility permissions from the user
 * This will open System Preferences on macOS
 */
export async function requestAccessibilityPermissions(): Promise<boolean> {
  if (process.platform !== 'darwin') {
    return true;
  }

  const hasAccess = checkAccessibilityPermissions();
  
  if (hasAccess) {
    return true;
  }

  // Show dialog explaining why we need permissions
  const result = await dialog.showMessageBox({
    type: 'info',
    title: 'Accessibility Permissions Required',
    message: 'Guide Me Mode needs Accessibility permissions',
    detail: 'Bud needs Accessibility access to:\n\n' +
            '• Guide you through software workflows\n' +
            '• Detect UI elements and their positions\n' +
            '• Monitor your progress through guided steps\n\n' +
            'Click "Open System Preferences" to grant access.',
    buttons: ['Open System Preferences', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
  });

  if (result.response === 0) {
    // Request permissions - this will open System Preferences
    systemPreferences.isTrustedAccessibilityClient(true);
    
    // Show follow-up dialog
    await dialog.showMessageBox({
      type: 'info',
      title: 'Grant Permissions',
      message: 'Please grant Accessibility access',
      detail: '1. Find "Bud" in the list\n' +
              '2. Check the checkbox next to it\n' +
              '3. Restart the app for changes to take effect',
      buttons: ['OK'],
    });

    return false; // Need to restart
  }

  return false;
}

/**
 * Shows a dialog that accessibility permissions are missing
 */
export async function showAccessibilityPermissionsDenied(): Promise<void> {
  await dialog.showMessageBox({
    type: 'warning',
    title: 'Permissions Required',
    message: 'Cannot start Guide Me mode',
    detail: 'Accessibility permissions are required to use Guide Me mode.\n\n' +
            'Please grant permissions in System Preferences > Security & Privacy > Privacy > Accessibility',
    buttons: ['OK'],
  });
}

