import React, { useState, useEffect } from 'react'
import { PanelShell } from './PanelShell'
import {
  Shield, Globe, Radio, Zap, Terminal, Search, FileText, Key,
  Lock, ArrowUpRight, ChevronRight, ChevronDown, ChevronUp, Activity, BookOpen, Tv,
  Split, Music, Puzzle, Palette, Wrench, Settings, RefreshCw,
  SlidersHorizontal, CheckCircle2, Cpu, Cast, Download, Server, Sparkles,
  Layers, Film, ExternalLink, Database, Play, Box, FileCode, Code2, User, AlertTriangle
} from 'lucide-react'
import labLogo from '../assets/chevron_nexus_lab_logo.jpg'

export default function QuickToolsDrawer({
  onClose,
  onOpenPanel,
  onToggleReaderMode,
  onTriggerPiP,
  onToggleSplitView,
  onToggleDevTools,
  onToggleTerminal,
  showTerminal = false,
  detectedServersCount = 0,
  isSplitView = false,
  isAudioPlaying = false,
  privacyStats,
  mode = 'normal',
  onToast,
  isPrivateDen = false,
  onWipeAndExit,
}) {
  const [activeTab, setActiveTab] = useState(isPrivateDen ? 'vpn' : 'tools') // 'tools' | 'vpn' | 'dev'
  const [labDropdownOpen, setLabDropdownOpen] = useState(true)
  const [vpnConfig, setVpnConfig] = useState({ mode: 'direct', region: 'direct' })
  const [customProxyInput, setCustomProxyInput] = useState('')
  const [showCustomInput, setShowCustomInput] = useState(false)
  const [ipData, setIpData] = useState(null)
  const [ipError, setIpError] = useState(null)
  const [checkingIp, setCheckingIp] = useState(false)
  const [probingNodes, setProbingNodes] = useState(false)
  const [nodeStatus, setNodeStatus] = useState({
    sg: { online: true, note: 'Leaseweb SG' },
    uk: { online: true, note: 'Leaseweb UK' },
    nl: { online: false, note: 'Timeout in check' },
    us: { online: false, note: 'Offline' },
  })
  const [isConnecting, setIsConnecting] = useState(false)
  const [installedExtensions, setInstalledExtensions] = useState([])
  const [wgStatus, setWgStatus] = useState({ installed: false, profiles: [], activeProfileId: null })
  const [wgShowImport, setWgShowImport] = useState(false)
  const [wgName, setWgName] = useState('')
  const [wgConf, setWgConf] = useState('')

  const fetchWgStatus = async () => {
    try {
      const st = await window.nexus?.wireguard?.status?.()
      if (st) setWgStatus(st)
    } catch (e) {}
  }

  const handleImportWg = async () => {
    if (!wgConf.trim()) return
    const res = await window.nexus?.wireguard?.importConfig?.(wgName.trim() || 'BYO Tunnel', wgConf)
    if (res?.success) {
      setWgName('')
      setWgConf('')
      setWgShowImport(false)
      if (res.status) setWgStatus(res.status)
      onToast?.('WireGuard profile imported (private key never exposed to UI)', 'success')
    } else {
      onToast?.(res?.error || 'Invalid WireGuard .conf', 'error')
    }
  }

  const handleToggleWg = async (id, isActive) => {
    const res = isActive
      ? await window.nexus?.wireguard?.deactivate?.(id)
      : await window.nexus?.wireguard?.activate?.(id)
    if (res?.success) {
      onToast?.(isActive ? 'WireGuard tunnel stopped' : 'WireGuard tunnel activated', 'success')
      fetchWgStatus()
    } else {
      onToast?.(res?.error || 'WireGuard action failed', 'error')
    }
  }

  const handleRemoveWg = async (id) => {
    const res = await window.nexus?.wireguard?.removeConfig?.(id)
    if (res?.success) {
      onToast?.('WireGuard profile removed', 'info')
      fetchWgStatus()
    } else {
      onToast?.(res?.error || 'Failed to remove profile', 'error')
    }
  }

  // Load installed extensions
  const fetchExtensions = async () => {
    try {
      const exts = await window.nexus?.extensions?.listChromeExtensions?.()
      if (exts) setInstalledExtensions(exts)
    } catch (e) {}
  }

  // Check VPN / relay configuration
  const fetchVpnConfig = async () => {
    try {
      const conf = await window.nexus?.proxy?.getConfig()
      if (conf) {
        setVpnConfig(conf)
        if (conf.mode === 'custom' && conf.proxyRules) setCustomProxyInput(conf.proxyRules)
        if (Array.isArray(conf.nodes)) {
          const next = {}
          conf.nodes.forEach((n) => {
            if (n.id !== 'direct') next[n.id] = { online: !!n.online, latencyMs: null }
          })
          setNodeStatus((prev) => ({ ...prev, ...next }))
        }
      }
    } catch (e) {}
  }

  const handleProbeNodes = async () => {
    setProbingNodes(true)
    try {
      const res = await window.nexus?.proxy?.probeNodes?.()
      if (res && typeof res === 'object') {
        setNodeStatus((prev) => ({ ...prev, ...res }))
      }
    } catch (e) {
    } finally {
      setProbingNodes(false)
    }
  }

  useEffect(() => {
    if (isPrivateDen && activeTab !== 'vpn') {
      setActiveTab('vpn')
    }
  }, [isPrivateDen, activeTab])

  useEffect(() => {
    if (!isPrivateDen) {
      fetchExtensions()
    }
    fetchVpnConfig()
    fetchWgStatus()
    handleCheckIp(false)
  }, [isPrivateDen])

  const handleApplyProxyMode = async (region) => {
    if (region === 'us' && !nodeStatus.us?.online) {
      onToast?.('US relay is offline. Choose SG, UK, Direct, or a custom proxy.', 'error')
      return
    }
    setIsConnecting(true)
    const label = region === 'direct' ? 'Direct Route' : `${region.toUpperCase()} public relay`
    onToast?.(`Switching route to ${label}…`, 'info')
    try {
      const res = await window.nexus?.proxy?.setMode(region)
      if (res?.success) {
        const nextMode = region === 'direct' ? 'direct' : 'relay'
        setVpnConfig({ mode: nextMode, region, isTunnel: region !== 'direct', isThirdParty: region !== 'direct' })
        onToast?.(region === 'direct' ? 'Direct route active (zero restart)' : `Switched live to ${region.toUpperCase()} relay (zero restart)`, 'success')
        setTimeout(() => handleCheckIp(false), 350)
      } else {
        onToast?.(res?.error || 'Failed to switch relay', 'error')
      }
    } catch (e) {
      onToast?.('Proxy Error: ' + e.message, 'error')
    } finally {
      setIsConnecting(false)
    }
  }

  const handleApplyCustomProxy = async () => {
    if (!customProxyInput.trim()) return
    setIsConnecting(true)
    onToast?.('Applying custom upstream proxy (zero restart)…', 'info')
    try {
      const res = await window.nexus?.proxy?.setCustom(customProxyInput.trim())
      if (res?.success) {
        setVpnConfig({ mode: 'custom', region: 'custom', proxyRules: customProxyInput.trim(), isTunnel: true, isThirdParty: false })
        onToast?.('Custom Proxy live via local relay (zero restart)', 'success')
        setShowCustomInput(false)
        setTimeout(() => handleCheckIp(false), 350)
      } else {
        onToast?.(res?.error || 'Use http://, https://, or socks5://', 'error')
      }
    } catch (e) {
      onToast?.('Proxy error: ' + e.message, 'error')
    } finally {
      setIsConnecting(false)
    }
  }

  const handleCheckIp = async (showToastNotice = true) => {
    setCheckingIp(true)
    setIpError(null)
    if (showToastNotice) onToast?.('Inspecting exit IP through active route…', 'info')
    try {
      const res = await window.nexus?.proxy?.checkIp?.()
      if (res?.success) {
        setIpData(res)
        if (showToastNotice) {
          onToast?.(`Exit IP: ${res.ip} (${res.country || 'Online'})`, 'success')
        }
      } else {
        setIpData(null)
        const errText = res?.error || 'Unable to verify exit IP.'
        setIpError(errText)
        if (showToastNotice) onToast?.(errText, 'error')
      }
    } catch (e) {
      setIpData(null)
      setIpError(e.message)
      if (showToastNotice) onToast?.('IP check failed: ' + e.message, 'error')
    } finally {
      setCheckingIp(false)
    }
  }

  const nexusApps = [
    {
      id: 'sync',
      icon: RefreshCw,
      title: 'ChevronNexus Sync (E2EE Vault)',
      desc: 'Zero-knowledge cross-device sync & cloud vault manager',
    },
    {
      id: 'api-workbench',
      icon: Zap,
      title: 'REST & GraphQL Workbench',
      desc: 'HTTP endpoint testing with .env workspace variables',
    },
    {
      id: 'ports',
      icon: Cpu,
      title: `Port Radar Auto-Scan ${detectedServersCount > 0 ? `(${detectedServersCount})` : ''}`,
      desc: 'Discovers active local dev servers (Vite, Next.js, Django)',
    },
    {
      id: 'inspector',
      icon: Search,
      title: 'Request Inspector (Logger)',
      desc: 'Live capture of HTTP/HTTPS requests, headers, & payloads',
    },
    {
      id: 'notes',
      icon: FileText,
      title: 'ScratchPad & Dev Notes',
      desc: 'Local scratchpad tied to current workspace domain',
    },
    {
      id: 'task-manager',
      icon: Activity,
      title: 'Browser Task Manager',
      desc: 'Real-time CPU & RAM metrics per tab, extension, and GPU process',
    },
    {
      id: 'passwords',
      icon: Key,
      title: 'Passwords & AutoFill Vault',
      desc: 'Manage encrypted credentials and high-entropy generator',
    },
    {
      id: 'env',
      icon: Key,
      title: '.env Workspace Variables',
      desc: 'Securely manage local development environment variables',
    },
  ]

  return (
    <PanelShell
      id="panel-quick-tools"
      title={isPrivateDen ? 'Private Den VPN' : 'Control Center'}
      icon={<SlidersHorizontal size={15} style={{ color: 'var(--accent-primary)' }} />}
      onClose={onClose}
      onBack={() => {
        if (!isPrivateDen && activeTab !== 'tools') {
          setActiveTab('tools')
        } else {
          onClose()
        }
      }}
      defaultWidth={360}
      minWidth={320}
      maxWidth={520}
    >
      {/* 1. Frosted Segment Tabs (Sequence: Utilities | VPN & Proxy | DevSuite) */}
      {!isPrivateDen && (
        <div style={{ padding: '10px 14px 0 14px' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 1fr',
              background: 'var(--glass-bg-capsule)',
              padding: '3px',
              borderRadius: 'var(--radius-full)',
              border: '1px solid var(--glass-border)',
              gap: 3,
            }}
          >
            {/* Tab 1: Utilities */}
            <button
              onClick={() => setActiveTab('tools')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                padding: '6px 0',
                borderRadius: 'var(--radius-full)',
                border: 'none',
                background: activeTab === 'tools' ? 'var(--text-primary)' : 'transparent',
                color: activeTab === 'tools' ? 'var(--bg-base)' : 'var(--text-secondary)',
                fontSize: 11,
                fontWeight: activeTab === 'tools' ? 700 : 500,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <Wrench size={12} />
              <span>Utilities</span>
            </button>

            {/* Tab 2: VPN & Proxy */}
            <button
              onClick={() => setActiveTab('vpn')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                padding: '6px 0',
                borderRadius: 'var(--radius-full)',
                border: 'none',
                background: activeTab === 'vpn' ? 'var(--text-primary)' : 'transparent',
                color: activeTab === 'vpn' ? 'var(--bg-base)' : 'var(--text-secondary)',
                fontSize: 11,
                fontWeight: activeTab === 'vpn' ? 700 : 500,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <Shield size={12} />
              <span>VPN & Proxy</span>
            </button>

            {/* Tab 3: DevSuite */}
            <button
              onClick={() => setActiveTab('dev')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                padding: '6px 0',
                borderRadius: 'var(--radius-full)',
                border: 'none',
                background: activeTab === 'dev' ? 'var(--text-primary)' : 'transparent',
                color: activeTab === 'dev' ? 'var(--bg-base)' : 'var(--text-secondary)',
                fontSize: 11,
                fontWeight: activeTab === 'dev' ? 700 : 500,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <Zap size={12} />
              <span>DevSuite</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. Body Content */}
      <div
        className="custom-scrollbar"
        style={{
          flex: '1 1 0%',
          minHeight: 0,
          overflowY: 'auto',
          padding: '14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {isPrivateDen || activeTab === 'vpn' ? (
          /* ── TAB 2: VPN & Proxy (Exclusive view in Private Den) ── */
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            
            {/* Private Den Status (if in Private Den) */}
            {isPrivateDen && (
              <div className="glass-card" style={{ padding: '12px', border: '1px solid rgba(168, 85, 247, 0.35)', background: 'rgba(168, 85, 247, 0.08)' }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#d8b4fe', marginBottom: 6, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Lock size={14} />
                    <span>Isolated Temp Profile</span>
                  </div>
                  <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: 'rgba(168, 85, 247, 0.25)', color: '#fff' }}>
                    Auto-Wipe
                  </span>
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-secondary)', lineHeight: 1.35, marginBottom: 8 }}>
                  VPN-only Control Center. RAM-only CEF context — zero cookies, history, bookmarks, or disk cache written. Everything vaporizes when you close Private Den.
                </div>

                <button
                  onClick={() => {
                    onClose()
                    onWipeAndExit?.()
                  }}
                  className="glass-btn"
                  style={{
                    width: '100%',
                    padding: '6px',
                    borderColor: 'var(--red)',
                    color: 'var(--red)',
                    fontWeight: 700,
                    fontSize: 11,
                  }}
                >
                  <span>Wipe Session &amp; Exit Private Den</span>
                </button>
              </div>
            )}

            {/* Live Connection & IP Telemetry Card */}
            <div className="glass-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      background: vpnConfig.mode === 'custom' ? 'var(--green)' : vpnConfig.mode === 'relay' ? '#f59e0b' : 'var(--text-muted)',
                      boxShadow: vpnConfig.mode === 'custom' ? '0 0 8px var(--green)' : vpnConfig.mode === 'relay' ? '0 0 8px rgba(245,158,11,0.7)' : 'none',
                    }}
                  />
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {vpnConfig.mode === 'custom'
                      ? 'Custom Proxy (Live)'
                      : vpnConfig.mode === 'relay'
                      ? `Public Relay: ${vpnConfig.region?.toUpperCase()}`
                      : 'Direct Hardware Route'}
                  </span>
                </div>

                <button
                  onClick={() => handleCheckIp(true)}
                  disabled={checkingIp}
                  className="glass-btn"
                  style={{ padding: '3px 8px', fontSize: 10.5, fontWeight: 600 }}
                  title="Verify exit IP through active route"
                >
                  <RefreshCw size={11} className={checkingIp ? 'spin-anim' : ''} />
                  <span>Test IP</span>
                </button>
              </div>

              {vpnConfig.mode === 'relay' && (
                <div
                  style={{
                    background: 'rgba(245, 158, 11, 0.1)',
                    border: '1px solid rgba(245, 158, 11, 0.4)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '7px 9px',
                    fontSize: 10,
                    lineHeight: 1.35,
                    color: '#d97706',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 6,
                  }}
                >
                  <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>
                    Third-party public HTTPS proxy — not a ChevronNexus VPN. Avoid for banking, passwords, or sensitive logins. Owned WireGuard VPN is planned for V11.5.0.
                  </span>
                </div>
              )}

              {/* Geo Info Grid */}
              <div
                style={{
                  background: 'var(--bg-hover)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '10px 12px',
                  border: '1px solid var(--glass-border)',
                  fontSize: 11,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Exit IP:</span>
                  <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: ipError ? 'var(--red)' : 'var(--text-primary)' }}>
                    {checkingIp ? 'Checking…' : (ipData?.ip || (ipError ? 'Failed' : '—'))}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Country / Location:</span>
                  <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    {checkingIp ? 'Detecting…' : ipData ? `${ipData.country || ''} ${ipData.city ? `(${ipData.city})` : ''}`.trim() : '—'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4, borderTop: '1px solid var(--glass-border)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Route Latency:</span>
                  <span style={{ fontWeight: 700, color: ipData?.latencyMs != null ? 'var(--green)' : 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                    {checkingIp ? '…' : (ipData?.latencyMs != null ? `${ipData.latencyMs}ms` : '—')}
                  </span>
                </div>
                {ipError && (
                  <div style={{ fontSize: 10, color: 'var(--red)', lineHeight: 1.35 }}>
                    {ipError}
                  </div>
                )}
              </div>
            </div>

            {/* Zero-Restart Public Relays (Opt-in) */}
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Globe size={12} />
                  <span>Zero-Restart Proxy Relays</span>
                </div>
                <button
                  onClick={handleProbeNodes}
                  disabled={probingNodes}
                  className="glass-btn"
                  style={{ padding: '2px 7px', fontSize: 9.5, fontWeight: 700 }}
                  title="Probe live reachability of each public relay"
                >
                  <RefreshCw size={10} className={probingNodes ? 'spin-anim' : ''} />
                  <span>{probingNodes ? 'Probing…' : 'Probe'}</span>
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                {[
                  { id: 'direct', name: 'Direct Route', flag: '🌐', desc: 'OS Network (Default)' },
                  { id: 'sg', name: 'Singapore', flag: '🇸🇬', desc: 'Public Relay • SG' },
                  { id: 'uk', name: 'United Kingdom', flag: '🇬🇧', desc: 'Public Relay • GB' },
                  { id: 'nl', name: 'Netherlands', flag: '🇳🇱', desc: 'Public Relay • NL' },
                  { id: 'us', name: 'United States', flag: '🇺🇸', desc: 'Offline Node' },
                ].map(node => {
                  const isDirect = node.id === 'direct'
                  const st = nodeStatus[node.id]
                  const isOffline = node.id === 'us' && !st?.online
                  const isSelected = isDirect ? vpnConfig.mode === 'direct' : (vpnConfig.mode === 'relay' && vpnConfig.region === node.id)
                  const statusLabel = isDirect
                    ? node.desc
                    : st?.latencyMs != null
                    ? `${st.online ? 'Online' : 'Offline'} • ${st.latencyMs}ms`
                    : st?.online
                    ? `${node.desc} • Ready`
                    : 'Timeout / Offline'

                  return (
                    <div
                      key={node.id}
                      onClick={() => !isOffline && !isConnecting && handleApplyProxyMode(node.id)}
                      className="glass-card glass-card-interactive"
                      style={{
                        padding: '9px 10px',
                        cursor: isOffline ? 'not-allowed' : 'pointer',
                        opacity: isOffline ? 0.5 : 1,
                        border: isSelected
                          ? `1px solid ${isDirect ? 'var(--accent-primary)' : '#f59e0b'}`
                          : '1px solid var(--glass-border)',
                        background: isSelected
                          ? (isDirect ? 'rgba(0, 212, 255, 0.12)' : 'rgba(245, 158, 11, 0.12)')
                          : 'var(--glass-bg)',
                        transition: 'all 0.15s ease',
                      }}
                      title={isOffline ? 'Node offline in live reachability test' : statusLabel}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 13 }}>{node.flag}</span>
                          <span style={{ fontSize: 11.5, fontWeight: isSelected ? 700 : 600, color: 'var(--text-primary)' }}>
                            {node.name}
                          </span>
                        </div>
                        {isSelected && <CheckCircle2 size={12} color={isDirect ? 'var(--accent-primary)' : '#d97706'} />}
                      </div>
                      <div style={{ fontSize: 9.5, color: !isDirect && !st?.online ? '#d97706' : 'var(--text-muted)', paddingLeft: 19 }}>
                        {statusLabel}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Custom Upstream Proxy Section */}
            <div className="glass-card" style={{ padding: '10px 12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }} onClick={() => setShowCustomInput(!showCustomInput)}>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-primary)' }}>Custom Proxy Server (Zero Restart)</span>
                <span style={{ fontSize: 10, color: 'var(--accent-primary)', fontWeight: 600 }}>{showCustomInput ? 'Hide' : 'Configure'}</span>
              </div>

              {showCustomInput && (
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <input
                    type="text"
                    value={customProxyInput}
                    onChange={e => setCustomProxyInput(e.target.value)}
                    placeholder="http://, https://, or socks5://host:port"
                    style={{
                      padding: '6px 8px',
                      borderRadius: 'var(--radius-xs)',
                      border: '1px solid var(--border-dim)',
                      background: 'var(--bg-hover)',
                      color: 'var(--text-primary)',
                      fontSize: 11,
                      fontFamily: 'var(--font-mono)',
                      outline: 'none',
                    }}
                  />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      onClick={handleApplyCustomProxy}
                      className="glass-btn-primary"
                      style={{ flex: 1, padding: '5px', fontSize: 11 }}
                    >
                      Apply Proxy
                    </button>
                    <button
                      onClick={() => {
                        setCustomProxyInput('')
                        handleApplyProxyMode('direct')
                      }}
                      className="glass-btn"
                      style={{ padding: '5px 10px', fontSize: 11 }}
                    >
                      Reset
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* BYO WireGuard (.conf) Tunnels */}
            <div className="glass-card" style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Lock size={12} style={{ color: 'var(--accent-primary)' }} />
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-primary)' }}>BYO WireGuard (.conf)</span>
                </div>
                <button
                  onClick={() => setWgShowImport(!wgShowImport)}
                  className="glass-btn"
                  style={{ padding: '2px 7px', fontSize: 10, fontWeight: 700 }}
                >
                  {wgShowImport ? 'Hide' : '+ Import'}
                </button>
              </div>
              <div style={{ fontSize: 9.5, color: 'var(--text-muted)', lineHeight: 1.35 }}>
                {wgStatus.installed
                  ? 'OS WireGuard client detected. Keys stay strictly on disk.'
                  : 'Bring your own .conf. Install WireGuard from wireguard.com/install to activate tunnels.'}
              </div>
              {wgShowImport && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <input
                    type="text"
                    value={wgName}
                    onChange={(e) => setWgName(e.target.value)}
                    placeholder="Profile name (e.g. Home Lab)"
                    style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid var(--border-dim)', background: 'var(--bg-hover)', color: 'var(--text-primary)', fontSize: 11 }}
                  />
                  <textarea
                    value={wgConf}
                    onChange={(e) => setWgConf(e.target.value)}
                    placeholder="[Interface]&#10;PrivateKey = ...&#10;Address = 10.0.0.2/32&#10;&#10;[Peer]&#10;PublicKey = ...&#10;Endpoint = host:51820"
                    rows={5}
                    style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border-dim)', background: 'var(--bg-hover)', color: 'var(--text-primary)', fontSize: 10, fontFamily: 'var(--font-mono)', resize: 'vertical' }}
                  />
                  <button onClick={handleImportWg} className="glass-btn-primary" style={{ padding: '5px', fontSize: 11 }}>
                    Save .conf Profile
                  </button>
                </div>
              )}
              {Array.isArray(wgStatus.profiles) && wgStatus.profiles.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {wgStatus.profiles.map((prof) => {
                    const active = wgStatus.activeProfileId === prof.id
                    return (
                      <div key={prof.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 8px', borderRadius: 6, background: 'var(--bg-hover)', border: '1px solid var(--glass-border)', gap: 6 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-primary)' }}>{prof.name}</div>
                          <div style={{ fontSize: 9.5, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{prof.endpoint || prof.address}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button onClick={() => handleToggleWg(prof.id, active)} className="glass-btn" style={{ padding: '3px 7px', fontSize: 10 }}>
                            {active ? 'Stop' : 'Connect'}
                          </button>
                          <button onClick={() => handleRemoveWg(prof.id)} className="glass-btn" style={{ padding: '3px 6px', fontSize: 10, color: 'var(--red)' }}>
                            ×
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

          </div>
        ) : activeTab === 'dev' ? (
          /* ── TAB 3: DevSuite ── */
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="glass-panel" style={{ overflow: 'hidden', padding: 0 }}>
              {nexusApps.map((app, idx) => {
                const IconComponent = app.icon
                return (
                  <div
                    key={app.id}
                    onClick={() => onOpenPanel(app.id)}
                    style={{
                      padding: '11px 13px',
                      borderBottom: idx < nexusApps.length - 1 ? '1px solid var(--glass-border)' : 'none',
                      cursor: 'pointer',
                      transition: 'background 0.12s ease',
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <IconComponent size={14} style={{ color: 'var(--accent-primary)' }} />
                        <span>{app.title}</span>
                      </div>
                      <ChevronRight size={13} color="var(--text-muted)" />
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', paddingLeft: 22 }}>
                      {app.desc}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          /* ── TAB 1: Utilities ── */
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            
            {/* Quick Utilities Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
              {/* Terminal */}
              <div
                onClick={() => { onToggleTerminal?.(); onToast?.(showTerminal ? 'Terminal hidden' : 'Terminal opened', 'info'); }}
                className="glass-btn"
                style={{
                  justifyContent: 'flex-start',
                  padding: '9px 10px',
                  fontSize: 11,
                  background: showTerminal ? 'rgba(0, 212, 255, 0.15)' : 'var(--glass-bg)',
                  borderColor: showTerminal ? 'var(--accent-primary)' : 'var(--glass-border)',
                  color: showTerminal ? 'var(--accent-primary)' : 'inherit',
                  fontWeight: 600,
                }}
                title="Toggle Embedded Multi-Terminal"
              >
                <Terminal size={13} />
                <span>Terminal {showTerminal ? '(On)' : ''}</span>
              </div>

              {/* Reader Mode */}
              <div
                onClick={() => { onClose(); onToggleReaderMode?.(); }}
                className="glass-btn"
                style={{ justifyContent: 'flex-start', padding: '9px 10px', fontSize: 11, fontWeight: 600 }}
                title="Distraction-Free Reader Mode"
              >
                <BookOpen size={13} />
                <span>Reader View</span>
              </div>

              {/* Picture-in-Picture */}
              <div
                onClick={() => { onTriggerPiP?.(); onToast?.('Picture-in-Picture activated', 'info'); }}
                className="glass-btn"
                style={{ justifyContent: 'flex-start', padding: '9px 10px', fontSize: 11, fontWeight: 600 }}
                title="Pop out video into floating PiP"
              >
                <Tv size={13} />
                <span>Popout PiP</span>
              </div>

              {/* Dual Split */}
              <div
                onClick={() => { onToggleSplitView?.(); onToast?.(isSplitView ? 'Exited Dual Split' : 'Dual Split enabled', 'info'); }}
                className="glass-btn"
                style={{
                  justifyContent: 'flex-start',
                  padding: '9px 10px',
                  fontSize: 11,
                  background: isSplitView ? 'rgba(0, 212, 255, 0.15)' : 'var(--glass-bg)',
                  borderColor: isSplitView ? 'var(--accent-primary)' : 'var(--glass-border)',
                  color: isSplitView ? 'var(--accent-primary)' : 'inherit',
                  fontWeight: 600,
                }}
                title="Toggle Split-View Panes"
              >
                <Split size={13} />
                <span>Dual Split</span>
              </div>

              {/* Media Hub -> NeXus Media Settings */}
              <div
                onClick={() => onOpenPanel('media')}
                className="glass-btn"
                style={{
                  justifyContent: 'flex-start',
                  padding: '9px 10px',
                  fontSize: 11,
                  background: isAudioPlaying ? 'rgba(0, 212, 255, 0.15)' : 'var(--glass-bg)',
                  borderColor: isAudioPlaying ? 'var(--accent-primary)' : 'var(--glass-border)',
                  color: isAudioPlaying ? 'var(--accent-primary)' : 'inherit',
                  fontWeight: 600,
                }}
                title="Open NeXus Media Settings & Player"
              >
                <Music size={13} />
                <span>Media Hub</span>
              </div>

              {/* Cast Media to Device */}
              <div
                onClick={() => onOpenPanel('cast')}
                className="glass-btn"
                style={{ justifyContent: 'flex-start', padding: '9px 10px', fontSize: 11, fontWeight: 600 }}
                title="Cast Media Stream to Chromecast or AirPlay"
              >
                <Cast size={13} style={{ color: 'var(--accent-primary)' }} />
                <span>Cast Media</span>
              </div>

              {/* Install WebApp */}
              <div
                onClick={() => onOpenPanel('webapp-install')}
                className="glass-btn"
                style={{ justifyContent: 'flex-start', padding: '9px 10px', fontSize: 11, fontWeight: 600 }}
                title="Install current webpage as a Desktop PWA"
              >
                <Download size={13} style={{ color: 'var(--green)' }} />
                <span>Install WebApp</span>
              </div>

              {/* Extensions */}
              <div
                onClick={() => onOpenPanel('extensions')}
                className="glass-btn"
                style={{ justifyContent: 'flex-start', padding: '9px 10px', fontSize: 11, fontWeight: 600 }}
                title="Manage Chrome & Web Extensions"
              >
                <Puzzle size={13} />
                <span>Extensions</span>
              </div>

              {/* Themes */}
              <div
                onClick={() => onOpenPanel('theme')}
                className="glass-btn"
                style={{ justifyContent: 'flex-start', padding: '9px 10px', fontSize: 11, fontWeight: 600 }}
                title="Theme Customizer & Accents"
              >
                <Palette size={13} />
                <span>Themes</span>
              </div>

              {/* DevTools */}
              <div
                onClick={() => onToggleDevTools?.()}
                className="glass-btn"
                style={{ justifyContent: 'flex-start', padding: '9px 10px', fontSize: 11, fontWeight: 600 }}
                title="Toggle Chrome Developer Tools (F12)"
              >
                <Wrench size={13} />
                <span>DevTools (F12)</span>
              </div>
            </div>

            {/* ⚡ CHEVRON NEXUS LAB DROPDOWN (Theme-Adaptive Light & Dark Mode) ⚡ */}
            <div
              className="glass-panel"
              style={{
                padding: 0,
                overflow: 'hidden',
              }}
            >
              {/* Dropdown Header Toggle */}
              <div
                onClick={() => setLabDropdownOpen(!labDropdownOpen)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  cursor: 'pointer',
                  background: 'var(--glass-bg-hover)',
                  borderBottom: labDropdownOpen ? '1px solid var(--glass-border)' : 'none',
                  transition: 'background 0.15s ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <img
                    src={labLogo}
                    alt="Chevron Nexus"
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 6,
                      objectFit: 'cover',
                      border: '1px solid var(--glass-border)',
                      boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
                    }}
                  />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.3px', color: 'var(--text-primary)' }}>
                        Chevron Nexus Lab
                      </span>
                      <span style={{
                        fontSize: 9,
                        fontWeight: 700,
                        padding: '1.5px 6px',
                        borderRadius: 4,
                        background: 'rgba(0, 212, 255, 0.14)',
                        color: '#0284c7',
                        border: '1px solid rgba(0, 212, 255, 0.3)',
                      }}>
                        ECOSYSTEM
                      </span>
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>
                      Unified Media Cloud &amp; Incubator
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11, color: 'var(--text-secondary)', fontWeight: 600 }}>
                    {labDropdownOpen ? 'Hide' : 'Explore'}
                  </span>
                  {labDropdownOpen ? (
                    <ChevronUp size={16} style={{ color: 'var(--text-primary)' }} />
                  ) : (
                    <ChevronDown size={16} style={{ color: 'var(--text-primary)' }} />
                  )}
                </div>
              </div>

              {/* Dropdown Expandable Body */}
              {labDropdownOpen && (
                <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  
                  {/* Category 1: Active Ecosystem Deployments */}
                  <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Layers size={11} style={{ color: 'var(--accent-primary)' }} />
                    <span>Active Flagship Deployments</span>
                  </div>

                  {/* Project 1: ChevronNexus Home (Pro) */}
                  <div className="glass-card" style={{ padding: '10px 12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <Server size={14} style={{ color: '#d97706' }} />
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                          ChevronNexus Home (Pro)
                        </span>
                      </div>
                      <span style={{
                        fontSize: 9.5,
                        fontWeight: 700,
                        padding: '1.5px 6px',
                        borderRadius: 4,
                        background: 'rgba(217, 119, 6, 0.14)',
                        color: '#d97706',
                        border: '1px solid rgba(217, 119, 6, 0.3)',
                      }}>
                        v2.4.0 • Enterprise
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 5 }}>
                      <button
                        onClick={() => {
                          onClose();
                          window.nexus?.navigate?.('http://localhost:80/') || window.nexus?.navigate?.('http://localhost:5000/');
                          onToast?.('Opening User Media Portal…', 'info');
                        }}
                        className="glass-btn"
                        style={{
                          padding: '6px 6px',
                          fontSize: 10.5,
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 3,
                        }}
                        title="User Media Cloud, Uploads & Personal Space"
                      >
                        <User size={11} style={{ color: 'var(--accent-primary)' }} />
                        <span>User Portal</span>
                      </button>
                      <button
                        onClick={() => {
                          onClose();
                          window.nexus?.navigate?.('http://localhost:80/admin') || window.nexus?.navigate?.('http://localhost:5000/admin');
                          onToast?.('Opening Exclusive Admin Console in NeXusWeb…', 'success');
                        }}
                        style={{
                          padding: '6px 6px',
                          fontSize: 10.5,
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 3,
                          background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: 'var(--radius-xs, 6px)',
                          cursor: 'pointer',
                          boxShadow: '0 2px 6px rgba(2, 132, 199, 0.25)',
                        }}
                        title="Exclusive Admin Console accessible only inside NeXusWeb"
                      >
                        <Lock size={11} />
                        <span>Admin</span>
                      </button>
                      <button
                        onClick={() => {
                          onClose();
                          window.nexus?.navigate?.('http://localhost:80/theater') || window.nexus?.navigate?.('http://localhost:5000/theater');
                          onToast?.('Opening Home Theater Cinema…', 'info');
                        }}
                        className="glass-btn"
                        style={{
                          padding: '6px 6px',
                          fontSize: 10.5,
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 3,
                        }}
                      >
                        <Film size={11} />
                        <span>Theater</span>
                      </button>
                    </div>
                  </div>

                  {/* Project 2: NeXus-Docs Standalone */}
                  <div className="glass-card" style={{ padding: '10px 12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <FileText size={14} style={{ color: '#2563eb' }} />
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                          NeXus-Docs Converter
                        </span>
                      </div>
                      <span style={{
                        fontSize: 9.5,
                        fontWeight: 700,
                        padding: '1.5px 6px',
                        borderRadius: 4,
                        background: 'rgba(37, 99, 235, 0.14)',
                        color: '#2563eb',
                        border: '1px solid rgba(37, 99, 235, 0.3)',
                      }}>
                        v2.0.0 • Offline
                      </span>
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      High-performance multi-format document parser, Markdown/PDF engine, local doc viewer.
                    </div>
                  </div>

                  {/* Category 2: 🚀 Coming Soon Projects */}
                  <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5, marginTop: 4 }}>
                    <Sparkles size={11} style={{ color: 'var(--accent-primary)' }} />
                    <span>🚀 Coming Soon (Lab Incubator)</span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {/* Coming Soon 1: NeXus Cloud Mesh */}
                    <div className="glass-card" style={{ padding: '8px 10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Box size={12} style={{ color: '#0284c7' }} />
                          <span>NeXus Cloud Mesh</span>
                        </div>
                        <span style={{ fontSize: 9, padding: '1px 5px', borderRadius: 4, background: 'rgba(2, 132, 199, 0.14)', color: '#0284c7', fontWeight: 700 }}>
                          IN DEV
                        </span>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                        Decentralized peer-to-peer encrypted storage fabric across all LAN nodes.
                      </div>
                    </div>

                    {/* Coming Soon 2: NeXus Code IDE */}
                    <div className="glass-card" style={{ padding: '8px 10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <FileCode size={12} style={{ color: '#9333ea' }} />
                          <span>NeXus Code IDE</span>
                        </div>
                        <span style={{ fontSize: 9, padding: '1px 5px', borderRadius: 4, background: 'rgba(147, 51, 234, 0.14)', color: '#9333ea', fontWeight: 700 }}>
                          ALPHA 2026
                        </span>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                        Sovereign offline-first AI-assisted programming environment &amp; compiler.
                      </div>
                    </div>

                    {/* Coming Soon 3: NeXus AI Assistant */}
                    <div className="glass-card" style={{ padding: '8px 10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Radio size={12} style={{ color: '#db2777' }} />
                          <span>NeXus AI (BlackFlag v3)</span>
                        </div>
                        <span style={{ fontSize: 9, padding: '1px 5px', borderRadius: 4, background: 'rgba(219, 39, 119, 0.14)', color: '#db2777', fontWeight: 700 }}>
                          PREVIEW
                        </span>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                        Local neural engine for autonomous voice directives and screen automation.
                      </div>
                    </div>

                    {/* Coming Soon 4: NeXus OS Core */}
                    <div className="glass-card" style={{ padding: '8px 10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Cpu size={12} style={{ color: '#059669' }} />
                          <span>NeXus OS Core</span>
                        </div>
                        <span style={{ fontSize: 9, padding: '1px 5px', borderRadius: 4, background: 'rgba(5, 150, 105, 0.14)', color: '#059669', fontWeight: 700 }}>
                          LABS
                        </span>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                        Sovereign microkernel appliance OS for dedicated home lab media servers.
                      </div>
                    </div>

                    {/* Coming Soon 5: NeXus Transcoder Grid */}
                    <div className="glass-card" style={{ padding: '8px 10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Zap size={12} style={{ color: '#d97706' }} />
                          <span>NeXus Transcoder Grid</span>
                        </div>
                        <span style={{ fontSize: 9, padding: '1px 5px', borderRadius: 4, background: 'rgba(217, 119, 6, 0.14)', color: '#d97706', fontWeight: 700 }}>
                          PLANNED
                        </span>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                        Distributed LAN GPU hardware transcoding grid for simultaneous 8K streams.
                      </div>
                    </div>
                  </div>

                </div>
              )}
            </div>

            {/* About & Settings List */}
            <div className="glass-panel" style={{ overflow: 'hidden', padding: 0, marginTop: 4 }}>
              <div
                onClick={() => onOpenPanel('about')}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '10px 14px', borderBottom: '1px solid var(--glass-border)',
                  cursor: 'pointer', fontSize: 12, color: 'var(--text-primary)',
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Globe size={14} style={{ color: 'var(--accent-primary)' }} />
                  <span>About NeXusWeb v11.5.0</span>
                </div>
                <ChevronRight size={13} color="var(--text-muted)" />
              </div>

              <div
                onClick={() => onOpenPanel('settings')}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '10px 14px', cursor: 'pointer', fontSize: 12, color: 'var(--text-primary)',
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Settings size={14} style={{ color: 'var(--accent-primary)' }} />
                  <span>Browser Settings</span>
                </div>
                <ChevronRight size={13} color="var(--text-muted)" />
              </div>
            </div>

          </div>
        )}
      </div>
    </PanelShell>
  )
}
