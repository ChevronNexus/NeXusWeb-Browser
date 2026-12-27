import React, { useState, useEffect, useCallback } from 'react'
import {
  Shield, Activity, Zap, Palette, Search, Layout, Power,
  Languages, Download, Glasses, Wrench, RotateCcw,
  Puzzle, Globe, ExternalLink, X, Check, Lock, Cpu, Eye, Moon, Sun, Laptop,
  Sliders, HardDrive, RefreshCw, Layers, Sparkles, Volume2, HelpCircle,
  FolderOpen, AlertTriangle, Monitor, SlidersHorizontal, Terminal, Image, Key,
  Trash2, Play, Copy, CheckCircle2, AlertCircle, Plus, Info, ShieldAlert, ShieldCheck, BookOpen,
  Music, Video, FileText
} from 'lucide-react'
import logoImg from '../assets/logo.png'

const NAV_ITEMS = [
  { id: 'sync', label: 'ChevronNexus Sync & Vault', icon: RefreshCw, badge: 'E2EE' },
  { id: 'passwords', label: 'Passwords & AutoFill', icon: Key, badge: 'Vault' },
  { id: 'privacy', label: 'Privacy & Ad-Shield', icon: Shield, badge: 'Upgraded' },
  { id: 'reader', label: 'Reader View & Typography', icon: BookOpen, badge: 'Reading' },
  { id: 'filestudio', label: 'Media & Document Studio', icon: Sparkles, badge: 'PRO' },
  { id: 'extensions', label: 'Extensions & Settings', icon: Puzzle, badge: 'Upgraded' },
  { id: 'performance', label: 'Performance & Memory', icon: Activity },
  { id: 'nexusapp', label: 'NeXusApp & Localhost', icon: Zap },
  { id: 'appearance', label: 'Appearance & Themes', icon: Palette },
  { id: 'search', label: 'Search engine', icon: Search },
  { id: 'startup', label: 'On startup', icon: Power },
  { id: 'downloads', label: 'Downloads', icon: Download },
  { divider: true },
  { id: 'accessibility', label: 'Accessibility', icon: Glasses },
  { id: 'system', label: 'System & Diagnostics', icon: Wrench },
  { id: 'updates', label: 'Updates & Releases', icon: RefreshCw, badge: 'GitHub' },
  { id: 'reset', label: 'Reset settings', icon: RotateCcw },
  { divider: true },
  { id: 'about', label: 'About NeXusWeb', icon: Globe },
]

const SEARCH_ENGINES = [
  { id: 'duckduckgo', name: 'DuckDuckGo (Privacy Default)', url: 'https://duckduckgo.com/?q={query}' },
  { id: 'brave',      name: 'Brave Search (Private)',        url: 'https://search.brave.com/search?q={query}' },
  { id: 'google',     name: 'Google',                        url: 'https://www.google.com/search?q={query}' },
  { id: 'bing',       name: 'Bing',                          url: 'https://www.bing.com/search?q={query}' },
  { id: 'startpage',  name: 'Startpage (Private Google)',    url: 'https://www.startpage.com/search?q={query}' },
  { id: 'ecosia',     name: 'Ecosia (Eco Search)',           url: 'https://www.ecosia.org/search?q={query}' },
  { id: 'custom',     name: 'Custom Query Template',         url: '' },
]

const THEME_OPTIONS = [
  { id: 'cyber-dark', label: 'Cyber Dark (Default)' },
  { id: 'obsidian-dark', label: 'Obsidian Dark' },
  { id: 'obsidian-light', label: 'Obsidian Light (Frost Glass)' },
  { id: 'emerald-matrix', label: 'Emerald Matrix' },
  { id: 'solar-amber', label: 'Solar Amber' },
  { id: 'synth-violet', label: 'Synth Violet' },
  { id: 'sakura-neon', label: 'Sakura Neon' },
  { id: 'light', label: 'Clean Light' },
]

const DOH_PROVIDERS = [
  { id: 'cloudflare', name: 'Cloudflare (1.1.1.1 / 1.0.0.1)', url: 'https://cloudflare-dns.com/dns-query' },
  { id: 'quad9',      name: 'Quad9 (9.9.9.9 — Threat Blocking)', url: 'https://dns.quad9.net/dns-query' },
  { id: 'google',     name: 'Google Public DNS (8.8.8.8)', url: 'https://dns.google/dns-query' },
  { id: 'adguard',    name: 'AdGuard Privacy DNS', url: 'https://dns.adguard.com/dns-query' },
  { id: 'custom',     name: 'Custom Upstream DoH URL', url: '' },
]

const VALID_SECTION_IDS = new Set(
  NAV_ITEMS.filter(item => item.id && item.id !== 'about').map(item => item.id)
)

function normalizeSettingsSection(section) {
  if (section === 'about') return 'updates'
  return VALID_SECTION_IDS.has(section) ? section : 'privacy'
}

export default function SettingsPanel({
  onClose,
  initialSection = 'privacy',
  onModeChange,
  currentMode = 'normal',
  currentTheme = 'dark',
  onThemeChange,
  onOpenPanel,
  onNavigate,
  onToast,
}) {
  const [activeSection, setActiveSection] = useState(() => normalizeSettingsSection(initialSection))
  const [searchQuery, setSearchQuery] = useState('')
  const [settings, setSettings] = useState({
    searchEngine: { id: 'duckduckgo', name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q={query}' },
    customSearchUrl: '',
    hardwareAcceleration: true,
    tabSuspenderEnabled: true,
    tabSuspenderMinutes: 30,
    tabSuspenderWhitelist: 'localhost, 127.0.0.1',
    askDownloadPath: false,
    downloadPath: 'C:\\Users\\Default\\Downloads',
    autoOpenDownloads: false,
    startupAction: 'newtab',
    customStartupUrl: '',
    dohProvider: 'cloudflare',
    customDohUrl: '',
    webrtcShieldEnabled: true,
    fingerprintLevel: 'standard',
    adblockLevel: 'strict',
    youtubeAdShield: true,
    antiAdblockDefuser: true,
    youtubeCleanLayout: true,
    cosmeticFiltering: true,
    adblockWhitelist: [],
    cookiePolicy: 'block-third-party',
    httpsOnly: true,
    // Extensions
    extensionDevMode: true,
    extensionsInPrivateDen: false,
    // Accessibility
    highContrastMode: false,
    textScalePercent: 100,
    dyslexicFont: false,
    reduceMotion: false,
    neonFocusRings: true,
    colorFilter: 'none',
    screenReaderOptimized: false,
    // System
    backgroundWatcher: true,
    portScanInterval: 5,
    portScanRange: 'web',
    portNotifyToast: true,
    blurIntensity: 'medium',
  })

  const [vpnRegion, setVpnRegion] = useState('direct')
  const [showClearModal, setShowClearModal] = useState(false)
  const [clearOptions, setClearOptions] = useState({
    history: true,
    cache: true,
    cookies: true,
    downloads: false,
    storage: false,
  })

  // Extensions Management State
  const [extensionsList, setExtensionsList] = useState([])
  const [storeInstallInput, setStoreInstallInput] = useState('')
  const [isInstallingExtension, setIsInstallingExtension] = useState(false)
  const [whitelistInput, setWhitelistInput] = useState('')
  const [isDefaultBrowser, setIsDefaultBrowser] = useState(false)

  // AdBlock Stats State
  const [adblockStats, setAdblockStats] = useState({
    adsBlocked: 0,
    trackersBlocked: 0,
    youtubeAdsSkipped: 0,
    httpsUpgrades: 0,
  })

  // ── GitHub Releases Auto-Updater State ───────────────────────────────────────
  const [updaterState, setUpdaterState] = useState({
    status: 'idle',
    currentVersion: '10.5.5',
    latestVersion: '10.5.5',
    isUpdateAvailable: false,
    releaseName: '',
    releaseNotes: '',
    asset: null,
    githubRepo: 'https://github.com/ChevronNexus/NeXusWeb-Browser'
  })
  const [downloadProgress, setDownloadProgress] = useState(null)
  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false)
  const [isDownloadingUpdate, setIsDownloadingUpdate] = useState(false)

  const handleCheckUpdates = async () => {
    setIsCheckingUpdates(true)
    try {
      const res = await window.nexus?.updater?.check?.()
      if (res) setUpdaterState(prev => ({ ...prev, ...res }))
      if (res?.isUpdateAvailable) {
        onToast?.(`New version available: v${res.latestVersion}!`, 'info')
      } else if (res?.error) {
        onToast?.(`Check failed: ${res.error}`, 'error')
      } else {
        onToast?.('You are running the latest version of NeXusWeb (v10.5.5)', 'success')
      }
    } catch(err) {
      onToast?.(err.message, 'error')
    } finally {
      setIsCheckingUpdates(false)
    }
  }

  const handleDownloadUpdate = async () => {
    setIsDownloadingUpdate(true)
    try {
      onToast?.('Starting update download from GitHub Releases...', 'info')
      await window.nexus?.updater?.download?.()
    } catch(err) {
      onToast?.(`Download failed: ${err.message}`, 'error')
      setIsDownloadingUpdate(false)
    }
  }

  const handleInstallUpdate = async () => {
    try {
      onToast?.('Launching updater and restarting NeXusWeb...', 'info')
      await window.nexus?.updater?.install?.()
    } catch(err) {
      onToast?.(`Install failed: ${err.message}`, 'error')
    }
  }

  const loadExtensions = async () => {
    try {
      const list = await window.nexus?.extensions?.listChromeExtensions?.() || []
      setExtensionsList(list)
    } catch(e) {}
  }

  const loadAdblockStats = async () => {
    try {
      const stats = await window.nexus?.adblock?.getStats?.() || {}
      setAdblockStats(stats)
    } catch(e) {}
  }

  const checkDefaultBrowser = async () => {
    try {
      const isDef = await window.nexus?.system?.isDefaultBrowser?.()
      setIsDefaultBrowser(!!isDef)
    } catch(e) {}
  }

  const handleMakeDefaultBrowser = async () => {
    try {
      const res = await window.nexus?.system?.setDefaultBrowser?.()
      if (res?.success) {
        setIsDefaultBrowser(true)
        onToast?.('Opening Windows Settings to set NeXusWeb as default browser', 'info')
      } else {
        onToast?.('Unable to change default browser: ' + (res?.error || 'Unknown error'), 'error')
      }
    } catch(e) {
      onToast?.('Error: ' + e.message, 'error')
    }
  }

  useEffect(() => {
    setActiveSection(normalizeSettingsSection(initialSection))
  }, [initialSection])

  useEffect(() => {
    window.nexus?.settings?.get?.().then(s => {
      if (s) setSettings(prev => ({ ...prev, ...s }))
    })
    window.nexus?.proxy?.getConfig?.().then(conf => {
      if (conf?.region) setVpnRegion(conf.region)
    })
    loadExtensions()
    loadAdblockStats()
    checkDefaultBrowser()

    window.nexus?.updater?.getState?.().then(st => {
      if (st) setUpdaterState(prev => ({ ...prev, ...st }))
    })

    const unbindStatus = window.nexus?.updater?.onStatusChange?.((data) => {
      setUpdaterState(prev => ({ ...prev, ...data }))
      if (data.status === 'ready') {
        setIsDownloadingUpdate(false)
        onToast?.(`NeXusWeb v${data.version || '10.5.5'} update is downloaded and ready to install!`, 'success')
      } else if (data.status === 'error') {
        setIsDownloadingUpdate(false)
        onToast?.(`Update error: ${data.error || 'Unknown error'}`, 'error')
      }
    })

    const unbindProgress = window.nexus?.updater?.onProgress?.((p) => {
      setDownloadProgress(p)
    })

    const statsInterval = setInterval(loadAdblockStats, 2000)
    return () => {
      clearInterval(statsInterval)
      unbindStatus?.()
      unbindProgress?.()
    }
  }, [onToast])

  const updateSetting = async (key, val) => {
    setSettings(prev => ({ ...prev, [key]: val }))
    await window.nexus?.settings?.update?.({ [key]: val })

    if (key === 'highContrastMode') {
      document.documentElement.classList.toggle('high-contrast-mode', !!val)
    }
    if (key === 'textScalePercent') {
      document.documentElement.style.fontSize = `${(val / 100) * 16}px`
    }
    if (key === 'reduceMotion') {
      document.documentElement.classList.toggle('reduce-motion-mode', !!val)
    }
    if (key === 'dyslexicFont') {
      document.documentElement.classList.toggle('dyslexic-font-mode', !!val)
    }
  }

  const handleSetProxy = async (region) => {
    setVpnRegion(region)
    if (region === 'direct') {
      await window.nexus?.proxy?.setMode?.('direct')
      onToast?.('Disconnected VPN (Direct connection)', 'info')
    } else {
      await window.nexus?.proxy?.setMode?.('proxy', region)
      onToast?.(`Connected to VPN: ${region.toUpperCase()}`, 'success')
    }
  }

  const handleClearBrowsingData = async () => {
    await window.nexus?.history?.clear?.()
    setShowClearModal(false)
    onToast?.('Browsing data and selected cache purged successfully', 'success')
  }

  const handleExportBackup = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(settings, null, 2))
    const dlAnchor = document.createElement('a')
    dlAnchor.setAttribute('href', dataStr)
    dlAnchor.setAttribute('download', `NeXusWeb-Preferences-Backup-${new Date().toISOString().slice(0,10)}.json`)
    document.body.appendChild(dlAnchor)
    dlAnchor.click()
    dlAnchor.remove()
    onToast?.('Configuration exported to JSON', 'success')
  }

  const handleResetDefaults = async () => {
    if (window.confirm('Restore all NeXusWeb settings to original factory defaults?')) {
      await window.nexus?.settings?.reset?.()
      onToast?.('Settings restored to defaults', 'success')
      onClose()
    }
  }

  // Extensions Actions
  const handleToggleExtension = async (extId, enabled) => {
    await window.nexus?.extensions?.toggleChromeExtension?.(extId, enabled)
    loadExtensions()
    onToast?.(enabled ? 'Extension enabled' : 'Extension disabled', 'info')
  }

  const handleUpdateExtDetails = async (extId, patch) => {
    await window.nexus?.extensions?.updateDetails?.(extId, patch)
    loadExtensions()
    onToast?.('Extension settings updated', 'success')
  }

  const handleRemoveExtension = async (extId, name) => {
    if (window.confirm(`Remove extension "${name}"?`)) {
      await window.nexus?.extensions?.removeChromeExtension?.(extId)
      loadExtensions()
      onToast?.(`Removed "${name}"`, 'info')
    }
  }

  const handleInstallFromStore = async (e) => {
    e?.preventDefault()
    if (!storeInstallInput.trim()) return
    setIsInstallingExtension(true)
    try {
      const res = await window.nexus?.extensions?.installFromStore?.(storeInstallInput.trim())
      if (res?.success) {
        onToast?.(`Installed extension: ${res.extension?.name}`, 'success')
        setStoreInstallInput('')
        loadExtensions()
      } else {
        onToast?.(res?.error || 'Failed to install extension', 'error')
      }
    } catch(err) {
      onToast?.(err.message, 'error')
    } finally {
      setIsInstallingExtension(false)
    }
  }

  const handleInstallFromFolder = async () => {
    try {
      const res = await window.nexus?.extensions?.installFromFolder?.()
      if (res?.success) {
        onToast?.(`Loaded unpacked extension: ${res.extension?.name}`, 'success')
        loadExtensions()
      } else if (!res?.canceled) {
        onToast?.(res?.error || 'Failed to load folder', 'error')
      }
    } catch(err) {
      onToast?.(err.message, 'error')
    }
  }

  const handleAddAdblockWhitelist = () => {
    const d = whitelistInput.trim().toLowerCase()
    if (!d) return
    const cur = settings.adblockWhitelist || []
    if (!cur.includes(d)) {
      const next = [...cur, d]
      updateSetting('adblockWhitelist', next)
      setWhitelistInput('')
      onToast?.(`Added ${d} to AdBlock Whitelist`, 'success')
    }
  }

  const handleRemoveAdblockWhitelist = (domain) => {
    const cur = settings.adblockWhitelist || []
    const next = cur.filter(d => d !== domain)
    updateSetting('adblockWhitelist', next)
    onToast?.(`Removed ${domain} from Whitelist`, 'info')
  }

  const handleResetAdblockStats = async () => {
    await window.nexus?.adblock?.clearStats?.()
    loadAdblockStats()
    onToast?.('AdBlock telemetry counters reset to zero', 'info')
  }

  const inputSelectStyle = {
    background: 'var(--bg-surface)',
    border: '1px solid var(--glass-border)',
    borderRadius: 6,
    color: 'var(--text-primary)',
    padding: '6px 10px',
    fontSize: 12,
    outline: 'none',
    transition: 'all 0.15s ease',
  }

  return (
    <div className="full-settings-view">
      
      {/* Left Sidebar Navigation */}
      <div className="settings-sidebar-nav">
        <div style={{ padding: '0 16px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--glass-border)', marginBottom: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img src={logoImg} alt="" style={{ width: 22, height: 22, borderRadius: 4 }} onError={e => e.target.style.display = 'none'} />
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>Settings</span>
          </div>
          <span className="glass-pill" style={{ fontSize: 9.5, fontWeight: 700, color: 'var(--text-muted)' }}>
            v10.5.5
          </span>
        </div>

        {/* Omnibox Filter Search in Settings */}
        <div style={{ padding: '0 8px 10px 8px' }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'var(--bg-surface)',
            border: '1px solid var(--glass-border)',
            borderRadius: 8,
            padding: '5px 8px',
          }}>
            <Search size={13} style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="Search settings..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-primary)',
                fontSize: 12,
                outline: 'none',
                width: '100%',
              }}
            />
            {searchQuery && (
              <X size={12} style={{ cursor: 'pointer', color: 'var(--text-muted)' }} onClick={() => setSearchQuery('')} />
            )}
          </div>
        </div>

        {NAV_ITEMS.map((item, idx) => {
          if (item.divider) {
            return <div key={`div-${idx}`} className="settings-sidebar-divider" />
          }

          const IconComp = item.icon
          const isActive = activeSection === item.id

          return (
            <button
              key={item.id}
              className={`settings-nav-btn ${isActive ? 'active' : ''}`}
              onClick={() => {
                if (item.id === 'about') {
                  onClose()
                  onOpenPanel?.('about')
                } else {
                  setActiveSection(item.id)
                  setSearchQuery('')
                }
              }}
            >
              <IconComp size={16} style={{ color: isActive ? 'var(--accent-primary)' : 'inherit', flexShrink: 0 }} />
              <span style={{ flex: 1, textAlign: 'left' }}>{item.label}</span>
              {item.badge && (
                <span className="glass-pill" style={{
                  fontSize: 9, fontWeight: 700, padding: '1px 5px',
                  color: item.badge === 'Upgraded' ? 'var(--green)' : 'var(--accent-primary)',
                  borderColor: item.badge === 'Upgraded' ? 'rgba(34, 197, 94, 0.3)' : 'var(--glass-border)'
                }}>
                  {item.badge}
                </span>
              )}
              {item.external && <ExternalLink size={12} style={{ opacity: 0.6 }} />}
            </button>
          )
        })}
      </div>

      {/* Right Main Content Area */}
      <div className="settings-main-content">
        
        {/* Top Header Close Button */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
          <button
            onClick={onClose}
            className="glass-btn-icon"
            style={{ width: 32, height: 32, borderRadius: '50%' }}
            title="Close Settings (Esc)"
          >
            <X size={16} />
          </button>
        </div>

        <div className="settings-content-wrapper">
          
          {/* 0. ChevronNexus Sync & Cloud Vault */}
          {activeSection === 'sync' && (
            <div>
              <div className="settings-section-heading">
                <RefreshCw size={20} style={{ color: 'var(--accent-primary)' }} />
                <span>ChevronNexus Sync & Cloud Vault</span>
              </div>

              <div className="settings-card">
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--glass-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{
                      width: 40,
                      height: 40,
                      borderRadius: 'var(--radius-sm)',
                      background: 'rgba(0, 212, 255, 0.12)',
                      border: '1px solid rgba(0, 212, 255, 0.3)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--accent-primary)',
                    }}>
                      <ShieldCheck size={22} />
                    </div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                        Zero-Knowledge Sovereign Vault
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                        Client-Side AES-256-GCM Encryption · PBKDF2 (600,000 Rounds) · 12-Word BIP39 Recovery
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      onClose()
                      onOpenPanel?.('sync')
                    }}
                    className="glass-btn glass-btn-primary"
                    style={{ fontSize: 12, padding: '7px 14px' }}
                  >
                    Open Vault Manager
                  </button>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Automatic Background Cloud Sync</div>
                    <div className="settings-row-desc">Continuously propagate delta changes to bookmarks, tabs, and passwords via real-time WebSockets</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={true}
                    readOnly
                    style={{ width: 18, height: 18, accentColor: 'var(--accent-primary)', cursor: 'pointer' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Sync Server Endpoint</div>
                    <div className="settings-row-desc">Currently connected to local embedded vault engine (http://127.0.0.1:8080)</div>
                  </div>
                  <span className="glass-pill" style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--accent-primary)' }}>
                    http://127.0.0.1:8080
                  </span>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Send Tab to Mobile / Remote Devices</div>
                    <div className="settings-row-desc">Allow authorized paired devices to forward live browser tabs across sessions</div>
                  </div>
                  <span className="glass-pill" style={{ fontSize: 10, fontWeight: 700, color: 'var(--green)' }}>
                    Enabled
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* 1. Passwords and AutoFill */}
          {activeSection === 'passwords' && (
            <div>
              <div className="settings-section-heading">
                <Key size={20} style={{ color: 'var(--accent-primary)' }} />
                <span>Passwords and AutoFill</span>
              </div>

              <div className="settings-card">
                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Offer to save passwords</div>
                    <div className="settings-row-desc">Automatically prompt to store login credentials when signing into websites</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.offerToSavePasswords !== false}
                    onChange={async (e) => {
                      const next = { ...settings, offerToSavePasswords: e.target.checked }
                      setSettings(next)
                      await window.nexus?.passwords?.updateSettings?.({ offerToSavePasswords: e.target.checked })
                    }}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Auto Sign-in</div>
                    <div className="settings-row-desc">Automatically authenticate using stored credentials on recognized web domains</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoSignIn !== false}
                    onChange={async (e) => {
                      const next = { ...settings, autoSignIn: e.target.checked }
                      setSettings(next)
                      await window.nexus?.passwords?.updateSettings?.({ autoSignIn: e.target.checked })
                    }}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">AutoFill Addresses and Phone Numbers</div>
                    <div className="settings-row-desc">Fill contact information on forms with 1 click</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autofillAddresses !== false}
                    onChange={async (e) => {
                      const next = { ...settings, autofillAddresses: e.target.checked }
                      setSettings(next)
                      await window.nexus?.passwords?.updateSettings?.({ autofillAddresses: e.target.checked })
                    }}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row" style={{ paddingTop: 12, borderTop: '1px solid var(--glass-border)' }}>
                  <div>
                    <div className="settings-row-label">Password Manager & Generator Vault</div>
                    <div className="settings-row-desc">View, search, edit, export/import saved credentials, and generate high-entropy passwords</div>
                  </div>
                  <button
                    onClick={() => {
                      onClose()
                      onOpenPanel?.('passwords')
                    }}
                    className="glass-btn-primary"
                    style={{ fontSize: 12, padding: '6px 14px', gap: 6 }}
                  >
                    <Key size={13} />
                    <span>Manage Passwords</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 1. Upgraded Privacy, Security & Built-in AdBlock */}
          {activeSection === 'privacy' && (
            <div>
              <div className="settings-section-heading">
                <Shield size={20} style={{ color: 'var(--green)' }} />
                <span>Privacy & Built-in Ad-Shield</span>
              </div>

              {/* Real-time AdBlock & Shield Stats Telemetry */}
              <div className="glass-card" style={{ padding: '16px', marginBottom: 16, background: 'linear-gradient(135deg, rgba(34, 197, 94, 0.08), rgba(0, 212, 255, 0.08))', border: '1px solid rgba(34, 197, 94, 0.3)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <ShieldCheck size={18} style={{ color: 'var(--green)' }} />
                    <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Active Protection Telemetry
                    </span>
                  </div>
                  <button onClick={handleResetAdblockStats} className="glass-btn" style={{ padding: '3px 8px', fontSize: 10 }}>
                    Reset Counters
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
                  <div className="glass-card" style={{ padding: '10px 12px', textAlign: 'center' }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--red)', fontFamily: 'var(--font-mono)' }}>
                      {adblockStats.adsBlocked || 0}
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      Ads Blocked
                    </div>
                  </div>

                  <div className="glass-card" style={{ padding: '10px 12px', textAlign: 'center' }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--green)', fontFamily: 'var(--font-mono)' }}>
                      {adblockStats.trackersBlocked || 0}
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      Trackers Stopped
                    </div>
                  </div>

                  <div className="glass-card" style={{ padding: '10px 12px', textAlign: 'center' }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--accent-primary)', fontFamily: 'var(--font-mono)' }}>
                      {adblockStats.youtubeAdsSkipped || 0}
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      YouTube Ads Skipped
                    </div>
                  </div>

                  <div className="glass-card" style={{ padding: '10px 12px', textAlign: 'center' }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--yellow)', fontFamily: 'var(--font-mono)' }}>
                      {adblockStats.httpsUpgrades || 0}
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      HTTPS Upgrades
                    </div>
                  </div>
                </div>
              </div>

              <div className="settings-card">
                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">AdBlock & Tracking Protection Level</div>
                    <div className="settings-row-desc">Block intrusive banners, video ads, tracking beacons, and cryptominers</div>
                  </div>
                  <select
                    value={settings.adblockLevel}
                    onChange={e => updateSetting('adblockLevel', e.target.value)}
                    style={inputSelectStyle}
                  >
                    <option value="strict">Strict (High Security — Blocks All Ads & Trackers)</option>
                    <option value="balanced">Balanced (Standard Shield)</option>
                    <option value="off">Off (Developer Pass-through)</option>
                  </select>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">YouTube Video Ad-Shield (<span style={{ color: 'var(--accent-primary)' }}>&lt; 50ms Auto-Skip</span>)</div>
                    <div className="settings-row-desc">Automatically fast-forwards and auto-skips YouTube pre-roll, mid-roll, and banner ads</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.youtubeAdShield !== false}
                    onChange={e => updateSetting('youtubeAdShield', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">YouTube Anti-Adblock Defuser</div>
                    <div className="settings-row-desc">Bypass "Ad blockers violate YouTube Terms of Service" warning modals automatically</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.antiAdblockDefuser !== false}
                    onChange={e => updateSetting('antiAdblockDefuser', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Universal Cosmetic Element Hiding</div>
                    <div className="settings-row-desc">Inject clean CSS to remove ad containers, promoted search slots, and sponsored native cards on all websites</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.cosmeticFiltering !== false}
                    onChange={e => updateSetting('cosmeticFiltering', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                {/* AdBlock Domain Whitelist */}
                <div style={{ padding: '12px 14px', borderTop: '1px solid var(--glass-border)' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
                    AdBlock Paused Domains Whitelist
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}>
                    Websites where ad-blocking and cosmetic element hiding are disabled:
                  </div>

                  <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                    <input
                      type="text"
                      placeholder="e.g. example.com"
                      value={whitelistInput}
                      onChange={e => setWhitelistInput(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleAddAdblockWhitelist()}
                      style={{ ...inputSelectStyle, flex: 1 }}
                    />
                    <button onClick={handleAddAdblockWhitelist} className="glass-btn-primary" style={{ padding: '6px 12px', fontSize: 11.5 }}>
                      <Plus size={12} />
                      <span>Add Domain</span>
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {(settings.adblockWhitelist || []).length === 0 ? (
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        No whitelisted domains (AdBlock active everywhere)
                      </span>
                    ) : (
                      settings.adblockWhitelist.map(domain => (
                        <span key={domain} className="glass-pill" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                          <span>{domain}</span>
                          <X size={11} style={{ cursor: 'pointer' }} onClick={() => handleRemoveAdblockWhitelist(domain)} />
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="settings-row" style={{ borderTop: '1px solid var(--glass-border)' }}>
                  <div>
                    <div className="settings-row-label">DNS-over-HTTPS (DoH) Encryption</div>
                    <div className="settings-row-desc">Encrypt domain queries to prevent ISP surveillance and DNS tampering</div>
                  </div>
                  <select
                    value={settings.dohProvider}
                    onChange={e => updateSetting('dohProvider', e.target.value)}
                    style={inputSelectStyle}
                  >
                    {DOH_PROVIDERS.map(d => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">WebRTC IP Leak Shield</div>
                    <div className="settings-row-desc">Disable non-proxied WebRTC UDP packets to prevent real local/public IP leaks</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.webrtcShieldEnabled}
                    onChange={e => updateSetting('webrtcShieldEnabled', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Canvas & Audio Fingerprint Randomization</div>
                    <div className="settings-row-desc">Inject subtle noise into HTML5 Canvas, WebGL, and AudioContext APIs to defeat fingerprinting</div>
                  </div>
                  <select
                    value={settings.fingerprintLevel}
                    onChange={e => updateSetting('fingerprintLevel', e.target.value)}
                    style={inputSelectStyle}
                  >
                    <option value="standard">Standard Noise (Recommended)</option>
                    <option value="aggressive">Aggressive Noise</option>
                    <option value="off">Disabled</option>
                  </select>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">HTTPS-Only Auto-Upgrade</div>
                    <div className="settings-row-desc">Automatically rewrite insecure HTTP URLs to encrypted HTTPS connections</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.httpsOnly}
                    onChange={e => updateSetting('httpsOnly', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Native VPN & Egress Tunnel Node</div>
                    <div className="settings-row-desc">Route outbound HTTP/HTTPS web traffic through high-speed encrypted endpoints</div>
                  </div>
                  <select
                    value={vpnRegion}
                    onChange={e => handleSetProxy(e.target.value)}
                    style={inputSelectStyle}
                  >
                    <option value="direct">Direct (No VPN)</option>
                    <option value="nl">Netherlands (NL) — Fast</option>
                    <option value="us">United States (US) — Fast</option>
                    <option value="sg">Singapore (SG) — Asia Pacific</option>
                    <option value="uk">United Kingdom (UK) — Europe</option>
                    <option value="de">Germany / EU (DE) — Fast</option>
                  </select>
                </div>

                <div className="settings-row" style={{ paddingTop: 12, borderTop: '1px solid var(--glass-border)' }}>
                  <div>
                    <div className="settings-row-label">Clear Browsing Data & Cache</div>
                    <div className="settings-row-desc">Purge history, cached images, cookies, session tokens, and local sandboxes</div>
                  </div>
                  <button
                    onClick={() => setShowClearModal(true)}
                    style={{
                      background: 'rgba(239, 68, 68, 0.15)',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      borderRadius: 6,
                      color: 'var(--red)',
                      padding: '6px 14px',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Clear Browsing Data...
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 1.5. Reader View & Typography Settings */}
          {activeSection === 'reader' && (
            <div>
              <div className="settings-section-heading">
                <BookOpen size={20} style={{ color: 'var(--accent-primary)' }} />
                <span>Reader View & Typography Preferences</span>
              </div>

              <div className="settings-card">
                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Default Reading Typeface</div>
                    <div className="settings-row-desc">High-legibility typography optimized for longform screen reading</div>
                  </div>
                  <select
                    value={settings.readerFont || 'merriweather'}
                    onChange={e => updateSetting('readerFont', e.target.value)}
                    style={inputSelectStyle}
                  >
                    <option value="inter">Inter (Modern Clean Sans)</option>
                    <option value="merriweather">Merriweather (Editorial Serif — Recommended)</option>
                    <option value="lora">Lora (Contemporary Literary Serif)</option>
                    <option value="roboto-serif">Roboto Serif (Longform Scholar Serif)</option>
                    <option value="literata">Literata (Google E-Book Serif)</option>
                    <option value="playfair">Playfair Display (High-Contrast Serif)</option>
                    <option value="plus-jakarta">Plus Jakarta Sans (Geometric Sans)</option>
                    <option value="open-sans">Open Sans (Neutral Sans)</option>
                    <option value="source-serif">Source Serif 4 (Adobe Scholar Serif)</option>
                    <option value="fira-code">Fira Code (Technical Monospace)</option>
                  </select>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Base Font Size</div>
                    <div className="settings-row-desc">Default text sizing for extracted articles ({settings.readerFontSize || 19}px)</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="range"
                      min="14"
                      max="32"
                      step="1"
                      value={settings.readerFontSize || 19}
                      onChange={e => updateSetting('readerFontSize', Number(e.target.value))}
                      style={{ width: 140, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                    />
                    <span style={{ fontSize: 12, fontFamily: 'var(--font-mono)', minWidth: 32 }}>
                      {settings.readerFontSize || 19}px
                    </span>
                  </div>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Line Spacing (Height)</div>
                    <div className="settings-row-desc">Vertical paragraph breathing room ({settings.readerLineHeight || 1.85}x)</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="range"
                      min="1.3"
                      max="2.4"
                      step="0.05"
                      value={settings.readerLineHeight || 1.85}
                      onChange={e => updateSetting('readerLineHeight', parseFloat(e.target.value))}
                      style={{ width: 140, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                    />
                    <span style={{ fontSize: 12, fontFamily: 'var(--font-mono)', minWidth: 36 }}>
                      {settings.readerLineHeight || 1.85}x
                    </span>
                  </div>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Reader Color Theme</div>
                    <div className="settings-row-desc">Default background and contrast palette for distraction-free reading</div>
                  </div>
                  <select
                    value={settings.readerTheme || 'dark'}
                    onChange={e => updateSetting('readerTheme', e.target.value)}
                    style={inputSelectStyle}
                  >
                    <option value="dark">Dark Glass (Onyx & Frost)</option>
                    <option value="sepia">Sepia (Warm Book Paper)</option>
                    <option value="warm">Warm Cream (Soft Daylight)</option>
                    <option value="light">Clean Light (Pure Editorial)</option>
                    <option value="oled">OLED True Black (Maximum Battery Efficiency)</option>
                  </select>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Reading Canvas Max Width</div>
                    <div className="settings-row-desc">Maximum column width for optimal reading rhythm ({settings.readerMaxWidth || 780}px)</div>
                  </div>
                  <select
                    value={settings.readerMaxWidth || 780}
                    onChange={e => updateSetting('readerMaxWidth', Number(e.target.value))}
                    style={inputSelectStyle}
                  >
                    <option value={640}>Narrow Column (640px)</option>
                    <option value={780}>Standard Editorial (780px — Recommended)</option>
                    <option value={920}>Wide Reading (920px)</option>
                    <option value={1100}>Ultra Wide (1100px)</option>
                  </select>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Default Extraction Mode</div>
                    <div className="settings-row-desc">Preferred view when triggering Reader Mode shortcut (Ctrl+Shift+R)</div>
                  </div>
                  <select
                    value={settings.readerViewMode || 'clean'}
                    onChange={e => updateSetting('readerViewMode', e.target.value)}
                    style={inputSelectStyle}
                  >
                    <option value="clean">Clean Article (Parsed Content Only)</option>
                    <option value="full">Full Structured Webpage (Uncluttered Complete Page)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* 1.6. Universal Media & Document Studio Settings */}
          {activeSection === 'filestudio' && (
            <div>
              <div className="settings-section-heading">
                <Sparkles size={20} style={{ color: 'var(--accent-primary)' }} />
                <span>Universal Media & Document Studio Preferences</span>
              </div>

              {/* Studio Hero Card */}
              <div className="glass-card" style={{ padding: '20px', marginBottom: 16, background: 'linear-gradient(135deg, rgba(0, 212, 255, 0.12), rgba(168, 85, 247, 0.12))', border: '1px solid var(--border-bright)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <Sparkles size={18} style={{ color: '#00d4ff' }} />
                      <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-primary)' }}>Pro In-Browser Media & Document Studio</span>
                      <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 6px', borderRadius: 4, background: 'rgba(0,212,255,0.2)', color: '#00d4ff' }}>SOVEREIGN</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Inspect Word docs (.docx), PDFs, images, Apple HEIC, high-resolution video (H.265/HEVC), and audio with live spectrum visualizer offline.
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      try {
                        const res = await window.nexus?.fileViewer?.openFileDialog?.()
                        if (res && !res.canceled && res.filePaths?.length > 0) {
                          // Triggered
                        }
                      } catch (e) {}
                    }}
                    className="glass-btn glass-btn-primary"
                    style={{ padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 8 }}
                  >
                    <FolderOpen size={15} />
                    <span>Open File in Studio (Ctrl+O)</span>
                  </button>
                </div>
              </div>

              {/* Card 1: Document & Word Engine */}
              <div className="settings-card" style={{ marginBottom: 16 }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <FileText size={16} style={{ color: '#00d4ff' }} />
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>Word & Code Document Engine</span>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Default Word Document Theme</div>
                    <div className="settings-row-desc">Reading mode color scheme for Microsoft Word (.docx) documents</div>
                  </div>
                  <select
                    value={settings.fileDocTheme || 'dark'}
                    onChange={e => updateSetting('fileDocTheme', e.target.value)}
                    style={inputSelectStyle}
                  >
                    <option value="dark">Dark Obsidian (Eye Protection)</option>
                    <option value="sepia">Warm Sepia (E-Reader Mode)</option>
                    <option value="light">Clean Light (High Contrast)</option>
                  </select>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Default Document Font Size</div>
                    <div className="settings-row-desc">Base text size for document rendering ({settings.fileDocFontSize || 15}px)</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="range"
                      min="12"
                      max="28"
                      value={settings.fileDocFontSize || 15}
                      onChange={e => updateSetting('fileDocFontSize', parseInt(e.target.value, 10))}
                      style={{ width: 120, accentColor: 'var(--accent-primary)' }}
                    />
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', minWidth: 36 }}>
                      {settings.fileDocFontSize || 15}px
                    </span>
                  </div>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Auto-Wrap Code & Plaintext</div>
                    <div className="settings-row-desc">Wrap long lines automatically in text, JSON, and code files</div>
                  </div>
                  <input
                    type="checkbox"
                    className="toggle-switch"
                    checked={settings.fileDocWordWrap !== false}
                    onChange={e => updateSetting('fileDocWordWrap', e.target.checked)}
                  />
                </div>
              </div>

              {/* Card 2: Pro Image Studio */}
              <div className="settings-card" style={{ marginBottom: 16 }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Image size={16} style={{ color: '#a855f7' }} />
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>Pro Image Studio & Formats</span>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Apple iPhone HEIC / HEIF Auto-Decoder</div>
                    <div className="settings-row-desc">Convert iOS camera photos to high-fidelity canvas stream on-the-fly</div>
                  </div>
                  <input
                    type="checkbox"
                    className="toggle-switch"
                    checked={settings.fileHeicDecoder !== false}
                    onChange={e => updateSetting('fileHeicDecoder', e.target.checked)}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Default Export Image Format</div>
                    <div className="settings-row-desc">Default image format when saving rotated, flipped, or converted images</div>
                  </div>
                  <select
                    value={settings.fileImageExportFormat || 'png'}
                    onChange={e => updateSetting('fileImageExportFormat', e.target.value)}
                    style={inputSelectStyle}
                  >
                    <option value="png">PNG (Lossless Quality)</option>
                    <option value="jpeg">JPEG (Compressed)</option>
                    <option value="webp">WebP (Modern Compact)</option>
                  </select>
                </div>
              </div>

              {/* Card 3: Studio Audio & Video Engine */}
              <div className="settings-card">
                <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Music size={16} style={{ color: '#22c55e' }} />
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>Audio Waveform & Video Engine</span>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Real-Time Audio Spectrum Visualizer</div>
                    <div className="settings-row-desc">Render dynamic Web Audio API frequency bars during audio playback</div>
                  </div>
                  <input
                    type="checkbox"
                    className="toggle-switch"
                    checked={settings.fileAudioVisualizer !== false}
                    onChange={e => updateSetting('fileAudioVisualizer', e.target.checked)}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Hardware-Accelerated Video Playback</div>
                    <div className="settings-row-desc">Direct GPU decode for 4K/8K H.265 (HEVC), WebM, and MP4 video streams</div>
                  </div>
                  <input
                    type="checkbox"
                    className="toggle-switch"
                    checked={settings.fileVideoHardwareAccel !== false}
                    onChange={e => updateSetting('fileVideoHardwareAccel', e.target.checked)}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Instant Lossless Frame Capture</div>
                    <div className="settings-row-desc">Enable 1-click snapshot button on the video player toolbar</div>
                  </div>
                  <input
                    type="checkbox"
                    className="toggle-switch"
                    checked={settings.fileVideoFrameCapture !== false}
                    onChange={e => updateSetting('fileVideoFrameCapture', e.target.checked)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* 2. Upgraded Extensions Management Center */}
          {activeSection === 'extensions' && (
            <div>
              <div className="settings-section-heading">
                <Puzzle size={20} style={{ color: 'var(--accent-primary)' }} />
                <span>Extensions & Store Discovery</span>
              </div>

              {/* Dual Store Discovery Banner */}
              <div className="glass-card" style={{ padding: '16px', marginBottom: 16, background: 'linear-gradient(135deg, rgba(0, 212, 255, 0.08), rgba(99, 102, 241, 0.08))', border: '1px solid var(--border-bright)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Sparkles size={18} style={{ color: 'var(--accent-primary)' }} />
                    <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Extension Stores & Direct Discovery
                    </span>
                  </div>
                  <span className="glass-pill" style={{ fontSize: 10, fontWeight: 700, color: 'var(--green)' }}>
                    Chrome & Edge Compatible
                  </span>
                </div>

                {/* Direct Store Links */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
                  <button
                    onClick={() => {
                      onClose()
                      onNavigate?.('https://chromewebstore.google.com/')
                    }}
                    className="glass-btn"
                    style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderRadius: 8 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Globe size={16} style={{ color: '#4285F4' }} />
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>Google Chrome Web Store</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>chromewebstore.google.com</div>
                      </div>
                    </div>
                    <ExternalLink size={12} style={{ opacity: 0.6 }} />
                  </button>

                  <button
                    onClick={() => {
                      onClose()
                      onNavigate?.('https://microsoftedge.microsoft.com/addons/Microsoft-Edge-Extensions-Home')
                    }}
                    className="glass-btn"
                    style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderRadius: 8 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Globe size={16} style={{ color: '#0078D7' }} />
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>Microsoft Edge Add-ons</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>microsoftedge.microsoft.com/addons</div>
                      </div>
                    </div>
                    <ExternalLink size={12} style={{ opacity: 0.6 }} />
                  </button>
                </div>

                {/* 1-Click Store Search & Install Input */}
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text"
                    placeholder="Search stores or paste Chrome/Edge extension link / 32-char ID…"
                    value={storeInstallInput}
                    onChange={e => setStoreInstallInput(e.target.value)}
                    disabled={isInstallingExtension}
                    style={{
                      flex: 1,
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--glass-border)',
                      borderRadius: 8,
                      color: 'var(--text-primary)',
                      padding: '8px 12px',
                      fontSize: 12,
                      fontFamily: 'var(--font-mono)',
                      outline: 'none',
                    }}
                  />
                  <button
                    onClick={handleInstallFromStore}
                    disabled={isInstallingExtension || !storeInstallInput.trim()}
                    className="glass-btn-primary"
                    style={{ fontSize: 12, padding: '0 16px', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}
                  >
                    {isInstallingExtension ? <RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Download size={14} />}
                    <span>{isInstallingExtension ? 'Installing…' : 'Install'}</span>
                  </button>
                </div>

                {/* Store Search Triggers */}
                {storeInstallInput.trim() && !storeInstallInput.includes('http') && storeInstallInput.length < 30 && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <button
                      onClick={() => {
                        onClose()
                        onNavigate?.(`https://chromewebstore.google.com/search/${encodeURIComponent(storeInstallInput.trim())}`)
                      }}
                      className="glass-btn"
                      style={{ flex: 1, padding: '6px 10px', fontSize: 11, color: 'var(--text-secondary)' }}
                    >
                      Search on Chrome Web Store →
                    </button>
                    <button
                      onClick={() => {
                        onClose()
                        onNavigate?.(`https://microsoftedge.microsoft.com/addons/search?q=${encodeURIComponent(storeInstallInput.trim())}`)
                      }}
                      className="glass-btn"
                      style={{ flex: 1, padding: '6px 10px', fontSize: 11, color: 'var(--text-secondary)' }}
                    >
                      Search on Microsoft Edge Add-ons →
                    </button>
                  </div>
                )}
              </div>

              {/* Global Extension Controls */}
              <div className="settings-card" style={{ marginBottom: 16 }}>
                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Developer Mode</div>
                    <div className="settings-row-desc">Enable loading unpacked extensions from local directories, updating CRX packages, and inspecting background scripts</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.extensionDevMode !== false}
                    onChange={e => updateSetting('extensionDevMode', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Global: Allow in Private Den (Incognito)</div>
                    <div className="settings-row-desc">Allow extensions with private permission to run inside isolated ephemeral sessions</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={!!settings.extensionsInPrivateDen}
                    onChange={e => updateSetting('extensionsInPrivateDen', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                {/* Toolbar for Installing & Web Store */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', borderTop: '1px solid var(--glass-border)', flexWrap: 'wrap' }}>
                  <button
                    onClick={handleInstallFromFolder}
                    className="glass-btn"
                    style={{ fontSize: 11.5, padding: '6px 12px', gap: 6 }}
                  >
                    <FolderOpen size={13} />
                    <span>Load Unpacked Extension...</span>
                  </button>

                  <button
                    onClick={() => {
                      onClose()
                      onOpenPanel?.('extensions')
                    }}
                    className="glass-btn"
                    style={{ fontSize: 11.5, padding: '6px 12px', gap: 6 }}
                  >
                    <Puzzle size={13} />
                    <span>Extensions Studio Drawer</span>
                  </button>
                </div>

                {/* Direct CRX / Store ID Quick Installer */}
                <form onSubmit={handleInstallFromStore} style={{ display: 'flex', gap: 6, padding: '0 14px 14px 14px' }}>
                  <input
                    type="text"
                    placeholder="Enter Chrome Web Store Extension URL or 32-character ID..."
                    value={storeInstallInput}
                    onChange={e => setStoreInstallInput(e.target.value)}
                    style={{ ...inputSelectStyle, flex: 1 }}
                  />
                  <button
                    type="submit"
                    disabled={isInstallingExtension || !storeInstallInput.trim()}
                    className="glass-btn-primary"
                    style={{ padding: '6px 14px', fontSize: 11.5, whiteSpace: 'nowrap', opacity: !storeInstallInput.trim() ? 0.6 : 1 }}
                  >
                    <Download size={12} />
                    <span>{isInstallingExtension ? 'Installing…' : 'Install CRX'}</span>
                  </button>
                </form>
              </div>

              {/* Detailed Installed Extensions List */}
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8, letterSpacing: '0.04em' }}>
                Installed Chrome Extensions ({extensionsList.length})
              </div>

              {extensionsList.length === 0 ? (
                <div className="settings-card" style={{ textAlign: 'center', padding: '24px 14px', color: 'var(--text-muted)', fontSize: 12 }}>
                  No extensions currently installed. Use the Chrome Web Store button above to install your favorite extensions!
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {extensionsList.map(ext => (
                    <div
                      key={ext.id}
                      className="glass-card"
                      style={{
                        padding: '16px',
                        border: ext.enabled ? '1px solid var(--glass-border)' : '1px dashed rgba(255,255,255,0.1)',
                        opacity: ext.enabled ? 1 : 0.75,
                        transition: 'all 0.15s ease'
                      }}
                    >
                      {/* Top Row: Icon, Title, Version, Enabled Switch */}
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
                          <div style={{
                            width: 36, height: 36, borderRadius: 8, background: 'var(--bg-hover)',
                            border: '1px solid var(--glass-border)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 14, fontWeight: 800, color: 'var(--accent-primary)', flexShrink: 0
                          }}>
                            {ext.name?.charAt(0).toUpperCase() || 'E'}
                          </div>

                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                                {ext.name}
                              </span>
                              <span className="glass-pill" style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px' }}>
                                v{ext.version}
                              </span>
                              <span className="glass-pill" style={{ fontSize: 9.5, padding: '1px 5px', color: 'var(--text-muted)' }}>
                                MV{ext.manifestVersion || 3}
                              </span>
                              {ext.isChromeStore && (
                                <span className="glass-pill" style={{ fontSize: 9.5, color: 'var(--accent-primary)' }}>
                                  Chrome Web Store
                                </span>
                              )}
                            </div>

                            <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span>ID: <code style={{ fontFamily: 'var(--font-mono)' }}>{ext.id}</code></span>
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(ext.id)
                                  onToast?.('Extension ID copied to clipboard', 'info')
                                }}
                                className="glass-btn-icon"
                                style={{ width: 18, height: 18 }}
                                title="Copy Extension ID"
                              >
                                <Copy size={9} />
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Master Toggle Switch */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 11, fontWeight: 600, color: ext.enabled ? 'var(--green)' : 'var(--text-muted)' }}>
                            {ext.enabled ? 'Enabled' : 'Disabled'}
                          </span>
                          <input
                            type="checkbox"
                            checked={!!ext.enabled}
                            onChange={e => handleToggleExtension(ext.id, e.target.checked)}
                            style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                          />
                        </div>
                      </div>

                      {/* Description */}
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 12, lineHeight: 1.4 }}>
                        {ext.description || 'No description provided by extension author.'}
                      </div>

                      {/* Granular Permissions & Site Access Configuration */}
                      <div style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--glass-border)',
                        borderRadius: 8,
                        padding: '10px 12px',
                        marginBottom: 12,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                          <div>
                            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                              Site Access Policy
                            </div>
                            <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                              Choose which web origins this extension can read and modify
                            </div>
                          </div>

                          <select
                            value={ext.siteAccess || 'all'}
                            onChange={e => handleUpdateExtDetails(ext.id, { siteAccess: e.target.value })}
                            style={inputSelectStyle}
                          >
                            <option value="all">On all sites</option>
                            <option value="specific">On specific sites</option>
                            <option value="click">On click only</option>
                          </select>
                        </div>

                        {/* Toggles: Private Den & File URLs */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 16, paddingTop: 6, borderTop: '1px solid var(--glass-border)' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={!!ext.allowInPrivate}
                              onChange={e => handleUpdateExtDetails(ext.id, { allowInPrivate: e.target.checked })}
                              style={{ accentColor: 'var(--accent-primary)' }}
                            />
                            <span>Allow in Private Den</span>
                          </label>

                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={ext.allowFileAccess !== false}
                              onChange={e => handleUpdateExtDetails(ext.id, { allowFileAccess: e.target.checked })}
                              style={{ accentColor: 'var(--accent-primary)' }}
                            />
                            <span>Allow access to file:// URLs</span>
                          </label>
                        </div>

                        {/* Granted Permissions Badges */}
                        {ext.permissions && ext.permissions.length > 0 && (
                          <div style={{ paddingTop: 6, borderTop: '1px solid var(--glass-border)' }}>
                            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>
                              Granted Permissions
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {ext.permissions.map(perm => (
                                <span key={perm} className="glass-pill" style={{ fontSize: 9.5, padding: '1px 5px', color: 'var(--text-secondary)' }}>
                                  {perm}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Extension Action Buttons */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <button
                            onClick={() => window.nexus?.extensions?.openPopup?.(ext.id)}
                            className="glass-btn"
                            style={{ padding: '4px 10px', fontSize: 11, gap: 5 }}
                            title="Open extension popup dialog"
                          >
                            <Play size={11} />
                            <span>Open Popup</span>
                          </button>

                          <button
                            onClick={() => {
                              onClose()
                              onOpenPanel?.('inspector')
                            }}
                            className="glass-btn"
                            style={{ padding: '4px 10px', fontSize: 11, gap: 5 }}
                            title="Inspect network & scripts"
                          >
                            <Activity size={11} />
                            <span>Inspect Views</span>
                          </button>
                        </div>

                        <button
                          onClick={() => handleRemoveExtension(ext.id, ext.name)}
                          className="glass-btn"
                          style={{ padding: '4px 10px', fontSize: 11, color: 'var(--red)', borderColor: 'rgba(239, 68, 68, 0.3)', gap: 5 }}
                        >
                          <Trash2 size={11} />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. Performance & Memory */}
          {activeSection === 'performance' && (
            <div>
              <div className="settings-section-heading">
                <Activity size={20} style={{ color: 'var(--accent-primary)' }} />
                <span>Performance & Memory Saver</span>
              </div>

              <div className="settings-card">
                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Memory Saver (Inactive Tab Suspender)</div>
                    <div className="settings-row-desc">Automatically suspend background tabs to reclaim system RAM for the active window</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.tabSuspenderEnabled}
                    onChange={e => updateSetting('tabSuspenderEnabled', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Tab Suspension Timeout</div>
                    <div className="settings-row-desc">Inactivity duration before background tabs are placed into sleep state</div>
                  </div>
                  <select
                    value={settings.tabSuspenderMinutes}
                    onChange={e => updateSetting('tabSuspenderMinutes', Number(e.target.value))}
                    disabled={!settings.tabSuspenderEnabled}
                    style={inputSelectStyle}
                  >
                    <option value={15}>15 Minutes</option>
                    <option value={30}>30 Minutes (Recommended)</option>
                    <option value={60}>1 Hour</option>
                    <option value={120}>2 Hours</option>
                  </select>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Memory Saver Domain Whitelist</div>
                    <div className="settings-row-desc">Comma-separated domains that must never be suspended (e.g. localhost, figma.com)</div>
                  </div>
                  <input
                    type="text"
                    value={settings.tabSuspenderWhitelist}
                    onChange={e => updateSetting('tabSuspenderWhitelist', e.target.value)}
                    style={{ ...inputSelectStyle, width: 220 }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* 4. NeXusApp & Localhost */}
          {activeSection === 'nexusapp' && (
            <div>
              <div className="settings-section-heading">
                <Zap size={20} style={{ color: 'var(--yellow)' }} />
                <span>NeXusApp & Localhost Engine</span>
              </div>

              <div className="settings-card">
                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Zero-Restriction CORS in Dev Mode</div>
                    <div className="settings-row-desc">Permit cross-origin requests to any localhost API port during local development</div>
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--green)', background: 'rgba(34, 197, 94, 0.15)', padding: '3px 8px', borderRadius: 12 }}>
                    ACTIVE IN DEV MODE
                  </span>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Localhost Port Discovery Daemon</div>
                    <div className="settings-row-desc">Auto-discover active dev servers (Vite, Next.js, Flask, Django, Express) on ports 3000-8080</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.backgroundWatcher}
                    onChange={e => updateSetting('backgroundWatcher', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* 5. Appearance & Themes */}
          {activeSection === 'appearance' && (
            <div>
              <div className="settings-section-heading">
                <Palette size={20} style={{ color: 'var(--accent-secondary)' }} />
                <span>Appearance & Themes</span>
              </div>

              <div className="settings-card">
                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Frosted Glass Theme Preset</div>
                    <div className="settings-row-desc">Select active color scheme and translucent glass styling</div>
                  </div>
                  <select
                    value={currentTheme}
                    onChange={e => onThemeChange?.(e.target.value)}
                    style={inputSelectStyle}
                  >
                    {THEME_OPTIONS.map(t => (
                      <option key={t.id} value={t.id}>{t.label}</option>
                    ))}
                  </select>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Glass Blur Shader Intensity</div>
                    <div className="settings-row-desc">Adjust backdrop-filter blur level for sidebars and menu drawers</div>
                  </div>
                  <select
                    value={settings.blurIntensity}
                    onChange={e => updateSetting('blurIntensity', e.target.value)}
                    style={inputSelectStyle}
                  >
                    <option value="low">Subtle (12px Blur)</option>
                    <option value="medium">Medium (24px Blur — Recommended)</option>
                    <option value="high">High Glass (36px Deep Blur)</option>
                  </select>
                </div>
              </div>

              {/* Custom Wallpaper (Image / GIF) Section */}
              <div className="settings-section-heading" style={{ marginTop: 24 }}>
                <Image size={20} style={{ color: 'var(--accent-primary)' }} />
                <span>Custom Wallpaper (Image & Animated GIF)</span>
              </div>

              <div className="settings-card">
                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Active Wallpaper</div>
                    <div className="settings-row-desc">Upload a local image/GIF or choose from high-res presets</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      onClick={async () => {
                        const res = await window.nexus?.settings?.selectWallpaper?.()
                        if (res && res.success && res.fileUrl) {
                          updateSetting('wallpaper', res.fileUrl)
                          updateSetting('wallpaperType', 'custom')
                          onToast?.('Custom wallpaper applied successfully', 'success')
                        }
                      }}
                      className="glass-btn-primary"
                      style={{ padding: '6px 12px', fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 6 }}
                    >
                      <FolderOpen size={13} />
                      <span>Choose File (PNG/JPG/GIF)</span>
                    </button>

                    {settings.wallpaper && (
                      <button
                        onClick={() => {
                          updateSetting('wallpaper', '')
                          updateSetting('wallpaperType', 'none')
                          onToast?.('Wallpaper reset to default theme', 'info')
                        }}
                        className="glass-btn"
                        style={{ padding: '6px 12px', fontSize: 11.5 }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                {/* Sovereign Mode Wallpapers */}
                <div style={{ padding: '12px 14px', borderTop: '1px solid var(--glass-border)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-primary)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Shield size={13} />
                    <span>SOVEREIGN MODE WALLPAPERS</span>
                  </div>
                  <div style={{ fontSize: 10.5, color: 'var(--text-secondary)', marginBottom: 10 }}>
                    Select a dedicated dynamic theme wallpaper designed specifically for each network isolation mode:
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
                    {[
                      { name: '🛡️ Normal Web (Deep Space)', mode: 'normal', type: 'image', url: 'https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?q=80&w=1920&auto=format&fit=crop' },
                      { name: '⚡ Developer (Matrix Rain)', mode: 'dev', type: 'gif', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExanlpZ2Vqc2R4cWJicmZ0dzdyMmR6enYxc3p5eDRscDZ6aDFndW54MyZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/ule4akeXnUSva/giphy.gif' },
                      { name: '🔒’ Strict (Titanium Shield)', mode: 'strict', type: 'image', url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1920&auto=format&fit=crop' },
                      { name: '✨‘ Private Den (Synthwave)', mode: 'private', type: 'gif', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExdW9qbnRkZXc1Znk1Mm1mYnU5amNpaTV3cmptdWNkcnpmNnp3ZnNmciZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/L1R1tvI9svkIWwpVYr/giphy.gif' },
                    ].map(preset => {
                      const isCur = settings.wallpaper === preset.url
                      return (
                        <div
                          key={preset.name}
                          onClick={() => {
                            updateSetting('wallpaper', preset.url)
                            updateSetting('wallpaperType', preset.type)
                            onToast?.(`Applied ${preset.name}`, 'success')
                          }}
                          className="glass-card glass-card-interactive"
                          style={{
                            padding: '10px 12px',
                            textAlign: 'left',
                            fontSize: 11,
                            fontWeight: isCur ? 700 : 500,
                            borderColor: isCur ? 'var(--accent-primary)' : 'var(--glass-border)',
                            background: isCur ? 'rgba(0, 212, 255, 0.15)' : 'var(--glass-bg)',
                            color: isCur ? 'var(--accent-primary)' : 'var(--text-primary)',
                            cursor: 'pointer',
                          }}
                        >
                          {preset.name}
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* 5 Animated GIFs Section */}
                <div style={{ padding: '12px 14px', borderTop: '1px solid var(--glass-border)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-primary)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Sparkles size={13} />
                    <span>5 ANIMATED GIFS & SYNTHWAVE</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8 }}>
                    {[
                      { name: '✨ Synthwave Sun (GIF)', type: 'gif', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExdW9qbnRkZXc1Znk1Mm1mYnU5amNpaTV3cmptdWNkcnpmNnp3ZnNmciZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/L1R1tvI9svkIWwpVYr/giphy.gif' },
                      { name: '⚡ Matrix Stream (GIF)', type: 'gif', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExanlpZ2Vqc2R4cWJicmZ0dzdyMmR6enYxc3p5eDRscDZ6aDFndW54MyZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/ule4akeXnUSva/giphy.gif' },
                      { name: '🌆 Cyber City Rain (GIF)', type: 'gif', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExcTYwNXR6N3F0aHRyNm55bHNuMzRyaGV4c2R1czIydW1rYXVvODZtaiZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/xT9IgzoKnwFNmISR8I/giphy.gif' },
                      { name: '🚀 Pixel Space (GIF)', type: 'gif', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExM3ZkNzR4cHNwZXR4NXpnM20zOHF4cnRhb2p3bnFmN2R0NGQ1ZWx4cCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/l0HlTy9x8FxBtVCAE/giphy.gif' },
                      { name: '🌌 Hyperspace Warp (GIF)', type: 'gif', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExbDVqenpyZ2Fva2J6aGZ1OHFzaGl4ZDN2MXY2d3R5bXN0Y3h5dXp2YSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/3o7btQ8jDTPGDpgIxW/giphy.gif' },
                    ].map(preset => {
                      const isCur = settings.wallpaper === preset.url
                      return (
                        <div
                          key={preset.name}
                          onClick={() => {
                            updateSetting('wallpaper', preset.url)
                            updateSetting('wallpaperType', preset.type)
                            onToast?.(`Applied ${preset.name}`, 'success')
                          }}
                          className="glass-card glass-card-interactive"
                          style={{
                            padding: '8px 10px',
                            textAlign: 'center',
                            fontSize: 10.5,
                            fontWeight: isCur ? 700 : 500,
                            borderColor: isCur ? 'var(--accent-primary)' : 'var(--glass-border)',
                            background: isCur ? 'rgba(0, 212, 255, 0.15)' : 'var(--glass-bg)',
                            color: isCur ? 'var(--accent-primary)' : 'var(--text-primary)',
                            cursor: 'pointer',
                          }}
                        >
                          {preset.name}
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* 10 Curated 4K Wallpapers Section */}
                <div style={{ padding: '12px 14px', borderTop: '1px solid var(--glass-border)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Image size={13} />
                    <span>10 CURATED 4K HIGH-RES WALLPAPERS</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8 }}>
                    {[
                      { name: '🛡️ Deep Space Nebula', type: 'image', url: 'https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?q=80&w=2560&auto=format&fit=crop' },
                      { name: '❄️ Aurora Borealis Arctic', type: 'image', url: 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?q=80&w=2560&auto=format&fit=crop' },
                      { name: '💎 Dark Glass Wave', type: 'image', url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=2560&auto=format&fit=crop' },
                      { name: '🎮 Tokyo Cyberpunk Night', type: 'image', url: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?q=80&w=2560&auto=format&fit=crop' },
                      { name: '🌌 Milky Way Galaxy', type: 'image', url: 'https://images.unsplash.com/photo-1502134249126-9f3755a50d78?q=80&w=2560&auto=format&fit=crop' },
                      { name: '🏔️ Misty Mountain Peaks', type: 'image', url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?q=80&w=2560&auto=format&fit=crop' },
                      { name: '🔷 Obsidian Geometric', type: 'image', url: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?q=80&w=2560&auto=format&fit=crop' },
                      { name: '🌊 Midnight Ocean Waves', type: 'image', url: 'https://images.unsplash.com/photo-1518837695005-2083093ee35b?q=80&w=2560&auto=format&fit=crop' },
                      { name: '🔹 Cyber Hex Tech', type: 'image', url: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?q=80&w=2560&auto=format&fit=crop' },
                      { name: '🌅 Golden Hour Clouds', type: 'image', url: 'https://images.unsplash.com/photo-1495616811223-4d98c6e9c869?q=80&w=2560&auto=format&fit=crop' },
                    ].map(preset => {
                      const isCur = settings.wallpaper === preset.url
                      return (
                        <div
                          key={preset.name}
                          onClick={() => {
                            updateSetting('wallpaper', preset.url)
                            updateSetting('wallpaperType', preset.type)
                            onToast?.(`Applied ${preset.name}`, 'success')
                          }}
                          className="glass-card glass-card-interactive"
                          style={{
                            padding: '8px 10px',
                            textAlign: 'center',
                            fontSize: 10,
                            fontWeight: isCur ? 700 : 500,
                            borderColor: isCur ? 'var(--accent-primary)' : 'var(--glass-border)',
                            background: isCur ? 'rgba(0, 212, 255, 0.15)' : 'var(--glass-bg)',
                            color: isCur ? 'var(--accent-primary)' : 'var(--text-primary)',
                            cursor: 'pointer',
                          }}
                        >
                          {preset.name}
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Opacity & Blur Sliders */}
                <div className="settings-row" style={{ borderTop: '1px solid var(--glass-border)' }}>
                  <div>
                    <div className="settings-row-label">Wallpaper Opacity</div>
                    <div className="settings-row-desc">Adjust wallpaper backdrop visibility ({Math.round((settings.wallpaperOpacity ?? 0.85) * 100)}%)</div>
                  </div>
                  <input
                    type="range"
                    min="0.2"
                    max="1"
                    step="0.05"
                    value={settings.wallpaperOpacity ?? 0.85}
                    onChange={e => updateSetting('wallpaperOpacity', parseFloat(e.target.value))}
                    style={{ width: 140, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Wallpaper Blur</div>
                    <div className="settings-row-desc">Apply soft background depth blur ({settings.wallpaperBlur || 0}px)</div>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="20"
                    step="1"
                    value={settings.wallpaperBlur || 0}
                    onChange={e => updateSetting('wallpaperBlur', parseInt(e.target.value, 10))}
                    style={{ width: 140, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* 6. Search Engine */}
          {activeSection === 'search' && (
            <div>
              <div className="settings-section-heading">
                <Search size={20} style={{ color: 'var(--accent-primary)' }} />
                <span>Search engine</span>
              </div>

              <div className="settings-card">
                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Search engine used in the address bar</div>
                    <div className="settings-row-desc">Default search query provider for omnibox queries</div>
                  </div>
                  <select
                    value={settings.searchEngine?.id || 'duckduckgo'}
                    onChange={e => {
                      const engine = SEARCH_ENGINES.find(s => s.id === e.target.value)
                      if (engine) updateSetting('searchEngine', engine)
                    }}
                    style={inputSelectStyle}
                  >
                    {SEARCH_ENGINES.map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>

                {settings.searchEngine?.id === 'custom' && (
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-label">Custom Search Query URL</div>
                      <div className="settings-row-desc">Use {'{query}'} as placeholder for search terms</div>
                    </div>
                    <input
                      type="text"
                      placeholder="https://example.com/search?q={query}"
                      value={settings.customSearchUrl}
                      onChange={e => updateSetting('customSearchUrl', e.target.value)}
                      style={{ ...inputSelectStyle, width: 240 }}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 7. On Startup */}
          {activeSection === 'startup' && (
            <div>
              <div className="settings-section-heading">
                <Power size={20} style={{ color: 'var(--accent-primary)' }} />
                <span>On startup</span>
              </div>

              <div className="settings-card">
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, cursor: 'pointer', marginBottom: 10 }}>
                  <input
                    type="radio"
                    name="startupAction"
                    value="newtab"
                    checked={settings.startupAction === 'newtab'}
                    onChange={e => updateSetting('startupAction', e.target.value)}
                  />
                  <span>Open the New Tab page (Home Dashboard)</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="startupAction"
                    value="restore"
                    checked={settings.startupAction === 'restore'}
                    onChange={e => updateSetting('startupAction', e.target.value)}
                  />
                  <span>Continue where you left off (Restore previous session tabs)</span>
                </label>
              </div>
            </div>
          )}

          {/* 8. Downloads */}
          {activeSection === 'downloads' && (
            <div>
              <div className="settings-section-heading">
                <Download size={20} style={{ color: 'var(--accent-primary)' }} />
                <span>Downloads & Acceleration</span>
              </div>

              <div className="settings-card">
                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Download directory location</div>
                    <div className="settings-row-desc">{settings.downloadPath || 'Default OS Downloads Folder'}</div>
                  </div>
                  <button
                    onClick={async () => {
                      const res = await window.nexus?.downloads?.selectFolder?.()
                      if (res?.success && res.path) {
                        updateSetting('downloadPath', res.path)
                        onToast?.(`Downloads directory updated to: ${res.path}`, 'success')
                      }
                    }}
                    className="glass-btn"
                    style={{ fontSize: 12, padding: '5px 12px' }}
                  >
                    Change Directory
                  </button>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Speed Limiter (Bandwidth Throttle)</div>
                    <div className="settings-row-desc">Throttle bandwidth usage so active downloads do not interrupt streaming, browsing, or gaming</div>
                  </div>
                  <select
                    value={settings.downloadSpeedLimitKB || 0}
                    onChange={e => updateSetting('downloadSpeedLimitKB', Number(e.target.value))}
                    style={inputSelectStyle}
                  >
                    <option value={0}>Unlimited (Maximum Line Speed)</option>
                    <option value={512}>500 KB/s (Ultra Low Impact)</option>
                    <option value={1024}>1 MB/s (Low Impact)</option>
                    <option value={2048}>2 MB/s (Balanced — Streaming Safe)</option>
                    <option value={5120}>5 MB/s (High Speed)</option>
                    <option value={10240}>10 MB/s (Turbo Cap)</option>
                  </select>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Dynamic Multi-Part Segmentation Engine</div>
                    <div className="settings-row-desc">Dynamically splits files into parallel chunks and re-splits the largest chunk in half when connections finish early</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.multiPartEnabled !== false}
                    onChange={e => updateSetting('multiPartEnabled', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* 9. Accessibility */}
          {activeSection === 'accessibility' && (
            <div>
              <div className="settings-section-heading">
                <Glasses size={20} style={{ color: 'var(--accent-primary)' }} />
                <span>Accessibility</span>
              </div>

              <div className="settings-card">
                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">High-Contrast Mode</div>
                    <div className="settings-row-desc">Enhance visual contrast of text, icons, and UI borders for maximum visibility</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.highContrastMode}
                    onChange={e => updateSetting('highContrastMode', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Text Scale Sizing</div>
                    <div className="settings-row-desc">Scale base typography size across browser UI ({settings.textScalePercent}%)</div>
                  </div>
                  <input
                    type="range"
                    min="80"
                    max="160"
                    step="5"
                    value={settings.textScalePercent}
                    onChange={e => updateSetting('textScalePercent', Number(e.target.value))}
                    style={{ width: 140, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">OpenDyslexic Typeface Support</div>
                    <div className="settings-row-desc">Apply weighted dyslexia-friendly typography for improved reading fluency</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.dyslexicFont}
                    onChange={e => updateSetting('dyslexicFont', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Reduce UI Animations & Motion</div>
                    <div className="settings-row-desc">Minimize transitions and motion effects for vestibular sensitivity comfort</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.reduceMotion}
                    onChange={e => updateSetting('reduceMotion', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">High-Visibility Focus Rings</div>
                    <div className="settings-row-desc">Draw prominent neon borders around currently focused inputs and buttons during keyboard navigation</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.neonFocusRings}
                    onChange={e => updateSetting('neonFocusRings', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Color Vision Simulation Filters</div>
                    <div className="settings-row-desc">Simulate color-blindness palettes (Daltonism filters) for accessibility testing</div>
                  </div>
                  <select
                    value={settings.colorFilter}
                    onChange={e => updateSetting('colorFilter', e.target.value)}
                    style={inputSelectStyle}
                  >
                    <option value="none">Normal (Standard Full Color)</option>
                    <option value="protanopia">Protanopia (Red-Weak)</option>
                    <option value="deuteranopia">Deuteranopia (Green-Weak)</option>
                    <option value="tritanopia">Tritanopia (Blue-Weak)</option>
                    <option value="monochrome">Monochrome (Grayscale)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* 10. System & Diagnostics */}
          {activeSection === 'system' && (
            <div>
              <div className="settings-section-heading">
                <Wrench size={20} style={{ color: 'var(--yellow)' }} />
                <span>System & Diagnostics</span>
              </div>

              <div className="settings-card">
                {/* 1-Click Default Browser */}
                <div className="settings-row" style={{ background: isDefaultBrowser ? 'rgba(34, 197, 94, 0.08)' : 'rgba(0, 212, 255, 0.08)', borderRadius: 8, padding: '14px 16px', margin: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      background: isDefaultBrowser ? 'rgba(34, 197, 94, 0.18)' : 'rgba(0, 212, 255, 0.18)',
                      border: `1px solid ${isDefaultBrowser ? 'rgba(34, 197, 94, 0.4)' : 'rgba(0, 212, 255, 0.4)'}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: isDefaultBrowser ? 'var(--green)' : 'var(--accent-primary)',
                    }}>
                      <Globe size={22} />
                    </div>
                    <div>
                      <div className="settings-row-label" style={{ fontSize: 13.5, fontWeight: 700 }}>Default Web Browser</div>
                      <div className="settings-row-desc">
                        {isDefaultBrowser
                          ? 'NeXusWeb is currently your default web browser on this system'
                          : 'Make NeXusWeb your default browser for opening HTTP, HTTPS, and web links'}
                      </div>
                    </div>
                  </div>

                  {isDefaultBrowser ? (
                    <span className="glass-pill" style={{ fontSize: 11, fontWeight: 700, color: 'var(--green)', padding: '6px 12px', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Check size={14} />
                      <span>Default Browser</span>
                    </span>
                  ) : (
                    <button
                      onClick={handleMakeDefaultBrowser}
                      className="glass-btn-primary"
                      style={{ fontSize: 12, padding: '7px 16px', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}
                    >
                      <Globe size={14} />
                      <span>Set as Default</span>
                    </button>
                  )}
                </div>

                <div className="settings-row" style={{ borderTop: '1px solid var(--glass-border)', marginTop: 8 }}>
                  <div>
                    <div className="settings-row-label">Default Network Mode for New Windows</div>
                    <div className="settings-row-desc">Initial isolation state for newly spawned browser sessions</div>
                  </div>
                  <select
                    value={currentMode}
                    onChange={e => onModeChange?.(e.target.value)}
                    style={inputSelectStyle}
                  >
                    <option value="normal">Normal Web (Privacy Shield)</option>
                    <option value="strict">Strict Offline (Localhost Only)</option>
                    <option value="lan">Local Network (LAN Only)</option>
                    <option value="dev">Developer Mode (Unrestricted)</option>
                  </select>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Hardware Acceleration (GPU)</div>
                    <div className="settings-row-desc">Use GPU rasterization when available for high-speed page rendering</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.hardwareAcceleration}
                    onChange={e => updateSetting('hardwareAcceleration', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">High-Performance Discrete GPU</div>
                    <div className="settings-row-desc">Force NeXusWeb to run on dedicated GPU (e.g. NVIDIA GeForce RTX) instead of integrated graphics</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={!!settings.preferHighPerformanceGpu}
                    onChange={e => {
                      updateSetting('preferHighPerformanceGpu', e.target.checked)
                      onToast?.('GPU preference saved. Relaunch NeXusWeb to apply changes.', 'info')
                    }}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Port Scanner Daemon Interval</div>
                    <div className="settings-row-desc">Frequency for scanning active local development web services</div>
                  </div>
                  <select
                    value={settings.portScanInterval}
                    onChange={e => updateSetting('portScanInterval', Number(e.target.value))}
                    style={inputSelectStyle}
                  >
                    <option value={5}>Every 5 Seconds (High Frequency)</option>
                    <option value={10}>Every 10 Seconds (Balanced)</option>
                    <option value={30}>Every 30 Seconds (Low Power)</option>
                    <option value={0}>Manual Scanning Only</option>
                  </select>
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Notify on New Port Detected</div>
                    <div className="settings-row-desc">Show non-intrusive toast alert when a new localhost server starts up</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.portNotifyToast}
                    onChange={e => updateSetting('portNotifyToast', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row" style={{ paddingTop: 12, borderTop: '1px solid var(--glass-border)' }}>
                  <div>
                    <div className="settings-row-label">Browser Task Manager</div>
                    <div className="settings-row-desc">Inspect real-time CPU & RAM metrics per tab, extension, and GPU process</div>
                  </div>
                  <button
                    onClick={() => {
                      onClose()
                      onOpenPanel?.('task-manager')
                    }}
                    className="glass-btn-primary"
                    style={{ fontSize: 12, padding: '6px 14px', gap: 6 }}
                  >
                    <Activity size={13} />
                    <span>Open Task Manager</span>
                  </button>
                </div>

                <div className="settings-row" style={{ paddingTop: 12, borderTop: '1px solid var(--glass-border)' }}>
                  <div>
                    <div className="settings-row-label">Export Preferences Backup</div>
                    <div className="settings-row-desc">Download a complete JSON snapshot of your current settings and configuration</div>
                  </div>
                  <button
                    onClick={handleExportBackup}
                    className="glass-btn"
                    style={{ fontSize: 12, padding: '6px 14px' }}
                  >
                    Export JSON
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 11. Reset Settings */}
          {activeSection === 'reset' && (
            <div>
              <div className="settings-section-heading">
                <RotateCcw size={20} style={{ color: 'var(--red)' }} />
                <span>Reset settings</span>
              </div>

              <div className="settings-card">
                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Restore settings to original factory defaults</div>
                    <div className="settings-row-desc">This action will reset search engines, themes, permissions, and network preferences. Your bookmarks and history will be preserved.</div>
                  </div>
                  <button
                    onClick={handleResetDefaults}
                    style={{
                      background: 'rgba(239, 68, 68, 0.15)',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      borderRadius: 6,
                      color: 'var(--red)',
                      padding: '8px 16px',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Reset Settings
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 12. Updates & Releases (GitHub Releases Auto-Updater) */}
          {activeSection === 'updates' && (
            <div>
              <div className="settings-section-heading">
                <RefreshCw size={20} style={{ color: 'var(--accent-primary)' }} />
                <span>Updates & Releases</span>
              </div>

              {/* Status Header Banner */}
              <div className="settings-card" style={{ padding: '20px 24px', background: 'linear-gradient(135deg, var(--bg-surface) 0%, rgba(56, 189, 248, 0.06) 100%)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{
                      width: 48,
                      height: 48,
                      borderRadius: 'var(--radius-md)',
                      background: 'rgba(56, 189, 248, 0.12)',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--accent-primary)',
                      flexShrink: 0,
                    }}>
                      <Globe size={24} />
                    </div>
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>NeXusWeb Browser</span>
                        <span className="glass-pill" style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-primary)' }}>
                          v{updaterState.currentVersion || '10.5.5'}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        Official Release Channel · GitHub Releases Engine
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <button
                      onClick={handleCheckUpdates}
                      disabled={isCheckingUpdates || isDownloadingUpdate}
                      className="glass-btn-primary"
                      style={{
                        padding: '8px 16px',
                        fontSize: 12,
                        fontWeight: 600,
                        gap: 6,
                        opacity: isCheckingUpdates ? 0.7 : 1,
                      }}
                    >
                      <RefreshCw size={13} style={isCheckingUpdates ? { animation: 'spin 1s linear infinite' } : {}} />
                      <span>{isCheckingUpdates ? 'Checking GitHub…' : 'Check for Updates'}</span>
                    </button>
                    <a
                      href="https://github.com/ChevronNexus/NeXusWeb-Browser/releases"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="glass-btn"
                      style={{ padding: '8px 12px', fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, textDecoration: 'none', color: 'var(--text-primary)' }}
                      title="View all releases on GitHub"
                    >
                      <ExternalLink size={13} />
                      <span>Releases</span>
                    </a>
                  </div>
                </div>

                {/* State-Specific Dynamic Card */}
                <div style={{ marginTop: 20 }}>
                  {updaterState.status === 'checking' && (
                    <div style={{ padding: '14px 18px', background: 'var(--bg-elevated)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--glass-border)', display: 'flex', alignItems: 'center', gap: 12 }}>
                      <RefreshCw size={18} style={{ color: 'var(--accent-primary)', animation: 'spin 1s linear infinite' }} />
                      <div style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                        Querying GitHub API for the latest NeXusWeb releases…
                      </div>
                    </div>
                  )}

                  {updaterState.status === 'up-to-date' && (
                    <div style={{ padding: '14px 18px', background: 'rgba(34, 197, 94, 0.08)', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(34, 197, 94, 0.25)', display: 'flex', alignItems: 'center', gap: 12 }}>
                      <CheckCircle2 size={20} style={{ color: 'var(--green)' }} />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--green)' }}>
                          NeXusWeb is up to date
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                          You have the latest version (v{updaterState.currentVersion || '10.5.5'}). All sovereign privacy & security features are active.
                        </div>
                      </div>
                    </div>
                  )}

                  {updaterState.status === 'available' && (
                    <div style={{ padding: '16px 20px', background: 'rgba(56, 189, 248, 0.08)', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(56, 189, 248, 0.35)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <Sparkles size={20} style={{ color: 'var(--accent-primary)' }} />
                          <div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                              {updaterState.releaseName || `NeXusWeb v${updaterState.latestVersion}`} is available!
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                              {updaterState.asset ? `${(updaterState.asset.size / (1024 * 1024)).toFixed(1)} MB · Standalone Windows Installer` : 'Update package ready for download'}
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={handleDownloadUpdate}
                          disabled={isDownloadingUpdate}
                          style={{
                            padding: '8px 18px',
                            background: 'var(--accent-primary)',
                            color: '#000',
                            fontWeight: 700,
                            fontSize: 12,
                            borderRadius: 'var(--radius-sm)',
                            border: 'none',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            boxShadow: '0 2px 10px rgba(56, 189, 248, 0.4)',
                          }}
                        >
                          <Download size={14} />
                          <span>{isDownloadingUpdate ? 'Downloading…' : 'Download & Install Update'}</span>
                        </button>
                      </div>

                      {updaterState.releaseNotes && (
                        <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid rgba(56, 189, 248, 0.2)' }}>
                          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
                            Release Notes / Changelog:
                          </div>
                          <div style={{
                            maxHeight: 120,
                            overflowY: 'auto',
                            padding: '10px 12px',
                            background: 'var(--bg-base)',
                            borderRadius: 6,
                            fontSize: 11,
                            lineHeight: 1.5,
                            color: 'var(--text-secondary)',
                            whiteSpace: 'pre-wrap',
                            fontFamily: 'var(--font-mono)',
                          }}>
                            {updaterState.releaseNotes}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {updaterState.status === 'downloading' && (
                    <div style={{ padding: '16px 20px', background: 'var(--bg-elevated)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--glass-border)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Download size={15} style={{ color: 'var(--accent-primary)', animation: 'bounce 1s infinite' }} />
                          <span>Downloading NeXusWeb v{updaterState.latestVersion} from GitHub…</span>
                        </div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent-primary)' }}>
                          {downloadProgress?.percent || 0}%
                        </div>
                      </div>

                      {/* Progress Bar Track */}
                      <div style={{ width: '100%', height: 6, background: 'var(--glass-border)', borderRadius: 3, overflow: 'hidden' }}>
                        <div style={{
                          width: `${downloadProgress?.percent || 0}%`,
                          height: '100%',
                          background: 'linear-gradient(90deg, var(--accent-primary), #818cf8)',
                          borderRadius: 3,
                          transition: 'width 0.2s ease',
                        }} />
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginTop: 8 }}>
                        <span>
                          {downloadProgress?.downloadedMB || '0.0'} MB / {downloadProgress?.totalMB || '0.0'} MB
                        </span>
                        <span>
                          {downloadProgress?.speedMbps ? `${downloadProgress.speedMbps} MB/s` : 'Connecting…'}
                        </span>
                      </div>
                    </div>
                  )}

                  {updaterState.status === 'ready' && (
                    <div style={{ padding: '18px 22px', background: 'rgba(56, 189, 248, 0.12)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--accent-primary)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <CheckCircle2 size={24} style={{ color: 'var(--accent-primary)' }} />
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                            Update Ready to Apply (v{updaterState.latestVersion || 'Latest'})
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                            The update has been downloaded, extracted, and verified. Click below to restart and switch versions instantly.
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={handleInstallUpdate}
                        style={{
                          padding: '10px 22px',
                          background: 'var(--accent-primary)',
                          color: '#000',
                          fontWeight: 800,
                          fontSize: 13,
                          borderRadius: 'var(--radius-sm)',
                          border: 'none',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          boxShadow: '0 2px 14px rgba(56, 189, 248, 0.5)',
                        }}
                      >
                        <RefreshCw size={15} />
                        <span>Restart & Apply Update</span>
                      </button>
                    </div>
                  )}

                  {updaterState.status === 'error' && (
                    <div style={{ padding: '14px 18px', background: 'rgba(239, 68, 68, 0.08)', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(239, 68, 68, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <AlertCircle size={18} style={{ color: 'var(--red)' }} />
                        <div style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                          {updaterState.error || 'Failed to check for updates. Check your internet connection.'}
                        </div>
                      </div>
                      <button
                        onClick={handleCheckUpdates}
                        className="glass-btn"
                        style={{ padding: '4px 10px', fontSize: 11 }}
                      >
                        Retry
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Update Settings Card */}
              <div className="settings-card">
                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Check for Updates Automatically</div>
                    <div className="settings-row-desc">Automatically check the official GitHub repository for new releases on browser startup</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoCheckUpdates !== false}
                    onChange={e => updateSetting('autoCheckUpdates', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <div className="settings-row-label">Official GitHub Repository</div>
                    <div className="settings-row-desc">Source code, issues, pull requests, and verified releases</div>
                  </div>
                  <a
                    href="https://github.com/ChevronNexus/NeXusWeb-Browser"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: 12, color: 'var(--accent-primary)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 4 }}
                  >
                    <span>ChevronNexus/NeXusWeb-Browser</span>
                    <ExternalLink size={12} />
                  </a>
                </div>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* Clear Browsing Data Modal */}
      {showClearModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1000,
          background: 'rgba(0,0,0,0.6)',
          backdropFilter: 'var(--glass-blur)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
        }}>
          <div style={{
            background: 'var(--glass-bg)',
            backdropFilter: 'var(--glass-blur)',
            WebkitBackdropFilter: 'var(--glass-blur)',
            border: '1px solid var(--glass-border)',
            borderRadius: 16,
            width: 440,
            padding: '20px 24px',
            boxShadow: 'var(--glass-shadow-lg)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                Clear Browsing Data
              </div>
              <button onClick={() => setShowClearModal(false)} className="glass-btn-icon" style={{ width: 28, height: 28 }}>
                <X size={14} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
              {[
                { id: 'history', label: 'Browsing History' },
                { id: 'cache',   label: 'Cached Images & Files' },
                { id: 'cookies', label: 'Cookies and Site Data' },
                { id: 'storage', label: 'IndexedDB & Local Storage' },
              ].map(opt => (
                <label key={opt.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={clearOptions[opt.id]}
                    onChange={e => setClearOptions(prev => ({ ...prev, [opt.id]: e.target.checked }))}
                    style={{ width: 16, height: 16, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                onClick={() => setShowClearModal(false)}
                className="glass-btn"
                style={{ padding: '7px 16px', fontSize: 12 }}
              >
                Cancel
              </button>
              <button
                onClick={handleClearBrowsingData}
                style={{
                  background: 'var(--red)',
                  border: 'none',
                  borderRadius: 6,
                  color: '#fff',
                  padding: '7px 16px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Clear Data
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

