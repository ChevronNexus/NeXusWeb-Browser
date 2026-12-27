const fs = require('fs');
const path = require('path');

const electronDir = path.resolve('electron');
const files = fs.readdirSync(electronDir).filter(f => f.endsWith('.js'));

console.log('Auditing electron files for undeclared identifiers and exported functions...');

for (const file of files) {
  const filePath = path.join(electronDir, file);
  const content = fs.readFileSync(filePath, 'utf8');

  // Check require statements
  const reqMatches = [...content.matchAll(/require\(['"]([^'"]+)['"]\)/g)];
  for (const rm of reqMatches) {
    const reqPath = rm[1];
    if (reqPath.startsWith('.')) {
      const resolved = path.resolve(electronDir, reqPath.endsWith('.js') ? reqPath : reqPath + '.js');
      if (!fs.existsSync(resolved)) {
        console.error(`[BROKEN REQUIRE] in ${file}: cannot find ${reqPath}`);
      }
    }
  }

  // Check exported functions vs required functions
  // E.g., const { foo } = require('./bar')
  const destructureMatches = [...content.matchAll(/const\s*{\s*([^}]+)\s*}\s*=\s*require\(['"](\.[^'"]+)['"]\)/g)];
  for (const dm of destructureMatches) {
    const symbols = dm[1].split(',').map(s => s.trim()).filter(Boolean);
    const reqPath = dm[2];
    const resolved = path.resolve(electronDir, reqPath.endsWith('.js') ? reqPath : reqPath + '.js');
    if (fs.existsSync(resolved)) {
      const targetContent = fs.readFileSync(resolved, 'utf8');
      for (const sym of symbols) {
        // Look for exports.sym = or module.exports = { ... sym ... } or function sym
        const hasExport = targetContent.includes(`exports.${sym}`) ||
                          targetContent.includes(`module.exports.${sym}`) ||
                          new RegExp(`module\\.exports\\s*=\\s*{[\\s\\S]*?\\b${sym}\\b`).test(targetContent) ||
                          new RegExp(`exports\\s*=\\s*{[\\s\\S]*?\\b${sym}\\b`).test(targetContent);
        if (!hasExport) {
          console.warn(`[POTENTIAL EXPORT MISMATCH] ${file} requires { ${sym} } from ${reqPath}, but ${sym} might not be exported from ${path.basename(resolved)}`);
        }
      }
    }
  }
}

console.log('Finished electron export audit.');
