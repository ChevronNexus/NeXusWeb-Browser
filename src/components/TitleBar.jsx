import React, { useState, useEffect } from 'react'
import logoImg from '../assets/logo.png'
import { Minus, Square, X, Sun, Moon, Copy, Eye, Shield, RefreshCw } from 'lucide-react'

export default function TitleBar({ mode, isPrivateDen = false, currentTheme = 'dark', onToggleTheme, onOpenSync }) {
  const [isMaximized, setIsMaximized] = useState(false)
  const [syncState, setSyncState] = useState({ signedIn: false, syncing: false })

  useEffect(() => {
    const handleWindowState = (state) => {
      setIsMaximized(state === 'maximized')
    }
    window.nexus?.onWindowStateChange?.(handleWindowState)

    // Load initial sync state
    window.nexus?.sync?.getStatus?.().then(st => {
      if (st) setSyncState(prev => ({ ...prev, signedIn: !!st.signedIn }))
    }).catch(() => {})

    const unsub = window.nexus?.sync?.onUpdate?.((d) => {
      if (d.status === 'syncing') setSyncState(prev => ({ ...prev, syncing: true }))
      else if (d.status === 'connected' || d.status === 'synced') setSyncState({ signedIn: true, syncing: false })
      else if (d.status === 'logged_out') setSyncState({ signedIn: false, syncing: false })
    })

    return () => unsub?.()
  }, [])

  const handleMinimize = () => window.nexus?.minimize()
  const handleMaximize = () => {
    window.nexus?.maximize()
    setIsMaximized(prev => !prev)
  }
  const handleClose = () => window.nexus?.close()

  return (
    <div
      className="title-bar"
      style={{
        height: 28,
        background: 'var(--glass-bg)',
        backdropFilter: 'var(--glass-blur)',
        WebkitBackdropFilter: 'var(--glass-blur)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 0 0 10px',
        borderBottom: '1px solid var(--glass-border)',
        userSelect: 'none',
        WebkitAppRegion: 'drag',
        boxShadow: '0 1px 0 var(--glass-specular)',
      }}
    >
      {/* Left: Clean Brand Logo & Title */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, WebkitAppRegion: 'no-drag' }}>
        <div
          style={{
            width: 20,
            height: 20,
            borderRadius: 'var(--radius-xs)',
            background: 'var(--bg-hover)',
            border: '1px solid var(--glass-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isPrivateDen ? (
            <Eye size={12} color="var(--accent-primary)" />
          ) : (
            <img
              src={logoImg}
              alt=""
              style={{ width: 14, height: 14, objectFit: 'contain' }}
              onError={(e) => { e.currentTarget.style.display = 'none' }}
            />
          )}
        </div>

        <span style={{
          fontWeight: 700,
          fontSize: 12,
          letterSpacing: '-0.01em',
          color: 'var(--text-primary)',
        }}>
          {isPrivateDen ? 'NeXusWeb · Private Den' : 'NeXusWeb'}
        </span>
      </div>

      {/* Spacer (Draggable window area) */}
      <div style={{ flex: 1, height: '100%', WebkitAppRegion: 'drag' }} />

      {/* Right: Theme Switcher & Windows-Style Window Controls */}
      <div style={{ display: 'flex', alignItems: 'center', height: '100%', WebkitAppRegion: 'no-drag' }}>

        {/* Theme Switcher */}
        {onToggleTheme && (
          <button
            onClick={onToggleTheme}
            style={{
              width: 28,
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'transparent',
              border: 'none',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              transition: 'background 0.12s ease, color 0.12s ease',
            }}
            title={`Switch to ${currentTheme === 'light' ? 'Dark' : 'Light'} Mode`}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-hover)'; e.currentTarget.style.color = 'var(--text-primary)' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-secondary)' }}
          >
            {currentTheme === 'light' ? <Moon size={13} /> : <Sun size={13} />}
          </button>
        )}

        {/* Window Controls (Minimize, Maximize, Close) */}
        <button
          onClick={handleMinimize}
          className="titlebar-win-btn"
          style={{
            width: 44,
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'transparent',
            border: 'none',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            transition: 'background 0.12s ease, color 0.12s ease',
          }}
          title="Minimize"
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-hover)'; e.currentTarget.style.color = 'var(--text-primary)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-secondary)' }}
        >
          <Minus size={13} />
        </button>

        <button
          onClick={handleMaximize}
          className="titlebar-win-btn"
          style={{
            width: 44,
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'transparent',
            border: 'none',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            transition: 'background 0.12s ease, color 0.12s ease',
          }}
          title={isMaximized ? 'Restore Down' : 'Maximize'}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-hover)'; e.currentTarget.style.color = 'var(--text-primary)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-secondary)' }}
        >
          {isMaximized ? <Copy size={11} /> : <Square size={11} />}
        </button>

        <button
          onClick={handleClose}
          className="titlebar-win-btn titlebar-close-btn"
          style={{
            width: 44,
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'transparent',
            border: 'none',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            transition: 'background 0.12s ease, color 0.12s ease',
          }}
          title="Close (Ctrl+W / Alt+F4)"
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239, 68, 68, 0.85)'; e.currentTarget.style.color = '#fff' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-secondary)' }}
        >
          <X size={13} />
        </button>
      </div>
    </div>
  )
}
