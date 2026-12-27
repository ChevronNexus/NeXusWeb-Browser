const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, '..', 'src');

function scanDir(dir) {
  let files = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      files = files.concat(scanDir(full));
    } else if (e.name.endsWith('.jsx') || e.name.endsWith('.js')) {
      files.push(full);
    }
  }
  return files;
}

const allFiles = scanDir(srcDir);
console.log('Auditing all JSX files for undefined tags, props, and potential issues...');

// Check each file
for (const file of allFiles) {
  const content = fs.readFileSync(file, 'utf8');

  // Check for unresolved lucide icons
  const lucideMatch = content.match(/from ['"]lucide-react['"]/);
  if (lucideMatch) {
    // Check all JSX elements <IconName
    const iconTags = [...content.matchAll(/<([A-Z][a-zA-Z0-9]+)/g)].map(m => m[1]);
    for (const tag of iconTags) {
      if (['React', 'Fragment'].includes(tag)) continue;
      // Check if tag is in file
      const isImported = new RegExp(`\\b${tag}\\b`).test(content.substring(0, content.indexOf('return') !== -1 ? content.indexOf('return') : content.length));
      if (!isImported) {
        console.log(`[CHECK] ${path.relative(srcDir, file)}: <${tag}> might not be imported before use.`);
      }
    }
  }
}
console.log('Done scanning JSX files');
