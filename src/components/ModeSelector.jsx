import React from 'react'
import { Globe, Network, Shield, Terminal } from 'lucide-react'

export default function ModeSelector({ mode = 'normal', onModeChange, onOpenModeInfo }) {
  const modes = [
    {
      id: 'normal',
      label: 'Normal Mode',
      shortLabel: 'Normal',
      icon: Globe,
      title: 'Normal Mode: Standard Web with DuckDuckGo Tracker Shield',
    },
    {
      id: 'lan',
      label: 'Lan Mode',
      shortLabel: 'LAN',
      icon: Network,
      title: 'Lan Mode: Local subnet and internal network servers',
    },
    {
      id: 'strict',
      label: 'Strict Mode',
      shortLabel: 'Strict',
      icon: Shield,
      title: 'Strict Mode: Air-gapped offline sandbox',
    },
    {
      id: 'dev',
      label: 'Dev Mode',
      shortLabel: 'Dev',
      icon: Terminal,
      hasInfo: true,
      title: 'Dev Mode: Localhost scanners, REST workbench, DOM inspector & terminal',
    },
  ]

  return (
    <div className="mode-selector-capsule">
      {modes.map((m) => {
        const isActive = mode === m.id
        const Icon = m.icon

        return (
          <button
            key={m.id}
            type="button"
            className={`mode-btn ${isActive ? 'active' : ''}`}
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              onModeChange?.(m.id)
            }}
            title={m.title}
          >
            <Icon size={11} />
            <span>{m.shortLabel}</span>
            {m.hasInfo && (
              <span
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenModeInfo?.(m.id)
                }}
                style={{
                  fontSize: 9,
                  fontWeight: 800,
                  opacity: isActive ? 0.9 : 0.7,
                  marginLeft: 2,
                  fontFamily: 'var(--font-mono)',
                  padding: '0 4px',
                  borderRadius: 4,
                  cursor: 'pointer',
                  background: isActive ? 'rgba(0, 0, 0, 0.18)' : 'var(--bg-hover)',
                  border: '1px solid var(--glass-border)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'opacity 0.15s ease',
                }}
                title="Click for Mode Information & Guide"
              >
                (i)
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
