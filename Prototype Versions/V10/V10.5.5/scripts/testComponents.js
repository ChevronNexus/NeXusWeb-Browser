const fs = require('fs')
const path = require('path')

const srcDir = path.join(__dirname, '..', 'src')

function getFiles(dir) {
  let results = []
  const list = fs.readdirSync(dir)
  list.forEach(file => {
    const full = path.join(dir, file)
    const stat = fs.statSync(full)
    if (stat && stat.isDirectory()) {
      results = results.concat(getFiles(full))
    } else if (file.endsWith('.jsx') || file.endsWith('.js')) {
      results.push(full)
    }
  })
  return results
}

const files = getFiles(srcDir)
console.log(`Found ${files.length} source files in src/`)

let missingFiles = []

files.forEach(file => {
  const content = fs.readFileSync(file, 'utf8')
  const dir = path.dirname(file)
  
  // Find local relative imports (e.g. from './...', from '../...')
  const regex = /import\s+(?:[\w\s{},*]+from\s+)?['"](\.[^'"]+)['"]/g
  let match
  while ((match = regex.exec(content)) !== null) {
    const importPath = match[1]
    let resolved = path.resolve(dir, importPath)
    
    // Check possible extensions
    const candidates = [
      resolved,
      resolved + '.js',
      resolved + '.jsx',
      resolved + '.json',
      resolved + '.png',
      resolved + '.jpg',
      resolved + '.jpeg',
      resolved + '.svg',
      resolved + '.css',
      path.join(resolved, 'index.js'),
      path.join(resolved, 'index.jsx')
    ]
    
    const exists = candidates.some(c => fs.existsSync(c))
    if (!exists) {
      missingFiles.push({ file: path.relative(srcDir, file), importPath, resolved })
    }
  }
})

if (missingFiles.length === 0) {
  console.log('[✓] All imports and assets across all components verified successfully with 0 missing files!')
  process.exit(0)
} else {
  console.error('[✗ ERRORS FOUND] Missing import targets:')
  missingFiles.forEach(m => console.error(`  - In ${m.file}: Cannot resolve "${m.importPath}"`))
  process.exit(1)
}
