import React, { useState, useEffect } from 'react'
import { Folder, Globe, Star, Trash2 } from 'lucide-react'

export default function BookmarksBar({ onNavigate, onOpenNewTab, onOpenBookmarksPanel }) {
  const [userBookmarks, setUserBookmarks] = useState([])

  const loadBookmarks = async () => {
    try {
      const bms = await window.nexus?.bookmarks?.get?.()
      setUserBookmarks(bms || [])
    } catch (e) {}
  }

  useEffect(() => {
    loadBookmarks()
  }, [])

  const handleRemoveBookmark = async (e, id) => {
    e.stopPropagation()
    try {
      const updated = await window.nexus?.bookmarks?.remove?.(id)
      setUserBookmarks(updated || [])
    } catch (err) {}
  }

  return (
    <div className="bookmarks-bar-row">
      {userBookmarks.length === 0 ? (
        <div style={{ fontSize: 11, color: 'var(--text-muted)', padding: '0 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
          <Star size={11} style={{ color: 'var(--accent-primary)', opacity: 0.7 }} />
          <span>No bookmarks saved. Press Ctrl+D to bookmark pages.</span>
        </div>
      ) : (
        userBookmarks.slice(0, 24).map(bm => (
          <div
            key={bm.id}
            className="bookmark-quick-item"
            onClick={() => onNavigate(bm.url)}
            onContextMenu={(e) => {
              e.preventDefault()
              if (window.confirm(`Delete bookmark "${bm.title || bm.url}"?`)) {
                handleRemoveBookmark(e, bm.id)
              }
            }}
            title={`${bm.title}\n${bm.url}\n(Right-click to delete)`}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            {bm.favicon ? (
              <img src={bm.favicon} alt="" className="bookmark-favicon" onError={e => e.target.style.display = 'none'} />
            ) : (
              <Globe size={13} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
            )}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 140 }}>
              {bm.title || bm.url}
            </span>
          </div>
        ))
      )}

      {/* Right side 'Other favorites' folder */}
      <div
        className="other-favorites-btn"
        onClick={onOpenBookmarksPanel}
        title="Open Bookmarks Manager (Ctrl+B)"
        style={{ marginLeft: 'auto' }}
      >
        <Folder size={13} style={{ color: 'var(--yellow)' }} />
        <span>Bookmarks Manager</span>
      </div>
    </div>
  )
}
