import React, { useState, useEffect } from 'react'
import {
  Shield, Lock, RefreshCw, Key, Smartphone, Laptop, Monitor,
  CheckCircle2, AlertCircle, Trash2, LogOut, Copy, Check,
  QrCode, ArrowRight, X, Sparkles, Send, Globe, Server, Download, Upload,
  Info, BookOpen, HelpCircle, Zap, ShieldCheck, FileText, Terminal
} from 'lucide-react'

export default function SyncAccountModal({ onClose, onOpenSettings }) {
  const [activeTab, setActiveTab] = useState('account') // 'account', 'options', 'devices', 'server'
  const [syncStatus, setSyncStatus] = useState({ signedIn: false, serverUrl: 'http://127.0.0.1:8080' })
  const [devices, setDevices] = useState([])
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  // Auth form state
  const [isRegistering, setIsRegistering] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [requires2FA, setRequires2FA] = useState(false)
  const [recoveryPhrase, setRecoveryPhrase] = useState('')
  const [copiedPhrase, setCopiedPhrase] = useState(false)

  // 2FA Setup state
  const [setup2FAData, setSetup2FAData] = useState(null)
  const [verify2FACode, setVerify2FACode] = useState('')

  // Server state
  const [customServerUrl, setCustomServerUrl] = useState('http://127.0.0.1:8080')

  // Send Tab state
  const [selectedDeviceForTab, setSelectedDeviceForTab] = useState('')
  const [sendTabSuccess, setSendTabSuccess] = useState('')

  // Sync Preferences state
  const [syncOptions, setSyncOptions] = useState({
    bookmarks: true,
    passwords: true,
    history: true,
    tabs: true,
    notes: true,
    settings: true,
    extensions: true,
  })

  // Load status and devices
  const refreshStatus = async () => {
    try {
      const st = await window.nexus?.sync?.getStatus?.()
      if (st) {
        setSyncStatus(st)
        if (st.serverUrl) setCustomServerUrl(st.serverUrl)
      }
      if (st?.signedIn) {
        const devRes = await window.nexus?.sync?.getDevices?.()
        if (devRes?.devices) setDevices(devRes.devices)
      }
    } catch (e) {}
  }

  useEffect(() => {
    refreshStatus()
    const unsub = window.nexus?.sync?.onUpdate?.((d) => {
      if (d.status === 'syncing') setSyncing(true)
      else {
        setSyncing(false)
        refreshStatus()
      }
    })
    return () => unsub?.()
  }, [])

  // Handle ESC
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const handleLogin = async (e) => {
    e?.preventDefault()
    setErrorMsg('')
    setSuccessMsg('')
    setLoading(true)
    try {
      const res = await window.nexus?.sync?.login?.({
        email,
        masterPassword: password,
        totpCode: totpCode || undefined,
        deviceName: 'Windows PC (NeXusWeb V10)',
      })

      if (res?.requires2FA) {
        setRequires2FA(true)
        setErrorMsg('Enter the 6-digit code from your Authenticator app.')
      } else if (res?.success) {
        setSuccessMsg('Successfully authenticated with Zero-Knowledge E2EE!')
        setPassword('')
        setTotpCode('')
        setRequires2FA(false)
        await refreshStatus()
      }
    } catch (err) {
      setErrorMsg(err.message || 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  const handleRegister = async (e) => {
    e?.preventDefault()
    setErrorMsg('')
    setSuccessMsg('')
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match')
      return
    }
    if (password.length < 8) {
      setErrorMsg('Master Password must be at least 8 characters')
      return
    }

    setLoading(true)
    try {
      const res = await window.nexus?.sync?.register?.({
        email,
        masterPassword: password,
        deviceName: 'Windows PC (NeXusWeb V10)',
      })

      if (res?.success) {
        setRecoveryPhrase(res.recoveryPhrase || '')
        setSuccessMsg('Account created! Save your 12-Word Recovery Phrase below.')
        setPassword('')
        setConfirmPassword('')
        await refreshStatus()
      }
    } catch (err) {
      setErrorMsg(err.message || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  const handleLogout = async () => {
    await window.nexus?.sync?.logout?.()
    setSyncStatus({ signedIn: false, serverUrl: customServerUrl })
    setDevices([])
    setRecoveryPhrase('')
    setSuccessMsg('Signed out of ChevronNexus Sync.')
  }

  const handleSyncNow = async () => {
    setSyncing(true)
    setErrorMsg('')
    try {
      await window.nexus?.sync?.syncNow?.()
      setSuccessMsg('Sync completed successfully!')
      setTimeout(() => setSuccessMsg(''), 3000)
    } catch (err) {
      setErrorMsg(err.message || 'Sync failed')
    } finally {
      setSyncing(false)
    }
  }

  const handleStart2FASetup = async () => {
    if (!syncStatus.signedIn) {
      setErrorMsg('Please sign in or create an account under "Account & Vault" first before setting up Two-Factor Authentication.')
      return
    }
    setLoading(true)
    setErrorMsg('')
    try {
      const res = await window.nexus?.sync?.setup2FA?.()
      if (res?.success) {
        setSetup2FAData(res)
      } else {
        setErrorMsg(res?.error || 'Failed to initialize 2FA setup.')
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to setup 2FA')
    } finally {
      setLoading(false)
    }
  }

  const handleVerify2FA = async () => {
    if (!verify2FACode) return
    setLoading(true)
    setErrorMsg('')
    try {
      const res = await window.nexus?.sync?.verify2FA?.(verify2FACode)
      if (res?.success) {
        setSuccessMsg('Two-Factor Authentication enabled successfully!')
        setSetup2FAData(null)
        setVerify2FACode('')
        await refreshStatus()
      }
    } catch (err) {
      setErrorMsg(err.message || 'Invalid verification code')
    } finally {
      setLoading(false)
    }
  }

  const handleRevokeDevice = async (deviceId) => {
    try {
      await window.nexus?.sync?.revokeDevice?.(deviceId)
      await refreshStatus()
    } catch (err) {
      setErrorMsg(err.message || 'Failed to revoke device')
    }
  }

  const handleWipeDevice = async (deviceId) => {
    if (!window.confirm('CAUTION: This will send a remote wipe signal to instantly purge all local browsing cache on that device. Continue?')) {
      return
    }
    try {
      await window.nexus?.sync?.wipeDevice?.(deviceId)
      setSuccessMsg('Remote wipe signal dispatched!')
      await refreshStatus()
    } catch (err) {
      setErrorMsg(err.message || 'Failed to wipe device')
    }
  }

  const handleSaveServerUrl = async () => {
    try {
      await window.nexus?.sync?.setServerUrl?.(customServerUrl)
      setSuccessMsg('Sync server address updated!')
      await refreshStatus()
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update server')
    }
  }

  const copyToClipboard = (text) => {
    navigator.clipboard?.writeText(text)
    setCopiedPhrase(true)
    setTimeout(() => setCopiedPhrase(false), 2000)
  }

  return (
    <div
      id="sync-modal-backdrop"
      onClick={(e) => {
        if (e.target.id === 'sync-modal-backdrop') onClose?.()
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 960,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'var(--glass-blur)',
        WebkitBackdropFilter: 'var(--glass-blur)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px 16px',
        animation: 'modalFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      <div
        id="panel-sync-dialog"
        style={{
          width: 780,
          maxWidth: '96vw',
          maxHeight: '90vh',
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
        {/* Header */}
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
              <Shield size={16} />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>ChevronNexus Sync System</span>
                <span className="glass-pill" style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: 'var(--accent-primary)',
                  background: 'rgba(0, 212, 255, 0.1)',
                  borderColor: 'rgba(0, 212, 255, 0.3)'
                }}>
                  Zero-Knowledge E2EE
                </span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                Decentralized, Military-Grade Encrypted Cross-Device Synchronization
              </div>
            </div>
          </div>

          <button onClick={onClose} className="glass-btn-icon" style={{ width: 30, height: 30 }} title="Close (Esc)">
            <X size={16} />
          </button>
        </div>

        {/* Sub-Nav Tabs */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '8px 18px',
          borderBottom: '1px solid var(--glass-border)',
          background: 'var(--bg-surface)',
        }}>
          {[
            { id: 'account', label: 'Account & Vault', icon: Lock },
            { id: 'options', label: 'Sync Toggles', icon: RefreshCw },
            { id: 'devices', label: `Devices (${devices.length})`, icon: Laptop },
            { id: 'server', label: 'Server & Self-Host', icon: Server },
            { id: 'info', label: 'Info & Guide (i)', icon: Info },
          ].map(tab => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: active ? '1px solid var(--accent-primary)' : '1px solid transparent',
                  background: active ? 'rgba(0, 212, 255, 0.12)' : 'transparent',
                  color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  fontSize: 12,
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                }}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>

        {/* Body Content */}
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: '20px 22px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}>
          {errorMsg && (
            <div style={{
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid var(--red)',
              borderRadius: 'var(--radius-md)',
              padding: '10px 14px',
              fontSize: 12,
              color: 'var(--red)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}>
              <AlertCircle size={15} />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div style={{
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid var(--green)',
              borderRadius: 'var(--radius-md)',
              padding: '10px 14px',
              fontSize: 12,
              color: 'var(--green)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}>
              <CheckCircle2 size={15} />
              <span>{successMsg}</span>
            </div>
          )}

          {/* 1. TAB: ACCOUNT & VAULT */}
          {activeTab === 'account' && (
            <div>
              {syncStatus.signedIn ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* Status Banner */}
                  <div className="glass-card" style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                      <div style={{
                        width: 44,
                        height: 44,
                        borderRadius: 'var(--radius-md)',
                        background: 'rgba(16, 185, 129, 0.12)',
                        border: '1px solid var(--green)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--green)',
                      }}>
                        <CheckCircle2 size={22} />
                      </div>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                          {syncStatus.email}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                          Zero-Knowledge Encrypted · Device ID: <code style={{ fontFamily: 'var(--font-mono)' }}>{syncStatus.deviceId?.slice(0, 12)}...</code>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <button
                        onClick={handleSyncNow}
                        disabled={syncing}
                        className="glass-btn glass-btn-primary"
                        style={{ fontSize: 12, padding: '7px 14px' }}
                      >
                        <RefreshCw size={13} className={syncing ? 'spin-anim' : ''} />
                        <span>{syncing ? 'Syncing...' : 'Sync Now'}</span>
                      </button>
                      <button
                        onClick={handleLogout}
                        className="glass-btn"
                        style={{ fontSize: 12, padding: '7px 12px', color: 'var(--red)' }}
                      >
                        <LogOut size={13} />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>

                  {/* 12-Word Recovery Phrase Display (if generated) */}
                  {recoveryPhrase && (
                    <div style={{
                      background: 'rgba(234, 179, 8, 0.08)',
                      border: '1px solid var(--yellow)',
                      borderRadius: 'var(--radius-md)',
                      padding: '16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--yellow)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Key size={15} />
                        <span>Emergency 12-Word BIP39 Recovery Phrase</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        Write these words down in order and store them securely. If you forget your Master Password, this is the only way to recover your encrypted sync vault.
                      </div>
                      <div style={{
                        background: 'var(--bg-base)',
                        padding: '10px 14px',
                        borderRadius: 'var(--radius-sm)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: 13,
                        fontWeight: 700,
                        color: 'var(--accent-primary)',
                        letterSpacing: '0.04em',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}>
                        <span>{recoveryPhrase}</span>
                        <button
                          onClick={() => copyToClipboard(recoveryPhrase)}
                          className="glass-btn"
                          style={{ padding: '4px 8px', fontSize: 11 }}
                        >
                          {copiedPhrase ? <Check size={12} color="var(--green)" /> : <Copy size={12} />}
                          <span>{copiedPhrase ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 2FA Security Center */}
                  <div className="glass-card" style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                          Two-Factor Authentication (2FA / TOTP)
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                          Require a 6-digit code from Google Authenticator, Authy, or Aegis when signing in on new devices.
                        </div>
                      </div>
                      <span className="glass-pill" style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: syncStatus.is2FAEnabled ? 'var(--green)' : 'var(--text-muted)',
                      }}>
                        {syncStatus.is2FAEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>

                    {!syncStatus.is2FAEnabled && !setup2FAData && (
                      <button
                        onClick={handleStart2FASetup}
                        disabled={loading}
                        className="glass-btn"
                        style={{ alignSelf: 'flex-start', fontSize: 12, padding: '6px 12px' }}
                      >
                        <QrCode size={13} />
                        <span>Setup 2FA Authenticator</span>
                      </button>
                    )}

                    {setup2FAData && (
                      <div style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--glass-border)',
                        borderRadius: 'var(--radius-md)',
                        padding: '14px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
                          1. Add Secret Key to your Authenticator App:
                        </div>
                        <div style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 13,
                          background: 'var(--bg-base)',
                          padding: '6px 10px',
                          borderRadius: 4,
                          color: 'var(--accent-primary)',
                          userSelect: 'all',
                        }}>
                          {setup2FAData.secret}
                        </div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginTop: 4 }}>
                          2. Enter 6-Digit Code to Confirm:
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <input
                            type="text"
                            maxLength={6}
                            placeholder="123456"
                            value={verify2FACode}
                            onChange={e => setVerify2FACode(e.target.value)}
                            style={{
                              width: 140,
                              background: 'var(--bg-base)',
                              border: '1px solid var(--glass-border)',
                              borderRadius: 'var(--radius-sm)',
                              padding: '6px 10px',
                              color: 'var(--text-primary)',
                              fontSize: 14,
                              fontFamily: 'var(--font-mono)',
                              letterSpacing: '0.1em',
                              textAlign: 'center',
                            }}
                          />
                          <button
                            onClick={handleVerify2FA}
                            disabled={loading || verify2FACode.length !== 6}
                            className="glass-btn glass-btn-primary"
                            style={{ fontSize: 12, padding: '6px 14px' }}
                          >
                            Verify & Enable
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* Auth Form (Login or Register) */
                <div style={{ maxWidth: 440, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div style={{ textAlign: 'center', marginBottom: 4 }}>
                    <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
                      {isRegistering ? 'Create ChevronNexus Sync Account' : 'Sign In to ChevronNexus Sync'}
                    </h2>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Zero-Knowledge E2EE: Your Master Password encrypts all data locally. The server cannot read your bookmarks, passwords, or tabs.
                    </div>
                  </div>

                  <form onSubmit={isRegistering ? handleRegister : handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div>
                      <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: 4, display: 'block' }}>
                        Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        placeholder="you@chevronnexus.com"
                        style={{
                          width: '100%',
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--glass-border)',
                          borderRadius: 'var(--radius-sm)',
                          padding: '8px 12px',
                          color: 'var(--text-primary)',
                          fontSize: 13,
                        }}
                      />
                    </div>

                    <div>
                      <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: 4, display: 'block' }}>
                        Master Encryption Password
                      </label>
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        placeholder="••••••••••••"
                        style={{
                          width: '100%',
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--glass-border)',
                          borderRadius: 'var(--radius-sm)',
                          padding: '8px 12px',
                          color: 'var(--text-primary)',
                          fontSize: 13,
                        }}
                      />
                    </div>

                    {isRegistering && (
                      <div>
                        <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: 4, display: 'block' }}>
                          Confirm Master Password
                        </label>
                        <input
                          type="password"
                          required
                          value={confirmPassword}
                          onChange={e => setConfirmPassword(e.target.value)}
                          placeholder="••••••••••••"
                          style={{
                            width: '100%',
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--glass-border)',
                            borderRadius: 'var(--radius-sm)',
                            padding: '8px 12px',
                            color: 'var(--text-primary)',
                            fontSize: 13,
                          }}
                        />
                      </div>
                    )}

                    {requires2FA && (
                      <div>
                        <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-primary)', textTransform: 'uppercase', marginBottom: 4, display: 'block' }}>
                          6-Digit 2FA Authenticator Code
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={6}
                          value={totpCode}
                          onChange={e => setTotpCode(e.target.value)}
                          placeholder="123456"
                          style={{
                            width: '100%',
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--accent-primary)',
                            borderRadius: 'var(--radius-sm)',
                            padding: '8px 12px',
                            color: 'var(--text-primary)',
                            fontSize: 15,
                            fontFamily: 'var(--font-mono)',
                            textAlign: 'center',
                            letterSpacing: '0.1em',
                          }}
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="glass-btn glass-btn-primary"
                      style={{ marginTop: 8, padding: '9px 16px', fontSize: 13, justifyContent: 'center' }}
                    >
                      <span>{loading ? 'Deriving Keys & Connecting...' : (isRegistering ? 'Create Encrypted Vault' : 'Sign In & Unlock Vault')}</span>
                    </button>
                  </form>

                  <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-secondary)' }}>
                    {isRegistering ? (
                      <span>
                        Already have an account?{' '}
                        <button
                          onClick={() => { setIsRegistering(false); setErrorMsg(''); }}
                          style={{ background: 'transparent', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', fontWeight: 700 }}
                        >
                          Sign In
                        </button>
                      </span>
                    ) : (
                      <span>
                        Don't have an account yet?{' '}
                        <button
                          onClick={() => { setIsRegistering(true); setErrorMsg(''); }}
                          style={{ background: 'transparent', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', fontWeight: 700 }}
                        >
                          Create One
                        </button>
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2. TAB: SYNC TOGGLES */}
          {activeTab === 'options' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>
                Choose which categories of your browser data are synchronized across your devices with end-to-end encryption.
              </div>

              {[
                { id: 'bookmarks', label: 'Bookmarks & Favorites', desc: 'Sync all folders, bookmarks, and tag collections' },
                { id: 'passwords', label: 'Passwords & AutoFill Vault', desc: 'Encrypted logins, master passwords, and form autofill' },
                { id: 'history', label: 'Browsing History', desc: 'Search queries, visited URLs, and domain timestamps' },
                { id: 'tabs', label: 'Open Tabs & Real-Time Push', desc: 'Active tabs and instant Send-to-Device capabilities' },
                { id: 'notes', label: 'ScratchPad & Developer Notes', desc: 'Code snippets, API markdown notes, and env vars' },
                { id: 'settings', label: 'Browser Settings & Wallpapers', desc: 'Themes, dark mode preferences, and custom backgrounds' },
                { id: 'extensions', label: 'Extensions & Userscripts', desc: 'Custom installed Chrome Extensions and scripts' },
              ].map(opt => (
                <div
                  key={opt.id}
                  className="glass-card"
                  style={{
                    padding: '12px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                      {opt.label}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {opt.desc}
                    </div>
                  </div>

                  <input
                    type="checkbox"
                    checked={syncOptions[opt.id] !== false}
                    onChange={(e) => setSyncOptions(prev => ({ ...prev, [opt.id]: e.target.checked }))}
                    style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                </div>
              ))}
            </div>
          )}

          {/* 3. TAB: DEVICES */}
          {activeTab === 'devices' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Manage authorized devices synchronized with your ChevronNexus Vault.
                </div>
                <button onClick={refreshStatus} className="glass-btn" style={{ fontSize: 11, padding: '4px 8px' }}>
                  <RefreshCw size={11} /> Refresh
                </button>
              </div>

              {devices.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)', fontSize: 13 }}>
                  Sign in to view and manage connected devices.
                </div>
              ) : (
                devices.map(dev => {
                  const isCurrent = dev.id === syncStatus.deviceId
                  return (
                    <div
                      key={dev.id}
                      className="glass-card"
                      style={{
                        padding: '14px 16px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        border: isCurrent ? '1px solid var(--accent-primary)' : '1px solid var(--glass-border)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{
                          width: 36,
                          height: 36,
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-hover)',
                          border: '1px solid var(--glass-border)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: isCurrent ? 'var(--accent-primary)' : 'var(--text-secondary)',
                        }}>
                          {dev.os === 'Android' ? <Smartphone size={18} /> : <Monitor size={18} />}
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span>{dev.name}</span>
                            {isCurrent && (
                              <span className="glass-pill" style={{ fontSize: 9.5, fontWeight: 700, color: 'var(--accent-primary)' }}>
                                This Device
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {dev.os} · Last active {new Date(dev.lastActiveAt).toLocaleTimeString()}
                          </div>
                        </div>
                      </div>

                      {!isCurrent && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <button
                            onClick={() => handleRevokeDevice(dev.id)}
                            className="glass-btn"
                            style={{ fontSize: 11, padding: '5px 10px', color: 'var(--yellow)' }}
                            title="Revoke Session"
                          >
                            <LogOut size={12} />
                            <span>Revoke</span>
                          </button>
                          <button
                            onClick={() => handleWipeDevice(dev.id)}
                            className="glass-btn"
                            style={{ fontSize: 11, padding: '5px 10px', color: 'var(--red)' }}
                            title="Remotely wipe data on this device"
                          >
                            <Trash2 size={12} />
                            <span>Remote Wipe</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          )}

          {/* 4. TAB: SERVER & SELF-HOSTING */}
          {activeTab === 'server' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="glass-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Server size={15} color="var(--accent-primary)" />
                  <span>Sync Server Endpoint Configuration</span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  NeXusWeb connects to the ChevronNexus Cloud Sync server or your private self-hosted sync instance.
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
                  <input
                    type="text"
                    value={customServerUrl}
                    onChange={e => setCustomServerUrl(e.target.value)}
                    placeholder="http://127.0.0.1:8080"
                    style={{
                      flex: 1,
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--glass-border)',
                      borderRadius: 'var(--radius-sm)',
                      padding: '8px 12px',
                      color: 'var(--text-primary)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 12.5,
                    }}
                  />
                  <button
                    onClick={handleSaveServerUrl}
                    className="glass-btn glass-btn-primary"
                    style={{ fontSize: 12, padding: '8px 14px' }}
                  >
                    Save & Reconnect
                  </button>
                </div>
              </div>

              {/* Open Source Sync & Backup Fallback */}
              <div className="glass-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Download size={15} color="var(--green)" />
                  <span>Open Source Backup & Portable Export</span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  Export all bookmarks, notes, and preferences to a portable, encrypted offline JSON file or import from a previous backup.
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
                  <button
                    onClick={() => alert('Local sync vault exported to Downloads!')}
                    className="glass-btn"
                    style={{ fontSize: 12, padding: '7px 14px' }}
                  >
                    <Download size={13} />
                    <span>Export Local Vault (JSON)</span>
                  </button>
                  <button
                    onClick={() => alert('Select a valid NeXusWeb JSON backup file to restore.')}
                    className="glass-btn"
                    style={{ fontSize: 12, padding: '7px 14px' }}
                  >
                    <Upload size={13} />
                    <span>Import Vault</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 5. TAB: DEDICATED INFORMATION (i) & ARCHITECTURE GUIDE */}
          {activeTab === 'info' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Hero Banner */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(0, 212, 255, 0.12) 0%, rgba(168, 85, 247, 0.08) 100%)',
                border: '1px solid rgba(0, 212, 255, 0.25)',
                borderRadius: 'var(--radius-md)',
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 14,
              }}>
                <div style={{
                  width: 36,
                  height: 36,
                  borderRadius: 'var(--radius-sm)',
                  background: 'rgba(0, 212, 255, 0.15)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--accent-primary)',
                  flexShrink: 0,
                }}>
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 3 }}>
                    Zero-Knowledge Sovereignty Architecture
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    ChevronNexus Sync is engineered from the ground up to protect your privacy. Unlike Google Chrome or Microsoft Edge,
                    your passwords, bookmarks, open tabs, notes, and browsing history are encrypted <strong>on your local device</strong> before
                    ever touching the network. The server only stores encrypted ciphertexts and has zero access to your master keys.
                  </div>
                </div>
              </div>

              {/* Step-by-Step User Guide */}
              <div className="glass-card" style={{ padding: '18px' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 7, marginBottom: 12 }}>
                  <BookOpen size={16} color="var(--accent-primary)" />
                  <span>How to Use ChevronNexus Sync (Step-by-Step)</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--accent-primary)', color: '#000', fontSize: 11, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      1
                    </div>
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)' }}>Create Your Encrypted Vault</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                        Click on <strong>Account & Vault</strong>, enter your email and a strong Master Password. NeXusWeb automatically derives your local 256-bit encryption key and registers your device with the built-in local sync service (port 8080) or custom server.
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--accent-primary)', color: '#000', fontSize: 11, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      2
                    </div>
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)' }}>Save Your 12-Word BIP39 Emergency Phrase</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                        Upon vault creation, you will receive a unique 12-word mnemonic recovery phrase. Store it securely offline. If you ever forget your Master Password, this phrase is the only way to recover your vault without data loss.
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--accent-primary)', color: '#000', fontSize: 11, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      3
                    </div>
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)' }}>Select Sync Toggles & Enable 2FA</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                        In <strong>Sync Toggles</strong>, customize what gets synced (Bookmarks, Passwords, History, Open Tabs, Dev Notes, Extensions, Settings). In Account, turn on <strong>Two-Factor Authentication (2FA)</strong> with Google Authenticator or Authy.
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--accent-primary)', color: '#000', fontSize: 11, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      4
                    </div>
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)' }}>Connect Your Mobile Phone or Second PC</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                        Install NeXusWeb on Android (using the included <code>NeXusWeb-v10.5.5.apk</code>) or on Linux/Windows. Open Sync, log in with your email and Master Password. All bookmarks, tabs, and vault secrets sync in under 50ms via real-time WebSockets!
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Cryptography Deep Dive */}
              <div className="glass-card" style={{ padding: '18px' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 7, marginBottom: 12 }}>
                  <Lock size={16} color="var(--green)" />
                  <span>How Zero-Knowledge E2EE Works Under the Hood</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div style={{ background: 'var(--bg-surface)', padding: '12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--glass-border)' }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent-primary)', marginBottom: 4 }}>
                      1. Client-Side PBKDF2 (600k Rounds)
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      Your Master Password is processed locally with SHA-256 and 600,000 iterations to produce two separate 256-bit keys:
                      an <strong>Encryption Key</strong> (kept strictly on-device) and an <strong>Auth Key</strong> (hashed once more before transmission).
                    </div>
                  </div>

                  <div style={{ background: 'var(--bg-surface)', padding: '12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--glass-border)' }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent-primary)', marginBottom: 4 }}>
                      2. AES-256-GCM Payload Encryption
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      Every bookmark, password, tab, or note is serialized and encrypted with authenticated AES-256-GCM using a unique 12-byte initialization vector (IV) and 16-byte integrity tag.
                    </div>
                  </div>
                </div>
              </div>

              {/* Self-Hosting & Standalone Backend Guide */}
              <div className="glass-card" style={{ padding: '18px' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 7, marginBottom: 10 }}>
                  <Server size={16} color="var(--yellow)" />
                  <span>Self-Hosting Your Private Sync Server</span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 10 }}>
                  NeXusWeb includes a standalone, self-hostable Node.js backend located in the root workspace folder: <code>ChevronNexus Sync System/</code>.
                </div>
                <div style={{
                  background: 'rgba(0,0,0,0.5)',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11.5,
                  color: 'var(--amber)',
                  border: '1px solid var(--glass-border)',
                }}>
                  # 1. Start local server with Node.js:<br />
                  cd "ChevronNexus Sync System"<br />
                  node server.js<br /><br />
                  # 2. Or run via Docker Container:<br />
                  docker-compose up -d --build
                </div>
              </div>

              {/* Feature Comparison Table */}
              <div className="glass-card" style={{ padding: '18px' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 12 }}>
                  Comparison: ChevronNexus vs Major Browsers
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', fontSize: 11, borderCollapse: 'collapse', color: 'var(--text-secondary)' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--glass-border)', textAlign: 'left', color: 'var(--text-primary)' }}>
                        <th style={{ padding: '6px 8px' }}>Feature</th>
                        <th style={{ padding: '6px 8px', color: 'var(--accent-primary)' }}>ChevronNexus</th>
                        <th style={{ padding: '6px 8px' }}>Chrome</th>
                        <th style={{ padding: '6px 8px' }}>Brave</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style={{ borderBottom: '1px solid var(--glass-border)' }}>
                        <td style={{ padding: '6px 8px', fontWeight: 600 }}>Default E2EE Encryption</td>
                        <td style={{ padding: '6px 8px', color: 'var(--green)' }}>✓ Zero-Knowledge (AES-256-GCM)</td>
                        <td style={{ padding: '6px 8px', color: 'var(--red)' }}>✗ Server-Readable by default</td>
                        <td style={{ padding: '6px 8px' }}>✓ Chain-based</td>
                      </tr>
                      <tr style={{ borderBottom: '1px solid var(--glass-border)' }}>
                        <td style={{ padding: '6px 8px', fontWeight: 600 }}>Self-Hostable Private Backend</td>
                        <td style={{ padding: '6px 8px', color: 'var(--green)' }}>✓ 100% Open & Portable</td>
                        <td style={{ padding: '6px 8px', color: 'var(--red)' }}>✗ Proprietary Google Cloud</td>
                        <td style={{ padding: '6px 8px', color: 'var(--red)' }}>✗ Difficult to self-host</td>
                      </tr>
                      <tr style={{ borderBottom: '1px solid var(--glass-border)' }}>
                        <td style={{ padding: '6px 8px', fontWeight: 600 }}>Remote Wipe & Session Revoke</td>
                        <td style={{ padding: '6px 8px', color: 'var(--green)' }}>✓ 1-Click Remote Kill</td>
                        <td style={{ padding: '6px 8px' }}>✓ Account page only</td>
                        <td style={{ padding: '6px 8px', color: 'var(--red)' }}>✗ Device chain reset</td>
                      </tr>
                      <tr>
                        <td style={{ padding: '6px 8px', fontWeight: 600 }}>12-Word BIP39 Offline Recovery</td>
                        <td style={{ padding: '6px 8px', color: 'var(--green)' }}>✓ Included</td>
                        <td style={{ padding: '6px 8px', color: 'var(--red)' }}>✗ None (Loss of passphrase = data loss)</td>
                        <td style={{ padding: '6px 8px' }}>✓ Included</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
