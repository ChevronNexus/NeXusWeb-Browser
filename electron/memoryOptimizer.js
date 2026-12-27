/**
 * memoryOptimizer.js - NeXusWeb V10.5.5
 * Honest Private-RAM Telemetry & Scoped Working Set Compaction
 * - Uses privateBytes from app.getAppMetrics() (avoids double-counting shared Chromium DLLs across processes!)
 * - Also exposes workingSetMB & processCount for transparent diagnostics
 * - Only compacts NeXusWeb's OWN exact PIDs (never touches other apps)
 */

const { app } = require('electron')
const os = require('os')
const { exec } = require('child_process')

let isLowRamModeActive = false
let memoryCleanupInterval = null
let autoOomWatcherInterval = null
let statesProvider = null

const memoryStats = {
  totalSystemMB: Math.round(os.totalmem() / 1024 / 1024),
  freeSystemMB: Math.round(os.freemem() / 1024 / 1024),
  appUsageMB: 0,      // Real non-duplicated Private RAM (MB)
  workingSetMB: 0,    // Raw sum of workingSetSize across processes (includes shared DLLs)
  processCount: 0,
  cleanedTotalMB: 0,
  lastCleanedAt: null,
  isLowRamMode: false,
}

function getRealAppMemory() {
  try {
    const metrics = app.getAppMetrics() || []
    let privateKB = 0
    let wsKB = 0
    for (const m of metrics) {
      wsKB += (m.memory && m.memory.workingSetSize) || 0
      // Prefer privateBytes (accurate non-shared commit); fallback to workingSetSize only if unavailable
      privateKB += (m.memory && typeof m.memory.privateBytes === 'number' && m.memory.privateBytes > 0)
        ? m.memory.privateBytes
        : ((m.memory && m.memory.workingSetSize) || 0)
    }
    return {
      privateMB: Math.round(privateKB / 1024),
      workingSetMB: Math.round(wsKB / 1024),
      processCount: metrics.length,
    }
  } catch (e) {
    const rssMB = Math.round((process.memoryUsage().rss || 0) / 1024 / 1024)
    return { privateMB: rssMB, workingSetMB: rssMB, processCount: 1 }
  }
}

function updateSystemMemory() {
  memoryStats.totalSystemMB = Math.round(os.totalmem() / 1024 / 1024)
  memoryStats.freeSystemMB = Math.round(os.freemem() / 1024 / 1024)
  const mem = getRealAppMemory()
  memoryStats.appUsageMB = mem.privateMB
  memoryStats.workingSetMB = mem.workingSetMB
  memoryStats.processCount = mem.processCount
}

function getAllStates(fallbackState) {
  if (typeof statesProvider === 'function') {
    try {
      const list = statesProvider()
      if (Array.isArray(list) && list.length > 0) return list
    } catch (e) {}
  }
  return fallbackState ? [fallbackState] : []
}

function compactOwnPidsOnWindows() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(false)
    let pids = []
    try {
      pids = (app.getAppMetrics() || [])
        .map(m => Number(m.pid))
        .filter(pid => Number.isInteger(pid) && pid > 0)
    } catch (e) {}
    if (pids.length === 0) return resolve(false)

    const pidList = pids.join(',')
    const psCmd = `Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class WinMem { [DllImport("psapi.dll")] public static extern int EmptyWorkingSet(IntPtr hProcess); }'; @(${pidList}) | ForEach-Object { try { $p = Get-Process -Id $_ -ErrorAction Stop; [WinMem]::EmptyWorkingSet($p.Handle) | Out-Null } catch {} }`
    exec(`powershell -NoProfile -NonInteractive -Command "${psCmd}"`, { windowsHide: true, timeout: 5000 }, () => resolve(true))
  })
}

async function cleanProcessMemory(stateOrProvider, isManual = true) {
  updateSystemMemory()
  const beforeWS = memoryStats.workingSetMB
  const beforePriv = memoryStats.appUsageMB

  try {
    if (global.gc) global.gc()
  } catch (e) {}

  const allStates = getAllStates(typeof stateOrProvider === 'function' ? null : stateOrProvider)
  for (const st of allStates) {
    if (!st || !st.tabs) continue
    for (const [tabId, tab] of st.tabs.entries()) {
      if (!tab || !tab.view || tab.view.webContents.isDestroyed()) continue
      const isForeground = (tabId === st.activeTabId) || (st.isSplitView && tabId === st.splitTabId)
      const isAudible = tab.isPlayingAudio || (tab.view.webContents.isCurrentlyAudible && tab.view.webContents.isCurrentlyAudible())
      if (!isForeground && !isAudible) {
        try {
          tab.view.webContents.executeJavaScript('if (typeof window.gc === "function") window.gc();').catch(() => {})
        } catch (e) {}
      }
    }
  }

  if (process.platform === 'win32' && (isManual || memoryStats.freeSystemMB < 350)) {
    await compactOwnPidsOnWindows()
  }

  await new Promise(r => setTimeout(r, 150))
  updateSystemMemory()
  const afterPriv = memoryStats.appUsageMB
  const afterWS = memoryStats.workingSetMB
  // EmptyWorkingSet trims resident working set; report whichever real delta is positive
  const freed = Math.max(0, Math.max(beforePriv - afterPriv, beforeWS - afterWS))

  memoryStats.cleanedTotalMB += freed
  memoryStats.lastCleanedAt = new Date().toISOString()

  return {
    success: true,
    beforeAppMB: beforePriv,
    freedMB: freed,
    currentAppMB: afterPriv,
    workingSetMB: afterWS,
    processCount: memoryStats.processCount,
    freeSystemMB: memoryStats.freeSystemMB,
  }
}

function setLowRamMode(enabled, stateOrProvider) {
  if (typeof stateOrProvider === 'function') statesProvider = stateOrProvider
  isLowRamModeActive = !!enabled
  memoryStats.isLowRamMode = isLowRamModeActive

  if (isLowRamModeActive) {
    if (!memoryCleanupInterval) {
      memoryCleanupInterval = setInterval(() => {
        cleanProcessMemory(null, false).catch(() => {})
      }, 90000)
    }
    cleanProcessMemory(null, false).catch(() => {})
  } else if (memoryCleanupInterval) {
    clearInterval(memoryCleanupInterval)
    memoryCleanupInterval = null
  }

  initAutoOomGuard(stateOrProvider)
  return { isLowRamMode: isLowRamModeActive }
}

function initAutoOomGuard(stateOrProvider) {
  if (typeof stateOrProvider === 'function') statesProvider = stateOrProvider
  if (autoOomWatcherInterval) return

  setTimeout(() => {
    updateSystemMemory()
    try { if (global.gc) global.gc() } catch (e) {}
  }, 5000)

  autoOomWatcherInterval = setInterval(() => {
    try {
      updateSystemMemory()
      if (memoryStats.freeSystemMB < 400) {
        cleanProcessMemory(null, false).catch(() => {})
      }
    } catch (e) {}
  }, 60000)
}

function stopMemoryOptimizer() {
  if (memoryCleanupInterval) {
    clearInterval(memoryCleanupInterval)
    memoryCleanupInterval = null
  }
  if (autoOomWatcherInterval) {
    clearInterval(autoOomWatcherInterval)
    autoOomWatcherInterval = null
  }
}

function getMemoryStats() {
  updateSystemMemory()
  return {
    ...memoryStats,
    isLowRamMode: isLowRamModeActive,
  }
}

module.exports = {
  cleanProcessMemory,
  setLowRamMode,
  getMemoryStats,
  initAutoOomGuard,
  stopMemoryOptimizer,
}
