const Store = require('electron-store');
const store = new Store();

console.log('Current config:', JSON.stringify(store.get('llm'), null, 2));
