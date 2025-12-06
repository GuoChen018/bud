# Quick Start Guide

## 1. Install Dependencies ✅
Done! Dependencies are installed.

## 2. Configure API Keys

You need to set up API keys for the app to work. You have two options:

### Option A: Using Environment Variables (Recommended)
```bash
export OPENAI_API_KEY="your-openai-api-key"
export TAVILY_API_KEY="your-tavily-api-key"  # Optional, for web search
npm run config:set
```

### Option B: Using Command Line Arguments
```bash
npm run config:set -- --openai="your-openai-api-key" --tavily="your-tavily-api-key"
```

### Option C: Manual Configuration
The config is stored in `~/Library/Application Support/cursor-chat-overlay/config.json` on macOS.
You can edit it directly or use the app's settings UI (coming soon).

## 3. Run the App

### Development Mode:
```bash
npm run dev
```

This will:
- Watch TypeScript files in the main process
- Start Vite dev server for the renderer
- Launch Electron when ready

### Production Build:
```bash
npm run build
npm start
```

## Getting API Keys

- **OpenAI**: Get your API key from https://platform.openai.com/api-keys
- **Tavily** (optional): Get your API key from https://tavily.com (free tier available)

## Usage

1. Press `Cmd+/` (or `Ctrl+/` on Windows/Linux) to bring up the chat overlay
2. Type your question and press Enter
3. Use Shift+Drag to capture a screen region
4. Press Esc to close the overlay

## Troubleshooting

- If hotkeys don't work, check your system permissions (macOS may require accessibility permissions)
- If API calls fail, verify your API keys are correctly configured
- Check the console for error messages

