const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { execSync, execFileSync } = require('child_process')
const AdmZip = require('adm-zip')

// Disable Electron ASAR fs patching when running build scripts under ELECTRON_RUN_AS_NODE=1
process.noAsar = true

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'))
const VERSION = pkg.version || '10.5.5'
const APP_NAME = 'NeXusWeb'
const PACK_NAME = 'NeXusWeb-V10.5.5'
const EXE_NAME = `${PACK_NAME}.exe`
const ELECTRON_VER = (pkg.devDependencies && pkg.devDependencies.electron) || '28.3.3'

console.log('=================================================================')
console.log(`   Chevron Nexus Software — ${APP_NAME} V${VERSION} Setup & Updater Builder`)
console.log('=================================================================')

const rootDir = path.join(__dirname, '..')
const distElectronDir = path.join(rootDir, 'dist-electron')
const appDir = path.join(distElectronDir, `${PACK_NAME}-win32-x64`)
const payloadZip = path.join(distElectronDir, 'app-payload.zip')
const setupExeOut = path.join(distElectronDir, `NeXusWeb-Setup-v${VERSION}.exe`)
const setupExeAlias = path.join(distElectronDir, 'setup.exe')
const csSetupSource = path.join(rootDir, 'scripts', 'SetupInstaller.cs')
const csUninstallerSource = path.join(rootDir, 'scripts', 'Uninstaller.cs')
const csUpdaterSource = path.join(rootDir, 'scripts', 'Updater.cs')
const icoPath = path.join(rootDir, 'src', 'assets', 'app.ico')
const cscPath = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'
const appManifestPath = path.join(rootDir, 'scripts', 'app.manifest')

const runAsNodeEnv = process.versions.electron
  ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
  : process.env

function runNodeScript(scriptPath, args = []) {
  execFileSync(process.execPath, [scriptPath, ...args], {
    cwd: rootDir,
    env: runAsNodeEnv,
    stdio: 'inherit',
  })
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256')
  const fd = fs.openSync(filePath, 'r')
  const buf = Buffer.alloc(1024 * 1024)
  try {
    let bytesRead
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytesRead))
    }
  } finally {
    fs.closeSync(fd)
  }
  return hash.digest('hex')
}

if (!fs.existsSync(distElectronDir)) {
  fs.mkdirSync(distElectronDir, { recursive: true })
}

const selfExe = path.basename(process.execPath).toLowerCase()
for (const im of ['setup.exe', `NeXusWeb-Setup-v${VERSION}.exe`, 'uninstaller.exe', 'updater.exe', EXE_NAME, 'NeXusWeb-V10.5.exe', 'NeXusWeb-V10.exe', 'NeXusWeb-V9.exe', 'electron.exe']) {
  if (im.toLowerCase() === selfExe) continue
  try { execSync(`taskkill /F /IM "${im}" /T 2>nul`, { stdio: 'ignore' }) } catch (e) {}
}

const tempPackager = path.join(process.env.LOCALAPPDATA || '', 'Temp', 'electron-packager')
if (fs.existsSync(tempPackager)) {
  try { fs.rmSync(tempPackager, { recursive: true, force: true }) } catch (e) {}
}

// 1. Always rebuild Vite frontend (never skip on stale timestamp)
console.log('\n[1/6] Building Vite Frontend (React 18 + Design System)...')
const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js')
runNodeScript(viteBin, ['build'])

// 2. Package Electron App cleanly (exclude dev/source/legacy artifacts, unpack node-pty)
console.log(`\n[2/6] Packaging ${APP_NAME} Standalone Binary (Electron ${ELECTRON_VER} x64)...`)
const packager = require('electron-packager')
const ignorePatterns = [
  /^\/(dist-electron|dist-linux|dist-android|android|scripts|locales|resources|\.git|\.vite)(\/|$)/,
  /^\/src\/(components|utils|App\.jsx|index\.css|main\.jsx)$/,
  /^\/[^/]+\.(exe|dll|pak|dat|bin|cer)$/i,
  /^\/LICENSES\.chromium\.html$/i,
  /^\/vk_swiftshader_icd\.json$/i,
  /^\/version$/i,
]

async function main() {
  const hasPtyRelease = fs.existsSync(path.join(rootDir, 'node_modules', 'node-pty', 'build', 'Release')) ||
                        fs.existsSync(path.join(rootDir, 'node_modules', 'node-pty', 'prebuilds', 'win32-x64'))
  if (!hasPtyRelease) {
    console.log('  [i] node-pty prebuilt/Release binary not found; ignoring node-pty.')
    ignorePatterns.push(/^\/node_modules\/node-pty(\/|$)/)
  }

  const appPaths = await packager({
    dir: rootDir,
    name: PACK_NAME,
    platform: 'win32',
    arch: 'x64',
    icon: icoPath,
    electronVersion: ELECTRON_VER,
    out: distElectronDir,
    overwrite: true,
    asar: hasPtyRelease ? { unpackDir: 'node_modules/node-pty' } : true,
    derefSymlinks: true,
    ignore: ignorePatterns,
  })
  console.log('  [OK] Packaged to:', appPaths.join(', '))

  // Report app.asar size so bloat regressions are immediately visible
  const asarPath = path.join(appDir, 'resources', 'app.asar')
  if (fs.existsSync(asarPath)) {
    console.log(`  [OK] app.asar size: ${(fs.statSync(asarPath).size / (1024 * 1024)).toFixed(2)} MB`)
  }

  // 3. Compile Standalone uninstaller.exe & updater.exe into appDir
  console.log('\n[3/6] Compiling Standalone uninstaller.exe and updater.exe...')
  const logoDataScript = path.join(rootDir, 'scripts', 'generateLogoData.js')
  runNodeScript(logoDataScript)
  const logoDataCs = path.join(rootDir, 'scripts', 'LogoData.cs')

  const uninstallerOut = path.join(appDir, 'uninstaller.exe')
  const updaterOut = path.join(appDir, 'updater.exe')

  let uninstallerCmd = `"${cscPath}" /target:winexe /optimize+ /platform:x64 /out:"${uninstallerOut}"`
  if (fs.existsSync(icoPath)) uninstallerCmd += ` /win32icon:"${icoPath}"`
  if (fs.existsSync(appManifestPath)) uninstallerCmd += ` /win32manifest:"${appManifestPath}"`
  uninstallerCmd += ` /r:System.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:Microsoft.CSharp.dll "${logoDataCs}" "${csUninstallerSource}"`
  execSync(uninstallerCmd, { cwd: rootDir, stdio: 'inherit' })
  console.log('  [OK] uninstaller.exe compiled successfully.')

  let updaterCmd = `"${cscPath}" /target:winexe /optimize+ /platform:x64 /out:"${updaterOut}"`
  if (fs.existsSync(icoPath)) updaterCmd += ` /win32icon:"${icoPath}"`
  if (fs.existsSync(appManifestPath)) updaterCmd += ` /win32manifest:"${appManifestPath}"`
  updaterCmd += ` /r:System.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "${csUpdaterSource}"`
  execSync(updaterCmd, { cwd: rootDir, stdio: 'inherit' })
  console.log('  [OK] updater.exe compiled successfully.')

  fs.copyFileSync(uninstallerOut, path.join(distElectronDir, 'uninstaller.exe'))
  fs.copyFileSync(updaterOut, path.join(distElectronDir, 'updater.exe'))

  // 4. Compress Packaged App into Payload ZIP
  console.log('\n[4/6] Compressing Complete Binary Payload into app-payload.zip...')
  if (fs.existsSync(payloadZip)) {
    fs.unlinkSync(payloadZip)
  }

  try {
    execSync(`tar -a -c -f "${payloadZip}" -C "${appDir}" .`, { cwd: rootDir, stdio: 'inherit' })
  } catch (err) {
    const zip = new AdmZip()
    zip.addLocalFolder(appDir)
    zip.writeZip(payloadZip)
  }
  const zipSizeMb = (fs.statSync(payloadZip).size / (1024 * 1024)).toFixed(2)
  console.log(`[OK] Payload archive created: ${zipSizeMb} MB`)

  // 5. Compile Standalone C# Setup & Upgrader Executable
  console.log(`\n[5/6] Compiling Standalone Windows Setup & Upgrader (${path.basename(setupExeOut)})...`)
  let cscCmd = `"${cscPath}" /target:winexe /optimize+ /platform:x64 /out:"${setupExeOut}"`
  if (fs.existsSync(icoPath)) cscCmd += ` /win32icon:"${icoPath}"`
  if (fs.existsSync(appManifestPath)) cscCmd += ` /win32manifest:"${appManifestPath}"`
  cscCmd += ` /r:System.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:Microsoft.CSharp.dll`
  cscCmd += ` /resource:"${payloadZip}",ChevronNexus.NeXusWeb.Setup.app-payload.zip`
  cscCmd += ` "${logoDataCs}" "${csSetupSource}"`
  execSync(cscCmd, { cwd: rootDir, stdio: 'inherit' })

  fs.copyFileSync(setupExeOut, setupExeAlias)
  const fixScriptSrc = path.join(rootDir, 'scripts', 'Fix-SmartAppControl.cmd')
  if (fs.existsSync(fixScriptSrc)) fs.copyFileSync(fixScriptSrc, path.join(distElectronDir, 'Fix-SmartAppControl.cmd'))
  const fixSecScriptSrc = path.join(rootDir, 'scripts', 'Fix-Windows-Security-SmartAppControl.bat')
  if (fs.existsSync(fixSecScriptSrc)) fs.copyFileSync(fixSecScriptSrc, path.join(distElectronDir, 'Fix-Windows-Security-SmartAppControl.bat'))

  // Sign binaries
  console.log('\n[*] Applying Authenticode Digital Signature (Chevron Nexus Software)...')
  try {
    execSync('powershell -ExecutionPolicy Bypass -File scripts/signBinaries.ps1', { cwd: rootDir, stdio: 'inherit' })
  } catch (e) {
    console.log('[!] Warning during signing:', e.message)
  }

  // Recompute size & SHA-256 AFTER signing so manifest hash matches final signed binary
  const exeSizeMb = (fs.statSync(setupExeOut).size / (1024 * 1024)).toFixed(2)
  const setupSha256 = sha256File(setupExeOut)
  console.log(`[OK] Final Setup Binary: ${exeSizeMb} MB (SHA-256: ${setupSha256})`)

  // 6. Generate Setup & Auto-Update Manifest
  console.log('\n[6/6] Generating Setup & GitHub Updater Manifest (setup-manifest.json)...')
  const manifest = {
    appName: APP_NAME,
    version: VERSION,
    releaseChannel: 'stable-final-electron',
    publisher: 'Chevron Nexus Software',
    tagline: 'Final Electron Edition — Security Hardened, Real Tab Hibernation, Offline 2FA, Clean Lean Packaging & Full Multi-Window Sync',
    executable: EXE_NAME,
    setupFile: path.basename(setupExeOut),
    setupSizeMB: parseFloat(exeSizeMb),
    setupSha256,
    platform: 'win32',
    arch: 'x64',
    electronVersion: ELECTRON_VER,
    buildDate: new Date().toISOString(),
    githubRepo: 'https://github.com/ChevronNexus/NeXusWeb-Browser',
    githubApiReleases: 'https://api.github.com/repos/ChevronNexus/NeXusWeb-Browser/releases/latest',
    downloadUrl: `https://github.com/ChevronNexus/NeXusWeb-Browser/releases/download/v${VERSION}/${path.basename(setupExeOut)}`,
    minimumOS: 'Windows 10 / Windows 11 (x64)',
    features: [
      'Lean Packaged App (eliminated ~332 MB legacy binary bloat from app.asar)',
      'DPAPI/safeStorage Encrypted Password Vault & Sync Recovery Phrase',
      'True Offline Base32 TOTP 2FA with Local QR Generation & Session Revocation',
      'Embedded Sync Server WebSocket Invalidations & Send Tab Support',
      'Windows D3D11 Hardware Video Decode & Clean Native Chromium Fingerprint',
      'Honest Memory Telemetry (app.getAppMetrics) & Real Tab Hibernation',
      'Fixed Chrome VPN/Proxy Extension Bridge Auth & Multi-Window Isolation',
      'Single-Instance Lock, Atomic JSON Storage & Hardened HTTPS Auto-Updater',
    ],
  }

  fs.writeFileSync(
    path.join(distElectronDir, 'setup-manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  )

  console.log('\n=================================================================')
  console.log(`   SUCCESS: ${APP_NAME} V${VERSION} Setup, Updater & Uninstaller Built!`)
  console.log(`   Standalone Setup: dist-electron/${path.basename(setupExeOut)}`)
  console.log('   Standard Alias:   dist-electron/setup.exe')
  console.log('   Uninstaller:      dist-electron/uninstaller.exe')
  console.log('   Updater:          dist-electron/updater.exe')
  console.log(`   Unpacked App:     dist-electron/${PACK_NAME}-win32-x64`)
  console.log('   Manifest:         dist-electron/setup-manifest.json')
  console.log('=================================================================\n')
}

main().catch((err) => {
  console.error('[FATAL] Build failed:', err)
  process.exit(1)
})
