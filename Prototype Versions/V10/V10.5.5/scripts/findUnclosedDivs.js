const fs = require('fs');

const html = fs.readFileSync('F:/NeXusWeb/prototype V10/Betatesting-Report.html', 'utf8');
const lines = html.split('\n');

const stack = [];
lines.forEach((line, idx) => {
  const lineNum = idx + 1;
  // Match tags on this line
  const matches = line.matchAll(/<\/?div\b[^>]*>/gi);
  for (const m of matches) {
    const tag = m[0];
    if (tag.startsWith('</')) {
      if (stack.length > 0) {
        stack.pop();
      } else {
        console.log(`Extra closing div at line ${lineNum}: ${line}`);
      }
    } else if (!tag.endsWith('/>')) {
      stack.push({ lineNum, line });
    }
  }
});

console.log('Unclosed divs count:', stack.length);
stack.forEach(s => console.log(`Unclosed div opened at line ${s.lineNum}: ${s.line.trim()}`));
