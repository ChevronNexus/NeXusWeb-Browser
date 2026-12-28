/**
 * src/bridge/tauriNexus.js — NeXusWeb V11 Tauri 2 IPC Bridge
 * Exposes the exact V10.5.5 `window.nexus` interface backed by Rust + native
 * multi-webview tabs (WebView2 / WebKitGTK / WKWebView).
 */

const getTauri = () => (typeof window !== 'undefined' ? window.__TAURI__ : null)

async function tInvoke(cmd, args = {}) {
  const tauri = getTauri()
  if (!tauri?.core?.invoke) {
    throw new Error(`Tauri runtime unavailable for command: ${cmd}`)
  }
  return tauri.core.invoke(cmd, args)
}

function tListen(eventName, cb) {
  const tauri = getTauri()
  if (!tauri?.event?.listen) return () => {}
  let disposed = false
  let unlistenFn = null
  tauri.event.listen(eventName, (ev) => {
    if (!disposed) {
      try {
        cb(ev.payload)
      } catch (e) {}
    }
  }).then((fn) => {
    if (disposed) fn()
    else unlistenFn = fn
  }).catch(() => {})
  return () => {
    disposed = true
    if (unlistenFn) unlistenFn()
  }
}

const noopUnsub = () => () => {}
const settingsListeners = new Set()
let terminalUnsub = null

function installFramelessWindowDrag() {
  if (typeof window === 'undefined') return
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return
    const target = e.target
    if (!(target instanceof Element)) return
    const header = target.closest('.unified-top-header')
    if (!header) return
    // Do not drag when interacting with tabs, buttons, inputs, or menus
    if (target.closest('.unified-tab-item, button, input, select, a, [role="button"], [role="menu"]')) {
      return
    }
    tInvoke('win_start_drag').catch(() => {})
  })
  document.addEventListener('dblclick', (e) => {
    const target = e.target
    if (!(target instanceof Element)) return
    const header = target.closest('.unified-top-header')
    if (!header) return
    if (target.closest('.unified-tab-item, button, input, select, a')) return
    tInvoke('win_toggle_maximize').catch(() => {})
  })
}

const nexusBridge = {
  runtime: 'v11-tauri-2',
  version: '11.0.0',

  // ── Tabs & Navigation (Native Child WebViews) ────────────────────────────
  createTab: (url) => tInvoke('tab_create', { url: url || 'nexusweb://home' }).catch((e) => { console.error('[V11] tab_create failed:', e); tInvoke('debug_js_log', { msg: 'tab_create ERR: ' + String(e) }).catch(() => {}); return null }),
  closeTab: (tabId) => tInvoke('tab_close', { tabId: Number(tabId) }).catch((e) => console.error('[V11] tab_close failed:', e)),
  switchTab: (tabId) => tInvoke('tab_switch', { tabId: Number(tabId) }).catch((e) => console.error('[V11] tab_switch failed:', e)),
  setTabPinned: (tabId, pinned) => tInvoke('tab_pin', { tabId: Number(tabId), pinned: !!pinned }).catch(() => ({ success: false })),
  reopenClosedTab: () => tInvoke('tab_reopen').catch(() => null),
  getTabs: () => tInvoke('tab_list').catch(() => []),
  getActiveTab: () => tInvoke('tab_active').catch(() => null),
  navigate: (url, tabId) => {
    const cleanUrl = url || 'nexusweb://home'
    const numId = tabId != null ? Number(tabId) : null
    tInvoke('debug_js_log', { msg: `navigate call url=${cleanUrl} tabId=${numId}` }).catch(() => {})
    return tInvoke('tab_navigate', { url: cleanUrl, tabId: numId }).catch((e) => {
      console.error('[V11] tab_navigate failed:', e)
      tInvoke('debug_js_log', { msg: 'tab_navigate ERR: ' + String(e) }).catch(() => {})
    })
  },
  goBack: () => tInvoke('tab_go_back').catch(() => {}),
  goForward: () => tInvoke('tab_go_forward').catch(() => {}),
  reload: () => tInvoke('tab_reload').catch(() => {}),

  // ── Split View ───────────────────────────────────────────────────────────
  splitView: {
    toggle: () => tInvoke('split_toggle').catch(() => false),
    setTab: (tabId) => tInvoke('split_set_tab', { tabId: Number(tabId) }).catch(() => {}),
    setRatio: (ratio) => tInvoke('split_set_ratio', { ratio: Number(ratio) }).catch(() => 0.5),
    getRatio: async () => (await tInvoke('split_get_state').catch(() => ({ splitRatio: 0.5 }))).splitRatio,
    getState: () => tInvoke('split_get_state').catch(() => ({ enabled: false, splitTabId: null, activeTabId: null, splitRatio: 0.5 })),
    onChange: (cb) => tListen('nexus-split-changed', cb),
  },

  // ── Find / Zoom / Window Controls ────────────────────────────────────────
  findInPage: {
    start: async () => null,
    stop: async () => {},
    onResult: noopUnsub,
    offResult: () => {},
  },
  capturePage: async () => ({ success: false, error: 'Use Win+Shift+S in V11 Tauri preview.' }),
  onScreenshotCaptured: noopUnsub,
  zoom: {
    set: (factor, tabId) => tInvoke('tab_zoom_set', { factor: Number(factor), tabId: tabId != null ? Number(tabId) : null }).catch(() => 1.0),
    get: async () => 1.0,
    onChange: (cb) => tListen('nexus-zoom-changed', cb),
  },
  window: {
    minimize: () => tInvoke('win_minimize').catch(() => {}),
    maximize: () => tInvoke('win_toggle_maximize').catch(() => {}),
    close: () => tInvoke('win_close').catch(() => {}),
    onStateChange: (cb) => tListen('nexus-window-state', cb),
  },
  onWindowStateChange: (cb) => tListen('nexus-window-state', cb),
  minimize: () => tInvoke('win_minimize').catch(() => {}),
  maximize: () => tInvoke('win_toggle_maximize').catch(() => {}),
  close: () => tInvoke('win_close').catch(() => {}),
  savePage: async () => ({ success: false, error: 'Use Ctrl+S inside page view.' }),
  toggleDevTools: () => tInvoke('tab_devtools').catch(() => {}),

  // ── Layout Sync (Keeps Child WebViews Out of UI Drawers & Terminal) ──────
  setMenuOpen: (open) => tInvoke('layout_set_menu', { open: !!open }).catch(() => true),
  setActiveDrawer: (drawer) => tInvoke('layout_set_drawer', { drawer: drawer || null }).catch(() => true),
  setDrawerWidth: (width) => tInvoke('layout_set_drawer_width', { width: Number(width) || 0 }).catch(() => true),
  setMediaHudOpen: async () => true,
  setBookmarksBarOpen: (open) => tInvoke('layout_set_bookmarks', { open: !!open }).catch(() => true),
  setStatusBarOpen: (open) => tInvoke('layout_set_statusbar', { open: !!open }).catch(() => true),
  setReaderModeActive: (active) => tInvoke('layout_set_reader', { active: !!active }).catch(() => true),
  setModesInfoOpen: (open) => tInvoke('layout_set_overlay', { open: !!open }).catch(() => true),
  setTerminalState: (open, minimized) => tInvoke('layout_set_terminal', { open: !!open, minimized: !!minimized }).catch(() => true),
  setTheme: async () => true,

  // ── Modes ────────────────────────────────────────────────────────────────
  setMode: (mode) => tInvoke('mode_set', { mode }).catch(() => ({ success: false })),
  getMode: () => tInvoke('mode_get').catch(() => 'normal'),

  // ── Bookmarks & History (SQLite WAL) ─────────────────────────────────────
  bookmarks: {
    get: () => tInvoke('bookmarks_list').catch(() => []),
    add: ({ url, title, favicon }) => tInvoke('bookmarks_add', { url, title: title || url, favicon: favicon || null }).catch(() => []),
    remove: (id) => tInvoke('bookmarks_remove', { id: String(id) }).catch(() => []),
    check: (url) => tInvoke('bookmarks_check', { url: url || '' }).catch(() => false),
  },
  history: {
    get: () => tInvoke('history_list').catch(() => []),
    clear: () => tInvoke('history_clear').catch(() => []),
    deleteItem: (id) => tInvoke('history_delete', { id: String(id) }).catch(() => []),
  },

  // ── Settings (SQLite WAL) ────────────────────────────────────────────────
  settings: {
    get: () => tInvoke('settings_get').catch(() => ({ theme: 'dark', version: '11.0.0' })),
    update: async (patch) => {
      const updated = await tInvoke('settings_update', { patch })
      settingsListeners.forEach((fn) => { try { fn(updated) } catch {} })
      return updated
    },
    reset: () => tInvoke('settings_reset').catch(() => ({ theme: 'dark', version: '11.0.0' })),
    selectWallpaper: async () => ({ success: false, canceled: true }),
    onSettingsChanged: (cb) => {
      settingsListeners.add(cb)
      const unsubTauri = tListen('nexus-settings-changed', cb)
      return () => {
        settingsListeners.delete(cb)
        unsubTauri()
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
  scanPorts: () => tInvoke('ports_scan').catch(() => []),
  portManager: {
    getDetailedList: () => tInvoke('ports_list').catch(() => []),
    kill: (pid) => tInvoke('ports_kill', { pid: Number(pid) }).catch((e) => ({ success: false, error: e.message })),
    killProcess: (pid) => tInvoke('ports_kill', { pid: Number(pid) }).catch((e) => ({ success: false, error: e.message })),
  },
  terminal: {
    create: (id, cols, rows) => tInvoke('terminal_create', { id: String(id), cols: Number(cols) || 80, rows: Number(rows) || 24 }).catch(() => {}),
    write: (id, data) => tInvoke('terminal_write', { id: String(id), data: String(data) }).catch(() => {}),
    resize: (id, cols, rows) => tInvoke('terminal_resize', { id: String(id), cols: Number(cols) || 80, rows: Number(rows) || 24 }).catch(() => {}),
    destroy: (id) => tInvoke('terminal_destroy', { id: String(id) }).catch(() => {}),
    onData: (cb) => {
      if (terminalUnsub) terminalUnsub()
      terminalUnsub = tListen('nexus-terminal-data', cb)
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
    get: (urlKey) => tInvoke('notes_get', { urlKey: urlKey || 'global' }).catch(() => ({ content: '', isGlobal: true })),
    save: (urlKey, content) => tInvoke('notes_save', { urlKey: urlKey || 'global', content: content || '' }).catch(() => ({})),
    getAll: () => tInvoke('notes_get_all').catch(() => ({ global: '', perUrl: {} })),
  },
  env: {
    getFiles: (dir) => tInvoke('env_find', { dir: dir || null }).catch(() => []),
    readFile: (filePath) => tInvoke('env_read', { filePath }).catch(() => null),
  },
  apiWorkbench: {
    sendRequest: (reqData) => tInvoke('http_send', { payload: reqData }).catch((e) => ({ success: false, error: e.message, duration: 0 })),
  },
  passwords: {
    getAll: (query) => tInvoke('vault_list', { query: query || null }).catch(() => []),
    getForDomain: (domain) => tInvoke('vault_for_domain', { domain: domain || '' }).catch(() => null),
    save: (item) => tInvoke('vault_save', { payload: item }).catch((e) => ({ success: false, error: e.message })),
    update: (id, patch) => tInvoke('vault_update', { payload: { id, patch } }).catch((e) => ({ success: false, error: e.message })),
    delete: (id) => tInvoke('vault_delete', { id }).catch((e) => ({ success: false, error: e.message })),
    clearAll: () => tInvoke('vault_clear').catch((e) => ({ success: false, error: e.message })),
    generate: (options) => tInvoke('vault_generate', { options: options || {} }).catch(() => ({ password: '', strength: 'weak', length: 0 })),
    audit: () => tInvoke('vault_audit').catch(() => ({ total: 0, weak: 0, reused: 0, compromised: 0, healthScore: 100 })),
    export: () => tInvoke('vault_export').catch((e) => ({ success: false, error: e.message })),
    import: (data) => tInvoke('vault_import', { payload: { data } }).catch((e) => ({ success: false, error: e.message })),
    getSettings: async () => ({ offerToSavePasswords: true, autoSignIn: true, requireMasterPassword: false }),
    updateSettings: async (patch) => patch,
    getProfiles: async () => ({ addresses: [], cards: [] }),
    saveAddress: async () => ({ success: false, error: 'Coming in V11.1' }),
    deleteAddress: async () => ({ success: false }),
    onSavePrompt: noopUnsub,
  },
  sync: {
    getParams: async () => ({ success: false, offline: true }),
    register: async () => ({ success: false, error: 'Sync server transport lands in V11.1; local offline TOTP QR is active.' }),
    login: async () => ({ success: false, error: 'Sync server transport lands in V11.1.' }),
    logout: async () => ({ success: true }),
    getStatus: async () => ({ signedIn: false, offline: true, serverUrl: 'http://127.0.0.1:8080' }),
    syncNow: async () => ({ success: false }),
    getDevices: async () => ({ devices: [] }),
    revokeDevice: async () => ({ success: false }),
    wipeDevice: async () => ({ success: false }),
    setup2FA: () => tInvoke('totp_setup', { account: null }).catch((e) => ({ success: false, error: e.message })),
    verify2FA: (code) => tInvoke('totp_verify', { code: String(code || ''), account: null }).catch((e) => ({ success: false, error: e.message })),
    setServerUrl: async () => ({ success: false }),
    sendTab: async () => ({ success: false }),
    onUpdate: noopUnsub,
    onReceivedTab: noopUnsub,
  },
  memory: {
    clean: () => tInvoke('memory_clean').catch(() => ({ success: true, freedMB: 0, appUsageMB: 0 })),
    getStats: () => tInvoke('memory_stats').catch(() => ({ appUsageMB: 0, totalSystemMB: 0, freeSystemMB: 0, isLowRamMode: true })),
    setLowRamMode: (enabled) => tInvoke('settings_update', { patch: { lowRamMode: !!enabled } }).then(() => ({ isLowRamMode: !!enabled })).catch(() => ({ isLowRamMode: !!enabled })),
  },
  downloads: {
    get: () => tInvoke('downloads_list').catch(() => []),
    addMultiPart: (data) => tInvoke('downloads_start', { payload: data }).catch((e) => ({ success: false, error: e.message })),
    pause: async () => ({ success: false }),
    resume: async () => ({ success: false }),
    cancel: async () => ({ success: false }),
    remove: (id) => tInvoke('downloads_remove', { id: String(id) }).catch(() => []),
    openFile: async () => ({ success: false }),
    showFolder: async () => ({ success: false }),
    copyUrl: async () => ({ success: true }),
    selectFolder: async () => ({ success: false }),
    clear: () => tInvoke('downloads_clear').catch(() => []),
    onUpdate: (cb) => tListen('nexus-downloads-updated', cb),
    offUpdate: () => {},
    onIntercepted: noopUnsub,
    resolveIntercepted: async () => ({ success: true }),
  },

  // ── Remaining Panel Adapters (Graceful Native Fallbacks) ─────────────────
  performance: {
    getSettings: async () => ({ memorySaverEnabled: true, inactivityMinutes: 15, batterySaverEnabled: false, whitelist: ['localhost', '127.0.0.1'] }),
    updateSettings: async (patch) => patch,
    sleepInactive: async () => {
      const res = await tInvoke('memory_clean').catch(() => ({ freedMB: 0 }))
      return { success: true, discardedNow: 0, estimatedFreedMB: res?.freedMB || 0 }
    },
    wakeTab: async () => ({ success: true }),
    getStats: async () => ({ totalTabs: 0, sleepingTabsCount: 0, estimatedSavedMB: 0 }),
    onTabSleepChange: noopUnsub,
  },
  tabSuspender: { getStats: async () => [], suspend: async () => ({ success: true }), resume: async () => ({ success: true }) },
  readerMode: { extract: async () => ({ success: false, error: 'Reader script injection lands in V11.1.' }) },
  privacy: { getStats: async () => ({ trackersBlocked: 0, adsBlocked: 0, httpsUpgrades: 0 }), onEvent: noopUnsub },
  adblock: { getStats: async () => ({ adsBlocked: 0, trackersBlocked: 0, youtubeAdsSkipped: 0, httpsUpgrades: 0 }), clearStats: async () => ({ adsBlocked: 0, trackersBlocked: 0, youtubeAdsSkipped: 0 }) },
  inspector: { getLogs: async () => [], clearLogs: async () => true },
  media: { triggerPiP: async () => ({ success: false }), control: async () => ({ success: false }), hudControl: async () => ({ success: false }), muteTab: async () => ({ success: false }), onPiPTriggered: noopUnsub, onAudioChanged: noopUnsub, onFullscreenChange: noopUnsub },
  videoPlayer: { control: async () => ({ success: false }), getState: async () => ({ success: false }), onFullscreenChange: noopUnsub },
  extensions: { get: async () => [], save: async (l) => l, listChromeExtensions: async () => [], installFromStore: async () => ({ success: false, error: 'Chrome extensions are not supported in OS WebView mode.' }), installFromFolder: async () => ({ success: false }), toggleChromeExtension: async () => ({ success: false }), updateDetails: async () => ({ success: false }), removeChromeExtension: async () => ({ success: false }), openPopup: async () => ({ success: false }) },
  proxy: {
    getConfig: () => tInvoke('proxy_get_config').catch(() => ({ mode: 'direct', region: 'direct' })),
    setConfig: async (cfg) => cfg?.custom ? tInvoke('proxy_set_custom', { proxyUrl: cfg.custom }) : tInvoke('proxy_set_mode', { region: cfg?.region || 'direct' }),
    setMode: (region) => tInvoke('proxy_set_mode', { region: String(region || 'direct') }).catch((e) => ({ success: false, error: String(e) })),
    setCustom: (proxyUrl) => tInvoke('proxy_set_custom', { proxyUrl: String(proxyUrl || '') }).catch((e) => ({ success: false, error: String(e) })),
    probeNodes: () => tInvoke('proxy_probe_nodes').catch(() => ({})),
    checkIp: () => tInvoke('proxy_check_ip').catch((e) => ({ success: false, error: String(e) })),
  },
  updater: {
    check: () => tInvoke('updater_check').catch((e) => ({ isUpdateAvailable: false, currentVersion: '11.0.0', error: String(e) })),
    download: (assetUrl) => tInvoke('updater_download', { assetUrl: assetUrl || null }),
    cancel: () => tInvoke('updater_cancel').catch(() => ({ success: true })),
    install: () => tInvoke('updater_install'),
    getState: () => tInvoke('updater_get_state').catch(() => ({ status: 'idle', currentVersion: '11.0.0' })),
    onStatusChange: (cb) => tListen('updater-status-changed', cb),
    onProgress: (cb) => tListen('updater-progress', cb),
  },
  taskManager: { getTasks: async () => ({ success: true, tasks: [], summary: { totalMemMB: 0, totalCpuPercent: 0, processCount: 0 } }), killProcess: async () => ({ success: false }) },
  cast: { scan: async () => [], start: async () => ({ success: false }), stop: async () => ({ success: false }), control: async () => ({ success: false }), getState: async () => ({ active: false }) },
  webApps: { getManifest: async () => ({ success: false }), install: async () => ({ success: false }), launch: async () => ({ success: false }), list: async () => [], uninstall: async () => ({ success: false }) },
  ecosystem: { getTelemetry: async () => ({ status: 'offline' }), getDiscoveredServers: async () => [], sendServerDownload: async () => ({ success: false }), launchAdminConsole: async () => null, onServerDiscovered: noopUnsub },
  fileViewer: { openFileDialog: async () => ({ canceled: true, filePaths: [] }), readFile: async () => ({ success: false }), saveFile: async () => ({ canceled: true }), onTriggerOpen: noopUnsub },
  system: { setDefaultBrowser: async () => ({ success: false }), isDefaultBrowser: async () => false },
  openNewWindow: async (url) => { if (url) await tInvoke('tab_create', { url }).catch(() => {}); return true },
  openPrivateDen: (url) => tInvoke('win_open_private_den', { url: url || 'nexusweb://home' }).catch((e) => { console.error('[V11] openPrivateDen failed:', e); return false }),
  isPrivateWindow: () => tInvoke('win_is_private').catch(() => false),
  wipeAndExit: () => tInvoke('win_wipe_and_exit').catch(() => {}),
  createPrivateTab: (url) => tInvoke('win_open_private_den', { url: url || 'nexusweb://home' }).catch(() => null),
  openFileDialog: async () => ({ canceled: true, filePaths: [] }),
  showContextMenu: async () => ({ success: false }),
  showTabContextMenu: async () => ({ success: false }),

  // ── Native Tauri Events ──────────────────────────────────────────────────
  on: {
    tabCreated: (cb) => tListen('nexus-tab-created', cb),
    tabUpdated: (cb) => tListen('nexus-tab-updated', cb),
    tabRemoved: (cb) => tListen('nexus-tab-removed', cb),
    tabLoading: (cb) => tListen('nexus-tab-loading', cb),
    tabAudioChanged: noopUnsub,
    activeTabChanged: (cb) => tListen('nexus-active-tab-changed', cb),
    modeChanged: (cb) => tListen('nexus-mode-changed', cb),
    navError: (cb) => tListen('nexus-nav-error', cb),
    showHome: (cb) => tListen('nexus-show-home', cb),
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

export function installTauriNexusBridge() {
  if (typeof window !== 'undefined' && !window.nexus) {
    window.nexus = nexusBridge
    installFramelessWindowDrag()
    window.addEventListener('error', (ev) => {
      tInvoke('debug_js_log', { msg: `window.error: ${ev.message} @ ${ev.filename}:${ev.lineno}` }).catch(() => {})
    })
    window.addEventListener('unhandledrejection', (ev) => {
      tInvoke('debug_js_log', { msg: `unhandledrejection: ${String(ev.reason)}` }).catch(() => {})
    })
  }
  return window.nexus
}

export default nexusBridge
