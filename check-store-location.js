const Store = require('electron-store');
const path = require('path');

const store = new Store();
console.log('Store path:', store.path);
console.log('Store data:', JSON.stringify(store.store, null, 2));
