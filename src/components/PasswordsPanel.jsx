import React, { useState, useEffect } from 'react'
import { PanelShell } from './PanelShell'
import {
  Key, Shield, Search, Plus, Copy, Eye, EyeOff, Trash2, Edit3,
  RefreshCw, Download, Upload, Check, AlertTriangle, Lock, Globe,
  User, Sparkles, MapPin, CreditCard, Sliders, ArrowUpRight, X
} from 'lucide-react'

export default function PasswordsPanel({ onClose, onToast, onNavigate }) {
  const [activeTab, setActiveTab] = useState('vault') // 'vault' | 'generator' | 'autofill' | 'settings'
  const [passwords, setPasswords] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [audit, setAudit] = useState({ total: 0, weak: 0, reused: 0, healthScore: 100 })
  const [settings, setSettings] = useState({ offerToSavePasswords: true, autoSignIn: true, autofillAddresses: true })
  const [profiles, setProfiles] = useState({ addresses: [] })
  
  // Password Generator State
  const [genLength, setGenLength] = useState(18)
  const [genUpper, setGenUpper] = useState(true)
  const [genLower, setGenLower] = useState(true)
  const [genNumbers, setGenNumbers] = useState(true)
  const [genSymbols, setGenSymbols] = useState(true)
  const [generatedPassword, setGeneratedPassword] = useState('')
  const [revealedIds, setRevealedIds] = useState(new Set())

  // Add / Edit Modal State
  const [editingItem, setEditingItem] = useState(null)
  const [formData, setFormData] = useState({ domain: '', username: '', password: '', name: '', notes: '' })

  const loadData = async () => {
    try {
      const list = await window.nexus?.passwords?.getAll?.() || []
      setPasswords(list)
      const aud = await window.nexus?.passwords?.audit?.()
      if (aud) setAudit(aud)
      const st = await window.nexus?.passwords?.getSettings?.()
      if (st) setSettings(st)
      const prof = await window.nexus?.passwords?.getProfiles?.()
      if (prof) setProfiles(prof)
    } catch(e) {}
  }

  useEffect(() => {
    loadData()
    handleGeneratePassword()
  }, [])

  const handleGeneratePassword = async () => {
    try {
      const res = await window.nexus?.passwords?.generate?.({
        length: genLength,
        uppercase: genUpper,
        lowercase: genLower,
        numbers: genNumbers,
        symbols: genSymbols,
      })
      if (res?.password) {
        setGeneratedPassword(res.password)
      }
    } catch(e) {}
  }

  const toggleReveal = (id) => {
    setRevealedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const copyToClipboard = (text, label) => {
    if (!text) return
    navigator.clipboard?.writeText?.(text)
    onToast?.(`Copied ${label} to clipboard`, 'success')
  }

  const handleSaveCredential = async (e) => {
    e?.preventDefault()
    if (!formData.username || !formData.password) {
      onToast?.('Username and password are required', 'error')
      return
    }

    if (editingItem?.id) {
      await window.nexus?.passwords?.update?.(editingItem.id, formData)
      onToast?.('Credential updated successfully', 'success')
    } else {
      await window.nexus?.passwords?.save?.(formData)
      onToast?.('New credential saved to vault', 'success')
    }

    setEditingItem(null)
    setFormData({ domain: '', username: '', password: '', name: '', notes: '' })
    loadData()
  }

  const handleDelete = async (id, domain) => {
    if (window.confirm(`Delete saved password for ${domain}?`)) {
      await window.nexus?.passwords?.delete?.(id)
      onToast?.('Credential removed from vault', 'info')
      loadData()
    }
  }

  const handleExport = async (format) => {
    const res = await window.nexus?.passwords?.export?.(format)
    if (res?.success && res?.data) {
      const blob = new Blob([res.data], { type: res.mime })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = res.filename
      a.click()
      URL.revokeObjectURL(url)
      onToast?.(`Exported ${passwords.length} passwords to ${format.toUpperCase()}`, 'success')
    }
  }

  const handleImport = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,.csv'
    input.onchange = async (e) => {
      const file = e.target.files?.[0]
      if (!file) return
      const text = await file.text()
      const format = file.name.endsWith('.csv') ? 'csv' : 'json'
      const res = await window.nexus?.passwords?.import?.(text, format)
      if (res?.success) {
        onToast?.(`Successfully imported ${res.importedCount} passwords!`, 'success')
        loadData()
      } else {
        onToast?.(res?.error || 'Failed to import passwords', 'error')
      }
    }
    input.click()
  }

  const filteredPasswords = passwords.filter(p => {
    if (!searchQuery.trim()) return true
    const q = searchQuery.toLowerCase().trim()
    return (
      p.domain?.toLowerCase().includes(q) ||
      p.username?.toLowerCase().includes(q) ||
      p.name?.toLowerCase().includes(q)
    )
  })

  return (
    <PanelShell
      id="panel-passwords"
      title="Passwords & AutoFill"
      icon={<Key size={15} style={{ color: 'var(--accent-primary)' }} />}
      onClose={onClose}
      defaultWidth={400}
      minWidth={340}
      maxWidth={600}
    >
      {/* 1. Frosted Segment Tabs */}
      <div style={{ padding: '10px 14px 0 14px' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr 1fr',
            background: 'var(--glass-bg-capsule)',
            padding: '3px',
            borderRadius: 'var(--radius-full)',
            border: '1px solid var(--glass-border)',
            gap: 2,
          }}
        >
          {[
            { id: 'vault', label: 'Vault', icon: Lock },
            { id: 'generator', label: 'Generator', icon: Sparkles },
            { id: 'autofill', label: 'Profiles', icon: MapPin },
            { id: 'settings', label: 'Settings', icon: Sliders },
          ].map(tab => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  padding: '5px 0',
                  borderRadius: 'var(--radius-full)',
                  border: 'none',
                  background: isActive ? 'var(--text-primary)' : 'transparent',
                  color: isActive ? 'var(--bg-base)' : 'var(--text-secondary)',
                  fontSize: 10.5,
                  fontWeight: isActive ? 700 : 500,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <Icon size={11} />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>
      </div>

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
        {/* TAB 1: VAULT */}
        {activeTab === 'vault' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {/* Vault Header Stats Bar */}
            <div className="glass-card" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{
                  width: 30, height: 30, borderRadius: '50%',
                  background: audit.healthScore >= 80 ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                  border: '1px solid var(--glass-border)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontWeight: 800, fontSize: 11, color: audit.healthScore >= 80 ? 'var(--green)' : 'var(--amber)',
                }}>
                  {audit.healthScore}%
                </div>
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {passwords.length} Logins Saved
                  </div>
                  <div style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>
                    {audit.weak > 0 ? `${audit.weak} weak passwords` : 'Vault Security Healthy'}
                  </div>
                </div>
              </div>

              <button
                onClick={() => {
                  setEditingItem({})
                  setFormData({ domain: '', username: '', password: '', name: '', notes: '' })
                }}
                className="glass-btn-primary"
                style={{ padding: '5px 10px', fontSize: 11, gap: 4 }}
              >
                <Plus size={13} />
                <span>Add Login</span>
              </button>
            </div>

            {/* Search Filter Bar */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 6,
              background: 'var(--bg-hover)', border: '1px solid var(--glass-border)',
              borderRadius: 'var(--radius-sm)', padding: '6px 10px'
            }}>
              <Search size={12} style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                placeholder="Search domain, username, or notes…"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{
                  background: 'transparent', border: 'none', outline: 'none',
                  color: 'var(--text-primary)', fontSize: 11.5, width: '100%'
                }}
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Passwords List */}
            {filteredPasswords.length === 0 ? (
              <div className="glass-card" style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 11.5 }}>
                <Key size={24} style={{ margin: '0 auto 8px auto', opacity: 0.4 }} />
                <div>No saved passwords found</div>
                <div style={{ fontSize: 10, marginTop: 4 }}>Passwords saved on web forms will appear here securely.</div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {filteredPasswords.map(item => {
                  const isRevealed = revealedIds.has(item.id)
                  return (
                    <div
                      key={item.id}
                      className="glass-card"
                      style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}
                    >
                      {/* Top Row: Domain & Action Icons */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div
                          onClick={() => item.url && onNavigate?.(item.url)}
                          style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
                          title="Open website"
                        >
                          <Globe size={13} style={{ color: 'var(--accent-primary)' }} />
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                            {item.domain || item.name}
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <button
                            onClick={() => {
                              setEditingItem(item)
                              setFormData({
                                domain: item.domain || '',
                                username: item.username || '',
                                password: item.password || '',
                                name: item.name || '',
                                notes: item.notes || ''
                              })
                            }}
                            className="glass-btn-icon"
                            style={{ width: 22, height: 22, borderRadius: 4 }}
                            title="Edit Login"
                          >
                            <Edit3 size={11} />
                          </button>
                          <button
                            onClick={() => handleDelete(item.id, item.domain)}
                            className="glass-btn-icon"
                            style={{ width: 22, height: 22, borderRadius: 4, color: 'var(--red)' }}
                            title="Delete Password"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>

                      {/* Username Row */}
                      <div style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        background: 'var(--bg-hover)', padding: '4px 8px', borderRadius: 4, fontSize: 11
                      }}>
                        <span style={{ color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                          {item.username}
                        </span>
                        <button
                          onClick={() => copyToClipboard(item.username, 'username')}
                          className="glass-btn-icon"
                          style={{ width: 18, height: 18, border: 'none' }}
                          title="Copy Username"
                        >
                          <Copy size={10} />
                        </button>
                      </div>

                      {/* Password Row */}
                      <div style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        background: 'var(--bg-hover)', padding: '4px 8px', borderRadius: 4, fontSize: 11
                      }}>
                        <span style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
                          {isRevealed ? item.password : '••••••••••••'}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                          <button
                            onClick={() => toggleReveal(item.id)}
                            className="glass-btn-icon"
                            style={{ width: 18, height: 18, border: 'none' }}
                            title={isRevealed ? 'Hide' : 'Reveal'}
                          >
                            {isRevealed ? <EyeOff size={10} /> : <Eye size={10} />}
                          </button>
                          <button
                            onClick={() => copyToClipboard(item.password, 'password')}
                            className="glass-btn-icon"
                            style={{ width: 18, height: 18, border: 'none' }}
                            title="Copy Password"
                          >
                            <Copy size={10} />
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: GENERATOR */}
        {activeTab === 'generator' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="glass-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Generated Password
              </div>

              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '10px 12px', background: 'var(--bg-hover)', border: '1px solid var(--glass-border)',
                borderRadius: 'var(--radius-sm)'
              }}>
                <span style={{ fontSize: 13, fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--accent-primary)', wordBreak: 'break-all' }}>
                  {generatedPassword}
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    onClick={handleGeneratePassword}
                    className="glass-btn-icon"
                    style={{ width: 26, height: 26 }}
                    title="Generate New"
                  >
                    <RefreshCw size={12} />
                  </button>
                  <button
                    onClick={() => copyToClipboard(generatedPassword, 'generated password')}
                    className="glass-btn-primary"
                    style={{ padding: '4px 10px', fontSize: 11 }}
                    title="Copy to Clipboard"
                  >
                    <Copy size={11} />
                    <span>Copy</span>
                  </button>
                </div>
              </div>

              {/* Length Slider */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-secondary)' }}>
                  <span>Length:</span>
                  <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{genLength} characters</span>
                </div>
                <input
                  type="range"
                  min="8"
                  max="48"
                  value={genLength}
                  onChange={e => {
                    setGenLength(parseInt(e.target.value, 10))
                    setTimeout(handleGeneratePassword, 50)
                  }}
                  style={{ width: '100%', accentColor: 'var(--accent-primary)' }}
                />
              </div>

              {/* Complexity Toggles */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 4 }}>
                {[
                  { label: 'Uppercase (A-Z)', val: genUpper, set: setGenUpper },
                  { label: 'Lowercase (a-z)', val: genLower, set: setGenLower },
                  { label: 'Numbers (0-9)', val: genNumbers, set: setGenNumbers },
                  { label: 'Symbols (!@#$)', val: genSymbols, set: setGenSymbols },
                ].map((opt, i) => (
                  <label key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={opt.val}
                      onChange={e => {
                        opt.set(e.target.checked)
                        setTimeout(handleGeneratePassword, 50)
                      }}
                      style={{ accentColor: 'var(--accent-primary)' }}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: PROFILES (ADDRESSES & CONTACTS) */}
        {activeTab === 'autofill' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="glass-card" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <MapPin size={13} style={{ color: 'var(--accent-primary)' }} />
                <span>AutoFill Addresses & Contact Cards</span>
              </div>
              <p style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                NeXusWeb automatically suggests and fills your contact details on checkout and signup forms.
              </p>
            </div>

            <button
              onClick={() => onToast?.('Address profile builder ready', 'info')}
              className="glass-btn"
              style={{ width: '100%', padding: '8px', fontSize: 11, justifyContent: 'center' }}
            >
              <Plus size={13} />
              <span>Add New Address Profile</span>
            </button>
          </div>
        )}

        {/* TAB 4: SETTINGS & BACKUP */}
        {activeTab === 'settings' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="glass-card" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                AutoFill Preferences
              </div>

              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-primary)', cursor: 'pointer' }}>
                <span>Offer to save passwords</span>
                <input
                  type="checkbox"
                  checked={settings.offerToSavePasswords !== false}
                  onChange={async e => {
                    const next = { ...settings, offerToSavePasswords: e.target.checked }
                    setSettings(next)
                    await window.nexus?.passwords?.updateSettings?.(next)
                  }}
                  style={{ accentColor: 'var(--accent-primary)' }}
                />
              </label>

              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-primary)', cursor: 'pointer' }}>
                <span>Auto Sign-in on trusted domains</span>
                <input
                  type="checkbox"
                  checked={settings.autoSignIn !== false}
                  onChange={async e => {
                    const next = { ...settings, autoSignIn: e.target.checked }
                    setSettings(next)
                    await window.nexus?.passwords?.updateSettings?.(next)
                  }}
                  style={{ accentColor: 'var(--accent-primary)' }}
                />
              </label>
            </div>

            {/* Export / Import Section */}
            <div className="glass-card" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Backup & Vault Migration
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <button
                  onClick={() => handleExport('json')}
                  className="glass-btn"
                  style={{ padding: '6px', fontSize: 11, justifyContent: 'center' }}
                >
                  <Download size={12} />
                  <span>Export JSON</span>
                </button>
                <button
                  onClick={() => handleExport('csv')}
                  className="glass-btn"
                  style={{ padding: '6px', fontSize: 11, justifyContent: 'center' }}
                >
                  <Download size={12} />
                  <span>Export CSV</span>
                </button>
              </div>

              <button
                onClick={handleImport}
                className="glass-btn-primary"
                style={{ padding: '7px', fontSize: 11, justifyContent: 'center', marginTop: 4 }}
              >
                <Upload size={12} />
                <span>Import Logins (CSV / JSON)</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal: Add / Edit Credential */}
      {editingItem && (
        <div style={{
          position: 'absolute', inset: 0, background: 'rgba(10, 13, 20, 0.85)',
          backdropFilter: 'blur(8px)', zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16
        }}>
          <form onSubmit={handleSaveCredential} className="glass-card" style={{ width: '100%', padding: '16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                {editingItem.id ? 'Edit Credential' : 'Add New Login'}
              </span>
              <button type="button" onClick={() => setEditingItem(null)} className="glass-btn-icon" style={{ width: 22, height: 22 }}>
                <X size={12} />
              </button>
            </div>

            <div>
              <label style={{ fontSize: 10, color: 'var(--text-muted)' }}>Website / Domain</label>
              <input
                type="text"
                value={formData.domain}
                onChange={e => setFormData({ ...formData, domain: e.target.value })}
                placeholder="e.g. github.com"
                required
                style={{ width: '100%', padding: '6px 8px', borderRadius: 4, border: '1px solid var(--glass-border)', background: 'var(--bg-hover)', color: 'var(--text-primary)', fontSize: 11.5 }}
              />
            </div>

            <div>
              <label style={{ fontSize: 10, color: 'var(--text-muted)' }}>Username / Email</label>
              <input
                type="text"
                value={formData.username}
                onChange={e => setFormData({ ...formData, username: e.target.value })}
                placeholder="e.g. user@nexus.io"
                required
                style={{ width: '100%', padding: '6px 8px', borderRadius: 4, border: '1px solid var(--glass-border)', background: 'var(--bg-hover)', color: 'var(--text-primary)', fontSize: 11.5 }}
              />
            </div>

            <div>
              <label style={{ fontSize: 10, color: 'var(--text-muted)' }}>Password</label>
              <input
                type="password"
                value={formData.password}
                onChange={e => setFormData({ ...formData, password: e.target.value })}
                placeholder="Password"
                required
                style={{ width: '100%', padding: '6px 8px', borderRadius: 4, border: '1px solid var(--glass-border)', background: 'var(--bg-hover)', color: 'var(--text-primary)', fontSize: 11.5 }}
              />
            </div>

            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <button type="button" onClick={() => setEditingItem(null)} className="glass-btn" style={{ flex: 1, padding: '6px', fontSize: 11 }}>
                Cancel
              </button>
              <button type="submit" className="glass-btn-primary" style={{ flex: 1, padding: '6px', fontSize: 11 }}>
                Save Login
              </button>
            </div>
          </form>
        </div>
      )}
    </PanelShell>
  )
}
