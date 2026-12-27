import React, { useState, useEffect } from 'react'
import { PanelShell } from './PanelShell'
import {
  Tv, Monitor, Cast, RefreshCw, Volume2, VolumeX,
  Play, Pause, CheckCircle2, Radio, Smartphone, AlertCircle
} from 'lucide-react'

export default function CastDialog({ onClose, onToast, activeTabUrl = '', activeTabTitle = '' }) {
  const [devices, setDevices] = useState([])
  const [isScanning, setIsScanning] = useState(false)
  const [activeCast, setActiveCast] = useState(null)
  const [castSource, setCastSource] = useState('media') // 'media' | 'tab' | 'screen'

  const scanDevices = async () => {
    setIsScanning(true)
    try {
      const res = await window.nexus?.cast?.scan?.()
      if (res?.success) {
        setDevices(res.devices || [])
        setActiveCast(res.activeCast || null)
      }
    } catch(e) {}
    setIsScanning(false)
  }

  useEffect(() => {
    scanDevices()
  }, [])

  const handleStartCast = async (device) => {
    try {
      const res = await window.nexus?.cast?.start?.({
        deviceId: device.id,
        source: castSource,
        title: activeTabTitle || 'Web Stream',
        url: activeTabUrl,
      })
      if (res?.success) {
        setActiveCast(res.activeCast)
        onToast?.(`Casting started on ${device.name}`, 'success')
      } else {
        onToast?.(res?.error || 'Failed to start casting', 'error')
      }
    } catch(e) {
      onToast?.(e.message, 'error')
    }
  }

  const handleStopCast = async () => {
    try {
      await window.nexus?.cast?.stop?.()
      setActiveCast(null)
      onToast?.('Casting stopped', 'info')
    } catch(e) {}
  }

  const handleControl = async (cmd, val) => {
    try {
      const res = await window.nexus?.cast?.control?.(cmd, val)
      if (res?.success) {
        setActiveCast(res.activeCast)
      }
    } catch(e) {}
  }

  return (
    <PanelShell
      id="panel-cast-media"
      title="Cast Media to Device"
      icon={<Cast size={15} style={{ color: 'var(--accent-primary)' }} />}
      onClose={onClose}
      defaultWidth={380}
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
        {/* Active Cast Banner */}
        {activeCast ? (
          <div className="glass-card" style={{ padding: '12px', border: '1px solid var(--accent-primary)', background: 'rgba(0, 212, 255, 0.1)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Radio size={13} style={{ color: 'var(--accent-primary)' }} className="pulse-anim" />
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Casting to {activeCast.deviceName}
                </span>
              </div>
              <span className="glass-pill" style={{ fontSize: 9.5, fontWeight: 700, color: 'var(--accent-primary)' }}>
                {activeCast.protocol}
              </span>
            </div>

            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 8 }}>
              {activeCast.title}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <button
                onClick={() => handleControl('toggle-play')}
                className="glass-btn"
                style={{ padding: '5px 10px', fontSize: 11 }}
              >
                {activeCast.paused ? <Play size={12} /> : <Pause size={12} />}
                <span>{activeCast.paused ? 'Resume' : 'Pause'}</span>
              </button>

              <button
                onClick={handleStopCast}
                className="glass-btn"
                style={{ padding: '5px 10px', fontSize: 11, borderColor: 'var(--red)', color: 'var(--red)' }}
              >
                Stop Casting
              </button>
            </div>
          </div>
        ) : (
          /* Source Selector */
          <div className="glass-card" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              Cast Source
            </div>
            <div style={{
              display: 'grid', gridTemplateColumns: '1fr 1fr 1fr',
              background: 'var(--glass-bg-capsule)', padding: 3, borderRadius: 'var(--radius-full)',
              border: '1px solid var(--glass-border)', gap: 2
            }}>
              {[
                { id: 'media', label: 'Media Stream' },
                { id: 'tab', label: 'Current Tab' },
                { id: 'screen', label: 'Desktop' },
              ].map(s => (
                <button
                  key={s.id}
                  onClick={() => setCastSource(s.id)}
                  style={{
                    border: 'none', padding: '4px 0', borderRadius: 'var(--radius-full)',
                    background: castSource === s.id ? 'var(--text-primary)' : 'transparent',
                    color: castSource === s.id ? 'var(--bg-base)' : 'var(--text-secondary)',
                    fontSize: 10.5, fontWeight: castSource === s.id ? 700 : 500, cursor: 'pointer'
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Discovered Devices List */}
        <div className="glass-card" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              Available Local Devices ({devices.length})
            </span>
            <button onClick={scanDevices} disabled={isScanning} className="glass-btn-icon" style={{ width: 22, height: 22 }}>
              <RefreshCw size={11} className={isScanning ? 'spin-anim' : ''} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {devices.map(device => {
              const isCurrent = activeCast?.deviceId === device.id
              return (
                <div
                  key={device.id}
                  onClick={() => !isCurrent && handleStartCast(device)}
                  className="glass-card glass-card-interactive"
                  style={{
                    padding: '9px 11px',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    cursor: isCurrent ? 'default' : 'pointer',
                    border: isCurrent ? '1px solid var(--accent-primary)' : '1px solid var(--glass-border)',
                    background: isCurrent ? 'rgba(0, 212, 255, 0.12)' : 'var(--glass-bg)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ fontSize: 16 }}>
                      {device.type === 'airplay' ? '🖥️' : '📺'}
                    </div>
                    <div>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                        {device.name}
                      </div>
                      <div style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>
                        {device.model} • {device.protocol}
                      </div>
                    </div>
                  </div>

                  {isCurrent ? (
                    <CheckCircle2 size={14} style={{ color: 'var(--accent-primary)' }} />
                  ) : (
                    <span className="glass-pill" style={{ fontSize: 9.5, padding: '2px 7px' }}>
                      Cast
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </div>

      </div>
    </PanelShell>
  )
}
