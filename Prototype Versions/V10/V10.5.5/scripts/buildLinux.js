const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')
const AdmZip = require('adm-zip')

console.log('=================================================================')
console.log('   Chevron Nexus Software — NeXusWeb Linux Package Builder       ')
console.log('=================================================================')

const rootDir = path.join(__dirname, '..')
const distLinuxDir = path.join(rootDir, 'dist-linux')
const appLinuxDir = path.join(distLinuxDir, 'NeXusWeb-linux-x64')
const desktopFile = path.join(rootDir, 'nexusweb.desktop')
const installSh = path.join(rootDir, 'scripts', 'install-linux.sh')

try { execSync('taskkill /F /IM "electron.exe" /T 2>nul', { stdio: 'ignore' }) } catch (e) {}
try { execSync('taskkill /F /IM "NeXusWeb.exe" /T 2>nul', { stdio: 'ignore' }) } catch (e) {}

// 1. Ensure dist-linux directory exists
if (!fs.existsSync(distLinuxDir)) {
  fs.mkdirSync(distLinuxDir, { recursive: true })
}
if (fs.existsSync(appLinuxDir)) {
  try {
    execSync(`rd /s /q "${appLinuxDir}" 2>nul`, { stdio: 'ignore' })
  } catch (e) {}
}

// 2. Build Vite Frontend
console.log('\n[1/4] Building Vite Frontend (React 18 + Design System)...')
execSync('npm run build:vite', { cwd: rootDir, stdio: 'inherit' })

// 3. Package Electron for Linux x64
console.log('\n[2/4] Packaging NeXusWeb for Linux x64 (Electron 28.3.3)...')
const tempOutDir = path.join(rootDir, 'dist-linux-pkg')
if (fs.existsSync(tempOutDir)) {
  try { execSync(`rd /s /q "${tempOutDir}" 2>nul`, { stdio: 'ignore' }) } catch (e) {}
}

const packCmd = `npx electron-packager . "NeXusWeb" --platform=linux --arch=x64 --icon="src/assets/logo.png" --electron-version=28.3.3 --out="dist-linux-pkg" --overwrite --asar --ignore="^/(dist-electron|dist-linux|dist-linux-pkg|dist-android|android|scripts|locales|resources|\\.git|\\.vite)(/|$)|\\.(exe|dll|pak|dat|bin|cer)$"`
execSync(packCmd, { cwd: rootDir, stdio: 'inherit' })

const packagedApp = path.join(tempOutDir, 'NeXusWeb-linux-x64')
if (fs.existsSync(appLinuxDir)) {
  try { execSync(`rd /s /q "${appLinuxDir}" 2>nul`, { stdio: 'ignore' }) } catch (e) {}
}
try {
  fs.cpSync(packagedApp, appLinuxDir, { recursive: true })
} catch (e) {
  execSync(`xcopy /E /I /Y "${packagedApp}" "${appLinuxDir}"`, { stdio: 'ignore' })
}
try { fs.rmSync(tempOutDir, { recursive: true, force: true }) } catch (e) {}

// 4. Copy Desktop Entry & Installer Scripts
console.log('\n[3/4] Copying Linux desktop integration & launcher scripts...')
if (fs.existsSync(desktopFile) && fs.existsSync(appLinuxDir)) {
  fs.copyFileSync(desktopFile, path.join(appLinuxDir, 'nexusweb.desktop'))
}
if (fs.existsSync(installSh) && fs.existsSync(appLinuxDir)) {
  fs.copyFileSync(installSh, path.join(appLinuxDir, 'install.sh'))
}

// Write standalone runner script
const runnerScript = `#!/usr/bin/env bash
SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
export ELECTRON_DISABLE_SECURITY_WARNINGS=true
exec "$SCRIPT_DIR/NeXusWeb" "$@"
`
if (fs.existsSync(appLinuxDir)) {
  fs.writeFileSync(path.join(appLinuxDir, 'nexusweb.sh'), runnerScript, { encoding: 'utf8', mode: 0o755 })
}

// 5. Create Standalone Linux Archive (.zip)
console.log('\n[4/4] Generating Standalone Linux Distribution Archive...')
const zipOut = path.join(distLinuxDir, 'NeXusWeb-v10.5.5-linux-x64.zip')
if (fs.existsSync(zipOut)) {
  fs.unlinkSync(zipOut)
}
const zip = new AdmZip()
zip.addLocalFolder(appLinuxDir)
zip.writeZip(zipOut)
const zipSizeMb = (fs.statSync(zipOut).size / (1024 * 1024)).toFixed(2)

// Write Manifest
const manifest = {
  appName: 'NeXusWeb',
  version: '10.5.5',
  platform: 'linux',
  arch: 'x64',
  executable: 'NeXusWeb',
  launcher: 'nexusweb.sh',
  desktopEntry: 'nexusweb.desktop',
  installer: 'install.sh',
  archive: 'NeXusWeb-v10.5.5-linux-x64.zip',
  sizeMB: parseFloat(zipSizeMb),
  buildDate: new Date().toISOString()
}

fs.writeFileSync(path.join(distLinuxDir, 'linux-manifest.json'), JSON.stringify(manifest, null, 2), 'utf8')

console.log('\n=================================================================')
console.log('   SUCCESS: NeXusWeb v10.5.5 for Linux Built Successfully!       ')
console.log(`   Standalone App:     dist-linux/NeXusWeb-linux-x64/             `)
console.log(`   Distribution ZIP:   dist-linux/NeXusWeb-v10.5.5-linux-x64.zip (${zipSizeMb} MB) `)
console.log(`   Desktop Launcher:   dist-linux/NeXusWeb-linux-x64/nexusweb.desktop `)
console.log(`   Installer Script:   dist-linux/NeXusWeb-linux-x64/install.sh   `)
console.log('=================================================================\n')
