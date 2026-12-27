/**
 * syncManager.js - NeXusWeb V10.5.5
 * Hardened Zero-Knowledge E2EE Sync Client
 * - Encrypts session token, recovery phrase & optional cached KEK at rest via safeStorage (DPAPI)
 * - Sync works seamlessly across app restarts without silently no-oping
 * - Stores localDataCollectors so WebSocket invalidations actually pull/apply/push
 * - Compatible with both `ws` Node EventEmitter and DOM global WebSocket
 * - Exponential reconnect backoff with clean timer cancellation on logout/wipe
 * - Expanded recovery word pool & accurate versioned User-Agent
 */

const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const http = require('http')
const https = require('https')

let safeStorage = null
let APP_VERSION = '10.5.5'
try {
  const electron = require('electron')
  safeStorage = electron.safeStorage
  APP_VERSION = (electron.app && electron.app.getVersion && electron.app.getVersion()) || APP_VERSION
} catch (e) {}

let WebSocketClient = typeof WebSocket !== 'undefined' ? WebSocket : (globalThis.WebSocket || null)
try {
  const wsPkg = require('ws')
  WebSocketClient = wsPkg.WebSocket || wsPkg
} catch (e) {}

const DEFAULT_SERVER_URL = 'http://127.0.0.1:8080'
const ENC_PREFIX = 'NEXUS_SAFE_V1:'
const MAX_RESPONSE_BYTES = 16 * 1024 * 1024

// Expanded offline recovery wordlist (128 words => 84 bits entropy for 12 words)
const MNEMONIC_WORDS = [
  'alpha', 'beacon', 'cipher', 'delta', 'echo', 'falcon', 'galaxy', 'harbor',
  'iron', 'jupiter', 'knight', 'legend', 'matrix', 'nexus', 'omega', 'phoenix',
  'quantum', 'radar', 'shadow', 'titan', 'uranus', 'vector', 'whisper', 'zenith',
  'anchor', 'breeze', 'castle', 'dragon', 'eagle', 'forest', 'glacier', 'horizon',
  'island', 'jungle', 'kingdom', 'lagoon', 'monarch', 'nebula', 'ocean', 'palace',
  'quest', 'river', 'summit', 'temple', 'universe', 'valley', 'warrior', 'yacht',
  'amber', 'blizzard', 'cobalt', 'drift', 'ember', 'frost', 'granite', 'helix',
  'ivory', 'jade', 'karma', 'lantern', 'marble', 'nova', 'onyx', 'prism',
  'quartz', 'ridge', 'silver', 'topaz', 'ultra', 'vault', 'willow', 'xenon',
  'atlas', 'bridge', 'canyon', 'dawn', 'eclipse', 'flint', 'grove', 'haven',
  'impulse', 'jet', 'keystone', 'lotus', 'meteor', 'north', 'orbit', 'pulse',
  'quiver', 'raven', 'spire', 'torch', 'unity', 'voyage', 'warden', 'zephyr',
  'acorn', 'bronze', 'cedar', 'dune', 'fern', 'griffin', 'hearth', 'comet',
  'jasper', 'kestrel', 'linden', 'mosaic', 'nectar', 'osprey', 'pebble', 'relic',
  'saber', 'timber', 'umber', 'verge', 'walnut', 'yarrow', 'zinnia', 'aurora',
  'basalt', 'coral', 'dusk', 'falconer', 'garnet', 'harrier', 'inlet', 'keel',
]

function canUseSafeStorage() {
  try {
    return safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()
  } catch (e) {
    return false
  }
}

function protectSecret(value) {
  if (!value) return null
  if (canUseSafeStorage()) {
    return `${ENC_PREFIX}${safeStorage.encryptString(String(value)).toString('base64')}`
  }
  return String(value)
}

function unprotectSecret(stored) {
  if (!stored || typeof stored !== 'string') return null
  if (stored.startsWith(ENC_PREFIX)) {
    if (!canUseSafeStorage()) return null
    try {
      return safeStorage.decryptString(Buffer.from(stored.slice(ENC_PREFIX.length), 'base64'))
    } catch (e) {
      return null
    }
  }
  return stored
}

function generateMnemonicPhrase(wordCount = 12) {
  const words = []
  for (let i = 0; i < wordCount; i++) {
    words.push(MNEMONIC_WORDS[crypto.randomInt(0, MNEMONIC_WORDS.length)])
  }
  return words.join(' ')
}

function isLocalUrl(urlStr) {
  try {
    const u = new URL(urlStr)
    return u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1'
  } catch (e) {
    return false
  }
}

class SyncManager {
  constructor(userDataPath) {
    this.userDataPath = userDataPath
    this.configPath = path.join(userDataPath, 'chevronnexus_sync_config.json')
    this.serverUrl = DEFAULT_SERVER_URL
    this.session = null
    this.masterEncryptionKey = null
    this.ws = null
    this.reconnectTimer = null
    this.reconnectAttempts = 0
    this.isDisposed = false
    this.isSyncing = false
    this.lastSyncTimestamp = 0
    this.lastSyncVersion = 0
    this.localDataCollectors = null
    this.syncListeners = new Set()
    this.receivedTabListeners = new Set()
    this.syncOptions = {
      bookmarks: true,
      passwords: true,
      history: true,
      tabs: true,
      notes: true,
      settings: true,
      extensions: true,
    }
    this.loadConfig()
  }

  setLocalDataCollectors(collectors) {
    this.localDataCollectors = collectors || null
  }

  loadConfig() {
    if (!fs.existsSync(this.configPath)) return
    try {
      const data = JSON.parse(fs.readFileSync(this.configPath, 'utf8'))
      this.serverUrl = data.serverUrl || DEFAULT_SERVER_URL
      this.lastSyncTimestamp = data.lastSyncTimestamp || 0
      this.lastSyncVersion = data.lastSyncVersion || 0
      if (data.syncOptions) this.syncOptions = { ...this.syncOptions, ...data.syncOptions }

      if (data.session) {
        const token = unprotectSecret(data.session.token)
        this.session = token ? {
          userId: data.session.userId,
          deviceId: data.session.deviceId,
          email: data.session.email,
          token,
        } : null
      }

      if (data.cachedMasterKey && canUseSafeStorage()) {
        const hex = unprotectSecret(data.cachedMasterKey)
        if (hex && hex.length === 64) {
          this.masterEncryptionKey = Buffer.from(hex, 'hex')
        }
      }
    } catch (e) {
      console.error('[SyncManager] Error loading config:', e.message)
    }
  }

  saveConfig() {
    try {
      const persistedSession = this.session ? {
        userId: this.session.userId,
        deviceId: this.session.deviceId,
        email: this.session.email,
        token: protectSecret(this.session.token),
      } : null

      const data = {
        serverUrl: this.serverUrl,
        session: persistedSession,
        cachedMasterKey: (this.masterEncryptionKey && canUseSafeStorage())
          ? protectSecret(this.masterEncryptionKey.toString('hex'))
          : null,
        lastSyncTimestamp: this.lastSyncTimestamp,
        lastSyncVersion: this.lastSyncVersion,
        syncOptions: this.syncOptions,
      }
      const dir = path.dirname(this.configPath)
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
      const tmp = `${this.configPath}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
      fs.renameSync(tmp, this.configPath)
    } catch (e) {
      console.error('[SyncManager] Error saving config:', e.message)
    }
  }

  setServerUrl(url) {
    const cleaned = String(url || DEFAULT_SERVER_URL).trim().replace(/\/$/, '')
    try {
      const parsed = new URL(cleaned)
      if (parsed.protocol !== 'https:' && !isLocalUrl(cleaned)) {
        throw new Error('Remote sync servers must use HTTPS')
      }
    } catch (err) {
      throw new Error(err.message || 'Invalid sync server URL')
    }
    this.serverUrl = cleaned
    this.saveConfig()
    this.reconnectWebSocket()
    return this.serverUrl
  }

  // ── Cryptography (Zero-Knowledge Key Derivation & AES-256-GCM) ───────────
  deriveKeys(masterPassword, salt, rounds = 600000) {
    const derivedKey = crypto.pbkdf2Sync(masterPassword, salt, rounds, 64, 'sha256')
    return {
      encryptionKey: derivedKey.subarray(0, 32),
      authHashKey: derivedKey.subarray(32, 64).toString('hex'),
    }
  }

  encryptData(plainObj, key = this.masterEncryptionKey) {
    if (!key) throw new Error('Master encryption key is locked. Please sign in again.')
    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
    let encrypted = cipher.update(JSON.stringify(plainObj), 'utf8', 'base64')
    encrypted += cipher.final('base64')
    return {
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      ciphertext: encrypted,
    }
  }

  decryptData(encryptedBlob, key = this.masterEncryptionKey) {
    if (!key) throw new Error('Master encryption key is locked. Please sign in again.')
    const blob = typeof encryptedBlob === 'string' ? JSON.parse(encryptedBlob) : encryptedBlob
    const { iv, tag, ciphertext } = blob
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'))
    decipher.setAuthTag(Buffer.from(tag, 'base64'))
    let decrypted = decipher.update(ciphertext, 'base64', 'utf8')
    decrypted += decipher.final('utf8')
    return JSON.parse(decrypted)
  }

  // ── HTTP API Request Helper ───────────────────────────────────────────────
  async apiRequest(endpoint, method = 'GET', body = null) {
    const urlObj = new URL(`${this.serverUrl}${endpoint}`)
    const lib = urlObj.protocol === 'https:' ? https : http
    const payload = body ? JSON.stringify(body) : null
    const headers = {
      'Content-Type': 'application/json',
      'User-Agent': `NeXusWeb-Sync-Client/${APP_VERSION}`,
    }

    if (this.session?.token) headers['Authorization'] = `Bearer ${this.session.token}`
    if (this.session?.deviceId) headers['X-Device-Id'] = this.session.deviceId
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload)

    return new Promise((resolve, reject) => {
      const req = lib.request(urlObj, { method, headers, timeout: 10000 }, (res) => {
        let raw = ''
        let bytes = 0
        res.on('data', chunk => {
          bytes += chunk.length
          if (bytes > MAX_RESPONSE_BYTES) {
            req.destroy()
            return reject(new Error('Sync response exceeded size limit'))
          }
          raw += chunk
        })
        res.on('end', () => {
          try {
            const data = JSON.parse(raw)
            if (res.statusCode === 403 && data.wiped) this.handleRemoteWipe()
            if (res.statusCode >= 200 && res.statusCode < 300) resolve(data)
            else reject(new Error(data.error || `HTTP ${res.statusCode}`))
          } catch (e) {
            reject(new Error(`Invalid server response: ${raw.slice(0, 100)}`))
          }
        })
      })

      req.on('error', err => reject(new Error(`Connection to sync server failed: ${err.message}`)))
      req.on('timeout', () => {
        req.destroy()
        reject(new Error('Sync server connection timed out'))
      })
      if (payload) req.write(payload)
      req.end()
    })
  }

  // ── Account Lifecycle ─────────────────────────────────────────────────────
  async getAuthParams(email) {
    return this.apiRequest('/api/auth/params', 'POST', { email })
  }

  async register({ email, masterPassword, deviceName }) {
    const salt = crypto.randomBytes(16).toString('hex')
    const { encryptionKey, authHashKey } = this.deriveKeys(masterPassword, salt)
    const recoveryPhrase = generateMnemonicPhrase(12)
    const recoveryPhraseHash = crypto.createHash('sha256').update(recoveryPhrase).digest('hex')

    const res = await this.apiRequest('/api/auth/register', 'POST', {
      email,
      authSalt: salt,
      authHashKey,
      kdfRounds: 600000,
      recoveryPhraseHash,
      deviceName: deviceName || 'Windows PC',
      deviceType: 'desktop',
      os: process.platform === 'win32' ? 'Windows' : (process.platform === 'linux' ? 'Linux' : 'Android'),
    })

    if (res.success) {
      this.isDisposed = false
      this.masterEncryptionKey = encryptionKey
      this.session = { userId: res.userId, deviceId: res.deviceId, token: res.token, email: res.email }
      this.lastSyncVersion = 0
      this.saveConfig()
      this.connectWebSocket()
      this.notifyListeners({ status: 'connected', email: res.email })
    }

    // Return recovery phrase ONLY in the registration response (never persisted to disk!)
    return { ...res, recoveryPhrase }
  }

  async login({ email, masterPassword, totpCode, deviceName }) {
    const params = await this.getAuthParams(email)
    if (!params.success) throw new Error('Could not fetch authentication parameters')

    const { encryptionKey, authHashKey } = this.deriveKeys(masterPassword, params.authSalt, params.kdfRounds || 600000)

    const res = await this.apiRequest('/api/auth/login', 'POST', {
      email,
      authHashKey,
      totpCode: totpCode || undefined,
      deviceName: deviceName || 'Windows PC',
      deviceType: 'desktop',
      os: process.platform === 'win32' ? 'Windows' : 'Linux',
    })

    if (res.requires2FA) {
      return { success: false, requires2FA: true, message: res.message || res.error }
    }

    if (res.success) {
      this.isDisposed = false
      this.masterEncryptionKey = encryptionKey
      this.session = { userId: res.userId, deviceId: res.deviceId, token: res.token, email: res.email }
      this.saveConfig()
      this.connectWebSocket()
      this.notifyListeners({ status: 'connected', email: res.email })
    }
    return res
  }

  clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  closeWebSocket() {
    this.clearReconnectTimer()
    if (this.ws) {
      try {
        if (typeof this.ws.removeAllListeners === 'function') this.ws.removeAllListeners()
        this.ws.close()
      } catch (e) {}
      this.ws = null
    }
  }

  logout() {
    this.session = null
    this.masterEncryptionKey = null
    this.lastSyncVersion = 0
    this.reconnectAttempts = 0
    this.closeWebSocket()
    this.saveConfig()
    this.notifyListeners({ status: 'logged_out' })
    return { success: true }
  }

  dispose() {
    this.isDisposed = true
    this.closeWebSocket()
  }

  async setup2FA() {
    if (!this.session?.token) {
      return { success: false, error: 'Please sign in to your vault first before configuring 2FA.' }
    }
    try { return await this.apiRequest('/api/auth/2fa/setup', 'POST') }
    catch (err) { return { success: false, error: err.message } }
  }

  async verify2FA(code) {
    if (!this.session?.token) {
      return { success: false, error: 'Please sign in to your vault first.' }
    }
    try { return await this.apiRequest('/api/auth/2fa/verify', 'POST', { code }) }
    catch (err) { return { success: false, error: err.message } }
  }

  async getDevices() {
    return this.apiRequest('/api/devices', 'GET')
  }

  async revokeDevice(deviceId) {
    return this.apiRequest('/api/devices/revoke', 'POST', { deviceId })
  }

  async wipeDevice(deviceId) {
    return this.apiRequest('/api/devices/wipe', 'POST', { deviceId })
  }

  async getStatus() {
    if (!this.session) {
      return { signedIn: false, serverUrl: this.serverUrl, lastSyncTimestamp: this.lastSyncTimestamp }
    }
    try {
      const res = await this.apiRequest('/api/sync/status', 'GET')
      return {
        signedIn: true,
        keyUnlocked: !!this.masterEncryptionKey,
        serverUrl: this.serverUrl,
        email: this.session.email,
        deviceId: this.session.deviceId,
        lastSyncTimestamp: this.lastSyncTimestamp,
        ...res,
      }
    } catch (e) {
      return {
        signedIn: true,
        keyUnlocked: !!this.masterEncryptionKey,
        offline: true,
        serverUrl: this.serverUrl,
        email: this.session.email,
        deviceId: this.session.deviceId,
        lastSyncTimestamp: this.lastSyncTimestamp,
        error: e.message,
      }
    }
  }

  // ── Sync Execution ────────────────────────────────────────────────────────
  async syncNow(localDataCollectors = null) {
    const collectors = localDataCollectors || this.localDataCollectors
    if (!this.session) return { success: false, error: 'Not signed in' }
    if (!this.masterEncryptionKey) {
      return { success: false, error: 'Encryption key locked. Please sign in again to unlock sync.' }
    }
    if (this.isSyncing) return { success: false, error: 'Sync already in progress' }

    this.isSyncing = true
    this.notifyListeners({ status: 'syncing' })

    try {
      const pullRes = await this.apiRequest('/api/sync/pull', 'POST', {
        sinceVersion: this.lastSyncVersion || 0,
        sinceTimestamp: this.lastSyncTimestamp || 0,
      })

      const incomingItems = []
      if (pullRes && Array.isArray(pullRes.items)) {
        for (const item of pullRes.items) {
          try {
            const decrypted = this.decryptData(item.encryptedPayload)
            incomingItems.push({
              collection: String(item.collection || '').toLowerCase(),
              id: item.id,
              data: decrypted,
              modifiedAt: item.modifiedAt,
            })
          } catch (e) {
            console.warn(`[SyncManager] Decryption skipped on ${item.collection}:${item.id}`, e.message)
          }
        }
      }

      if (collectors?.applyIncoming && (incomingItems.length > 0 || (pullRes?.tombstones?.length > 0))) {
        await collectors.applyIncoming(incomingItems, pullRes.tombstones || [])
      }

      const itemsToPush = []
      if (collectors?.getLocalModified) {
        const localModified = await collectors.getLocalModified(this.lastSyncTimestamp)
        for (const localItem of localModified) {
          itemsToPush.push({
            collection: localItem.collection,
            id: localItem.id,
            encryptedPayload: JSON.stringify(this.encryptData(localItem.data)),
            version: localItem.version || 1,
            modifiedAt: localItem.modifiedAt || Date.now(),
          })
        }
      }

      let pushRes = null
      if (itemsToPush.length > 0) {
        pushRes = await this.apiRequest('/api/sync/push', 'POST', { items: itemsToPush })
      }

      this.lastSyncTimestamp = pullRes?.serverTimestamp || Date.now()
      this.lastSyncVersion = Math.max(this.lastSyncVersion, Number(pullRes?.token_version || 0), Number(pushRes?.version || 0))
      this.saveConfig()
      this.notifyListeners({ status: 'synced', timestamp: this.lastSyncTimestamp, count: incomingItems.length + itemsToPush.length })
      return { success: true, pulled: incomingItems.length, pushed: itemsToPush.length }
    } catch (e) {
      console.error('[SyncManager] Sync failed:', e.message)
      this.notifyListeners({ status: 'error', error: e.message })
      return { success: false, error: e.message }
    } finally {
      this.isSyncing = false
    }
  }

  async sendTabToDevice(targetDeviceId, tabData) {
    if (!this.session || !this.masterEncryptionKey) throw new Error('Must be signed in with unlocked vault to send tab')
    const encryptedPayload = this.encryptData(tabData)
    return this.apiRequest('/api/sync/send-tab', 'POST', {
      targetDeviceId,
      encryptedTabPayload: JSON.stringify(encryptedPayload),
    })
  }

  // ── Real-Time WebSocket Channel (compatible with `ws` & global WebSocket) ─
  connectWebSocket() {
    if (this.isDisposed || !this.session?.token || !WebSocketClient) return
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return
    this.clearReconnectTimer()

    try {
      const wsUrl = this.serverUrl.replace(/^http/, 'ws') + `/api/sync/ws?token=${encodeURIComponent(this.session.token)}`
      const ws = new WebSocketClient(wsUrl)
      this.ws = ws

      const onOpen = () => {
        this.reconnectAttempts = 0
        console.log('[SyncManager] WebSocket connected to ChevronNexus Sync')
      }
      const onMessage = (rawEvt) => {
        try {
          const text = typeof rawEvt === 'string' ? rawEvt : (rawEvt && rawEvt.data !== undefined ? String(rawEvt.data) : rawEvt.toString())
          const event = JSON.parse(text)
          if (event.event === 'invalidation' || event.type === 'sync-changed') {
            this.syncNow().catch(() => {})
          } else if (event.event === 'tab_received' || event.type === 'received-tab') {
            const tabData = event.tab || (event.encryptedTabPayload ? this.decryptData(event.encryptedTabPayload) : null)
            if (tabData) this.notifyReceivedTab(tabData)
          } else if (event.event === 'remote_wipe' || event.type === 'wipe-command') {
            this.handleRemoteWipe()
          }
        } catch (e) {}
      }
      const onClose = () => {
        if (this.ws === ws) this.ws = null
        if (this.isDisposed || !this.session?.token) return
        const delay = Math.min(60000, 5000 * Math.pow(2, this.reconnectAttempts++))
        this.clearReconnectTimer()
        this.reconnectTimer = setTimeout(() => this.connectWebSocket(), delay)
      }

      if (typeof ws.on === 'function') {
        ws.on('open', onOpen)
        ws.on('message', onMessage)
        ws.on('close', onClose)
        ws.on('error', () => {})
      } else if (typeof ws.addEventListener === 'function') {
        ws.addEventListener('open', onOpen)
        ws.addEventListener('message', onMessage)
        ws.addEventListener('close', onClose)
        ws.addEventListener('error', () => {})
      }
    } catch (e) {
      console.warn('[SyncManager] WebSocket init error:', e.message)
    }
  }

  reconnectWebSocket() {
    this.reconnectAttempts = 0
    this.closeWebSocket()
    this.connectWebSocket()
  }

  handleRemoteWipe() {
    console.warn('[SyncManager] REMOTE WIPE COMMAND RECEIVED! Purging local sync state.')
    this.logout()
    this.notifyListeners({ status: 'wiped', message: 'This device was remotely erased by account owner.' })
  }

  onSyncUpdate(callback) {
    this.syncListeners.add(callback)
    return () => this.syncListeners.delete(callback)
  }

  notifyListeners(data) {
    for (const listener of this.syncListeners) {
      try { listener(data) } catch (e) {}
    }
  }

  onReceivedTab(callback) {
    this.receivedTabListeners.add(callback)
    return () => this.receivedTabListeners.delete(callback)
  }

  notifyReceivedTab(tab) {
    for (const listener of this.receivedTabListeners) {
      try { listener(tab) } catch (e) {}
    }
  }
}

module.exports = SyncManager
