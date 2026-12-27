import React, { useState, useEffect } from 'react'
import {
  Download, Server, HardDrive, Film, Tv, User, Globe,
  CheckCircle2, X, ArrowRight, Zap, Shield, Sparkles, Folder
} from 'lucide-react'

export default function DownloadTargetModal({
  downloadInfo = {
    filename: 'media_archive.mkv',
    url: 'https://cdn.example.com/media_archive.mkv',
    totalBytes: 0,
  },
  onClose,
  onStartLocalDownload,
  onStartServerDownload,
  onToast,
}) {
  const [targetMode, setTargetMode] = useState('local') // 'local' | 'server'
  const [destinationPortal, setDestinationPortal] = useState('account') // 'account' | 'ip' | 'movie' | 'tvshow'
  const [destinationFolder, setDestinationFolder] = useState('')
  const [targetUser, setTargetUser] = useState('house_admin')
  const [autoFetchServer, setAutoFetchServer] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // ESC to close
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const formatBytes = (bytes) => {
    if (!bytes || bytes <= 0) return 'Dynamic Stream Size'
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = parseInt(Math.floor(Math.log(bytes) / Math.log(1024)), 10)
    if (i === 0) return `${bytes} ${sizes[i]}`
    return `${(bytes / 1024 ** i).toFixed(2)} ${sizes[i]}`
  }

  const handleExecuteDownload = async () => {
    setIsSubmitting(true)
    try {
      if (targetMode === 'local') {
        onToast?.(`Starting local multi-part download for ${downloadInfo.filename}…`, 'info')
        onStartLocalDownload?.(downloadInfo)
      } else {
        onToast?.(`Routing download directly to ChevronNexus Server (${destinationPortal.toUpperCase()})…`, 'success')
        onStartServerDownload?.({
          ...downloadInfo,
          destination_portal: destinationPortal,
          destination_path: destinationFolder,
          target_user: targetUser,
          auto_fetch_server: autoFetchServer,
        })
      }
      onClose?.()
    } catch (e) {
      onToast?.(`Download error: ${e.message}`, 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="glass-panel"
        style={{
          maxWidth: 520,
          width: '100%',
          padding: 0,
          overflow: 'hidden',
          border: '1px solid rgba(0, 229, 255, 0.35)',
          background: 'linear-gradient(180deg, #090e1a 0%, #060912 100%)',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.9), 0 0 30px rgba(0, 229, 255, 0.15)',
          borderRadius: 16,
          animation: 'fadeIn 0.2s ease-out',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'linear-gradient(90deg, rgba(0, 229, 255, 0.08) 0%, transparent 100%)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'linear-gradient(135deg, #00e5ff 0%, #3b82f6 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 0 12px rgba(0, 229, 255, 0.4)',
              }}
            >
              <Download size={18} color="#040d1a" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#fff', letterSpacing: '0.5px' }}>
                SMART DOWNLOAD DISPATCHER
              </h3>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                ChevronNexus Lab Dual-Routing Engine
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="glass-btn"
            style={{ padding: 6, borderRadius: '50%' }}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          
          {/* File Metadata Card */}
          <div
            className="glass-card"
            style={{
              padding: 12,
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span
                style={{
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: '#fff',
                  maxWidth: '75%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={downloadInfo.filename}
              >
                {downloadInfo.filename || 'Unknown File'}
              </span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 12,
                  background: 'rgba(0, 229, 255, 0.15)',
                  color: 'var(--accent-primary)',
                  border: '1px solid rgba(0, 229, 255, 0.3)',
                }}
              >
                {formatBytes(downloadInfo.totalBytes)}
              </span>
            </div>
            <div
              style={{
                fontSize: 10,
                color: 'var(--text-dim)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              Source: {downloadInfo.url}
            </div>
          </div>

          {/* Mode Selection Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            
            {/* Option 1: Local PC */}
            <div
              onClick={() => setTargetMode('local')}
              style={{
                padding: '14px 12px',
                borderRadius: 10,
                cursor: 'pointer',
                border: targetMode === 'local' ? '1.5px solid var(--accent-primary)' : '1px solid rgba(255, 255, 255, 0.08)',
                background: targetMode === 'local' ? 'rgba(0, 229, 255, 0.08)' : 'rgba(255, 255, 255, 0.02)',
                transition: 'all 0.15s ease',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <HardDrive size={18} style={{ color: targetMode === 'local' ? 'var(--accent-primary)' : 'var(--text-muted)' }} />
                {targetMode === 'local' && <CheckCircle2 size={14} style={{ color: 'var(--accent-primary)' }} />}
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: targetMode === 'local' ? '#fff' : 'var(--text-secondary)' }}>
                  Local PC Storage
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.3 }}>
                  Save to computer disk via 16-thread multi-part accelerator.
                </div>
              </div>
            </div>

            {/* Option 2: Direct in ChevronNexus Server */}
            <div
              onClick={() => setTargetMode('server')}
              style={{
                padding: '14px 12px',
                borderRadius: 10,
                cursor: 'pointer',
                border: targetMode === 'server' ? '1.5px solid #ecc065' : '1px solid rgba(255, 255, 255, 0.08)',
                background: targetMode === 'server' ? 'rgba(236, 192, 101, 0.08)' : 'rgba(255, 255, 255, 0.02)',
                transition: 'all 0.15s ease',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Server size={18} style={{ color: targetMode === 'server' ? '#ecc065' : 'var(--text-muted)' }} />
                {targetMode === 'server' && <CheckCircle2 size={14} style={{ color: '#ecc065' }} />}
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: targetMode === 'server' ? '#fff' : 'var(--text-secondary)' }}>
                  Direct in Server
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.3 }}>
                  Stream or save directly into ChevronNexus Home (Pro) storage.
                </div>
              </div>
            </div>

          </div>

          {/* Server Destination Sub-Form (Visible when Server mode chosen) */}
          {targetMode === 'server' && (
            <div
              className="glass-card"
              style={{
                padding: 14,
                background: 'rgba(236, 192, 101, 0.04)',
                border: '1px solid rgba(236, 192, 101, 0.25)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                animation: 'fadeIn 0.15s ease-out',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: '#ecc065', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Folder size={13} />
                <span>Select Target Storage Partition:</span>
              </div>

              {/* Partition Selector */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setDestinationPortal('account')}
                  className="glass-btn"
                  style={{
                    padding: '6px 8px',
                    fontSize: 10.5,
                    fontWeight: destinationPortal === 'account' ? 700 : 500,
                    background: destinationPortal === 'account' ? 'rgba(236, 192, 101, 0.2)' : 'transparent',
                    borderColor: destinationPortal === 'account' ? '#ecc065' : 'var(--glass-border)',
                    color: destinationPortal === 'account' ? '#ecc065' : 'var(--text-secondary)',
                    justifyContent: 'flex-start',
                    gap: 6,
                  }}
                >
                  <User size={12} />
                  <span>User Account Portal</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDestinationPortal('ip')}
                  className="glass-btn"
                  style={{
                    padding: '6px 8px',
                    fontSize: 10.5,
                    fontWeight: destinationPortal === 'ip' ? 700 : 500,
                    background: destinationPortal === 'ip' ? 'rgba(236, 192, 101, 0.2)' : 'transparent',
                    borderColor: destinationPortal === 'ip' ? '#ecc065' : 'var(--glass-border)',
                    color: destinationPortal === 'ip' ? '#ecc065' : 'var(--text-secondary)',
                    justifyContent: 'flex-start',
                    gap: 6,
                  }}
                >
                  <Globe size={12} />
                  <span>IP Address Portal</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDestinationPortal('movie')}
                  className="glass-btn"
                  style={{
                    padding: '6px 8px',
                    fontSize: 10.5,
                    fontWeight: destinationPortal === 'movie' ? 700 : 500,
                    background: destinationPortal === 'movie' ? 'rgba(236, 192, 101, 0.2)' : 'transparent',
                    borderColor: destinationPortal === 'movie' ? '#ecc065' : 'var(--glass-border)',
                    color: destinationPortal === 'movie' ? '#ecc065' : 'var(--text-secondary)',
                    justifyContent: 'flex-start',
                    gap: 6,
                  }}
                >
                  <Film size={12} />
                  <span>Cinema Movie/</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDestinationPortal('tvshow')}
                  className="glass-btn"
                  style={{
                    padding: '6px 8px',
                    fontSize: 10.5,
                    fontWeight: destinationPortal === 'tvshow' ? 700 : 500,
                    background: destinationPortal === 'tvshow' ? 'rgba(236, 192, 101, 0.2)' : 'transparent',
                    borderColor: destinationPortal === 'tvshow' ? '#ecc065' : 'var(--glass-border)',
                    color: destinationPortal === 'tvshow' ? '#ecc065' : 'var(--text-secondary)',
                    justifyContent: 'flex-start',
                    gap: 6,
                  }}
                >
                  <Tv size={12} />
                  <span>TV Show/</span>
                </button>
              </div>

              {/* Subfolder input */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                  Subfolder Path (Optional):
                </label>
                <input
                  type="text"
                  placeholder="e.g. Action/2026 or Projects/Archive"
                  value={destinationFolder}
                  onChange={(e) => setDestinationFolder(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '6px 10px',
                    borderRadius: 6,
                    background: 'rgba(0, 0, 0, 0.4)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#fff',
                    fontSize: 11,
                    outline: 'none',
                  }}
                />
              </div>

              {/* Auto-fetch server toggle */}
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 10.5,
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  padding: '4px 0',
                }}
              >
                <input
                  type="checkbox"
                  checked={autoFetchServer}
                  onChange={(e) => setAutoFetchServer(e.target.checked)}
                  style={{ accentColor: '#ecc065' }}
                />
                <span>
                  <strong>🚀 Server Direct-Fetch:</strong> Download directly on server (0% PC RAM/Wi-Fi use)
                </span>
              </label>
            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div
          style={{
            padding: '14px 20px',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 10,
            background: 'rgba(0, 0, 0, 0.4)',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            className="glass-btn"
            style={{ padding: '7px 16px', fontSize: 11, fontWeight: 600 }}
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleExecuteDownload}
            disabled={isSubmitting}
            className="glass-btn-primary"
            style={{
              padding: '7px 20px',
              fontSize: 11.5,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: targetMode === 'server' ? 'linear-gradient(135deg, #ecc065 0%, #d4af37 100%)' : undefined,
              color: targetMode === 'server' ? '#040d1a' : undefined,
            }}
          >
            <span>{targetMode === 'server' ? 'Send to Server' : 'Download to PC'}</span>
            <ArrowRight size={13} />
          </button>
        </div>

      </div>
    </div>
  )
}
