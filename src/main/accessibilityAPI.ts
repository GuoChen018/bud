import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export interface UIElement {
  role: string;
  title: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  enabled: boolean;
  focused: boolean;
  value?: string;
}

export interface UIElementQuery {
  role?: string;
  title?: string;
  label?: string;
  contains?: string;
}

/**
 * Gets the frontmost application name
 */
export async function getFrontmostApp(): Promise<string> {
  try {
    // Use -e multiple times instead of joining with ;
    const { stdout } = await execAsync(
      `osascript -e 'tell application "System Events"' ` +
      `-e 'set frontApp to name of first application process whose frontmost is true' ` +
      `-e 'return frontApp' ` +
      `-e 'end tell'`
    );
    return stdout.trim();
  } catch (error) {
    console.error('Error getting frontmost app:', error);
    return '';
  }
}

/**
 * Finds UI elements in the frontmost application
 * This is a simplified version - in production, we'd use native code
 */
export async function findUIElements(query: UIElementQuery): Promise<UIElement[]> {
  try {
    const appName = await getFrontmostApp();
    
    // Build AppleScript to query UI elements
    // Note: This is a simplified version. Full implementation would use native module
    let script = `
      tell application "System Events"
        tell process "${appName}"
          set foundElements to {}
    `;

    if (query.role) {
      script += `
          set allElements to UI elements whose role is "${query.role}"
      `;
    } else {
      script += `
          set allElements to UI elements
      `;
    }

    script += `
          repeat with elem in allElements
            try
              set elemInfo to {¬
                role:properties of elem as string, ¬
                position:position of elem, ¬
                size:size of elem}
              copy elemInfo to end of foundElements
            end try
          end repeat
          return foundElements
        end tell
      end tell
    `;

    const { stdout } = await execAsync(`osascript -e '${script.replace(/\n/g, ' ')}'`);
    
    // Parse results (simplified)
    // In production, we'd return properly structured data
    console.log('UI Elements found:', stdout);
    return [];
    
  } catch (error) {
    console.error('Error finding UI elements:', error);
    return [];
  }
}

/**
 * Finds a UI element by title or label
 */
export async function findElementByTitle(title: string): Promise<UIElement | null> {
  try {
    const appName = await getFrontmostApp();
    if (!appName) {
      throw new Error('No frontmost app found');
    }
    
    const { stdout } = await execAsync(
      `osascript -e 'tell application "System Events"' ` +
      `-e 'tell process "${appName}"' ` +
      `-e 'set foundElement to first UI element whose title is "${title}"' ` +
      `-e 'set elemPos to position of foundElement' ` +
      `-e 'set elemSize to size of foundElement' ` +
      `-e 'return {item 1 of elemPos, item 2 of elemPos, item 1 of elemSize, item 2 of elemSize}' ` +
      `-e 'end tell' ` +
      `-e 'end tell'`
    );
    const parts = stdout.trim().split(', ');
    
    if (parts.length >= 4) {
      return {
        role: 'unknown',
        title: title,
        label: title,
        x: parseInt(parts[0]),
        y: parseInt(parts[1]),
        width: parseInt(parts[2]),
        height: parseInt(parts[3]),
        enabled: true,
        focused: false,
      };
    }
    
    return null;
  } catch (error) {
    console.error('Error finding element by title:', error);
    return null;
  }
}

/**
 * Finds menu items in the frontmost application
 */
export async function findMenuItem(menuPath: string[]): Promise<UIElement | null> {
  try {
    const appName = await getFrontmostApp();
    if (!appName) {
      throw new Error('No frontmost app found');
    }
    
    let cmd = `osascript -e 'tell application "System Events"' -e 'tell process "${appName}"'`;
    
    // Build menu navigation script
    if (menuPath.length === 1) {
      // Single item - it's a menu bar item
      cmd += ` -e 'set theItem to menu bar item "${menuPath[0]}" of menu bar 1'`;
    } else {
      // Multiple items - navigate through menu hierarchy
      for (let i = 0; i < menuPath.length; i++) {
        if (i === 0) {
          cmd += ` -e 'set theMenu to menu bar item "${menuPath[i]}" of menu bar 1'`;
        } else if (i === menuPath.length - 1) {
          cmd += ` -e 'set theItem to menu item "${menuPath[i]}" of menu 1 of theMenu'`;
        } else {
          cmd += ` -e 'set theMenu to menu item "${menuPath[i]}" of menu 1 of theMenu'`;
        }
      }
    }
    
    cmd += ` -e 'set elemPos to position of theItem'`;
    cmd += ` -e 'set elemSize to size of theItem'`;
    cmd += ` -e 'return {item 1 of elemPos, item 2 of elemPos, item 1 of elemSize, item 2 of elemSize}'`;
    cmd += ` -e 'end tell' -e 'end tell'`;

    const { stdout } = await execAsync(cmd);
    const parts = stdout.trim().split(', ');
    
    if (parts.length >= 4) {
      return {
        role: 'menu-item',
        title: menuPath[menuPath.length - 1],
        label: menuPath.join(' > '),
        x: parseInt(parts[0]),
        y: parseInt(parts[1]),
        width: parseInt(parts[2]),
        height: parseInt(parts[3]),
        enabled: true,
        focused: false,
      };
    }
    
    return null;
  } catch (error) {
    console.error('Error finding menu item:', error);
    return null;
  }
}

/**
 * Checks if a window is open with a specific title
 */
export async function isWindowOpen(windowTitle: string): Promise<boolean> {
  try {
    const appName = await getFrontmostApp();
    if (!appName) return false;
    
    const { stdout } = await execAsync(
      `osascript -e 'tell application "System Events"' ` +
      `-e 'tell process "${appName}"' ` +
      `-e 'set windowNames to name of every window' ` +
      `-e 'return windowNames contains "${windowTitle}"' ` +
      `-e 'end tell' ` +
      `-e 'end tell'`
    );
    return stdout.trim() === 'true';
  } catch (error) {
    console.error('Error checking window:', error);
    return false;
  }
}

/**
 * Gets the count of windows in the frontmost app
 */
export async function getWindowCount(): Promise<number> {
  try {
    const appName = await getFrontmostApp();
    if (!appName) return 0;
    
    const { stdout } = await execAsync(
      `osascript -e 'tell application "System Events"' ` +
      `-e 'tell process "${appName}"' ` +
      `-e 'return count of windows' ` +
      `-e 'end tell' ` +
      `-e 'end tell'`
    );
    return parseInt(stdout.trim()) || 0;
  } catch (error) {
    console.error('Error getting window count:', error);
    return 0;
  }
}

