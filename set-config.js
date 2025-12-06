const Store = require('electron-store');

// Use the same app name as the Electron app
const store = new Store({ name: 'config' });

// Get keys from command line args or environment variables
const openaiKey = process.argv[2] || process.env.OPENAI_API_KEY;
const tavilyKey = process.argv[3] || process.env.TAVILY_API_KEY;

const currentLLM = store.get('llm', {});

if (openaiKey) {
  store.set('llm', {
    ...currentLLM,
    apiKey: openaiKey,
    provider: 'openai',
    model: 'gpt-4o',
    enableWebSearch: !!tavilyKey,
  });
  console.log('✓ OpenAI API key configured');
} else {
  console.log('⚠ OpenAI API key not set');
}

if (tavilyKey) {
  store.set('llm', {
    ...store.get('llm', {}),
    webSearchApiKey: tavilyKey,
    enableWebSearch: true,
  });
  console.log('✓ Tavily API key configured');
} else {
  console.log('⚠ Tavily API key not set (web search will be disabled)');
}

console.log('\nConfiguration saved! You can now run: npm run dev');

