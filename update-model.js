const Store = require('electron-store');
const store = new Store({ name: 'config' });

const current = store.get('llm');
store.set('llm', {
  ...current,
  model: 'gpt-4o-mini'
});

console.log('✓ Updated to gpt-4o-mini (16x cheaper!)');
console.log('Current config:', store.get('llm'));
