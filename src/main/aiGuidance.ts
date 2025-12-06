import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';
import { getLLMConfig } from '../shared/config';
import screenshot from 'screenshot-desktop';
import * as accessibilityAPI from './accessibilityAPI';
import { findTextOnScreen } from './visionDetection';
import { BrowserWindow, screen } from 'electron';
import * as guideCursor from './guideCursor';
import sharp from 'sharp';

export interface GuidanceStep {
  id: string;
  instruction: string;
  action: 'click' | 'type' | 'wait' | 'verify';
  target?: {
    type: 'menu' | 'button' | 'field' | 'viewport' | 'generic' | 'keyboard';
    selector?: string | string[]; // Menu path like ["File", "Export", "FBX"]
    title?: string;
    position?: { x: number; y: number };
  };
  verification?: string;
  fallbackMessage?: string;
}

export interface GuidancePlan {
  task: string;
  steps: GuidanceStep[];
  estimatedDuration: number; // in seconds
  difficulty: 'easy' | 'medium' | 'hard';
}

let openaiClient: OpenAI | null = null;
let anthropicClient: Anthropic | null = null;

/**
 * Initialize OpenAI client
 */
function getOpenAIClient(): OpenAI {
  if (!openaiClient) {
    const config = getLLMConfig();
    openaiClient = new OpenAI({
      apiKey: config.apiKey,
    });
  }
  return openaiClient;
}

/**
 * Initialize Anthropic client for Claude Computer Use
 * Re-reads config each time to pick up new API keys
 */
function getAnthropicClient(): Anthropic {
  const config = getLLMConfig();
  const apiKey = config.anthropicApiKey || process.env.ANTHROPIC_API_KEY;
  
  if (!apiKey) {
    console.error('❌ No Anthropic API key configured! Set it via: npm run config:set -- --anthropic=YOUR_KEY');
    throw new Error('Anthropic API key not configured');
  }
  
  // Always re-create client to ensure we have the latest key
  // (The SDK caches internally, so this is safe)
  anthropicClient = new Anthropic({ apiKey });
  return anthropicClient;
}

/**
 * Creates a step-by-step guidance plan by parsing the AI's existing response
 * No API call needed - uses regex to extract steps from the paragraph response
 * This is instant (~10ms) compared to the old GPT-4o call (5-10s)
 */
export function createGuidancePlan(
  userQuestion: string,
  aiResponse: string,
  currentApp?: string
): GuidancePlan {
  console.log('📝 Parsing AI response locally (no API call)...');
  console.log('📝 Response preview:', aiResponse.substring(0, 200) + '...');
  const startTime = Date.now();
  
  const steps: GuidanceStep[] = [];
  
  // Pattern 1: Numbered steps with period or parenthesis (1. or 1))
  const numberedPattern = /(?:^|\n)\s*(\d+)[.\)]\s*\*{0,2}(.+?)(?=\n\s*\d+[.\)]|\n\n|$)/gis;
  
  // Pattern 2: "Step N:" format
  const stepPattern = /Step\s*(\d+)[:\s]+\*{0,2}(.+?)(?=Step\s*\d+|$)/gis;
  
  // Pattern 3: Bullet points (-, *, •)
  const bulletPattern = /(?:^|\n)\s*[-•*]\s*\*{0,2}(.+?)(?=\n\s*[-•*]|\n\n|$)/gis;
  
  let matches: RegExpExecArray | null;
  let stepNumber = 0;
  
  // Try numbered steps first (1. 2. 3.)
  while ((matches = numberedPattern.exec(aiResponse)) !== null) {
    stepNumber++;
    const instruction = matches[2].replace(/\*\*/g, '').trim();
    if (instruction.length > 5) {
      steps.push(createStepFromInstruction(stepNumber, instruction));
    }
  }
  
  // If no numbered steps, try "Step N:" format
  if (steps.length === 0) {
    while ((matches = stepPattern.exec(aiResponse)) !== null) {
      stepNumber++;
      const instruction = matches[2].replace(/\*\*/g, '').trim();
      if (instruction.length > 5) {
        steps.push(createStepFromInstruction(stepNumber, instruction));
      }
    }
  }
  
  // If still nothing, try bullet points
  if (steps.length === 0) {
    while ((matches = bulletPattern.exec(aiResponse)) !== null) {
      stepNumber++;
      const instruction = matches[1].replace(/\*\*/g, '').trim();
      if (instruction.length > 5) {
        steps.push(createStepFromInstruction(stepNumber, instruction));
      }
    }
  }
  
  // If still nothing, split by sentences - each sentence becomes a step
  if (steps.length === 0) {
    // Split on sentence boundaries: period/exclamation/question followed by space and capital letter
    // Also split on "Then," "Next," "Finally," "After that,"
    const sentenceSplitters = /(?<=[.!?])\s+(?=[A-Z])|(?:,?\s*[Tt]hen,?\s+)|(?:,?\s*[Nn]ext,?\s+)|(?:,?\s*[Ff]inally,?\s+)|(?:,?\s*[Aa]fter\s+that,?\s+)/g;
    
    const parts = aiResponse.split(sentenceSplitters)
      .map(p => p.replace(/\*\*/g, '').trim())
      .filter(p => p.length > 10);
    
    parts.forEach((part, i) => {
      let instruction = part;
      
      // Remove leading words like "first", "to render in blender"
      instruction = instruction.replace(/^(first,?\s*|to\s+\w+\s+in\s+\w+,?\s*)/i, '');
      
      // Capitalize first letter
      if (instruction.length > 0) {
        instruction = instruction.charAt(0).toUpperCase() + instruction.slice(1);
      }
      
      // Add period if missing
      if (!instruction.endsWith('.') && !instruction.endsWith('!') && !instruction.endsWith('?')) {
        instruction += '.';
      }
      
      // Only add if it looks like an actionable step
      const lower = instruction.toLowerCase();
      const hasAction = lower.includes('click') || lower.includes('select') || 
                       lower.includes('go to') || lower.includes('press') ||
                       lower.includes('open') || lower.includes('menu') ||
                       lower.includes('set') || lower.includes('adjust') ||
                       lower.includes('position') || lower.includes('render') ||
                       lower.includes('choose') || lower.includes('navigate') ||
                       lower.includes('f12') || lower.match(/\bctrl\b|\bcmd\b/i);
      
      if (instruction.length > 10 && hasAction) {
        steps.push(createStepFromInstruction(steps.length + 1, instruction));
      }
    });
  }
  
  // Still nothing? Fall back to splitting by sentences with action verbs
  if (steps.length === 0) {
    const sentences = aiResponse.split(/(?<=[.!?])\s+/).filter(s => {
      const lower = s.toLowerCase();
      return s.length > 15 && (
        lower.includes('click') || 
        lower.includes('select') || 
        lower.includes('go to') || 
        lower.includes('press') ||
        lower.includes('open') ||
        lower.includes('menu') ||
        lower.includes('set') ||
        lower.includes('adjust') ||
        lower.includes('position')
      );
    });
    
    sentences.slice(0, 6).forEach((sentence, i) => {
      const instruction = sentence.replace(/\*\*/g, '').trim();
      steps.push(createStepFromInstruction(i + 1, instruction));
    });
  }
  
  // Last resort: just use the whole thing as one step
  if (steps.length === 0) {
    steps.push({
      id: 'step_1',
      instruction: aiResponse.substring(0, 300).replace(/\*\*/g, ''),
      action: 'wait',
      target: { type: 'generic', title: userQuestion },
      fallbackMessage: 'Follow the instructions above.',
    });
  }
  
  const elapsed = Date.now() - startTime;
  console.log(`✅ Parsed ${steps.length} steps in ${elapsed}ms`);
  steps.forEach((s, i) => console.log(`   Step ${i + 1}: ${s.instruction.substring(0, 50)}...`));
  
  return {
    task: userQuestion,
    steps,
    estimatedDuration: steps.length * 15,
    difficulty: steps.length > 5 ? 'hard' : steps.length > 3 ? 'medium' : 'easy',
  };
}

/**
 * Helper to create a GuidanceStep from an instruction string
 * Supports new structured format: [Click: Element Name] or [Press: F12]
 */
function createStepFromInstruction(stepNumber: number, instruction: string): GuidanceStep {
  let target: GuidanceStep['target'] | undefined;
  let action: 'click' | 'type' | 'wait' = 'click';
  let displayInstruction = instruction;
  
  // Parse {{target}} format (double braces)
  const braceMatch = instruction.match(/\{\{([^}]+)\}\}/);
  
  // Also support old [Click: X] format for backwards compatibility
  const structuredMatch = instruction.match(/\[(Click|Press|Select):\s*([^\]]+)\]/i);
  
  if (braceMatch) {
    const targetElement = braceMatch[1].trim();
    
    // Remove the {{target}} from display, keep the rest natural
    displayInstruction = instruction.replace(/\{\{[^}]+\}\}\s*/g, '').trim();
    
    // Check if it's a menu path like "Render > Render Image"
    if (targetElement.includes('>')) {
      const [menu, item] = targetElement.split('>').map(s => s.trim());
      target = {
        type: 'menu',
        title: targetElement,
        selector: [menu, item],
      };
    } else {
      target = {
        type: 'generic',
        title: targetElement,
      };
    }
    
    console.log(`📋 Target found: "${targetElement}"`);
  } else if (structuredMatch) {
    // Old format: [Click: X] or [Press: X]
    const actionType = structuredMatch[1].toLowerCase();
    const targetElement = structuredMatch[2].trim();
    
    displayInstruction = instruction.replace(/\[(?:Click|Press|Select):\s*[^\]]+\]\s*/i, '').trim();
    
    if (actionType === 'press') {
      action = 'type';
      target = { type: 'keyboard', title: targetElement };
    } else if (targetElement.includes('>')) {
      const [menu, item] = targetElement.split('>').map(s => s.trim());
      target = { type: 'menu', title: targetElement, selector: [menu, item] };
    } else {
      target = { type: 'generic', title: targetElement };
    }
    
    console.log(`📋 Structured step: [${actionType}] "${targetElement}"`);
  } else {
    // Fallback: old-style parsing
    const menuMatch = instruction.match(/(?:click|go to|open|select)\s+(?:the\s+)?["']?(\w+)["']?\s+(?:menu|tab|button|option)/i);
    const buttonMatch = instruction.match(/(?:click|press|hit)\s+(?:the\s+)?["']?([^"']+?)["']?\s*(?:button)?/i);
    
    if (menuMatch) {
      target = {
        type: 'menu',
        title: menuMatch[1],
        selector: [menuMatch[1]],
      };
    } else if (buttonMatch) {
      target = {
        type: 'button',
        title: buttonMatch[1],
      };
    } else {
      // Try to extract any quoted text as a target
      const quotedMatch = instruction.match(/["']([^"']+)["']/);
      if (quotedMatch) {
        target = {
          type: 'generic',
          title: quotedMatch[1],
        };
      }
    }
    
    action = instruction.toLowerCase().includes('type') ? 'type' : 
             instruction.toLowerCase().includes('wait') ? 'wait' : 'click';
  }
  
  return {
    id: `step_${stepNumber}`,
    instruction: displayInstruction,
    action,
    target,
    fallbackMessage: displayInstruction,
  };
}

/**
 * Finds the position of a UI element for a guidance step
 * Uses Claude Computer Use directly for fast, accurate detection
 */
export async function findStepTarget(
  step: GuidanceStep,
  _useVision: boolean = false // Kept for API compatibility, always uses Claude now
): Promise<{ x: number; y: number } | null> {
  if (!step.target && !step.instruction) {
    return null;
  }

  const startTime = Date.now();

  // Go directly to Claude Computer Use - skip slow local tiers
  console.log('🔍 Using Claude Computer Use for detection...');
  const claudeResult = await findTargetWithClaude(step);
  
  if (claudeResult) {
    const elapsed = Date.now() - startTime;
    console.log(`✅ Found via Claude Computer Use (${elapsed}ms)`);
    return claudeResult;
  }

  const elapsed = Date.now() - startTime;
  console.log(`❌ Claude detection failed (${elapsed}ms)`);
  return null;
}

/**
 * Try Accessibility API to find element
 */
async function tryAccessibilityAPI(step: GuidanceStep): Promise<{ x: number; y: number } | null> {
  try {
    if (step.target?.type === 'menu' && step.target.selector && Array.isArray(step.target.selector)) {
      const element = await accessibilityAPI.findMenuItem(step.target.selector);
      if (element) {
        return {
          x: element.x + element.width / 2,
          y: element.y + element.height / 2,
        };
      }
    } else if (step.target?.title) {
      const element = await accessibilityAPI.findElementByTitle(step.target.title);
      if (element) {
        return {
          x: element.x + element.width / 2,
          y: element.y + element.height / 2,
        };
      }
    }
  } catch (error) {
    // Timeout or error, continue to next tier
  }
  return null;
}

/**
 * Uses Claude Computer Use to locate a UI element in a screenshot
 * Following the official Claude Computer Use API documentation:
 * https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool
 */
async function findTargetWithClaude(step: GuidanceStep): Promise<{ x: number; y: number } | null> {
  const client = getAnthropicClient();

  // Find main chat window
  const mainWindow = BrowserWindow.getAllWindows().find(w => 
    w.webContents.getURL().includes('index.html')
  );
  
  // Get screen dimensions
  const primaryDisplay = screen.getPrimaryDisplay();
  const scaleFactor = primaryDisplay.scaleFactor;
  const { width: logicalWidth, height: logicalHeight } = primaryDisplay.size;
  
  try {
    // NOTE: Don't hide guide cursor here - it causes issues with parallel prefetching
    // The cursor is positioned away from the target app anyway
    
    // Collapse window to task bar before screenshot
    const wasVisible = mainWindow?.isVisible();
    if (mainWindow && wasVisible) {
      const taskName = step.instruction.substring(0, 30);
      try {
        await mainWindow.webContents.executeJavaScript(`
          window.electronAPI?.collapseForScreenshot?.('${taskName.replace(/'/g, "\\'")}');
        `);
        await new Promise(resolve => setTimeout(resolve, 150));
      } catch (e) {
        console.warn('Failed to collapse window:', e);
      }
    }
    
    // Capture screenshot
    const originalBuffer = await screenshot({ format: 'png' });
    
    // Get original screenshot dimensions from PNG header
    const originalWidth = originalBuffer.readUInt32BE(16);
    const originalHeight = originalBuffer.readUInt32BE(20);
    console.log(`📸 Original screenshot: ${originalWidth}x${originalHeight}`);
    
    // Resize to max 1280x800 for Claude (per their docs - better accuracy, less latency)
    const MAX_WIDTH = 1280;
    const MAX_HEIGHT = 800;
    
    let resizedWidth = originalWidth;
    let resizedHeight = originalHeight;
    
    // Calculate resize dimensions maintaining aspect ratio
    if (originalWidth > MAX_WIDTH || originalHeight > MAX_HEIGHT) {
      const widthRatio = MAX_WIDTH / originalWidth;
      const heightRatio = MAX_HEIGHT / originalHeight;
      const ratio = Math.min(widthRatio, heightRatio);
      resizedWidth = Math.round(originalWidth * ratio);
      resizedHeight = Math.round(originalHeight * ratio);
    }
    
    // Resize the image
    const resizedBuffer = await sharp(originalBuffer)
      .resize(resizedWidth, resizedHeight)
      .png()
      .toBuffer();
    
    const base64Image = resizedBuffer.toString('base64');
    console.log(`📐 Resized to: ${resizedWidth}x${resizedHeight} (for Claude)`);
    
    // Scale factor to convert Claude's coordinates back to logical display coordinates
    // Claude coords are in resized space, we need logical display space
    const coordScaleX = logicalWidth / resizedWidth;
    const coordScaleY = logicalHeight / resizedHeight;
    console.log(`🎯 Coord scale: x=${coordScaleX.toFixed(2)}, y=${coordScaleY.toFixed(2)} (resized → logical)`);

    // Use the target title directly if available (from structured format)
    let targetDescription = step.target?.title || '';
    
    // For keyboard shortcuts, no click needed
    if (step.target?.type === 'keyboard') {
      console.log(`⌨️ Keyboard shortcut: ${targetDescription} - no click needed`);
      return null;
    }
    
    // For menu paths, format nicely for Claude
    if (step.target?.type === 'menu' && Array.isArray(step.target.selector) && step.target.selector.length > 1) {
      targetDescription = `${step.target.selector[0]} menu > ${step.target.selector[1]}`;
    }
    
    if (!targetDescription) {
      console.log(`⚠️ No target defined for step: "${step.instruction.substring(0, 50)}..."`);
      return null;
    }
    
    console.log(`🎯 Looking for UI element: "${targetDescription}"`);

    // Use Claude Computer Use with proper agent loop
    // Ref: https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool
    
    // Tell Claude the resized image dimensions (matches what we're sending)
    const tools: any[] = [
      {
        type: 'computer_20250124',
        name: 'computer',
        display_width_px: resizedWidth,
        display_height_px: resizedHeight,
        display_number: 1,
      },
    ];
    
    // Start with the screenshot already provided
    let messages: any[] = [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/png',
              data: base64Image,
            },
          },
          {
            type: 'text',
            text: `I have already provided a screenshot above. Find and click on this UI element:

"${targetDescription}"

RESPOND IMMEDIATELY with a left_click action at the [x, y] coordinate. Do NOT request another screenshot - use the one provided.

Rules:
- Click on actual UI elements (menus, buttons, tabs, panels, icons, text labels)
- Do NOT click on any floating overlays or tooltips in the corners
- If you cannot find it, say so - do NOT click elsewhere`,
          },
        ],
      },
    ];
    
    // Agent loop - max 2 iterations (should find on first try with screenshot provided)
    for (let iteration = 0; iteration < 2; iteration++) {
      console.log(`🔄 Claude iteration ${iteration + 1}...`);
      
      const response = await client.beta.messages.create({
        model: 'claude-sonnet-4-5',
        max_tokens: 1024,
        betas: ['computer-use-2025-01-24'],
        tools,
        messages,
      });

      console.log('🔍 Claude response:', JSON.stringify(response.content, null, 2));
      
      // Check for tool_use response
      for (const content of response.content) {
        if (content.type === 'tool_use' && content.name === 'computer') {
          const input = content.input as any;
          console.log('🎯 Claude tool_use input:', JSON.stringify(input));
          
          // If Claude wants a screenshot, provide it and continue
          if (input.action === 'screenshot') {
            console.log('📸 Claude requested screenshot, providing it...');
            // Add Claude's response to messages
            messages.push({ role: 'assistant', content: response.content });
            // Add screenshot result
            messages.push({
              role: 'user',
              content: [
                {
                  type: 'tool_result',
                  tool_use_id: content.id,
                  content: [
                    {
                      type: 'image',
                      source: {
                        type: 'base64',
                        media_type: 'image/png',
                        data: base64Image,
                      },
                    },
                  ],
                },
              ],
            });
            continue; // Continue to next iteration
          }
          
          // Handle click actions - extract coordinates and scale to logical display
          if (input.action === 'left_click' || input.action === 'mouse_move' || input.action === 'click') {
            const coord = input.coordinate || input.coordinates || [];
            const rawX = Array.isArray(coord) ? coord[0] : coord?.x;
            const rawY = Array.isArray(coord) ? coord[1] : coord?.y;
            if (rawX && rawY) {
              // Scale from resized image coordinates to logical display coordinates
              const logicalX = Math.round(Number(rawX) * coordScaleX);
              const logicalY = Math.round(Number(rawY) * coordScaleY);
              console.log(`🎯 Claude found: (${rawX}, ${rawY}) in ${resizedWidth}x${resizedHeight} → (${logicalX}, ${logicalY}) logical`);
              return { x: logicalX, y: logicalY };
            }
          }
        }
        
        // Also check for text response with coordinates
        if (content.type === 'text') {
          const text = content.text;
          // Try to extract coordinates from text like "coordinates (123, 456)"
          const coordMatch = text.match(/\((\d+),\s*(\d+)\)/);
          if (coordMatch) {
            const rawX = parseInt(coordMatch[1]);
            const rawY = parseInt(coordMatch[2]);
            const logicalX = Math.round(rawX * coordScaleX);
            const logicalY = Math.round(rawY * coordScaleY);
            console.log(`🎯 Claude found: (${rawX}, ${rawY}) → (${logicalX}, ${logicalY}) from text`);
            return { x: logicalX, y: logicalY };
          }
        }
      }
      
      // If no tool_use found, Claude might be done without providing coordinates
      if (!response.content.some((c: any) => c.type === 'tool_use')) {
        console.log('❌ Claude finished without providing coordinates');
        break;
      }
    }

    console.log('❌ Claude did not return usable coordinates after all iterations');
    return null;
  } catch (error) {
    console.error('Error finding target with Claude:', error);
    // Fall back to GPT-4o if Claude fails
    console.log('🔄 Falling back to GPT-4o vision...');
    return await findTargetWithGPT4o(step);
  } finally {
    // ALWAYS restore window
    if (mainWindow?.isVisible()) {
      try {
        await mainWindow.webContents.executeJavaScript(`
          window.electronAPI?.restoreAfterScreenshot?.();
        `);
      } catch (e) {
        console.warn('Failed to restore window in finally block:', e);
      }
    }
  }
}

/**
 * Fallback: Uses GPT-4o vision to locate a UI element
 * Only used if Claude Computer Use fails
 */
async function findTargetWithGPT4o(step: GuidanceStep): Promise<{ x: number; y: number } | null> {
  const client = getOpenAIClient();

  try {
    const imageBuffer = await screenshot({ format: 'png' });
    const base64Image = imageBuffer.toString('base64');

    const prompt = `Find the EXACT pixel coordinates of this UI element: "${step.target?.title || step.instruction}"

Return ONLY raw JSON (no markdown, no code blocks):
{"x": <number>, "y": <number>, "confidence": "high|medium|low"}

If not found: {"x": null, "y": null, "confidence": "low"}`;

    const response = await client.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'image_url',
              image_url: {
                url: `data:image/png;base64,${base64Image}`,
                detail: 'high',
              },
            },
          ],
        },
      ],
      max_tokens: 100,
      temperature: 0,
    });

    let content = response.choices[0].message.content || '{}';
    
    // Strip markdown code blocks if present
    content = content.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    
    const result = JSON.parse(content);
    
    if (result.x && result.y && result.confidence !== 'low') {
      return { x: result.x, y: result.y };
    }

    return null;
  } catch (error) {
    console.error('Error finding target with GPT-4o:', error);
    return null;
  }
}

/**
 * Verifies if a step was completed successfully
 * Uses lightweight checks (window count, etc) before resorting to vision
 */
export async function verifyStepCompletion(
  step: GuidanceStep,
  useVision: boolean = false
): Promise<boolean> {
  // Tier 1: Check via Accessibility API (FREE)
  try {
    if (step.verification) {
      if (step.verification.includes('window') || step.verification.includes('dialog')) {
        const windowCount = await accessibilityAPI.getWindowCount();
        // Simple heuristic: if window count increased, something opened
        return windowCount > 1;
      }
      
      if (step.verification.includes('menu')) {
        // Check if menu is no longer open (successful click)
        const app = await accessibilityAPI.getFrontmostApp();
        return app.length > 0;
      }
    }
  } catch (error) {
    console.log('Accessibility verification failed:', error);
  }

  // Tier 2: Vision-based verification (CHEAP - only if needed)
  if (useVision) {
    return await verifyWithVision(step);
  }

  // Default: NOT completed (require explicit verification)
  return false;
}

/**
 * Uses vision AI to verify step completion
 */
async function verifyWithVision(step: GuidanceStep): Promise<boolean> {
  const client = getOpenAIClient();

  try {
    const imageBuffer = await screenshot({ format: 'png' });
    const base64Image = imageBuffer.toString('base64');

    const prompt = `Has this step been completed? "${step.instruction}"

Expected result: ${step.verification || 'User performed the action'}

Return JSON:
{
  "completed": true or false,
  "observation": "what you see"
}`;

    const response = await client.chat.completions.create({
      model: 'gpt-4o', // Upgraded for consistency
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'image_url',
              image_url: {
                url: `data:image/png;base64,${base64Image}`,
                detail: 'high', // High detail for better accuracy
              },
            },
          ],
        },
      ],
      max_tokens: 200,
      response_format: { type: 'json_object' },
    });

    const result = JSON.parse(response.choices[0].message.content || '{}');
    return result.completed === true;
  } catch (error) {
    console.error('Error verifying with vision:', error);
    return false;
  }
}

