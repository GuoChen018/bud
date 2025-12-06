# 🚀 Quick Setup Steps

## Step 1: Get Your API Keys

### OpenAI API Key (Required):
1. Go to https://platform.openai.com/api-keys
2. Sign up or log in
3. Click "Create new secret key"
4. Copy the key (starts with `sk-`)
5. You get $5 in free credits (lasts ~200-400 chats with GPT-4o)

### Tavily API Key (Optional but Recommended):
1. Go to https://tavily.com
2. Sign up for free
3. Get your API key from dashboard
4. Free tier: 1,000 credits/month (≈500 searches)

## Step 2: Configure API Keys

After you have your keys, run:

```bash
export OPENAI_API_KEY="sk-your-key-here"
export TAVILY_API_KEY="tvly-your-key-here"
npm run config:set
```

Or use the direct command:
```bash
npm run config:set -- --openai="sk-your-key" --tavily="tvly-your-key"
```

## Step 3: Run the App

```bash
npm run dev
```

This will start the app and you can test it!

## Step 4: Test It

1. Press `Cmd+/` (Mac) or `Ctrl+/` (Windows/Linux) to open the overlay
2. Try asking: "What's new in Blender 4.0?"
3. Use Shift+Drag to capture screen regions
4. Press Esc to close

---

**Note:** On macOS, you may need to grant Accessibility permissions for hotkeys to work.
Go to: System Preferences → Security & Privacy → Privacy → Accessibility → Add Electron

