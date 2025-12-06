# Cursor Chat Overlay

A cross-platform desktop application that provides an AI chat overlay accessible via keyboard shortcut, with screen capture and web search capabilities.

## Features

- 🎯 **Cursor-based overlay**: Press `Cmd+/` (or `Ctrl+/`) to bring up chat at your cursor
- 📷 **Screen capture**: Shift+drag to capture screen regions and send to AI
- 🔍 **Web search**: Automatically searches the web for up-to-date information
- 💬 **AI chat**: Powered by OpenAI GPT-4o with vision support

## Setup

1. Install dependencies:
```bash
npm install
```

2. Configure API keys:
   - OpenAI API key (required)
   - Tavily API key (optional, for web search)

3. Run in development:
```bash
npm run dev
```

4. Build for production:
```bash
npm run build
npm start
```

## Configuration

API keys can be configured through the app settings (coming soon) or by editing the config file directly.

## Development

- `npm run dev` - Run both main and renderer in watch mode
- `npm run dev:main` - Watch main process only
- `npm run dev:renderer` - Watch renderer process only
- `npm run build` - Build for production
- `npm start` - Run built app

## License

MIT

