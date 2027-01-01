import React, { useState, useRef, useEffect } from 'react'
import {
  Volume2, VolumeX, Copy, X, Plus, Globe, Eye,
  Minus, Square, Sun, Moon, Sparkles, Star
} from 'lucide-react'

function Favicon({ favicon, loading, isPrivateDen }) {
  if (loading) {
    return (
      <span
        style={{
          width: 12,
          height: 12,
          border: '1.5px solid var(--border-subtle)',
          borderTopColor: 'var(--text-primary)',
          borderRadius: '50%',
          animation: 'spin-anim 0.7s linear infinite',
          display: 'inline-block',
          flexShrink: 0,
        }}
      />
    )
  }
  if (favicon) {
    return (
      <img
        src={favicon}
        alt=""
        style={{ width: 13, height: 13, borderRadius: 2, flexShrink: 0 }}
        onError={e => e.target.style.display = 'none'}
      />
    )
  }
  return (
    <span style={{ display: 'flex', alignItems: 'center', color: 'var(--text-secondary)', flexShrink: 0 }}>
      {isPrivateDen ? <Eye size={12} style={{ color: 'var(--accent-primary)' }} /> : <Globe size={12} />}
    </span>
  )
}

export default function UnifiedHeader({
  tabs = [],
  activeTabId,
  onNewTab,
  onCloseTab,
  onCloseOtherTabs,
  onCloseTabsToRight,
  onSwitchTab,
  onReorderTabs,
  onToggleMuteTab,
  isPrivateDen = false,
  currentTheme = 'dark',
  onToggleTheme,
  onOpenSync,
  onBookmarkTab,
}) {
  const [draggedTabId, setDraggedTabId] = useState(null)
  const [dragOverTabId, setDragOverTabId] = useState(null)
  const [contextMenu, setContextMenu] = useState(null)
  const [isMaximized, setIsMaximized] = useState(false)
  const tabsContainerRef = useRef(null)

  useEffect(() => {
    const handleWindowState = (state) => {
      if (typeof state === 'object' && state !== null) {
        setIsMaximized(!!state.isMaximized)
      } else {
        setIsMaximized(state === 'maximized')
      }
    }
    const unsub = window.nexus?.window?.onStateChange
      ? window.nexus.window.onStateChange(handleWindowState)
      : window.nexus?.onWindowStateChange?.(handleWindowState)
    return () => unsub?.()
  }, [])

  // Auto-scroll active tab into view
  useEffect(() => {
    if (activeTabId && tabsContainerRef.current) {
      const activeEl = tabsContainerRef.current.querySelector('#unified-tab-' + activeTabId)
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
      }
    }
  }, [activeTabId, tabs.length])

  // Horizontal wheel scroll on tab bar
  const handleWheel = (e) => {
    if (tabsContainerRef.current) {
      tabsContainerRef.current.scrollLeft += e.deltaY * 0.7
    }
  }

  // Drag-and-drop tab reordering & export
  const handleDragStart = (e, tab) => {
    setDraggedTabId(tab.id)
    e.dataTransfer.effectAllowed = 'copyMove'
    e.dataTransfer.setData('text/plain', tab.url || 'nexusweb://home')
    e.dataTransfer.setData('application/json', JSON.stringify({
      id: tab.id,
      title: tab.title || 'New Tab',
      url: tab.url || 'nexusweb://home',
      favicon: tab.favicon,
    }))
  }

  const handleDragOver = (e, tabId) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (tabId !== draggedTabId && tabId !== dragOverTabId) {
      setDragOverTabId(tabId)
    }
  }

  const handleDrop = (e, targetTabId) => {
    e.preventDefault()
    if (draggedTabId && targetTabId && draggedTabId !== targetTabId && onReorderTabs) {
      onReorderTabs(draggedTabId, targetTabId)
    }
    setDraggedTabId(null)
    setDragOverTabId(null)
  }

  const handleDragEnd = () => {
    setDraggedTabId(null)
    setDragOverTabId(null)
  }

  const handleContextMenu = (e, tab) => {
    e.preventDefault()
    e.stopPropagation()
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      tab,
    })
  }

  const handleMinimize = () => window.nexus?.window?.minimize ? window.nexus.window.minimize() : window.nexus?.minimize?.()
  const handleMaximize = () => {
    if (window.nexus?.window?.maximize) {
      window.nexus.window.maximize()
    } else {
      window.nexus?.maximize?.()
    }
    setIsMaximized(prev => !prev)
  }
  const handleClose = () => window.nexus?.window?.close ? window.nexus.window.close() : window.nexus?.close?.()

  return (
    <div
      className="unified-top-header"
      style={{
        height: 38,
        background: 'var(--bg-base)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 0 0 4px',
        borderBottom: '1px solid var(--glass-border)',
        userSelect: 'none',
        position: 'relative',
        zIndex: 50,
      }}
    >
      {/* ── 1. Top Tabs List & New Tab (+) Button ── */}
      <div
        ref={tabsContainerRef}
        onWheel={handleWheel}
        className="unified-tabs-track"
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          height: '100%',
          flex: '1 1 auto',
          minWidth: 0,
          overflowX: 'auto',
          overflowY: 'hidden',
          scrollbarWidth: 'none',
          WebkitAppRegion: 'no-drag',
          paddingRight: 6,
        }}
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId
          const isDragging = tab.id === draggedTabId
          const isOver = tab.id === dragOverTabId

          return (
            <div
              key={tab.id}
              id={'unified-tab-' + tab.id}
              draggable
              onDragStart={(e) => handleDragStart(e, tab)}
              onDragOver={(e) => handleDragOver(e, tab.id)}
              onDrop={(e) => handleDrop(e, tab.id)}
              onDragEnd={handleDragEnd}
              onClick={() => onSwitchTab?.(tab.id)}
              onContextMenu={(e) => handleContextMenu(e, tab)}
              className={'unified-tab-item ' + (isActive ? 'active ' : '') + (isOver ? 'drag-over' : '')}
              title={(tab.title || (isPrivateDen ? 'Private Den' : 'New Tab')) + '\n' + (tab.url || '')}
              style={{
                height: 32,
                minWidth: 120,
                maxWidth: 220,
                flex: '1 1 auto',
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                padding: '0 8px 0 10px',
                borderRadius: '8px 8px 0 0',
                fontSize: 11.5,
                fontWeight: isActive ? 600 : 500,
                color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                background: isActive ? 'var(--bg-base)' : 'transparent',
                borderTop: isActive ? '1.5px solid var(--accent-primary)' : '1px solid transparent',
                borderLeft: isActive ? '1px solid var(--glass-border)' : '1px solid transparent',
                borderRight: isActive ? '1px solid var(--glass-border)' : '1px solid transparent',
                cursor: 'pointer',
                opacity: isDragging ? 0.4 : 1,
                transition: 'background 0.15s ease, color 0.15s ease, border-color 0.15s ease',
                position: 'relative',
              }}
            >
              {/* Tab Favicon / Loading spinner */}
              <Favicon favicon={tab.favicon} loading={tab.loading} isPrivateDen={isPrivateDen} />

              {/* Tab Title */}
              <span
                style={{
                  flex: 1,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {tab.title || (isPrivateDen ? 'Private Den' : 'New Tab')}
              </span>

              {/* Audio Indicator with Direct Mute/Unmute Toggle */}
              {(tab.isPlayingAudio || tab.isMuted) && (
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    onToggleMuteTab?.(tab.id)
                  }}
                  className="tab-audio-btn"
                  title={tab.isMuted ? "Audio Muted (Click to Unmute)" : "Audio Playing (Click to Mute)"}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: tab.isMuted ? 'var(--red)' : 'var(--accent-primary)',
                    cursor: 'pointer',
                    padding: 2,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  {tab.isMuted ? (
                    <VolumeX size={12} />
                  ) : (
                    <Volume2 size={12} style={{ filter: 'drop-shadow(0 0 4px rgba(0, 212, 255, 0.6))' }} />
                  )}
                </button>
              )}

              {/* Tab Close Button (X) */}
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onCloseTab?.(tab.id)
                }}
                className="tab-close-btn"
                title="Close Tab (Ctrl+W)"
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 4,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 0,
                  transition: 'background 0.12s ease, color 0.12s ease',
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.background = 'rgba(239, 68, 68, 0.15)'
                  e.currentTarget.style.color = '#ef4444'
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.background = 'transparent'
                  e.currentTarget.style.color = 'var(--text-muted)'
                }}
              >
                <X size={11} />
              </button>
            </div>
          )
        })}

        {/* New Tab Button (+) */}
        <button
          onClick={() => onNewTab?.()}
          className="unified-new-tab-btn"
          title="New Tab (Ctrl+T)"
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            border: 'none',
            background: 'transparent',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 4px 2px 4px',
            flexShrink: 0,
            transition: 'background 0.15s ease, color 0.15s ease',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.background = 'var(--bg-hover)'
            e.currentTarget.style.color = 'var(--accent-primary)'
          }}
          onMouseLeave={e => {
            e.currentTarget.style.background = 'transparent'
            e.currentTarget.style.color = 'var(--text-secondary)'
          }}
        >
          <Plus size={14} />
        </button>
      </div>

      {/* ── 2. Draggable Window Spacer (Center-Right) ── */}
      <div
        style={{
          flex: '1 1 20px',
          height: '100%',
          WebkitAppRegion: 'drag',
          cursor: 'default',
        }}
      />

      {/* ── 3. Right: Theme Shifter & Window Controls ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          height: '100%',
          WebkitAppRegion: 'no-drag',
          flexShrink: 0,
        }}
      >
        {/* Animated Light/Dark Mode Switcher */}
        {onToggleTheme && (
          <button
            onClick={onToggleTheme}
            id="theme-switcher-btn"
            className="theme-switcher-animated-btn"
            style={{
              width: 32,
              height: '100%',
              border: 'none',
              background: 'transparent',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 0,
              transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
            }}
            title={currentTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            onMouseEnter={e => {
              e.currentTarget.style.background = 'var(--bg-hover)'
              e.currentTarget.style.color = 'var(--accent-primary)'
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = 'transparent'
              e.currentTarget.style.color = 'var(--text-secondary)'
            }}
          >
            <div className="theme-icon-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'transform 0.4s ease' }}>
              {currentTheme === 'dark' ? (
                <Moon size={13} style={{ color: '#38bdf8' }} />
              ) : (
                <Sun size={14} style={{ color: '#f59e0b' }} />
              )}
            </div>
          </button>
        )}

        {/* Minimize Button [—] */}
        <button
          onClick={handleMinimize}
          className="window-ctrl-btn"
          title="Minimize"
          style={{
            width: 44,
            height: '100%',
            border: 'none',
            background: 'transparent',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 0,
            transition: 'background 0.12s ease, color 0.12s ease',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.background = 'var(--bg-hover)'
            e.currentTarget.style.color = 'var(--text-primary)'
          }}
          onMouseLeave={e => {
            e.currentTarget.style.background = 'transparent'
            e.currentTarget.style.color = 'var(--text-secondary)'
          }}
        >
          <Minus size={13} />
        </button>

        {/* Maximize / Restore Button [▢] */}
        <button
          onClick={handleMaximize}
          className="window-ctrl-btn"
          title={isMaximized ? 'Restore' : 'Maximize'}
          style={{
            width: 44,
            height: '100%',
            border: 'none',
            background: 'transparent',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 0,
            transition: 'background 0.12s ease, color 0.12s ease',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.background = 'var(--bg-hover)'
            e.currentTarget.style.color = 'var(--text-primary)'
          }}
          onMouseLeave={e => {
            e.currentTarget.style.background = 'transparent'
            e.currentTarget.style.color = 'var(--text-secondary)'
          }}
        >
          {isMaximized ? <Square size={11} style={{ transform: 'scale(0.9)' }} /> : <Square size={12} />}
        </button>

        {/* Close Button [✕] */}
        <button
          onClick={handleClose}
          className="window-ctrl-btn close-btn"
          title="Close"
          style={{
            width: 46,
            height: '100%',
            border: 'none',
            background: 'transparent',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 0,
            transition: 'background 0.12s ease, color 0.12s ease',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.background = '#ef4444'
            e.currentTarget.style.color = '#ffffff'
          }}
          onMouseLeave={e => {
            e.currentTarget.style.background = 'transparent'
            e.currentTarget.style.color = 'var(--text-secondary)'
          }}
        >
          <X size={14} />
        </button>
      </div>
    </div>
  )
}
