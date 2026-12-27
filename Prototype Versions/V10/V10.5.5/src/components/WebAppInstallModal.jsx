import React, { useState, useEffect } from 'react'
import { PanelShell } from './PanelShell'
import { Download, Globe, CheckCircle2, Laptop, Monitor, Trash2, Play, ExternalLink, Sparkles } from 'lucide-react'

export default function WebAppInstallModal({ onClose, onToast, activeTabId, currentUrl = '', currentTitle = '', onNavigate }) {
  const [appName, setAppName] = useState(currentTitle || 'Web App')
  const [iconUrl, setIconUrl] = useState(null)
  const [createDesktopShortcut, setCreateDesktopShortcut] = useState(true)
  const [isInstalling, setIsInstalling] = useState(false)
  const [installedApps, setInstalledApps] = useState([])

  const loadInstalledApps = async () => {
    try {
      const list = await window.nexus?.webApps?.list?.() || []
      setInstalledApps(list)
    } catch(e) {}
  }

  useEffect(() => {
    loadInstalledApps()
    const fetchManifest = async () => {
      try {
        const res = await window.nexus?.webApps?.getManifest?.(activeTabId)
        if (res?.success) {
          if (res.title) setAppName(res.title)
          if (res.icon) setIconUrl(res.icon)
        }
      } catch(e) {}
    }
    fetchManifest()
  }, [activeTabId])

  const handleInstall = async (e) => {
    e?.preventDefault()
    if (!currentUrl) return
    setIsInstalling(true)

    try {
      const res = await window.nexus?.webApps?.install?.({
        name: appName,
        url: currentUrl,
        icon: iconUrl,
        createDesktopShortcut,
      })

      if (res?.success) {
        onToast?.(`Installed and launched "${appName}"!`, 'success')
        loadInstalledApps()
      } else {
        onToast?.(res?.error || 'Failed to install WebApp', 'error')
      }
    } catch(err) {
      onToast?.(err.message, 'error')
    } finally {
      setIsInstalling(false)
    }
  }

  const handleLaunchApp = async (appItem) => {
    try {
      const res = await window.nexus?.webApps?.launch?.(appItem.id || appItem.url)
      if (res?.success) {
        onToast?.(`Opened "${appItem.name}" in standalone window`, 'info')
      }
    } catch(e) {
      onToast?.('Error launching WebApp: ' + e.message, 'error')
    }
  }

  const handleUninstall = async (id, name) => {
    if (window.confirm(`Uninstall "${name}"?`)) {
      const res = await window.nexus?.webApps?.uninstall?.(id)
      if (res?.success) {
        onToast?.(`Uninstalled "${name}"`, 'info')
        loadInstalledApps()
      }
    }
  }

  return (
    <PanelShell
      id="panel-webapp-install"
      title="Install as WebApp (PWA)"
      icon={<Download size={15} style={{ color: 'var(--accent-primary)' }} />}
      onClose={onClose}
      defaultWidth={380}
      minWidth={320}
      maxWidth={520}
    >
      <div
        className="custom-scrollbar"
        style={{
          flex: '1 1 0%',
          minHeight: 0,
          overflowY: 'auto',
          padding: '14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        {/* Chrome-Style WebApp Hero Card */}
        <div className="glass-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Chrome-Style Standalone App
            </span>
            <span className="glass-pill" style={{ fontSize: 9.5, fontWeight: 700, color: 'var(--accent-primary)' }}>
              PWA Mode
            </span>
          </div>

          <form onSubmit={handleInstall} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: 12, padding: '12px',
              background: 'var(--bg-hover)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--glass-border)'
            }}>
              {iconUrl ? (
                <img src={iconUrl} alt="" style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'contain' }} onError={() => setIconUrl(null)} />
              ) : (
                <div style={{
                  width: 44, height: 44, borderRadius: 10, background: 'var(--accent-primary)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0a0d14', fontWeight: 800, fontSize: 18
                }}>
                  {appName.charAt(0).toUpperCase()}
                </div>
              )}

              <div style={{ flex: 1, minWidth: 0 }}>
                <input
                  type="text"
                  value={appName}
                  onChange={e => setAppName(e.target.value)}
                  placeholder="App Name"
                  required
                  style={{
                    width: '100%', background: 'transparent', border: 'none', outline: 'none',
                    fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)'
                  }}
                />
                <div style={{ fontSize: 10.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {currentUrl || 'No page URL'}
                </div>
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={createDesktopShortcut}
                onChange={e => setCreateDesktopShortcut(e.target.checked)}
                style={{ accentColor: 'var(--accent-primary)' }}
              />
              <span>Create Windows Desktop shortcut</span>
            </label>

            <button
              type="submit"
              disabled={isInstalling || !currentUrl || currentUrl === 'nexusweb://home'}
              className="glass-btn-primary"
              style={{
                padding: '9px 14px', fontSize: 12, fontWeight: 700,
                justifyContent: 'center', gap: 7, marginTop: 4,
                opacity: (!currentUrl || currentUrl === 'nexusweb://home') ? 0.5 : 1
              }}
            >
              <Download size={14} />
              <span>{isInstalling ? 'Installing & Launching…' : 'Install & Launch WebApp'}</span>
            </button>
          </form>
        </div>

        {/* Installed WebApps List */}
        <div className="glass-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Installed WebApps ({installedApps.length})
            </span>
          </div>

          {installedApps.length === 0 ? (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', padding: '12px 0' }}>
              No installed WebApps yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {installedApps.map(appItem => (
                <div
                  key={appItem.id}
                  className="glass-card"
                  style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden', flex: 1 }}>
                    {appItem.icon ? (
                      <img src={appItem.icon} alt="" style={{ width: 28, height: 28, borderRadius: 6, objectFit: 'contain' }} onError={(e) => { e.currentTarget.style.display = 'none' }} />
                    ) : (
                      <div style={{
                        width: 28, height: 28, borderRadius: 6, background: 'var(--bg-hover)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: 'var(--accent-primary)'
                      }}>
                        {appItem.name?.charAt(0).toUpperCase() || 'A'}
                      </div>
                    )}
                    <div style={{ overflow: 'hidden', flex: 1 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', textOverflow: 'ellipsis', whiteSpace: 'nowrap', overflow: 'hidden' }}>
                        {appItem.name}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', textOverflow: 'ellipsis', whiteSpace: 'nowrap', overflow: 'hidden' }}>
                        {appItem.url}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <button
                      onClick={() => handleLaunchApp(appItem)}
                      className="glass-btn"
                      style={{ padding: '4px 8px', fontSize: 10.5, gap: 4 }}
                      title="Open in dedicated WebApp window"
                    >
                      <ExternalLink size={11} />
                      <span>Open</span>
                    </button>
                    <button
                      onClick={() => handleUninstall(appItem.id, appItem.name)}
                      className="glass-btn-icon"
                      style={{ width: 24, height: 24, color: 'var(--red)' }}
                      title="Uninstall"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </PanelShell>
  )
}
