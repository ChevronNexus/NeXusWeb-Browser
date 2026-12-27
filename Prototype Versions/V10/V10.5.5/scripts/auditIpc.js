const fs = require('fs');
const path = require('path');

const preloadContent = fs.readFileSync('electron/preload.js', 'utf8');

// Extract all ipcRenderer.invoke/send calls from preload
const invokeMatches = [...preloadContent.matchAll(/ipcRenderer\.invoke\(['"]([^'"]+)['"]/g)].map(m => m[1]);
const sendMatches = [...preloadContent.matchAll(/ipcRenderer\.send\(['"]([^'"]+)['"]/g)].map(m => m[1]);

// Collect all handle / on in main.js and other electron files
const electronDir = path.resolve('electron');
const electronFiles = fs.readdirSync(electronDir).filter(f => f.endsWith('.js'));
let allMainHandlers = [];
for (const file of electronFiles) {
  const content = fs.readFileSync(path.join(electronDir, file), 'utf8');
  const handles = [...content.matchAll(/ipcMain\.handle\(['"]([^'"]+)['"]/g)].map(m => m[1]);
  const ons = [...content.matchAll(/ipcMain\.on\(['"]([^'"]+)['"]/g)].map(m => m[1]);
  allMainHandlers.push(...handles, ...ons);
}
allMainHandlers = [...new Set(allMainHandlers)];

console.log('Total preload invoke calls:', invokeMatches.length);
console.log('Total preload send calls:', sendMatches.length);
console.log('Total main ipc handlers:', allMainHandlers.length);

const missingInvokes = invokeMatches.filter(ch => !allMainHandlers.includes(ch));
const missingSends = sendMatches.filter(ch => !allMainHandlers.includes(ch));

console.log('Missing invoke handlers in main:', missingInvokes);
console.log('Missing send handlers in main:', missingSends);
