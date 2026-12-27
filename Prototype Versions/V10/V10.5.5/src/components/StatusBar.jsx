import React, { useState, useEffect } from 'react'
import logoImg from '../assets/logo.png'
import { Volume2, Shield, Split, Keyboard, Zap, ChevronDown, Server, Eye } from 'lucide-react'

export default function StatusBar({
  mode, url, loading, detectedServersCount, zoomFactor = 1.0, isSplitView, privacyStats,
  isAudioPlaying, onToggleMediaHUD, isPrivateDen = false,
  onShortcutsHelp, onZoomIn, onZoomOut, onZoomReset, onOpenPorts, onOpenPerformance, onToast,
  onToggleStatusBar,
}) {
  const zoomPercent = Math.round(zoomFactor * 100)

  const [appMemMB, setAppMemMB] = useState(null)
  const [appWsMB, setAppWsMB] = useState(null)
  const [appProcs, setAppProcs] = useState(null)
  const [isCleaningMem, setIsCleaningMem] = useState(false)
  const [serverStatus, setServerStatus] = useState(null)

  useEffect(() => {
    let mounted = true
    const checkServer = async () => {
      try {
        const res = await window.nexus?.ecosystem?.getTelemetry?.()
        if (mounted && res && res.status === 'online') {
          setServerStatus(res)
        } else if (mounted) {
          setServerStatus(null)
        }
      } catch (e) {
        if (mounted) setServerStatus(null)
      }
    }
    checkServer()
    const timer = setInterval(checkServer, 6000)
    return () => {
      mounted = false
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    let mounted = true
    let interval = null

    const fetchMem = async () => {
      if (typeof document !== 'undefined' && document.hidden) return
      try {
        const stats = await window.nexus?.memory?.getStats?.()
        if (mounted && stats?.appUsageMB) {
          setAppMemMB(Math.round(stats.appUsageMB))
          if (stats.workingSetMB) setAppWsMB(Math.round(stats.workingSetMB))
          if (stats.processCount) setAppProcs(stats.processCount)
        }
      } catch (e) {}
    }

    fetchMem()
    interval = setInterval(fetchMem, 5000)

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) fetchMem()
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      mounted = false
      clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  const handleCleanRAM = async (e) => {
    e?.stopPropagation?.()
    if (isCleaningMem) return
    setIsCleaningMem(true)
    try {
      const res = await window.nexus?.memory?.clean?.()
      if (res?.currentAppMB) {
        setAppMemMB(Math.round(res.currentAppMB))
      }
      onToast?.(`RAM Compacted! Freed ${res?.freedMB || 0} MB (Current: ${res?.currentAppMB || 0} MB)`, 'success')
    } catch (err) {
      onToast?.('RAM Compaction completed', 'info')
    } finally {
      setTimeout(() => setIsCleaningMem(false), 1000)
    }
  }

  return (
    <div className="status-bar" id="bottom-status-bar">
      {/* 🚀 Left: Real-Time RAM Capsule & 1-Click Working Set Compactor */}
      <div
        className="status-item"
        id="status-ram-pill"
        onClick={onOpenPerformance || handleCleanRAM}
        style={{
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          color: appMemMB && appMemMB > 600 ? '#fb923c' : '#38bdf8',
          fontSize: 11,
          fontWeight: 600,
          fontFamily: 'var(--font-mono)',
          padding: '1.5px 8px',
          borderRadius: 'var(--radius-xs)',
          background: 'rgba(56, 189, 248, 0.14)',
          border: '1px solid rgba(56, 189, 248, 0.40)',
          boxShadow: '0 1px 4px rgba(0,0,0,0.25)',
          transition: 'all 0.15s ease',
        }}
        title={appMemMB ? `Private RAM: ${appMemMB} MB (${appProcs || 0} processes, ${appWsMB || appMemMB} MB working set) · Click for Performance Dashboard` : 'Real-Time RAM Usage · Click to Open Performance Dashboard'}
      >
        <Zap size={11} style={{ color: isCleaningMem ? '#4ade80' : '#38bdf8', fill: isCleaningMem ? '#4ade80' : 'rgba(56, 189, 248, 0.4)', animation: isCleaningMem ? 'spin 0.8s infinite linear' : 'none' }} />
        <span>{appMemMB ? `${appMemMB} MB RAM` : 'RAM Saver'}</span>
      </div>

      {/* ⚡ ChevronNexus Home Pro Ecosystem Status Pill */}
      {serverStatus && (
        <>
          <div style={{ width: 1, height: 14, background: 'var(--border-subtle)' }} />
          <div
            className="status-item"
            id="status-server-pill"
            onClick={() => {
              window.nexus?.navigate?.(`http://127.0.0.1:${serverStatus.port || 80}/admin`)
              onToast?.('Opening Exclusive Admin Console in NeXusWeb…', 'success')
            }}
            style={{
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              color: '#ecc065',
              fontSize: 11,
              fontWeight: 600,
              fontFamily: 'var(--font-mono)',
              padding: '1.5px 8px',
              borderRadius: 'var(--radius-xs)',
              background: 'rgba(236, 192, 101, 0.14)',
              border: '1px solid rgba(236, 192, 101, 0.40)',
              boxShadow: '0 1px 4px rgba(0,0,0,0.25)',
              transition: 'all 0.15s ease',
            }}
            title={`ChevronNexus Home Pro Online (Port ${serverStatus.port || 80}) · Click to open Admin Console`}
          >
            <Server size={11} style={{ color: '#ecc065' }} />
            <span>Home Pro (Online)</span>
          </div>
        </>
      )}

      {/* Media Playing Indicator Pill */}
      {isAudioPlaying && (
        <>
          <div style={{ width: 1, height: 14, background: 'var(--border-subtle)' }} />
          <div
            className="status-item"
            id="status-media-hud-btn"
            onClick={onToggleMediaHUD}
            style={{
              color: 'var(--accent-primary)',
              fontSize: 11,
              cursor: 'pointer',
              fontWeight: 600,
              background: 'rgba(0, 212, 255, 0.1)',
              padding: '1px 8px',
              borderRadius: 10,
              border: '1px solid var(--border-bright)',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
            title="Media Playing — Click to Open NeXus Media Settings (Ctrl+Shift+M)"
          >
            <Volume2 size={12} style={{ filter: 'drop-shadow(0 0 4px rgba(0, 212, 255, 0.6))' }} />
            <span>Media Hub</span>
          </div>
        </>
      )}

      {/* Privacy Shield blocked count */}
      {mode === 'normal' && (privacyStats?.trackersBlocked || 0) > 0 && (
        <>
          <div style={{ width: 1, height: 14, background: 'var(--border-subtle)' }} />
          <div className="status-item" style={{ color: 'var(--green)', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
            <Shield size={12} />
            <span>{privacyStats.trackersBlocked} Trackers Blocked</span>
          </div>
        </>
      )}

      {/* Split View Indicator */}
      {isSplitView && (
        <>
          <div style={{ width: 1, height: 14, background: 'var(--border-subtle)' }} />
          <div className="status-item" style={{ color: 'var(--accent-primary)', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
            <Split size={12} />
            <span>Split View Active</span>
          </div>
        </>
      )}

      {/* Loading indicator */}
      {loading && (
        <>
          <div style={{ width: 1, height: 14, background: 'var(--border-subtle)' }} />
          <div className="status-item" style={{ color: 'var(--accent-primary)' }}>
            <span className="tab-spinner" style={{ width: 10, height: 10 }} />
            Loading…
          </div>
        </>
      )}

      <div className="status-spacer" />

      {/* Active Local Servers Count */}
      <div
        className="status-item"
        onClick={onOpenPorts}
        style={{ cursor: 'pointer', gap: 6 }}
        title="Open Port Manager"
      >
        <span style={{ color: detectedServersCount > 0 ? 'var(--green)' : 'var(--text-muted)' }}>
          ● {detectedServersCount} Server{detectedServersCount === 1 ? '' : 's'} Active
        </span>
      </div>

      <div style={{ width: 1, height: 14, background: 'var(--border-subtle)' }} />

      {/* Zoom Controls */}
      <div className="status-item" style={{ gap: 4 }}>
        <button
          onClick={onZoomOut}
          title="Zoom Out (Ctrl+-)"
          style={{
            border: 'none', background: 'transparent', color: 'var(--text-muted)',
            cursor: 'pointer', fontSize: 12, padding: '0 4px',
          }}
        >
          -
        </button>
        <span
          onClick={onZoomReset}
          title="Reset Zoom (Ctrl+0)"
          style={{
            cursor: 'pointer', fontFamily: 'var(--font-mono)', fontSize: 10.5,
            color: zoomFactor !== 1.0 ? 'var(--accent-primary)' : 'var(--text-muted)',
            minWidth: 34, textAlign: 'center'
          }}
        >
          {zoomPercent}%
        </span>
        <button
          onClick={onZoomIn}
          title="Zoom In (Ctrl+=)"
          style={{
            border: 'none', background: 'transparent', color: 'var(--text-muted)',
            cursor: 'pointer', fontSize: 12, padding: '0 4px',
          }}
        >
          +
        </button>
      </div>

      <div style={{ width: 1, height: 14, background: 'var(--border-subtle)' }} />

      {/* Brand & Version Tag (Moved from Top Header to Bottom Bar per User Requirement) */}
      <div
        className="status-item"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          fontSize: 10.5,
          color: 'var(--text-secondary)',
          padding: '0 6px',
          fontWeight: 600,
        }}
      >
        {isPrivateDen ? (
          <Eye size={12} style={{ color: 'var(--accent-primary)' }} />
        ) : (
          <img
            src={logoImg}
            alt=""
            style={{ width: 12, height: 12, objectFit: 'contain' }}
            onError={e => e.currentTarget.style.display = 'none'}
          />
        )}
        <span>{isPrivateDen ? 'NeXusWeb v10.5.5 • Private Den' : 'NeXusWeb v10.5.5'}</span>
      </div>

      <div style={{ width: 1, height: 14, background: 'var(--border-subtle)' }} />

      {/* Keyboard shortcuts hint */}
      <button
        id="status-shortcuts-btn"
        onClick={onShortcutsHelp}
        style={{
          border: 'none', background: 'transparent', color: 'var(--text-muted)',
          cursor: 'pointer', fontSize: 11, padding: '0 4px',
          transition: 'color var(--t-fast)', display: 'flex', alignItems: 'center', gap: 4,
        }}
        onMouseEnter={e => e.currentTarget.style.color = 'var(--accent-primary)'}
        onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
        title="Keyboard Shortcuts (F1)"
      >
        <Keyboard size={12} />
        <span>F1</span>
      </button>

      <div style={{ width: 1, height: 14, background: 'var(--border-subtle)' }} />

      {/* 🔽 Hide Status Bar Button */}
      <button
        id="status-hide-btn"
        onClick={onToggleStatusBar}
        style={{
          border: 'none',
          background: 'transparent',
          color: 'var(--text-muted)',
          cursor: 'pointer',
          padding: '0 4px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'color var(--t-fast)',
        }}
        onMouseEnter={e => e.currentTarget.style.color = 'var(--accent-primary)'}
        onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
        title="Hide Bottom Status Bar (Ctrl+/)"
      >
        <ChevronDown size={13} />
      </button>
    </div>
  )
}
