import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  Shield, Activity, Zap, Palette, Search, Power, Languages, Download,
  Glasses, Wrench, RotateCcw, Puzzle, Globe, ExternalLink, X, Key,
  RefreshCw, Sparkles, BookOpen, Film, Wifi, SlidersHorizontal,
  CheckCircle2, AlertCircle, Upload, Trash2, Lock, Info, ChevronRight,
  BatteryCharging, Terminal, Eye, FolderOpen, Layers, AlertTriangle
} from 'lucide-react'
import logoImg from '../assets/logo.png'

const NAV_GROUPS = [
  {
    title: 'You & Sync',
    items: [
      { id: 'sync', label: 'Sync & Cloud Vault', icon: RefreshCw, badge: 'E2EE' },
      { id: 'passwords', label: 'Passwords & Autofill', icon: Key, badge: 'Vault' },
    ],
  },
  {
    title: 'Privacy & Network',
    items: [
      { id: 'privacy', label: 'Privacy & Shields', icon: Shield },
      { id: 'network', label: 'Network, VPN & Proxy', icon: Wifi, badge: 'Live' },
    ],
  },
  {
    title: 'Appearance & Browsing',
    items: [
      { id: 'appearance', label: 'Appearance & Themes', icon: Palette },
      { id: 'tabs', label: 'Tabs, Search & Startup', icon: Layers },
      { id: 'languages', label: 'Languages & Downloads', icon: Languages },
    ],
  },
  {
    title: 'Reading & Media',
    items: [
      { id: 'reader', label: 'Reader View', icon: BookOpen },
      { id: 'media', label: 'Media & Documents', icon: Film },
    ],
  },
  {
    title: 'Power & Dev Tools',
    items: [
      { id: 'performance', label: 'Performance & Energy', icon: Activity },
      { id: 'extensions', label: 'Extensions & Add-ons', icon: Puzzle },
      { id: 'developer', label: 'Developer & Localhost', icon: Terminal },
    ],
  },
  {
    title: 'Accessibility & System',
    items: [
      { id: 'accessibility', label: 'Accessibility', icon: Glasses },
      { id: 'system', label: 'System & Diagnostics', icon: Wrench },
      { id: 'updates', label: 'Updates & Releases', icon: Download, badge: 'GitHub' },
      { id: 'reset', label: 'Reset Settings', icon: RotateCcw },
    ],
  },
]

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items)
const VALID_SECTIONS = new Set(ALL_NAV_ITEMS.map((i) => i.id))

function normalizeSection(sec) {
  if (sec === 'about') return 'updates'
  if (sec === 'filestudio') return 'media'
  if (sec === 'nexusapp') return 'developer'
  if (sec === 'search' || sec === 'startup') return 'tabs'
  if (sec === 'downloads') return 'languages'
  return VALID_SECTIONS.has(sec) ? sec : 'privacy'
}

const SEARCH_ENGINES = [
  { id: 'duckduckgo', name: 'DuckDuckGo (Privacy Default)', url: 'https://duckduckgo.com/?q={query}' },
  { id: 'brave', name: 'Brave Search (Private)', url: 'https://search.brave.com/search?q={query}' },
  { id: 'google', name: 'Google', url: 'https://www.google.com/search?q={query}' },
  { id: 'bing', name: 'Bing', url: 'https://www.bing.com/search?q={query}' },
  { id: 'startpage', name: 'Startpage (Private Google)', url: 'https://www.startpage.com/search?q={query}' },
  { id: 'ecosia', name: 'Ecosia (Eco Search)', url: 'https://www.ecosia.org/search?q={query}' },
  { id: 'custom', name: 'Custom Query Template', url: '' },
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
  { id: 'quad9', name: 'Quad9 (9.9.9.9 — Threat Blocking)', url: 'https://dns.quad9.net/dns-query' },
  { id: 'google', name: 'Google Public DNS (8.8.8.8)', url: 'https://dns.google/dns-query' },
  { id: 'adguard', name: 'AdGuard Privacy DNS', url: 'https://dns.adguard.com/dns-query' },
  { id: 'custom', name: 'Custom Upstream DoH URL', url: '' },
]

const LANGUAGE_OPTIONS = [
  { id: 'en-US', label: 'English (United States)' },
  { id: 'en-GB', label: 'English (United Kingdom)' },
  { id: 'en-IN', label: 'English (India)' },
  { id: 'hi-IN', label: 'Hindi (हिन्दी)' },
  { id: 'es-ES', label: 'Spanish (Español)' },
  { id: 'fr-FR', label: 'French (Français)' },
  { id: 'de-DE', label: 'German (Deutsch)' },
  { id: 'ja-JP', label: 'Japanese (日本語)' },
]

// Cross-section live search index
const SEARCH_INDEX = [
  { section: 'sync', label: 'Zero-Knowledge E2EE Sync & 2FA', desc: 'Cloud vault, AES-256-GCM, offline TOTP QR', keywords: 'sync vault 2fa totp qr cloud' },
  { section: 'passwords', label: 'Passwords & AutoFill Vault', desc: 'Save logins, generator, security audit', keywords: 'password autofill vault login secret' },
  { section: 'privacy', label: 'AdBlock & Tracking Protection', desc: 'Strict / Standard / Off protection & whitelist', keywords: 'adblock tracker shield ads whitelist' },
  { section: 'privacy', label: 'YouTube Video Ad-Shield & Defuser', desc: 'Auto-skip pre-roll ads & bypass enforcement modals', keywords: 'youtube ad skip pre-roll defuser cosmetic' },
  { section: 'privacy', label: 'Cookies, GPC & Do Not Track', desc: 'Third-party cookie policy & privacy signals', keywords: 'cookie gpc dnt tracking privacy' },
  { section: 'privacy', label: 'Default Site Permissions', desc: 'Location, camera, microphone, notifications defaults', keywords: 'location camera mic microphone notifications permission' },
  { section: 'privacy', label: 'Clear Browsing Data', desc: 'History, cache, cookies, local storage', keywords: 'clear history cache cookies delete data' },
  { section: 'network', label: 'Zero-Restart Proxy Relay', desc: 'Direct, SG, UK, NL public relays or custom HTTP/HTTPS/SOCKS5', keywords: 'vpn proxy relay socks5 http sg uk nl ip' },
  { section: 'network', label: 'Default Network Mode', desc: 'Normal, LAN, Strict Offline, or Dev Mode', keywords: 'mode normal lan strict offline dev' },
  { section: 'network', label: 'DNS-over-HTTPS (DoH)', desc: 'Cloudflare, Quad9, Google, AdGuard DNS', keywords: 'dns doh cloudflare quad9 adguard' },
  { section: 'network', label: 'WebRTC IP-Leak Policy', desc: 'Prevent UDP IP leaks while using VPN/proxy', keywords: 'webrtc udp leak ip stun' },
  { section: 'appearance', label: 'Themes & Glass Blur', desc: 'Dark/light mode, accent presets, blur intensity', keywords: 'theme dark light color blur glass appearance' },
  { section: 'appearance', label: 'UI Density & Chrome Bars', desc: 'Compact density, bookmarks bar, status bar, RAM badge', keywords: 'density compact bookmarks status bar ram badge clock' },
  { section: 'tabs', label: 'Search Engine & Suggestions', desc: 'Default search provider, custom query URL, omnibox', keywords: 'search engine duckduckgo google brave bing omnibox address' },
  { section: 'tabs', label: 'Tab Behavior & Close Guards', desc: 'New tab placement, middle-click close, confirm multi-close', keywords: 'tab middle click confirm close pin duplicate' },
  { section: 'tabs', label: 'On Startup & Session Restore', desc: 'Home dashboard, restore tabs, or custom startup URL', keywords: 'startup restore session homepage newtab' },
  { section: 'languages', label: 'Language, Spellcheck & Translate', desc: 'Preferred language, spellcheck, translate prompt, 24h clock', keywords: 'language spellcheck translate locale 24h clock time' },
  { section: 'languages', label: 'Downloads Folder & Streams', desc: 'Save location, ask before saving, parallel download streams', keywords: 'download folder path stream auto open' },
  { section: 'reader', label: 'Reader View Typography', desc: 'Font family, size, line spacing, theme & width', keywords: 'reader font typography theme spacing width' },
  { section: 'media', label: 'Autoplay & Video Codecs', desc: 'Autoplay policy, prefer H.264/VP9 over AV1, Auto-PiP', keywords: 'autoplay video audio av1 vp9 h264 pip media' },
  { section: 'media', label: 'Universal Document Studio', desc: 'PDF, DOCX, XLSX, HEIC, Markdown, ZIP viewer', keywords: 'pdf docx xlsx heic markdown zip viewer document' },
  { section: 'performance', label: 'Low-RAM Mode & Trim Memory', desc: 'V8 heap cap, disk cache cap, working-set compaction', keywords: 'ram memory low trim compact cache' },
  { section: 'performance', label: 'Hardware GPU Acceleration', desc: 'Toggle GPU process (saves ~150 MB on low-end PCs)', keywords: 'gpu hardware acceleration low end pc' },
  { section: 'performance', label: 'Tab Hibernation & Energy Saver', desc: 'Sleep inactive tabs, battery timer throttling, preloading', keywords: 'sleep hibernate energy battery preload saver' },
  { section: 'extensions', label: 'Chrome & Edge Extensions', desc: 'Developer mode, Private Den policy, store links', keywords: 'extension chrome edge crx store addon' },
  { section: 'developer', label: 'Port Radar & Scan Interval', desc: 'Local dev server discovery & toast alerts', keywords: 'port localhost vite scan radar dev' },
  { section: 'developer', label: 'Embedded Terminal Shell', desc: 'PowerShell, CMD, Git Bash, or WSL default shell', keywords: 'terminal shell powershell cmd bash wsl' },
  { section: 'accessibility', label: 'Text Scale, Contrast & Motion', desc: 'Font scaling, high contrast, dyslexic font, color filters', keywords: 'accessibility contrast font dyslexic motion focus caret' },
  { section: 'system', label: 'Default Browser & Diagnostics', desc: 'System integration, background watcher, data folder', keywords: 'default browser diagnostics watcher log system' },
  { section: 'system', label: 'Backup & Restore Settings', desc: 'Export or import full preferences JSON file', keywords: 'export import backup json restore preferences' },
  { section: 'updates', label: 'Updates & GitHub Releases', desc: 'Check for NeXusWeb V11.x updates on GitHub', keywords: 'update release github version check' },
  { section: 'reset', label: 'Reset All Settings', desc: 'Restore factory defaults safely', keywords: 'reset factory default restore' },
]

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!checked}
      aria-label={label}
      className={`settings-toggle ${checked ? 'checked' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="settings-toggle-knob" />
    </button>
  )
}

function StatusChip({ kind = 'active', children }) {
  return <span className={`settings-chip settings-chip-${kind}`}>{children}</span>
}

function SettingRow({ label, desc, chip, chipKind, control }) {
  return (
    <div className="settings-row">
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="settings-row-label">
          <span>{label}</span>
          {chip && <StatusChip kind={chipKind}>{chip}</StatusChip>}
        </div>
        {desc && <div className="settings-row-desc">{desc}</div>}
      </div>
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8 }}>{control}</div>
    </div>
  )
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
  const [activeSection, setActiveSection] = useState(() => normalizeSection(initialSection))
  const [searchQuery, setSearchQuery] = useState('')
  const importInputRef = useRef(null)

  const [settings, setSettings] = useState({
    // Search & Startup
    searchEngine: { id: 'duckduckgo', name: 'DuckDuckGo (Privacy Default)', url: 'https://duckduckgo.com/?q={query}' },
    customSearchUrl: '',
    omniboxSuggestions: true,
    startupAction: 'newtab',
    customStartupUrl: '',
    restoreLastSession: false,
    // Tabs & UI
    uiDensity: 'comfortable',
    tabOpenNextToActive: true,
    confirmCloseMultiTabs: true,
    middleClickCloseTab: true,
    showBookmarksBar: false,
    showStatusBarRam: true,
    showStatusBarPorts: true,
    blurIntensity: 'medium',
    // Languages & Downloads
    browserLanguage: 'en-US',
    spellcheckEnabled: true,
    offerTranslate: false,
    clock24Hour: false,
    askDownloadPath: false,
    downloadPath: 'Downloads (OS Default)',
    autoOpenDownloads: false,
    downloadThreads: 8,
    // Privacy & Shields
    adblockLevel: 'strict',
    youtubeAdShield: true,
    antiAdblockDefuser: true,
    youtubeCleanLayout: true,
    cosmeticFiltering: true,
    adblockWhitelist: [],
    cookiePolicy: 'block-third-party',
    httpsOnly: true,
    sendGpcHeader: true,
    sendDntHeader: true,
    fingerprintLevel: 'standard',
    permLocation: 'ask',
    permCamera: 'ask',
    permMic: 'ask',
    permNotifications: 'ask',
    // Network & VPN
    defaultMode: 'normal',
    dohProvider: 'cloudflare',
    customDohUrl: '',
    webrtcPolicy: 'default_public_interface_only',
    webrtcShieldEnabled: true,
    // Reader
    readerFont: 'merriweather',
    readerFontSize: 19,
    readerLineHeight: 1.85,
    readerTheme: 'dark',
    readerMaxWidth: 780,
    readerViewMode: 'clean',
    // Media
    autoplayPolicy: 'block-audio',
    preferH264OverAv1: true,
    autoPipOnTabSwitch: false,
    defaultMediaSpeed: 1,
    // Performance & Energy
    lowRamMode: true,
    hardwareAcceleration: true,
    energySaverMode: false,
    pagePreloading: 'standard',
    tabSuspenderEnabled: true,
    tabSuspenderMinutes: 30,
    tabSuspenderWhitelist: 'localhost, 127.0.0.1',
    // Extensions
    extensionDevMode: true,
    extensionsInPrivateDen: false,
    // Developer
    backgroundWatcher: true,
    portScanInterval: 10,
    portScanRange: 'web',
    portNotifyToast: true,
    terminalShell: 'powershell',
    terminalFontSize: 13,
    // Accessibility
    highContrastMode: false,
    textScalePercent: 100,
    dyslexicFont: false,
    reduceMotion: false,
    neonFocusRings: true,
    colorFilter: 'none',
    caretBrowsing: false,
    screenReaderOptimized: false,
    // Updates
    autoCheckUpdates: true,
  })

  // Live Network / Proxy Relay State
  const [proxyConfig, setProxyConfig] = useState({ mode: 'direct', region: 'direct' })
  const [customProxyInput, setCustomProxyInput] = useState('')
  const [ipResult, setIpResult] = useState(null)
  const [checkingIp, setCheckingIp] = useState(false)

  // Clear Data Modal
  const [showClearModal, setShowClearModal] = useState(false)
  const [clearOptions, setClearOptions] = useState({
    history: true,
    cache: true,
    cookies: true,
    storage: false,
  })

  // Whitelist / Memory / Default Browser / Updates
  const [whitelistInput, setWhitelistInput] = useState('')
  const [adblockStats, setAdblockStats] = useState({ adsBlocked: 0, trackersBlocked: 0, youtubeAdsSkipped: 0, httpsUpgrades: 0 })
  const [isDefaultBrowser, setIsDefaultBrowser] = useState(false)
  const [trimmingRam, setTrimmingRam] = useState(false)
  const [ramStats, setRamStats] = useState(null)
  const [updaterState, setUpdaterState] = useState({
    status: 'idle',
    currentVersion: '11.0.0',
    latestVersion: '11.0.0',
    isUpdateAvailable: false,
    githubRepo: 'https://github.com/ChevronNexus/NeXusWeb-Browser',
  })
  const [checkingUpdates, setCheckingUpdates] = useState(false)

  useEffect(() => {
    setActiveSection(normalizeSection(initialSection))
  }, [initialSection])

  useEffect(() => {
    window.nexus?.settings?.get?.().then((s) => {
      if (s) setSettings((prev) => ({ ...prev, ...s }))
    }).catch(() => {})
    window.nexus?.proxy?.getConfig?.().then((conf) => {
      if (conf) {
        setProxyConfig(conf)
        if (conf.mode === 'custom' && conf.proxyRules) setCustomProxyInput(conf.proxyRules)
      }
    }).catch(() => {})
    window.nexus?.adblock?.getStats?.().then((st) => st && setAdblockStats(st)).catch(() => {})
    window.nexus?.system?.isDefaultBrowser?.().then((d) => setIsDefaultBrowser(!!d)).catch(() => {})
    window.nexus?.memory?.getStats?.().then((m) => m && setRamStats(m)).catch(() => {})
    window.nexus?.updater?.getState?.().then((st) => st && setUpdaterState((prev) => ({ ...prev, ...st }))).catch(() => {})
  }, [])

  const updateSetting = async (key, val) => {
    setSettings((prev) => ({ ...prev, [key]: val }))
    try {
      await window.nexus?.settings?.update?.({ [key]: val })
    } catch (e) {}

    if (key === 'highContrastMode') document.documentElement.classList.toggle('high-contrast-mode', !!val)
    if (key === 'textScalePercent') document.documentElement.style.fontSize = `${(val / 100) * 16}px`
    if (key === 'reduceMotion') document.documentElement.classList.toggle('reduce-motion-mode', !!val)
    if (key === 'dyslexicFont') document.documentElement.classList.toggle('dyslexic-font-mode', !!val)
  }

  const handleSelectRelay = async (region) => {
    const res = await window.nexus?.proxy?.setMode?.(region)
    if (res?.success) {
      setProxyConfig({ mode: region === 'direct' ? 'direct' : 'relay', region, isThirdParty: region !== 'direct' })
      onToast?.(region === 'direct' ? 'Switched to Direct route (zero restart)' : `Switched live to ${region.toUpperCase()} public relay`, 'success')
      setIpResult(null)
    } else {
      onToast?.(res?.error || 'Could not switch proxy relay', 'error')
    }
  }

  const handleApplyCustomProxy = async (e) => {
    e?.preventDefault()
    const val = customProxyInput.trim()
    if (!val) return handleSelectRelay('direct')
    const res = await window.nexus?.proxy?.setCustom?.(val)
    if (res?.success) {
      setProxyConfig({ mode: 'custom', region: 'custom', proxyRules: val, isThirdParty: false })
      onToast?.('Custom proxy applied live (zero restart)', 'success')
      setIpResult(null)
    } else {
      onToast?.(res?.error || 'Use http://, https://, or socks5://', 'error')
    }
  }

  const handleCheckIp = async () => {
    setCheckingIp(true)
    try {
      const res = await window.nexus?.proxy?.checkIp?.()
      setIpResult(res || { success: false, error: 'No response' })
    } catch (e) {
      setIpResult({ success: false, error: e.message })
    } finally {
      setCheckingIp(false)
    }
  }

  const handleCompactRam = async () => {
    setTrimmingRam(true)
    try {
      const res = await window.nexus?.memory?.clean?.()
      const fresh = await window.nexus?.memory?.getStats?.()
      if (fresh) setRamStats(fresh)
      onToast?.(`Compacted memory (freed ${res?.freedMB ?? 0} MB WS)`, 'success')
    } catch (e) {
      onToast?.('Could not compact memory', 'error')
    } finally {
      setTrimmingRam(false)
    }
  }

  const handleAddWhitelist = () => {
    const d = whitelistInput.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0]
    if (!d) return
    const cur = Array.isArray(settings.adblockWhitelist) ? settings.adblockWhitelist : []
    if (!cur.includes(d)) {
      updateSetting('adblockWhitelist', [...cur, d])
      setWhitelistInput('')
      onToast?.(`Added ${d} to whitelist`, 'success')
    }
  }

  const handleRemoveWhitelist = (domain) => {
    const cur = Array.isArray(settings.adblockWhitelist) ? settings.adblockWhitelist : []
    updateSetting('adblockWhitelist', cur.filter((d) => d !== domain))
    onToast?.(`Removed ${domain}`, 'info')
  }

  const handleExportBackup = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(settings, null, 2))
    const a = document.createElement('a')
    a.href = dataStr
    a.download = `NeXusWeb-V11-Settings-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    onToast?.('Settings exported to JSON', 'success')
  }

  const handleImportBackup = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'))
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('JSON must be a settings object')
        }
        setSettings((prev) => ({ ...prev, ...parsed }))
        await window.nexus?.settings?.update?.(parsed)
        onToast?.('Settings imported and saved', 'success')
      } catch (err) {
        onToast?.(`Import failed: ${err.message}`, 'error')
      } finally {
        e.target.value = ''
      }
    }
    reader.readAsText(file)
  }

  const handleClearData = async () => {
    await window.nexus?.history?.clear?.()
    setShowClearModal(false)
    onToast?.('Selected browsing history cleared', 'success')
  }

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true)
    try {
      const res = await window.nexus?.updater?.check?.()
      if (res) setUpdaterState((prev) => ({ ...prev, ...res }))
      onToast?.(res?.isUpdateAvailable ? `Update v${res.latestVersion} available!` : 'No newer release detected for V11.0.0', 'info')
    } catch (e) {
      onToast?.('Update check failed: ' + e.message, 'error')
    } finally {
      setCheckingUpdates(false)
    }
  }

  const handleResetDefaults = async () => {
    if (!window.confirm('Restore all NeXusWeb settings to factory defaults?')) return
    const reset = await window.nexus?.settings?.reset?.()
    if (reset) setSettings((prev) => ({ ...prev, ...reset }))
    onToast?.('Settings restored to factory defaults', 'success')
  }

  const searchHits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    return SEARCH_INDEX.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.desc.toLowerCase().includes(q) ||
        item.keywords.includes(q)
    )
  }, [searchQuery])

  const selectStyle = {
    background: 'var(--bg-surface)',
    border: '1px solid var(--glass-border)',
    borderRadius: 8,
    color: 'var(--text-primary)',
    padding: '6px 10px',
    fontSize: 12,
    outline: 'none',
    minWidth: 180,
  }

  const inputStyle = {
    background: 'var(--bg-surface)',
    border: '1px solid var(--glass-border)',
    borderRadius: 8,
    color: 'var(--text-primary)',
    padding: '6px 10px',
    fontSize: 12,
    outline: 'none',
  }

  return (
    <div className="full-settings-view">
      {/* Grouped Modern Sidebar */}
      <div className="settings-sidebar-nav" style={{ overflowY: 'auto', paddingBottom: 20 }}>
        <div style={{ padding: '0 16px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--glass-border)', marginBottom: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <img src={logoImg} alt="" style={{ width: 22, height: 22, borderRadius: 5 }} onError={(e) => { e.target.style.display = 'none' }} />
            <span style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary)' }}>Settings</span>
          </div>
          <span className="glass-pill" style={{ fontSize: 9.5, fontWeight: 700, color: 'var(--accent-primary)' }}>
            v11.0.0
          </span>
        </div>

        {/* Live Search */}
        <div style={{ padding: '4px 10px 8px' }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            background: 'var(--bg-surface)',
            border: '1px solid var(--glass-border)',
            borderRadius: 9,
            padding: '6px 9px',
          }}>
            <Search size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            <input
              type="text"
              placeholder="Search all settings…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: 12, outline: 'none', width: '100%' }}
            />
            {searchQuery && (
              <X size={12} style={{ cursor: 'pointer', color: 'var(--text-muted)' }} onClick={() => setSearchQuery('')} />
            )}
          </div>
        </div>

        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <div className="settings-group-label">{group.title}</div>
            {group.items.map((item) => {
              const IconComp = item.icon
              const isActive = !searchQuery.trim() && activeSection === item.id
              return (
                <button
                  key={item.id}
                  className={`settings-nav-btn ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    setActiveSection(item.id)
                    setSearchQuery('')
                  }}
                >
                  <IconComp size={15} style={{ color: isActive ? 'var(--accent-primary)' : 'inherit', flexShrink: 0 }} />
                  <span style={{ flex: 1, textAlign: 'left', fontSize: 12.5 }}>{item.label}</span>
                  {item.badge && (
                    <span className="glass-pill" style={{ fontSize: 8.5, fontWeight: 700, padding: '1px 5px', color: item.badge === 'Live' ? '#16a34a' : 'var(--accent-primary)' }}>
                      {item.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        ))}

        <div className="settings-sidebar-divider" />
        <button
          className="settings-nav-btn"
          onClick={() => {
            onClose?.()
            onOpenPanel?.('about')
          }}
        >
          <Globe size={15} style={{ flexShrink: 0 }} />
          <span style={{ flex: 1, textAlign: 'left', fontSize: 12.5 }}>About NeXusWeb</span>
          <ExternalLink size={11} style={{ opacity: 0.6 }} />
        </button>
      </div>

      {/* Main Content */}
      <div className="settings-main-content custom-scrollbar">
        <div className="settings-content-wrapper">
          <div className="settings-topbar">
            <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <SlidersHorizontal size={13} />
              <span>{searchQuery.trim() ? `Search results for "${searchQuery.trim()}" (${searchHits.length})` : ALL_NAV_ITEMS.find((i) => i.id === activeSection)?.label || 'Settings'}</span>
              <span style={{ opacity: 0.45 }}>•</span>
              <StatusChip kind="active">Saved to SQLite</StatusChip>
            </div>
            <button onClick={onClose} className="glass-btn-icon" style={{ width: 32, height: 32, borderRadius: '50%' }} title="Close Settings (Esc)">
              <X size={16} />
            </button>
          </div>

          {/* ── LIVE CROSS-SECTION SEARCH RESULTS ────────────────────────── */}
          {searchQuery.trim() ? (
            <div>
              <div className="settings-section-heading">
                <Search size={20} style={{ color: 'var(--accent-primary)' }} />
                <span>Matching Settings</span>
              </div>
              {searchHits.length === 0 ? (
                <div className="settings-card" style={{ alignItems: 'center', padding: 32, color: 'var(--text-muted)', fontSize: 13 }}>
                  No settings matched “{searchQuery.trim()}”. Try “proxy”, “ram”, “youtube”, “language”, or “gpu”.
                </div>
              ) : (
                <div className="settings-search-results">
                  {searchHits.map((hit, idx) => (
                    <button
                      key={`${hit.section}-${idx}`}
                      className="settings-search-hit"
                      onClick={() => {
                        setActiveSection(hit.section)
                        setSearchQuery('')
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 700 }}>{hit.label}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>{hit.desc}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--accent-primary)', fontSize: 11, fontWeight: 600 }}>
                        <span>{ALL_NAV_ITEMS.find((i) => i.id === hit.section)?.label}</span>
                        <ChevronRight size={14} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* ── 1. SYNC & CLOUD VAULT ──────────────────────────────── */}
              {activeSection === 'sync' && (
                <div>
                  <div className="settings-section-heading">
                    <RefreshCw size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Sync & Cloud Vault</span>
                  </div>
                  <div className="settings-section-subtitle">
                    Local-first SQLite storage with offline RFC 6238 2FA QR and planned E2EE server transport.
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Sovereign Vault</span><StatusChip kind="active">Offline 2FA Ready</StatusChip></div>
                    <SettingRow
                      label="ChevronNexus Sync Manager"
                      desc="Generate offline TOTP 2FA QR codes and manage paired devices (cloud transport lands in V11.5)."
                      control={
                        <button onClick={() => { onClose?.(); onOpenPanel?.('sync') }} className="glass-btn-primary" style={{ padding: '7px 14px', fontSize: 12 }}>
                          Open Sync Modal
                        </button>
                      }
                    />
                    <SettingRow
                      label="Default Sync Server URL"
                      desc="Self-hostable loopback endpoint used when Sync transport is enabled."
                      control={<span className="glass-pill" style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>http://127.0.0.1:8080</span>}
                    />
                  </div>
                </div>
              )}

              {/* ── 2. PASSWORDS & AUTOFILL ────────────────────────────── */}
              {activeSection === 'passwords' && (
                <div>
                  <div className="settings-section-heading">
                    <Key size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Passwords & Autofill</span>
                  </div>
                  <div className="settings-section-subtitle">
                    Credentials encrypted via OS keyring backed by SQLite metadata.
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Credential Vault</span><StatusChip kind="active">OS Keyring</StatusChip></div>
                    <SettingRow
                      label="Manage Saved Passwords"
                      desc="View, audit, generate, import, and export encrypted logins."
                      control={
                        <button onClick={() => { onClose?.(); onOpenPanel?.('passwords') }} className="glass-btn-primary" style={{ padding: '7px 14px', fontSize: 12 }}>
                          Open Password Vault
                        </button>
                      }
                    />
                    <SettingRow
                      label="Offer to save passwords"
                      desc="Prompt when signing in on new websites."
                      chip="V11.5" chipKind="v115"
                      control={<Toggle checked={settings.offerSavePasswords !== false} onChange={(v) => updateSetting('offerSavePasswords', v)} label="Offer to save passwords" />}
                    />
                    <SettingRow
                      label="Require OS unlock before revealing secrets"
                      desc="Keep vault entries masked until explicitly unlocked."
                      chip="V11.5" chipKind="v115"
                      control={<Toggle checked={!!settings.requireVaultUnlock} onChange={(v) => updateSetting('requireVaultUnlock', v)} label="Require OS unlock" />}
                    />
                  </div>
                </div>
              )}

              {/* ── 3. PRIVACY & SHIELDS ───────────────────────────────── */}
              {activeSection === 'privacy' && (
                <div>
                  <div className="settings-section-heading">
                    <Shield size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Privacy & Shields</span>
                  </div>
                  <div className="settings-section-subtitle">
                    Ad-Shield preferences are saved now; full network/path enforcement and live counters activate inside the V11.5 built-in Chromium runtime.
                  </div>

                  {/* Stats banner */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 16 }}>
                    {[
                      { label: 'Ads Blocked', val: adblockStats.adsBlocked || 0, color: 'var(--accent-primary)' },
                      { label: 'Trackers', val: adblockStats.trackersBlocked || 0, color: '#a855f7' },
                      { label: 'YT Skipped', val: adblockStats.youtubeAdsSkipped || 0, color: 'var(--green)' },
                      { label: 'HTTPS Upgrades', val: adblockStats.httpsUpgrades || 0, color: '#d97706' },
                    ].map((s) => (
                      <div key={s.label} className="settings-card" style={{ marginBottom: 0, alignItems: 'center', padding: '12px 10px', gap: 2 }}>
                        <div style={{ fontSize: 19, fontWeight: 800, color: s.color, fontFamily: 'var(--font-mono)' }}>{s.val}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{s.label}</div>
                      </div>
                    ))}
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-title"><span>Ad-Shield & Content Blocking</span><StatusChip kind="v115">Runtime: V11.5</StatusChip></div>
                    <SettingRow
                      label="AdBlock & Tracking Protection Level"
                      desc="Blocks intrusive banners, trackers, and cryptominers while keeping Google Sign-In & Turnstile working."
                      control={
                        <select value={settings.adblockLevel} onChange={(e) => updateSetting('adblockLevel', e.target.value)} style={selectStyle}>
                          <option value="strict">Strict (Ads & Trackers)</option>
                          <option value="standard">Standard (Balanced)</option>
                          <option value="off">Off (Disabled)</option>
                        </select>
                      }
                    />
                    <SettingRow
                      label="YouTube Video Ad-Shield"
                      desc="Fast-forward and auto-skip pre-roll, mid-roll, and overlay ads."
                      control={<Toggle checked={settings.youtubeAdShield !== false} onChange={(v) => updateSetting('youtubeAdShield', v)} label="YouTube Video Ad-Shield" />}
                    />
                    <SettingRow
                      label="YouTube Anti-Adblock Defuser"
                      desc="Dismiss enforcement modals safely without closing unrelated menus."
                      control={<Toggle checked={settings.antiAdblockDefuser !== false} onChange={(v) => updateSetting('antiAdblockDefuser', v)} label="YouTube Anti-Adblock Defuser" />}
                    />
                    <SettingRow
                      label="Universal Cosmetic Element Hiding"
                      desc="Inject clean CSS to collapse sponsored slots and ad containers."
                      control={<Toggle checked={settings.cosmeticFiltering !== false} onChange={(v) => updateSetting('cosmeticFiltering', v)} label="Universal Cosmetic Element Hiding" />}
                    />
                    <div style={{ borderTop: '1px solid rgba(148,163,184,0.12)', paddingTop: 12 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>AdBlock Domain Whitelist</div>
                      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                        <input type="text" value={whitelistInput} onChange={(e) => setWhitelistInput(e.target.value)} placeholder="e.g. example.com" style={{ ...inputStyle, flex: 1 }} onKeyDown={(e) => e.key === 'Enter' && handleAddWhitelist()} />
                        <button onClick={handleAddWhitelist} className="glass-btn-primary" style={{ padding: '6px 12px', fontSize: 12 }}>Add</button>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {(settings.adblockWhitelist || []).length === 0 ? (
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>No whitelisted domains.</span>
                        ) : (
                          settings.adblockWhitelist.map((d) => (
                            <span key={d} className="glass-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
                              {d}
                              <X size={11} style={{ cursor: 'pointer' }} onClick={() => handleRemoveWhitelist(d)} />
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-title"><span>Cookies, Signals & Fingerprinting</span><StatusChip kind="v115">Runtime: V11.5</StatusChip></div>
                    <SettingRow
                      label="Cookie Policy"
                      desc="Control how third-party tracking cookies are handled across tabs."
                      control={
                        <select value={settings.cookiePolicy} onChange={(e) => updateSetting('cookiePolicy', e.target.value)} style={selectStyle}>
                          <option value="block-third-party">Block third-party cookies</option>
                          <option value="allow-all">Allow all cookies</option>
                          <option value="block-all">Block all cookies</option>
                        </select>
                      }
                    />
                    <SettingRow
                      label="HTTPS-Only Mode"
                      desc="Automatically upgrade insecure HTTP navigations when supported."
                      control={<Toggle checked={settings.httpsOnly !== false} onChange={(v) => updateSetting('httpsOnly', v)} label="HTTPS-Only Mode" />}
                    />
                    <SettingRow
                      label="Global Privacy Control (GPC)"
                      desc="Send Sec-GPC: 1 header telling websites not to sell or share data."
                      control={<Toggle checked={settings.sendGpcHeader !== false} onChange={(v) => updateSetting('sendGpcHeader', v)} label="Global Privacy Control" />}
                    />
                    <SettingRow
                      label="Do Not Track (DNT)"
                      desc="Send legacy DNT: 1 privacy preference header."
                      control={<Toggle checked={settings.sendDntHeader !== false} onChange={(v) => updateSetting('sendDntHeader', v)} label="Do Not Track" />}
                    />
                    <SettingRow
                      label="Fingerprint Protection Level"
                      desc="Balance privacy randomization against CAPTCHA / Google Sign-In compatibility."
                      control={
                        <select value={settings.fingerprintLevel} onChange={(e) => updateSetting('fingerprintLevel', e.target.value)} style={selectStyle}>
                          <option value="standard">Standard (Turnstile Safe)</option>
                          <option value="strict">Strict (Maximum Masking)</option>
                          <option value="off">Off</option>
                        </select>
                      }
                    />
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-title"><span>Default Site Permissions</span><StatusChip kind="v115">Runtime: V11.5</StatusChip></div>
                    {[
                      { key: 'permLocation', label: 'Location Access' },
                      { key: 'permCamera', label: 'Camera' },
                      { key: 'permMic', label: 'Microphone' },
                      { key: 'permNotifications', label: 'Notifications' },
                    ].map((p) => (
                      <SettingRow
                        key={p.key}
                        label={p.label}
                        control={
                          <select value={settings[p.key] || 'ask'} onChange={(e) => updateSetting(p.key, e.target.value)} style={{ ...selectStyle, minWidth: 140 }}>
                            <option value="ask">Ask every time</option>
                            <option value="block">Block by default</option>
                          </select>
                        }
                      />
                    ))}
                    <SettingRow
                      label="Clear Browsing Data"
                      desc="Purge saved history entries from local SQLite storage."
                      chip="Active" chipKind="active"
                      control={
                        <button onClick={() => setShowClearModal(true)} className="glass-btn" style={{ padding: '6px 12px', fontSize: 12, color: 'var(--red)', borderColor: 'rgba(239,68,68,0.35)' }}>
                          <Trash2 size={13} /> Clear Data…
                        </button>
                      }
                    />
                  </div>
                </div>
              )}

              {/* ── 4. NETWORK, VPN & PROXY (NEW) ──────────────────────── */}
              {activeSection === 'network' && (
                <div>
                  <div className="settings-section-heading">
                    <Wifi size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Network, VPN & Proxy</span>
                  </div>
                  <div className="settings-section-subtitle">
                    Zero-restart local Rust proxy relay with live exit-IP verification. Changes apply immediately without restarting NeXusWeb.
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-title">
                      <span>Zero-Restart Proxy Relay</span>
                      <StatusChip kind={proxyConfig.mode === 'custom' ? 'active' : proxyConfig.mode === 'relay' ? 'warn' : 'active'}>
                        {proxyConfig.mode === 'custom' ? 'CUSTOM LIVE' : proxyConfig.mode === 'relay' ? `PUBLIC RELAY: ${proxyConfig.region?.toUpperCase()}` : 'DIRECT'}
                      </StatusChip>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                      {[
                        { id: 'direct', label: 'Direct', desc: 'OS Network' },
                        { id: 'sg', label: 'Singapore', desc: 'Public Relay' },
                        { id: 'uk', label: 'UK', desc: 'Public Relay' },
                        { id: 'nl', label: 'Netherlands', desc: 'Unstable' },
                      ].map((n) => {
                        const active = n.id === 'direct' ? proxyConfig.mode === 'direct' : (proxyConfig.mode === 'relay' && proxyConfig.region === n.id)
                        return (
                          <button
                            key={n.id}
                            onClick={() => handleSelectRelay(n.id)}
                            className="glass-btn"
                            style={{
                              flexDirection: 'column',
                              padding: '9px 6px',
                              borderColor: active ? (n.id === 'direct' ? 'var(--accent-primary)' : '#d97706') : 'var(--glass-border)',
                              background: active ? (n.id === 'direct' ? 'rgba(0,212,255,0.12)' : 'rgba(245,158,11,0.14)') : 'var(--bg-surface)',
                            }}
                          >
                            <span style={{ fontSize: 12, fontWeight: 700 }}>{n.label}</span>
                            <span style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>{n.desc}</span>
                          </button>
                        )
                      })}
                    </div>

                    {proxyConfig.mode === 'relay' && (
                      <div style={{ display: 'flex', gap: 7, fontSize: 11, color: '#d97706', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.35)', borderRadius: 8, padding: '8px 10px' }}>
                        <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                        <span>Third-party public HTTPS proxy — avoid for banking, passwords, or sensitive logins. Owned WireGuard VPN lands in V11.5.</span>
                      </div>
                    )}

                    <form onSubmit={handleApplyCustomProxy} style={{ display: 'flex', gap: 8 }}>
                      <input type="text" value={customProxyInput} onChange={(e) => setCustomProxyInput(e.target.value)} placeholder="http://, https://, or socks5://host:port" style={{ ...inputStyle, flex: 1, fontFamily: 'var(--font-mono)' }} />
                      <button type="submit" className="glass-btn-primary" style={{ padding: '6px 14px', fontSize: 12 }}>Apply Live</button>
                      <button type="button" onClick={handleCheckIp} disabled={checkingIp} className="glass-btn" style={{ padding: '6px 12px', fontSize: 12 }}>
                        <RefreshCw size={12} className={checkingIp ? 'spin-anim' : ''} /> {checkingIp ? 'Checking…' : 'Test IP'}
                      </button>
                    </form>

                    {ipResult && (
                      <div style={{ fontSize: 11.5, padding: '8px 10px', borderRadius: 8, background: 'var(--bg-surface)', border: '1px solid var(--glass-border)', color: ipResult.success ? 'var(--text-primary)' : 'var(--red)', fontFamily: 'var(--font-mono)' }}>
                        {ipResult.success
                          ? `Exit IP: ${ipResult.ip} · ${ipResult.country || ''} ${ipResult.city ? `(${ipResult.city})` : ''} · ${ipResult.latencyMs}ms`
                          : ipResult.error || 'IP check failed'}
                      </div>
                    )}
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-title"><span>Modes, DNS & WebRTC</span></div>
                    <SettingRow
                      label="Active Network Mode"
                      desc="Switch between Normal web, LAN-only, Strict offline, or Dev mode."
                      chip="Active" chipKind="active"
                      control={
                        <select value={currentMode} onChange={(e) => { onModeChange?.(e.target.value); updateSetting('defaultMode', e.target.value) }} style={selectStyle}>
                          <option value="normal">Normal (All Websites)</option>
                          <option value="lan">LAN Only (Localhost & Private)</option>
                          <option value="strict">Strict (Offline / Blocked)</option>
                          <option value="dev">Dev (Local + Debugging)</option>
                        </select>
                      }
                    />
                    <SettingRow
                      label="DNS-over-HTTPS (DoH) Provider"
                      desc="Preferred encrypted DNS resolver profile."
                      chip="V11.5" chipKind="v115"
                      control={
                        <select value={settings.dohProvider} onChange={(e) => updateSetting('dohProvider', e.target.value)} style={selectStyle}>
                          {DOH_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      }
                    />
                    <SettingRow
                      label="WebRTC IP-Leak Protection"
                      desc="Prevent UDP IP leaks on proxy/VPN sessions (keep default if video calls fail)."
                      chip="V11.5" chipKind="v115"
                      control={
                        <select value={settings.webrtcPolicy || 'default_public_interface_only'} onChange={(e) => updateSetting('webrtcPolicy', e.target.value)} style={selectStyle}>
                          <option value="default">Default (Best Call Compatibility)</option>
                          <option value="default_public_interface_only">Public Interface Only</option>
                          <option value="disable_non_proxied_udp">Disable Non-Proxied UDP (Strict)</option>
                        </select>
                      }
                    />
                  </div>
                </div>
              )}

              {/* ── 5. APPEARANCE & THEMES ─────────────────────────────── */}
              {activeSection === 'appearance' && (
                <div>
                  <div className="settings-section-heading">
                    <Palette size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Appearance & Themes</span>
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Theme & Surfaces</span><StatusChip kind="active">Active</StatusChip></div>
                    <SettingRow
                      label="Color Mode"
                      desc="Switch between Light and Dark browser chrome instantly."
                      control={
                        <div style={{ display: 'flex', gap: 6 }}>
                          {['dark', 'light'].map((t) => (
                            <button
                              key={t}
                              onClick={() => { onThemeChange?.(t); updateSetting('theme', t) }}
                              className={currentTheme === t ? 'glass-btn-primary' : 'glass-btn'}
                              style={{ padding: '6px 14px', fontSize: 12, textTransform: 'capitalize' }}
                            >
                              {t}
                            </button>
                          ))}
                        </div>
                      }
                    />
                    <SettingRow
                      label="Accent Theme Preset"
                      desc="Visual style token saved to your profile."
                      control={
                        <select value={settings.themePreset || 'cyber-dark'} onChange={(e) => updateSetting('themePreset', e.target.value)} style={selectStyle}>
                          {THEME_OPTIONS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                        </select>
                      }
                    />
                    <SettingRow
                      label="UI Density"
                      desc="Adjust spacing in menus, drawers, and side panels."
                      control={
                        <select value={settings.uiDensity || 'comfortable'} onChange={(e) => updateSetting('uiDensity', e.target.value)} style={selectStyle}>
                          <option value="comfortable">Comfortable</option>
                          <option value="compact">Compact (More Content)</option>
                        </select>
                      }
                    />
                    <SettingRow
                      label="Glass Blur Intensity"
                      desc="Lower blur reduces GPU usage on older laptops."
                      control={
                        <select value={settings.blurIntensity || 'medium'} onChange={(e) => updateSetting('blurIntensity', e.target.value)} style={selectStyle}>
                          <option value="none">None (Fastest)</option>
                          <option value="subtle">Subtle</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                        </select>
                      }
                    />
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Toolbars & Status Bar</span></div>
                    <SettingRow label="Show Bookmarks Bar" desc="Display bookmarks bar beneath the address bar." control={<Toggle checked={!!settings.showBookmarksBar} onChange={(v) => updateSetting('showBookmarksBar', v)} label="Show Bookmarks Bar" />} />
                    <SettingRow label="Show RAM Pill in Status Bar" desc="Show live cached-PID memory usage readout." control={<Toggle checked={settings.showStatusBarRam !== false} onChange={(v) => updateSetting('showStatusBarRam', v)} label="Show RAM Pill" />} />
                    <SettingRow label="Show Active Dev Servers Badge" desc="Show local port count in the bottom status bar." control={<Toggle checked={settings.showStatusBarPorts !== false} onChange={(v) => updateSetting('showStatusBarPorts', v)} label="Show Dev Servers Badge" />} />
                  </div>
                </div>
              )}

              {/* ── 6. TABS, SEARCH & STARTUP (MERGED + NEW) ───────────── */}
              {activeSection === 'tabs' && (
                <div>
                  <div className="settings-section-heading">
                    <Layers size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Tabs, Search & Startup</span>
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Default Search Engine</span><StatusChip kind="active">Active</StatusChip></div>
                    <SettingRow
                      label="Address Bar Search Engine"
                      desc="Used when typing keywords into the omnibox or home search bar."
                      control={
                        <select
                          value={settings.searchEngine?.id || 'duckduckgo'}
                          onChange={(e) => {
                            const found = SEARCH_ENGINES.find((s) => s.id === e.target.value) || SEARCH_ENGINES[0]
                            updateSetting('searchEngine', found)
                          }}
                          style={selectStyle}
                        >
                          {SEARCH_ENGINES.map((eng) => <option key={eng.id} value={eng.id}>{eng.name}</option>)}
                        </select>
                      }
                    />
                    {settings.searchEngine?.id === 'custom' && (
                      <SettingRow
                        label="Custom Query URL"
                        desc="Include {query} placeholder (e.g. https://search.example/?q={query})."
                        control={<input type="text" value={settings.customSearchUrl || ''} onChange={(e) => updateSetting('customSearchUrl', e.target.value)} style={{ ...inputStyle, width: 260, fontFamily: 'var(--font-mono)' }} />}
                      />
                    )}
                    <SettingRow
                      label="Show search suggestions in Address Bar"
                      desc="Offer URL and history matches while typing."
                      control={<Toggle checked={settings.omniboxSuggestions !== false} onChange={(v) => updateSetting('omniboxSuggestions', v)} label="Show search suggestions" />}
                    />
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-title"><span>Tab Behavior</span></div>
                    <SettingRow label="Open new tabs next to active tab" desc="Place child tabs immediately after the tab that opened them." control={<Toggle checked={settings.tabOpenNextToActive !== false} onChange={(v) => updateSetting('tabOpenNextToActive', v)} label="Open next to active tab" />} />
                    <SettingRow label="Middle-click closes tab" desc="Click any tab with the scroll wheel to close it quickly." control={<Toggle checked={settings.middleClickCloseTab !== false} onChange={(v) => updateSetting('middleClickCloseTab', v)} label="Middle-click closes tab" />} />
                    <SettingRow label="Confirm before closing multiple tabs" desc="Warn when closing a window with more than one open tab." control={<Toggle checked={settings.confirmCloseMultiTabs !== false} onChange={(v) => updateSetting('confirmCloseMultiTabs', v)} label="Confirm closing multiple tabs" />} />
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-title"><span>On Startup</span></div>
                    <SettingRow
                      label="When NeXusWeb opens"
                      desc="Choose your starting workspace."
                      control={
                        <select value={settings.startupAction || 'newtab'} onChange={(e) => updateSetting('startupAction', e.target.value)} style={selectStyle}>
                          <option value="newtab">Open NeXusWeb Home Dashboard</option>
                          <option value="restore">Continue where you left off</option>
                          <option value="custom">Open a specific page</option>
                        </select>
                      }
                    />
                    {settings.startupAction === 'custom' && (
                      <SettingRow
                        label="Startup URL"
                        control={<input type="text" value={settings.customStartupUrl || ''} onChange={(e) => updateSetting('customStartupUrl', e.target.value)} placeholder="https://example.com" style={{ ...inputStyle, width: 260 }} />}
                      />
                    )}
                    <SettingRow label="Restore pinned tabs automatically" desc="Keep pinned workspace tabs across restarts." chip="V11.5" chipKind="v115" control={<Toggle checked={!!settings.restoreLastSession} onChange={(v) => updateSetting('restoreLastSession', v)} label="Restore pinned tabs" />} />
                  </div>
                </div>
              )}

              {/* ── 7. LANGUAGES & DOWNLOADS (NEW) ─────────────────────── */}
              {activeSection === 'languages' && (
                <div>
                  <div className="settings-section-heading">
                    <Languages size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Languages & Downloads</span>
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Languages & Region</span></div>
                    <SettingRow
                      label="Preferred Language"
                      desc="Sent as Accept-Language priority for multilingual websites."
                      control={
                        <select value={settings.browserLanguage || 'en-US'} onChange={(e) => updateSetting('browserLanguage', e.target.value)} style={selectStyle}>
                          {LANGUAGE_OPTIONS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                        </select>
                      }
                    />
                    <SettingRow label="Enable Spellcheck" desc="Underline misspelled words in text inputs." control={<Toggle checked={settings.spellcheckEnabled !== false} onChange={(v) => updateSetting('spellcheckEnabled', v)} label="Enable Spellcheck" />} />
                    <SettingRow label="Offer to translate foreign pages" desc="Prompt translation toolbar on non-preferred languages." chip="V11.5" chipKind="v115" control={<Toggle checked={!!settings.offerTranslate} onChange={(v) => updateSetting('offerTranslate', v)} label="Offer to translate pages" />} />
                    <SettingRow label="Use 24-hour clock on Home page" desc="Display HH:mm in 24-hour format instead of AM/PM." control={<Toggle checked={!!settings.clock24Hour} onChange={(v) => updateSetting('clock24Hour', v)} label="Use 24-hour clock" />} />
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-title"><span>Downloads</span></div>
                    <SettingRow label="Ask where to save each file" desc="Prompt before saving instead of using the default Downloads folder." control={<Toggle checked={!!settings.askDownloadPath} onChange={(v) => updateSetting('askDownloadPath', v)} label="Ask download location" />} />
                    <SettingRow label="Auto-open safe completed files" desc="Launch PDFs or downloads automatically when finished." control={<Toggle checked={!!settings.autoOpenDownloads} onChange={(v) => updateSetting('autoOpenDownloads', v)} label="Auto-open completed files" />} />
                    <SettingRow
                      label="Parallel Download Streams"
                      desc="Max range connections used by the built-in Rust downloader."
                      chip="Active" chipKind="active"
                      control={
                        <select value={Number(settings.downloadThreads || 8)} onChange={(e) => updateSetting('downloadThreads', Number(e.target.value))} style={{ ...selectStyle, minWidth: 130 }}>
                          <option value={1}>1 stream</option>
                          <option value={4}>4 streams</option>
                          <option value={8}>8 streams</option>
                          <option value={16}>16 streams</option>
                        </select>
                      }
                    />
                  </div>
                </div>
              )}

              {/* ── 8. READER VIEW ─────────────────────────────────────── */}
              {activeSection === 'reader' && (
                <div>
                  <div className="settings-section-heading">
                    <BookOpen size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Reader View & Typography</span>
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Typography Preferences</span><StatusChip kind="v115">Full Extract: V11.5</StatusChip></div>
                    <SettingRow
                      label="Reader Font"
                      control={
                        <select value={settings.readerFont || 'merriweather'} onChange={(e) => updateSetting('readerFont', e.target.value)} style={selectStyle}>
                          <option value="merriweather">Merriweather (Serif)</option>
                          <option value="inter">Inter (Sans-serif)</option>
                          <option value="georgia">Georgia (Classic Serif)</option>
                          <option value="mono">JetBrains Mono (Code)</option>
                        </select>
                      }
                    />
                    <SettingRow
                      label={`Font Size (${settings.readerFontSize || 19}px)`}
                      control={<input type="range" min={14} max={28} value={settings.readerFontSize || 19} onChange={(e) => updateSetting('readerFontSize', Number(e.target.value))} style={{ width: 150, accentColor: 'var(--accent-primary)' }} />}
                    />
                    <SettingRow
                      label={`Line Spacing (${settings.readerLineHeight || 1.85})`}
                      control={<input type="range" min={1.3} max={2.4} step={0.05} value={settings.readerLineHeight || 1.85} onChange={(e) => updateSetting('readerLineHeight', parseFloat(e.target.value))} style={{ width: 150, accentColor: 'var(--accent-primary)' }} />}
                    />
                    <SettingRow
                      label="Reader Theme"
                      control={
                        <select value={settings.readerTheme || 'dark'} onChange={(e) => updateSetting('readerTheme', e.target.value)} style={selectStyle}>
                          <option value="dark">Dark</option>
                          <option value="sepia">Sepia</option>
                          <option value="warm">Warm Paper</option>
                          <option value="light">Light</option>
                          <option value="oled">OLED Black</option>
                        </select>
                      }
                    />
                    <SettingRow
                      label="Column Width"
                      control={
                        <select value={Number(settings.readerMaxWidth || 780)} onChange={(e) => updateSetting('readerMaxWidth', Number(e.target.value))} style={selectStyle}>
                          <option value={640}>Narrow (640px)</option>
                          <option value={780}>Comfortable (780px)</option>
                          <option value={940}>Wide (940px)</option>
                        </select>
                      }
                    />
                  </div>
                </div>
              )}

              {/* ── 9. MEDIA & DOCUMENTS (UPGRADED) ────────────────────── */}
              {activeSection === 'media' && (
                <div>
                  <div className="settings-section-heading">
                    <Film size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Media & Documents</span>
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Playback & Autoplay</span><StatusChip kind="v115">Policy: V11.5</StatusChip></div>
                    <SettingRow
                      label="Autoplay Policy"
                      desc="Stop noisy videos from playing automatically when you open a tab."
                      control={
                        <select value={settings.autoplayPolicy || 'block-audio'} onChange={(e) => updateSetting('autoplayPolicy', e.target.value)} style={selectStyle}>
                          <option value="block-audio">Block audio autoplay (Default)</option>
                          <option value="block-all">Block all autoplay</option>
                          <option value="allow">Allow all autoplay</option>
                        </select>
                      }
                    />
                    <SettingRow label="Prefer H.264 / VP9 over AV1" desc="Reduces CPU spikes & battery drain on older laptops without AV1 hardware decode." control={<Toggle checked={settings.preferH264OverAv1 !== false} onChange={(v) => updateSetting('preferH264OverAv1', v)} label="Prefer H.264/VP9" />} />
                    <SettingRow label="Auto Picture-in-Picture on tab switch" desc="Pop out playing video when switching away from its tab." control={<Toggle checked={!!settings.autoPipOnTabSwitch} onChange={(v) => updateSetting('autoPipOnTabSwitch', v)} label="Auto PiP" />} />
                    <SettingRow
                      label="Default Video Playback Speed"
                      control={
                        <select value={Number(settings.defaultMediaSpeed || 1)} onChange={(e) => updateSetting('defaultMediaSpeed', parseFloat(e.target.value))} style={{ ...selectStyle, minWidth: 120 }}>
                          {[0.75, 1, 1.25, 1.5, 2].map((sp) => <option key={sp} value={sp}>{sp}x</option>)}
                        </select>
                      }
                    />
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Local Document Studio</span></div>
                    <SettingRow
                      label="Open Universal File Viewer"
                      desc="Inspect PDF, DOCX, Markdown, JSON, HEIC, and media files locally."
                      control={<button onClick={() => { onClose?.(); onOpenPanel?.('file-viewer') }} className="glass-btn" style={{ padding: '6px 12px', fontSize: 12 }}>Launch Viewer</button>}
                    />
                  </div>
                </div>
              )}

              {/* ── 10. PERFORMANCE & ENERGY (UPGRADED) ────────────────── */}
              {activeSection === 'performance' && (
                <div>
                  <div className="settings-section-heading">
                    <Activity size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Performance & Energy</span>
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title">
                      <span>Memory & GPU Tuning</span>
                      <StatusChip kind="active">{ramStats ? `${ramStats.appUsageMB} MB WS · ${ramStats.processCount} procs` : 'Active'}</StatusChip>
                    </div>
                    <SettingRow
                      label="Low-RAM Mode (Recommended for ≤ 8 GB PCs)"
                      desc="Caps JS heap to 512 MB and disk cache to 50 MB across WebViews."
                      chip="Restart" chipKind="restart"
                      control={<Toggle checked={settings.lowRamMode !== false} onChange={(v) => updateSetting('lowRamMode', v)} label="Low-RAM Mode" />}
                    />
                    <SettingRow
                      label="Hardware GPU Acceleration"
                      desc="Turn OFF to save ~140–180 MB GPU process RAM on low-end systems."
                      chip="Restart" chipKind="restart"
                      control={<Toggle checked={settings.hardwareAcceleration !== false} onChange={(v) => updateSetting('hardwareAcceleration', v)} label="Hardware GPU Acceleration" />}
                    />
                    <SettingRow
                      label="Compact Memory Now"
                      desc="Drops hidden WebView memory target to LOW and trims OS working-set pages immediately."
                      chip="Active" chipKind="active"
                      control={
                        <button onClick={handleCompactRam} disabled={trimmingRam} className="glass-btn-primary" style={{ padding: '6px 14px', fontSize: 12 }}>
                          {trimmingRam ? 'Trimming…' : 'Trim RAM Now'}
                        </button>
                      }
                    />
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-title"><span>Energy Saver & Preloading</span></div>
                    <SettingRow label="Energy Saver Mode" desc="Reduce visual animations and background activity to extend battery life." chip="V11.5" chipKind="v115" control={<Toggle checked={!!settings.energySaverMode} onChange={(v) => updateSetting('energySaverMode', v)} label="Energy Saver Mode" />} />
                    <SettingRow
                      label="Page Preloading"
                      desc="Preload likely links faster at the cost of extra RAM & bandwidth."
                      chip="V11.5" chipKind="v115"
                      control={
                        <select value={settings.pagePreloading || 'standard'} onChange={(e) => updateSetting('pagePreloading', e.target.value)} style={selectStyle}>
                          <option value="off">Off (Lowest RAM)</option>
                          <option value="standard">Standard</option>
                          <option value="extended">Extended (Fastest)</option>
                        </select>
                      }
                    />
                    <SettingRow label="Auto-Sleep Inactive Background Tabs" desc="Lower memory usage of idle tabs automatically." control={<Toggle checked={settings.tabSuspenderEnabled !== false} onChange={(v) => updateSetting('tabSuspenderEnabled', v)} label="Auto-Sleep Tabs" />} />
                    <SettingRow
                      label="Sleep Timeout"
                      control={
                        <select value={Number(settings.tabSuspenderMinutes || 30)} onChange={(e) => updateSetting('tabSuspenderMinutes', Number(e.target.value))} style={{ ...selectStyle, minWidth: 140 }}>
                          {[5, 15, 30, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}
                        </select>
                      }
                    />
                    <SettingRow
                      label="Never-Sleep Whitelist"
                      desc="Comma-separated hosts exempt from sleeping."
                      control={<input type="text" value={settings.tabSuspenderWhitelist || ''} onChange={(e) => updateSetting('tabSuspenderWhitelist', e.target.value)} style={{ ...inputStyle, width: 220, fontFamily: 'var(--font-mono)' }} />}
                    />
                  </div>
                </div>
              )}

              {/* ── 11. EXTENSIONS & ADD-ONS ───────────────────────────── */}
              {activeSection === 'extensions' && (
                <div>
                  <div className="settings-section-heading">
                    <Puzzle size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Extensions & Add-ons</span>
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Extension Policies</span><StatusChip kind="v115">Native .crx: V11.5</StatusChip></div>
                    <SettingRow
                      label="Open Extensions Manager"
                      desc="Browse Chrome Web Store / Edge Add-ons links and manage custom userscripts."
                      control={<button onClick={() => { onClose?.(); onOpenPanel?.('extensions') }} className="glass-btn-primary" style={{ padding: '6px 14px', fontSize: 12 }}>Manage Extensions</button>}
                    />
                    <SettingRow label="Developer Mode (Unpacked Load)" desc="Allow loading local manifest.json extension folders in V11.5." control={<Toggle checked={settings.extensionDevMode !== false} onChange={(v) => updateSetting('extensionDevMode', v)} label="Developer Mode" />} />
                    <SettingRow label="Allow extensions in Private Den" desc="Keep disabled by default for maximum ephemeral isolation." control={<Toggle checked={!!settings.extensionsInPrivateDen} onChange={(v) => updateSetting('extensionsInPrivateDen', v)} label="Allow in Private Den" />} />
                  </div>
                </div>
              )}

              {/* ── 12. DEVELOPER & LOCALHOST (UPGRADED) ───────────────── */}
              {activeSection === 'developer' && (
                <div>
                  <div className="settings-section-heading">
                    <Terminal size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Developer & Localhost</span>
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Port Radar & Dev Tools</span><StatusChip kind="active">Active</StatusChip></div>
                    <SettingRow
                      label="Open Port Manager"
                      desc="Scan and kill local dev servers (Vite, Next.js, Django, Node)."
                      control={<button onClick={() => { onClose?.(); onOpenPanel?.('ports') }} className="glass-btn" style={{ padding: '6px 12px', fontSize: 12 }}>Open Port Radar</button>}
                    />
                    <SettingRow
                      label="Port Scan Interval"
                      control={
                        <select value={Number(settings.portScanInterval ?? 10)} onChange={(e) => updateSetting('portScanInterval', Number(e.target.value))} style={selectStyle}>
                          <option value={0}>Manual Only (0% idle CPU)</option>
                          <option value={5}>Every 5 seconds</option>
                          <option value={10}>Every 10 seconds</option>
                          <option value={30}>Every 30 seconds</option>
                        </select>
                      }
                    />
                    <SettingRow label="Toast on new localhost port" desc="Notify when a dev server starts listening." control={<Toggle checked={settings.portNotifyToast !== false} onChange={(v) => updateSetting('portNotifyToast', v)} label="Notify on new port" />} />
                    <SettingRow
                      label="Preferred Embedded Terminal Shell"
                      control={
                        <select value={settings.terminalShell || 'powershell'} onChange={(e) => updateSetting('terminalShell', e.target.value)} style={selectStyle}>
                          <option value="powershell">PowerShell</option>
                          <option value="cmd">Command Prompt (CMD)</option>
                          <option value="gitbash">Git Bash</option>
                          <option value="wsl">WSL (Linux)</option>
                        </select>
                      }
                    />
                    <SettingRow
                      label={`Terminal Font Size (${settings.terminalFontSize || 13}px)`}
                      control={<input type="range" min={10} max={20} value={settings.terminalFontSize || 13} onChange={(e) => updateSetting('terminalFontSize', Number(e.target.value))} style={{ width: 150, accentColor: 'var(--accent-primary)' }} />}
                    />
                  </div>
                </div>
              )}

              {/* ── 13. ACCESSIBILITY ──────────────────────────────────── */}
              {activeSection === 'accessibility' && (
                <div>
                  <div className="settings-section-heading">
                    <Glasses size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Accessibility</span>
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Display & Reading Aid</span><StatusChip kind="active">Active</StatusChip></div>
                    <SettingRow label={`UI Text Scale (${settings.textScalePercent || 100}%)`} control={<input type="range" min={85} max={140} step={5} value={settings.textScalePercent || 100} onChange={(e) => updateSetting('textScalePercent', Number(e.target.value))} style={{ width: 150, accentColor: 'var(--accent-primary)' }} />} />
                    <SettingRow label="High Contrast Mode" desc="Increase contrast across buttons, borders, and labels." control={<Toggle checked={!!settings.highContrastMode} onChange={(v) => updateSetting('highContrastMode', v)} label="High Contrast Mode" />} />
                    <SettingRow label="Dyslexia-Friendly Font" desc="Use wider letter spacing and clearer glyph forms." control={<Toggle checked={!!settings.dyslexicFont} onChange={(v) => updateSetting('dyslexicFont', v)} label="Dyslexia-Friendly Font" />} />
                    <SettingRow label="Reduce Motion" desc="Minimize transitions and animated effects." control={<Toggle checked={!!settings.reduceMotion} onChange={(v) => updateSetting('reduceMotion', v)} label="Reduce Motion" />} />
                    <SettingRow label="Enhanced Focus Rings" desc="Highlight keyboard-focused controls clearly." control={<Toggle checked={settings.neonFocusRings !== false} onChange={(v) => updateSetting('neonFocusRings', v)} label="Enhanced Focus Rings" />} />
                    <SettingRow label="Caret Browsing" desc="Move a text cursor inside pages with arrow keys." chip="V11.5" chipKind="v115" control={<Toggle checked={!!settings.caretBrowsing} onChange={(v) => updateSetting('caretBrowsing', v)} label="Caret Browsing" />} />
                  </div>
                </div>
              )}

              {/* ── 14. SYSTEM & DIAGNOSTICS ───────────────────────────── */}
              {activeSection === 'system' && (
                <div>
                  <div className="settings-section-heading">
                    <Wrench size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>System & Diagnostics</span>
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Backup & Restore Preferences</span><StatusChip kind="active">Active</StatusChip></div>
                    <SettingRow
                      label="Export Settings Backup"
                      desc="Save all current preferences to a portable JSON file."
                      control={<button onClick={handleExportBackup} className="glass-btn" style={{ padding: '6px 12px', fontSize: 12 }}><Download size={12} /> Export JSON</button>}
                    />
                    <SettingRow
                      label="Import Settings Backup"
                      desc="Restore preferences from a previously exported NeXusWeb JSON file."
                      control={
                        <>
                          <input ref={importInputRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={handleImportBackup} />
                          <button onClick={() => importInputRef.current?.click()} className="glass-btn" style={{ padding: '6px 12px', fontSize: 12 }}><Upload size={12} /> Import JSON</button>
                        </>
                      }
                    />
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Engine & Diagnostics</span></div>
                    <SettingRow label="Current Runtime" desc="Tauri 2 + Rust host + OS WebView2. Built-in CEF Chromium runtime planned for V11.5.0." control={<span className="glass-pill" style={{ fontSize: 11, fontFamily: 'var(--font-mono)' }}>V11.0.0 · Rust</span>} />
                    <SettingRow label="Local Data Directory" desc="SQLite database, debug.log, and isolated WebView cache." control={<span className="glass-pill" style={{ fontSize: 10.5, fontFamily: 'var(--font-mono)' }}>%LOCALAPPDATA%\NeXusWeb-V11-Tauri</span>} />
                    <SettingRow label="Default Browser" desc={isDefaultBrowser ? 'NeXusWeb is registered as default.' : 'System registration lands with the V11.5 installer.'} chip="V11.5" chipKind="v115" control={<span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{isDefaultBrowser ? 'Default' : 'Not set'}</span>} />
                    <SettingRow label="Background Watcher" desc="Monitor local dev services when minimized." control={<Toggle checked={settings.backgroundWatcher !== false} onChange={(v) => updateSetting('backgroundWatcher', v)} label="Background Watcher" />} />
                  </div>
                </div>
              )}

              {/* ── 15. UPDATES & RELEASES ─────────────────────────────── */}
              {activeSection === 'updates' && (
                <div>
                  <div className="settings-section-heading">
                    <Download size={20} style={{ color: 'var(--accent-primary)' }} />
                    <span>Updates & Releases</span>
                  </div>
                  <div className="settings-card">
                    <div className="settings-card-title"><span>Official Release Channel</span><StatusChip kind="active">v11.0.0 Preview</StatusChip></div>
                    <SettingRow
                      label="Check GitHub Releases"
                      desc={
                        updaterState.error
                          ? `Update check error: ${updaterState.error}`
                          : updaterState.isUpdateAvailable
                            ? `New version v${updaterState.latestVersion} is available!`
                            : updaterState.status === 'up-to-date'
                              ? 'You are running the latest NeXusWeb v11.0.0 release.'
                              : 'Queries ChevronNexus/NeXusWeb-Browser for newer builds. Stable Electron line: v10.5.5.'
                      }
                      control={
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          {updaterState.isUpdateAvailable && updaterState.asset?.downloadUrl && (
                            <button
                              onClick={async () => {
                                try {
                                  onToast?.(`Downloading v${updaterState.latestVersion}…`, 'info')
                                  const res = await window.nexus?.updater?.download?.(updaterState.asset.downloadUrl)
                                  if (res?.success) {
                                    onToast?.('Update verified! Launching updater…', 'success')
                                    await window.nexus?.updater?.install?.()
                                  }
                                } catch (e) {
                                  onToast?.('Update failed: ' + (e?.message || e), 'error')
                                }
                              }}
                              className="glass-btn-primary"
                              style={{ padding: '7px 14px', fontSize: 12, background: 'var(--green)', color: '#000' }}
                            >
                              <Download size={12} /> Download &amp; Install
                            </button>
                          )}
                          <button onClick={handleCheckUpdates} disabled={checkingUpdates} className="glass-btn-primary" style={{ padding: '7px 14px', fontSize: 12 }}>
                            <RefreshCw size={12} className={checkingUpdates ? 'spin-anim' : ''} /> {checkingUpdates ? 'Checking…' : 'Check Now'}
                          </button>
                        </div>
                      }
                    />
                    <SettingRow
                      label="Check for updates automatically"
                      control={<Toggle checked={settings.autoCheckUpdates !== false} onChange={(v) => updateSetting('autoCheckUpdates', v)} label="Auto check updates" />}
                    />
                    <SettingRow
                      label="Official Repository"
                      control={
                        <a href="https://github.com/ChevronNexus/NeXusWeb-Browser/releases" target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: 'var(--accent-primary)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <span>View Releases</span><ExternalLink size={12} />
                        </a>
                      }
                    />
                  </div>
                </div>
              )}

              {/* ── 16. RESET SETTINGS ─────────────────────────────────── */}
              {activeSection === 'reset' && (
                <div>
                  <div className="settings-section-heading">
                    <RotateCcw size={20} style={{ color: 'var(--red)' }} />
                    <span>Reset Settings</span>
                  </div>
                  <div className="settings-card">
                    <SettingRow
                      label="Restore factory defaults"
                      desc="Resets themes, preferences, and privacy options in SQLite. Bookmarks, history, and passwords stay preserved."
                      control={
                        <button onClick={handleResetDefaults} style={{ background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.38)', borderRadius: 8, color: 'var(--red)', padding: '8px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                          Reset Settings
                        </button>
                      }
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Clear Browsing Data Modal */}
      {showClearModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.55)', backdropFilter: 'var(--glass-blur)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'var(--bg-base)', border: '1px solid var(--glass-border)', borderRadius: 16, width: 420, padding: '20px 24px', boxShadow: 'var(--glass-shadow-lg)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>Clear Browsing Data</div>
              <button onClick={() => setShowClearModal(false)} className="glass-btn-icon" style={{ width: 28, height: 28 }}><X size={14} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
              {[
                { id: 'history', label: 'Browsing History (SQLite)' },
                { id: 'cache', label: 'Cached Images & Files (V11.5)' },
                { id: 'cookies', label: 'Cookies and Site Data (V11.5)' },
                { id: 'storage', label: 'Local Storage (V11.5)' },
              ].map((opt) => (
                <label key={opt.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, cursor: 'pointer', color: 'var(--text-primary)' }}>
                  <input type="checkbox" checked={!!clearOptions[opt.id]} onChange={(e) => setClearOptions((prev) => ({ ...prev, [opt.id]: e.target.checked }))} style={{ width: 15, height: 15, accentColor: 'var(--accent-primary)' }} />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button onClick={() => setShowClearModal(false)} className="glass-btn" style={{ padding: '7px 14px', fontSize: 12 }}>Cancel</button>
              <button onClick={handleClearData} style={{ background: 'var(--red)', border: 'none', borderRadius: 8, color: '#fff', padding: '7px 14px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Clear Data</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
