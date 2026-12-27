const { contextBridge, ipcRenderer } = require('electron')

// Isolated preload bridge for Chrome extension popups.
// Keeps PROXY_BRIDGE_SECRET strictly inside the Electron main process.
contextBridge.exposeInMainWorld('__nexusExtProxy', {
  set: (value) => ipcRenderer.invoke('ext-popup-proxy-set', value),
  get: () => ipcRenderer.invoke('ext-popup-proxy-get'),
  clear: () => ipcRenderer.invoke('ext-popup-proxy-clear'),
})
