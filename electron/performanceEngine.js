/**
 * performanceEngine.js - NeXusWeb V10.5.5
 * Real Tab Hibernation, Background Discarder & Memory Saver Engine
 * - Unloads inactive renderer DOM/heaps by parking sleeping tabs at about:blank
 * - Preserves & restores URL, title, favicon, and scroll position on wake
 * - Protects active tabs, split-view panes, pinned tabs, audible tabs, and exact whitelisted domains
 * - Tracks real pre-sleep working set savings using app.getAppMetrics()
 */

const { app } = require('electron')
const fs = require('fs')
const path = require('path')
const { matchesDomain } = require('./adblockEngine')

const PERF_SETTINGS_FILE = 'nexus_performance_settings.json'

function getStorePath(filename) {
  try {
    return path.join(app.getPath('userData'), filename)
  } catch (e) {
    return path.join(__dirname, filename)
  }
}

function readJsonFile(filename, defaultVal = {}) {
  try {
    const p = getStorePath(filename)
    if (!fs.existsSync(p)) return defaultVal
    return JSON.parse(fs.readFileSync(p, 'utf8'))
  } catch (e) {
    return defaultVal
  }
}

function writeJsonFile(filename, data) {
  try {
    const p = getStorePath(filename)
    const tmp = `${p}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
    fs.renameSync(tmp, p)
    return true
  } catch (e) {
    return false
  }
}

const DEFAULT_PERF = {
  memorySaverEnabled: true,
  inactivityMinutes: 15,
  batterySaverEnabled: false,
  turboLowRamMode: false,
  whitelist: ['localhost', '127.0.0.1', 'github.com', 'youtube.com'],
}

function getTabWorkingSetMB(tab) {
  try {
    if (!tab?.view?.webContents || tab.view.webContents.isDestroyed()) return 0
    const pid = tab.view.webContents.getOSProcessId()
    const metrics = app.getAppMetrics() || []
    const proc = metrics.find(m => m.pid === pid)
    return proc && proc.memory ? Math.round((proc.memory.workingSetSize || 0) / 1024) : 0
  } catch (e) {
    return 0
  }
}

class PerformanceEngine {
  constructor() {
    this.settings = { ...DEFAULT_PERF, ...readJsonFile(PERF_SETTINGS_FILE, {}) }
    this.tabActivityMap = new Map()
    this.sleepingTabs = new Set()
    this.tabStateBackup = new Map() // tabId -> { url, title, favicon, scrollY, savedMB }
    this.autoIdleTimer = null
  }

  getSettings() {
    return this.settings
  }

  updateSettings(patch) {
    this.settings = { ...this.settings, ...patch }
    writeJsonFile(PERF_SETTINGS_FILE, this.settings)
    return this.settings
  }

  markTabActive(tabId) {
    this.tabActivityMap.set(tabId, Date.now())
  }

  isWhitelisted(urlStr) {
    try {
      const domain = new URL(urlStr).hostname.toLowerCase()
      return (this.settings.whitelist || []).some(w => w && matchesDomain(domain, w))
    } catch (e) {
      return false
    }
  }

  startAutoIdleSweeper(getAllWindowStatesCallback, notifyCallback) {
    this.stopAutoIdleSweeper()

    this.autoIdleTimer = setInterval(() => {
      if (this.settings.memorySaverEnabled === false) return

      const thresholdMinutes = this.settings.turboLowRamMode ? 5 : (this.settings.inactivityMinutes || 15)
      const thresholdMs = thresholdMinutes * 60 * 1000
      const now = Date.now()

      const states = typeof getAllWindowStatesCallback === 'function' ? getAllWindowStatesCallback() : []
      for (const state of states) {
        if (!state || !state.tabs) continue
        for (const tab of state.tabs.values()) {
          if (!tab) continue
          const isForeground = (tab.id === state.activeTabId) || (state.isSplitView && tab.id === state.splitTabId)
          if (isForeground || tab.isPlayingAudio || tab.isPinned || this.sleepingTabs.has(tab.id)) continue
          if (!tab.url || tab.url === 'nexusweb://home' || tab.url.startsWith('data:') || tab.url === 'about:blank') continue

          const lastActive = this.tabActivityMap.get(tab.id) || tab.lastActiveTime || now
          if (now - lastActive >= thresholdMs) {
            this.discardTab(tab, (data) => notifyCallback?.(data, state)).catch(() => {})
          }
        }
      }
    }, 30000)
  }

  stopAutoIdleSweeper() {
    if (this.autoIdleTimer) {
      clearInterval(this.autoIdleTimer)
      this.autoIdleTimer = null
    }
  }

  async discardTab(tab, notifyCallback) {
    if (!tab || !tab.view || !tab.id || tab.view.webContents.isDestroyed()) return false
    if (tab.isPlayingAudio || tab.isPinned || this.sleepingTabs.has(tab.id)) return false
    if (!tab.url || tab.url === 'nexusweb://home' || tab.url.startsWith('data:') || tab.url === 'about:blank') return false
    if (this.isWhitelisted(tab.url)) return false

    try {
      const memBeforeMB = getTabWorkingSetMB(tab)
      let scrollY = 0
      try {
        scrollY = Number(await tab.view.webContents.executeJavaScript('window.scrollY || 0')) || 0
      } catch (e) {}

      this.tabStateBackup.set(tab.id, {
        url: tab.url,
        title: tab.title,
        favicon: tab.favicon,
        scrollY,
        savedMB: memBeforeMB,
      })

      // Mark sleeping BEFORE navigating to about:blank so did-navigate ignores it
      this.sleepingTabs.add(tab.id)
      tab.isSleeping = true

      try { tab.view.webContents.stop() } catch (e) {}
      try { tab.view.webContents.setBackgroundThrottling(true) } catch (e) {}
      await tab.view.webContents.loadURL('about:blank').catch(() => {})

      if (typeof notifyCallback === 'function') {
        notifyCallback({ tabId: tab.id, isSleeping: true, savedMB: memBeforeMB })
      }
      return true
    } catch (e) {
      this.sleepingTabs.delete(tab.id)
      tab.isSleeping = false
      return false
    }
  }

  wakeTab(tab, notifyCallback) {
    if (!tab || !tab.id) return false
    const backup = this.tabStateBackup.get(tab.id)
    const wasSleeping = this.sleepingTabs.has(tab.id)
    this.sleepingTabs.delete(tab.id)
    tab.isSleeping = false
    this.markTabActive(tab.id)

    try {
      if (tab.view && !tab.view.webContents.isDestroyed()) {
        tab.view.webContents.setBackgroundThrottling(false)
        if (wasSleeping && backup && backup.url && backup.url !== 'about:blank') {
          const restoreScrollY = backup.scrollY || 0
          const wc = tab.view.webContents
          if (restoreScrollY > 0) {
            wc.once('did-finish-load', () => {
              if (!wc.isDestroyed()) {
                wc.executeJavaScript(`window.scrollTo(0, ${JSON.stringify(restoreScrollY)});`).catch(() => {})
              }
            })
          }
          wc.loadURL(backup.url).catch(() => {})
        }
      }
    } catch (e) {}

    this.tabStateBackup.delete(tab.id)

    if (typeof notifyCallback === 'function') {
      notifyCallback({ tabId: tab.id, isSleeping: false })
    }
    return true
  }

  async sleepAllInactiveTabs(tabs = [], activeTabId, notifyCallback, splitTabId = null) {
    let count = 0
    let freedMB = 0
    for (const tab of tabs) {
      if (!tab) continue
      const isForeground = (tab.id === activeTabId) || (splitTabId && tab.id === splitTabId)
      if (!isForeground && !tab.isPinned && !this.sleepingTabs.has(tab.id)) {
        const res = await this.discardTab(tab, notifyCallback)
        if (res) {
          count++
          freedMB += this.tabStateBackup.get(tab.id)?.savedMB || 0
        }
      }
    }
    return {
      success: true,
      sleepingCount: this.sleepingTabs.size,
      discardedNow: count,
      estimatedFreedMB: freedMB,
    }
  }

  forgetTab(tabId) {
    this.tabActivityMap.delete(tabId)
    this.sleepingTabs.delete(tabId)
    this.tabStateBackup.delete(tabId)
  }

  getStats(tabs = []) {
    let savedMB = 0
    for (const backup of this.tabStateBackup.values()) {
      savedMB += backup.savedMB || 0
    }
    return {
      totalTabs: tabs.length,
      sleepingTabsCount: this.sleepingTabs.size,
      sleepingTabIds: Array.from(this.sleepingTabs),
      memorySaverEnabled: this.settings.memorySaverEnabled,
      estimatedSavedMB: savedMB,
    }
  }
}

const performanceEngine = new PerformanceEngine()

module.exports = {
  performanceEngine,
}
