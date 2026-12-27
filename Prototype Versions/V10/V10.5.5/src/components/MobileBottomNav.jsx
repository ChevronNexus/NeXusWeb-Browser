import React from 'react'
import { ArrowLeft, ArrowRight, Plus, Layers, ShieldCheck, Zap, SlidersHorizontal } from 'lucide-react'

export default function MobileBottomNav({
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
  onNewTab,
  tabsCount = 1,
  onOpenTabs,
  onOpenSettings,
  onCleanRam,
  isLowRamMode,
}) {
  return (
    <div
      className="mobile-bottom-nav"
      style={{
        display: 'none',
        height: 52,
        background: 'var(--bg-surface)',
        backdropFilter: 'var(--glass-blur)',
        WebkitBackdropFilter: 'var(--glass-blur)',
        borderTop: '1px solid var(--glass-border)',
        alignItems: 'center',
        justifyContent: 'space-around',
        padding: '0 12px',
        zIndex: 900,
        userSelect: 'none',
      }}
    >
      <button
        onClick={onGoBack}
        disabled={!canGoBack}
        className="glass-btn-icon"
        style={{ width: 38, height: 38, opacity: canGoBack ? 1 : 0.4 }}
        title="Back"
      >
        <ArrowLeft size={18} />
      </button>

      <button
        onClick={onGoForward}
        disabled={!canGoForward}
        className="glass-btn-icon"
        style={{ width: 38, height: 38, opacity: canGoForward ? 1 : 0.4 }}
        title="Forward"
      >
        <ArrowRight size={18} />
      </button>

      <button
        onClick={onNewTab}
        className="glass-btn-icon"
        style={{
          width: 40,
          height: 40,
          borderRadius: '50%',
          background: 'var(--accent-primary)',
          color: '#fff',
          boxShadow: 'var(--glass-shadow-sm)',
        }}
        title="New Tab"
      >
        <Plus size={20} />
      </button>

      <button
        onClick={onCleanRam}
        className="glass-btn-icon"
        style={{ width: 38, height: 38, color: isLowRamMode ? 'var(--accent-primary)' : 'var(--text-secondary)' }}
        title="Clean RAM & Boost Performance"
      >
        <Zap size={18} />
      </button>

      <button
        onClick={onOpenSettings}
        className="glass-btn-icon"
        style={{ width: 38, height: 38 }}
        title="Settings & Tools"
      >
        <SlidersHorizontal size={18} />
      </button>
    </div>
  )
}
