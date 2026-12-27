/**
 * updateManager.js - NeXusWeb V10.5.5
 * Hardened GitHub Releases Auto-Updater Engine
 * - Reads CURRENT_VERSION dynamically from app.getVersion() / package.json
 * - Enforces HTTPS-only release downloads with redirect limit
 * - Adds real cancelDownload() support
 * - Verifies SHA-256 digest (when provided in release notes/manifest) before executing installer
 * - Cleans up partial temp files on failure or abort
 */

const fs = require('fs')
const path = require('path')
const https = require('https')
const crypto = require('crypto')
const { app, BrowserWindow } = require('electron')
const { spawn } = require('child_process')

let CURRENT_VERSION = '10.5.5'
try {
  CURRENT_VERSION = app.getVersion() || require('../package.json').version || '10.5.5'
} catch (e) {
  try { CURRENT_VERSION = require('../package.json').version || '10.5.5' } catch (err) {}
}

const GITHUB_REPO = 'ChevronNexus/NeXusWeb-Browser'
const GITHUB_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`
const MAX_REDIRECTS = 5

function parseSemver(verStr) {
  if (!verStr) return [0, 0, 0]
  const clean = String(verStr).trim().replace(/^v/i, '')
  const parts = clean.split('-')[0].split('.').map(p => parseInt(p, 10) || 0)
  while (parts.length < 3) parts.push(0)
  return parts
}

function isNewerVersion(current, remote) {
  const [cMaj, cMin, cPatch] = parseSemver(current)
  const [rMaj, rMin, rPatch] = parseSemver(remote)
  if (rMaj > cMaj) return true
  if (rMaj < cMaj) return false
  if (rMin > cMin) return true
  if (rMin < cMin) return false
  return rPatch > cPatch
}

function extractSha256FromText(text) {
  if (!text || typeof text !== 'string') return null
  const m = text.match(/\b([a-f0-9]{64})\b/i)
  return m ? m[1].toLowerCase() : null
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    const stream = fs.createReadStream(filePath)
    stream.on('data', chunk => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()))
    stream.on('error', reject)
  })
}

class UpdateManager {
  constructor() {
    this.currentVersion = CURRENT_VERSION
    this.status = 'idle'
    this.updateInfo = null
    this.downloadedFilePath = null
    this.activeRequest = null
    this.isCancelled = false
  }

  notifyWindows(channel, data) {
    BrowserWindow.getAllWindows().forEach(win => {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, data)
      }
    })
  }

  fetchJson(url, redirectsLeft = MAX_REDIRECTS) {
    return new Promise((resolve, reject) => {
      if (redirectsLeft < 0) return reject(new Error('Too many redirects from GitHub API'))
      if (!String(url).startsWith('https://')) return reject(new Error('Refused non-HTTPS update check URL'))

      const req = https.get(url, {
        headers: {
          'User-Agent': `NeXusWeb-Browser/${CURRENT_VERSION} (Windows NT 10.0; Win64; x64)`,
          'Accept': 'application/vnd.github.v3+json',
        },
        timeout: 10000,
      }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume()
          const nextUrl = new URL(res.headers.location, url).toString()
          return this.fetchJson(nextUrl, redirectsLeft - 1).then(resolve).catch(reject)
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume()
          return reject(new Error(`GitHub API HTTP ${res.statusCode}: ${res.statusMessage}`))
        }

        let body = ''
        res.on('data', chunk => { body += chunk })
        res.on('end', () => {
          try { resolve(JSON.parse(body)) }
          catch (e) { reject(new Error('Invalid JSON response from GitHub Releases')) }
        })
      })
      req.on('error', reject)
      req.on('timeout', () => {
        req.destroy()
        reject(new Error('GitHub API request timed out (10s)'))
      })
    })
  }

  async checkForUpdates() {
    this.status = 'checking'
    this.notifyWindows('updater-status-changed', { status: 'checking', currentVersion: this.currentVersion })

    try {
      const release = await this.fetchJson(GITHUB_API_URL)
      const latestVer = String(release.tag_name || '').replace(/^v/i, '')
      const hasUpdate = isNewerVersion(this.currentVersion, latestVer)

      let chosenAsset = null
      let manifestAsset = null
      if (Array.isArray(release.assets)) {
        chosenAsset = release.assets.find(a => a.name.endsWith('.exe') && /setup/i.test(a.name))
          || release.assets.find(a => a.name.endsWith('.exe') && !/uninstall|updater/i.test(a.name))
          || release.assets.find(a => a.name.endsWith('.zip'))
        manifestAsset = release.assets.find(a => /^setup-manifest\.json$/i.test(a.name))
      }

      let expectedSha256 = extractSha256FromText(release.body)
      if (!expectedSha256 && manifestAsset?.browser_download_url) {
        try {
          const manifest = await this.fetchJson(manifestAsset.browser_download_url)
          if (manifest?.setupSha256 && /^[a-f0-9]{64}$/i.test(manifest.setupSha256)) {
            expectedSha256 = manifest.setupSha256.toLowerCase()
          }
        } catch (e) {}
      }

      this.updateInfo = {
        isUpdateAvailable: hasUpdate,
        currentVersion: this.currentVersion,
        latestVersion: latestVer,
        releaseName: release.name || `NeXusWeb v${latestVer}`,
        releaseNotes: release.body || 'No release notes provided for this version.',
        publishedAt: release.published_at,
        htmlUrl: release.html_url,
        expectedSha256,
        asset: chosenAsset ? {
          name: chosenAsset.name,
          size: chosenAsset.size,
          downloadUrl: chosenAsset.browser_download_url,
          downloadCount: chosenAsset.download_count,
        } : null,
        githubRepo: `https://github.com/${GITHUB_REPO}`,
      }

      this.status = hasUpdate ? 'available' : 'up-to-date'
      this.notifyWindows('updater-status-changed', { status: this.status, ...this.updateInfo })
      return this.updateInfo
    } catch (err) {
      try {
        const localManifest = path.join(app.getAppPath(), 'setup-manifest.json')
        if (fs.existsSync(localManifest)) {
          const m = JSON.parse(fs.readFileSync(localManifest, 'utf8'))
          if (m?.version && isNewerVersion(this.currentVersion, m.version)) {
            this.status = 'available'
            this.updateInfo = {
              isUpdateAvailable: true,
              currentVersion: this.currentVersion,
              latestVersion: m.version,
              releaseName: `NeXusWeb v${m.version}`,
              releaseNotes: (m.features || []).join('\n• '),
              expectedSha256: m.setupSha256 || null,
              asset: null,
              githubRepo: `https://github.com/${GITHUB_REPO}`,
            }
            this.notifyWindows('updater-status-changed', { status: 'available', ...this.updateInfo })
            return this.updateInfo
          }
        }
      } catch (e) {}

      this.status = 'error'
      const errorResult = {
        isUpdateAvailable: false,
        error: err.message,
        currentVersion: this.currentVersion,
        githubRepo: `https://github.com/${GITHUB_REPO}`,
      }
      this.notifyWindows('updater-status-changed', { status: 'error', error: err.message })
      return errorResult
    }
    this.activeFileStream = null
  }

  cancelDownload() {
    this.isCancelled = true
    if (this.activeRequest) {
      try { this.activeRequest.destroy() } catch (e) {}
      this.activeRequest = null
    }
    const targetToDelete = this.downloadedFilePath
    if (this.activeFileStream) {
      const stream = this.activeFileStream
      this.activeFileStream = null
      try {
        stream.close(() => {
          if (targetToDelete && fs.existsSync(targetToDelete)) {
            try { fs.unlinkSync(targetToDelete) } catch (e) {}
          }
        })
      } catch (e) {}
    } else if (targetToDelete && fs.existsSync(targetToDelete)) {
      try { fs.unlinkSync(targetToDelete) } catch (e) {}
    }
    this.status = 'idle'
    this.notifyWindows('updater-status-changed', { status: 'idle', canceled: true })
    return { success: true }
  }

  downloadUpdate(assetUrl) {
    return new Promise((resolve, reject) => {
      const targetUrl = assetUrl || this.updateInfo?.asset?.downloadUrl
      if (!targetUrl) return reject(new Error('No download URL available for update.'))
      if (!String(targetUrl).startsWith('https://')) {
        return reject(new Error('Refused insecure HTTP update download URL.'))
      }

      this.isCancelled = false
      this.status = 'downloading'
      this.notifyWindows('updater-status-changed', { status: 'downloading' })

      const updatesDir = path.join(app.getPath('userData'), 'updates')
      fs.mkdirSync(updatesDir, { recursive: true })

      const safeFileName = path.basename(targetUrl.split('?')[0]).replace(/[<>:"/\\|?*]/g, '_')
        || `NeXusWeb-Setup-v${this.updateInfo?.latestVersion || 'latest'}.exe`
      const destination = path.join(updatesDir, safeFileName)
      this.downloadedFilePath = destination

      const fileStream = fs.createWriteStream(destination)
      this.activeFileStream = fileStream
      let downloadedBytes = 0
      let totalBytes = this.updateInfo?.asset?.size || 0
      const startTime = Date.now()
      let settled = false

      const fail = (err) => {
        if (settled) return
        settled = true
        this.activeRequest = null
        this.activeFileStream = null
        fileStream.close(() => {
          fs.unlink(destination, () => {})
        })
        if (!this.isCancelled) {
          this.status = 'error'
          this.notifyWindows('updater-status-changed', { status: 'error', error: err.message })
        }
        reject(err)
      }

      const downloadFile = (url, redirectsLeft) => {
        if (redirectsLeft < 0) return fail(new Error('Too many redirects during update download'))
        if (!String(url).startsWith('https://')) return fail(new Error('Redirected to insecure non-HTTPS URL'))

        const req = https.get(url, {
          headers: { 'User-Agent': `NeXusWeb-Browser/${CURRENT_VERSION}` },
          timeout: 30000,
        }, (response) => {
          if (this.isCancelled) {
            response.destroy()
            return fail(new Error('Download cancelled'))
          }
          if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
            response.resume()
            const nextUrl = new URL(response.headers.location, url).toString()
            return downloadFile(nextUrl, redirectsLeft - 1)
          }
          if (response.statusCode < 200 || response.statusCode >= 300) {
            response.resume()
            return fail(new Error(`Download failed: HTTP ${response.statusCode}`))
          }
          if (response.headers['content-length']) {
            totalBytes = parseInt(response.headers['content-length'], 10)
          }

          let lastProgressUpdate = 0
          response.on('data', (chunk) => {
            downloadedBytes += chunk.length
            fileStream.write(chunk)
            const now = Date.now()
            if (now - lastProgressUpdate > 150) {
              const elapsedSec = Math.max((now - startTime) / 1000, 0.1)
              const speedMbps = ((downloadedBytes / elapsedSec) / (1024 * 1024)).toFixed(2)
              const percent = totalBytes > 0 ? Math.min(100, (downloadedBytes / totalBytes) * 100) : 0
              this.notifyWindows('updater-download-progress', {
                downloadedBytes,
                totalBytes,
                percent: Math.round(percent),
                speedMbps: parseFloat(speedMbps),
                downloadedMB: (downloadedBytes / (1024 * 1024)).toFixed(1),
                totalMB: (totalBytes / (1024 * 1024)).toFixed(1),
              })
              lastProgressUpdate = now
            }
          })

          response.on('end', () => {
            fileStream.end(async () => {
              if (settled) return
              this.activeRequest = null
              this.activeFileStream = null
              try {
                const expectedHash = this.updateInfo?.expectedSha256
                const actualHash = await sha256File(destination)
                if (expectedHash && actualHash !== expectedHash) {
                  return fail(new Error('Update integrity check failed (SHA-256 mismatch). File deleted.'))
                }
                settled = true
                this.status = 'ready'
                this.notifyWindows('updater-status-changed', {
                  status: 'ready',
                  downloadedFilePath: destination,
                  version: this.updateInfo?.latestVersion,
                  sha256: actualHash,
                  verifiedHash: !!expectedHash,
                })
                resolve(destination)
              } catch (err) {
                fail(err)
              }
            })
          })

          response.on('error', fail)
        })

        this.activeRequest = req
        req.on('error', fail)
        req.on('timeout', () => {
          req.destroy()
          fail(new Error('Update download timed out'))
        })
      }

      downloadFile(targetUrl, MAX_REDIRECTS)
    })
  }

  async installUpdateAndRestart(customFilePath) {
    const fileToInstall = customFilePath || this.downloadedFilePath
    if (!fileToInstall || !fs.existsSync(fileToInstall)) {
      throw new Error('Downloaded update file not found.')
    }

    // Re-verify SHA-256 if available before executing
    if (this.updateInfo?.expectedSha256) {
      const actualHash = await sha256File(fileToInstall)
      if (actualHash !== this.updateInfo.expectedSha256) {
        throw new Error('Refused to run update: SHA-256 verification failed.')
      }
    }

    const appDir = path.dirname(process.execPath)
    const appExe = process.execPath
    const updaterExe = path.join(appDir, 'updater.exe')

    if (fs.existsSync(updaterExe)) {
      spawn(updaterExe, [
        '--source', fileToInstall,
        '--target', appDir,
        '--pid', String(process.pid),
        '--launch', appExe,
      ], { detached: true, stdio: 'ignore' }).unref()
    } else {
      spawn(fileToInstall, ['/SILENT', '/UPDATE'], { detached: true, stdio: 'ignore' }).unref()
    }

    setTimeout(() => app.quit(), 400)
    return { success: true }
  }
}

module.exports = {
  updateManager: new UpdateManager(),
  CURRENT_VERSION,
  GITHUB_REPO,
  GITHUB_API_URL,
}
