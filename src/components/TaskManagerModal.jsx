import React, { useState, useEffect } from 'react'
import {
  Activity, X, RefreshCw, AlertOctagon, Cpu, HardDrive,
  Layers, CheckCircle2, Shield, Trash2, Power
} from 'lucide-react'

export default function TaskManagerModal({ onClose, onToast }) {
  const [tasks, setTasks] = useState([])
  const [summary, setSummary] = useState({ totalMemMB: 0, totalCpuPercent: 0, processCount: 0 })
  const [selectedPid, setSelectedPid] = useState(null)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [refreshIntervalMs, setRefreshIntervalMs] = useState(2000)
  const [loading, setLoading] = useState(false)

  const fetchTasks = async () => {
    try {
      const res = await window.nexus?.taskManager?.getTasks?.()
      if (res?.success) {
        setTasks(res.tasks || [])
        setSummary(res.summary || { totalMemMB: 0, totalCpuPercent: 0, processCount: 0 })
      }
    } catch (e) {}
  }

  useEffect(() => {
    fetchTasks()
    if (!autoRefresh) return
    const interval = setInterval(fetchTasks, refreshIntervalMs)
    return () => clearInterval(interval)
  }, [autoRefresh, refreshIntervalMs])

  // Esc key listener
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const handleEndProcess = async () => {
    if (!selectedPid) return
    const targetTask = tasks.find(t => t.pid === selectedPid)
    if (!targetTask) return

    if (!targetTask.isKillable) {
      onToast?.('Cannot terminate core browser process', 'error')
      return
    }

    try {
      const res = await window.nexus?.taskManager?.killProcess?.(selectedPid)
      if (res?.success) {
        onToast?.(`Terminated process "${targetTask.name}" (PID: ${selectedPid})`, 'info')
        setSelectedPid(null)
        fetchTasks()
      } else {
        onToast?.(res?.error || 'Failed to terminate process', 'error')
      }
    } catch(e) {
      onToast?.(e.message, 'error')
    }
  }

  const selectedTask = tasks.find(t => t.pid === selectedPid)

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(5, 7, 12, 0.75)',
        backdropFilter: 'blur(16px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: 780,
          height: 520,
          display: 'flex',
          flexDirection: 'column',
          boxShadow: 'var(--glass-shadow-lg)',
          borderRadius: 'var(--radius-md)',
          overflow: 'hidden',
          border: '1px solid var(--glass-border)',
        }}
      >
        {/* 1. Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '12px 18px', borderBottom: '1px solid var(--glass-border)',
          background: 'var(--bg-hover)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 28, height: 28, borderRadius: '50%',
              background: 'rgba(0, 212, 255, 0.15)', border: '1px solid var(--glass-border)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--accent-primary)',
            }}>
              <Activity size={15} />
            </div>
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                Browser Task Manager
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                Real-Time Chromium Process Monitor & Resource Diagnostics
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              onClick={fetchTasks}
              className="glass-btn-icon"
              style={{ width: 26, height: 26 }}
              title="Refresh now"
            >
              <RefreshCw size={12} />
            </button>
            <button
              onClick={onClose}
              className="glass-btn-icon"
              style={{ width: 26, height: 26 }}
              title="Close (Esc)"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* 2. Global Telemetry Bar */}
        <div style={{
          display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr',
          padding: '8px 18px', background: 'var(--glass-bg-card)',
          borderBottom: '1px solid var(--glass-border)', gap: 10, fontSize: 11
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Cpu size={13} style={{ color: 'var(--accent-primary)' }} />
            <span style={{ color: 'var(--text-muted)' }}>Total CPU:</span>
            <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
              {summary.totalCpuPercent}%
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <HardDrive size={13} style={{ color: 'var(--accent-secondary)' }} />
            <span style={{ color: 'var(--text-muted)' }}>Total RAM:</span>
            <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
              {summary.totalMemMB} MB
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Layers size={13} style={{ color: 'var(--green)' }} />
            <span style={{ color: 'var(--text-muted)' }}>Processes:</span>
            <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
              {summary.processCount}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
            <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>Auto-Refresh:</span>
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={e => setAutoRefresh(e.target.checked)}
              style={{ accentColor: 'var(--accent-primary)', cursor: 'pointer' }}
            />
          </div>
        </div>

        {/* 3. Process Table Header */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(200px, 3fr) 90px 80px 100px 90px',
          padding: '8px 18px',
          background: 'var(--bg-base)',
          borderBottom: '1px solid var(--glass-border)',
          fontSize: 10.5,
          fontWeight: 700,
          color: 'var(--text-muted)',
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
        }}>
          <div>Task / Process Name</div>
          <div>PID</div>
          <div>CPU</div>
          <div>Memory (RAM)</div>
          <div>Type</div>
        </div>

        {/* 4. Process Table Scroll Body */}
        <div
          className="custom-scrollbar"
          style={{
            flex: '1 1 0%',
            minHeight: 0,
            overflowY: 'auto',
            background: 'var(--glass-bg)',
          }}
        >
          {tasks.map(t => {
            const isSelected = selectedPid === t.pid
            return (
              <div
                key={t.pid}
                onClick={() => setSelectedPid(isSelected ? null : t.pid)}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(200px, 3fr) 90px 80px 100px 90px',
                  padding: '7px 18px',
                  borderBottom: '1px solid var(--border-subtle)',
                  cursor: 'pointer',
                  background: isSelected ? 'rgba(0, 212, 255, 0.15)' : 'transparent',
                  color: isSelected ? 'var(--text-primary)' : 'inherit',
                  fontSize: 11.5,
                  alignItems: 'center',
                  transition: 'background 0.1s ease',
                }}
                onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = 'var(--bg-hover)' }}
                onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = 'transparent' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <span style={{ fontSize: 13 }}>{t.icon}</span>
                  <span style={{ fontWeight: isSelected ? 700 : 500, color: 'var(--text-primary)' }}>
                    {t.name}
                  </span>
                </div>

                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--text-secondary)' }}>
                  {t.pid}
                </div>

                <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: t.cpuPercent > 10 ? 'var(--red)' : (t.cpuPercent > 0 ? 'var(--accent-primary)' : 'var(--text-muted)') }}>
                  {t.cpuPercent}%
                </div>

                <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {t.memoryMB} MB
                </div>

                <div>
                  <span className="glass-pill" style={{ fontSize: 9.5, padding: '1px 6px', fontWeight: 600 }}>
                    {t.type}
                  </span>
                </div>
              </div>
            )
          })}
        </div>

        {/* 5. Footer Actions Bar */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '10px 18px', borderTop: '1px solid var(--glass-border)',
          background: 'var(--bg-hover)'
        }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {selectedTask ? (
              <span>Selected: <strong>{selectedTask.name}</strong> (PID: {selectedTask.pid})</span>
            ) : (
              <span>Select any process above to inspect or end.</span>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={onClose}
              className="glass-btn"
              style={{ padding: '6px 14px', fontSize: 11 }}
            >
              Close
            </button>
            <button
              onClick={handleEndProcess}
              disabled={!selectedPid || !selectedTask?.isKillable}
              className="glass-btn"
              style={{
                padding: '6px 14px',
                fontSize: 11,
                fontWeight: 700,
                borderColor: selectedPid && selectedTask?.isKillable ? 'var(--red)' : 'var(--glass-border)',
                color: selectedPid && selectedTask?.isKillable ? '#fff' : 'var(--text-muted)',
                background: selectedPid && selectedTask?.isKillable ? 'rgba(239, 68, 68, 0.3)' : 'transparent',
                cursor: selectedPid && selectedTask?.isKillable ? 'pointer' : 'not-allowed',
                opacity: selectedPid && selectedTask?.isKillable ? 1 : 0.5,
              }}
            >
              <Power size={12} />
              <span>End Process</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
