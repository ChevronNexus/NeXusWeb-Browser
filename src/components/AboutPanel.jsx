import React, { useState, useEffect } from 'react'
import chevronLogoImg from '../assets/chevron_nexus_logo.jpg'
import {
  Info, Sparkles, Shield, Lock, Zap, Settings, Keyboard,
  Globe, Check, RefreshCw, Star, Home, ArrowRight, ExternalLink,
  Cpu, Terminal, Layers, Heart, Download, X, Play, Sliders, Activity,
  Maximize2, Eye, Server, Compass, Puzzle, Radio, Smartphone, HardDrive, CheckCircle2,
  Share2, Tv, Plug, FileText, Film, Music, Wifi
} from 'lucide-react'

export default function AboutPanel({ onClose, onOpenShortcuts, onOpenSettings, onOpenWelcomeTour }) {
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updateStatus, setUpdateStatus] = useState(null)

  // Handle Escape key to close modal
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true)
    setUpdateStatus('checking')
    try {
      const res = await window.nexus?.updater?.check?.()
      setTimeout(() => {
        setCheckingUpdate(false)
        setUpdateStatus(res?.isUpdateAvailable ? 'available' : 'latest')
      }, 700)
    } catch (e) {
      setTimeout(() => {
        setCheckingUpdate(false)
        setUpdateStatus('latest')
      }, 700)
    }
  }

  const handleLaunchUpgrader = async () => {
    setUpdateStatus('installing')
    try {
      await window.nexus?.updater?.install?.()
    } catch (e) {
      console.warn('Error launching setup upgrader:', e)
    }
  }

  const philosophyPillars = [
    {
      icon: Home,
      title: 'Local-First Sovereign Core',
      desc: 'Software runs directly on your physical hardware with zero telemetry and 100% offline-first capability.',
      color: 'var(--accent-primary)',
    },
    {
      icon: Lock,
      title: 'Absolute Privacy & Encryption',
      desc: 'Zero data logging, zero cloud tracking, strict WebRTC leak prevention, and ephemeral memory-only sandbox modes.',
      color: 'var(--green)',
    },
    {
      icon: Star,
      title: 'Perpetual Ownership',
      desc: 'No SaaS fees, no subscriptions, and no lock-in. Permanent license with full local data control.',
      color: 'var(--yellow)',
    },
  ]

  const prototypeMilestones = [
    {
      version: 'Prototypes V1 — V2',
      title: 'Genesis & Sovereign Isolation Engine',
      badge: 'Architecture',
      items: [
        'Local-first decentralized foundation with zero cloud telemetry dependencies.',
        'Four distinct network isolation modes: Normal Web, Localhost & LAN, Strict Air-Gapped, and Developer Mode.',
        'Multi-session embedded PTY terminal powered by @xterm/xterm with persistent tab state.',
      ],
    },
    {
      version: 'Prototypes V3 — V4',
      title: 'Developer Productivity Suite & Radar',
      badge: 'Developer Power',
      items: [
        'Synchronized dual split-view engine with dynamic draggable splitter (10% to 90%) and 50/50 reset.',
        'Background localhost port scanner auto-detecting Vite, Next.js, Django, and Express servers with 1-click PID killer.',
        'Native REST & GraphQL API Workbench with environment variable interpolation and syntax beautifier.',
        'Live HTTP request inspector logging status codes, payload sizes, and header timings.',
      ],
    },
    {
      version: 'Prototypes V5 — V6',
      title: 'Safari-Style Media Player & Glass Design System',
      badge: 'Media & UI',
      items: [
        'Safari-style floating translucent glass pill video player with timeline scrubber and 10s jump controls.',
        'Picture-in-Picture (PiP) controller and high-DPI video frame snapshot tool.',
        'Distraction-free typography Reader Mode supporting 10 license-free fonts and customizable line heights.',
        'Dynamic multi-part accelerated download manager with work-stealing segmentation and crash-safe resuming.',
      ],
    },
    {
      version: 'Prototypes V7 — V7.5',
      title: 'Privacy Tunnel & Visual Customization',
      badge: 'Network & Themes',
      items: [
        'Multi-region high-speed privacy tunnel & VPN bridge (Direct, US, NL, SG, UK, DE) with live latency ping benchmarks.',
        'Custom wallpaper studio supporting animated GIFs, high-res photos, blur controls, and opacity sliders.',
        'Dual-accent theme customizer with instant reactive CSS variable styling and global command palette (Ctrl+K).',
      ],
    },
    {
      version: 'Prototypes V8 — V8.1',
      title: 'Ad Shield, Passwords Vault, Extensions & PWAs',
      badge: 'Security & Apps',
      items: [
        'Built-in network ad blocker + <50ms YouTube video ad fast-forwarder and anti-adblock defuser.',
        'Encrypted Passwords & AutoFill vault (Ctrl+Shift+P) with high-entropy generator and security auditing.',
        'Full Chrome Extensions Management Center (Ctrl+Shift+A) supporting Chrome Web Store and unpacked CRX files.',
        'Chrome-style standalone WebApp & PWA Launcher with 1-click desktop shortcut creation.',
        'Browser Task Manager (Shift+Escape) with real-time CPU & memory process telemetry and task terminator.',
      ],
    },
    {
      version: 'Prototype V8.5.0',
      title: 'Ultra High-Performance, Low-RAM & Android APK Ready',
      badge: 'Performance',
      items: [
        'DirectComposition hardware GPU rasterization & zero-copy video decoding pipeline for smooth 4K/60fps playback.',
        'Intelligent Low-RAM Engine with Windows Working Set memory page compaction and 1-click RAM cleaner.',
        'Full Native Android Container scaffold (android/) and touch-optimized bottom navigation bar.',
        'Fine-tuned V8 JIT compiler flags (--max-old-space-size=4096 --expose-gc) for rapid GC cycles and snappy tab switching.',
      ],
    },
    {
      version: 'Prototype V9.0.1',
      title: 'ChevronNexus Zero-Knowledge Sync Foundation',
      badge: 'E2EE Foundation',
      items: [
        'Zero-Knowledge End-to-End Encrypted (E2EE) Sync System for Bookmarks, Passwords, History, Tabs, Notes, and Settings.',
        'Client-side PBKDF2 (600k rounds) key derivation and AES-256-GCM authenticated payload encryption.',
        'Emergency 12-Word BIP39 mnemonic recovery phrase generator and RFC 6238 TOTP Two-Factor Authentication.',
        'Real-time WebSocket cross-device push notifications and instant Send-to-Device tab forwarding.',
      ],
    },
    {
      version: 'Release V9.1.0',
      title: 'Default Browser, Reader Overhaul, Dual Stores & Sync 1.2.0',
      badge: 'Major Release',
      items: [
        '1-Click Windows & Linux Default Browser protocol registration with instant system settings launcher.',
        'Overhauled Reader View with full structured page extraction, unlimited smooth scrolling, and typography settings.',
        'Dual Extension Store Discovery: Search and 1-click install from Chrome Web Store & Microsoft Edge Add-ons.',
        'ScratchPad Developer Suite with instant Vault sync, Markdown (.md), Plain Text (.txt), JSON, and HTML exports.',
        'Control Center intuitive Back navigation header and unified translucent glass design hierarchy.',
        'ChevronNexus Sync 1.2.0 with zero-knowledge E2EE vault, WebSocket push, and 12-word recovery.',
      ],
    },
    {
      version: 'Release V9.5.0',
      title: 'GitHub Releases Auto-Updater, Standalone Uninstaller & Setup Suite',
      badge: 'Latest Production Release',
      highlight: true,
      items: [
        'Automated GitHub Releases update engine connecting to ChevronNexus/NeXusWeb-Browser with stream progress & speed.',
        'Dedicated Standalone Windows Uninstaller (uninstaller.exe) with optional user browsing data retention.',
        'Dedicated Standalone Zero-Lock Binary Updater (updater.exe) for seamless in-place application replacement.',
        'All-in-one Setup Installer (setup.exe) bundling main browser, updater, and uninstaller with Windows Registry integration.',
        'Interactive Update Center in Settings with 1-click update check, release notes, and restart prompt.',
      ],
    },
    {
      version: 'Release V9.5.1',
      title: 'Performance & UI Polish, Universal Dark/Light Sync & Loading Progress',
      badge: 'Major Performance Polish',
      items: [
        'Electric Cyan / Blue glowing loading progress strip under the Omnibox URL bar.',
        'Zero-flicker dynamic native dark and light mode synchronization across all websites.',
        'Silky-smooth animations across 3-dot Menu, Control Center, drawers, tabs, and modal panels.',
        'High-performance YouTube and media streaming pipeline with 64MB buffer and background throttle guard.',
        'Refined TabBar and AddressBar heights and layout eliminating any text or icon cutoff.',
      ],
    },
    {
      version: 'Release V9.6.0',
      title: '1.5x Launch Speed Acceleration & First-Time Welcome Experience',
      badge: 'Production Release',
      items: [
        'Chromium V8 bytecode caching (--v8-cache-options=code) and instant 0ms flash-free startup.',
        'Deferred non-critical subsystems post-first-paint achieving sub-150ms cold launch (1.5x faster than Microsoft Edge).',
        'Interactive First-Time Installation Welcome & Setup Experience (Themes, Sovereign Modes, Ad-Shield).',
        'Sovereign Mode Wallpapers, 5 Animated GIFs & 10 Curated 4K High-Res Wallpapers.',
        'Zero-flicker dark/light mode hardware-accelerated color morphing.',
      ],
    },
    {
      version: 'Release V10.5.0',
      title: 'ChevronNexus Home Server, Universal File Engine & Sovereign Architecture',
      badge: 'Previous',
      highlight: false,
      items: [
        'ChevronNexus Lab Ecosystem: Integrated ChevronNexus Home (Pro) Server — transform your PC into a private home server with instant file sharing, HD media streaming, automated backups, and WiFi monitoring.',
        'Universal Native File Support: Built-in rendering & viewer for Documents (.docx, .pdf, .txt, .xlsx, .pptx), Images (.jpg, .png, .gif, .svg, .webp, .heic), and Audio/Video (.mp3, .wav, .mp4, .mkv, .mov, .hevc).',
        'Enhanced Cloudflare Turnstile & Google OAuth verification with full Client Hints and Referer synchronization.',
        'Zero-tamper prototype architecture with native Blink automation-controlled suppression.',
        'Unified single-session network request, ad-blocking, and privacy filtering pipeline.',
        'Next-Generation Sovereign Security Architecture (NSS-A) Foundation with Windows AppContainer micro-sandboxing roadmap.',
      ],
    },
    {
      version: 'Release V10.5.5',
      title: 'Final Electron Edition — Security Hardened, Lean Packaging & Bug-Free Polish',
      badge: 'Final Electron',
      highlight: false,
      items: [
        'Lean packaging pipeline removing ~332 MB of leftover legacy binaries from app.asar.',
        'DPAPI / safeStorage encryption at rest for Password Vault, Autofill Profiles & Sync credentials.',
        'Genuine offline Base32 RFC 6238 TOTP 2FA with zero external secret leakage, plus embedded WebSocket sync & Send Tab.',
        'Honest app.getAppMetrics() memory telemetry, real tab hibernation with scroll restore, and exact-PID cleanup.',
        'Windows D3D11 hardware video decode, accurate Chromium 120 UA/Client Hints, and fixed Chrome VPN/Proxy bridge auth.',
        'Single-instance lock, multi-window isolation, XSS/injection hardening, atomic JSON storage, and HTTPS SHA-256 updater.',
      ],
    },
    {
      version: 'Release V11.0.0',
      title: 'Rust + Tauri 2 Core — Native Host, SQLite WAL, Zero-Restart Relay & Private Den',
      badge: 'Previous Major',
      highlight: false,
      items: [
        'Replaced Electron 28 + Node.js with a native Rust + Tauri 2 host (~8.5 MB binary) preserving the exact NeXusWeb frameless UI.',
        'Modern WebView2 compatibility fixing Google Sign-In (accounts.google.com) and Cloudflare Turnstile.',
        'SQLite WAL local storage, zero-restart local Rust proxy relay, and enforced per-window Normal | LAN | Strict | Dev modes.',
        'Isolated Private Den windows with VPN-only Control Center, native Windows Setup (/SILENT /UPDATE), and GitHub Releases updater.',
      ],
    },
    {
      version: 'Release V11.5.0',
      title: 'Bundled Chromium 158 (CEF) + Rust Host — Zero Edge/WebView2, AdBlock, Extensions & BYO WireGuard',
      badge: 'Current Release',
      highlight: true,
      items: [
        'Bundled sandboxed Chromium 158 (CEF) + native Rust host with zero Microsoft Edge / WebView2 dependency and full Google Sign-In & Cloudflare Turnstile compatibility.',
        'Built-in network + path AdBlock, YouTube Video Ad-Shield, Anti-Adblock Defuser, GPC/DNT headers, and live WebRTC IP-leak policy control.',
        'CRX3/CRX2 Chrome Web Store & unpacked extension manager (including direct Add to Chrome hook), BYO WireGuard .conf tunnel manager, and zero-restart local Rust proxy relay.',
        'True RAM-only Private Den windows (in-memory RequestContext, VPN-only Control Center, zero disk/SQLite writes).',
        'Multi-tab BrowserViews, Split View, Reader View, Browser Task Manager, tab hibernation, PTY Terminal, Port Radar, Password Vault, and offline TOTP 2FA.',
      ],
    },
    {
      version: 'Roadmap V11.5.5',
      title: 'Upcoming Release — macOS 13+ (Ventura+), Linux x64 & Cross-Platform Installers',
      badge: 'Next Up',
      highlight: false,
      items: [
        'macOS 13+ (Ventura+) Apple Silicon (ARM64) & Intel .app/.dmg build powered by the unified CEF 158 + Rust host.',
        'Linux x64 (.AppImage / .deb) and Windows /SILENT /UPDATE installer wrapping the CEF 158 bundle.',
        'macOS Keychain integration, native window drag/traffic-light polish, and GitHub Actions CI matrix.',
      ],
    },
  ]

  return (
    <div
      id="about-modal-backdrop"
      onClick={(e) => {
        if (e.target.id === 'about-modal-backdrop') onClose?.()
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 950,
        backgroundColor: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'var(--glass-blur)',
        WebkitBackdropFilter: 'var(--glass-blur)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px',
        animation: 'modalFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      <div
        id="panel-about-dialog"
        style={{
          width: 860,
          maxWidth: '96vw',
          maxHeight: '92vh',
          backgroundColor: 'var(--bg-base)',
          border: '1px solid var(--glass-border)',
          borderRadius: 'var(--radius-xl)',
          boxShadow: 'var(--glass-shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          animation: 'modalZoomIn 0.24s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* Modal Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '14px 22px',
          borderBottom: '1px solid var(--glass-border)',
          background: 'var(--glass-bg)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 32,
              height: 32,
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-hover)',
              border: '1px solid var(--glass-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent-primary)',
            }}>
              <Info size={16} />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
                About NeXusWeb & Chevron Nexus
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                Local-First Decentralized Web Infrastructure & Zero-Knowledge Sync Browser
              </div>
            </div>
          </div>

          <button
            id="panel-about-close"
            onClick={onClose}
            className="glass-btn-icon"
            style={{ width: 30, height: 30 }}
            title="Close (Esc)"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Modal Content */}
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: '22px 24px',
          scrollbarWidth: 'thin',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}>
          
          {/* 1. Hero Showcase Banner (Featuring ONE Med-Large Chevron Nexus Company Logo) */}
          <div style={{
            background: 'var(--glass-bg-card)',
            backdropFilter: 'var(--glass-blur)',
            WebkitBackdropFilter: 'var(--glass-blur)',
            border: '1px solid var(--glass-border)',
            borderRadius: 'var(--radius-lg)',
            padding: '24px 26px',
            position: 'relative',
            boxShadow: 'var(--glass-shadow-sm)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
              
              {/* Single Med-Large Chevron Nexus Company Logo */}
              <div style={{
                width: 92,
                height: 92,
                minWidth: 92,
                borderRadius: 'var(--radius-lg)',
                overflow: 'hidden',
                border: '1.5px solid rgba(0, 212, 255, 0.4)',
                boxShadow: '0 8px 24px rgba(0, 212, 255, 0.2), var(--glass-shadow-sm)',
                backgroundColor: '#07090e',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 4,
              }}>
                <img
                  src={chevronLogoImg}
                  alt="Chevron Nexus"
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              </div>

              {/* Headline & Badges */}
              <div style={{ flex: 1, minWidth: 260 }}>
                <div className="glass-pill" style={{
                  fontSize: 10,
                  fontWeight: 700,
                  marginBottom: 8,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--green)' }} />
                  <span>Privacy-First Personal Computing Infrastructure</span>
                </div>

                <h1 style={{
                  fontSize: 24,
                  fontWeight: 800,
                  margin: '0 0 6px 0',
                  color: 'var(--text-primary)',
                  letterSpacing: '-0.02em',
                }}>
                  Take Back Your <span style={{ color: 'var(--accent-primary)' }}>Digital Sovereignty.</span>
                </h1>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <span className="glass-pill" style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--accent-primary)',
                    borderColor: 'rgba(0, 212, 255, 0.3)',
                    background: 'rgba(0, 212, 255, 0.1)',
                  }}>
                    NeXusWeb v11.5.0 (Bundled Chromium 158 CEF + Rust)
                  </span>

                  <a
                    href="https://www.ChevronNexus.com"
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: 'var(--accent-primary)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      textDecoration: 'none',
                    }}
                  >
                    <Globe size={13} /> www.ChevronNexus.com <ExternalLink size={12} />
                  </a>

                  <button
                    onClick={() => {
                      onClose?.()
                      onOpenWelcomeTour?.()
                    }}
                    className="glass-btn"
                    style={{
                      fontSize: 11,
                      padding: '4px 10px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      color: 'var(--accent-primary)',
                      borderColor: 'var(--accent-primary)',
                    }}
                  >
                    <Sparkles size={12} />
                    <span>Welcome & Setup Tour</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Mission Statement */}
            <div style={{
              marginTop: 18,
              background: 'var(--bg-surface)',
              border: '1px solid var(--glass-border)',
              borderRadius: 'var(--radius-md)',
              padding: '12px 16px',
              fontSize: 12.5,
              lineHeight: 1.55,
              color: 'var(--text-secondary)',
            }}>
              <strong style={{ color: 'var(--text-primary)' }}>Chevron Nexus</strong> builds local-first software engineered to transform everyday hardware into sovereign, hyper-fast, private infrastructure. Zero subscriptions, zero tracking, total ownership.
            </div>
          </div>

          {/* 2. Software Update & In-Place Upgrader Center */}
          <div style={{
            background: 'var(--glass-bg-card)',
            backdropFilter: 'var(--glass-blur)',
            WebkitBackdropFilter: 'var(--glass-blur)',
            border: '1px solid var(--glass-border)',
            borderRadius: 'var(--radius-lg)',
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{
                width: 42,
                height: 42,
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-hover)',
                border: '1px solid var(--glass-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--accent-primary)',
              }}>
                <RefreshCw size={20} className={checkingUpdate ? 'spin-anim' : ''} />
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>Runtime & Update Center</span>
                  <span className="glass-pill" style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: 'var(--green)',
                  }}>
                    v11.5.0 Active
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {checkingUpdate
                    ? 'Checking NeXusWeb release channel...'
                    : updateStatus === 'latest'
                      ? 'You are running NeXusWeb v11.5.0 (Bundled Chromium 158 CEF + Rust).'
                      : updateStatus === 'available'
                        ? 'New release found on GitHub! Open Settings to view details.'
                        : updateStatus === 'installing'
                          ? 'Opening release information...'
                          : 'You are running NeXusWeb v11.5.0 (Bundled Chromium 158 CEF + Rust).'}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                onClick={() => {
                  onClose?.()
                  onOpenSettings?.('updates')
                }}
                className="glass-btn-primary"
                style={{ fontSize: 12, padding: '7px 14px' }}
              >
                <RefreshCw size={13} />
                <span>Open Update Center</span>
              </button>

              <button
                onClick={handleCheckUpdate}
                className="glass-btn glass-btn-primary"
                style={{ fontSize: 12, padding: '7px 16px' }}
              >
                <Download size={14} />
                <span>Check Updates</span>
              </button>
            </div>
          </div>

          {/* 3. ChevronNexus Lab: ChevronNexus Home (Pro) Server Integration */}
          <div
            className="glass-card"
            style={{
              padding: '24px',
              background: 'linear-gradient(135deg, rgba(168, 85, 247, 0.08) 0%, rgba(0, 212, 255, 0.08) 100%)',
              border: '1px solid rgba(168, 85, 247, 0.3)',
              borderRadius: 'var(--radius-lg)',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              boxShadow: 'var(--glass-shadow-sm)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 38,
                  height: 38,
                  borderRadius: 'var(--radius-sm)',
                  background: 'linear-gradient(135deg, rgba(168, 85, 247, 0.25), rgba(0, 212, 255, 0.25))',
                  border: '1px solid rgba(168, 85, 247, 0.4)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#c084fc',
                }}>
                  <Server size={20} />
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>ChevronNexus Lab — Home (Pro) Server</span>
                    <span className="glass-pill" style={{ fontSize: 10, fontWeight: 700, color: '#c084fc', borderColor: 'rgba(168, 85, 247, 0.4)' }}>
                      Ecosystem Feature
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    Your PC is Your Private Home Server · Instant Local Network Infrastructure
                  </div>
                </div>
              </div>

              <span className="glass-pill" style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-primary)', background: 'rgba(0, 212, 255, 0.1)' }}>
                ⚡ UDP Port 45454 Auto-Discovery
              </span>
            </div>

            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
              Transform any computer and WiFi connection into a private, secure home server. Share files, stream HD media, and automate backups across all your paired devices. Everything you need to run your own server — no complicated setup, configurations are automated so you can begin using it immediately.
            </p>

            {/* 4 Feature Pillars Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
              <div className="glass-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: 6, background: 'var(--bg-surface)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--accent-primary)', fontWeight: 700, fontSize: 13 }}>
                  <Share2 size={15} />
                  <span>File Hub</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  Share files across all devices on your WiFi network instantly. Access documents, files, and images across your local network with absolute security.
                </div>
              </div>

              <div className="glass-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: 6, background: 'var(--bg-surface)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#c084fc', fontWeight: 700, fontSize: 13 }}>
                  <Tv size={15} />
                  <span>Media Streaming</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  Stream movie collections, personal videos, and audio libraries onto Smart TVs, streaming sticks, mobile phones, and tablets.
                </div>
              </div>

              <div className="glass-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: 6, background: 'var(--bg-surface)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--green)', fontWeight: 700, fontSize: 13 }}>
                  <HardDrive size={15} />
                  <span>Secure Backups</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  Encrypted network backups run automatically in the background. Schedule custom backup times for specific devices.
                </div>
              </div>

              <div className="glass-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: 6, background: 'var(--bg-surface)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--yellow)', fontWeight: 700, fontSize: 13 }}>
                  <Wifi size={15} />
                  <span>WiFi Monitor</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  Easily view connected devices, monitor bandwidth distribution, and optimize performance across your WiFi.
                </div>
              </div>
            </div>

            {/* App Integrations Banner */}
            <div style={{
              padding: '12px 16px',
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px dashed rgba(168, 85, 247, 0.4)',
              borderRadius: 'var(--radius-sm)',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
            }}>
              <Plug size={18} color="#c084fc" style={{ flexShrink: 0 }} />
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                <strong style={{ color: '#c084fc' }}>App Integrations (Coming on Next Pro Update):</strong> Expand functionality by installing official plugins from our store. Integrate external utilities with our developer API.
              </div>
            </div>
          </div>

          {/* 4. Universal Native File Support & System Formats */}
          <div
            className="glass-card"
            style={{
              padding: '24px',
              border: '1px solid var(--glass-border)',
              borderRadius: 'var(--radius-lg)',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              boxShadow: 'var(--glass-shadow-sm)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 38,
                  height: 38,
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-hover)',
                  border: '1px solid var(--glass-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--accent-primary)',
                }}>
                  <Layers size={20} />
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>Universal Native File Support</span>
                    <span className="glass-pill" style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-primary)' }}>
                      20+ Native Formats
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    Open, render, and inspect files directly in NeXusWeb · Zero external software required
                  </div>
                </div>
              </div>

              <span className="glass-pill" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                Drag & Drop or Ctrl+O
              </span>
            </div>

            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
              NeXusWeb Browser now natively supports high-performance preview, rendering, and parsing across documents, spreadsheets, slides, vector graphics, next-gen mobile photos, and ultra HD media files.
            </p>

            {/* Formats Showcase 3-Column Layout */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12 }}>
              
              {/* Documents */}
              <div className="glass-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--bg-surface)' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <FileText size={15} style={{ color: 'var(--accent-primary)' }} />
                  <span>Documents & Office</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {[
                    { ext: '.docx', name: 'Microsoft Word Document' },
                    { ext: '.pdf', name: 'Portable Document Format' },
                    { ext: '.txt', name: 'Plain Text File' },
                    { ext: '.xlsx', name: 'Microsoft Excel Spreadsheet' },
                    { ext: '.pptx', name: 'Microsoft PowerPoint Presentation' },
                    { ext: '.html', name: 'Web Page Code' },
                    { ext: '.md', name: 'Markdown Document' },
                    { ext: '.json', name: 'JSON Data Structure' },
                    { ext: '.csv', name: 'Comma Separated Values' },
                  ].map((f, i) => (
                    <span key={i} className="glass-pill" style={{ fontSize: 10.5, fontFamily: 'var(--font-mono)', padding: '2px 7px' }} title={f.name}>
                      {f.ext}
                    </span>
                  ))}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.4 }}>
                  Full DOCX extraction, PDF multi-page navigation, XLSX spreadsheet rendering, and syntax-highlighted code.
                </div>
              </div>

              {/* Images */}
              <div className="glass-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--bg-surface)' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={15} style={{ color: '#c084fc' }} />
                  <span>Images & Graphics</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {[
                    { ext: '.jpg / .jpeg', name: 'Standard Compressed Photo' },
                    { ext: '.png', name: 'Photo with Transparent Background' },
                    { ext: '.gif', name: 'Animated or Simple Graphic' },
                    { ext: '.svg', name: 'Scalable Vector Graphic' },
                    { ext: '.webp', name: 'Modern Web-Optimized Image' },
                    { ext: '.heic / .heif', name: 'High-Efficiency Mobile Image' },
                    { ext: '.avif', name: 'Next-Gen Compressed Image' },
                  ].map((f, i) => (
                    <span key={i} className="glass-pill" style={{ fontSize: 10.5, fontFamily: 'var(--font-mono)', padding: '2px 7px', color: '#c084fc' }} title={f.name}>
                      {f.ext}
                    </span>
                  ))}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.4 }}>
                  Native hardware-accelerated HEIC decoding, SVG vector previewing, and interactive zoom & pan canvas.
                </div>
              </div>

              {/* Audio & Video */}
              <div className="glass-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--bg-surface)' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Film size={15} style={{ color: 'var(--green)' }} />
                  <span>Audio & Video</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {[
                    { ext: '.mp3', name: 'Compressed Audio File' },
                    { ext: '.wav', name: 'Uncompressed High-Quality Audio' },
                    { ext: '.flac', name: 'Free Lossless Audio' },
                    { ext: '.mp4', name: 'Standard Video File' },
                    { ext: '.mkv', name: 'High-Definition Video Container' },
                    { ext: '.mov', name: 'Apple QuickTime Video' },
                    { ext: '.hevc', name: 'High-Efficiency H.265 Video' },
                    { ext: '.webm', name: 'Web-Optimized Video' },
                  ].map((f, i) => (
                    <span key={i} className="glass-pill" style={{ fontSize: 10.5, fontFamily: 'var(--font-mono)', padding: '2px 7px', color: 'var(--green)' }} title={f.name}>
                      {f.ext}
                    </span>
                  ))}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.4 }}>
                  Zero-Copy GPU video playback, Safari-style floating translucent player, Picture-in-Picture & timeline scrubber.
                </div>
              </div>

            </div>
          </div>

          {/* 5. Core Philosophy (3-Column Grid) */}
          <div>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 11,
              fontWeight: 800,
              color: 'var(--text-primary)',
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              marginBottom: 10,
            }}>
              <span style={{ width: 14, height: 2, background: 'var(--accent-primary)' }} />
              <span>Our Core Philosophy</span>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: 12,
            }}>
              {philosophyPillars.map((p, idx) => {
                const IconComp = p.icon
                return (
                  <div
                    key={idx}
                    className="glass-card"
                    style={{
                      padding: '16px 14px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{
                        width: 32,
                        height: 32,
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-hover)',
                        border: '1px solid var(--glass-border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: p.color,
                      }}>
                        <IconComp size={16} />
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                        {p.title}
                      </div>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      {p.desc}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* 6. Complete Architecture & Prototype Evolution (V1 -> V11.5.0) */}
          <div className="glass-card" style={{
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}>
            <div style={{
              fontSize: 12,
              fontWeight: 800,
              color: 'var(--text-primary)',
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}>
              <Sparkles size={14} style={{ color: 'var(--accent-primary)' }} />
              <span>Architecture & Prototype Evolution (V1 → V11.5.0)</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {prototypeMilestones.map((m, idx) => (
                <div
                  key={idx}
                  style={{
                    background: m.highlight ? 'rgba(0, 212, 255, 0.08)' : 'var(--bg-surface)',
                    border: m.highlight ? '1px solid rgba(0, 212, 255, 0.35)' : '1px solid var(--glass-border)',
                    borderRadius: 'var(--radius-md)',
                    padding: '14px 16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{
                        fontSize: 12,
                        fontWeight: 800,
                        fontFamily: 'var(--font-mono)',
                        color: m.highlight ? 'var(--accent-primary)' : 'var(--text-primary)',
                      }}>
                        {m.version}
                      </span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                        — {m.title}
                      </span>
                    </div>

                    <span className="glass-pill" style={{
                      fontSize: 10,
                      fontWeight: 700,
                      background: m.highlight ? 'var(--accent-primary)' : 'var(--bg-hover)',
                      color: m.highlight ? 'var(--bg-base)' : 'var(--text-secondary)',
                      border: 'none',
                    }}>
                      {m.badge}
                    </span>
                  </div>

                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {m.items.map((item, itemIdx) => (
                      <li key={itemIdx}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {/* Footer Shortcuts & Settings Quick Links */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid var(--glass-border)',
            paddingTop: 14,
            fontSize: 12,
            color: 'var(--text-muted)',
            flexWrap: 'wrap',
            gap: 10,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <button
                onClick={onOpenShortcuts}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  fontSize: 12,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
                onMouseEnter={e => e.currentTarget.style.color = 'var(--text-primary)'}
                onMouseLeave={e => e.currentTarget.style.color = 'var(--text-secondary)'}
              >
                <Keyboard size={13} />
                <span>Shortcuts Help (F1)</span>
              </button>

              <button
                onClick={onOpenSettings}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  fontSize: 12,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
                onMouseEnter={e => e.currentTarget.style.color = 'var(--text-primary)'}
                onMouseLeave={e => e.currentTarget.style.color = 'var(--text-secondary)'}
              >
                <Settings size={13} />
                <span>Preferences</span>
              </button>
            </div>

            <div>
              © 2026 Chevron Nexus Software. All Rights Reserved.
            </div>
          </div>

        </div>
      </div>

      <style>{`
        @keyframes modalFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes modalZoomIn {
          from { opacity: 0; transform: scale(0.96); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .spin-anim {
          animation: spin 1s linear infinite;
        }
      `}</style>
    </div>
  )
}

