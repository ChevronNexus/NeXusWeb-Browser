/**
 * terminalManager.js - NeXusWeb V10.5.5
 * Multi-Session Node-PTY Terminal Engine
 * - Respects user-configured settings.terminalShell
 * - Defaults cleanly to PowerShell on Windows (not cmd.exe via COMSPEC)
 */

let pty = null
try {
  pty = require('node-pty')
} catch (err) {
  console.warn('[NeXusWeb] node-pty not available. Built-in terminal disabled:', err.message)
}

const fs = require('fs')
const { getSettings } = require('./storage')

const terminals = new Map()

function resolveShell() {
  try {
    const configured = (getSettings().terminalShell || '').trim()
    if (configured) {
      const lower = configured.toLowerCase()
      if (['powershell', 'powershell.exe', 'pwsh', 'pwsh.exe', 'cmd', 'cmd.exe', 'bash', 'zsh', 'sh'].includes(lower) || fs.existsSync(configured)) {
        return configured
      }
    }
  } catch (e) {}

  if (process.platform === 'win32') {
    const sysPs = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
    if (fs.existsSync(sysPs)) return sysPs
    return process.env.COMSPEC || 'cmd.exe'
  }
  return process.env.SHELL || '/bin/bash'
}

function createTerminal(id, cols = 80, rows = 24, onData) {
  if (!pty) {
    if (onData) onData(`\r\n\x1b[33m[NeXusWeb] Native terminal backend (node-pty) is not bundled or failed to load in this build.\x1b[0m\r\n`)
    return { success: false, error: 'node-pty not available' }
  }

  destroyTerminal(id)

  const shell = resolveShell()
  const lower = shell.toLowerCase()
  const shellArgs = (process.platform === 'win32' && (lower.includes('powershell') || lower.includes('pwsh')))
    ? ['-NoLogo']
    : []

  try {
    const ptyProcess = pty.spawn(shell, shellArgs, {
      name: 'xterm-256color',
      cols: Math.max(cols || 80, 20),
      rows: Math.max(rows || 24, 5),
      cwd: process.env.HOME || process.env.USERPROFILE || process.cwd(),
      env: process.env,
    })

    ptyProcess.onData((data) => {
      if (onData) onData(data)
    })

    ptyProcess.onExit(() => {
      terminals.delete(id)
    })

    terminals.set(id, ptyProcess)
    return { success: true, id, shell }
  } catch (err) {
    console.error(`[NeXusWeb] Failed to spawn terminal ${id}:`, err)
    return { success: false, error: err.message }
  }
}

function writeToTerminal(id, data) {
  const ptyProcess = terminals.get(id)
  if (ptyProcess) {
    try {
      ptyProcess.write(data)
      return { success: true }
    } catch (e) {
      return { success: false, error: e.message }
    }
  }
  return { success: false, error: 'Terminal not found' }
}

function resizeTerminal(id, cols, rows) {
  const ptyProcess = terminals.get(id)
  if (ptyProcess && cols > 0 && rows > 0) {
    try {
      ptyProcess.resize(cols, rows)
      return { success: true }
    } catch (e) {
      return { success: false, error: e.message }
    }
  }
  return { success: false }
}

function destroyTerminal(id) {
  const ptyProcess = terminals.get(id)
  if (ptyProcess) {
    try { ptyProcess.kill() } catch (e) {}
    terminals.delete(id)
  }
  return { success: true }
}

function destroyAllTerminals() {
  for (const id of Array.from(terminals.keys())) {
    destroyTerminal(id)
  }
}

module.exports = {
  createTerminal,
  writeToTerminal,
  resizeTerminal,
  destroyTerminal,
  destroyAllTerminals,
}
