const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { execSync, execFileSync } = require('child_process')

const rootDir = path.join(__dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'))
const VERSION = pkg.version || '11.0.0'

const distReleaseDir = path.join(rootDir, 'dist-release')
const appDir = path.join(distReleaseDir, 'NeXusWeb-V11-win32-x64')
const payloadZip = path.join(distReleaseDir, 'app-payload.zip')
const setupExeOut = path.join(distReleaseDir, `NeXusWeb-Setup-v${VERSION}.exe`)
const setupExeAlias = path.join(distReleaseDir, 'setup.exe')

const v11ExeSrc = path.join(rootDir, 'NeXusWeb-V11.exe')
const wv2DllSrc = path.join(rootDir, 'WebView2Loader.dll')
const csSetupSource = path.join(__dirname, 'SetupInstaller.cs')
const csUninstallerSource = path.join(__dirname, 'Uninstaller.cs')
const csUpdaterSource = path.join(__dirname, 'Updater.cs')
const icoPath = path.join(rootDir, 'src-tauri', 'icons', 'icon.ico')
const appManifestPath = path.join(__dirname, 'app.manifest')
const cscPath = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'

function sha256File(filePath) {
  const hash = crypto.createHash('sha256')
  const fd = fs.openSync(filePath, 'r')
  const buf = Buffer.alloc(1024 * 1024)
  try {
    let n
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, n))
    }
  } finally {
    fs.closeSync(fd)
  }
  return hash.digest('hex')
}

if (!fs.existsSync(v11ExeSrc)) throw new Error(`Missing ${v11ExeSrc}`)
if (!fs.existsSync(wv2DllSrc)) throw new Error(`Missing ${wv2DllSrc}`)

if (fs.existsSync(appDir)) fs.rmSync(appDir, { recursive: true, force: true })
fs.mkdirSync(appDir, { recursive: true })

console.log('[1/4] Staging NeXusWeb-V11.exe + WebView2Loader.dll...')
fs.copyFileSync(v11ExeSrc, path.join(appDir, 'NeXusWeb-V11.exe'))
fs.copyFileSync(wv2DllSrc, path.join(appDir, 'WebView2Loader.dll'))

console.log('[2/4] Compiling uninstaller.exe & updater.exe...')
execFileSync(process.execPath, [path.join(__dirname, 'generateLogoData.js')], { cwd: rootDir, stdio: 'inherit' })
const logoDataCs = path.join(__dirname, 'LogoData.cs')

const uninstallerOut = path.join(appDir, 'uninstaller.exe')
const updaterOut = path.join(appDir, 'updater.exe')

execFileSync(cscPath, [
  '/target:winexe', '/optimize+', '/platform:x64', `/out:${uninstallerOut}`,
  ...(fs.existsSync(icoPath) ? [`/win32icon:${icoPath}`] : []),
  ...(fs.existsSync(appManifestPath) ? [`/win32manifest:${appManifestPath}`] : []),
  '/r:System.dll', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:Microsoft.CSharp.dll',
  logoDataCs, csUninstallerSource,
], { cwd: rootDir, stdio: 'inherit' })

execFileSync(cscPath, [
  '/target:winexe', '/optimize+', '/platform:x64', `/out:${updaterOut}`,
  ...(fs.existsSync(icoPath) ? [`/win32icon:${icoPath}`] : []),
  ...(fs.existsSync(appManifestPath) ? [`/win32manifest:${appManifestPath}`] : []),
  '/r:System.dll', '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll',
  csUpdaterSource,
], { cwd: rootDir, stdio: 'inherit' })

// Also place updater.exe & uninstaller.exe beside root NeXusWeb-V11.exe
fs.copyFileSync(uninstallerOut, path.join(rootDir, 'uninstaller.exe'))
fs.copyFileSync(updaterOut, path.join(rootDir, 'updater.exe'))
fs.copyFileSync(uninstallerOut, path.join(distReleaseDir, 'uninstaller.exe'))
fs.copyFileSync(updaterOut, path.join(distReleaseDir, 'updater.exe'))

console.log('[3/4] Compressing payload ZIP...')
if (fs.existsSync(payloadZip)) fs.unlinkSync(payloadZip)
execSync(`tar -a -c -f "${payloadZip}" -C "${appDir}" .`, { cwd: rootDir, stdio: 'inherit' })

console.log(`[4/4] Compiling NeXusWeb-Setup-v${VERSION}.exe...`)
execFileSync(cscPath, [
  '/target:winexe', '/optimize+', '/platform:x64', `/out:${setupExeOut}`,
  ...(fs.existsSync(icoPath) ? [`/win32icon:${icoPath}`] : []),
  ...(fs.existsSync(appManifestPath) ? [`/win32manifest:${appManifestPath}`] : []),
  `/resource:${payloadZip},NeXusWebSetup.app-payload.zip`,
  '/r:System.dll', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll',
  '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll', '/r:Microsoft.CSharp.dll',
  logoDataCs, csSetupSource,
], { cwd: rootDir, stdio: 'inherit' })

fs.copyFileSync(setupExeOut, setupExeAlias)
const setupSha256 = sha256File(setupExeOut)
const setupSizeMB = (fs.statSync(setupExeOut).size / (1024 * 1024)).toFixed(2)

const manifest = {
  version: VERSION,
  setupExe: path.basename(setupExeOut),
  setupSha256,
  sizeMB: Number(setupSizeMB),
  builtAt: new Date().toISOString(),
  silentUpgradeArgs: '/SILENT /UPDATE',
}
fs.writeFileSync(path.join(distReleaseDir, 'setup-manifest.json'), JSON.stringify(manifest, null, 2))
console.log(`\n[OK] ${path.basename(setupExeOut)} (${setupSizeMB} MB)`)
console.log(`[OK] SHA-256: ${setupSha256}`)
