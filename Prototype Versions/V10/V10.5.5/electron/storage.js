/**
 * storage.js
 * Persistent atomic JSON storage for bookmarks, history, settings, dev notes, and session state.
 * Stored in Electron's userData directory with in-memory caching.
 */

const { app } = require('electron')
const fs = require('fs')
const path = require('path')

let APP_VERSION = '10.5.5'
try {
  APP_VERSION = app.getVersion() || require('../package.json').version || '10.5.5'
} catch (e) {
  try { APP_VERSION = require('../package.json').version || '10.5.5' } catch (err) {}
}

const storeCache = new Map()

function getStorePath(name) {
  try {
    return path.join(app.getPath('userData'), `nexus_${name}.json`)
  } catch (e) {
    return path.join(__dirname, `nexus_${name}.json`)
  }
}

function readStore(name, defaultValue = []) {
  if (storeCache.has(name)) {
    return storeCache.get(name)
  }
  try {
    const p = getStorePath(name)
    if (!fs.existsSync(p)) {
      return defaultValue
    }
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'))
    storeCache.set(name, parsed)
    return parsed
  } catch (e) {
    return defaultValue
  }
}

function writeStore(name, data) {
  try {
    const targetPath = getStorePath(name)
    const dir = path.dirname(targetPath)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
    const tmpPath = `${targetPath}.${process.pid}.tmp`
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8')
    fs.renameSync(tmpPath, targetPath)
    storeCache.set(name, data)
    return true
  } catch (e) {
    try {
      fs.writeFileSync(getStorePath(name), JSON.stringify(data, null, 2), 'utf8')
      storeCache.set(name, data)
      return true
    } catch (err) {
      return false
    }
  }
}

function normalizeUrlForBookmark(url) {
  if (!url || typeof url !== 'string') return ''
  try {
    const u = new URL(url.trim())
    const normalizedPath = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, '') : u.pathname
    return `${u.protocol}//${u.host.toLowerCase()}${normalizedPath}${u.search}${u.hash}`
  } catch (e) {
    return url.trim().replace(/\/+$/, '')
  }
}

// ── Search Engines ───────────────────────────────────────────────────────────
const SEARCH_ENGINES = [
  { id: 'duckduckgo', name: 'DuckDuckGo (Privacy)',  url: 'https://duckduckgo.com/?q={query}', homeUrl: 'https://duckduckgo.com', icon: '🦆' },
  { id: 'google',     name: 'Google',                url: 'https://www.google.com/search?q={query}', homeUrl: 'https://www.google.com', icon: '🔍' },
  { id: 'brave',      name: 'Brave Search',          url: 'https://search.brave.com/search?q={query}', homeUrl: 'https://search.brave.com', icon: '🦁' },
  { id: 'bing',       name: 'Bing',                  url: 'https://www.bing.com/search?q={query}', homeUrl: 'https://www.bing.com', icon: '🔵' },
  { id: 'ecosia',     name: 'Ecosia (Eco-friendly)', url: 'https://www.ecosia.org/search?q={query}', homeUrl: 'https://www.ecosia.org', icon: '🌲' },
  { id: 'startpage',  name: 'Startpage (Private)',   url: 'https://www.startpage.com/search?q={query}', homeUrl: 'https://www.startpage.com', icon: '🛡️' },
  { id: 'kagi',       name: 'Kagi Search',           url: 'https://kagi.com/search?q={query}', homeUrl: 'https://kagi.com', icon: '🔴' },
  { id: 'custom',     name: 'Custom Template',       url: 'https://duckduckgo.com/?q={query}', homeUrl: 'https://duckduckgo.com', icon: '⚙️' },
]

// ── Bookmarks ────────────────────────────────────────────────────────────────
function getBookmarks() {
  return readStore('bookmarks', [])
}

function addBookmark({ url, title, favicon }) {
  if (!url) return getBookmarks()
  const norm = normalizeUrlForBookmark(url)
  const bookmarks = getBookmarks()
  if (bookmarks.find(b => normalizeUrlForBookmark(b.url) === norm)) return bookmarks
  const now = new Date().toISOString()
  bookmarks.unshift({
    id: Date.now(),
    url,
    title: title || url,
    favicon: favicon || null,
    addedAt: now,
    updatedAt: Date.now(),
  })
  writeStore('bookmarks', bookmarks)
  return bookmarks
}

function removeBookmark(id) {
  const normId = typeof id === 'string' ? normalizeUrlForBookmark(id) : null
  const bookmarks = getBookmarks().filter(b => b.id !== id && b.url !== id && (!normId || normalizeUrlForBookmark(b.url) !== normId))
  writeStore('bookmarks', bookmarks)
  return bookmarks
}

function isBookmarked(url) {
  if (!url) return false
  const norm = normalizeUrlForBookmark(url)
  return !!getBookmarks().find(b => normalizeUrlForBookmark(b.url) === norm)
}

// ── History ──────────────────────────────────────────────────────────────────
const MAX_HISTORY = 500

function getHistory() {
  return readStore('history', [])
}

function addHistory({ url, title, favicon }) {
  if (!url || url === 'nexusweb://home' || url.startsWith('devtools://') || url.startsWith('data:') || url === 'about:blank') return
  const history = getHistory()
  const recent = history.slice(0, 5)
  const idx = recent.findIndex(h => h.url === url)
  if (idx !== -1) {
    history.splice(idx, 1)
  }
  history.unshift({ id: Date.now(), url, title: title || url, favicon: favicon || null, visitedAt: new Date().toISOString() })
  if (history.length > MAX_HISTORY) history.length = MAX_HISTORY
  writeStore('history', history)
  return history
}

function clearHistory() {
  writeStore('history', [])
  return []
}

function deleteHistoryItem(id) {
  const history = getHistory().filter(h => h.id !== id)
  writeStore('history', history)
  return history
}

// ── Settings ─────────────────────────────────────────────────────────────────
const DEFAULT_SETTINGS = {
  theme: 'dark',
  defaultMode: 'normal',
  homePage: 'nexusweb://home',
  terminalShell: '',
  showBookmarksBar: false,
  newTabPage: 'home',
  autoScanInterval: 3000,
  searchEngine: {
    id: 'duckduckgo',
    name: 'DuckDuckGo (Privacy)',
    url: 'https://duckduckgo.com/?q={query}',
    homeUrl: 'https://duckduckgo.com',
    icon: '🦆',
  },
  privacyShield: {
    blockTrackers: true,
    blockAds: true,
    httpsUpgrade: true,
    fingerprintProtect: true,
  },
  media: {
    backgroundPlay: true,
    floatingVideoPiP: true,
    mediaHUD: true,
  },
  lowRamMode: false,
  hardwareAcceleration: true,
  autoCleanRam: true,
  tabSuspenderEnabled: true,
  tabSuspenderMinutes: 15,
  processSharingLimit: 4,
  wallpaper: '',
  wallpaperType: 'none',
  wallpaperBlur: 0,
  wallpaperOpacity: 0.85,
  preferHighPerformanceGpu: false,
  enableCtrlWheelZoom: true,
  autoCheckUpdates: true,
  version: APP_VERSION,
}

function getSettings() {
  return { ...DEFAULT_SETTINGS, ...readStore('settings', {}), version: APP_VERSION }
}

function updateSettings(patch) {
  const current = getSettings()
  const updated = { ...current, ...patch, version: APP_VERSION, updatedAt: Date.now() }
  writeStore('settings', updated)
  return updated
}

function resetSettings() {
  const fresh = { ...DEFAULT_SETTINGS, updatedAt: Date.now() }
  writeStore('settings', fresh)
  return fresh
}

// ── Dev Notes / Scratch Pad ──────────────────────────────────────────────────
const DEFAULT_NOTES = {
  global: '# NeXusWeb Dev Notes\n\n- Welcome to Scratch Pad!\n- Keep scratch notes, API payloads, or snippet reminders here.',
  perUrl: {},
  updatedAt: 0,
}

function getNotes() {
  return readStore('notes', DEFAULT_NOTES)
}

function saveNotes(notes) {
  const next = (notes && typeof notes === 'object' && !Array.isArray(notes))
    ? { ...notes, updatedAt: Date.now() }
    : notes
  writeStore('notes', next)
  return next
}

function getNoteForUrl(urlKey) {
  const notes = getNotes()
  if (!urlKey || urlKey === 'global') {
    return { content: notes.global || '', isGlobal: true }
  }
  return { content: notes.perUrl?.[urlKey] || '', isGlobal: false }
}

function saveNoteForUrl(urlKey, content) {
  const notes = { ...getNotes() }
  if (!urlKey || urlKey === 'global') {
    notes.global = content
  } else {
    notes.perUrl = { ...(notes.perUrl || {}), [urlKey]: content }
  }
  return saveNotes(notes)
}

// ── Session Persistence ──────────────────────────────────────────────────────
function saveSession(sessionData) {
  writeStore('session', sessionData)
}

function getSession() {
  return readStore('session', null)
}

// ── Extensions & Userscripts Persistence ─────────────────────────────────────
function getExtensions() {
  return readStore('extensions', [
    {
      id: 'ext_dark_mode_override',
      name: 'Universal Dark Content Enhancer',
      description: 'Forces high-contrast dark palette on plain white legacy web docs.',
      domainMatch: '*://*/*',
      enabled: false,
      customJs: `console.log('[NeXus Extension] Universal Dark Active');`,
      customCss: `img, video { opacity: 0.95; }`,
      updatedAt: 0,
    },
  ])
}

function saveExtensions(list) {
  const now = Date.now()
  const stamped = Array.isArray(list) ? list.map(e => ({ ...e, updatedAt: e.updatedAt || now })) : list
  writeStore('extensions', stamped)
  return stamped
}

function toTimestamp(val) {
  if (typeof val === 'number' && isFinite(val)) return val
  if (typeof val === 'string') {
    const parsed = Date.parse(val)
    if (isFinite(parsed)) return parsed
  }
  return 0
}

// ── Sync Collection Converters ───────────────────────────────────────────────
function getAllSyncableData(sinceTimestamp = 0) {
  const since = toTimestamp(sinceTimestamp)
  const items = []

  // 1. Bookmarks
  for (const b of getBookmarks()) {
    const modifiedAt = toTimestamp(b.updatedAt || b.addedAt || b.createdAt)
    if (since === 0 || modifiedAt > since) {
      items.push({
        collection: 'bookmarks',
        id: String(b.id || b.url),
        data: b,
        modifiedAt: modifiedAt || Date.now(),
      })
    }
  }

  // 2. Notes
  const notes = getNotes()
  if (Array.isArray(notes)) {
    for (const n of notes) {
      const modifiedAt = toTimestamp(n.updatedAt)
      if (since === 0 || modifiedAt > since) {
        items.push({
          collection: 'notes',
          id: String(n.id || n.title),
          data: n,
          modifiedAt: modifiedAt || Date.now(),
        })
      }
    }
  } else if (notes && typeof notes === 'object') {
    const modifiedAt = toTimestamp(notes.updatedAt)
    if (since === 0 || modifiedAt > since) {
      items.push({
        collection: 'notes',
        id: 'scratch_notes',
        data: notes,
        modifiedAt: modifiedAt || Date.now(),
      })
    }
  }

  // 3. Settings (exclude machine-specific fields when syncing)
  const settings = getSettings()
  const settingsMod = toTimestamp(settings.updatedAt)
  if (since === 0 || settingsMod > since) {
    const syncableSettings = { ...settings }
    delete syncableSettings.version
    delete syncableSettings.wallpaper
    delete syncableSettings.lowRamMode
    delete syncableSettings.hardwareAcceleration
    delete syncableSettings.preferHighPerformanceGpu
    items.push({
      collection: 'settings',
      id: 'user_settings',
      data: syncableSettings,
      modifiedAt: settingsMod || Date.now(),
    })
  }

  // 4. Extensions
  for (const ext of getExtensions()) {
    const modifiedAt = toTimestamp(ext.updatedAt)
    if (since === 0 || modifiedAt > since) {
      items.push({
        collection: 'extensions',
        id: String(ext.id),
        data: ext,
        modifiedAt: modifiedAt || Date.now(),
      })
    }
  }

  return items
}

function applyIncomingSyncData(incomingItems = [], tombstones = []) {
  let bookmarks = [...getBookmarks()]
  let notes = getNotes()
  if (Array.isArray(notes)) notes = [...notes]
  else if (notes && typeof notes === 'object') notes = { ...notes, perUrl: { ...(notes.perUrl || {}) } }
  let extensions = [...getExtensions()]

  let bookmarksChanged = false
  let notesChanged = false
  let extensionsChanged = false

  for (const item of incomingItems) {
    if (!item || !item.data) continue
    const incomingMod = toTimestamp(item.modifiedAt || item.data.updatedAt || item.data.addedAt)

    if (item.collection === 'bookmarks') {
      const norm = normalizeUrlForBookmark(item.data.url)
      const idx = bookmarks.findIndex(b => (b.id && b.id === item.data.id) || (norm && normalizeUrlForBookmark(b.url) === norm))
      if (idx >= 0) {
        const localMod = toTimestamp(bookmarks[idx].updatedAt || bookmarks[idx].addedAt)
        if (incomingMod >= localMod) {
          bookmarks[idx] = { ...bookmarks[idx], ...item.data, updatedAt: incomingMod || Date.now() }
          bookmarksChanged = true
        }
      } else {
        bookmarks.push({ ...item.data, updatedAt: incomingMod || Date.now() })
        bookmarksChanged = true
      }
    } else if (item.collection === 'notes') {
      if (Array.isArray(notes)) {
        const idx = notes.findIndex(n => n.id === item.data.id)
        if (idx >= 0) {
          if (incomingMod >= toTimestamp(notes[idx].updatedAt)) {
            notes[idx] = { ...notes[idx], ...item.data }
            notesChanged = true
          }
        } else {
          notes.push(item.data)
          notesChanged = true
        }
      } else if (item.data && typeof item.data === 'object') {
        const localMod = toTimestamp(notes.updatedAt)
        if (incomingMod >= localMod) {
          notes = {
            ...notes,
            ...item.data,
            perUrl: { ...(notes.perUrl || {}), ...(item.data.perUrl || {}) },
            updatedAt: incomingMod || Date.now(),
          }
          notesChanged = true
        }
      }
    } else if (item.collection === 'extensions') {
      const idx = extensions.findIndex(e => e.id === item.data.id)
      if (idx >= 0) {
        if (incomingMod >= toTimestamp(extensions[idx].updatedAt)) {
          extensions[idx] = { ...extensions[idx], ...item.data }
          extensionsChanged = true
        }
      } else {
        extensions.push(item.data)
        extensionsChanged = true
      }
    } else if (item.collection === 'settings') {
      const localSettings = getSettings()
      if (incomingMod >= toTimestamp(localSettings.updatedAt)) {
        const safePatch = { ...item.data }
        delete safePatch.version
        delete safePatch.wallpaper
        delete safePatch.lowRamMode
        delete safePatch.hardwareAcceleration
        delete safePatch.preferHighPerformanceGpu
        updateSettings(safePatch)
      }
    }
  }

  for (const t of tombstones) {
    const col = (t.collection || '').toLowerCase()
    if (col === 'bookmarks') {
      const before = bookmarks.length
      bookmarks = bookmarks.filter(b => String(b.id) !== String(t.id) && b.url !== t.id)
      if (bookmarks.length !== before) bookmarksChanged = true
    } else if (col === 'notes' && Array.isArray(notes)) {
      const before = notes.length
      notes = notes.filter(n => String(n.id) !== String(t.id))
      if (notes.length !== before) notesChanged = true
    } else if (col === 'extensions') {
      const before = extensions.length
      extensions = extensions.filter(e => String(e.id) !== String(t.id))
      if (extensions.length !== before) extensionsChanged = true
    }
  }

  if (bookmarksChanged) writeStore('bookmarks', bookmarks)
  if (notesChanged) writeStore('notes', notes)
  if (extensionsChanged) writeStore('extensions', extensions)
}

module.exports = {
  APP_VERSION,
  SEARCH_ENGINES,
  DEFAULT_SETTINGS,
  getBookmarks, addBookmark, removeBookmark, isBookmarked,
  getHistory, addHistory, clearHistory, deleteHistoryItem,
  getSettings, updateSettings, resetSettings,
  getNotes, saveNotes, getNoteForUrl, saveNoteForUrl,
  getExtensions, saveExtensions,
  saveSession, getSession,
  getAllSyncableData, applyIncomingSyncData,
}
