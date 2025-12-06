const Store = require('electron-store');
const store = new Store();

const llmConfig = store.get('llm');
console.log('=== Stored LLM Config ===');
console.log(JSON.stringify(llmConfig, null, 2));
console.log('\n=== Has API Key? ===');
console.log('apiKey exists:', !!llmConfig?.apiKey);
console.log('apiKey length:', llmConfig?.apiKey?.length);
