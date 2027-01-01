import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  Bookmark, Star, Trash2, Search, ExternalLink, Globe,
  X, MoreVertical, Plus, Folder, FolderPlus, ArrowUpRight, Copy, Check
} from 'lucide-react'

export default function RightBookmarksDrawer({
  isOpen = false,
  onClose,
  onNavigate,
  onNewTab,
  onToast,
  currentTab = null,
}) {
  const [bookmarks, setBookmarks] = useState([])
  const [search, setSearch] = useState('')
  const [isDropActive, setIsDropActive] = useState(false)
  const [showOptionsMenu, setShowOptionsMenu] = useState(false)
  const [copiedId, setCopiedId] = useState(null)
  const drawerRef = useRef(null)

  const loadBookmarks = async () => {
    try {
      const list = await window.nexus?.bookmarks?.get?.()
      setBookmarks(list || [])
    } catch (e) {}
  }

  useEffect(() => {
    loadBookmarks()
  }, [isOpen])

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

  useEffect(() => {
    if (!isOpen) return
    window.nexus?.setDrawerWidth?.(320)
    return () => window.nexus?.setDrawerWidth?.(0)
  }, [isOpen])

  if (!isOpen) return null

  return (
    <div
      ref={drawerRef}
      className="right-bookmarks-drawer shadow-2xl"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        width: 320,
        background: 'var(--bg-base)',
        borderLeft: '1px solid var(--glass-border)',
        zIndex: 90,
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '-8px 0 32px rgba(0, 0, 0, 0.28)',
        animation: 'slide-in-right 0.22s cubic-bezier(0.16, 1, 0.3, 1) forwards',
      }}
    >
      {/* ── 1. Top Drawer Header (Screenshot 1) ── */}
      <div
        style={{
          height: 42,
          padding: '0 12px',
          borderBottom: '1px solid var(--glass-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--glass-bg)',
          flexShrink: 0,
        }}
      >
        {/* Left: Bookmarks Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Star size={15} style={{ color: 'var(--accent-primary)' }} />
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
            Bookmarks
          </span>
          <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 10, background: 'var(--bg-hover)', color: 'var(--text-muted)', fontWeight: 600 }}>
            {bookmarks.length}
          </span>
        </div>

        {/* Right: Options Menu (⋮) & Close Button (×) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, position: 'relative' }}>
          {/* Options Menu Button (⋮) */}
          <button
            onClick={() => setShowOptionsMenu(prev => !prev)}
            className="glass-btn"
            title="Bookmark Options"
            style={{ width: 28, height: 28, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <MoreVertical size={14} />
          </button>

          {/* Close Button (×) */}
          <button
            onClick={onClose}
            className="glass-btn"
            title="Close Bookmarks (Esc / Ctrl+B)"
            style={{ width: 28, height: 28, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={14} />
          </button>

          {/* Dropdown Menu (⋮) */}
          {showOptionsMenu && (
            <div
              className="glass-card shadow-xl"
              style={{
                position: 'absolute',
                right: 0,
                top: 34,
                zIndex: 100,
                minWidth: 160,
                padding: '4px 0',
                background: 'var(--bg-card)',
                border: '1px solid var(--glass-border)',
                borderRadius: 'var(--radius-md)',
              }}
              onClick={() => setShowOptionsMenu(false)}
            >
              <div
                className="context-menu-item"
                onClick={handleBookmarkCurrentTab}
                style={{ padding: '7px 12px', fontSize: 11.5, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 7 }}
              >
                <Plus size={13} />
                <span>Bookmark Current Tab</span>
              </div>
              <div style={{ height: 1, background: 'var(--glass-border)', margin: '4px 0' }} />
              <div
                className="context-menu-item"
                onClick={handleClearAll}
                style={{ padding: '7px 12px', fontSize: 11.5, cursor: 'pointer', color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 7 }}
              >
                <Trash2 size={13} />
                <span>Delete All Bookmarks</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── 2. Drag & Drop Target Area ── */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        style={{
          margin: '10px 12px 6px 12px',
          padding: '10px 12px',
          borderRadius: 'var(--radius-md)',
          border: isDropActive ? '1.5px dashed var(--accent-primary)' : '1px dashed var(--glass-border)',
          background: isDropActive ? 'rgba(0, 212, 255, 0.12)' : 'var(--bg-hover)',
          textAlign: 'center',
          transition: 'all 0.18s ease',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 4,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: isDropActive ? 'var(--accent-primary)' : 'var(--text-secondary)' }}>
          <Plus size={13} />
          <span style={{ fontSize: 11, fontWeight: 600 }}>
            {isDropActive ? 'Release to Save Bookmark!' : 'Drag Tabs Here to Bookmark'}
          </span>
        </div>
        <div style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>
          Drag any open tab into this panel to save it
        </div>
      </div>

      {/* ── 3. Search Bar ── */}
      <div style={{ padding: '6px 12px', flexShrink: 0 }}>
        <div style={{ position: 'relative' }}>
          <Search size={12} color="var(--text-muted)" style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)' }} />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search bookmarks…"
            style={{
              width: '100%',
              padding: '6px 10px 6px 26px',
              background: 'var(--bg-base)',
              border: '1px solid var(--glass-border)',
              borderRadius: 'var(--radius-md)',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-sans)',
              fontSize: 11.5,
              outline: 'none',
            }}
          />
        </div>
      </div>

      {/* ── 4. Bookmarks List ── */}
      <div
        className="bookmarks-scroll-list"
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '4px 12px 12px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}
      >
        {filtered.length === 0 ? (
          <div style={{ padding: '36px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 11.5, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <div style={{
              width: 38, height: 38, borderRadius: '50%',
              background: 'var(--bg-hover)', border: '1px solid var(--glass-border)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent-primary)'
            }}>
              <Star size={16} />
            </div>
            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              {search ? 'No matches found' : 'No Bookmarks Yet'}
            </div>
            <div style={{ fontSize: 10.5, maxWidth: 180 }}>
              {search ? 'Try another search keyword.' : 'Click "+ Bookmark Current Tab" or drag any tab here.'}
            </div>
          </div>
        ) : (
          filtered.map(bm => (
            <div
              key={bm.id}
              onClick={() => onNavigate?.(bm.url)}
              className="glass-card glass-card-interactive bookmark-item-row"
              style={{
                padding: '8px 10px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                borderRadius: 'var(--radius-md)',
                transition: 'all 0.15s ease',
              }}
              title={bm.title + '\n' + bm.url}
            >
              {/* Favicon & Title/URL */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                {bm.favicon ? (
                  <img
                    src={bm.favicon}
                    alt=""
                    style={{ width: 14, height: 14, borderRadius: 2, flexShrink: 0 }}
                    onError={e => e.target.style.display = 'none'}
                  />
                ) : (
                  <Globe size={13} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
                )}

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {bm.title || bm.url}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {bm.url}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div
                className="bookmark-item-actions"
                style={{ display: 'flex', alignItems: 'center', gap: 3 }}
                onClick={e => e.stopPropagation()}
              >
                {/* Open in New Tab */}
                <button
                  onClick={() => onNewTab?.(bm.url)}
                  className="glass-btn"
                  title="Open in New Tab"
                  style={{ width: 22, height: 22, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <ArrowUpRight size={11} />
                </button>

                {/* Copy URL */}
                <button
                  onClick={(e) => handleCopyUrl(e, bm.id, bm.url)}
                  className="glass-btn"
                  title="Copy URL"
                  style={{ width: 22, height: 22, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  {copiedId === bm.id ? <Check size={11} color="var(--green)" /> : <Copy size={11} />}
                </button>

                {/* Delete */}
                <button
                  onClick={(e) => handleRemove(e, bm.id, bm.title)}
                  className="glass-btn"
                  title="Delete Bookmark"
                  style={{ width: 22, height: 22, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--red)' }}
                >
                  <Trash2 size={11} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* ── 5. Bottom Quick Action Button ── */}
      <div style={{ padding: '8px 12px', borderTop: '1px solid var(--glass-border)', background: 'var(--glass-bg)', flexShrink: 0 }}>
        <button
          onClick={handleBookmarkCurrentTab}
          className="glass-btn"
          style={{ width: '100%', padding: '7px 0', fontSize: 11.5, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, color: 'var(--accent-primary)' }}
        >
          <Star size={13} />
          <span>Bookmark Active Tab</span>
        </button>
      </div>
    </div>
  )
}
