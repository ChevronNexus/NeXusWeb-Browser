/**
 * src/bridge/cefNexus.js — NeXusWeb V11.5 CEF 158 + Rust IPC Bridge
 * Exposes the exact `window.nexus` interface backed by our bundled Chromium 158
 * runtime via origin-locked `nexusui://app/__ipc/<cmd>` (shell browser ID only).
 */

const listeners = new Map()
const settingsListeners = new Set()
let terminalUnsub = null

function dispatchEvent(eventName, payload) {
  const set = listeners.get(eventName)
  if (!set) return
  set.forEach((cb) => {
    try {
      cb(payload)
    } catch (e) {
      console.error(`[V11.5] event handler error (${eventName}):`, e)
    }
  })
}

if (typeof window !== 'undefined') {
  window.__NEXUS_EMIT__ = dispatchEvent
}

function cListen(eventName, cb) {
  if (typeof cb !== 'function') return () => {}
  if (!listeners.has(eventName)) listeners.set(eventName, new Set())
  const set = listeners.get(eventName)
  set.add(cb)
  return () => {
    set.delete(cb)
  }
}

async function cInvoke(cmd, args = {}) {
  const resp = await fetch(`nexusui://app/__ipc/${encodeURIComponent(cmd)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(args || {}),
  })
  const text = await resp.text()
  let parsed = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch (e) {
    throw new Error(`Invalid IPC JSON for ${cmd}: ${text.slice(0, 120)}`)
  }
  if (!resp.ok || (parsed && parsed.__ipcError)) {
    throw new Error(parsed?.__ipcError || `IPC ${cmd} failed (${resp.status})`)
  }
  return parsed?.value !== undefined ? parsed.value : parsed
}

const noopUnsub = () => () => {}

function installFramelessWindowDrag() {
  if (typeof window === 'undefined') return
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return
    const target = e.target
    if (!(target instanceof Element)) return
    const header = target.closest('.unified-top-header')
    if (!header) return
    if (target.closest('.unified-tab-item, button, input, select, a, [role="button"], [role="menu"]')) {
      return
    }
    cInvoke('win_start_drag').catch(() => {})
  })
  document.addEventListener('dblclick', (e) => {
    const target = e.target
    if (!(target instanceof Element)) return
    const header = target.closest('.unified-top-header')
    if (!header) return
    if (target.closest('.unified-tab-item, button, input, select, a')) return
    cInvoke('win_toggle_maximize').catch(() => {})
  })
}

const nexusBridge = {
  runtime: 'v11-5-cef',
  version: '11.5.0',

  // ── Tabs & Navigation (Native Chromium 158 BrowserViews) ─────────────────
  createTab: (url) => cInvoke('tab_create', { url: url || 'nexusweb://home' }).catch((e) => { console.error('[V11.5] tab_create failed:', e); return null }),
  closeTab: (tabId) => cInvoke('tab_close', { tabId: Number(tabId) }).catch(() => {}),
  switchTab: (tabId) => cInvoke('tab_switch', { tabId: Number(tabId) }).catch(() => {}),
  setTabPinned: (tabId, pinned) => cInvoke('tab_pin', { tabId: Number(tabId), pinned: !!pinned }).catch(() => ({ success: false })),
  reopenClosedTab: () => cInvoke('tab_reopen').catch(() => null),
  getTabs: () => cInvoke('tab_list').catch(() => []),
  getActiveTab: () => cInvoke('tab_active').catch(() => null),
  navigate: (url, tabId) => cInvoke('tab_navigate', { url: url || 'nexusweb://home', tabId: tabId != null ? Number(tabId) : null }).catch((e) => { console.error('[V11.5] tab_navigate failed:', e) }),
  goBack: () => cInvoke('tab_go_back').catch(() => {}),
  goForward: () => cInvoke('tab_go_forward').catch(() => {}),
  reload: () => cInvoke('tab_reload').catch(() => {}),

  // ── Split View ───────────────────────────────────────────────────────────
  splitView: {
    toggle: () => cInvoke('split_toggle').catch(() => false),
    setTab: (tabId) => cInvoke('split_set_tab', { tabId: Number(tabId) }).catch(() => {}),
    setRatio: (ratio) => cInvoke('split_set_ratio', { ratio: Number(ratio) }).catch(() => 0.5),
    getRatio: async () => (await cInvoke('split_get_state').catch(() => ({ splitRatio: 0.5 }))).splitRatio,
    getState: () => cInvoke('split_get_state').catch(() => ({ enabled: false, splitTabId: null, activeTabId: null, splitRatio: 0.5 })),
    onChange: (cb) => cListen('nexus-split-changed', cb),
  },

  // ── Find / Zoom / Window Controls ────────────────────────────────────────
  findInPage: {
    start: async (text, opts) => cInvoke('tab_find', { text: String(text || ''), opts: opts || {} }).catch(() => null),
    stop: async () => cInvoke('tab_find_stop').catch(() => {}),
    onResult: noopUnsub,
    offResult: () => {},
  },
  capturePage: async () => ({ success: false, error: 'Screenshot capture lands in Phase 5.' }),
  onScreenshotCaptured: noopUnsub,
  zoom: {
    set: (factor, tabId) => cInvoke('tab_zoom_set', { factor: Number(factor), tabId: tabId != null ? Number(tabId) : null }).catch(() => 1.0),
    get: async () => 1.0,
    onChange: (cb) => cListen('nexus-zoom-changed', cb),
  },
  window: {
    minimize: () => cInvoke('win_minimize').catch(() => {}),
    maximize: () => cInvoke('win_toggle_maximize').catch(() => {}),
    close: () => cInvoke('win_close').catch(() => {}),
    onStateChange: (cb) => cListen('nexus-window-state', cb),
  },
  onWindowStateChange: (cb) => cListen('nexus-window-state', cb),
  minimize: () => cInvoke('win_minimize').catch(() => {}),
  maximize: () => cInvoke('win_toggle_maximize').catch(() => {}),
  close: () => cInvoke('win_close').catch(() => {}),
  savePage: async () => ({ success: false, error: 'Use Ctrl+S inside page view.' }),
  toggleDevTools: () => cInvoke('tab_devtools').catch(() => {}),

  // ── Layout Sync ──────────────────────────────────────────────────────────
  setMenuOpen: (open) => cInvoke('layout_set_menu', { open: !!open }).catch(() => true),
  setActiveDrawer: (drawer) => cInvoke('layout_set_drawer', { drawer: drawer || null }).catch(() => true),
  setDrawerWidth: (width) => cInvoke('layout_set_drawer_width', { width: Number(width) || 0 }).catch(() => true),
  setMediaHudOpen: async () => true,
  setBookmarksBarOpen: (open) => cInvoke('layout_set_bookmarks', { open: !!open }).catch(() => true),
  setStatusBarOpen: (open) => cInvoke('layout_set_statusbar', { open: !!open }).catch(() => true),
  setReaderModeActive: (active) => cInvoke('layout_set_reader', { active: !!active }).catch(() => true),
  setModesInfoOpen: (open) => cInvoke('layout_set_overlay', { open: !!open }).catch(() => true),
  setTerminalState: (open, minimized) => cInvoke('layout_set_terminal', { open: !!open, minimized: !!minimized }).catch(() => true),
  setTheme: async () => true,

  // ── Per-Window Modes ─────────────────────────────────────────────────────
  setMode: (mode) => cInvoke('mode_set', { mode }).catch(() => ({ success: false })),
  getMode: () => cInvoke('mode_get').catch(() => 'normal'),

  // ── Bookmarks & History (SQLite WAL; disabled in Private Den) ────────────
  bookmarks: {
    get: () => cInvoke('bookmarks_list').catch(() => []),
    add: ({ url, title, favicon }) => cInvoke('bookmarks_add', { url, title: title || url, favicon: favicon || null }).catch(() => []),
    remove: (id) => cInvoke('bookmarks_remove', { id: String(id) }).catch(() => []),
    check: (url) => cInvoke('bookmarks_check', { url: url || '' }).catch(() => false),
  },
  history: {
    get: () => cInvoke('history_list').catch(() => []),
    clear: () => cInvoke('history_clear').catch(() => []),
    deleteItem: (id) => cInvoke('history_delete', { id: String(id) }).catch(() => []),
  },

  // ── Settings (SQLite WAL; blocked in Private Den) ────────────────────────
  settings: {
    get: () => cInvoke('settings_get').catch(() => ({ theme: 'dark', version: '11.5.0' })),
    update: async (patch) => {
      const updated = await cInvoke('settings_update', { patch })
      settingsListeners.forEach((fn) => { try { fn(updated) } catch {} })
      return updated
    },
    reset: () => cInvoke('settings_reset').catch(() => ({ theme: 'dark', version: '11.5.0' })),
    selectWallpaper: () => new Promise((resolve) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = 'image/png,image/jpeg,image/gif,image/webp,image/avif,image/svg+xml,image/*'
      input.style.display = 'none'
      let settled = false
      const done = (val) => {
        if (settled) return
        settled = true
        input.remove()
        resolve(val)
      }
      input.addEventListener('change', async () => {
        const file = input.files && input.files[0]
        if (!file) return done({ success: false, canceled: true })
        try {
          const buf = await file.arrayBuffer()
          const bytes = new Uint8Array(buf)
          let bin = ''
          const chunk = 0x8000
          for (let i = 0; i < bytes.length; i += chunk) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
          }
          const res = await cInvoke('settings_save_wallpaper', {
            filename: file.name || 'wallpaper.png',
            dataBase64: btoa(bin),
          })
          done(res)
        } catch (e) {
          done({ success: false, error: e?.message || 'Failed to upload wallpaper' })
        }
      })
      input.addEventListener('cancel', () => done({ success: false, canceled: true }))
      document.body.appendChild(input)
      input.click()
    }),
    onSettingsChanged: (cb) => {
      settingsListeners.add(cb)
      const unsub = cListen('nexus-settings-changed', cb)
      return () => {
        settingsListeners.delete(cb)
        unsub()
      }
    },
  },

  searchEngines: {
    getList: async () => [
      { id: 'duckduckgo', name: 'DuckDuckGo (Privacy)', url: 'https://duckduckgo.com/?q={query}', homeUrl: 'https://duckduckgo.com', icon: '🦆' },
      { id: 'google', name: 'Google', url: 'https://www.google.com/search?q={query}', homeUrl: 'https://www.google.com', icon: '🔍' },
      { id: 'brave', name: 'Brave Search', url: 'https://search.brave.com/search?q={query}', homeUrl: 'https://search.brave.com', icon: '🦁' },
      { id: 'bing', name: 'Bing', url: 'https://www.bing.com/search?q={query}', homeUrl: 'https://www.bing.com', icon: '🔵' },
      { id: 'startpage', name: 'Startpage (Private)', url: 'https://www.startpage.com/search?q={query}', homeUrl: 'https://www.startpage.com', icon: '🛡️' },
    ],
  },

  // ── Native Rust Tools ────────────────────────────────────────────────────
  scanPorts: () => cInvoke('ports_scan').catch(() => []),
  portManager: {
    getDetailedList: () => cInvoke('ports_list').catch(() => []),
    kill: (pid) => cInvoke('ports_kill', { pid: Number(pid) }).catch((e) => ({ success: false, error: e.message })),
    killProcess: (pid) => cInvoke('ports_kill', { pid: Number(pid) }).catch((e) => ({ success: false, error: e.message })),
  },
  terminal: {
    create: (id, cols, rows) => cInvoke('terminal_create', { id: String(id), cols: Number(cols) || 80, rows: Number(rows) || 24 }).catch(() => {}),
    write: (id, data) => cInvoke('terminal_write', { id: String(id), data: String(data) }).catch(() => {}),
    resize: (id, cols, rows) => cInvoke('terminal_resize', { id: String(id), cols: Number(cols) || 80, rows: Number(rows) || 24 }).catch(() => {}),
    destroy: (id) => cInvoke('terminal_destroy', { id: String(id) }).catch(() => {}),
    onData: (cb) => {
      if (terminalUnsub) terminalUnsub()
      terminalUnsub = cListen('nexus-terminal-data', cb)
      return terminalUnsub
    },
    offData: () => {
      if (terminalUnsub) {
        terminalUnsub()
        terminalUnsub = null
      }
    },
  },
  notes: {
    get: (urlKey) => cInvoke('notes_get', { urlKey: urlKey || 'global' }).catch(() => ({ content: '', isGlobal: true })),
    save: (urlKey, content) => cInvoke('notes_save', { urlKey: urlKey || 'global', content: content || '' }).catch(() => ({})),
    getAll: () => cInvoke('notes_get_all').catch(() => ({ global: '', perUrl: {} })),
  },
  env: {
    getFiles: (dir) => cInvoke('env_find', { dir: dir || null }).catch(() => []),
    readFile: (filePath) => cInvoke('env_read', { filePath }).catch(() => null),
  },
  apiWorkbench: {
    sendRequest: (reqData) => cInvoke('http_send', { payload: reqData }).catch((e) => ({ success: false, error: e.message, duration: 0 })),
  },
  passwords: {
    getAll: (query) => cInvoke('vault_list', { query: query || null }).catch(() => []),
    getForDomain: (domain) => cInvoke('vault_for_domain', { domain: domain || '' }).catch(() => null),
    save: (item) => cInvoke('vault_save', { payload: item }).catch((e) => ({ success: false, error: e.message })),
    update: (id, patch) => cInvoke('vault_update', { payload: { id, patch } }).catch((e) => ({ success: false, error: e.message })),
    delete: (id) => cInvoke('vault_delete', { id }).catch((e) => ({ success: false, error: e.message })),
    clearAll: () => cInvoke('vault_clear').catch((e) => ({ success: false, error: e.message })),
    generate: (options) => cInvoke('vault_generate', { options: options || {} }).catch(() => ({ password: '', strength: 'weak', length: 0 })),
    audit: () => cInvoke('vault_audit').catch(() => ({ total: 0, weak: 0, reused: 0, compromised: 0, healthScore: 100 })),
    export: () => cInvoke('vault_export').catch((e) => ({ success: false, error: e.message })),
    import: (data) => cInvoke('vault_import', { payload: { data } }).catch((e) => ({ success: false, error: e.message })),
    getSettings: async () => ({ offerToSavePasswords: true, autoSignIn: true, requireMasterPassword: false }),
    updateSettings: async (patch) => patch,
    getProfiles: async () => ({ addresses: [], cards: [] }),
    saveAddress: async () => ({ success: false, error: 'Coming in Phase 4' }),
    deleteAddress: async () => ({ success: false }),
    onSavePrompt: noopUnsub,
  },
  sync: {
    getParams: async () => ({ success: false, offline: true }),
    register: async () => ({ success: false, error: 'Sync transport lands in a later milestone; offline TOTP QR is active.' }),
    login: async () => ({ success: false, error: 'Sync transport lands in a later milestone.' }),
    logout: async () => ({ success: true }),
    getStatus: async () => ({ signedIn: false, offline: true, serverUrl: 'http://127.0.0.1:8080' }),
    syncNow: async () => ({ success: false }),
    getDevices: async () => ({ devices: [] }),
    revokeDevice: async () => ({ success: false }),
    wipeDevice: async () => ({ success: false }),
    setup2FA: () => cInvoke('totp_setup', { account: null }).catch((e) => ({ success: false, error: e.message })),
    verify2FA: (code) => cInvoke('totp_verify', { code: String(code || ''), account: null }).catch((e) => ({ success: false, error: e.message })),
    setServerUrl: async () => ({ success: false }),
    sendTab: async () => ({ success: false }),
    onUpdate: noopUnsub,
    onReceivedTab: noopUnsub,
  },
  memory: {
    clean: () => cInvoke('memory_clean').catch(() => ({ success: true, freedMB: 0, appUsageMB: 0 })),
    getStats: () => cInvoke('memory_stats').catch(() => ({ appUsageMB: 0, totalSystemMB: 0, freeSystemMB: 0, isLowRamMode: true })),
    setLowRamMode: (enabled) => cInvoke('settings_update', { patch: { lowRamMode: !!enabled } }).then(() => ({ isLowRamMode: !!enabled })).catch(() => ({ isLowRamMode: !!enabled })),
  },
  downloads: {
    get: () => cInvoke('downloads_list').catch(() => []),
    addMultiPart: (data) => cInvoke('downloads_start', { payload: data }).catch((e) => ({ success: false, error: e.message })),
    pause: async () => ({ success: false }),
    resume: async () => ({ success: false }),
    cancel: async () => ({ success: false }),
    remove: (id) => cInvoke('downloads_remove', { id: String(id) }).catch(() => []),
    openFile: async () => ({ success: false }),
    showFolder: async () => ({ success: false }),
    copyUrl: async () => ({ success: true }),
    selectFolder: async () => ({ success: false }),
    clear: () => cInvoke('downloads_clear').catch(() => []),
    onUpdate: (cb) => cListen('nexus-downloads-updated', cb),
    offUpdate: () => {},
    onIntercepted: noopUnsub,
    resolveIntercepted: async () => ({ success: true }),
  },

  performance: {
    getSettings: async () => ({ memorySaverEnabled: true, inactivityMinutes: 15, batterySaverEnabled: false, whitelist: ['localhost', '127.0.0.1'] }),
    updateSettings: async (patch) => patch,
    sleepInactive: () => cInvoke('perf_sleep_inactive').catch(() => ({ success: true, discardedNow: 0, estimatedFreedMB: 0 })),
    wakeTab: async () => ({ success: true }),
    getStats: () => cInvoke('perf_get_stats').catch(() => ({ totalTabs: 0, sleepingTabsCount: 0, estimatedSavedMB: 0 })),
    onTabSleepChange: noopUnsub,
  },
  tabSuspender: {
    getStats: () => cInvoke('perf_get_stats').catch(() => []),
    suspend: () => cInvoke('perf_sleep_inactive').catch(() => ({ success: true })),
    resume: async () => ({ success: true }),
  },
  readerMode: {
    extract: () => cInvoke('reader_extract').catch((e) => ({ success: false, error: String(e) })),
  },
  privacy: {
    getStats: () => cInvoke('privacy_get_stats').catch(() => ({ trackersBlocked: 0, adsBlocked: 0, youtubeAdsSkipped: 0, httpsUpgrades: 0 })),
    onEvent: noopUnsub,
  },
  adblock: {
    getStats: () => cInvoke('adblock_get_stats').catch(() => ({ adsBlocked: 0, trackersBlocked: 0, youtubeAdsSkipped: 0, httpsUpgrades: 0 })),
    clearStats: () => cInvoke('adblock_clear_stats').catch(() => ({ adsBlocked: 0, trackersBlocked: 0, youtubeAdsSkipped: 0, httpsUpgrades: 0 })),
  },
  inspector: { getLogs: async () => [], clearLogs: async () => true },
  media: { triggerPiP: async () => ({ success: false }), control: async () => ({ success: false }), hudControl: async () => ({ success: false }), muteTab: async () => ({ success: false }), onPiPTriggered: noopUnsub, onAudioChanged: noopUnsub, onFullscreenChange: noopUnsub },
  videoPlayer: { control: async () => ({ success: false }), getState: async () => ({ success: false }), onFullscreenChange: noopUnsub },
  extensions: {
    get: () => cInvoke('extensions_scripts_get').catch(() => []),
    save: (list) => cInvoke('extensions_scripts_save', { list }).catch(() => list),
    listChromeExtensions: () => cInvoke('extensions_list').catch(() => []),
    installFromStore: (input) => cInvoke('extensions_install_store', { input: String(input || '') }).catch((e) => ({ success: false, error: String(e) })),
    installFromFolder: (folder) => cInvoke('extensions_install_folder', { folder: String(folder || '') }).catch((e) => ({ success: false, error: String(e) })),
    toggleChromeExtension: (id, enabled) => cInvoke('extensions_toggle', { id: String(id), enabled: !!enabled }).catch((e) => ({ success: false, error: String(e) })),
    updateDetails: async () => ({ success: false }),
    removeChromeExtension: (id) => cInvoke('extensions_remove', { id: String(id) }).catch((e) => ({ success: false, error: String(e) })),
    openPopup: (id) => cInvoke('extensions_open_popup', { id: String(id || '') }).catch((e) => ({ success: false, error: String(e) })),
  },
  wireguard: {
    status: () => cInvoke('wireguard_status').catch(() => ({ installed: false, profiles: [], activeProfileId: null })),
    importConfig: (name, content) => cInvoke('wireguard_import', { name: String(name || 'Tunnel'), content: String(content || '') }).catch((e) => ({ success: false, error: String(e) })),
    removeConfig: (id) => cInvoke('wireguard_remove', { id: String(id) }).catch((e) => ({ success: false, error: String(e) })),
    activate: (id) => cInvoke('wireguard_activate', { id: String(id) }).catch((e) => ({ success: false, error: String(e) })),
    deactivate: (id) => cInvoke('wireguard_deactivate', { id: String(id) }).catch((e) => ({ success: false, error: String(e) })),
  },
  proxy: {
    getConfig: () => cInvoke('proxy_get_config').catch(() => ({ mode: 'direct', region: 'direct' })),
    setConfig: async (cfg) => cfg?.custom ? cInvoke('proxy_set_custom', { proxyUrl: cfg.custom }) : cInvoke('proxy_set_mode', { region: cfg?.region || 'direct' }),
    setMode: (region) => cInvoke('proxy_set_mode', { region: String(region || 'direct') }).catch((e) => ({ success: false, error: String(e) })),
    setCustom: (proxyUrl) => cInvoke('proxy_set_custom', { proxyUrl: String(proxyUrl || '') }).catch((e) => ({ success: false, error: String(e) })),
    probeNodes: () => cInvoke('proxy_probe_nodes').catch(() => ({})),
    checkIp: () => cInvoke('proxy_check_ip').catch((e) => ({ success: false, error: String(e) })),
  },
  updater: { check: async () => ({ isUpdateAvailable: false, currentVersion: '11.5.0' }), download: async () => {}, cancel: () => ({ success: true }), install: async () => ({ success: false }), getState: async () => ({ status: 'idle', currentVersion: '11.5.0' }), onStatusChange: noopUnsub, onProgress: noopUnsub },
  taskManager: {
    getTasks: () => cInvoke('tasks_list').catch(() => ({ success: false, tasks: [], summary: { totalMemMB: 0, totalCpuPercent: 0, processCount: 0 } })),
    killProcess: (pid) => cInvoke('tasks_kill', { pid: Number(pid) }).catch((e) => ({ success: false, error: String(e) })),
  },
  cast: { scan: async () => [], start: async () => ({ success: false }), stop: async () => ({ success: false }), control: async () => ({ success: false }), getState: async () => ({ active: false }) },
  webApps: { getManifest: async () => ({ success: false }), install: async () => ({ success: false }), launch: async () => ({ success: false }), list: async () => [], uninstall: async () => ({ success: false }) },
  ecosystem: { getTelemetry: async () => ({ status: 'offline' }), getDiscoveredServers: async () => [], sendServerDownload: async () => ({ success: false }), launchAdminConsole: async () => null, onServerDiscovered: noopUnsub },
  fileViewer: { openFileDialog: async () => ({ canceled: true, filePaths: [] }), readFile: async () => ({ success: false }), saveFile: async () => ({ canceled: true }), onTriggerOpen: noopUnsub },
  system: { setDefaultBrowser: async () => ({ success: false }), isDefaultBrowser: async () => false },
  openNewWindow: async (url, isPrivate) => {
    if (isPrivate) return cInvoke('win_open_private_den', { url: url || 'nexusweb://home' }).catch(() => false)
    if (url) await cInvoke('tab_create', { url }).catch(() => {})
    return true
  },
  openPrivateDen: (url) => cInvoke('win_open_private_den', { url: url || 'nexusweb://home' }).catch((e) => { console.error('[V11.5] openPrivateDen failed:', e); return false }),
  isPrivateWindow: () => cInvoke('win_is_private').catch(() => false),
  wipeAndExit: () => cInvoke('win_wipe_and_exit').catch(() => {}),
  createPrivateTab: (url) => cInvoke('win_open_private_den', { url: url || 'nexusweb://home' }).catch(() => null),
  openFileDialog: async () => ({ canceled: true, filePaths: [] }),
  showContextMenu: async () => ({ success: false }),
  showTabContextMenu: async () => ({ success: false }),

  // ── CEF Host Events ──────────────────────────────────────────────────────
  on: {
    tabCreated: (cb) => cListen('nexus-tab-created', cb),
    tabUpdated: (cb) => cListen('nexus-tab-updated', cb),
    tabRemoved: (cb) => cListen('nexus-tab-removed', cb),
    tabLoading: (cb) => cListen('nexus-tab-loading', cb),
    tabAudioChanged: noopUnsub,
    activeTabChanged: (cb) => cListen('nexus-active-tab-changed', cb),
    modeChanged: (cb) => cListen('nexus-mode-changed', cb),
    navError: (cb) => cListen('nexus-nav-error', cb),
    extInstalled: (cb) => cListen('nexus-ext-installed', cb),
    showHome: (cb) => cListen('nexus-show-home', cb),
    initialUrl: noopUnsub,
    onReopenClosedTab: noopUnsub,
    onToggleBookmarkCmd: noopUnsub,
    onToggleReaderModeCmd: noopUnsub,
    onOpenSettingsCmd: noopUnsub,
    onOpenAboutCmd: noopUnsub,
    onTabBookmarkRequest: noopUnsub,
    onTabCloseOthers: noopUnsub,
    onTabCloseRights: noopUnsub,
    onTabCloseRequest: noopUnsub,
  },
}

export function installCefNexusBridge() {
  if (typeof window !== 'undefined' && !window.nexus) {
    window.nexus = nexusBridge
    installFramelessWindowDrag()
  }
  return window.nexus
}

export default nexusBridge
