/**
 * passwordManager.js - NeXusWeb V10.5.5
 * Hardened Local-First Password & AutoFill Vault
 * - Encrypts passwords & autofill profiles at rest using Electron safeStorage (Windows DPAPI)
 * - Transparently migrates legacy plaintext JSON files to encrypted blobs on first access
 * - Atomic file writes (.tmp + rename)
 * - Exact domain/subdomain boundary matching (prevents evilbank.com matching bank.com)
 * - Unbiased password generator with guaranteed character-class diversity
 * - RFC 4180 CSV parser (handles quoted commas, escaped quotes, CRLF) & bulk O(N) import
 */

const { app, safeStorage } = require('electron')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const PASSWORDS_FILE = 'nexus_passwords.json'
const PROFILES_FILE = 'nexus_autofill_profiles.json'
const AUTOFILL_CONFIG_FILE = 'nexus_autofill_settings.json'
const ENC_PREFIX = 'NEXUS_SAFE_V1:'

function getStorePath(filename) {
  try {
    return path.join(app.getPath('userData'), filename)
  } catch (e) {
    return path.join(__dirname, filename)
  }
}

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

function readJsonFile(filename, defaultVal = [], encrypted = false) {
  try {
    const p = getStorePath(filename)
    if (!fs.existsSync(p)) return defaultVal
    const raw = fs.readFileSync(p, 'utf8')

    if (raw.startsWith(ENC_PREFIX)) {
      if (!canUseSafeStorage()) {
        console.warn(`[PasswordManager] safeStorage unavailable; cannot decrypt ${filename}`)
        return defaultVal
      }
      const b64 = raw.slice(ENC_PREFIX.length).trim()
      const decrypted = safeStorage.decryptString(Buffer.from(b64, 'base64'))
      return JSON.parse(decrypted)
    }

    const parsed = JSON.parse(raw)
    // Transparently migrate legacy plaintext secret files to DPAPI-encrypted storage
    if (encrypted && canUseSafeStorage()) {
      writeJsonFile(filename, parsed, true)
    }
    return parsed
  } catch (e) {
    return defaultVal
  }
}

function writeJsonFile(filename, data, encrypted = false) {
  try {
    const p = getStorePath(filename)
    const serialized = JSON.stringify(data, null, 2)
    if (encrypted && canUseSafeStorage()) {
      const encBuf = safeStorage.encryptString(serialized)
      atomicWrite(p, `${ENC_PREFIX}${encBuf.toString('base64')}`)
    } else {
      atomicWrite(p, serialized)
    }
    return true
  } catch (e) {
    return false
  }
}

function extractCleanDomain(domain, url) {
  const raw = (domain || url || '').trim()
  if (!raw) return 'unknown'
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
    return new URL(withProto).hostname.toLowerCase()
  } catch (e) {
    return raw.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').replace(/:\d+$/, '').toLowerCase() || 'unknown'
  }
}

function domainMatches(queryHost, savedDomain) {
  if (!queryHost || !savedDomain) return false
  const q = queryHost.toLowerCase()
  const s = savedDomain.toLowerCase()
  return q === s || q.endsWith('.' + s)
}

// ── Default Settings ─────────────────────────────────────────────────────────
const DEFAULT_AUTOFILL_SETTINGS = {
  offerToSavePasswords: true,
  autoSignIn: true,
  autofillAddresses: true,
  autofillPayments: true,
  requireMasterPassword: false,
}

function getAutofillSettings() {
  return { ...DEFAULT_AUTOFILL_SETTINGS, ...readJsonFile(AUTOFILL_CONFIG_FILE, {}, false) }
}

function updateAutofillSettings(patch) {
  const updated = { ...getAutofillSettings(), ...patch }
  writeJsonFile(AUTOFILL_CONFIG_FILE, updated, false)
  return updated
}

// ── Passwords & Credentials Vault ────────────────────────────────────────────
function getPasswords(query = '') {
  const list = readJsonFile(PASSWORDS_FILE, [], true)
  const arr = Array.isArray(list) ? list : []
  if (!query || !query.trim()) return arr
  const q = query.toLowerCase().trim()
  return arr.filter(item =>
    (item.domain && item.domain.toLowerCase().includes(q)) ||
    (item.username && item.username.toLowerCase().includes(q)) ||
    (item.name && item.name.toLowerCase().includes(q))
  )
}

function getPasswordForDomain(domain) {
  if (!domain) return null
  const cleanDomain = extractCleanDomain(domain)
  const list = getPasswords()
  // Exact match first, then valid subdomain boundary match
  return list.find(item => (item.domain || '').toLowerCase() === cleanDomain)
    || list.find(item => domainMatches(cleanDomain, item.domain))
    || null
}

function evaluatePasswordStrength(password) {
  if (!password) return 'weak'
  let score = 0
  if (password.length >= 8) score += 1
  if (password.length >= 14) score += 1
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1
  if (/[0-9]/.test(password)) score += 1
  if (/[^A-Za-z0-9]/.test(password)) score += 1

  if (score >= 4) return 'strong'
  if (score >= 2) return 'medium'
  return 'weak'
}

function upsertPasswordIntoList(list, { domain, url, username, password, name, notes }) {
  const cleanDomain = extractCleanDomain(domain, url)
  const existingIdx = list.findIndex(p => (p.domain || '').toLowerCase() === cleanDomain && p.username === username)
  const now = new Date().toISOString()
  const strength = evaluatePasswordStrength(password)

  if (existingIdx !== -1) {
    list[existingIdx] = {
      ...list[existingIdx],
      password,
      name: name || list[existingIdx].name || cleanDomain,
      notes: notes !== undefined ? notes : list[existingIdx].notes,
      updatedAt: now,
      strength,
    }
  } else {
    list.unshift({
      id: `pwd_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      domain: cleanDomain,
      url: url || `https://${cleanDomain}`,
      name: name || cleanDomain,
      username,
      password,
      notes: notes || '',
      createdAt: now,
      updatedAt: now,
      lastUsedAt: null,
      strength,
      compromised: false,
    })
  }
}

function savePassword(payload) {
  if (!payload || !payload.username || !payload.password) {
    return { success: false, error: 'Username and password required' }
  }
  const list = getPasswords()
  upsertPasswordIntoList(list, payload)
  writeJsonFile(PASSWORDS_FILE, list, true)
  return { success: true, passwords: list, encryptedAtRest: canUseSafeStorage() }
}

function updatePassword(id, patch) {
  const list = getPasswords()
  const idx = list.findIndex(p => p.id === id)
  if (idx === -1) return { success: false, error: 'Credential not found' }

  const nextPatch = { ...patch }
  if (nextPatch.password) {
    nextPatch.strength = evaluatePasswordStrength(nextPatch.password)
  }
  if (nextPatch.domain || nextPatch.url) {
    nextPatch.domain = extractCleanDomain(nextPatch.domain || list[idx].domain, nextPatch.url || list[idx].url)
  }
  list[idx] = { ...list[idx], ...nextPatch, updatedAt: new Date().toISOString() }
  writeJsonFile(PASSWORDS_FILE, list, true)
  return { success: true, item: list[idx] }
}

function deletePassword(id) {
  const list = getPasswords().filter(p => p.id !== id)
  writeJsonFile(PASSWORDS_FILE, list, true)
  return { success: true, passwords: list }
}

function clearAllPasswords() {
  writeJsonFile(PASSWORDS_FILE, [], true)
  return { success: true }
}

// ── Password Generator (Unbiased CSPRNG via crypto.randomInt) ────────────────
function generatePassword(options = {}) {
  const length = Math.max(6, Math.min(128, Number(options.length) || 16))
  const uppercase = options.uppercase !== false
  const lowercase = options.lowercase !== false
  const numbers = options.numbers !== false
  const symbols = options.symbols !== false

  const pools = []
  if (lowercase) pools.push('abcdefghijklmnopqrstuvwxyz')
  if (uppercase) pools.push('ABCDEFGHIJKLMNOPQRSTUVWXYZ')
  if (numbers) pools.push('0123456789')
  if (symbols) pools.push('!@#$%^&*()_+-=[]{}|;:,.<>?')
  if (pools.length === 0) pools.push('abcdefghijklmnopqrstuvwxyz0123456789')

  const combined = pools.join('')
  const chars = []

  // Guarantee at least one char from each selected pool
  for (const pool of pools) {
    if (chars.length < length) {
      chars.push(pool[crypto.randomInt(0, pool.length)])
    }
  }
  while (chars.length < length) {
    chars.push(combined[crypto.randomInt(0, combined.length)])
  }

  // Fisher-Yates shuffle with CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1)
    const tmp = chars[i]
    chars[i] = chars[j]
    chars[j] = tmp
  }

  const result = chars.join('')
  return {
    password: result,
    strength: evaluatePasswordStrength(result),
    length: result.length,
  }
}

// ── Password Audit ───────────────────────────────────────────────────────────
function auditPasswords() {
  const list = getPasswords()
  const passwordMap = new Map()
  let weakCount = 0
  let reusedCount = 0

  for (const p of list) {
    if (p.strength === 'weak') weakCount++
    passwordMap.set(p.password, (passwordMap.get(p.password) || 0) + 1)
  }

  for (const count of passwordMap.values()) {
    if (count > 1) reusedCount += count
  }

  return {
    total: list.length,
    weak: weakCount,
    reused: reusedCount,
    compromised: 0,
    encryptedAtRest: canUseSafeStorage(),
    healthScore: list.length === 0 ? 100 : Math.max(0, Math.round(100 - (weakCount * 15 + reusedCount * 10) / Math.max(1, list.length))),
  }
}

// ── RFC 4180 CSV Parser ──────────────────────────────────────────────────────
function parseCsvLines(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (ch === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter(r => r.some(c => c.trim().length > 0))
}

function csvEscape(val) {
  return `"${String(val || '').replace(/"/g, '""')}"`
}

// ── Export & Import ──────────────────────────────────────────────────────────
function exportPasswords(format = 'json') {
  const list = getPasswords()
  if (format === 'csv') {
    let csv = 'name,url,username,password,note\n'
    for (const p of list) {
      csv += `${csvEscape(p.name)},${csvEscape(p.url)},${csvEscape(p.username)},${csvEscape(p.password)},${csvEscape(p.notes)}\n`
    }
    return { success: true, data: csv, mime: 'text/csv', filename: `nexusweb-passwords-${Date.now()}.csv` }
  }
  return {
    success: true,
    data: JSON.stringify(list, null, 2),
    mime: 'application/json',
    filename: `nexusweb-passwords-${Date.now()}.json`,
  }
}

function importPasswords(rawContent, format = 'json') {
  try {
    if (!rawContent || typeof rawContent !== 'string') {
      return { success: false, error: 'Empty import content' }
    }
    const list = getPasswords()
    let imported = []

    if (format === 'json') {
      const parsed = JSON.parse(rawContent)
      if (Array.isArray(parsed)) imported = parsed
    } else {
      const rows = parseCsvLines(rawContent)
      if (rows.length > 1) {
        const headers = rows[0].map(h => h.toLowerCase().trim())
        const nameIdx = headers.findIndex(h => h.includes('name') || h.includes('title'))
        const urlIdx = headers.findIndex(h => h.includes('url') || h.includes('domain') || h.includes('uri'))
        const userIdx = headers.findIndex(h => h.includes('user') || h.includes('login') || h.includes('email'))
        const passIdx = headers.findIndex(h => h.includes('pass') || h.includes('secret'))
        const noteIdx = headers.findIndex(h => h.includes('note'))

        for (let i = 1; i < rows.length; i++) {
          const cols = rows[i]
          const user = (userIdx !== -1 ? cols[userIdx] : cols[2]) || ''
          const pass = (passIdx !== -1 ? cols[passIdx] : cols[3]) || ''
          const url = (urlIdx !== -1 ? cols[urlIdx] : cols[1]) || ''
          const name = (nameIdx !== -1 ? cols[nameIdx] : cols[0]) || url
          const notes = (noteIdx !== -1 ? cols[noteIdx] : '') || ''
          if (user && pass) {
            imported.push({ username: user.trim(), password: pass, url: url.trim(), name: name.trim(), notes })
          }
        }
      }
    }

    let addedCount = 0
    for (const item of imported) {
      if (item && item.username && item.password) {
        upsertPasswordIntoList(list, item)
        addedCount++
      }
    }

    // Single atomic encrypted write (O(N) instead of O(N^2))
    writeJsonFile(PASSWORDS_FILE, list, true)
    return { success: true, importedCount: addedCount, total: list.length }
  } catch (err) {
    return { success: false, error: err.message }
  }
}

// ── AutoFill Profiles (Addresses & Payments) ─────────────────────────────────
function getAutofillProfiles() {
  return readJsonFile(PROFILES_FILE, { addresses: [], cards: [] }, true)
}

function saveAddressProfile(profile) {
  const store = getAutofillProfiles()
  if (!store.addresses) store.addresses = []
  const id = profile.id || `addr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`
  const existing = store.addresses.findIndex(a => a.id === id)
  if (existing !== -1) {
    store.addresses[existing] = { ...store.addresses[existing], ...profile }
  } else {
    store.addresses.push({ id, ...profile, createdAt: new Date().toISOString() })
  }
  writeJsonFile(PROFILES_FILE, store, true)
  return { success: true, addresses: store.addresses }
}

function deleteAddressProfile(id) {
  const store = getAutofillProfiles()
  store.addresses = (store.addresses || []).filter(a => a.id !== id)
  writeJsonFile(PROFILES_FILE, store, true)
  return { success: true, addresses: store.addresses }
}

// Security: Zero plaintext password broadcasting to in-page JavaScript
const AUTOFILL_INJECTOR_SCRIPT = `
(function() {
  if (window.__nexus_autofill_injected) return;
  window.__nexus_autofill_injected = true;
})();
`

module.exports = {
  getPasswords,
  getPasswordForDomain,
  savePassword,
  updatePassword,
  deletePassword,
  clearAllPasswords,
  generatePassword,
  auditPasswords,
  exportPasswords,
  importPasswords,
  getAutofillSettings,
  updateAutofillSettings,
  getAutofillProfiles,
  saveAddressProfile,
  deleteAddressProfile,
  AUTOFILL_INJECTOR_SCRIPT,
}
