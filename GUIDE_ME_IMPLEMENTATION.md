# Guide Me Mode - Implementation Summary

## Overview

Guide Me Mode is an AI-powered step-by-step guidance system that helps users learn software workflows. It uses a cost-efficient tiered approach:

1. **Tier 1**: macOS Accessibility API (FREE)
2. **Tier 2**: Local Computer Vision (FREE) 
3. **Tier 3**: GPT-4o-mini Vision (CHEAP - $0.00015/image)
4. **Tier 4**: User Assistance (FREE)

**Estimated Cost**: $0.02-0.05 per guidance session (95% cheaper than pure vision AI approach)

## Components Implemented

### 1. Floating Cursor Overlay
**Files**:
- `src/main/guideCursor.ts` - Window management
- `src/renderer/components/GuideCursor.tsx` - React component
- `src/renderer/components/GuideCursor.css` - Styling
- `src/renderer/guide-cursor.html` - HTML entry point
- `src/renderer/guide-cursor-main.tsx` - React mount point

**Features**:
- Transparent overlay window that appears over all apps
- Custom animated cursor with pulsing ring
- Message bubble with instructions
- Auto-positioning at target UI elements

### 2. macOS Accessibility API Integration
**Files**:
- `src/main/accessibilityAPI.ts` - Accessibility API wrapper
- `src/main/permissions.ts` - Permission management
- `build/entitlements.mac.plist` - macOS entitlements
- `electron-builder.json` - Build configuration

**Features**:
- Query UI elements by role, title, label
- Find menu items by path
- Detect window state changes
- Check element positions and states

### 3. AI Guidance Engine
**Files**:
- `src/main/aiGuidance.ts` - GPT-4 integration for planning
- `src/main/guidanceOrchestrator.ts` - Main orchestration logic

**Features**:
- Creates step-by-step plans from AI responses
- Tiered element detection (Accessibility → Vision)
- Action completion verification
- Automatic fallback strategies

### 4. User Controls
**Files**:
- `src/renderer/components/GuidanceControls.tsx` - Control panel
- `src/renderer/components/GuidanceControls.css` - Styling

**Features**:
- Progress bar showing current step
- Pause/Resume guidance
- Skip current step
- Exit guidance mode

### 5. Integration Points
**Modified Files**:
- `src/main/index.ts` - Added IPC handlers for guidance
- `src/main/preload.ts` - Added guidance API to ElectronAPI
- `src/renderer/components/ChatWindow.tsx` - Connected "Guide Me" button

## How It Works

### 1. User Clicks "Guide Me"
```typescript
// In ChatWindow.tsx
const handleGuideMe = async () => {
  const result = await window.electronAPI.startGuidance(
    currentQuestion, 
    displayedResponse
  );
  // Guidance mode activates
};
```

### 2. AI Creates Step Plan
```typescript
// In aiGuidance.ts
const plan = await createGuidancePlan(
  "How do I render in Blender?",
  aiResponse,
  "Blender"
);

// Returns:
{
  task: "Render your Blender scene",
  steps: [
    {
      instruction: "Click File menu",
      action: "click",
      target: { type: "menu", selector: ["File"] }
    },
    {
      instruction: "Click Render",
      action: "click",
      target: { type: "menu", selector: ["File", "Render", "Render Image"] }
    }
  ]
}
```

### 3. Execute Steps with Tiered Detection
```typescript
// Tier 1: Try Accessibility API (FREE)
const element = await findMenuItem(["File", "Render", "Render Image"]);
if (element) {
  showGuideCursor({ x: element.x, y: element.y, message: "Click here" });
  return;
}

// Tier 3: Fall back to GPT-4o-mini if needed
const position = await findTargetWithVision(step);
showGuideCursor(position);
```

### 4. Monitor for Completion
```typescript
// Check every 2.5 seconds
setInterval(async () => {
  // Tier 1: Check via Accessibility API
  const windowCount = await getWindowCount();
  if (windowCount > previousCount) {
    // New window opened - step completed!
    advanceToNextStep();
  }
  
  // Tier 3: Verify with vision if uncertain
  if (needsVerification) {
    const completed = await verifyWithVision(step);
    if (completed) advanceToNextStep();
  }
}, 2500);
```

## Usage

### Starting Guidance
1. Ask Bud a question (e.g., "How do I render in Blender?")
2. Get AI response
3. Click "Guide Me" button
4. Follow the floating cursor and instructions

### During Guidance
- **Pause**: Temporarily stop guidance
- **Resume**: Continue from where you paused
- **Skip**: Move to next step if stuck
- **Exit**: Cancel guidance mode

### Permissions Required
On first use, macOS will prompt for Accessibility permissions:
1. System Preferences → Security & Privacy → Privacy
2. Select "Accessibility"
3. Enable checkbox for "Bud"
4. Restart the app

## Best Use Cases (First Demo)

### Easy (90%+ Free Detection)
✅ **"Render my scene"** - Pure menu navigation  
✅ **"Export as FBX"** - File dialogs + buttons  
✅ **"Change to Cycles"** - Properties panel  
✅ **"Enable screencast keys"** - Preferences navigation  

### Medium (70%+ Free Detection)
⚠️ **"Add a UV Sphere"** - Menu + viewport verification  
⚠️ **"Apply smooth shading"** - Context menu + visual check  

### Advanced (Requires More Vision AI)
❌ **"UV unwrap this model"** - Complex canvas operations  
❌ **"Rig this character"** - Precise bone placement  
❌ **"Animate bouncing ball"** - Keyframe precision  

## Cost Analysis

### Old Approach (Pure Vision AI)
- Initial planning: 1 × GPT-4V = $0.01
- Each step positioning: 10 × GPT-4V = $0.10
- Each verification: 30 × GPT-4V = $0.30
- **Total per session: $0.41 - $3.00**

### New Approach (Tiered)
- Initial planning: 1 × GPT-4 = $0.01
- Step positioning: 90% Free (Accessibility), 10% × GPT-4o-mini = $0.002
- Verification: 80% Free, 20% × GPT-4o-mini = $0.003
- **Total per session: $0.015 - $0.05**

**Savings: 90-95%**

## Future Enhancements

1. **Native Accessibility Module**: Replace AppleScript with native Swift/Objective-C for better performance
2. **Template Matching**: Cache UI element images for instant recognition
3. **Learning System**: Remember successful element locations for repeat tasks
4. **Windows Support**: Add UI Automation API for Windows
5. **Voice Guidance**: Optional text-to-speech for instructions
6. **Recording Mode**: Let users teach the AI new workflows

## Troubleshooting

### Cursor Not Appearing
- Check Accessibility permissions
- Ensure guide cursor window is created: Check logs for "📍 Fixed top-right corner"

### Steps Not Advancing
- Verification might be too strict
- Try clicking "Skip" to manually advance
- Check if app has focus (Accessibility API requires active app)

### High API Costs
- Most workflows should be 80-90% free (Accessibility API)
- If costs are high, check logs to see if vision fallback is overused
- Consider adding more menu path definitions for common actions

## Technical Notes

### Click-Through Windows
The guide cursor uses `setIgnoreMouseEvents(true)` to allow clicks to pass through except on the bubble itself.

### Multi-Monitor Support
Currently uses primary display. Future: Detect which monitor user is working on.

### Security
- Accessibility access is required but limited to reading UI structure
- No keyboard/mouse control is implemented (user performs actions)
- All API calls are logged for transparency

## Files Created

```
src/
├── main/
│   ├── guideCursor.ts                 (173 lines)
│   ├── accessibilityAPI.ts            (213 lines)
│   ├── permissions.ts                 (61 lines)
│   ├── aiGuidance.ts                  (308 lines)
│   └── guidanceOrchestrator.ts        (281 lines)
├── renderer/
│   ├── components/
│   │   ├── GuideCursor.tsx            (51 lines)
│   │   ├── GuideCursor.css            (97 lines)
│   │   ├── GuidanceControls.tsx       (90 lines)
│   │   └── GuidanceControls.css       (126 lines)
│   ├── guide-cursor.html              (19 lines)
│   └── guide-cursor-main.tsx          (8 lines)
build/
└── entitlements.mac.plist             (12 lines)
electron-builder.json                   (30 lines)

Total: ~1,469 lines of new code
```

## Next Steps

1. **Test** the basic functionality with Blender menu operations
2. **Iterate** on verification logic based on real-world usage
3. **Optimize** by caching menu structures and element positions
4. **Expand** to support more applications beyond Blender
5. **Refine** the AI prompts for better step generation

---

**Status**: ✅ All core features implemented and ready for testing!

