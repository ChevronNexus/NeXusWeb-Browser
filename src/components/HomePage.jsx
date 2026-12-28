import React, { useState, useEffect } from 'react'
import logoImg from '../assets/logo.png'
import {
  Search, Shield, EyeOff, Terminal, Zap, Radio, Globe, Lock,
  Cpu, ExternalLink, RefreshCw, Layers, Sparkles, Clock, ArrowUpRight,
  Image, Palette, FolderOpen, X
} from 'lucide-react'

import { resolveNavigationUrl } from '../utils/urlHelper'

export default function HomePage({
  mode = 'normal',
  onPortClick,
  onModeChange,
  onNewTab,
  onNavigate,
  onOpenSettings,
  onOpenPanel,
}) {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedEngine, setSelectedEngine] = useState('DuckDuckGo')
  const [activePorts, setActivePorts] = useState([])
  const [scanning, setScanning] = useState(false)
  const [timeStr, setTimeStr] = useState('')
  const [dateStr, setDateStr] = useState('')
  const [vpnConfig, setVpnConfig] = useState({ mode: 'direct', region: 'direct' })
  const [showWallpaperMenu, setShowWallpaperMenu] = useState(false)
  const [wallpaperConfig, setWallpaperConfig] = useState({
    wallpaper: '',
    wallpaperType: 'none',
    wallpaperBlur: 0,
    wallpaperOpacity: 0.85,
  })

  // Fetch persistent wallpaper & search engine settings
  const fetchWallpaperSettings = async () => {
    try {
      const s = await window.nexus?.settings?.get?.()
      if (s) {
        if (s.searchEngine?.name) {
          setSelectedEngine(s.searchEngine.name)
        }
        setWallpaperConfig({
          wallpaper: s.wallpaper || '',
          wallpaperType: s.wallpaperType || 'none',
          wallpaperBlur: s.wallpaperBlur ?? 0,
          wallpaperOpacity: s.wallpaperOpacity ?? 0.85,
        })
      }
    } catch (e) {}
  }

  useEffect(() => {
    fetchWallpaperSettings()
    const unsub = window.nexus?.settings?.onSettingsChanged?.((newSettings) => {
      if (newSettings) {
        if (newSettings.searchEngine?.name) {
          setSelectedEngine(newSettings.searchEngine.name)
        }
        setWallpaperConfig({
          wallpaper: newSettings.wallpaper || '',
          wallpaperType: newSettings.wallpaperType || 'none',
          wallpaperBlur: newSettings.wallpaperBlur ?? 0,
          wallpaperOpacity: newSettings.wallpaperOpacity ?? 0.85,
        })
      }
    })
    return () => unsub?.()
  }, [])

  // Real-time Clock
  useEffect(() => {
    const updateClock = () => {
      const now = new Date()
      setTimeStr(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
      setDateStr(now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }))
    }
    updateClock()
    const timer = setInterval(updateClock, 15000)
    return () => clearInterval(timer)
  }, [])

  // Scan local dev ports (Manual on-demand or initial load, zero background interval)
  const scanPorts = async () => {
    setScanning(true)
    try {
      const ports = await window.nexus?.scanPorts?.()
      if (ports) setActivePorts(ports)
    } catch (e) {
      console.warn('Port scan error:', e)
    } finally {
      setScanning(false)
    }
  }

  useEffect(() => {
    scanPorts()
    window.nexus?.proxy?.getConfig?.().then((conf) => {
      if (conf) setVpnConfig(conf)
    }).catch(() => {})
  }, [])

  const searchEngines = [
    { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q={query}' },
    { name: 'Google', url: 'https://www.google.com/search?q={query}' },
    { name: 'Bing', url: 'https://www.bing.com/search?q={query}' },
    { name: 'Brave', url: 'https://search.brave.com/search?q={query}' },
  ]

  const handleSearchSubmit = (e) => {
    e.preventDefault()
    const query = searchQuery.trim()
    if (!query) return

    const engine = searchEngines.find(e => e.name === selectedEngine) || searchEngines[0]
    const targetUrl = resolveNavigationUrl(query, engine)

    if (onNavigate) {
      onNavigate(targetUrl)
    } else if (onNewTab) {
      onNewTab(targetUrl)
    }
  }

  const handleSetVpnRegion = async (region) => {
    const res = await window.nexus?.proxy?.setMode?.(region)
    if (res?.success) {
      setVpnConfig({
        mode: region === 'direct' ? 'direct' : 'relay',
        region,
        isThirdParty: region !== 'direct',
      })
    }
  }

  const PRESET_GIFS = [
    { name: '✨ Synthwave Sun', type: 'gif', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExdW9qbnRkZXc1Znk1Mm1mYnU5amNpaTV3cmptdWNkcnpmNnp3ZnNmciZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/L1R1tvI9svkIWwpVYr/giphy.gif' },
    { name: '⚡ Matrix Stream', type: 'gif', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExanlpZ2Vqc2R4cWJicmZ0dzdyMmR6enYxc3p5eDRscDZ6aDFndW54MyZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/ule4akeXnUSva/giphy.gif' },
    { name: '🌆 Cyber City Rain', type: 'gif', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExcTYwNXR6N3F0aHRyNm55bHNuMzRyaGV4c2R1czIydW1rYXVvODZtaiZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/xT9IgzoKnwFNmISR8I/giphy.gif' },
    { name: '🚀 Pixel Space Drift', type: 'gif', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExM3ZkNzR4cHNwZXR4NXpnM20zOHF4cnRhb2p3bnFmN2R0NGQ1ZWx4cCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/l0HlTy9x8FxBtVCAE/giphy.gif' },
    { name: '🌌 Hyperspace Warp', type: 'gif', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExbDVqenpyZ2Fva2J6aGZ1OHFzaGl4ZDN2MXY2d3R5bXN0Y3h5dXp2YSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/3o7btQ8jDTPGDpgIxW/giphy.gif' },
  ]

  const PRESET_WALLPAPERS = [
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
  ]

  const handleSelectLocalWallpaper = async () => {
    try {
      const res = await window.nexus?.settings?.selectWallpaper?.()
      if (res && res.success && res.fileUrl) {
        const patch = { wallpaper: res.fileUrl, wallpaperType: 'custom' }
        await window.nexus?.settings?.update?.(patch)
        setWallpaperConfig(prev => ({ ...prev, ...patch }))
        setShowWallpaperMenu(false)
      }
    } catch (e) {}
  }

  const handleSetPresetWallpaper = async (wp) => {
    try {
      const patch = { wallpaper: wp.url, wallpaperType: wp.type }
      await window.nexus?.settings?.update?.(patch)
      setWallpaperConfig(prev => ({ ...prev, ...patch }))
      setShowWallpaperMenu(false)
    } catch (e) {}
  }

  const handleClearWallpaper = async () => {
    try {
      const patch = { wallpaper: '', wallpaperType: 'none' }
      await window.nexus?.settings?.update?.(patch)
      setWallpaperConfig(prev => ({ ...prev, ...patch }))
      setShowWallpaperMenu(false)
    } catch (e) {}
  }

  return (
    <div
      style={{
        minHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '48px 24px 72px 24px',
        position: 'relative',
        overflowY: 'auto',
        background: 'var(--bg-base)',
      }}
    >
      {/* Background Wallpaper Layer (Image or Animated GIF) */}
      {wallpaperConfig.wallpaper && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundImage: `url("${wallpaperConfig.wallpaper}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundRepeat: 'no-repeat',
            filter: `blur(${wallpaperConfig.wallpaperBlur || 0}px)`,
            opacity: wallpaperConfig.wallpaperOpacity ?? 0.85,
            zIndex: 0,
            pointerEvents: 'none',
            transition: 'opacity 0.3s ease, filter 0.3s ease',
          }}
        />
      )}

      <div style={{ width: '100%', maxWidth: 920, display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', zIndex: 1 }}>
        
        {/* 1. Header: Monochromatic Brand, Wallpaper Picker & Digital Clock */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginBottom: 38 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 'var(--radius-lg)',
                background: 'var(--glass-bg)',
                backdropFilter: 'var(--glass-blur)',
                WebkitBackdropFilter: 'var(--glass-blur)',
                border: '1px solid var(--glass-border)',
                boxShadow: '0 4px 16px rgba(0, 212, 255, 0.15), var(--glass-shadow-sm)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 4,
              }}
            >
              <img src={logoImg} alt="NeXusWeb" style={{ width: 38, height: 38, objectFit: 'contain' }} />
            </div>

            <div>
              <h1
                style={{
                  margin: 0,
                  fontSize: 25,
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                  color: 'var(--text-primary)',
                }}
              >
                NeXusWeb <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--accent-primary)', letterSpacing: '0.04em' }}>V11.0.0</span>
              </h1>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>
                Sovereign Personal Computing & Local Infrastructure
              </div>
            </div>
          </div>

          {/* Right Header: Wallpaper Button & Minimalist Frosted Clock */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {/* Wallpaper Quick Switcher */}
            <div style={{ position: 'relative' }}>
              <button
                onClick={() => setShowWallpaperMenu(prev => !prev)}
                className="glass-btn"
                style={{
                  padding: '6px 12px',
                  borderRadius: 'var(--radius-full)',
                  fontSize: 11.5,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  borderColor: wallpaperConfig.wallpaper ? 'var(--accent-primary)' : 'var(--glass-border)',
                }}
                title="Change Background Wallpaper (Image / GIF)"
              >
                <Image size={13} color={wallpaperConfig.wallpaper ? 'var(--accent-primary)' : 'var(--text-secondary)'} />
                <span>Wallpaper</span>
              </button>

              {showWallpaperMenu && (
                <div
                  className="glass-card"
                  style={{
                    position: 'absolute',
                    top: 38,
                    right: 0,
                    width: 260,
                    padding: '12px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--glass-bg-elevated)',
                    backdropFilter: 'var(--glass-blur)',
                    WebkitBackdropFilter: 'var(--glass-blur)',
                    border: '1px solid var(--glass-border)',
                    boxShadow: 'var(--glass-shadow-lg)',
                    zIndex: 200,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                      Background Wallpaper
                    </div>
                    <button
                      onClick={() => setShowWallpaperMenu(false)}
                      style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 2 }}
                    >
                      <X size={12} />
                    </button>
                  </div>

                  <button
                    onClick={handleSelectLocalWallpaper}
                    className="glass-btn-primary"
                    style={{ padding: '6px 10px', fontSize: 11, width: '100%', justifyContent: 'center' }}
                  >
                    <FolderOpen size={12} />
                    <span>Upload Image / GIF File</span>
                  </button>

                  {/* 5 Animated GIFs Section */}
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-primary)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Sparkles size={11} />
                    <span>5 ANIMATED GIFS & SYNTHWAVE</span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                    {PRESET_GIFS.map(pw => (
                      <button
                        key={pw.name}
                        onClick={() => handleSetPresetWallpaper(pw)}
                        className="glass-btn"
                        style={{
                          padding: '5px 6px',
                          fontSize: 10,
                          textAlign: 'center',
                          justifyContent: 'center',
                          borderColor: wallpaperConfig.wallpaper === pw.url ? 'var(--accent-primary)' : 'var(--glass-border)',
                          color: wallpaperConfig.wallpaper === pw.url ? 'var(--accent-primary)' : 'var(--text-primary)',
                        }}
                      >
                        {pw.name}
                      </button>
                    ))}
                  </div>

                  {/* 10 Curated 4K Wallpapers Section */}
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', marginTop: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Image size={11} />
                    <span>10 HIGH-RES 4K WALLPAPERS</span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, maxHeight: 180, overflowY: 'auto', paddingRight: 2 }}>
                    {PRESET_WALLPAPERS.map(pw => (
                      <button
                        key={pw.name}
                        onClick={() => handleSetPresetWallpaper(pw)}
                        className="glass-btn"
                        style={{
                          padding: '5px 6px',
                          fontSize: 9.5,
                          textAlign: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          borderColor: wallpaperConfig.wallpaper === pw.url ? 'var(--accent-primary)' : 'var(--glass-border)',
                          color: wallpaperConfig.wallpaper === pw.url ? 'var(--accent-primary)' : 'var(--text-primary)',
                        }}
                        title={pw.name}
                      >
                        {pw.name}
                      </button>
                    ))}
                  </div>

                  {wallpaperConfig.wallpaper && (
                    <button
                      onClick={handleClearWallpaper}
                      className="glass-btn"
                      style={{ padding: '5px 10px', fontSize: 10.5, marginTop: 4, width: '100%', justifyContent: 'center' }}
                    >
                      Remove Wallpaper
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Minimalist Frosted Clock */}
            <div
              className="glass-panel"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '6px 14px',
                borderRadius: 'var(--radius-full)',
              }}
            >
              <Clock size={14} color="var(--text-secondary)" />
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '0.03em' }}>
                  {timeStr || '00:00'}
                </span>
                <span style={{ fontSize: 9.5, fontWeight: 600, color: 'var(--text-muted)' }}>
                  {dateStr || 'Loading...'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Frosted Glass Search Capsule */}
        <div style={{ width: '100%', maxWidth: 680, marginBottom: 38 }}>
          <form onSubmit={handleSearchSubmit}>
            <div
              className="glass-capsule"
              style={{
                height: 48,
                display: 'flex',
                alignItems: 'center',
                padding: '0 16px',
                gap: 12,
              }}
            >
              <Search size={18} color="var(--text-muted)" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${selectedEngine} or type a URL (e.g. localhost:3000)...`}
                style={{
                  flex: 1,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-primary)',
                  fontSize: 14,
                  fontWeight: 500,
                  outline: 'none',
                  fontFamily: 'var(--font-sans)',
                }}
              />
              <button
                type="submit"
                className="glass-btn-primary"
                style={{
                  padding: '6px 16px',
                  borderRadius: 'var(--radius-full)',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Search
              </button>
            </div>
          </form>

          {/* Clean Engine Selector Pills */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12 }}>
            {searchEngines.map((eng) => {
              const isSelected = selectedEngine === eng.name
              return (
                <button
                  key={eng.name}
                  type="button"
                  onClick={() => setSelectedEngine(eng.name)}
                  style={{
                    padding: '3px 10px',
                    borderRadius: 'var(--radius-full)',
                    border: isSelected ? '1px solid var(--text-primary)' : '1px solid transparent',
                    background: isSelected ? 'var(--text-primary)' : 'transparent',
                    color: isSelected ? 'var(--bg-base)' : 'var(--text-muted)',
                    fontSize: 11,
                    fontWeight: isSelected ? 700 : 500,
                    cursor: 'pointer',
                    transition: 'all 0.12s ease',
                  }}
                >
                  {eng.name}
                </button>
              )
            })}
          </div>
        </div>

        {/* 3. Layered Frosted Glass Cards (4 Core Features) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 16,
            width: '100%',
            marginBottom: 36,
          }}
        >
          {/* Card 1: Virtual Sandbox */}
          <div className="glass-card glass-card-interactive" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-hover)',
                  border: '1px solid var(--glass-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-primary)',
                }}
              >
                <EyeOff size={18} />
              </div>
              <span className="glass-pill" style={{ fontSize: 9.5 }}>100% RAM</span>
            </div>

            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 3 }}>Virtual Sandbox</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                RAM-only session. Auto-vaporizes all cookies and cache on exit.
              </div>
            </div>

            <button
              onClick={() => {
                if (window.nexus?.openPrivateDen) {
                  window.nexus.openPrivateDen('nexusweb://home')
                } else if (window.nexus?.openNewWindow) {
                  window.nexus.openNewWindow('nexusweb://home', true)
                }
              }}
              className="glass-btn"
              style={{ marginTop: 'auto', width: '100%', fontSize: 11.5 }}
            >
              <span>Launch Sandbox</span>
              <ArrowUpRight size={12} />
            </button>
          </div>

          {/* Card 2: Privacy Tunnel */}
          <div className="glass-card glass-card-interactive" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-hover)',
                  border: '1px solid var(--glass-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-primary)',
                }}
              >
                <Shield size={18} />
              </div>
              <span className="glass-pill" style={{ fontSize: 9.5 }}>
                {vpnConfig.mode === 'custom'
                  ? 'CUSTOM'
                  : vpnConfig.mode === 'relay'
                  ? `RELAY ${vpnConfig.region?.toUpperCase()}`
                  : 'DIRECT'}
              </span>
            </div>

            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 3 }}>Proxy Relay</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                Zero-restart third-party relays &amp; custom proxy routing.
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 'auto' }}>
              {['direct', 'sg', 'uk', 'nl'].map(reg => {
                const isActive = (vpnConfig.region || 'direct') === reg && (reg === 'direct' || vpnConfig.mode === 'relay')
                return (
                  <button
                    key={reg}
                    onClick={() => handleSetVpnRegion(reg)}
                    style={{
                      padding: '3px 6px',
                      borderRadius: 'var(--radius-xs)',
                      border: isActive ? '1px solid var(--text-primary)' : '1px solid var(--glass-border)',
                      background: isActive ? 'var(--text-primary)' : 'transparent',
                      color: isActive ? 'var(--bg-base)' : 'var(--text-secondary)',
                      fontSize: 9.5,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      cursor: 'pointer',
                    }}
                  >
                    {reg}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Card 3: Port Radar */}
          <div className="glass-card glass-card-interactive" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-hover)',
                  border: '1px solid var(--glass-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-primary)',
                }}
              >
                <Radio size={18} className={scanning ? 'spin-anim' : ''} />
              </div>
              <span className="glass-pill" style={{ fontSize: 9.5 }}>{activePorts.length} Active</span>
            </div>

            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 3 }}>Port Radar</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                Instant detection of local Vite, Next.js, and API dev servers.
              </div>
            </div>

            <div style={{ display: 'flex', gap: 4, marginTop: 'auto' }}>
              <button
                onClick={() => onPortClick?.('http://localhost:3000')}
                className="glass-btn"
                style={{ flex: 1, padding: '4px', fontSize: 10.5 }}
              >
                :3000
              </button>
              <button
                onClick={() => onPortClick?.('http://localhost:5173')}
                className="glass-btn"
                style={{ flex: 1, padding: '4px', fontSize: 10.5 }}
              >
                :5173
              </button>
              <button
                onClick={() => onOpenPanel?.('ports')}
                className="glass-btn"
                style={{ padding: '4px 8px', fontSize: 10.5 }}
              >
                All
              </button>
            </div>
          </div>

          {/* Card 4: Dev Suite */}
          <div className="glass-card glass-card-interactive" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-hover)',
                  border: '1px solid var(--glass-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-primary)',
                }}
              >
                <Terminal size={18} />
              </div>
              <span className="glass-pill" style={{ fontSize: 9.5 }}>DevTools</span>
            </div>

            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 3 }}>Developer Suite</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                REST client, live CSS inspector & embedded terminal.
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 'auto' }}>
              <button
                onClick={() => onOpenPanel?.('api-workbench')}
                className="glass-btn"
                style={{ padding: '4px', fontSize: 10.5 }}
              >
                REST
              </button>
              <button
                onClick={() => onOpenPanel?.('terminal')}
                className="glass-btn"
                style={{ padding: '4px', fontSize: 10.5 }}
              >
                CLI (Ctrl+`)
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  )
}

