/**
 * embeddedSyncServer.js - NeXusWeb V10.5.5 Hardened In-Process Sync Engine
 * Security & Feature Upgrades:
 * - Persistent JWT secret (encrypted via safeStorage when available)
 * - Active session verification on EVERY request (revoked/wiped devices rejected immediately)
 * - IDOR checks on device revoke & wipe (device must belong to authenticated user)
 * - Real Base32 RFC 6238 TOTP 2FA (HMAC-SHA1, ±1 window, constant-time compare, enforced on login)
 * - ZERO external secret leakage (no api.qrserver.com call!)
 * - Restricted loopback CORS (no wildcard '*') & 10 MB request body cap
 * - Constant-time HMAC/password hash verification
 * - Real WebSocket server (/api/sync/ws) for instant invalidations, Send Tab & remote wipe
 * - Atomic JSON persistence (.tmp + rename) & clean shutdown
 */

const http = require('http')
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')

let WebSocketServer = null
try {
  WebSocketServer = require('ws').WebSocketServer || require('ws').Server
} catch (e) {}

let safeStorage = null
try {
  safeStorage = require('electron').safeStorage
} catch (e) {}

const PORT = 8080
const MAX_BODY_BYTES = 10 * 1024 * 1024
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const ENC_PREFIX = 'NEXUS_SAFE_V1:'

let activeServerInstance = null
let activeWssInstance = null

function canUseSafeStorage() {
  try {
    return safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()
  } catch (e) {
    return false
  }
}

function atomicWrite(filePath, content) {
  const dir = path.dirname(filePath)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  const tmp = `${filePath}.${process.pid}.tmp`
  fs.writeFileSync(tmp, content, 'utf8')
  fs.renameSync(tmp, filePath)
}

function loadOrCreateJwtSecret(dataDir) {
  const secretPath = path.join(dataDir, 'jwt_secret.key')
  try {
    if (fs.existsSync(secretPath)) {
      const raw = fs.readFileSync(secretPath, 'utf8').trim()
      if (raw.startsWith(ENC_PREFIX)) {
        if (canUseSafeStorage()) {
          return safeStorage.decryptString(Buffer.from(raw.slice(ENC_PREFIX.length), 'base64'))
        }
      } else if (raw.length >= 32) {
        return raw
      }
    }
  } catch (e) {}

  const fresh = crypto.randomBytes(32).toString('hex')
  try {
    if (canUseSafeStorage()) {
      const enc = safeStorage.encryptString(fresh)
      atomicWrite(secretPath, `${ENC_PREFIX}${enc.toString('base64')}`)
    } else {
      atomicWrite(secretPath, fresh)
    }
  } catch (e) {}
  return fresh
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8')
  const bufB = Buffer.from(String(b || ''), 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

// ── RFC 4648 Base32 & RFC 6238 TOTP Implementation ───────────────────────────
function generateBase32Secret(byteLen = 20) {
  const bytes = crypto.randomBytes(byteLen)
  let bits = 0
  let value = 0
  let output = ''
  for (const b of bytes) {
    value = (value << 8) | b
    bits += 8
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  }
  return output
}

function base32ToBuffer(base32) {
  const clean = String(base32 || '').toUpperCase().replace(/[^A-Z2-7]/g, '')
  let bits = 0
  let value = 0
  const bytes = []
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch)
    if (idx === -1) continue
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

function generateTotp(secretBase32, counter) {
  const key = base32ToBuffer(secretBase32)
  const buf = Buffer.alloc(8)
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0)
  buf.writeUInt32BE(counter >>> 0, 4)
  const hmac = crypto.createHmac('sha1', key).update(buf).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const code = (
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff)
  ) % 1000000
  return String(code).padStart(6, '0')
}

function verifyTotp(secretBase32, inputCode, windowSteps = 1) {
  const code = String(inputCode || '').replace(/\s+/g, '')
  if (!/^\d{6}$/.test(code) || !secretBase32) return false
  const currentStep = Math.floor(Date.now() / 30000)
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const expected = generateTotp(secretBase32, currentStep + delta)
    if (timingSafeEqualStr(expected, code)) return true
  }
  return false
}

function isAllowedCorsOrigin(origin) {
  if (!origin) return false
  if (origin === 'null') return false
  try {
    const u = new URL(origin)
    return u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1'
  } catch (e) {
    return false
  }
}

function isSyncServerRunning() {
  return !!activeServerInstance
}

function stopEmbeddedSyncServer() {
  if (activeWssInstance) {
    try {
      for (const client of activeWssInstance.clients) {
        try { client.close() } catch (e) {}
      }
      activeWssInstance.close()
    } catch (e) {}
    activeWssInstance = null
  }
  if (activeServerInstance) {
    try {
      activeServerInstance.close()
      console.log('[Embedded Sync 1.2.5] Server stopped.')
    } catch (e) {}
    activeServerInstance = null
  }
}

function startEmbeddedSyncServer(userDataPath) {
  if (activeServerInstance) return activeServerInstance
  const dataDir = path.join(userDataPath, 'chevronnexus_sync_v1.2.0')
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true })
  }

  const JWT_SECRET = loadOrCreateJwtSecret(dataDir)
  const dbFilePath = path.join(dataDir, 'nexus_sync_v1.2.0.json')

  class VersionedSyncDatabase {
    constructor() {
      this.users = new Map()
      this.devices = new Map()
      this.deviceGuidMap = new Map()
      this.sessions = new Map()
      this.entities = new Map()
      this.userVersions = new Map()
      this.totpSecrets = new Map() // userId -> { userId, secret, pending: bool }
      this.load()
    }

    load() {
      if (!fs.existsSync(dbFilePath)) return
      try {
        const data = JSON.parse(fs.readFileSync(dbFilePath, 'utf8'))
        if (data.users) data.users.forEach(u => this.users.set(u.id, u))
        if (data.devices) {
          data.devices.forEach(d => {
            this.devices.set(d.id, d)
            if (d.clientCacheGuid) this.deviceGuidMap.set(d.clientCacheGuid, d)
          })
        }
        if (data.sessions) data.sessions.forEach(s => this.sessions.set(s.token, s))
        if (data.userVersions) Object.entries(data.userVersions).forEach(([k, v]) => this.userVersions.set(k, Number(v)))
        if (data.entities) {
          data.entities.forEach(e => {
            this.entities.set(`${e.userId}:${e.modelType}:${e.entityId}`, e)
          })
        }
        if (data.totpSecrets) data.totpSecrets.forEach(s => this.totpSecrets.set(s.userId, s))
        console.log(`[Embedded Sync 1.2.5] Loaded: ${this.users.size} users, ${this.entities.size} entities.`)
      } catch (e) {
        console.error('[Embedded Sync 1.2.5] Failed to load DB:', e.message)
      }
    }

    save() {
      try {
        const data = {
          version: '1.2.5',
          savedAt: Date.now(),
          users: Array.from(this.users.values()),
          devices: Array.from(this.devices.values()),
          sessions: Array.from(this.sessions.values()),
          userVersions: Object.fromEntries(this.userVersions.entries()),
          entities: Array.from(this.entities.values()),
          totpSecrets: Array.from(this.totpSecrets.values()),
        }
        atomicWrite(dbFilePath, JSON.stringify(data, null, 2))
      } catch (e) {
        console.error('[Embedded Sync 1.2.5] Failed to save DB:', e.message)
      }
    }

    nextVersionForUser(userId) {
      const next = (this.userVersions.get(userId) || 0) + 1
      this.userVersions.set(userId, next)
      return next
    }

    getCurrentVersionForUser(userId) {
      return this.userVersions.get(userId) || 0
    }

    createUser({ email, authSalt, authHashKey, kdfRounds = 600000, recoveryPhraseHash }) {
      const userId = `usr_${crypto.randomBytes(12).toString('hex')}`
      const user = {
        id: userId,
        email: email.toLowerCase().trim(),
        authSalt,
        authHashKey,
        kdfRounds,
        recoveryPhraseHash,
        is2FAEnabled: false,
        createdAt: Date.now(),
      }
      this.users.set(userId, user)
      this.userVersions.set(userId, 0)
      this.save()
      return user
    }

    findUserByEmail(email) {
      const lower = (email || '').toLowerCase().trim()
      for (const u of this.users.values()) {
        if (u.email.toLowerCase() === lower) return u
      }
      return null
    }

    findUserById(userId) {
      return this.users.get(userId) || null
    }

    updateUser(userId, patch) {
      const u = this.users.get(userId)
      if (!u) return null
      Object.assign(u, patch)
      this.save()
      return u
    }

    setTotpSecret(userId, secret, pending = true) {
      this.totpSecrets.set(userId, { userId, secret, pending, updatedAt: Date.now() })
      this.save()
    }

    getTotpSecret(userId) {
      return this.totpSecrets.get(userId) || null
    }

    registerDevice({ userId, clientCacheGuid, name, type = 'desktop', os = 'Windows', ip = '127.0.0.1' }) {
      const guid = clientCacheGuid || `guid_${crypto.randomBytes(12).toString('hex')}`
      let device = this.deviceGuidMap.get(guid)
      if (device && device.userId === userId && !device.isWiped) {
        device.name = name || device.name
        device.os = os || device.os
        device.ip = ip
        device.lastActiveAt = Date.now()
      } else {
        const deviceId = `dev_${crypto.randomBytes(8).toString('hex')}`
        device = {
          id: deviceId,
          userId,
          clientCacheGuid: guid,
          name: name || 'NeXusWeb Device',
          type,
          os,
          ip,
          isWiped: false,
          registeredAt: Date.now(),
          lastActiveAt: Date.now(),
        }
        this.devices.set(deviceId, device)
        this.deviceGuidMap.set(guid, device)
      }
      this.save()
      return device
    }

    getDevicesForUser(userId) {
      return Array.from(this.devices.values()).filter(d => d.userId === userId)
    }

    getDeviceById(deviceId) {
      return this.devices.get(deviceId) || null
    }

    removeDevice(deviceId, ownerUserId) {
      const d = this.devices.get(deviceId)
      if (!d || d.userId !== ownerUserId) return false
      this.devices.delete(deviceId)
      if (this.deviceGuidMap.get(d.clientCacheGuid)?.id === d.id) {
        this.deviceGuidMap.delete(d.clientCacheGuid)
      }
      this.deleteSessionsForDevice(deviceId)
      this.save()
      return true
    }

    wipeDevice(deviceId, ownerUserId) {
      const d = this.devices.get(deviceId)
      if (!d || d.userId !== ownerUserId) return false
      d.isWiped = true
      this.deleteSessionsForDevice(deviceId)
      this.save()
      return true
    }

    createSession({ token, userId, deviceId, clientCacheGuid }) {
      const session = {
        token,
        userId,
        deviceId,
        clientCacheGuid,
        createdAt: Date.now(),
        expiresAt: Date.now() + 86400 * 30 * 1000,
      }
      this.sessions.set(token, session)
      this.save()
      return session
    }

    isValidSession(token) {
      const s = this.sessions.get(token)
      if (!s) return false
      if (s.expiresAt && s.expiresAt < Date.now()) {
        this.sessions.delete(token)
        this.save()
        return false
      }
      const device = this.devices.get(s.deviceId)
      if (device && device.isWiped) return false
      return true
    }

    deleteSessionsForDevice(deviceId) {
      let changed = false
      for (const [token, s] of this.sessions.entries()) {
        if (s.deviceId === deviceId) {
          this.sessions.delete(token)
          changed = true
        }
      }
      if (changed) this.save()
    }

    commitEntities(userId, clientCacheGuid, entitiesList = []) {
      const entryResponses = []
      const now = Date.now()

      for (const item of entitiesList) {
        if (!item) continue
        const entityId = item.id_string || item.entityId || item.id || `ent_${crypto.randomBytes(8).toString('hex')}`
        const modelType = String(item.modelType || item.collection || 'BOOKMARKS').toUpperCase()
        const isDeleted = !!(item.deleted || item.is_deleted)
        const key = `${userId}:${modelType}:${entityId}`
        const newVersion = this.nextVersionForUser(userId)

        this.entities.set(key, {
          userId,
          entityId,
          modelType,
          version: newVersion,
          isDeleted,
          ctime: item.ctime || now,
          mtime: now,
          name: item.name || '',
          clientTag: item.client_defined_unique_tag || item.clientTag || null,
          serverTag: item.server_defined_unique_tag || item.serverTag || null,
          originatorCacheGuid: clientCacheGuid || item.originator_cache_guid || null,
          encryptedPayload: item.encrypted_specifics || item.encryptedPayload || null,
        })

        entryResponses.push({
          response_type: 0,
          id_string: entityId,
          version: newVersion,
          mtime: now,
        })
      }

      this.save()
      return {
        success: true,
        entryresponse: entryResponses,
        currentVersion: this.getCurrentVersionForUser(userId),
      }
    }

    getUpdates(userId, modelType = null, fromVersion = 0, batchSize = 100) {
      const targetType = modelType ? modelType.toUpperCase() : null
      const matched = []
      for (const e of this.entities.values()) {
        if (e.userId === userId && (!targetType || e.modelType === targetType) && e.version > fromVersion) {
          matched.push(e)
        }
      }
      matched.sort((a, b) => a.version - b.version)
      const batch = matched.slice(0, batchSize)
      const highestVersion = batch.length > 0 ? batch[batch.length - 1].version : fromVersion

      return {
        entries: batch.map(e => ({
          id_string: e.entityId,
          id: e.entityId,
          collection: e.modelType.toLowerCase(),
          modelType: e.modelType,
          version: e.version,
          mtime: e.mtime,
          modifiedAt: e.mtime,
          ctime: e.ctime,
          name: e.name,
          deleted: e.isDeleted,
          is_deleted: e.isDeleted,
          client_defined_unique_tag: e.clientTag,
          server_defined_unique_tag: e.serverTag,
          originator_cache_guid: e.originatorCacheGuid,
          encrypted_specifics: e.encryptedPayload,
          encryptedPayload: e.encryptedPayload,
        })),
        changes_remaining: Math.max(0, matched.length - batch.length),
        new_token_version: highestVersion,
        server_version: this.getCurrentVersionForUser(userId),
      }
    }

    getUserStats(userId) {
      let totalActive = 0
      let totalTombstones = 0
      let totalPayloadBytes = 0
      const collectionCounts = {}
      for (const e of this.entities.values()) {
        if (e.userId !== userId) continue
        if (e.isDeleted) totalTombstones++
        else {
          totalActive++
          collectionCounts[e.modelType] = (collectionCounts[e.modelType] || 0) + 1
        }
        totalPayloadBytes += (e.encryptedPayload || '').length
      }
      return {
        currentVersion: this.getCurrentVersionForUser(userId),
        totalActiveItems: totalActive,
        totalTombstones,
        totalBytes: totalPayloadBytes,
        collectionCounts,
        devicesCount: this.getDevicesForUser(userId).length,
      }
    }
  }

  const db = new VersionedSyncDatabase()
  const wsClients = new Map() // deviceId -> Set<WebSocket>

  function notifyUserDevices(userId, payload, excludeDeviceId = null) {
    const msg = JSON.stringify(payload)
    for (const d of db.getDevicesForUser(userId)) {
      if (excludeDeviceId && d.id === excludeDeviceId) continue
      const set = wsClients.get(d.id)
      if (!set) continue
      for (const ws of set) {
        if (ws.readyState === 1) {
          try { ws.send(msg) } catch (e) {}
        }
      }
    }
  }

  function notifySingleDevice(deviceId, payload) {
    const set = wsClients.get(deviceId)
    if (!set) return 0
    const msg = JSON.stringify(payload)
    let delivered = 0
    for (const ws of set) {
      if (ws.readyState === 1) {
        try {
          ws.send(msg)
          delivered++
        } catch (e) {}
      }
    }
    return delivered
  }

  function hashAuthKey(authHashKey, salt) {
    return crypto.pbkdf2Sync(authHashKey, salt, 100000, 32, 'sha256').toString('hex')
  }

  function signToken(payload) {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
    const exp = Math.floor(Date.now() / 1000) + 86400 * 30
    const claims = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url')
    const signature = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${claims}`).digest('base64url')
    return `${header}.${claims}.${signature}`
  }

  function verifyToken(token) {
    try {
      if (!token) return null
      const parts = String(token).split('.')
      if (parts.length !== 3) return null
      const [header, claims, signature] = parts
      const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${claims}`).digest('base64url')
      if (!timingSafeEqualStr(expected, signature)) return null
      const payload = JSON.parse(Buffer.from(claims, 'base64url').toString('utf8'))
      if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null
      if (!db.isValidSession(token)) return null
      return payload
    } catch (e) {
      return null
    }
  }

  function sendJson(req, res, statusCode, data) {
    const jsonStr = JSON.stringify(data)
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(jsonStr),
      'X-Content-Type-Options': 'nosniff',
    }
    const origin = req.headers['origin']
    if (isAllowedCorsOrigin(origin)) {
      headers['Access-Control-Allow-Origin'] = origin
      headers['Vary'] = 'Origin'
      headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS'
      headers['Access-Control-Allow-Headers'] = 'Origin, Content-Type, Accept, Authorization, X-Device-Id, X-Client-Cache-Guid'
    }
    res.writeHead(statusCode, headers)
    res.end(jsonStr)
  }

  function parseBody(req) {
    return new Promise((resolve, reject) => {
      let body = ''
      let bytes = 0
      req.on('data', chunk => {
        bytes += chunk.length
        if (bytes > MAX_BODY_BYTES) {
          req.destroy()
          return reject(new Error('Request payload exceeds limit'))
        }
        body += chunk
      })
      req.on('end', () => {
        try { resolve(body ? JSON.parse(body) : {}) }
        catch (e) { resolve({}) }
      })
      req.on('error', () => resolve({}))
    })
  }

  function extractUser(req) {
    const authHeader = req.headers['authorization'] || ''
    if (authHeader.startsWith('Bearer ')) {
      return verifyToken(authHeader.slice(7).trim())
    }
    return null
  }

  const server = http.createServer(async (req, res) => {
    const origin = req.headers['origin']
    if (origin && !isAllowedCorsOrigin(origin)) {
      return sendJson(req, res, 403, { success: false, error: 'Cross-origin access denied' })
    }

    if (req.method === 'OPTIONS') {
      const headers = {}
      if (isAllowedCorsOrigin(origin)) {
        headers['Access-Control-Allow-Origin'] = origin
        headers['Vary'] = 'Origin'
        headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS'
        headers['Access-Control-Allow-Headers'] = 'Origin, Content-Type, Accept, Authorization, X-Device-Id, X-Client-Cache-Guid'
      }
      res.writeHead(204, headers)
      return res.end()
    }

    const urlObj = new URL(req.url, `http://127.0.0.1:${PORT}`)
    const pathname = urlObj.pathname

    try {
      if (pathname === '/' && req.method === 'GET') {
        return sendJson(req, res, 200, {
          status: 'online',
          service: 'ChevronNexus In-Process Sync Engine',
          version: '1.2.5',
          e2ee: 'Zero-Knowledge AES-256-GCM',
          serverTime: Date.now(),
        })
      }

      // Do NOT disclose account existence or is2FAEnabled to prevent enumeration
      if (pathname === '/api/auth/params' && req.method === 'POST') {
        const { email } = await parseBody(req)
        if (!email) return sendJson(req, res, 400, { success: false, error: 'Email is required' })
        const user = db.findUserByEmail(email)
        const salt = user
          ? user.authSalt
          : crypto.createHash('sha256').update(`salt:${JWT_SECRET}:${email.toLowerCase()}`).digest('hex').slice(0, 32)
        return sendJson(req, res, 200, {
          success: true,
          authSalt: salt,
          kdfRounds: user?.kdfRounds || 600000,
        })
      }

      if (pathname === '/api/auth/register' && req.method === 'POST') {
        const { email, authSalt, authHashKey, kdfRounds, recoveryPhraseHash, deviceName, deviceType, os, clientCacheGuid } = await parseBody(req)
        if (!email || !authSalt || !authHashKey || !recoveryPhraseHash) {
          return sendJson(req, res, 400, { success: false, error: 'Missing registration parameters' })
        }
        if (db.findUserByEmail(email)) {
          return sendJson(req, res, 409, { success: false, error: 'An account with this email already exists' })
        }
        const serverStoredHash = hashAuthKey(authHashKey, authSalt)
        const user = db.createUser({ email, authSalt, authHashKey: serverStoredHash, kdfRounds: kdfRounds || 600000, recoveryPhraseHash })
        const device = db.registerDevice({ userId: user.id, clientCacheGuid, name: deviceName || 'Desktop Browser', type: deviceType || 'desktop', os: os || 'Windows' })
        const token = signToken({ userId: user.id, email: user.email, deviceId: device.id, clientCacheGuid: device.clientCacheGuid })
        db.createSession({ token, userId: user.id, deviceId: device.id, clientCacheGuid: device.clientCacheGuid })
        return sendJson(req, res, 200, { success: true, userId: user.id, deviceId: device.id, clientCacheGuid: device.clientCacheGuid, token, email: user.email, is2FAEnabled: false })
      }

      if (pathname === '/api/auth/login' && req.method === 'POST') {
        const { email, authHashKey, totpCode, deviceName, deviceType, os, clientCacheGuid } = await parseBody(req)
        if (!email || !authHashKey) return sendJson(req, res, 400, { success: false, error: 'Email and password required' })
        const user = db.findUserByEmail(email)
        if (!user) return sendJson(req, res, 401, { success: false, error: 'Invalid email or master password' })
        const computedHash = hashAuthKey(authHashKey, user.authSalt)
        if (!timingSafeEqualStr(computedHash, user.authHashKey)) {
          return sendJson(req, res, 401, { success: false, error: 'Invalid email or master password' })
        }

        if (user.is2FAEnabled) {
          const rec = db.getTotpSecret(user.id)
          if (!totpCode) {
            return sendJson(req, res, 200, { success: false, requires2FA: true, message: 'Enter your 6-digit authenticator code to continue.' })
          }
          if (!rec || !verifyTotp(rec.secret, totpCode, 1)) {
            return sendJson(req, res, 401, { success: false, requires2FA: true, error: 'Invalid 6-digit 2FA authenticator code' })
          }
        }

        const device = db.registerDevice({ userId: user.id, clientCacheGuid, name: deviceName || 'NeXusWeb Device', type: deviceType || 'desktop', os: os || 'Windows' })
        const token = signToken({ userId: user.id, email: user.email, deviceId: device.id, clientCacheGuid: device.clientCacheGuid })
        db.createSession({ token, userId: user.id, deviceId: device.id, clientCacheGuid: device.clientCacheGuid })
        return sendJson(req, res, 200, { success: true, userId: user.id, deviceId: device.id, clientCacheGuid: device.clientCacheGuid, token, email: user.email, is2FAEnabled: !!user.is2FAEnabled })
      }

      // ── Authenticated Routes ───────────────────────────────────────────────
      const authUser = extractUser(req)
      if (!authUser || !authUser.userId) {
        return sendJson(req, res, 401, { success: false, error: 'Authorization token invalid or revoked' })
      }

      // Real Base32 TOTP setup — ZERO external network calls (secret never leaves device)
      if (pathname === '/api/auth/2fa/setup' && req.method === 'POST') {
        const user = db.findUserById(authUser.userId)
        const secret = generateBase32Secret(20)
        db.setTotpSecret(authUser.userId, secret, true)
        const otpauthUrl = `otpauth://totp/ChevronNexus:${encodeURIComponent(user?.email || 'User')}?secret=${secret}&issuer=ChevronNexus&algorithm=SHA1&digits=6&period=30`
        return sendJson(req, res, 200, {
          success: true,
          secret,
          otpauthUrl,
          qrCodeUrl: null,
          offlineOnly: true,
        })
      }

      if (pathname === '/api/auth/2fa/verify' && req.method === 'POST') {
        const { code } = await parseBody(req)
        const rec = db.getTotpSecret(authUser.userId)
        if (!rec || !rec.secret) {
          return sendJson(req, res, 400, { success: false, error: 'Start 2FA setup first before verifying.' })
        }
        if (!verifyTotp(rec.secret, code, 1)) {
          return sendJson(req, res, 400, { success: false, error: 'Invalid 6-digit TOTP code. Check your authenticator app clock and try again.' })
        }
        db.setTotpSecret(authUser.userId, rec.secret, false)
        db.updateUser(authUser.userId, { is2FAEnabled: true })
        return sendJson(req, res, 200, { success: true, message: 'Two-Factor Authentication verified and enabled!' })
      }

      if (pathname === '/api/devices' && req.method === 'GET') {
        return sendJson(req, res, 200, { success: true, devices: db.getDevicesForUser(authUser.userId) })
      }

      if (pathname === '/api/devices/revoke' && req.method === 'POST') {
        const { deviceId } = await parseBody(req)
        const ok = deviceId ? db.removeDevice(deviceId, authUser.userId) : false
        if (!ok) return sendJson(req, res, 404, { success: false, error: 'Device not found for this account' })
        return sendJson(req, res, 200, { success: true })
      }

      if (pathname === '/api/devices/wipe' && req.method === 'POST') {
        const { deviceId } = await parseBody(req)
        const ok = deviceId ? db.wipeDevice(deviceId, authUser.userId) : false
        if (!ok) return sendJson(req, res, 404, { success: false, error: 'Device not found for this account' })
        notifySingleDevice(deviceId, { event: 'remote_wipe', type: 'wipe-command' })
        return sendJson(req, res, 200, { success: true })
      }

      if ((pathname === '/command' || pathname === '/command/') && req.method === 'POST') {
        const body = await parseBody(req)
        const clientCacheGuid = req.headers['x-client-cache-guid'] || authUser.clientCacheGuid
        const response = { error_code: 0, server_time: Date.now(), store_birthday: `birthday_${authUser.userId}` }

        if (body.commit && Array.isArray(body.commit.entries)) {
          const commitRes = db.commitEntities(authUser.userId, clientCacheGuid, body.commit.entries)
          response.commit = { entryresponse: commitRes.entryresponse }
          notifyUserDevices(authUser.userId, { event: 'invalidation', version: commitRes.currentVersion }, authUser.deviceId)
        }
        if (body.get_updates) {
          const updateRes = db.getUpdates(authUser.userId, body.get_updates.collection || null, Number(body.get_updates.token_version || 0), 100)
          response.get_updates = {
            entries: updateRes.entries,
            changes_remaining: updateRes.changes_remaining,
            token_version: updateRes.new_token_version,
          }
        }
        return sendJson(req, res, 200, response)
      }

      if (pathname === '/api/sync/push' && req.method === 'POST') {
        const { items = [], tombstones = [] } = await parseBody(req)
        const all = items.concat(tombstones.map(t => ({ ...t, deleted: true })))
        const commitRes = db.commitEntities(authUser.userId, authUser.clientCacheGuid, all)
        notifyUserDevices(authUser.userId, { event: 'invalidation', version: commitRes.currentVersion }, authUser.deviceId)
        return sendJson(req, res, 200, { success: true, serverTimestamp: Date.now(), accepted: commitRes.entryresponse.length, version: commitRes.currentVersion })
      }

      if (pathname === '/api/sync/pull' && req.method === 'POST') {
        const { collection, sinceVersion = 0, sinceTimestamp = 0 } = await parseBody(req)
        const cursor = Number(sinceVersion) || 0
        const updateRes = db.getUpdates(authUser.userId, collection, cursor, 100)
        // Also filter out unchanged entries when caller passes sinceTimestamp without sinceVersion
        const minTs = cursor === 0 ? (Number(sinceTimestamp) || 0) : 0
        const filtered = minTs > 0 ? updateRes.entries.filter(e => e.mtime > minTs) : updateRes.entries
        return sendJson(req, res, 200, {
          success: true,
          serverTimestamp: Date.now(),
          items: filtered.filter(e => !e.deleted),
          tombstones: filtered.filter(e => e.deleted),
          token_version: updateRes.new_token_version,
        })
      }

      if (pathname === '/api/sync/send-tab' && req.method === 'POST') {
        const { targetDeviceId, encryptedTabPayload } = await parseBody(req)
        if (!targetDeviceId || !encryptedTabPayload) {
          return sendJson(req, res, 400, { success: false, error: 'Missing targetDeviceId or encryptedTabPayload' })
        }
        const targetDev = db.getDeviceById(targetDeviceId)
        if (!targetDev || targetDev.userId !== authUser.userId || targetDev.isWiped) {
          return sendJson(req, res, 404, { success: false, error: 'Target device not found for this account' })
        }
        const delivered = notifySingleDevice(targetDeviceId, {
          event: 'tab_received',
          fromDeviceId: authUser.deviceId,
          encryptedTabPayload,
        })
        return sendJson(req, res, 200, { success: true, delivered })
      }

      if (pathname === '/api/sync/status' && req.method === 'GET') {
        const stats = db.getUserStats(authUser.userId)
        const user = db.findUserById(authUser.userId)
        return sendJson(req, res, 200, {
          success: true,
          server: 'ChevronNexus Embedded Sync v1.2.5',
          e2ee: 'Zero-Knowledge AES-256-GCM',
          email: user?.email,
          is2FAEnabled: !!user?.is2FAEnabled,
          stats,
        })
      }

      return sendJson(req, res, 404, { success: false, error: 'Endpoint not found' })
    } catch (e) {
      return sendJson(req, res, 500, { success: false, error: e.message })
    }
  })

  // Attach real WebSocket server on /api/sync/ws if ws package is available
  if (WebSocketServer) {
    const wss = new WebSocketServer({ noServer: true })
    server.on('upgrade', (req, socket, head) => {
      try {
        const u = new URL(req.url, `http://127.0.0.1:${PORT}`)
        if (u.pathname !== '/api/sync/ws') {
          socket.destroy()
          return
        }
        const origin = req.headers['origin']
        if (origin && !isAllowedCorsOrigin(origin)) {
          socket.destroy()
          return
        }
        const token = u.searchParams.get('token')
        const authUser = verifyToken(token)
        if (!authUser || !authUser.deviceId) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n')
          socket.destroy()
          return
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req, authUser)
        })
      } catch (e) {
        socket.destroy()
      }
    })

    wss.on('connection', (ws, req, authUser) => {
      const devId = authUser.deviceId
      if (!wsClients.has(devId)) wsClients.set(devId, new Set())
      wsClients.get(devId).add(ws)
      ws.on('close', () => {
        const set = wsClients.get(devId)
        if (set) {
          set.delete(ws)
          if (set.size === 0) wsClients.delete(devId)
        }
      })
      ws.on('error', () => {})
    })
    activeWssInstance = wss
  }

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[Embedded Sync 1.2.5] Listening on http://127.0.0.1:${PORT}`)
  })

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log(`[Embedded Sync 1.2.5] Port ${PORT} already active.`)
    }
  })

  activeServerInstance = server
  return server
}

module.exports = {
  startEmbeddedSyncServer,
  stopEmbeddedSyncServer,
  isSyncServerRunning,
  generateBase32Secret,
  verifyTotp,
}
