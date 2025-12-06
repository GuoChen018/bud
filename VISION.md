# Bud - Cursor Chat Vision

## Overview
A Figma `/`-style cursor chat that overlays any application, designed for quick AI assistance while working in technical tools like Blender.

## Core Philosophy
- **Always accessible**: Global hotkey (Cmd+/) brings up chat next to cursor
- **Context-aware**: Can capture screen regions, detect what you're doing
- **Action-oriented**: Not just answers, but guidance and automation

---

## Use Cases & Features

### ✅ Phase 1: Simple Q&A (Current)
**Status**: Implemented

**Use case**: Quick questions while working
- "How do I delete something in Blender?"
- "What's the shortcut for X?"
- "Explain this concept quickly"

**Features**:
- Floating input next to cursor
- Cursor-following window
- Context-specific status: "Searching..." / "Thinking..."
- Web search integration (Tavily) for up-to-date info
- Typewriter effect for responses
- Stacked pill UI (question in back, answer in front)

**Model strategy**: `gpt-4o-mini` (cheap, fast, good enough)

---

### 🚧 Phase 2: Visual Context (Partially Implemented)

#### 2A. Screenshot + Questions
**Status**: Screen capture implemented, needs wiring

**Use case**: Ask about what you see on screen
- "What does this error message mean?" (with screenshot)
- "How do I use this UI element?" (with screenshot)
- "What's wrong with this design?" (with screenshot)

**Features**:
- Shift+Drag to capture screen region
- Send image + question to vision model
- Response considers visual context

**Model strategy**: 
- `gpt-4o-mini` with vision (default, cheap)
- `gpt-4o` with vision (if need more accuracy)

#### 2B. Text Selection + Editing
**Status**: Not implemented

**Use case**: Select text anywhere, ask AI to edit
- Select code → "Add error handling"
- Select email → "Make this more formal"
- Select text → "Fix grammar"

**Features**:
- Text capture (different from screen capture)
- In-place editing or show diff
- Quick accept/reject

**Model strategy**: 
- `gpt-4o-mini` for simple edits
- `gpt-4o` for complex rewrites

---

### 🔮 Phase 3: Guidance & Automation (Future)

#### 3A. "Guide Me" Mode
**Status**: Deferred

**Use case**: Show me how to do it step-by-step
- "Guide me through creating a material in Blender"
- AI highlights UI elements, shows arrows
- Tells you what to click in sequence
- You perform the actions, AI advances

**Features**:
- Visual overlays (arrows, highlights)
- Step-by-step instructions
- Pause/resume/back controls
- Detects when you complete each step

**Model strategy**: `gpt-4o` (needs reliability for UI detection)

#### 3B. "Do It For Me" Mode
**Status**: Deferred

**Use case**: AI controls mouse/keyboard to complete task
- "Do it for me: Add a cube and scale it 2x"
- AI moves cursor, clicks, types
- Shows what it's doing in real-time
- User can interrupt anytime (ESC)

**Features**:
- Mouse/keyboard control (`@nut-tree/nut-js` or `robotjs`)
- UI element detection (OCR + vision)
- Real-time narration of actions
- Safety controls (can interrupt, undo)

**Model strategy**: `gpt-4o` (needs high accuracy, can't afford mistakes)

**Challenges**:
- macOS accessibility permissions
- Reliable UI element detection
- Handling different app layouts
- Safety (preventing destructive actions)

---

## Model Selection Strategy (Approach 1: Heuristic-based)

### Dynamic Model Switching

**gpt-4o-mini** ($0.15/$0.60 per M tokens) - Default
- Simple questions
- Basic image analysis
- Simple text edits
- Fast, cheap, 16x less than gpt-4o

**gpt-4o** ($2.50/$10 per M tokens) - Power mode
- Complex analysis
- Critical guidance/automation
- When accuracy is essential
- User can force with Cmd+Shift+/ (future)

### Detection Heuristics
```
Use gpt-4o if:
- Image attached AND question is complex
- Keywords: "complex", "detailed", "explain thoroughly"
- Guidance/automation mode (Phase 3)
- User explicitly requests it

Use gpt-4o-mini if:
- Simple text questions
- Basic image questions
- Quick edits
- Default behavior
```

---

## Web Search Strategy

### When to Use Web Search

**Always search for**:
- Time-sensitive: "latest", "new", "2024", "2025", "current", "recent"
- Lookup: "tutorial", "guide", "documentation", "how to"
- Software names: "Blender", "Figma", "Adobe" (frequently updated)

**Skip search for**:
- Math/computation: "What is 2+2?"
- Timeless concepts: "Explain Python loops"
- General programming: "What is recursion?"
- Pure definitions

### Implementation
- Tavily API for web search
- Keyword-based detection (fast, cheap)
- Search results added as context to LLM prompt
- Shows "Searching..." status during web search
- Shows "Thinking..." status for direct LLM query

---

## UI/UX Principles

### Visual Design
- **Minimal & clean**: Pills with 24px border radius
- **Inter font, 14px**: Professional, readable
- **Left-aligned growth**: Window grows to the right from cursor
- **No animations on width**: Instant resize, smooth height/border-radius transitions
- **Stacked pills**: Question in back (grayed), answer in front (white)

### Interaction Patterns
- **Cmd+/**: Toggle chat (cursor position)
- **ESC**: Close chat
- **Enter**: Send message
- **Shift+Drag**: Capture screen (Phase 2)
- **Cursor following**: Window tracks cursor movement

### Status Indicators
- **"Searching..."**: Web search in progress (horizontal shimmer)
- **"Thinking..."**: LLM processing (horizontal shimmer)
- **Typewriter**: Response appears character by character (20ms/char)
- **Error messages**: Clear, actionable (e.g., "Check API keys")

---

## Technical Stack

### Core
- **Electron**: Cross-platform desktop app
- **React + TypeScript**: UI
- **Vite**: Fast build tool

### AI/Search
- **OpenAI GPT-4o-mini/4o**: LLM (primary)
- **Tavily**: Web search API
- **Future**: Perplexity Sonar (if cost-effective)

### Utilities
- **electron-store**: Config storage
- **screenshot-desktop + sharp**: Screen capture
- **electron-globalshortcut**: Global hotkeys
- **Future**: @nut-tree/nut-js (automation)

---

## Cost Optimization

### Current Setup (Most Cost-Effective)
- **LLM**: OpenAI gpt-4o-mini ($0.15/$0.60 per M tokens)
- **Search**: Tavily (1,000 free/month, then $0.01/search)
- **Free tier**: $5 OpenAI credits (new accounts)

### Typical Costs per Query
```
Simple question (no search):
- gpt-4o-mini: ~$0.0007
- ~1,400 questions per $1

With web search:
- gpt-4o-mini: ~$0.0007
- Tavily: $0.01
- Total: ~$0.0107
- ~93 questions per $1

With gpt-4o (if needed):
- gpt-4o: ~$0.0125
- Tavily: $0.01
- Total: ~$0.0225
- ~44 questions per $1
```

### Budget Guidelines
- **$5/month**: ~250-450 questions with web search
- **$10/month**: ~900-1,000 questions
- Use mini for most queries, gpt-4o sparingly

---

## Future Considerations

### Alternative LLM Providers
- **Perplexity Sonar**: Built-in search, but more expensive
- **Claude**: Good quality, but no free tier
- **Local models**: Free, but slower and less capable

### Features to Consider
- **Conversation history**: Multi-turn conversations
- **Command palette**: Quick actions (/screenshot, /guide, etc.)
- **Hotkey customization**: User-defined shortcuts
- **App-specific contexts**: Know which app you're in
- **Settings UI**: Configure without editing files
- **Prompt templates**: Saved common questions
- **Response export**: Copy/save answers

---

## Development Phases

**Phase 1 (Current)**: ✅ MVP Q&A
- Basic cursor chat
- Web search integration
- Model selection
- Error handling

**Phase 2 (Next)**: 🚧 Visual Context
- Wire up screen capture to LLM
- Test vision capabilities
- Add text selection capture

**Phase 3 (Future)**: 🔮 Guidance & Automation
- UI element detection
- Guidance mode overlays
- Automation mode
- Safety controls

---

## Success Metrics

### User Experience
- Time to answer: < 3 seconds (without search), < 5 seconds (with search)
- Accuracy: Relevant, up-to-date answers
- Ease of use: Accessible without leaving current app

### Cost Efficiency
- Average cost per query: < $0.01
- Users stay within free tier for casual use
- Power users: < $10/month

### Technical
- Response time: Fast, responsive UI
- Reliability: Robust error handling
- Cross-platform: Works on macOS (primary), Windows, Linux (future)

