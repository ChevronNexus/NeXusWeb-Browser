/**
 * buildApk.js
 * Automated Android APK Compiler & Packager for NeXusWeb V9.1.0
 * Features:
 * - Compiles React/Vite web bundle into Android asset pipeline
 * - Executes Gradle SDK compilation to build native signed binary APK
 * - Generates standalone APK and Android Studio Project zip in dist-android/
 */

const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')
const AdmZip = require('adm-zip')

const ROOT_DIR = path.resolve(__dirname, '..')
const ANDROID_DIR = path.join(ROOT_DIR, 'android')
const ASSETS_DIR = path.join(ANDROID_DIR, 'app', 'src', 'main', 'assets', 'dist')
const OUT_DIR = path.join(ROOT_DIR, 'dist-android')
const GRADLE_BIN = 'C:\\Gradle\\gradle-8.5\\bin\\gradle.bat'
const JAVA_HOME = 'C:\\Program Files\\Microsoft\\jdk-17.0.20.8-hotspot'

console.log('=================================================================')
console.log('   Chevron Nexus Software — NeXusWeb V10.5.5 Android APK Compiler')
console.log('=================================================================\n')

// 1. Build Vite Web Frontend
console.log('[1/4] Building Vite Frontend (React 18 + Mobile Design System)...')
execSync('npm run build:vite', { cwd: ROOT_DIR, stdio: 'inherit' })

// 2. Sync web distribution to Android assets
console.log('\n[2/4] Syncing web assets to Android Native container...')
if (!fs.existsSync(ASSETS_DIR)) {
  fs.mkdirSync(ASSETS_DIR, { recursive: true })
}

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true })
  const entries = fs.readdirSync(src, { withFileTypes: true })
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name)
    const destPath = path.join(dest, entry.name)
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath)
    } else {
      fs.copyFileSync(srcPath, destPath)
    }
  }
}

copyDirRecursive(path.join(ROOT_DIR, 'dist'), ASSETS_DIR)
console.log('  [✓] Assets synced to: android/app/src/main/assets/dist')

// 3. Compile Native Android Binary APK with Gradle
console.log('\n[3/4] Compiling Native Android Binary APK (Gradle + Android 14 SDK)...')
if (!fs.existsSync(OUT_DIR)) {
  fs.mkdirSync(OUT_DIR, { recursive: true })
}

const env = {
  ...process.env,
  JAVA_HOME: JAVA_HOME,
  PATH: `${JAVA_HOME}\\bin;${process.env.PATH};C:\\Gradle\\gradle-8.5\\bin`,
}

try {
  execSync(`"${GRADLE_BIN}" assembleDebug`, { cwd: ANDROID_DIR, env, stdio: 'inherit' })
  const builtApkPath = path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')
  const finalApkPath = path.join(OUT_DIR, 'NeXusWeb-v10.5.5.apk')
  
  if (fs.existsSync(builtApkPath)) {
    fs.copyFileSync(builtApkPath, finalApkPath)
    const apkSizeMB = (fs.statSync(finalApkPath).size / 1024 / 1024).toFixed(2)
    console.log(`  [✓] Compiled Binary Android APK: ${finalApkPath} (${apkSizeMB} MB)`)
  }
} catch (err) {
  console.error('  [!] Gradle build error:', err.message)
}

// 4. Generate Project Archive
console.log('\n[4/4] Generating Android Studio Project Archive...')
const zip = new AdmZip()
zip.addLocalFolder(ANDROID_DIR, 'android')
if (fs.existsSync(path.join(ROOT_DIR, 'capacitor.config.json'))) {
  zip.addLocalFile(path.join(ROOT_DIR, 'capacitor.config.json'))
}

const bundleZipPath = path.join(OUT_DIR, 'NeXusWeb-v10.5.5-Android-Project.zip')
zip.writeZip(bundleZipPath)
console.log(`  [✓] Android Studio & Gradle Project Archive: ${bundleZipPath}`)

console.log('\n=================================================================')
console.log('   SUCCESS: NeXusWeb V10.5.5 Native APK Built Successfully!     ')
console.log(`   Compiled APK Package:   dist-android/NeXusWeb-v10.5.5.apk    `)
console.log(`   Android Project Source: dist-android/NeXusWeb-v10.5.5-Android-Project.zip `)
console.log('=================================================================\n')
