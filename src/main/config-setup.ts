import { setLLMConfig } from '../shared/config';

// Simple script to configure API keys
// Usage: node dist/main/config-setup.js

const args = process.argv.slice(2);

if (args.length === 0) {
  console.log(`
Usage:
  npm run config:set -- --openai YOUR_OPENAI_KEY [--anthropic YOUR_ANTHROPIC_KEY] [--tavily YOUR_TAVILY_KEY]
  
Or set environment variables:
  OPENAI_API_KEY=your_key
  ANTHROPIC_API_KEY=your_key
  TAVILY_API_KEY=your_key
  
Then run: npm run config:set
`);
  process.exit(0);
}

const openaiKey = args.find(arg => arg.startsWith('--openai='))?.split('=')[1] || process.env.OPENAI_API_KEY;
const anthropicKey = args.find(arg => arg.startsWith('--anthropic='))?.split('=')[1] || process.env.ANTHROPIC_API_KEY;
const tavilyKey = args.find(arg => arg.startsWith('--tavily='))?.split('=')[1] || process.env.TAVILY_API_KEY;

if (openaiKey) {
  setLLMConfig({ apiKey: openaiKey });
  console.log('✓ OpenAI API key configured');
} else {
  console.log('⚠ OpenAI API key not set');
}

if (anthropicKey) {
  setLLMConfig({ anthropicApiKey: anthropicKey });
  console.log('✓ Anthropic API key configured (for Guide Me mode)');
} else {
  console.log('⚠ Anthropic API key not set (Guide Me will fall back to GPT-4o)');
}

if (tavilyKey) {
  setLLMConfig({ webSearchApiKey: tavilyKey });
  console.log('✓ Tavily API key configured');
} else {
  console.log('⚠ Tavily API key not set (web search will be disabled)');
}

console.log('\nConfiguration saved! You can now run: npm run dev');

