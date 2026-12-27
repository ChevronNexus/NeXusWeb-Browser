import React, { useEffect, useState, useCallback } from 'react'
import { PanelShell } from './PanelShell'
import { Bookmark, Trash2, Search, ExternalLink, Globe } from 'lucide-react'

export default function BookmarksPanel({ onClose, onNavigate, onToast }) {
  const [bookmarks, setBookmarks] = useState([])
  const [search, setSearch] = useState('')

  const loadBookmarks = async () => {
    try {
      const list = await window.nexus?.bookmarks?.get?.()
      setBookmarks(list || [])
    } catch (e) {}
  }

  useEffect(() => {
    loadBookmarks()
  }, [])

  const filtered = search
    ? bookmarks.filter(b =>
        b.title?.toLowerCase().includes(search.toLowerCase()) ||
        b.url?.toLowerCase().includes(search.toLowerCase())
      )
    : bookmarks

  const handleRemove = useCallback(async (e, id) => {
    e.stopPropagation()
    const updated = await window.nexus?.bookmarks?.remove?.(id)
    setBookmarks(updated || [])
    onToast?.('Bookmark removed', 'info')
  }, [onToast])

  const handleClearAll = async () => {
    if (window.confirm('Delete all saved bookmarks?')) {
      for (const b of bookmarks) {
        await window.nexus?.bookmarks?.remove?.(b.id)
      }
      setBookmarks([])
      onToast?.('All bookmarks deleted', 'info')
    }
  }

  return (
    <PanelShell
      id="panel-bookmarks"
      title="Bookmarks Manager"
      icon={<Bookmark size={16} style={{ color: 'var(--accent-primary)' }} />}
      onClose={onClose}
    >
      {/* Search Bar & Clear All */}
      <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', gap: 8, alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search size={12} color="var(--text-muted)" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
          <input
            id="bookmark-search"
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search bookmarks…"
            style={{
              width: '100%',
              padding: '6px 10px 6px 28px',
              background: 'var(--bg-base)',
              border: '1px solid var(--border-dim)',
              borderRadius: 'var(--radius-md)',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-sans)',
              fontSize: 12,
              outline: 'none',
            }}
            autoFocus
          />
        </div>

        {bookmarks.length > 0 && (
          <button
            onClick={handleClearAll}
            className="glass-btn"
            style={{ padding: '6px 10px', fontSize: 11, color: 'var(--red)', flexShrink: 0 }}
            title="Delete all bookmarks"
          >
            <Trash2 size={12} />
            <span>Clear</span>
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <div style={{
            width: 44, height: 44, borderRadius: '50%',
            background: 'var(--bg-hover)', border: '1px solid var(--border-subtle)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent-primary)'
          }}>
            <Bookmark size={20} />
          </div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginTop: 4 }}>
            {search ? 'No bookmarks found' : 'No Bookmarks Saved'}
          </div>
          <div style={{ maxWidth: 220, lineHeight: 1.4 }}>
            {search ? 'Try a different search keyword.' : 'Press Ctrl+D or click the Star icon on the address bar to bookmark any page.'}
          </div>
        </div>
      ) : (
        <div style={{ padding: '6px 0', overflowY: 'auto' }}>
          {filtered.map(b => (
            <div
              key={b.id}
              id={`bookmark-item-${b.id}`}
              onClick={() => { onNavigate(b.url); onClose() }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '9px 14px',
                cursor: 'pointer',
                transition: 'background var(--t-fast)',
                borderBottom: '1px solid var(--border-subtle)',
              }}
              onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
              onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            >
              {b.favicon ? (
                <img src={b.favicon} width={15} height={15} style={{ flexShrink: 0, objectFit: 'contain' }} alt="" onError={e => e.target.style.display = 'none'} />
              ) : (
                <Globe size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
              )}
              
              <div style={{ flex: 1, overflow: 'hidden' }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {b.title || b.url}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'var(--font-mono)' }}>
                  {b.url}
                </div>
              </div>

              {/* Remove Bookmark Button */}
              <button
                id={`bookmark-remove-${b.id}`}
                onClick={(e) => handleRemove(e, b.id)}
                title="Delete this bookmark"
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '5px',
                  borderRadius: 'var(--radius-xs)',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all var(--t-fast)',
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.color = '#ef4444'
                  e.currentTarget.style.background = 'rgba(239, 68, 68, 0.15)'
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.color = 'var(--text-muted)'
                  e.currentTarget.style.background = 'transparent'
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </PanelShell>
  )
}
