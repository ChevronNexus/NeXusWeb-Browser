const fs = require('fs')
const path = require('path')

const srcDir = path.join(__dirname, '..', 'src')

function scanDir(dir) {
  let files = []
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const e of entries) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) {
      files = files.concat(scanDir(full))
    } else if (e.name.endsWith('.jsx') || e.name.endsWith('.js')) {
      files.push(full)
    }
  }
  return files
}

const allFiles = scanDir(srcDir)
console.log('Validating JSX identifier definitions across ' + allFiles.length + ' files...')

let errors = []

for (const file of allFiles) {
  const content = fs.readFileSync(file, 'utf8')
  
  const imported = new Set()
  
  // Collect all imported symbols
  const importMatches = content.matchAll(/import\s+([\s\S]*?)\s+from\s+['"][^'"]+['"]/g)
  for (const match of importMatches) {
    const clause = match[1].trim()
    if (clause.startsWith('{')) {
      const inside = clause.replace(/[{}]/g, '')
      inside.split(',').forEach(s => {
        const parts = s.trim().split(/\s+as\s+/)
        const name = parts[parts.length - 1].trim()
        if (name) imported.add(name)
      })
    } else if (clause.includes('{')) {
      const [defaultImport, named] = clause.split('{')
      if (defaultImport.replace(',', '').trim()) imported.add(defaultImport.replace(',', '').trim())
      named.replace('}', '').split(',').forEach(s => {
        const parts = s.trim().split(/\s+as\s+/)
        const name = parts[parts.length - 1].trim()
        if (name) imported.add(name)
      })
    } else {
      if (clause) imported.add(clause)
    }
  }
  
  // Local declarations
  const localDecls = content.matchAll(/(?:const|let|var|function|class)\s+([a-zA-Z0-9_$]+)/g)
  for (const match of localDecls) {
    imported.add(match[1])
  }

  // JSX opening tags: <Tag
  const jsxTags = content.matchAll(/<([A-Z][a-zA-Z0-9_]*)/g)
  for (const match of jsxTags) {
    const tag = match[1]
    if (!imported.has(tag)) {
      errors.push({
        file: path.relative(srcDir, file),
        tag,
        line: content.substring(0, match.index).split('\n').length
      })
    }
  }
}

if (errors.length === 0) {
  console.log('[✓] All JSX tags and components are properly defined and imported!')
} else {
  console.error('[✗ ERRORS FOUND] Missing component/icon definitions:')
  errors.forEach(e => console.error(`  - ${e.file}:${e.line} -> <${e.tag}> is NOT imported or defined!`))
  process.exit(1)
}
