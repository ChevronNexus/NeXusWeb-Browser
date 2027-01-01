import React, { useState, useEffect, useRef } from 'react'
import {
  Bookmark, Star, Trash2, Search, ExternalLink, Globe,
  X, MoreVertical, Plus, ChevronUp, ChevronDown, Copy, Check
} from 'lucide-react'

export default function BookmarksDropdown({
  isOpen = false,
  onClose,
  onNavigate,
  onNewTab,
  onToast,
  currentTab = null,
  anchorRef = null,
}) {
  const [bookmarks, setBookmarks] = useState([])
  const [search, setSearch] = useState('')
  const [isDropActive, setIsDropActive] = useState(false)
  const [showOptionsMenu, setShowOptionsMenu] = useState(false)
  const [copiedId, setCopiedId] = useState(null)
  const [isCollapsed, setIsCollapsed] = useState(false)
  const dropdownRef = useRef(null)

  const loadBookmarks = async () => {
    try {
      const list = await window.nexus?.bookmarks?.get?.()
      setBookmarks(list || [])
    } catch (e) {}
  }

  useEffect(() => {
    if (isOpen) loadBookmarks()
  }, [isOpen])

  // Close on outside click
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (
        isOpen &&
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target) &&
        (!anchorRef?.current || !anchorRef.current.contains(e.target))
      ) {
        onClose?.()
      }
    }
    window.addEventListener('mousedown', handleOutsideClick)
    return () => window.removeEventListener('mousedown', handleOutsideClick)
  }, [isOpen, onClose, anchorRef])

  // Drag over dropzone
  const handleDragOver = (e) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    if (!isDropActive) setIsDropActive(true)
  }

  const handleDragLeave = (e) => {
    e.preventDefault()
    setIsDropActive(false)
  }

  const handleDrop = async (e) => {
    e.preventDefault()
    setIsDropActive(false)

    try {
      let title = ''
      let url = ''
      let favicon = null

      const jsonData = e.dataTransfer.getData('application/json')
      if (jsonData) {
        const parsed = JSON.parse(jsonData)
        title = parsed.title || ''
        url = parsed.url || ''
        favicon = parsed.favicon || null
      }

      if (!url) {
        url = e.dataTransfer.getData('text/plain') || ''
      }

      if (url && url !== 'nexusweb://home') {
        const newBm = {
          id: 'bm_' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now()),
          title: title || url,
          url,
          favicon,
          createdAt: Date.now(),
        }

        const updated = await window.nexus?.bookmarks?.add?.(newBm)
        setBookmarks(updated || [...bookmarks, newBm])
        onToast?.('Bookmarked: ' + (title || url), 'success')
      } else {
        onToast?.('Cannot bookmark internal home page', 'info')
      }
    } catch (err) {
      console.error('Drop error:', err)
    }
  }

  const handleBookmarkCurrentTab = async () => {
    if (!currentTab || !currentTab.url || currentTab.url === 'nexusweb://home') {
      onToast?.('Current page cannot be bookmarked', 'info')
      return
    }

    const alreadyExists = bookmarks.some(b => b.url === currentTab.url)
    if (alreadyExists) {
      onToast?.('Page is already bookmarked', 'info')
      return
    }

    const newBm = {
      id: 'bm_' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now()),
      title: currentTab.title || currentTab.url,
      url: currentTab.url,
      favicon: currentTab.favicon || null,
      createdAt: Date.now(),
    }

    const updated = await window.nexus?.bookmarks?.add?.(newBm)
    setBookmarks(updated || [...bookmarks, newBm])
    onToast?.('Added to Bookmarks!', 'success')
  }

  const handleRemove = async (e, id, title) => {
    e.stopPropagation()
    try {
      const updated = await window.nexus?.bookmarks?.remove?.(id)
      setBookmarks(updated || bookmarks.filter(b => b.id !== id))
      onToast?.('Removed bookmark', 'info')
    } catch (err) {}
  }

  const handleCopyUrl = (e, id, url) => {
    e.stopPropagation()
    navigator.clipboard?.writeText?.(url)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 1500)
    onToast?.('Copied URL to clipboard', 'info')
  }

  const handleClearAll = async () => {
    setShowOptionsMenu(false)
    if (window.confirm('Delete all saved bookmarks?')) {
      for (const b of bookmarks) {
        await window.nexus?.bookmarks?.remove?.(b.id)
      }
      setBookmarks([])
      onToast?.('All bookmarks deleted', 'info')
    }
  }

  const filtered = search
    ? bookmarks.filter(b =>
        b.title?.toLowerCase().includes(search.toLowerCase()) ||
        b.url?.toLowerCase().includes(search.toLowerCase())
      )
    : bookmarks

  if (!isOpen) return null

  return (
    <div
      ref={dropdownRef}
      id="bookmarks-small-dropdown"
      className="glass-card shadow-2xl"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={{
        position: 'absolute',
        top: 'calc(100% + 6px)',
        left: 0,
        width: 300,
        maxHeight: isCollapsed ? 42 : 460,
        background: 'var(--bg-elevated)',
        backdropFilter: 'blur(24px) saturate(180%)',
        WebkitBackdropFilter: 'blur(24px) saturate(180%)',
        border: '1px solid var(--glass-border)',
        borderRadius: 'var(--radius-lg)',
        zIndex: 2000,
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 16px 40px rgba(0, 0, 0, 0.4)',
        transition: 'max-height 0.22s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease',
        overflow: 'hidden',
      }}
    >
      {/* ── 1. Dropdown Header with (⋮) Menu & (^) Collapse Button ── */}
      <div
        style={{
          height: 42,
          padding: '0 12px',
          borderBottom: isCollapsed ? 'none' : '1px solid var(--glass-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--glass-bg)',
          flexShrink: 0,
        }}
      >
        {/* Left: Star + Title + Count */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Star size={14} style={{ color: 'var(--yellow)', fill: 'var(--yellow)' }} />
          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
            Bookmarks
          </span>
          <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 10, background: 'var(--bg-hover)', color: 'var(--text-secondary)', fontWeight: 600 }}>
            {bookmarks.length}
          </span>
        </div>

        {/* Right: Actions Menu (⋮), Collapse (^), and Close (×) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 3, position: 'relative' }}>
          {/* Options Menu Button (⋮) */}
          <button
            onClick={() => setShowOptionsMenu(prev => !prev)}
            className="glass-btn"
            title="Bookmark Options"
            style={{ width: 24, height: 24, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <MoreVertical size={13} />
          </button>

          {/* Small Dropdown Collapse / Expand Toggle Button (^) */}
          <button
            onClick={() => setIsCollapsed(prev => !prev)}
            className="glass-btn"
            title={isCollapsed ? 'Expand Dropdown Menu' : 'Collapse Dropdown Menu (^)'}
            style={{ width: 24, height: 24, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            {isCollapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          </button>

          {/* Close Button (×) */}
          <button
            onClick={onClose}
            className="glass-btn"
            title="Close Bookmarks"
            style={{ width: 24, height: 24, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={13} />
          </button>

          {/* Options Popover */}
          {showOptionsMenu && (
            <div
              className="glass-card shadow-xl"
              style={{
                position: 'absolute',
                right: 0,
                top: 28,
                zIndex: 1100,
                minWidth: 165,
                padding: '4px 0',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--glass-border)',
                borderRadius: 'var(--radius-md)',
                boxShadow: '0 10px 25px rgba(0,0,0,0.3)',
              }}
              onClick={() => setShowOptionsMenu(false)}
            >
              <div
                className="context-menu-item"
                onClick={handleBookmarkCurrentTab}
                style={{ padding: '6px 12px', fontSize: 11.5, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 7, color: 'var(--text-primary)' }}
              >
                <Plus size={13} />
                <span>Bookmark Current Tab</span>
              </div>
              <div style={{ height: 1, background: 'var(--glass-border)', margin: '3px 0' }} />
              <div
                className="context-menu-item"
                onClick={handleClearAll}
                style={{ padding: '6px 12px', fontSize: 11.5, cursor: 'pointer', color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 7 }}
              >
                <Trash2 size={13} />
                <span>Delete All Bookmarks</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {!isCollapsed && (
        <>
          {/* ── 2. Drag & Drop Zone ── */}
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            style={{
              margin: '8px 10px 4px 10px',
              padding: '7px 10px',
              borderRadius: 'var(--radius-md)',
              border: isDropActive ? '1.5px dashed var(--accent-primary)' : '1px dashed var(--glass-border)',
              background: isDropActive ? 'rgba(0, 212, 255, 0.15)' : 'var(--bg-hover)',
              textAlign: 'center',
              transition: 'all 0.18s ease',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              flexShrink: 0,
            }}
          >
            <Plus size={12} style={{ color: isDropActive ? 'var(--accent-primary)' : 'var(--text-secondary)' }} />
            <span style={{ fontSize: 10.5, fontWeight: 600, color: isDropActive ? 'var(--accent-primary)' : 'var(--text-secondary)' }}>
              {isDropActive ? 'Drop tab here to bookmark!' : 'Drag Tab Here to Bookmark'}
            </span>
          </div>

          {/* ── 3. Quick Search Box ── */}
          <div style={{ padding: '4px 10px 6px 10px', flexShrink: 0 }}>
            <div style={{ position: 'relative' }}>
              <Search size={12} color="var(--text-muted)" style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search bookmarks…"
                style={{
                  width: '100%',
                  padding: '5px 8px 5px 24px',
                  background: 'var(--bg-base)',
                  border: '1px solid var(--glass-border)',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-sans)',
                  fontSize: 11,
                  outline: 'none',
                }}
              />
            </div>
          </div>

          {/* ── 4. Scrollable Bookmarks List (High Contrast Text) ── */}
          <div
            style={{
              flex: 1,
              maxHeight: 240,
              overflowY: 'auto',
              padding: '2px 10px 8px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            {filtered.length === 0 ? (
              <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 11, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                <Star size={18} style={{ color: 'var(--text-muted)', opacity: 0.7 }} />
                <div style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {search ? 'No bookmarks found' : 'No Bookmarks Saved'}
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', maxWidth: 200 }}>
                  Click below to bookmark the active tab.
                </div>
              </div>
            ) : (
              filtered.map(bm => (
                <div
                  key={bm.id}
                  onClick={() => {
                    onNavigate?.(bm.url)
                    onClose?.()
                  }}
                  className="glass-card glass-card-interactive bookmark-item-row"
                  style={{
                    padding: '6px 8px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--glass-border)',
                    transition: 'all 0.15s ease',
                  }}
                  title={bm.title + '\n' + bm.url}
                >
                  {/* Favicon & Title/URL */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
                    {bm.favicon ? (
                      <img
                        src={bm.favicon}
                        alt=""
                        style={{ width: 13, height: 13, borderRadius: 2, flexShrink: 0 }}
                        onError={e => e.target.style.display = 'none'}
                      />
                    ) : (
                      <Globe size={12} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
                    )}

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {bm.title || bm.url}
                      </div>
                      <div style={{ fontSize: 9.5, color: 'var(--text-secondary)', opacity: 0.85, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {bm.url}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div
                    className="bookmark-item-actions"
                    style={{ display: 'flex', alignItems: 'center', gap: 2 }}
                    onClick={e => e.stopPropagation()}
                  >
                    <button
                      onClick={() => {
                        onNewTab?.(bm.url)
                        onClose?.()
                      }}
                      className="glass-btn"
                      title="Open in New Tab"
                      style={{ width: 20, height: 20, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <ExternalLink size={10} />
                    </button>

                    <button
                      onClick={(e) => handleCopyUrl(e, bm.id, bm.url)}
                      className="glass-btn"
                      title="Copy URL"
                      style={{ width: 20, height: 20, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      {copiedId === bm.id ? <Check size={10} color="var(--green)" /> : <Copy size={10} />}
                    </button>

                    <button
                      onClick={(e) => handleRemove(e, bm.id, bm.title)}
                      className="glass-btn"
                      title="Delete Bookmark"
                      style={{ width: 20, height: 20, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--red)' }}
                    >
                      <Trash2 size={10} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* ── 5. Bottom "+ Bookmark Active Tab" Action & (^) Collapse Button ── */}
          <div
            style={{
              padding: '6px 10px',
              borderTop: '1px solid var(--glass-border)',
              background: 'var(--glass-bg)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
              flexShrink: 0,
            }}
          >
            <button
              onClick={handleBookmarkCurrentTab}
              className="glass-btn"
              style={{
                flex: 1,
                padding: '5px 0',
                fontSize: 11,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                color: 'var(--text-primary)',
                background: 'var(--bg-hover)',
              }}
            >
              <Star size={12} style={{ color: 'var(--yellow)', fill: 'var(--yellow)' }} />
              <span>Bookmark Active Tab</span>
            </button>

            {/* Small Dropdown (^) Floating Button (Screenshot 2) */}
            <button
              onClick={() => setIsCollapsed(true)}
              className="glass-btn"
              title="Collapse Menu (^)"
              style={{ width: 26, height: 26, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
            >
              <ChevronUp size={13} />
            </button>
          </div>
        </>
      )}
    </div>
  )
}
