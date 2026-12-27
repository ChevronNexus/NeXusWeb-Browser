import React, { useState, useEffect } from 'react'
import { PanelShell } from './PanelShell'
import {
  Activity, Zap, Moon, Sun, BatteryCharging, Shield,
  RefreshCw, CheckCircle2, Clock, Trash2, Plus, X
} from 'lucide-react'

export default function PerformancePanel({ onClose, onToast, tabs = [], activeTabId }) {
  const [settings, setSettings] = useState({
    memorySaverEnabled: true,
    inactivityMinutes: 30,
    batterySaverEnabled: false,
    whitelist: ['localhost', '127.0.0.1', 'github.com', 'youtube.com'],
  })
  const [stats, setStats] = useState({ totalTabs: 0, sleepingTabsCount: 0, estimatedSavedMB: 0 })
  const [memStats, setMemStats] = useState({ appUsageMB: 0, workingSetMB: 0, processCount: 0, isLowRamMode: false })
  const [hwAccel, setHwAccel] = useState(true)
  const [lowRamMode, setLowRamMode] = useState(false)
  const [newWhitelistDomain, setNewWhitelistDomain] = useState('')

  const loadData = async () => {
    try {
      const st = await window.nexus?.performance?.getSettings?.()
      if (st) setSettings(st)
      const s = await window.nexus?.performance?.getStats?.()
      if (s) setStats(s)
      const m = await window.nexus?.memory?.getStats?.()
      if (m) {
        setMemStats(m)
        setLowRamMode(!!m.isLowRamMode)
      }
      const appSettings = await window.nexus?.settings?.get?.()
      if (appSettings) {
        setHwAccel(appSettings.hardwareAcceleration !== false)
        if (typeof appSettings.lowRamMode === 'boolean') setLowRamMode(appSettings.lowRamMode)
      }
    } catch(e) {}
  }

  useEffect(() => {
    loadData()
  }, [])

  const updateSetting = async (key, val) => {
    const next = { ...settings, [key]: val }
    setSettings(next)
    await window.nexus?.performance?.updateSettings?.({ [key]: val })
    loadData()
  }

  const handleSleepNow = async () => {
    try {
      const res = await window.nexus?.performance?.sleepInactive?.()
      if (res?.success) {
        onToast?.(`Discarded ${res.discardedNow} inactive tabs (~${res.estimatedFreedMB} MB freed)!`, 'success')
        loadData()
      }
    } catch(e) {
      onToast?.(e.message, 'error')
    }
  }

  const handleAddWhitelist = async (e) => {
    e?.preventDefault()
    if (!newWhitelistDomain.trim()) return
    const clean = newWhitelistDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
    if (!settings.whitelist.includes(clean)) {
      const nextList = [...settings.whitelist, clean]
      await updateSetting('whitelist', nextList)
      setNewWhitelistDomain('')
      onToast?.(`Added ${clean} to Never-Sleep Whitelist`, 'info')
    }
  }

  const handleRemoveWhitelist = async (domain) => {
    const nextList = settings.whitelist.filter(d => d !== domain)
    await updateSetting('whitelist', nextList)
  }

  return (
    <PanelShell
      id="panel-performance"
      title="Performance & Memory"
      icon={<Activity size={15} style={{ color: 'var(--accent-primary)' }} />}
      onClose={onClose}
      defaultWidth={360}
      minWidth={320}
      maxWidth={500}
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
          gap: 12,
        }}
      >
        {/* Memory Saver Hero Card */}
        <div className="glass-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{
                width: 30, height: 30, borderRadius: '50%',
                background: 'rgba(0, 212, 255, 0.15)', border: '1px solid var(--glass-border)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--accent-primary)',
              }}>
                <Zap size={15} />
              </div>
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Memory Saver
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                  Discards RAM from inactive background tabs
                </div>
              </div>
            </div>

            <input
              type="checkbox"
              checked={settings.memorySaverEnabled !== false}
              onChange={e => updateSetting('memorySaverEnabled', e.target.checked)}
              style={{ accentColor: 'var(--accent-primary)', width: 16, height: 16, cursor: 'pointer' }}
            />
          </div>

          <div style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            background: 'var(--bg-hover)', padding: '8px 10px', borderRadius: 'var(--radius-sm)',
            fontSize: 11
          }}>
            <span style={{ color: 'var(--text-secondary)' }}>Private RAM ({memStats.processCount || 0} procs):</span>
            <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)' }}>
              {memStats.appUsageMB || 0} MB <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>({memStats.workingSetMB || 0} WS)</span>
            </span>
          </div>

          <div style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            background: 'var(--bg-hover)', padding: '8px 10px', borderRadius: 'var(--radius-sm)',
            fontSize: 11
          }}>
            <span style={{ color: 'var(--text-secondary)' }}>Estimated RAM Saved:</span>
            <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--green)' }}>
              ~{stats.estimatedSavedMB || 0} MB
            </span>
          </div>

          {/* Sleep Inactive Tabs Action */}
          <button
            onClick={handleSleepNow}
            className="glass-btn-primary"
            style={{ padding: '7px', fontSize: 11, justifyContent: 'center', marginTop: 2 }}
          >
            <Moon size={12} />
            <span>Sleep Inactive Tabs Now</span>
          </button>

          {/* 1-Click Working Set RAM Compactor */}
          <button
            onClick={async () => {
              try {
                const res = await window.nexus?.memory?.clean?.()
                if (res?.success) {
                  onToast?.(`RAM Compaction Complete! Freed ${res.freedMB} MB (Current: ${res.currentAppMB} MB)`, 'success')
                  loadData()
                }
              } catch (e) {
                onToast?.(e.message, 'error')
              }
            }}
            className="glass-btn"
            style={{ padding: '7px', fontSize: 11, justifyContent: 'center', background: 'rgba(0, 212, 255, 0.1)', borderColor: 'rgba(0, 212, 255, 0.3)', color: 'var(--accent-primary)' }}
          >
            <Zap size={12} />
            <span>Clean RAM & Compact Working Set</span>
          </button>
        </div>

        {/* Inactivity Threshold */}
        <div className="glass-card" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Clock size={12} style={{ color: 'var(--accent-primary)' }} />
            <span>Sleep Inactivity Timeout</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 4 }}>
            {[
              { label: '5m', val: 5 },
              { label: '15m', val: 15 },
              { label: '30m', val: 30 },
              { label: '1h', val: 60 },
            ].map(t => (
              <button
                key={t.val}
                onClick={() => updateSetting('inactivityMinutes', t.val)}
                className="glass-btn"
                style={{
                  padding: '5px 0', justifyContent: 'center', fontSize: 10.5,
                  background: settings.inactivityMinutes === t.val ? 'var(--text-primary)' : 'var(--glass-bg)',
                  color: settings.inactivityMinutes === t.val ? 'var(--bg-base)' : 'inherit',
                  fontWeight: settings.inactivityMinutes === t.val ? 700 : 500,
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Battery Saver Mode */}
        <div className="glass-card" style={{ padding: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BatteryCharging size={16} style={{ color: 'var(--amber)' }} />
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                Energy / Battery Saver
              </div>
              <div style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>
                Limits background animation frame rates
              </div>
            </div>
          </div>

          <input
            type="checkbox"
            checked={!!settings.batterySaverEnabled}
            onChange={e => updateSetting('batterySaverEnabled', e.target.checked)}
            style={{ accentColor: 'var(--accent-primary)', width: 16, height: 16, cursor: 'pointer' }}
          />
        </div>

        {/* Low-RAM Mode Toggle */}
        <div className="glass-card" style={{ padding: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
              Turbo Low-RAM Mode
            </div>
            <div style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>
              Caps V8 heap (512 MB), cache & renderer count (restart for full effect)
            </div>
          </div>
          <input
            type="checkbox"
            checked={lowRamMode}
            onChange={async (e) => {
              const next = e.target.checked
              setLowRamMode(next)
              await window.nexus?.settings?.update?.({ lowRamMode: next })
              await window.nexus?.memory?.setLowRamMode?.(next)
              onToast?.(`Low-RAM Mode ${next ? 'enabled' : 'disabled'} — restart for full cache/process savings`, 'info')
              loadData()
            }}
            style={{ accentColor: 'var(--accent-primary)', width: 16, height: 16, cursor: 'pointer' }}
          />
        </div>

        {/* Hardware Acceleration Toggle (huge GPU-process RAM saver on low-end PCs) */}
        <div className="glass-card" style={{ padding: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
              Hardware GPU Acceleration
            </div>
            <div style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>
              Turn OFF to save ~150-220 MB GPU RAM on low-end PCs (restart required)
            </div>
          </div>
          <input
            type="checkbox"
            checked={hwAccel}
            onChange={async (e) => {
              const next = e.target.checked
              setHwAccel(next)
              await window.nexus?.settings?.update?.({ hardwareAcceleration: next })
              onToast?.(`GPU Acceleration ${next ? 'enabled' : 'disabled'} — restart NeXusWeb to apply`, 'info')
            }}
            style={{ accentColor: 'var(--accent-primary)', width: 16, height: 16, cursor: 'pointer' }}
          />
        </div>

        {/* Never Sleep Whitelist */}
        <div className="glass-card" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Shield size={12} style={{ color: 'var(--green)' }} />
            <span>Never Sleep These Sites (Whitelist)</span>
          </div>

          <form onSubmit={handleAddWhitelist} style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              placeholder="e.g. localhost, figma.com"
              value={newWhitelistDomain}
              onChange={e => setNewWhitelistDomain(e.target.value)}
              style={{
                flex: 1, padding: '5px 8px', borderRadius: 4, border: '1px solid var(--glass-border)',
                background: 'var(--bg-hover)', color: 'var(--text-primary)', fontSize: 11, outline: 'none'
              }}
            />
            <button type="submit" className="glass-btn-primary" style={{ padding: '5px 10px', fontSize: 11 }}>
              <Plus size={12} />
              <span>Add</span>
            </button>
          </form>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
            {settings.whitelist?.map(d => (
              <span
                key={d}
                className="glass-pill"
                style={{ fontSize: 10, padding: '2px 8px', display: 'flex', alignItems: 'center', gap: 5 }}
              >
                <span>{d}</span>
                <X
                  size={10}
                  onClick={() => handleRemoveWhitelist(d)}
                  style={{ cursor: 'pointer', opacity: 0.6 }}
                />
              </span>
            ))}
          </div>
        </div>

      </div>
    </PanelShell>
  )
}
