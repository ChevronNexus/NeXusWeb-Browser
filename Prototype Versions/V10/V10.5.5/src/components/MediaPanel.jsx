import React, { useState, useEffect } from 'react'
import { PanelShell } from './PanelShell'
import {
  Music, Pause, Play, Tv, Volume2, VolumeX, RotateCcw, RotateCw,
  PictureInPicture, Camera, Maximize, Minimize, Sparkles
} from 'lucide-react'

export default function MediaPanel({
  activeTabId,
  tabs = [],
  onSwitchTab,
  onToggleMuteTab,
  onTriggerPiP,
  isAudioPlaying,
  onClose,
  onToast,
}) {
  const [videoState, setVideoState] = useState({
    hasVideo: false,
    paused: true,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 1,
    muted: false,
    playbackRate: 1,
    bufferedEnd: 0,
    title: '',
    isPip: false,
  })

  const fetchVideoState = async () => {
    try {
      const state = await window.nexus?.videoPlayer?.getState?.(activeTabId)
      if (state && state.success) {
        setVideoState(state)
      }
    } catch (e) {}
  }

  useEffect(() => {
    fetchVideoState()
    const intv = setInterval(fetchVideoState, 800)
    return () => clearInterval(intv)
  }, [activeTabId])

  const sendMediaCommand = async (command, payload = {}) => {
    try {
      const res = await window.nexus?.videoPlayer?.control?.(command, payload, activeTabId)
      if (res?.success) fetchVideoState()
      return res
    } catch (e) {
      return { success: false, error: e.message }
    }
  }

  const formatTime = (s) => {
    if (!s || isNaN(s) || s < 0) return '0:00'
    const totalSecs = Math.floor(s)
    const mins = Math.floor(totalSecs / 60)
    const secs = totalSecs % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const currentTab = tabs.find(t => t.id === activeTabId)
  const isPlaying = !videoState.paused || isAudioPlaying
  const audioTabs = tabs.filter(t => t.isPlayingAudio && t.id !== activeTabId)

  return (
    <PanelShell
      id="media-panel"
      title="NeXus Media Settings"
      icon={<Music size={16} style={{ color: 'var(--accent-primary)' }} />}
      onClose={onClose}
    >
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        
        {/* ── NEXUS MEDIA SETTINGS CARD (IDENTICAL TO SCREENSHOT 1) ── */}
        <div
          className="glass-card"
          style={{
            padding: '14px 16px',
            background: 'var(--glass-bg-card)',
            border: '1px solid var(--glass-border)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--glass-shadow-sm)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          {/* Card Header: Icon + Brand Pill */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <div style={{
                width: 24, height: 24, borderRadius: '50%',
                background: isPlaying ? 'rgba(0, 212, 255, 0.2)' : 'var(--bg-hover)',
                border: '1px solid var(--glass-border)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--accent-primary)',
              }}>
                <Music size={13} />
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
                NeXus Media Settings
              </div>
            </div>

            <div className="glass-pill" style={{ fontSize: 10, padding: '3px 8px', fontWeight: 700 }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: isPlaying ? 'var(--green)' : 'var(--text-muted)' }} />
              <span>{isPlaying ? 'Active Stream' : 'Ready'}</span>
            </div>
          </div>

          {/* Title & Stream Display */}
          <div style={{
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--text-primary)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            background: 'var(--bg-hover)',
            padding: '7px 10px',
            borderRadius: 'var(--radius-xs)',
            border: '1px solid var(--glass-border)',
          }}>
            {videoState.title || currentTab?.title || (isAudioPlaying ? 'Playing Web Media' : 'No active video detected')}
          </div>

          {/* Timeline Scrubber */}
          <div>
            <div
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
                const targetTime = pos * (videoState.duration || 1)
                sendMediaCommand('seek', { time: targetTime })
              }}
              style={{
                position: 'relative',
                width: '100%',
                height: 16,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <div style={{
                width: '100%',
                height: 5,
                borderRadius: 4,
                background: 'rgba(255, 255, 255, 0.14)',
                position: 'relative',
                overflow: 'hidden',
              }}>
                <div style={{
                  position: 'absolute', left: 0, top: 0, height: '100%',
                  width: `${Math.min(100, Math.max(0, ((videoState.bufferedEnd || 0) / (videoState.duration || 1)) * 100))}%`,
                  background: 'rgba(255, 255, 255, 0.25)',
                }} />
                <div style={{
                  position: 'absolute', left: 0, top: 0, height: '100%',
                  width: `${Math.min(100, Math.max(0, ((videoState.currentTime || 0) / (videoState.duration || 1)) * 100))}%`,
                  background: 'var(--accent-primary)',
                }} />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              <span>{formatTime(videoState.currentTime)}</span>
              <span>{formatTime(videoState.duration)}</span>
            </div>
          </div>

          {/* Primary Action Buttons: -10s, Play/Pause, +10s, Mute */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <button
              onClick={() => sendMediaCommand('skip', { delta: -10 })}
              className="glass-btn-icon"
              style={{ width: 36, height: 36, borderRadius: '50%' }}
              title="Rewind 10s"
            >
              <RotateCcw size={15} />
            </button>

            <button
              onClick={() => sendMediaCommand('play-pause')}
              className="glass-btn-primary"
              style={{ width: 44, height: 44, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}
              title={videoState.paused ? 'Play' : 'Pause'}
            >
              {videoState.paused ? <Play size={19} style={{ marginLeft: 2 }} /> : <Pause size={19} />}
            </button>

            <button
              onClick={() => sendMediaCommand('skip', { delta: 10 })}
              className="glass-btn-icon"
              style={{ width: 36, height: 36, borderRadius: '50%' }}
              title="Forward 10s"
            >
              <RotateCw size={15} />
            </button>

            <button
              onClick={() => sendMediaCommand('mute-toggle')}
              className="glass-btn-icon"
              style={{ width: 36, height: 36, borderRadius: '50%', color: videoState.muted ? 'var(--red)' : 'inherit' }}
              title={videoState.muted ? 'Unmute' : 'Mute'}
            >
              {videoState.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>
          </div>

          {/* Speed Rate Chips */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
            {[0.5, 0.75, 1.0, 1.25, 1.5, 2.0].map(rate => (
              <button
                key={rate}
                onClick={() => sendMediaCommand('rate', { rate })}
                style={{
                  border: 'none',
                  background: videoState.playbackRate === rate ? 'var(--accent-primary)' : 'var(--bg-hover)',
                  color: videoState.playbackRate === rate ? 'var(--bg-base)' : 'var(--text-secondary)',
                  borderRadius: 'var(--radius-full)',
                  padding: '3px 8px',
                  fontSize: 10,
                  fontWeight: 700,
                  cursor: 'pointer',
                  transition: 'all 0.12s',
                }}
              >
                {rate}×
              </button>
            ))}
          </div>

          {/* Action Toolbar Grid: PiP, Snapshot, Theater, Fullscreen */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6, paddingTop: 6, borderTop: '1px solid var(--glass-border)' }}>
            <button
              onClick={async () => {
                const res = await sendMediaCommand('pip')
                onToast?.(res?.pip ? 'Picture-in-Picture activated' : 'Exited Picture-in-Picture', 'info')
              }}
              className="glass-btn"
              style={{ padding: '8px 4px', fontSize: 10.5, flexDirection: 'column', gap: 4 }}
              title="Floating Picture-in-Picture"
            >
              <PictureInPicture size={14} />
              <span>PiP</span>
            </button>

            <button
              onClick={async () => {
                const res = await sendMediaCommand('snapshot')
                if (res?.success) onToast?.(`Snapshot saved to Desktop: ${res.filename}`, 'success')
                else onToast?.(res?.error || 'Snapshot failed on protected video', 'error')
              }}
              className="glass-btn"
              style={{ padding: '8px 4px', fontSize: 10.5, flexDirection: 'column', gap: 4 }}
              title="Capture HD Frame Snapshot"
            >
              <Camera size={14} />
              <span>Snapshot</span>
            </button>

            <button
              onClick={async () => {
                const res = await sendMediaCommand('theater')
                onToast?.(res?.theater ? 'Theater Focus Mode active' : 'Exited Theater Mode', 'info')
              }}
              className="glass-btn"
              style={{ padding: '8px 4px', fontSize: 10.5, flexDirection: 'column', gap: 4 }}
              title="Theater View"
            >
              <Tv size={14} />
              <span>Theater</span>
            </button>

            <button
              onClick={() => sendMediaCommand('fullscreen')}
              className="glass-btn"
              style={{ padding: '8px 4px', fontSize: 10.5, flexDirection: 'column', gap: 4 }}
              title="True Fullscreen"
            >
              <Maximize size={14} />
              <span>Fullscreen</span>
            </button>
          </div>
        </div>

        {/* Other Playing Tabs List */}
        {audioTabs.length > 0 && (
          <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
              OTHER AUDIO TABS ({audioTabs.length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {audioTabs.map(tab => (
                <div
                  key={tab.id}
                  onClick={() => onSwitchTab?.(tab.id)}
                  className="glass-card glass-card-interactive"
                  style={{
                    padding: '8px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 11.5,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
                    <Music size={13} style={{ color: 'var(--accent-primary)' }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {tab.title}
                    </span>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      onToggleMuteTab?.(tab.id)
                    }}
                    className="glass-btn-icon"
                    style={{ width: 26, height: 26, borderRadius: '50%' }}
                  >
                    {tab.isMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </PanelShell>
  )
}
