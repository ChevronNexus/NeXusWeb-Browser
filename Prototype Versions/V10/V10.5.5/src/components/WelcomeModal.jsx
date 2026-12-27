import React, { useState } from 'react'
import {
  Shield, Zap, Globe, Sparkles, Check, ArrowRight, ArrowLeft,
  Sun, Moon, Lock, EyeOff, Radio, Cpu, BookOpen, Compass, CheckCircle2, X
} from 'lucide-react'
import logoImg from '../assets/logo.png'

export default function WelcomeModal({
  currentTheme = 'dark',
  currentMode = 'normal',
  onThemeChange,
  onModeChange,
  onClose,
}) {
  const [step, setStep] = useState(1)
  const [selectedTheme, setSelectedTheme] = useState(currentTheme)
  const [selectedMode, setSelectedMode] = useState(currentMode)
  const [selectedEngine, setSelectedEngine] = useState('duckduckgo')
  const [adShieldEnabled, setAdShieldEnabled] = useState(true)
  const [webrtcShieldEnabled, setWebrtcShieldEnabled] = useState(true)

  const TOTAL_STEPS = 4

  const THEMES = [
    { id: 'dark', label: 'Obsidian Dark', icon: Moon, desc: 'Deep Onyx & Crystal Specular Glass', bg: '#06080e', color: '#ffffff' },
    { id: 'light', label: 'Crystal Frost Light', icon: Sun, desc: 'Pure Minimalist Translucent Light', bg: '#f1f4f9', color: '#090d16' },
    { id: 'synth-violet', label: 'Synthwave Violet', icon: Sparkles, desc: 'Retro Cyberpunk Neon & Violet Aurora', bg: '#0d0818', color: '#a855f7' },
    { id: 'emerald-matrix', label: 'Emerald Matrix', icon: Cpu, desc: 'Matrix Green Phosphor Terminal', bg: '#06130d', color: '#10b981' },
    { id: 'solar-amber', label: 'Solar Amber', icon: Compass, desc: 'Warm Amber Dusk & Soft Gold', bg: '#120e06', color: '#f59e0b' },
    { id: 'sakura-neon', label: 'Sakura Neon', icon: Sparkles, desc: 'Tokyo Cyber Blossom & Rose Quartz', bg: '#160812', color: '#f43f5e' },
  ]

  const MODES = [
    {
      id: 'normal',
      name: 'Normal Web Mode',
      icon: Shield,
      color: '#00d4ff',
      tag: 'Recommended Default',
      desc: 'Full sovereign web access with proactive Ad-Shield, Tracker Blocker & E2EE Sync.',
    },
    {
      id: 'dev',
      name: 'Developer & Localhost',
      icon: Zap,
      color: '#38bdf8',
      tag: 'Devs & Engineers',
      desc: 'Unrestricted localhost port scanner, Request Inspector, REST workbench & DevTools.',
    },
    {
      id: 'strict',
      name: 'Strict Air-Gapped',
      icon: Lock,
      color: '#fbbf24',
      tag: 'Maximum Security',
      desc: 'Localhost and offline files only. Blocks all public internet calls and telemetry.',
    },
    {
      id: 'private',
      name: 'Private Den Virtual Sandbox',
      icon: EyeOff,
      color: '#c084fc',
      tag: 'Zero Footprint',
      desc: 'Isolated in-memory RAM partition. Destroys all cookies, cache, and history on exit.',
    },
  ]

  const SEARCH_ENGINES = [
    { id: 'duckduckgo', name: 'DuckDuckGo (Privacy Default)', desc: 'Zero search history profiling or tracking' },
    { id: 'brave', name: 'Brave Search (Private)', desc: 'Independent web index with strict privacy' },
    { id: 'google', name: 'Google Search', desc: 'World-wide comprehensive web results' },
    { id: 'bing', name: 'Microsoft Bing', desc: 'Comprehensive search with Copilot AI answers' },
  ]

  const handleFinish = async () => {
    localStorage.setItem('nexus_onboarding_completed', 'true')
    try {
      await window.nexus?.settings?.update?.({
        theme: selectedTheme,
        defaultMode: selectedMode,
        defaultSearchEngine: selectedEngine,
        adblockEnabled: adShieldEnabled,
        hasCompletedOnboarding: true,
      })
    } catch (e) {}
    onClose?.()
  }

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(2, 4, 10, 0.78)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        padding: 24,
      }}
    >
      <div
        className="glass-card animate-modal-card"
        style={{
          width: '100%',
          maxWidth: 680,
          background: 'var(--glass-bg-elevated)',
          border: '1px solid var(--glass-border-hover)',
          borderRadius: 'var(--radius-xl)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.8), var(--glass-shadow-lg)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
        }}
      >
        {/* Top Progress & Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 24px', borderBottom: '1px solid var(--glass-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 'var(--radius-md)',
                background: 'var(--glass-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 3,
                border: '1px solid var(--glass-border)',
              }}
            >
              <img src={logoImg} alt="Logo" style={{ width: 22, height: 22, objectFit: 'contain' }} />
            </div>
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
                NeXusWeb <span style={{ color: 'var(--accent-primary)', fontSize: 11, fontWeight: 700 }}>V10.5.5</span>
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>First-Time Setup Experience</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {[1, 2, 3, 4].map(idx => (
              <div
                key={idx}
                style={{
                  width: idx === step ? 20 : 6,
                  height: 6,
                  borderRadius: 'var(--radius-full)',
                  background: idx === step ? 'var(--accent-primary)' : (idx < step ? 'var(--green)' : 'var(--glass-border)'),
                  transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              />
            ))}
          </div>
        </div>

        {/* Modal Body: Steps */}
        <div style={{ padding: '24px 28px', minHeight: 340, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          
          {/* STEP 1: Welcome Overview */}
          {step === 1 && (
            <div style={{ textAlign: 'center', animation: 'fadeIn 0.2s ease' }}>
              <div
                style={{
                  width: 72,
                  height: 72,
                  margin: '0 auto 16px',
                  borderRadius: 'var(--radius-xl)',
                  background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.12), rgba(0, 212, 255, 0.12))',
                  border: '1px solid var(--glass-border-hover)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 8px 32px rgba(0, 212, 255, 0.2)',
                }}
              >
                <img src={logoImg} alt="Logo" style={{ width: 50, height: 50, objectFit: 'contain' }} />
              </div>

              <h2 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 8, letterSpacing: '-0.02em' }}>
                Welcome to Sovereign Computing
              </h2>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 520, margin: '0 auto 24px', lineHeight: 1.6 }}>
                NeXusWeb V10.5.5 is built from the ground up for privacy, 1.5x faster startup speed than traditional browsers, zero corporate telemetry, and isolated local development.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, textAlign: 'left' }}>
                <div className="glass-card" style={{ padding: 12, borderRadius: 'var(--radius-md)' }}>
                  <Zap size={18} color="#00d4ff" style={{ marginBottom: 6 }} />
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>1.5x Faster Launch</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>Sub-150ms instant start with zero white flashes.</div>
                </div>

                <div className="glass-card" style={{ padding: 12, borderRadius: 'var(--radius-md)' }}>
                  <Shield size={18} color="#4ade80" style={{ marginBottom: 6 }} />
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>Zero Telemetry</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>Ad-Shield, tracker blocker, and WebRTC leak protection.</div>
                </div>

                <div className="glass-card" style={{ padding: 12, borderRadius: 'var(--radius-md)' }}>
                  <Cpu size={18} color="#a855f7" style={{ marginBottom: 6 }} />
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>Developer Power</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>Port manager, API workbench & integrated terminal.</div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Color Theme Selection */}
          {step === 2 && (
            <div style={{ animation: 'fadeIn 0.2s ease' }}>
              <div style={{ marginBottom: 14 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                  Choose Your Visual Theme
                </h3>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  Select your preferred liquid glassmorphism contrast palette (changeable anytime):
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {THEMES.map(th => {
                  const isSelected = selectedTheme === th.id
                  const Icon = th.icon
                  return (
                    <div
                      key={th.id}
                      onClick={() => {
                        setSelectedTheme(th.id)
                        onThemeChange?.(th.id)
                      }}
                      className="glass-card glass-card-interactive"
                      style={{
                        padding: '12px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        borderRadius: 'var(--radius-md)',
                        borderColor: isSelected ? 'var(--accent-primary)' : 'var(--glass-border)',
                        background: isSelected ? 'rgba(255, 255, 255, 0.08)' : 'var(--glass-bg)',
                        cursor: 'pointer',
                        position: 'relative',
                      }}
                    >
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 'var(--radius-sm)',
                          background: th.bg,
                          border: '1px solid rgba(255, 255, 255, 0.2)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Icon size={16} color={th.color} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>{th.label}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>{th.desc}</div>
                      </div>
                      {isSelected && (
                        <div style={{ width: 18, height: 18, borderRadius: '50%', background: 'var(--accent-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Check size={11} color="var(--bg-base)" strokeWidth={3} />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* STEP 3: Network Isolation Mode */}
          {step === 3 && (
            <div style={{ animation: 'fadeIn 0.2s ease' }}>
              <div style={{ marginBottom: 14 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                  Select Sovereign Network Mode
                </h3>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  Control your networking boundaries and sandbox depth:
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {MODES.map(md => {
                  const isSelected = selectedMode === md.id
                  const Icon = md.icon
                  return (
                    <div
                      key={md.id}
                      onClick={() => {
                        setSelectedMode(md.id)
                        onModeChange?.(md.id)
                      }}
                      className="glass-card glass-card-interactive"
                      style={{
                        padding: '12px 14px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        borderRadius: 'var(--radius-md)',
                        borderColor: isSelected ? 'var(--accent-primary)' : 'var(--glass-border)',
                        background: isSelected ? 'rgba(255, 255, 255, 0.08)' : 'var(--glass-bg)',
                        cursor: 'pointer',
                        position: 'relative',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Icon size={16} color={md.color} />
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>{md.name}</span>
                        </div>
                        {isSelected && (
                          <div style={{ width: 16, height: 16, borderRadius: '50%', background: 'var(--accent-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Check size={10} color="var(--bg-base)" strokeWidth={3} />
                          </div>
                        )}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-secondary)', lineHeight: 1.4 }}>{md.desc}</div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* STEP 4: Search Engine & Privacy */}
          {step === 4 && (
            <div style={{ animation: 'fadeIn 0.2s ease' }}>
              <div style={{ marginBottom: 14 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                  Search Engine & Privacy Shield
                </h3>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  Configure your default search provider and sovereign protections:
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
                {SEARCH_ENGINES.map(se => {
                  const isSelected = selectedEngine === se.id
                  return (
                    <div
                      key={se.id}
                      onClick={() => setSelectedEngine(se.id)}
                      className="glass-card glass-card-interactive"
                      style={{
                        padding: '10px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        borderRadius: 'var(--radius-md)',
                        borderColor: isSelected ? 'var(--accent-primary)' : 'var(--glass-border)',
                        background: isSelected ? 'rgba(255, 255, 255, 0.08)' : 'var(--glass-bg)',
                        cursor: 'pointer',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>{se.name}</div>
                        <div style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>{se.desc}</div>
                      </div>
                      {isSelected && <Check size={14} color="var(--accent-primary)" />}
                    </div>
                  )
                })}
              </div>

              {/* Privacy Toggles */}
              <div className="glass-card" style={{ padding: 12, borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>Universal Ad & Tracker Shield</div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Block intrusive ads, banners, and analytics trackers</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={adShieldEnabled}
                    onChange={e => setAdShieldEnabled(e.target.checked)}
                    style={{ width: 16, height: 16, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--glass-border)', paddingTop: 8 }}>
                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>WebRTC IP Leak Protection</div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Prevent websites from uncovering local LAN and VPN IPs</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={webrtcShieldEnabled}
                    onChange={e => setWebrtcShieldEnabled(e.target.checked)}
                    style={{ width: 16, height: 16, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Modal Footer Controls */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 24px', borderTop: '1px solid var(--glass-border)', background: 'var(--glass-bg)' }}>
          {step > 1 ? (
            <button
              onClick={() => setStep(prev => prev - 1)}
              className="glass-btn"
              style={{ padding: '8px 16px', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <ArrowLeft size={13} />
              <span>Back</span>
            </button>
          ) : (
            <button
              onClick={handleFinish}
              className="glass-btn"
              style={{ padding: '8px 14px', fontSize: 11.5, color: 'var(--text-muted)' }}
            >
              Skip Setup
            </button>
          )}

          {step < TOTAL_STEPS ? (
            <button
              onClick={() => setStep(prev => prev + 1)}
              className="glass-btn-primary"
              style={{ padding: '8px 20px', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <span>Continue</span>
              <ArrowRight size={13} />
            </button>
          ) : (
            <button
              onClick={handleFinish}
              className="glass-btn-primary"
              style={{
                padding: '8px 24px',
                fontSize: 12.5,
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                background: 'linear-gradient(135deg, #00d4ff, #818cf8)',
                boxShadow: '0 4px 20px rgba(0, 212, 255, 0.4)',
                border: 'none',
                color: '#ffffff',
              }}
            >
              <Sparkles size={14} />
              <span>Launch NeXusWeb</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

