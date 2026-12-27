/**
 * downloadManager.js - NeXusWeb V10.5.5
 * Multi-Part & Native Download Manager
 * - Prevents duplicate will-download listeners per session (WeakSet)
 * - Routes events to originating window (never clobbered by Private Den windows)
 * - Atomic persisted download history across restarts
 * - Filename sanitization & unique non-overwriting target paths
 */

const { shell, clipboard, dialog, app, BrowserWindow } = require('electron')
const path = require('path')
const fs = require('fs')
const { DynamicSegmentDownloader } = require('./multiPartDownloader')
const { getSettings } = require('./storage')

const HISTORY_FILE = 'nexus_downloads.json'
const initializedSessions = new WeakSet()
const downloads = new Map()       // id -> downloadRecord
const activeItems = new Map()     // id -> Electron DownloadItem
const multiPartEngines = new Map() // id -> DynamicSegmentDownloader
const downloadWindows = new Map() // id -> BrowserWindow
let historyLoaded = false

function getHistoryPath() {
  try {
    return path.join(app.getPath('userData'), HISTORY_FILE)
  } catch (e) {
    return path.join(__dirname, HISTORY_FILE)
  }
}

function loadHistory() {
  if (historyLoaded) return
  historyLoaded = true
  try {
    const p = getHistoryPath()
    if (!fs.existsSync(p)) return
    const list = JSON.parse(fs.readFileSync(p, 'utf8'))
    if (Array.isArray(list)) {
      for (const item of list.slice(-200)) {
        if (item && item.id) {
          const finalState = item.state === 'progressing' ? 'interrupted' : item.state
          downloads.set(item.id, { ...item, state: finalState, speed: 0, eta: null, isPaused: false })
        }
      }
    }
  } catch (e) {}
}

let persistTimer = null
function schedulePersistHistory() {
  if (persistTimer) return
  persistTimer = setTimeout(() => {
    persistTimer = null
    try {
      const p = getHistoryPath()
      const dir = path.dirname(p)
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
      const entries = [...downloads.values()].slice(-200)
      const tmp = `${p}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(entries, null, 2), 'utf8')
      fs.renameSync(tmp, p)
    } catch (e) {}
  }, 600)
}

function sanitizeFilename(name, fallback = 'download.bin') {
  const base = path.basename(String(name || '')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim()
  return base && base !== '.' && base !== '..' ? base : fallback
}

function getUniqueSavePath(dir, filename) {
  const safe = sanitizeFilename(filename)
  const ext = path.extname(safe)
  const stem = path.basename(safe, ext)
  let candidate = path.join(dir, safe)
  let i = 1
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${stem} (${i})${ext}`)
    i++
  }
  return candidate
}

function getTargetWindow(id) {
  const win = downloadWindows.get(id)
  if (win && !win.isDestroyed()) return win
  return BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows().find(w => !w.isDestroyed()) || null
}

function sendUpdate(record) {
  const win = getTargetWindow(record.id)
  if (win && !win.isDestroyed()) {
    win.webContents.send('download-updated', record)
  }
}

function formatEta(seconds) {
  if (!seconds || seconds <= 0 || !isFinite(seconds)) return null
  if (seconds < 60) return `${Math.ceil(seconds)}s left`
  const mins = Math.floor(seconds / 60)
  const secs = Math.ceil(seconds % 60)
  if (mins < 60) return `${mins}m ${secs}s left`
  const hours = Math.floor(mins / 60)
  const remMins = mins % 60
  return `${hours}h ${remMins}m left`
}

function getFileType(filename) {
  const ext = path.extname(filename || '').toLowerCase()
  if (['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2'].includes(ext)) return 'archive'
  if (['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp', '.ico'].includes(ext)) return 'image'
  if (['.mp4', '.mkv', '.webm', '.avi', '.mov', '.flv'].includes(ext)) return 'video'
  if (['.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a'].includes(ext)) return 'audio'
  if (['.js', '.jsx', '.ts', '.tsx', '.json', '.html', '.css', '.py', '.cpp', '.c', '.rs', '.go'].includes(ext)) return 'code'
  if (['.pdf', '.doc', '.docx', '.txt', '.md', '.rtf', '.csv', '.xlsx'].includes(ext)) return 'document'
  if (['.exe', '.msi', '.bat', '.cmd', '.sh', '.appimage', '.deb', '.rpm'].includes(ext)) return 'executable'
  return 'default'
}

function initDownloadManager(sess, getOriginWindow) {
  loadHistory()
  if (!sess || initializedSessions.has(sess)) return
  initializedSessions.add(sess)

  sess.on('will-download', (event, item, webContents) => {
    const settings = getSettings()
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const filename = sanitizeFilename(item.getFilename(), `download_${id}.bin`)
    const totalBytes = item.getTotalBytes()
    const startTime = Date.now()
    const fileType = getFileType(filename)
    const speedLimitKB = settings.downloadSpeedLimitKB || 0

    const originWin = (webContents && BrowserWindow.fromWebContents(webContents))
      || (typeof getOriginWindow === 'function' ? getOriginWindow() : getOriginWindow)
      || BrowserWindow.getAllWindows().find(w => !w.isDestroyed())
    if (originWin && !originWin.isDestroyed()) {
      downloadWindows.set(id, originWin)
    }

    if (settings.downloadPath && fs.existsSync(settings.downloadPath)) {
      item.setSavePath(getUniqueSavePath(settings.downloadPath, filename))
    }

    activeItems.set(id, item)

    const downloadRecord = {
      id,
      filename,
      savePath: item.getSavePath(),
      receivedBytes: 0,
      totalBytes,
      state: 'progressing',
      speed: 0,
      eta: null,
      startTime,
      url: item.getURL(),
      mimeType: item.getMimeType(),
      fileType,
      isPaused: false,
      connections: 1,
      turboMode: false,
      speedLimitKB,
    }

    downloads.set(id, downloadRecord)
    sendUpdate(downloadRecord)
    schedulePersistHistory()

    if (originWin && !originWin.isDestroyed()) {
      originWin.webContents.send('download-intercepted', {
        id,
        filename,
        url: item.getURL(),
        totalBytes,
        mimeType: item.getMimeType(),
      })
    }

    let lastBytes = 0
    let lastTime = Date.now()

    item.on('updated', (e, state) => {
      const now = Date.now()
      const timeDiff = (now - lastTime) / 1000
      const currentBytes = item.getReceivedBytes()
      const byteDiff = currentBytes - lastBytes

      if (timeDiff > 0.4) {
        const speed = Math.max(0, Math.round(byteDiff / timeDiff))
        downloadRecord.speed = speed
        if (speed > 0 && downloadRecord.totalBytes > currentBytes) {
          downloadRecord.eta = formatEta((downloadRecord.totalBytes - currentBytes) / speed)
        } else {
          downloadRecord.eta = null
        }
        lastBytes = currentBytes
        lastTime = now
      }

      downloadRecord.receivedBytes = currentBytes
      downloadRecord.totalBytes = item.getTotalBytes()
      downloadRecord.savePath = item.getSavePath()
      downloadRecord.isPaused = item.isPaused()
      downloadRecord.state = item.isPaused() ? 'paused' : state

      sendUpdate(downloadRecord)
    })

    item.once('done', (e, state) => {
      activeItems.delete(id)
      downloadRecord.state = state
      downloadRecord.receivedBytes = item.getReceivedBytes()
      downloadRecord.savePath = item.getSavePath()
      downloadRecord.speed = 0
      downloadRecord.eta = null
      downloadRecord.isPaused = false
      sendUpdate(downloadRecord)
      schedulePersistHistory()
    })
  })
}

function addMultiPartDownload(url, customFilename = null, connections = 8, speedLimitKB = 0, originWin = null) {
  loadHistory()
  let parsed
  try {
    parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Only HTTP/HTTPS URLs are supported')
    }
  } catch (e) {
    return { success: false, error: `Invalid download URL: ${e.message}` }
  }

  const settings = getSettings()
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  const defaultDir = (settings.downloadPath && fs.existsSync(settings.downloadPath))
    ? settings.downloadPath
    : app.getPath('downloads')
  const rawName = customFilename || decodeURIComponent(path.basename(parsed.pathname) || '') || `download_${id}.bin`
  const filename = sanitizeFilename(rawName, `download_${id}.bin`)
  const savePath = getUniqueSavePath(defaultDir, filename)
  const limit = speedLimitKB || settings.downloadSpeedLimitKB || 0
  const maxConn = Math.max(1, Math.min(16, connections || settings.maxDownloadConnections || 8))

  if (originWin && !originWin.isDestroyed()) {
    downloadWindows.set(id, originWin)
  }

  const downloadRecord = {
    id,
    filename: path.basename(savePath),
    savePath,
    receivedBytes: 0,
    totalBytes: 0,
    state: 'progressing',
    speed: 0,
    eta: null,
    startTime: Date.now(),
    url,
    mimeType: '',
    fileType: getFileType(filename),
    isPaused: false,
    connections: maxConn,
    turboMode: true,
    speedLimitKB: limit,
    segments: [],
  }

  downloads.set(id, downloadRecord)
  sendUpdate(downloadRecord)
  schedulePersistHistory()

  const engine = new DynamicSegmentDownloader({
    id,
    url,
    savePath,
    connections: maxConn,
    speedLimitKB: limit,
    onUpdate: (upd) => {
      Object.assign(downloadRecord, upd)
      sendUpdate(downloadRecord)
    },
    onDone: (finalState) => {
      multiPartEngines.delete(id)
      downloadRecord.state = finalState
      downloadRecord.speed = 0
      downloadRecord.eta = null
      downloadRecord.isPaused = false
      sendUpdate(downloadRecord)
      schedulePersistHistory()
    },
  })

  multiPartEngines.set(id, engine)
  engine.start()
  return downloadRecord
}

function getDownloadsList() {
  loadHistory()
  return [...downloads.values()].reverse()
}

function pauseDownload(id) {
  if (multiPartEngines.has(id)) return multiPartEngines.get(id).pause()
  const item = activeItems.get(id)
  if (item && !item.isPaused()) {
    item.pause()
    const rec = downloads.get(id)
    if (rec) {
      rec.state = 'paused'
      rec.isPaused = true
      rec.speed = 0
      rec.eta = null
      sendUpdate(rec)
    }
    return { success: true }
  }
  return { success: false, error: 'Item cannot be paused' }
}

function resumeDownload(id) {
  if (multiPartEngines.has(id)) return multiPartEngines.get(id).resume()
  const item = activeItems.get(id)
  if (item && item.canResume()) {
    item.resume()
    const rec = downloads.get(id)
    if (rec) {
      rec.state = 'progressing'
      rec.isPaused = false
      sendUpdate(rec)
    }
    return { success: true }
  }
  return { success: false, error: 'Item cannot be resumed' }
}

function cancelDownload(id) {
  if (multiPartEngines.has(id)) {
    const res = multiPartEngines.get(id).cancel()
    multiPartEngines.delete(id)
    schedulePersistHistory()
    return res
  }
  const item = activeItems.get(id)
  if (item) {
    item.cancel()
    activeItems.delete(id)
    const rec = downloads.get(id)
    if (rec) {
      rec.state = 'cancelled'
      rec.speed = 0
      rec.eta = null
      sendUpdate(rec)
      schedulePersistHistory()
    }
    return { success: true }
  }
  return { success: false, error: 'Item not active' }
}

function removeDownload(id) {
  if (multiPartEngines.has(id)) {
    try { multiPartEngines.get(id).cancel() } catch (e) {}
    multiPartEngines.delete(id)
  }
  const item = activeItems.get(id)
  if (item) {
    try { item.cancel() } catch (e) {}
    activeItems.delete(id)
  }
  downloads.delete(id)
  downloadWindows.delete(id)
  schedulePersistHistory()
  return getDownloadsList()
}

function openDownloadedFile(id) {
  const item = downloads.get(id)
  if (item && item.savePath && item.state === 'completed' && fs.existsSync(item.savePath)) {
    shell.openPath(item.savePath)
    return { success: true }
  }
  return { success: false, error: 'File not found or not completed' }
}

function showInFolder(id) {
  const item = downloads.get(id)
  if (item && item.savePath && fs.existsSync(item.savePath)) {
    shell.showItemInFolder(item.savePath)
    return { success: true }
  }
  return { success: false, error: 'File not found' }
}

function copyDownloadUrl(id) {
  const item = downloads.get(id)
  if (item && item.url) {
    clipboard.writeText(item.url)
    return { success: true }
  }
  return { success: false, error: 'No URL available' }
}

async function selectDownloadFolder(originWin = null) {
  const win = originWin || BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows().find(w => !w.isDestroyed())
  const result = await dialog.showOpenDialog(win, {
    title: 'Select Default Downloads Folder',
    properties: ['openDirectory', 'createDirectory'],
    defaultPath: app.getPath('downloads'),
  })
  if (!result.canceled && result.filePaths.length > 0) {
    return { success: true, path: result.filePaths[0] }
  }
  return { success: false }
}

function clearCompletedDownloads() {
  for (const [id, item] of downloads.entries()) {
    if (['completed', 'cancelled', 'interrupted', 'failed'].includes(item.state)) {
      downloads.delete(id)
      downloadWindows.delete(id)
    }
  }
  schedulePersistHistory()
  return getDownloadsList()
}

function resolveInterceptedDownload({ action, id } = {}) {
  if (action === 'cancel' || action === 'server' || action === 'offload') {
    const item = activeItems.get(id)
    if (item) {
      try { item.cancel() } catch (e) {}
      activeItems.delete(id)
    }
    const rec = downloads.get(id)
    if (rec && action !== 'cancel') {
      rec.state = 'cancelled'
      rec.speed = 0
      rec.eta = null
      sendUpdate(rec)
    } else {
      downloads.delete(id)
    }
    downloadWindows.delete(id)
    schedulePersistHistory()
    return { success: true, action }
  }
  return { success: true, action: action || 'local' }
}

module.exports = {
  initDownloadManager,
  addMultiPartDownload,
  getDownloadsList,
  pauseDownload,
  resumeDownload,
  cancelDownload,
  removeDownload,
  openDownloadedFile,
  showInFolder,
  copyDownloadUrl,
  selectDownloadFolder,
  clearCompletedDownloads,
  resolveInterceptedDownload,
}
