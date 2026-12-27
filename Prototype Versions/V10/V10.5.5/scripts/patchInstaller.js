const fs = require('fs');
const path = require('path');

const targetFile = path.join(__dirname, 'SetupInstaller.cs');
let content = fs.readFileSync(targetFile, 'utf8');

content = content.replace(/NeXusWeb-V7/g, 'NeXusWeb-V8');
content = content.replace(/NeXusWeb V7/g, 'NeXusWeb V8');
content = content.replace(/AssemblyVersion\("7\.0\.0\.0"\)/g, 'AssemblyVersion("8.1.0.0")');
content = content.replace(/AssemblyFileVersion\("7\.0\.0\.0"\)/g, 'AssemblyFileVersion("8.1.0.0")');
content = content.replace(/"7\.0\.0"/g, '"8.1.0"');
content = content.replace(/v7\.5\.0/g, 'v8.1.0');
content = content.replace(/v7\.1\.0/g, 'v8.1.0');
content = content.replace(/v7\.0/g, 'v8.1.0');
content = content.replace(/V7\.5\.0/g, 'V8.1.0');
content = content.replace(/V7\.0/g, 'V8.1.0');

fs.writeFileSync(targetFile, content, 'utf8');
console.log('[✓] SetupInstaller.cs patched successfully for NeXusWeb V8.1.0');
