/**
 * chromeExtensionManager.js - NeXusWeb V10.5.5
 * Hardened Chrome / Edge Extension Loader & Manager
 * - Sends x-nexus-auth token to local proxy bridge (fixes HTTP 403)
 * - Unloads extensions immediately via session.removeExtension on toggle-off / remove
 * - Enforces allowFileAccess=false by default & respects per-extension permission toggle
 * - Validates ZIP entries against path traversal (ZIP-slip) and caps download size/redirects
 * - Resolves localized __MSG_...__ names & descriptions
 * - Only injects proxy shim into manifest-declared background/service_worker/popup entries (not every .js file)
 */

const https = require('https')
const fs = require('fs')
const path = require('path')
const AdmZip = require('adm-zip')

const MAX_CRX_BYTES = 50 * 1024 * 1024 // 50 MB safety cap
const MAX_REDIRECTS = 5

class ChromeExtensionManager {
  constructor(userDataPath, proxyBridgeSecret = '') {
    this.userDataPath = userDataPath
    this.proxyBridgeSecret = proxyBridgeSecret || ''
    this.extensionsDir = path.join(userDataPath, 'installed_extensions')
    this.dbFile = path.join(userDataPath, 'installed_extensions.json')
    this.loadedExtensions = new Map() // extId -> Extension object returned by session.loadExtension

    if (!fs.existsSync(this.extensionsDir)) {
      try { fs.mkdirSync(this.extensionsDir, { recursive: true }) } catch (e) {}
    }
  }

  setProxyBridgeSecret(secret) {
    this.proxyBridgeSecret = secret || ''
  }

  getDb() {
    try {
      if (fs.existsSync(this.dbFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.dbFile, 'utf8'))
        return Array.isArray(parsed) ? parsed : []
      }
    } catch (e) {}
    return []
  }

  saveDb(list) {
    try {
      const tmp = `${this.dbFile}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8')
      fs.renameSync(tmp, this.dbFile)
    } catch (e) {
      try { fs.writeFileSync(this.dbFile, JSON.stringify(list, null, 2), 'utf8') } catch (err) {}
    }
  }

  extractExtensionId(input) {
    if (!input || typeof input !== 'string') return null
    const trimmed = input.trim()
    if (/^[a-z]{32}$/i.test(trimmed)) return trimmed.toLowerCase()
    const match = trimmed.match(/\/([a-z]{32})(?:[\/?#]|$)/i)
    if (match && match[1]) return match[1].toLowerCase()
    const matchQuery = trimmed.match(/[?&]id=([a-z]{32})/i)
    if (matchQuery && matchQuery[1]) return matchQuery[1].toLowerCase()
    return null
  }

  resolveLocalizedText(value, extDir, fallback = '') {
    if (!value || typeof value !== 'string') return fallback
    if (!value.startsWith('__MSG_')) return value
    const msgKey = value.replace(/^__MSG_/, '').replace(/__$/, '')
    try {
      const localePaths = [
        path.join(extDir, '_locales', 'en', 'messages.json'),
        path.join(extDir, '_locales', 'en_US', 'messages.json'),
        path.join(extDir, '_locales', 'en_GB', 'messages.json'),
      ]
      for (const locPath of localePaths) {
        if (fs.existsSync(locPath)) {
          const msgs = JSON.parse(fs.readFileSync(locPath, 'utf8'))
          if (msgs[msgKey] && msgs[msgKey].message) return msgs[msgKey].message
        }
      }
    } catch (e) {}
    return msgKey.replace(/_/g, ' ')
  }

  safeExtractZip(zip, outDir) {
    const resolvedOut = path.resolve(outDir) + path.sep
    fs.mkdirSync(outDir, { recursive: true })
    for (const entry of zip.getEntries()) {
      const dest = path.resolve(outDir, entry.entryName)
      if (!dest.startsWith(resolvedOut) && dest !== path.resolve(outDir)) {
        throw new Error(`Unsafe ZIP entry blocked: ${entry.entryName}`)
      }
      if (entry.isDirectory) {
        fs.mkdirSync(dest, { recursive: true })
      } else {
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.writeFileSync(dest, entry.getData())
      }
    }
  }

  async downloadAndExtract(extId, isEdgeHint = false) {
    const chromeMajor = (process.versions.chrome || '120.0.0.0')
    const outDir = path.join(this.extensionsDir, extId)
    const chromeUrl = `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=${encodeURIComponent(chromeMajor)}&acceptformat=crx2,crx3&x=id%3D${extId}%26uc`
    const edgeUrl = `https://edge.microsoft.com/extensionproxy/api/crx?url=https://microsoftedge.microsoft.com/addons/getcrx/${extId}`

    const primaryUrl = isEdgeHint ? edgeUrl : chromeUrl
    const fallbackUrl = isEdgeHint ? chromeUrl : edgeUrl

    const tryDownload = (urlToFetch) => {
      return new Promise((resolve, reject) => {
        const fetchUrl = (targetUrl, redirectsLeft) => {
          if (redirectsLeft < 0) return reject(new Error('Too many redirects'))
          if (!String(targetUrl).startsWith('https://')) return reject(new Error('Refused non-HTTPS extension URL'))

          const req = https.get(targetUrl, { timeout: 20000 }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
              res.resume()
              return fetchUrl(res.headers.location, redirectsLeft - 1)
            }
            if (res.statusCode !== 200) {
              res.resume()
              return reject(new Error(`HTTP ${res.statusCode}`))
            }

            const chunks = []
            let total = 0
            res.on('data', (c) => {
              total += c.length
              if (total > MAX_CRX_BYTES) {
                req.destroy()
                return reject(new Error('Extension archive exceeds 50 MB limit'))
              }
              chunks.push(c)
            })
            res.on('end', () => {
              const buffer = Buffer.concat(chunks)
              let zipStart = -1
              for (let i = 0; i < Math.min(buffer.length - 4, 16384); i++) {
                if (buffer[i] === 0x50 && buffer[i + 1] === 0x4B && buffer[i + 2] === 0x03 && buffer[i + 3] === 0x04) {
                  zipStart = i
                  break
                }
              }
              if (zipStart === -1) return reject(new Error('Invalid CRX: ZIP header not found'))

              try {
                const zip = new AdmZip(buffer.subarray(zipStart))
                if (fs.existsSync(outDir)) fs.rmSync(outDir, { recursive: true, force: true })
                this.safeExtractZip(zip, outDir)

                const manifestPath = path.join(outDir, 'manifest.json')
                if (!fs.existsSync(manifestPath)) {
                  fs.rmSync(outDir, { recursive: true, force: true })
                  return reject(new Error('Extracted extension is missing manifest.json'))
                }
                const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
                const displayName = this.resolveLocalizedText(manifest.name, outDir, 'Unnamed Extension')
                const description = this.resolveLocalizedText(manifest.description, outDir, isEdgeHint ? 'Microsoft Edge Add-on' : 'Chrome Web Store Extension')

                this.patchExtensionForElectron(outDir)

                resolve({
                  id: extId,
                  name: displayName,
                  version: manifest.version || '1.0.0',
                  description,
                  path: outDir,
                  manifest,
                })
              } catch (err) {
                try { if (fs.existsSync(outDir)) fs.rmSync(outDir, { recursive: true, force: true }) } catch (e) {}
                reject(err)
              }
            })
          })
          req.on('timeout', () => {
            req.destroy()
            reject(new Error('Extension download timed out'))
          })
          req.on('error', reject)
        }
        fetchUrl(urlToFetch, MAX_REDIRECTS)
      })
    }

    try {
      return await tryDownload(primaryUrl)
    } catch (primaryErr) {
      console.log(`[NeXusWeb] Primary extension fetch failed (${primaryErr.message}), trying fallback...`)
      return await tryDownload(fallbackUrl)
    }
  }

  buildUniversalShim() {
    const safeSecret = JSON.stringify(this.proxyBridgeSecret || '')
    return `
/* SHIM_START */
(function() {
  const root = typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : this));
  if (!root.chrome) root.chrome = {};

  const makeCallable = (target = function() { return Promise.resolve({}); }) => {
    target.addListener = () => {};
    target.removeListener = () => {};
    target.hasListener = () => false;
    target.hasListeners = () => false;
    return target;
  };

  const createSmartProxy = (base = function() { return Promise.resolve({}); }) => {
    return new Proxy(makeCallable(base), {
      get(t, prop) {
        if (prop in t) return t[prop];
        if (typeof prop === 'string' && ['then', 'catch', 'finally'].includes(prop)) return undefined;
        t[prop] = createSmartProxy();
        return t[prop];
      }
    });
  };

  if (!root.chrome.i18n) root.chrome.i18n = {};
  if (!root.chrome.i18n.getUILanguage) root.chrome.i18n.getUILanguage = () => 'en-US';
  if (!root.chrome.i18n.getMessage) root.chrome.i18n.getMessage = (k) => k;

  const knownNamespaces = ['permissions', 'privacy', 'management', 'alarms', 'windows', 'webRequest', 'declarativeNetRequest', 'contextMenus', 'idle', 'power', 'action', 'browserAction', 'pageAction', 'cookies', 'webNavigation'];
  for (const ns of knownNamespaces) {
    if (!root.chrome[ns]) root.chrome[ns] = createSmartProxy();
  }

  if (root.chrome.permissions) {
    root.chrome.permissions.getAll = async () => ({ permissions: ['proxy', 'privacy', 'storage', 'webRequest', 'declarativeNetRequest', 'tabs'], origins: ['<all_urls>'] });
    root.chrome.permissions.contains = async () => true;
  }

  const NEXUS_AUTH = ${safeSecret};
  let _currentProxy = { mode: 'direct' };
  const _proxyListeners = new Set();

  root.chrome.proxy = {
    onError: makeCallable(),
    onRequest: makeCallable(),
    settings: {
      get: async (details, cb) => {
        const res = { value: _currentProxy, levelOfControl: 'controlled_by_this_extension' };
        if (cb) cb(res);
        return res;
      },
      set: async (details, cb) => {
        _currentProxy = (details && details.value) || { mode: 'direct' };
        try {
          await fetch('http://127.0.0.1:49152/set-proxy', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-nexus-auth': NEXUS_AUTH,
            },
            body: JSON.stringify(_currentProxy),
          });
        } catch (e) {
          console.error('[NeXusWeb Proxy Shim]', e);
        }
        if (cb) cb();
        _proxyListeners.forEach(fn => {
          try { fn({ value: _currentProxy, levelOfControl: 'controlled_by_this_extension' }); } catch (e) {}
        });
        return true;
      },
      clear: async (details, cb) => {
        _currentProxy = { mode: 'direct' };
        try {
          await fetch('http://127.0.0.1:49152/set-proxy', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-nexus-auth': NEXUS_AUTH,
            },
            body: JSON.stringify(_currentProxy),
          });
        } catch (e) {}
        if (cb) cb();
        return true;
      },
      onChange: {
        addListener: (fn) => _proxyListeners.add(fn),
        removeListener: (fn) => _proxyListeners.delete(fn),
        hasListener: (fn) => _proxyListeners.has(fn),
      }
    }
  };
})();
/* SHIM_END */
`
  }

  patchExtensionForElectron(extDir) {
    try {
      const manifestPath = path.join(extDir, 'manifest.json')
      if (!fs.existsSync(manifestPath)) return
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))

      const perms = new Set([...(manifest.permissions || []), ...(manifest.optional_permissions || [])])
      const usesProxy = perms.has('proxy')
      if (!usesProxy) return // Don't tamper with non-proxy extensions

      // Allow localhost proxy bridge safely in CSP only for extensions that actually declare proxy permission
      const appendConnectSrc = (csp) => {
        if (typeof csp !== 'string') return csp
        if (csp.includes('http://127.0.0.1:49152')) return csp
        if (/connect-src\s+'none'/i.test(csp)) {
          return csp.replace(/connect-src\s+'none'/i, 'connect-src http://127.0.0.1:49152')
        }
        if (/connect-src\b/i.test(csp)) {
          return csp.replace(/connect-src\b/i, 'connect-src http://127.0.0.1:49152')
        }
        return `${csp.trim().replace(/;?$/, ';')} connect-src 'self' http://127.0.0.1:49152`
      }

      if (manifest.content_security_policy) {
        if (typeof manifest.content_security_policy === 'object') {
          if (manifest.content_security_policy.extension_pages) {
            manifest.content_security_policy.extension_pages = appendConnectSrc(manifest.content_security_policy.extension_pages)
          }
        } else if (typeof manifest.content_security_policy === 'string') {
          manifest.content_security_policy = appendConnectSrc(manifest.content_security_policy)
        }
        fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8')
      }

      // Only patch declared background/service_worker entry scripts (avoids corrupting ES modules/vendor libs)
      const targetScripts = []
      if (manifest.background?.service_worker) targetScripts.push(manifest.background.service_worker)
      if (Array.isArray(manifest.background?.scripts)) targetScripts.push(...manifest.background.scripts)

      const shim = this.buildUniversalShim()
      const resolvedDir = path.resolve(extDir) + path.sep
      for (const rel of targetScripts) {
        const fullPath = path.resolve(extDir, rel)
        if (!fullPath.startsWith(resolvedDir) || !fs.existsSync(fullPath)) continue
        try {
          const raw = fs.readFileSync(fullPath, 'utf8')
          const cleaned = raw.replace(/\/\* SHIM_START \*\/[\s\S]*?\/\* SHIM_END \*\/\r?\n?/g, '')
          fs.writeFileSync(fullPath, shim + cleaned, 'utf8')
        } catch (e) {}
      }
    } catch (e) {
      console.warn('[ChromeExtensionManager] Patch warning:', e.message)
    }
  }

  unloadFromSession(extId, session) {
    if (!session || typeof session.removeExtension !== 'function') return
    try {
      const loaded = this.loadedExtensions.get(extId)
      const runtimeId = loaded?.id || extId
      session.removeExtension(runtimeId)
      this.loadedExtensions.delete(extId)
    } catch (e) {}
  }

  async init(session) {
    if (!session) return
    const db = this.getDb()
    for (const item of db) {
      if (item.enabled && item.path && fs.existsSync(item.path)) {
        try {
          this.patchExtensionForElectron(item.path)
          const ext = await session.loadExtension(item.path, { allowFileAccess: !!item.allowFileAccess })
          this.loadedExtensions.set(item.id, ext)
          console.log(`[ChromeExtensionManager] Loaded extension: ${item.name} (${item.id})`)
        } catch (e) {
          console.warn(`[ChromeExtensionManager] Could not load extension ${item.name}:`, e.message)
        }
      }
    }
  }

  async installFromStore(input, session) {
    const extId = this.extractExtensionId(input)
    if (!extId) {
      return { success: false, error: 'Invalid Chrome Web Store or Edge Add-ons URL or 32-character Extension ID' }
    }
    const isEdgeHint = typeof input === 'string' && input.includes('microsoftedge.microsoft.com')

    try {
      const extData = await this.downloadAndExtract(extId, isEdgeHint)
      if (session) {
        try {
          const loaded = await session.loadExtension(extData.path, { allowFileAccess: false })
          this.loadedExtensions.set(extId, loaded)
        } catch (e) {
          console.warn('[ChromeExtensionManager] Load warning:', e.message)
        }
      }

      const db = this.getDb().filter(e => e.id !== extId)
      const newEntry = {
        id: extId,
        name: extData.name,
        version: extData.version,
        description: extData.description,
        path: extData.path,
        enabled: true,
        allowFileAccess: false,
        allowInPrivate: false,
        installedAt: new Date().toISOString(),
        isChromeStore: true,
      }
      db.push(newEntry)
      this.saveDb(db)
      return { success: true, extension: newEntry }
    } catch (err) {
      return { success: false, error: err.message }
    }
  }

  async installFromFolder(folderPath, session) {
    if (!folderPath || !fs.existsSync(folderPath)) {
      return { success: false, error: 'Directory does not exist' }
    }
    const manifestPath = path.join(folderPath, 'manifest.json')
    if (!fs.existsSync(manifestPath)) {
      return { success: false, error: 'Folder does not contain manifest.json' }
    }

    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
      const extId = 'local_' + (manifest.name ? manifest.name.toLowerCase().replace(/[^a-z0-9]/g, '_') : Date.now())
      const displayName = this.resolveLocalizedText(manifest.name, folderPath, 'Unnamed Extension')
      const description = this.resolveLocalizedText(manifest.description, folderPath, 'Local Chrome Extension')

      if (session) {
        try {
          const loaded = await session.loadExtension(folderPath, { allowFileAccess: false })
          this.loadedExtensions.set(extId, loaded)
        } catch (e) {}
      }

      const db = this.getDb().filter(e => e.path !== folderPath)
      const newEntry = {
        id: extId,
        name: displayName,
        version: manifest.version || '1.0.0',
        description,
        path: folderPath,
        enabled: true,
        allowFileAccess: false,
        allowInPrivate: false,
        installedAt: new Date().toISOString(),
        isChromeStore: false,
      }
      db.push(newEntry)
      this.saveDb(db)
      return { success: true, extension: newEntry }
    } catch (err) {
      return { success: false, error: err.message }
    }
  }

  async toggleExtension(extId, enabled, session) {
    const db = this.getDb()
    const item = db.find(e => e.id === extId)
    if (!item) return { success: false, error: 'Extension not found' }

    item.enabled = !!enabled
    this.saveDb(db)

    if (item.enabled && session && item.path && fs.existsSync(item.path)) {
      try {
        this.patchExtensionForElectron(item.path)
        const loaded = await session.loadExtension(item.path, { allowFileAccess: !!item.allowFileAccess })
        this.loadedExtensions.set(extId, loaded)
      } catch (e) {}
    } else if (!item.enabled) {
      this.unloadFromSession(extId, session)
    }

    return { success: true, extensions: this.list() }
  }

  async removeExtension(extId, session) {
    const db = this.getDb()
    const item = db.find(e => e.id === extId)
    this.unloadFromSession(extId, session)

    const updated = db.filter(e => e.id !== extId)
    this.saveDb(updated)

    if (item && item.isChromeStore && item.path && fs.existsSync(item.path)) {
      try { fs.rmSync(item.path, { recursive: true, force: true }) } catch (e) {}
    }

    return { success: true, extensions: this.list() }
  }

  updateExtensionDetails(extId, patch) {
    const db = this.getDb()
    const item = db.find(e => e.id === extId)
    if (!item) return { success: false, error: 'Extension not found' }

    Object.assign(item, patch)
    this.saveDb(db)
    return { success: true, extension: item, extensions: this.list() }
  }

  list() {
    const db = this.getDb()
    return db.map(ext => {
      let manifest = {}
      if (ext.path && fs.existsSync(path.join(ext.path, 'manifest.json'))) {
        try {
          manifest = JSON.parse(fs.readFileSync(path.join(ext.path, 'manifest.json'), 'utf8'))
        } catch (e) {}
      }

      return {
        ...ext,
        name: this.resolveLocalizedText(ext.name || manifest.name, ext.path, 'Unnamed Extension'),
        description: this.resolveLocalizedText(ext.description || manifest.description, ext.path, ''),
        manifestVersion: manifest.manifest_version || 2,
        permissions: [...(manifest.permissions || []), ...(manifest.host_permissions || [])],
        optionsPage: manifest.options_ui?.page || manifest.options_page || null,
        siteAccess: ext.siteAccess || 'all',
        whitelist: ext.whitelist || [],
        allowInPrivate: ext.allowInPrivate ?? false,
        allowFileAccess: ext.allowFileAccess ?? false,
      }
    })
  }
}

module.exports = ChromeExtensionManager
