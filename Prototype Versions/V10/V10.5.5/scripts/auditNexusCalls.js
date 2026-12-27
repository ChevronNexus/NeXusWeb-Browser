const fs = require('fs');
const path = require('path');

const preloadContent = fs.readFileSync('electron/preload.js', 'utf8');

function getFiles(dir, exts) {
  let results = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getFiles(filePath, exts));
    } else if (exts.some(ext => file.endsWith(ext))) {
      results.push(filePath);
    }
  }
  return results;
}

const srcFiles = getFiles(path.resolve('src'), ['.js', '.jsx']);
const nexusCalls = new Set();

for (const file of srcFiles) {
  const content = fs.readFileSync(file, 'utf8');
  // Match window?.nexus?.namespace?.method or window.nexus.namespace.method
  const matches = [...content.matchAll(/nexus(?:\?\.)(?:\.|\?)?([a-zA-Z0-9_$]+)(?:\?\.)(?:\.|\?)?([a-zA-Z0-9_$]+)/g)];
  for (const m of matches) {
    nexusCalls.add(`${m[1]}.${m[2]}`);
  }
}

console.log('Unique window.nexus calls in src:', [...nexusCalls].sort());

const missing = [];
for (const call of nexusCalls) {
  const [ns, method] = call.split('.');
  if (!preloadContent.includes(ns) || !preloadContent.includes(method)) {
    missing.push(call);
  }
}
console.log('Missing in preload:', missing);
