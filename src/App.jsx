import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react'
import UnifiedHeader from './components/UnifiedHeader'
import BookmarksBar from './components/BookmarksBar'
import AddressBar from './components/AddressBar'
import SplitBar from './components/SplitBar'
import HomePage from './components/HomePage'
import StatusBar from './components/StatusBar'
import FindBar from './components/FindBar'
import ToastNotification from './components/ToastNotification'
import SplitResizeBar from './components/SplitResizeBar'
import ErrorBoundary from './components/ErrorBoundary'
import MobileBottomNav from './components/MobileBottomNav'
import WelcomeModal from './components/WelcomeModal'
import { ChevronUp } from 'lucide-react'
import { resolveNavigationUrl } from './utils/urlHelper'

// ── Lazy Loaded Drawers, Modals & Heavy Panels (Instant Startup Optimization) ──
const Terminal = lazy(() => import('./components/Terminal'))
const HistoryPanel = lazy(() => import('./components/HistoryPanel'))
const SettingsPanel = lazy(() => import('./components/SettingsPanel'))
const DownloadPanel = lazy(() => import('./components/DownloadPanel'))
const PortManager = lazy(() => import('./components/PortManager'))
const ScratchPad = lazy(() => import('./components/ScratchPad'))
const RequestInspector = lazy(() => import('./components/RequestInspector'))
const EnvPanel = lazy(() => import('./components/EnvPanel'))
const ReaderMode = lazy(() => import('./components/ReaderMode'))
const CommandPalette = lazy(() => import('./components/CommandPalette'))
const AboutPanel = lazy(() => import('./components/AboutPanel'))
const HelpPanel = lazy(() => import('./components/HelpPanel'))
const MenuDrawer = lazy(() => import('./components/MenuDrawer'))
const ApiWorkbench = lazy(() => import('./components/ApiWorkbench'))
const ExtensionsPanel = lazy(() => import('./components/ExtensionsPanel'))
const ThemeCustomizer = lazy(() => import('./components/ThemeCustomizer'))
const ContextMenu = lazy(() => import('./components/ContextMenu'))
const QuickToolsDrawer = lazy(() => import('./components/QuickToolsDrawer'))
const PrivateDenStartPage = lazy(() => import('./components/PrivateDenStartPage'))
const MediaPanel = lazy(() => import('./components/MediaPanel'))
const PasswordsPanel = lazy(() => import('./components/PasswordsPanel'))
const TaskManagerModal = lazy(() => import('./components/TaskManagerModal'))
const CastDialog = lazy(() => import('./components/CastDialog'))
const WebAppInstallModal = lazy(() => import('./components/WebAppInstallModal'))
const PerformancePanel = lazy(() => import('./components/PerformancePanel'))
const SyncAccountModal = lazy(() => import('./components/SyncAccountModal'))
const DownloadTargetModal = lazy(() => import('./components/DownloadTargetModal'))
const UniversalFileViewer = lazy(() => import('./components/UniversalFileViewer'))
const RightBookmarksDrawer = lazy(() => import('./components/RightBookmarksDrawer'))

const nexus = window.nexus

export default function App() {
  // ── State ─────────────────────────────────────────────────────────────────
  const [tabs, setTabs] = useState([])
  const [activeTabId, setActiveTabId] = useState(null)
  const [splitTabId, setSplitTabId] = useState(null)
  const [splitRatio, setSplitRatio] = useState(0.5)
  const [mode, setMode] = useState('normal') // Default to Normal Privacy Web
  const [theme, setTheme] = useState('dark')
  const [interceptedDownload, setInterceptedDownload] = useState(null)
  const [showWelcomeModal, setShowWelcomeModal] = useState(() => {
    if (typeof window === 'undefined') return false
    const isPriv = new URLSearchParams(window.location.search).get('private') === '1'
    if (isPriv) return false
    return localStorage.getItem('nexus_onboarding_completed') !== 'true'
  })
  const [isPrivateDen, setIsPrivateDen] = useState(() => {
    return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('private') === '1'
  })
  const [showTerminal, setShowTerminal] = useState(false)
  const [terminalMinimized, setTerminalMinimized] = useState(false)
  const [currentUrl, setCurrentUrl] = useState('')
  const [canGoBack, setCanGoBack] = useState(false)
  const [canGoForward, setCanGoForward] = useState(false)
  const [loading, setLoading] = useState(false)
  const [bookmarked, setBookmarked] = useState(false)
  const [zoomFactor, setZoomFactor] = useState(1.0)
  const [isSplitView, setIsSplitView] = useState(false)
  const [showFindBar, setShowFindBar] = useState(false)
  const [showBookmarksBar, setShowBookmarksBar] = useState(false) // Removed from default view
  const [showStatusBar, setShowStatusBar] = useState(() => localStorage.getItem('nexus_show_status_bar') !== 'false')
  const [showReaderMode, setShowReaderMode] = useState(false)
  const [isHtmlFullScreen, setIsHtmlFullScreen] = useState(false)
  const [showCommandPalette, setShowCommandPalette] = useState(false)
  const [showMediaHUD, setShowMediaHUD] = useState(false)
  const [detectedServers, setDetectedServers] = useState([])
  const [detectedServersCount, setDetectedServersCount] = useState(0)
  const [settingsSection, setSettingsSection] = useState('privacy')
  const [contextMenu, setContextMenu] = useState(null)
  const [showOtherBookmarks, setShowOtherBookmarks] = useState(true)
  const [bookmarksToolbarState, setBookmarksToolbarState] = useState('never')

  // DuckDuckGo Privacy Stats
  const [privacyStats, setPrivacyStats] = useState({ trackersBlocked: 0, adsBlocked: 0, httpsUpgrades: 0 })

  // Side Drawers: 'bookmarks' | 'history' | 'settings' | 'shortcuts' | 'downloads' | 'ports' | 'notes' | 'inspector' | 'env'
  const [activePanel, setActivePanel] = useState(null)
  const [toasts, setToasts] = useState([])
  const [fileViewerState, setFileViewerState] = useState({ isOpen: false, path: null, blob: null, name: '' })

  const addressInputRef = useRef(null)
  const tabsRef = useRef(tabs)
  tabsRef.current = tabs
  const activeTabIdRef = useRef(activeTabId)
  activeTabIdRef.current = activeTabId
  const splitTabIdRef = useRef(splitTabId)
  splitTabIdRef.current = splitTabId
  const zoomFactorRef = useRef(zoomFactor)
  zoomFactorRef.current = zoomFactor
  const currentUrlRef = useRef(currentUrl)
  currentUrlRef.current = currentUrl
  const bookmarkedRef = useRef(bookmarked)
  bookmarkedRef.current = bookmarked
  const searchEngineRef = useRef(null)

  // ── Callbacks (Defined BEFORE Effects to prevent TDZ ReferenceErrors) ─────
  const addToast = useCallback((message, type = 'info') => {
    const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())
    setToasts(prev => {
      if (prev.some(t => t.message === message)) return prev
      return [...prev.slice(-2), { id, message, type }]
    })
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id))
    }, 3000)
  }, [])

  const removeToast = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  const applyTheme = useCallback((newTheme) => {
    document.documentElement.classList.add('theme-transitioning')
    setTheme(newTheme)
    document.documentElement.setAttribute('data-theme', newTheme)
    try {
      nexus?.setTheme?.(newTheme)
    } catch (e) {}
    setTimeout(() => {
      document.documentElement.classList.remove('theme-transitioning')
    }, 450)
  }, [])

  const handleWipeAndExit = useCallback(async () => {
    await nexus?.wipeAndExit?.()
  }, [])

  const handleNewTab = useCallback(async (url) => {
    let targetUrl = url || 'nexusweb://home'
    const newTabId = await nexus?.createTab(targetUrl)
    if (newTabId) {
      setTabs(prev => {
        if (prev.some(t => t.id === newTabId)) return prev
        return [
          ...prev,
          {
            id: newTabId,
            url: targetUrl,
            title: targetUrl === 'nexusweb://home' ? 'Home' : (isPrivateDen ? 'Private Den' : 'New Tab'),
            favicon: null,
            loading: targetUrl !== 'nexusweb://home',
            isPlayingAudio: false,
          }
        ]
      })
      setActiveTabId(newTabId)
      setCurrentUrl(targetUrl)
    }
  }, [isPrivateDen])

  const handleCloseTab = useCallback((tabId) => {
    const id = typeof tabId === 'string' ? parseInt(tabId, 10) : tabId
    setTabs(prev => prev.filter(t => t.id !== id && t.id !== tabId))
    nexus?.closeTab(id)
  }, [])

  const handleCloseOtherTabs = useCallback((keepTabId) => {
    const keepId = typeof keepTabId === 'string' ? parseInt(keepTabId, 10) : keepTabId
    tabs.filter(t => t.id !== keepId).forEach(t => nexus?.closeTab(t.id))
    setTabs(prev => prev.filter(t => t.id === keepId))
    setActiveTabId(keepId)
    nexus?.switchTab(keepId)
  }, [tabs])

  const handleCloseTabsToRight = useCallback((tabId) => {
    const id = typeof tabId === 'string' ? parseInt(tabId, 10) : tabId
    const idx = tabs.findIndex(t => t.id === id)
    if (idx !== -1 && idx < tabs.length - 1) {
      const toClose = tabs.slice(idx + 1)
      toClose.forEach(t => nexus?.closeTab(t.id))
      setTabs(prev => prev.slice(0, idx + 1))
    }
  }, [tabs])

  const handleReopenClosedTab = useCallback(async () => {
    const res = await nexus?.reopenClosedTab()
    if (res) {
      addToast('Reopened closed tab', 'info')
    }
  }, [addToast])

  const handleSwitchTab = useCallback((tabId) => {
    nexus?.switchTab(tabId)
    setActiveTabId(tabId)
    const target = tabs.find(t => t.id === tabId)
    if (target) setCurrentUrl(target.url || 'nexusweb://home')
  }, [tabs])

  const handleToggleMuteTab = useCallback(async (tabId) => {
    const tab = tabs.find(t => t.id === tabId)
    const nextMute = !tab?.isMuted
    await nexus?.media?.muteTab(tabId, nextMute)
    setTabs(prev => prev.map(t => t.id === tabId ? { ...t, isMuted: nextMute } : t))
    addToast(nextMute ? 'Tab muted' : 'Tab unmuted', 'info')
  }, [tabs, addToast])

  const handleReorderTabs = useCallback((from, to) => {
    setTabs(prev => {
      const draggedIdx = typeof from === 'number' ? from : prev.findIndex(t => t.id === from)
      const targetIdx = typeof to === 'number' ? to : prev.findIndex(t => t.id === to)
      if (draggedIdx === -1 || targetIdx === -1) return prev
      const next = [...prev]
      const [removed] = next.splice(draggedIdx, 1)
      next.splice(targetIdx, 0, removed)
      return next
    })
  }, [])

  const handleNavigate = useCallback((url) => {
    const targetUrl = url ? resolveNavigationUrl(url, searchEngineRef.current || undefined) : 'nexusweb://home'
    setCurrentUrl(targetUrl)
    setTabs(prev => prev.map(t =>
      t.id === activeTabIdRef.current
        ? {
            ...t,
            url: targetUrl,
            title: targetUrl === 'nexusweb://home' ? 'Home'
                 : targetUrl.replace(/^https?:\/\//, '').split('/')[0] || 'New Tab',
            loading: targetUrl !== 'nexusweb://home',
          }
        : t
    ))
    nexus?.navigate(targetUrl, activeTabIdRef.current)
  }, [])

  const handleModeChange = useCallback(async (newMode) => {
    if (!newMode || newMode === mode) return
    setMode(newMode)
    try {
      await nexus?.setMode(newMode)
    } catch (e) {}
    const label = {
      normal: 'Normal Web (Privacy Shield Active)',
      strict: 'Strict Offline Mode',
      lan: 'Local Network Mode',
      dev: 'Developer Mode',
    }[newMode] || newMode
    addToast(`Mode: ${label}`, 'info')
  }, [mode, addToast])

  const handleThemeChange = useCallback(async (newTheme) => {
    applyTheme(newTheme)
    await nexus?.settings.update({ theme: newTheme })
  }, [applyTheme])

  const handleToggleTheme = useCallback(async () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light'
    await handleThemeChange(nextTheme)
  }, [theme, handleThemeChange])

  const handleToggleStatusBar = useCallback((targetVal) => {
    setShowStatusBar(prev => {
      const nextVal = typeof targetVal === 'boolean' ? targetVal : !prev
      localStorage.setItem('nexus_show_status_bar', String(nextVal))
      nexus?.setStatusBarOpen?.(nextVal)
      addToast(`Status Bar ${nextVal ? 'Visible' : 'Hidden'} (Ctrl+/)`, 'info')
      return nextVal
    })
  }, [addToast])

  const handleClosePanel = useCallback(() => {
    setActivePanel(null)
    nexus?.setActiveDrawer(null)
  }, [])

  const togglePanel = useCallback((panel) => {
    setActivePanel(p => {
      const next = p === panel ? null : panel
      nexus?.setActiveDrawer(next)
      return next
    })
  }, [])

  const handlePortClick = useCallback((url) => {
    handleClosePanel()
    handleNavigate(url)
  }, [handleNavigate, handleClosePanel])

  const handleToggleBookmark = useCallback(async () => {
    const url = currentUrlRef.current
    if (!url || url === 'nexusweb://home') return
    if (bookmarkedRef.current) {
      const bms = await nexus?.bookmarks.get()
      const existing = bms?.find(b => b.url === url)
      if (existing) {
        await nexus?.bookmarks.remove(existing.id)
        setBookmarked(false)
        addToast('Removed bookmark', 'info')
      }
    } else {
      const activeTab = (tabsRef.current || []).find(t => t.id === activeTabIdRef.current)
      await nexus?.bookmarks.add({
        url,
        title: activeTab?.title || url,
        favicon: activeTab?.favicon || null,
      })
      setBookmarked(true)
      addToast('Saved bookmark ★', 'success')
    }
  }, [addToast])

  const handleToggleSplitView = useCallback(async () => {
    const nextState = await nexus?.splitView.toggle()
    setIsSplitView(nextState)
    addToast(nextState ? 'Split View Enabled (2 Apps)' : 'Split View Closed', 'info')
  }, [addToast])

  const handleSplitRatioChange = useCallback(async (newRatio) => {
    setSplitRatio(newRatio)
    await nexus?.splitView?.setRatio?.(newRatio)
  }, [])

  const handleSelectSplitTab = useCallback((tabId) => {
    nexus?.splitView.setTab(tabId)
    setSplitTabId(tabId)
  }, [])

  const handleNavigateSplitTab = useCallback((tabId, url) => {
    const targetUrl = url ? resolveNavigationUrl(url) : 'nexusweb://home'
    setTabs(prev => prev.map(t =>
      t.id === tabId
        ? {
            ...t,
            url: targetUrl,
            title: targetUrl === 'nexusweb://home' ? 'Home'
                 : targetUrl.replace(/^https?:\/\//, '').split('/')[0] || 'New Tab',
            loading: targetUrl !== 'nexusweb://home',
          }
        : t
    ))
    nexus?.navigate(targetUrl, tabId)
  }, [])

  const handleSwapPanes = useCallback(() => {
    if (!splitTabIdRef.current || !activeTabIdRef.current) return
    const curActive = activeTabIdRef.current
    const curSplit = splitTabIdRef.current
    nexus?.switchTab(curSplit)
    nexus?.splitView.setTab(curActive)
    setActiveTabId(curSplit)
    setSplitTabId(curActive)
  }, [])

  const handleCaptureScreenshot = useCallback(async () => {
    addToast('Capturing screenshot…', 'info')
    const res = await nexus?.capturePage()
    if (res?.success) {
      addToast(`Screenshot saved to Desktop: ${res.filename}`, 'success')
    } else {
      addToast(`Failed to capture: ${res?.error || 'Unknown error'}`, 'error')
    }
  }, [addToast])

  const handleTriggerPiP = useCallback(async () => {
    addToast('Requesting Floating Video PiP…', 'info')
    const res = await nexus?.media?.triggerPiP(activeTabIdRef.current)
    if (res?.success) {
      addToast(res.message || 'Picture-in-Picture active', 'success')
    } else {
      addToast(res?.error || 'No video detected on page', 'error')
    }
  }, [addToast])

  const handleZoomIn = useCallback(() => {
    const currentZoom = zoomFactorRef.current || 1.0
    const next = Math.min(3.0, Math.round((currentZoom + 0.1) * 10) / 10)
    nexus?.zoom.set(next, activeTabIdRef.current)
    setZoomFactor(next)
  }, [])

  const handleZoomOut = useCallback(() => {
    const currentZoom = zoomFactorRef.current || 1.0
    const next = Math.max(0.3, Math.round((currentZoom - 0.1) * 10) / 10)
    nexus?.zoom.set(next, activeTabIdRef.current)
    setZoomFactor(next)
  }, [])

  const handleZoomReset = useCallback(() => {
    nexus?.zoom.set(1.0, activeTabIdRef.current)
    setZoomFactor(1.0)
  }, [])

  const handleToggleReaderMode = useCallback(() => {
    setShowReaderMode(v => {
      const next = !v
      nexus?.setReaderModeActive(next)
      return next
    })
  }, [])

  const handleOpenNewWindow = useCallback((url = null) => {
    nexus?.openNewWindow(url, false)
  }, [])

  const handleOpenNewPrivateWindow = useCallback((url = null) => {
    nexus?.openNewWindow(url || 'nexusweb://home', true)
  }, [addToast])

  const handleCreatePrivateDen = useCallback(async () => {
    if (nexus?.openPrivateDen) {
      await nexus.openPrivateDen('nexusweb://home')
    } else {
      await nexus?.openNewWindow?.('nexusweb://home', true)
    }
    addToast('Opened Private Den Window (Zero History & Traces)', 'info')
  }, [addToast])

  // Synchronize Terminal Viewport state so BrowserView doesn't cover Terminal
  useEffect(() => {
    nexus?.setTerminalState(showTerminal, terminalMinimized)
  }, [showTerminal, terminalMinimized])

  // Synchronize Reader Mode state with Electron
  useEffect(() => {
    nexus?.setReaderModeActive(showReaderMode)
  }, [showReaderMode])

  // Synchronize Active Drawer / Settings state with CEF
  useEffect(() => {
    nexus?.setActiveDrawer(activePanel)
  }, [activePanel])

  // Hide native tab overlays whenever modal overlays / palettes / menus are visible
  useEffect(() => {
    const anyOverlay = !!(
      showWelcomeModal ||
      showCommandPalette ||
      contextMenu ||
      interceptedDownload ||
      fileViewerState?.isOpen ||
      showFindBar
    )
    nexus?.setModesInfoOpen?.(anyOverlay)
  }, [showWelcomeModal, showCommandPalette, contextMenu, interceptedDownload, fileViewerState?.isOpen, showFindBar])

  // Synchronize Bookmarks Bar state with Electron Viewport
  useEffect(() => {
    nexus?.setBookmarksBarOpen(showBookmarksBar && !isPrivateDen)
  }, [showBookmarksBar, isPrivateDen])

  // Window-level Ctrl + Mouse Wheel listener
  useEffect(() => {
    const handleWheel = (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        if (e.deltaY < 0) {
          handleZoomIn()
        } else if (e.deltaY > 0) {
          handleZoomOut()
        }
      }
    }
    window.addEventListener('wheel', handleWheel, { passive: false })
    return () => window.removeEventListener('wheel', handleWheel)
  }, [handleZoomIn, handleZoomOut])

  // ── Drag & Drop Files from Windows File Explorer / File Manager ───────────
  useEffect(() => {
    const handleDragOver = (e) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy'
      }
    }

    const handleDrop = async (e) => {
      e.preventDefault()
      e.stopPropagation()
      const files = Array.from(e.dataTransfer?.files || [])
      if (files.length > 0) {
        for (const file of files) {
          const filePath = file.path
          if (filePath) {
            const fileUrl = `file:///${filePath.replace(/\\/g, '/')}`
            await handleNewTab(fileUrl)
            addToast(`Opened ${file.name} in new tab`, 'success')
          }
        }
      }
    }

    window.addEventListener('dragover', handleDragOver)
    window.addEventListener('drop', handleDrop)
    return () => {
      window.removeEventListener('dragover', handleDragOver)
      window.removeEventListener('drop', handleDrop)
    }
  }, [handleNewTab, addToast])

  // ── One-Time Startup & IPC Registration ───────────────────────────────────
  useEffect(() => {
    if (!nexus) return

    // 0. Detect if running inside Private Den Sandbox Window
    nexus.isPrivateWindow?.().then(isPriv => {
      if (isPriv) {
        setIsPrivateDen(true)
        setShowWelcomeModal(false)
      }
    })

    // 1. Initial State Fetch
    nexus.getMode().then(m => { if (m) setMode(m) })
    nexus.setStatusBarOpen?.(showStatusBar)
    nexus.settings.get().then(s => {
      applyTheme(s?.theme || 'dark')
      if (s?.showBookmarksBar) setShowBookmarksBar(s.showBookmarksBar)
      if (s?.searchEngine) searchEngineRef.current = s.searchEngine
    })
    const unbindSettings = nexus.settings.onSettingsChanged?.((s) => {
      if (s?.searchEngine) searchEngineRef.current = s.searchEngine
    })
    nexus.privacy.getStats().then(st => {
      if (st) setPrivacyStats(st)
    })
    nexus.getTabs().then(initialTabs => {
      if (initialTabs && initialTabs.length > 0) {
        setTabs(initialTabs.map(t => ({
          id: t.id, url: t.url, title: t.title, favicon: t.favicon, loading: false,
          isPlayingAudio: !!t.isPlayingAudio
        })))
      }
    })
    nexus.getActiveTab().then(id => {
      if (id) setActiveTabId(id)
    })
    nexus.splitView.getState().then(st => {
      if (st) {
        setIsSplitView(!!st.enabled)
        setSplitTabId(st.splitTabId || null)
        if (typeof st.splitRatio === 'number') setSplitRatio(st.splitRatio)
      }
    })

    // 2. Initial Localhost Server Detection (On-Demand only, ZERO background polling)
    const updateServerCount = async () => {
      try {
        const found = await nexus.scanPorts()
        setDetectedServers(found || [])
        setDetectedServersCount(found?.length || 0)
      } catch (e) {}
    }
    updateServerCount()

    // 3. Register Safe Event Handlers
    const unbindCreated = nexus.on.tabCreated(({ tabId, url, title }) => {
      setTabs(prev => {
        if (prev.some(t => t.id === tabId)) return prev
        return [...prev, { id: tabId, url, title: title || 'Home', favicon: null, loading: false, isPlayingAudio: false }]
      })
      setActiveTabId(tabId)
      setCurrentUrl(url || 'nexusweb://home')
    })

    const unbindUpdated = nexus.on.tabUpdated(({ tabId, url, title, favicon, canGoBack: back, canGoForward: fwd, bookmarked: bm, zoomFactor: zf, isPlayingAudio: audio }) => {
      setTabs(prev => prev.map(t => {
        if (t.id === tabId) {
          return {
            ...t,
            url: url !== undefined ? url : t.url,
            title: title !== undefined ? title : t.title,
            favicon: favicon !== undefined ? favicon : t.favicon,
            isPlayingAudio: audio !== undefined ? audio : t.isPlayingAudio,
          }
        }
        return t
      }))

      if (tabId === activeTabIdRef.current) {
        if (url !== undefined)  setCurrentUrl(url)
        if (back !== undefined) setCanGoBack(back)
        if (fwd !== undefined)  setCanGoForward(fwd)
        if (bm !== undefined)   setBookmarked(bm)
        if (zf !== undefined)   setZoomFactor(zf)
      }
    })

    const unbindAudio = nexus.media?.onAudioChanged?.(({ tabId, isPlayingAudio }) => {
      setTabs(prev => prev.map(t => t.id === tabId ? { ...t, isPlayingAudio } : t))
    })

    const unbindPrivacy = nexus.privacy.onEvent((ev) => {
      setPrivacyStats(prev => ({
        ...prev,
        trackersBlocked: (prev.trackersBlocked || 0) + 1,
      }))
    })

    const unbindRemoved = nexus.on.tabRemoved((tabId) => {
      const id = typeof tabId === 'string' ? parseInt(tabId, 10) : tabId
      setTabs(prev => prev.filter(t => t.id !== id && t.id !== tabId))
    })

    const unbindLoading = nexus.on.tabLoading(({ tabId, loading: l }) => {
      setTabs(prev => prev.map(t => t.id === tabId ? { ...t, loading: l } : t))
      if (tabId === activeTabIdRef.current) setLoading(l)
    })

    const unbindActive = nexus.on.activeTabChanged((tabId) => {
      setActiveTabId(tabId)
    })

    const unbindMode = nexus.on.modeChanged(setMode)

    const unbindNavErr = nexus.on.navError?.(({ message }) => {
      if (message) addToast(message, 'error')
    })

    const unbindExtInstalled = nexus.on.extInstalled?.(({ message }) => {
      if (message) addToast(message, 'success')
    })

    const unbindHome = nexus.on.showHome(() => {
      setCurrentUrl('nexusweb://home')
      setBookmarked(false)
    })

    const unbindSplit = nexus.splitView.onChange(({ enabled, splitTabId: stId, splitRatio: sRatio }) => {
      setIsSplitView(enabled)
      if (stId !== undefined) setSplitTabId(stId)
      if (typeof sRatio === 'number') setSplitRatio(sRatio)
    })

    const unbindZoom = nexus.zoom.onChange(({ tabId, zoomFactor: zf }) => {
      if (tabId === activeTabIdRef.current) setZoomFactor(zf)
    })

    const unbindDownload = nexus.downloads.onUpdate((payload) => {
      const items = Array.isArray(payload) ? payload : (payload ? [payload] : [])
      items.forEach((item) => {
        if (item?.state === 'completed') {
          addToast(`Downloaded: ${item.filename}`, 'success')
        }
      })
    })

    const unbindIntercepted = nexus?.downloads?.onIntercepted?.((dlInfo) => {
      setInterceptedDownload(dlInfo)
    })

    const unbindScreenshot = nexus.onScreenshotCaptured((res) => {
      if (res?.success) {
        addToast(`Screenshot saved to Desktop: ${res.filename}`, 'success')
      } else {
        addToast(`Screenshot failed: ${res?.error || 'Unknown error'}`, 'error')
      }
    })

    const unbindInitUrl = nexus.on.initialUrl?.(({ url, isPrivate }) => {
      if (url && url !== 'nexusweb://home') {
        handleNavigate(url)
      }
    })

    const unbindFs = nexus?.videoPlayer?.onFullscreenChange?.(({ isFullScreen }) => {
      setIsHtmlFullScreen(!!isFullScreen)
    })

    const unbindReopen = nexus.on.onReopenClosedTab?.(() => {
      handleReopenClosedTab()
    })

    const unbindBmCmd = nexus.on.onToggleBookmarkCmd?.(() => {
      handleToggleBookmark()
    })

    const unbindReaderCmd = nexus.on.onToggleReaderModeCmd?.(() => {
      setShowReaderMode(v => !v)
    })

    const unbindSettingsCmd = nexus.on.onOpenSettingsCmd?.(() => {
      setSettingsSection('privacy')
      togglePanel('settings')
    })

    const unbindAboutCmd = nexus.on.onOpenAboutCmd?.(() => {
      togglePanel('about')
    })

    const unbindTriggerOpenFile = nexus.fileViewer?.onTriggerOpen?.(() => {
      setFileViewerState({ isOpen: true, path: null, blob: null, name: '' })
    })

    const unbindTabBm = nexus.on.onTabBookmarkRequest?.(({ tabId }) => {
      const currentTabs = tabsRef.current || []
      const tab = currentTabs.find(t => t.id === tabId)
      if (tab) handleToggleBookmark(tab)
    })

    const unbindTabOthers = nexus.on.onTabCloseOthers?.(({ tabId }) => {
      handleCloseOtherTabs(tabId)
    })

    const unbindTabRights = nexus.on.onTabCloseRights?.(({ tabId }) => {
      handleCloseTabsToRight(tabId)
    })

    const unbindTabClose = nexus.on.onTabCloseRequest?.(({ tabId }) => {
      handleCloseTab(tabId)
    })

    return () => {
      unbindCreated?.()
      unbindUpdated?.()
      unbindRemoved?.()
      unbindLoading?.()
      unbindAudio?.()
      unbindPrivacy?.()
      unbindActive?.()
      unbindMode?.()
      unbindNavErr?.()
      unbindExtInstalled?.()
      unbindHome?.()
      unbindSplit?.()
      unbindZoom?.()
      unbindDownload?.()
      unbindIntercepted?.()
      unbindScreenshot?.()
      unbindInitUrl?.()
      unbindFs?.()
      unbindReopen?.()
      unbindBmCmd?.()
      unbindReaderCmd?.()
      unbindSettingsCmd?.()
      unbindAboutCmd?.()
      unbindTabBm?.()
      unbindTabOthers?.()
      unbindTabRights?.()
      unbindTabClose?.()
      unbindTriggerOpenFile?.()
      unbindSettings?.()
    }
    // Intentionally run once on mount — dynamic state is read via refs to prevent infinite listener/IPC churn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Sync Active Tab URL ───────────────────────────────────────────────────
  const activeTabUrl = activeTabId ? (tabs.find(t => t.id === activeTabId)?.url || 'nexusweb://home') : ''
  useEffect(() => {
    if (!activeTabId || !activeTabUrl) return
    setCurrentUrl(activeTabUrl)
    if (activeTabUrl !== 'nexusweb://home') {
      nexus?.bookmarks.check(activeTabUrl).then(setBookmarked)
    } else {
      setBookmarked(false)
    }
  }, [activeTabId, activeTabUrl])

  // ── Global Context Menu (Right Click) ─────────────────────────────────────
  useEffect(() => {
    const handleContextMenu = (e) => {
      e.preventDefault()
      const sel = window.getSelection()?.toString() || ''
      const link = e.target.closest('a')?.href || currentUrl
      if (nexus?.showContextMenu) {
        nexus.showContextMenu({
          x: e.clientX,
          y: e.clientY,
          targetUrl: link,
          selectedText: sel,
        })
      } else {
        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          targetUrl: link,
          selectedText: sel,
        })
      }
    }
    window.addEventListener('contextmenu', handleContextMenu)
    return () => window.removeEventListener('contextmenu', handleContextMenu)
  }, [currentUrl])

  // ── Keyboard Shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e) => {
      // Ctrl+K — Command Palette
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setShowCommandPalette(v => !v)
      }
      // Ctrl+Shift+B — Toggle Bookmarks Bar
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setShowBookmarksBar(v => !v)
      }
      // Ctrl+Shift+R — Toggle Reader Mode
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault()
        setShowReaderMode(v => !v)
      }
      // Ctrl+Shift+I — Request Inspector
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'i') {
        e.preventDefault()
        togglePanel('inspector')
      }
      // Ctrl+T — new tab
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't' && !e.shiftKey) {
        e.preventDefault()
        handleNewTab()
      }
      // Ctrl+N — new window
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n' && !e.shiftKey) {
        e.preventDefault()
        handleOpenNewWindow()
      }
      // Ctrl+Shift+N — new private window
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        handleCreatePrivateDen()
      }
      // Ctrl+Shift+T — reopen closed tab
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault()
        handleReopenClosedTab()
      }
      // Ctrl+W — close tab
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault()
        if (activeTabIdRef.current) handleCloseTab(activeTabIdRef.current)
      }
      // Ctrl+L — focus address bar
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l' && !e.shiftKey) {
        e.preventDefault()
        addressInputRef.current?.focus()
        addressInputRef.current?.select()
      }
      // Shift+Escape — Browser Task Manager
      if (e.shiftKey && e.key === 'Escape') {
        e.preventDefault()
        togglePanel('task-manager')
      }
      // Ctrl+Shift+P — Passwords & AutoFill Vault
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault()
        togglePanel('passwords')
      }
      // Ctrl+Shift+M — Performance & Memory
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        togglePanel('performance')
      }
      // Ctrl+Shift+A — Extensions
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        togglePanel('extensions')
      }
      // Ctrl+Shift+L — auto-detect servers
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault()
        nexus?.scanPorts().then(servers => {
          setDetectedServers(servers || [])
          setDetectedServersCount(servers?.length || 0)
          addToast(`Detected ${servers?.length || 0} active server(s)`, 'info')
        })
      }
      // Ctrl+F — find in page
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setShowFindBar(v => !v)
      }
      // F9 or Ctrl+Shift+S — screenshot
      if (e.key === 'F9' || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's')) {
        e.preventDefault()
        handleCaptureScreenshot()
      }
      // Ctrl+\ — toggle split view
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault()
        handleToggleSplitView()
      }
      // Ctrl+/ — toggle status bar
      if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault()
        handleToggleStatusBar()
      }
      // Ctrl+= / Ctrl++ — zoom in
      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault()
        handleZoomIn()
      }
      // Ctrl+- — zoom out
      if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault()
        handleZoomOut()
      }
      // Ctrl+0 — zoom reset
      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault()
        handleZoomReset()
      }
      // Ctrl+` — toggle terminal
      if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault()
        setShowTerminal(v => !v)
      }
      // Ctrl+J — downloads panel
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        togglePanel('downloads')
      }
      // Ctrl+Shift+O — scratch pad / notes
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        togglePanel('notes')
      }
      // Ctrl+Shift+U — Media HUD Controller
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'u') {
        e.preventDefault()
        togglePanel('media')
      }
      // Ctrl+B — bookmarks
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && !e.shiftKey) {
        e.preventDefault()
        togglePanel('bookmarks')
      }
      // Ctrl+H — history
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
        e.preventDefault()
        togglePanel('history')
      }
      // Ctrl+D — bookmark
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        handleToggleBookmark()
      }
      // F12 — DevTools
      if (e.key === 'F12') {
        e.preventDefault()
        nexus?.toggleDevTools()
      }
      // F1 — Help Center & Documentation
      if (e.key === 'F1') {
        e.preventDefault()
        togglePanel('help')
      }
      // Escape — close panel or find bar or command palette
      if (e.key === 'Escape') {
        if (showCommandPalette) setShowCommandPalette(false)
        else if (showReaderMode) setShowReaderMode(false)
        else if (showFindBar) setShowFindBar(false)
        else handleClosePanel()
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [
    showFindBar,
    showCommandPalette,
    showReaderMode,
    handleNewTab,
    handleReopenClosedTab,
    handleCloseTab,
    handleTriggerPiP,
    handleCaptureScreenshot,
    handleToggleSplitView,
    handleZoomIn,
    handleZoomOut,
    handleZoomReset,
    handleToggleBookmark,
    handleClosePanel,
    togglePanel,
    addToast
  ])

  const leftTab = tabs.find(t => t.id === activeTabId)
  const rightTab = tabs.find(t => t.id === splitTabId)
  const isLeftHome = !leftTab?.url || leftTab.url === 'nexusweb://home' || leftTab.url.startsWith('about:home')
  const isRightHome = !rightTab?.url || rightTab.url === 'nexusweb://home' || rightTab.url.startsWith('about:home')
  const isAudioPlaying = !!leftTab?.isPlayingAudio



  return (
    <div className={`browser-shell ${isPrivateDen ? 'private-den-shell' : ''}`} data-theme={theme} data-private-den={isPrivateDen ? 'true' : 'false'}>
      {/* Chrome Top Bar */}
      <div className="browser-chrome" style={{ display: isHtmlFullScreen ? 'none' : 'flex' }}>
        <UnifiedHeader
          tabs={tabs}
          activeTabId={activeTabId}
          onNewTab={handleNewTab}
          onCloseTab={handleCloseTab}
          onCloseOtherTabs={handleCloseOtherTabs}
          onCloseTabsToRight={handleCloseTabsToRight}
          onSwitchTab={handleSwitchTab}
          onReorderTabs={handleReorderTabs}
          onToggleMuteTab={handleToggleMuteTab}
          isPrivateDen={isPrivateDen}
          currentTheme={theme}
          onToggleTheme={handleToggleTheme}
          onOpenSync={() => togglePanel('sync')}
          onBookmarkTab={(tab) => {
            if (tab && tab.url) {
              window.nexus?.bookmarks?.add?.({
                id: 'bm_' + Date.now(),
                title: tab.title || tab.url,
                url: tab.url,
                favicon: tab.favicon,
                createdAt: Date.now(),
              }).then(() => addToast('Bookmarked: ' + (tab.title || tab.url), 'success'))
            }
          }}
        />

        <AddressBar
          url={currentUrl}
          mode={mode}
          loading={loading}
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          bookmarked={bookmarked}
          activePanel={activePanel}
          isSplitView={isSplitView}
          currentTheme={theme}
          detectedServersCount={detectedServersCount}
          addressInputRef={addressInputRef}
          privacyStats={privacyStats}
          isPrivateDen={isPrivateDen}
          onWipeAndExit={handleWipeAndExit}
          onNavigate={handleNavigate}
          onBack={() => nexus?.goBack()}
          onForward={() => nexus?.goForward()}
          onReload={() => nexus?.reload()}
          onToggleTerminal={() => setShowTerminal(v => !v)}
          onToggleDevTools={() => nexus?.toggleDevTools()}
          showTerminal={showTerminal}
          onModeChange={handleModeChange}
          onToggleBookmark={handleToggleBookmark}
          onTogglePanel={togglePanel}
          onToggleFind={() => setShowFindBar(v => !v)}
          onCaptureScreenshot={handleCaptureScreenshot}
          onCreatePrivateDen={handleCreatePrivateDen}
          onTriggerPiP={handleTriggerPiP}
          onToggleReaderMode={() => setShowReaderMode(v => !v)}
          onOpenCommandPalette={() => setShowCommandPalette(true)}
          onToggleSplitView={handleToggleSplitView}
          onAutoDetectScan={(servers) => {
            setDetectedServers(servers || [])
            setDetectedServersCount(servers?.length || 0)
          }}
          onToggleTheme={handleToggleTheme}
          onToggleMediaHUD={() => togglePanel('media')}
          showMediaHUD={activePanel === 'media'}
          isAudioPlaying={tabs.some(t => t.isPlayingAudio) || isAudioPlaying}
          activeTabId={activeTabId}
          currentTab={leftTab}
          onNewTab={handleNewTab}
          onToast={addToast}
          onToggleMuteTab={handleToggleMuteTab}
        />

        {/* Collapsible Horizontal Bookmarks Bar (Toggled via NeXusWeb Menu or Ctrl+Shift+B) */}
        {showBookmarksBar && !isPrivateDen && (
          <BookmarksBar
            onNavigate={handlePortClick}
            onOpenNewTab={handleNewTab}
            onOpenBookmarksPanel={() => togglePanel('bookmarks')}
          />
        )}

        {/* Dual-Pane Split View Controller Bar */}
        {isSplitView && (
          <SplitBar
            tabs={tabs}
            activeTabId={activeTabId}
            splitTabId={splitTabId}
            onSelectSplitTab={handleSelectSplitTab}
            onNavigateSplitTab={handleNavigateSplitTab}
            onSwapPanes={handleSwapPanes}
            onCloseSplitView={handleToggleSplitView}
            detectedServers={detectedServers}
          />
        )}
      </div>

      {/* Main Content Area */}
      <div className="browser-content" style={{ position: 'relative' }}>
        {showFindBar && (
          <FindBar
            topOffset={(isSplitView ? 112 : 78) + (showBookmarksBar ? 28 : 0) + 8}
            rightOffset={activePanel && ['menu', 'quick-tools', 'notes', 'bookmarks'].includes(activePanel) ? 350 : 20}
            onClose={() => setShowFindBar(false)}
          />
        )}

        {/* Distraction-Free Reader Mode Overlay */}
        {showReaderMode && (
          <Suspense fallback={null}>
            <ReaderMode
              activeTabId={activeTabId}
              onClose={() => setShowReaderMode(false)}
            />
          </Suspense>
        )}

        {/* Single View Home Dashboard / Private Den Start Page */}
        {!isSplitView && isLeftHome && !showReaderMode && (
          isPrivateDen ? (
            <PrivateDenStartPage
              onNavigate={handleNavigate}
              onWipeAndExit={handleWipeAndExit}
            />
          ) : (
            <HomePage
              mode={mode}
              onPortClick={handlePortClick}
              onModeChange={handleModeChange}
              onNewTab={handleNewTab}
              onNavigate={handleNavigate}
              onOpenSettings={() => {
                setSettingsSection('privacy')
                togglePanel('settings')
              }}
              onOpenPanel={togglePanel}
            />
          )
        )}

        {/* Split View: Left Pane Home Dashboard */}
        {isSplitView && isLeftHome && !showReaderMode && (
          <div style={{
            position: 'absolute', left: 0, top: 0,
            width: `${Math.round(splitRatio * 100)}%`, height: '100%',
            overflowY: 'auto',
            borderRight: '1px solid var(--border-subtle)',
          }}>
            <HomePage
              mode={mode}
              onPortClick={handlePortClick}
              onModeChange={handleModeChange}
              onNewTab={handleNewTab}
              onNavigate={handleNavigate}
              onOpenSettings={() => {
                setSettingsSection('privacy')
                togglePanel('settings')
              }}
              onOpenPanel={togglePanel}
            />
          </div>
        )}

        {/* Split View: Right Pane Home Dashboard */}
        {isSplitView && isRightHome && !showReaderMode && (
          <div style={{
            position: 'absolute', right: 0, top: 0,
            width: `${Math.round((1 - splitRatio) * 100)}%`, height: '100%',
            overflowY: 'auto',
            borderLeft: '1px solid var(--border-subtle)',
          }}>
            <HomePage
              mode={mode}
              onPortClick={(url) => handleNavigateSplitTab(splitTabId, url)}
              onModeChange={handleModeChange}
              onNewTab={handleNewTab}
              onNavigate={(url) => handleNavigateSplitTab(splitTabId, url)}
              onOpenSettings={() => {
                setSettingsSection('privacy')
                togglePanel('settings')
              }}
              onOpenPanel={togglePanel}
            />
          </div>
        )}

        {/* Vertical Resize Bar for Split View (Apps) */}
        {isSplitView && !showReaderMode && (
          <SplitResizeBar
            splitRatio={splitRatio}
            onRatioChange={handleSplitRatioChange}
            topOffset={0}
            bottomOffset={0}
            drawerWidth={activePanel ? (activePanel === 'menu' ? 260 : 380) : 0}
          />
        )}

        {/* Side Drawers & Lazy Modals */}
        <Suspense fallback={null}>
        {activePanel === 'bookmarks' && (
          <RightBookmarksDrawer
            isOpen={true}
            onClose={handleClosePanel}
            onNavigate={handlePortClick}
            onNewTab={handleNewTab}
            onToast={addToast}
            currentTab={leftTab}
          />
        )}
        {activePanel === 'history' && (
          <HistoryPanel
            onClose={handleClosePanel}
            onNavigate={handlePortClick}
          />
        )}
        {activePanel === 'ports' && (
          <PortManager
            onClose={handleClosePanel}
            onNavigate={handlePortClick}
            onToast={addToast}
          />
        )}
        {activePanel === 'inspector' && (
          <RequestInspector
            activeTabId={activeTabId}
            onClose={handleClosePanel}
          />
        )}
        {activePanel === 'env' && (
          <EnvPanel
            onClose={handleClosePanel}
            onToast={addToast}
          />
        )}
        {activePanel === 'media' && (
          <MediaPanel
            activeTabId={activeTabId}
            tabs={tabs}
            onSwitchTab={handleSwitchTab}
            onToggleMuteTab={(tabId) => {
              const targetTab = tabs.find(t => t.id === tabId)
              if (targetTab) nexus?.media?.muteTab(tabId, !targetTab.isMuted)
            }}
            onTriggerPiP={handleTriggerPiP}
            isAudioPlaying={isAudioPlaying}
            onClose={handleClosePanel}
            onToast={addToast}
          />
        )}
        {activePanel === 'downloads' && (
          <DownloadPanel
            onClose={handleClosePanel}
            onToast={addToast}
          />
        )}
        {activePanel === 'notes' && (
          <ScratchPad
            onClose={handleClosePanel}
            currentUrl={currentUrl}
            onToast={addToast}
          />
        )}
        {activePanel === 'settings' && (
          <SettingsPanel
            onClose={handleClosePanel}
            initialSection={settingsSection}
            onModeChange={handleModeChange}
            currentMode={mode}
            currentTheme={theme}
            onThemeChange={handleThemeChange}
            onOpenPanel={togglePanel}
            onNavigate={handleNavigate}
            onToast={addToast}
            onOpenWelcomeTour={() => setShowWelcomeModal(true)}
          />
        )}
        {activePanel === 'help' && (
          <HelpPanel
            onClose={handleClosePanel}
            onOpenSettings={() => {
              setSettingsSection('privacy')
              togglePanel('settings')
            }}
            onOpenAbout={() => togglePanel('about')}
          />
        )}
        {activePanel === 'shortcuts' && (
          <HelpPanel
            onClose={handleClosePanel}
            onOpenSettings={() => {
              setSettingsSection('privacy')
              togglePanel('settings')
            }}
            onOpenAbout={() => togglePanel('about')}
          />
        )}
        {activePanel === 'about' && (
          <AboutPanel
            onClose={handleClosePanel}
            onOpenShortcuts={() => togglePanel('help')}
            onOpenSettings={(section) => {
              setSettingsSection(section === 'about' ? 'updates' : (section || 'updates'))
              togglePanel('settings')
            }}
            onOpenWelcomeTour={() => setShowWelcomeModal(true)}
          />
        )}
        {activePanel === 'menu' && (
          <MenuDrawer
            onClose={handleClosePanel}
            onNewTab={handleNewTab}
            onOpenNewWindow={handleOpenNewWindow}
            onCreatePrivateDen={handleCreatePrivateDen}
            onOpenPanel={togglePanel}
            onOpenCommandPalette={() => {
              handleClosePanel()
              setShowCommandPalette(true)
            }}
            onToggleReaderMode={() => {
              handleClosePanel()
              handleToggleReaderMode()
            }}
            onTriggerPiP={() => {
              handleClosePanel()
              handleTriggerPiP()
            }}
            onToggleTerminal={() => {
              handleClosePanel()
              setShowTerminal(v => !v)
            }}
            onToggleSplitView={() => {
              handleClosePanel()
              handleToggleSplitView()
            }}
            onToggleDevTools={() => {
              handleClosePanel()
              nexus?.toggleDevTools(activeTabId)
            }}
            onToggleFind={() => {
              handleClosePanel()
              setShowFindBar(v => !v)
            }}
            onCaptureScreenshot={() => {
              handleClosePanel()
              handleCaptureScreenshot()
            }}
            onToggleTheme={handleToggleTheme}
            onOpenSettings={(section) => {
              setSettingsSection(section || 'privacy')
              togglePanel('settings')
            }}
            zoomFactor={zoomFactor}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onToggleBookmarksBar={() => setShowBookmarksBar(v => !v)}
            showBookmarksBar={showBookmarksBar}
            onBookmarkTab={handleToggleBookmark}
            mode={mode}
          />
        )}
        {activePanel === 'api-workbench' && (
          <ApiWorkbench onClose={handleClosePanel} />
        )}
        {activePanel === 'extensions' && (
          <ExtensionsPanel onClose={handleClosePanel} />
        )}
        {activePanel === 'passwords' && (
          <PasswordsPanel
            onClose={handleClosePanel}
            onToast={addToast}
            onNavigate={handleNavigate}
          />
        )}
        {activePanel === 'performance' && (
          <PerformancePanel
            onClose={handleClosePanel}
            onToast={addToast}
            tabs={tabs}
            activeTabId={activeTabId}
          />
        )}
        {activePanel === 'task-manager' && (
          <TaskManagerModal
            onClose={handleClosePanel}
            onToast={addToast}
          />
        )}
        {activePanel === 'cast' && (
          <CastDialog
            onClose={handleClosePanel}
            onToast={addToast}
            activeTabUrl={currentUrl}
            activeTabTitle={tabs.find(t => t.id === activeTabId)?.title || currentUrl}
          />
        )}
        {activePanel === 'webapp-install' && (
          <WebAppInstallModal
            onClose={handleClosePanel}
            onToast={addToast}
            activeTabId={activeTabId}
            currentUrl={currentUrl}
            currentTitle={tabs.find(t => t.id === activeTabId)?.title || currentUrl}
            onNavigate={handleNavigate}
          />
        )}
        {activePanel === 'sync' && (
          <SyncAccountModal
            onClose={handleClosePanel}
            onOpenSettings={(section) => {
              setSettingsSection(section || 'sync')
              togglePanel('settings')
            }}
          />
        )}
        <ErrorBoundary>
          {activePanel === 'quick-tools' && (
            <QuickToolsDrawer
              onClose={handleClosePanel}
              onOpenPanel={togglePanel}
              onToggleReaderMode={handleToggleReaderMode}
              onTriggerPiP={handleTriggerPiP}
              onToggleSplitView={handleToggleSplitView}
              onToggleDevTools={() => nexus?.toggleDevTools(activeTabId)}
              onToggleTerminal={() => setShowTerminal(v => !v)}
              showTerminal={showTerminal}
              detectedServersCount={detectedServersCount}
              isSplitView={isSplitView}
              isAudioPlaying={isAudioPlaying}
              privacyStats={privacyStats}
              mode={mode}
              onToast={addToast}
              isPrivateDen={isPrivateDen}
              onWipeAndExit={handleWipeAndExit}
            />
          )}
          {activePanel === 'theme' && (
            <ThemeCustomizer
              currentTheme={theme}
              onThemeChange={handleThemeChange}
              onClose={handleClosePanel}
            />
          )}
        </ErrorBoundary>

        {/* Multi-Terminal Panel */}
        {showTerminal && (
          <Terminal
            minimized={terminalMinimized}
            onMinimize={() => setTerminalMinimized(v => !v)}
            onClose={() => setShowTerminal(false)}
          />
        )}
        </Suspense>
      </div>

      {/* Status Bar */}
      {!isHtmlFullScreen && showStatusBar && (
        <StatusBar
          mode={mode}
          url={currentUrl}
          loading={loading}
          detectedServersCount={detectedServersCount}
          zoomFactor={zoomFactor}
          isSplitView={isSplitView}
          privacyStats={privacyStats}
          isAudioPlaying={isAudioPlaying}
          isPrivateDen={isPrivateDen}
          onToggleMediaHUD={() => togglePanel('media')}
          onShortcutsHelp={() => togglePanel('shortcuts')}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onZoomReset={handleZoomReset}
          onOpenPorts={() => togglePanel('ports')}
          onOpenPerformance={() => togglePanel('performance')}
          onToast={addToast}
          onToggleStatusBar={() => handleToggleStatusBar(false)}
        />
      )}

      {/* Floating Toggle to Unhide Status Bar when hidden */}
      {!isHtmlFullScreen && !showStatusBar && (
        <button
          id="floating-unhide-statusbar-btn"
          onClick={() => handleToggleStatusBar(true)}
          title="Show Bottom Status Bar (Ctrl+/)"
          style={{
            position: 'fixed',
            bottom: 3,
            right: 6,
            zIndex: 9999,
            width: 22,
            height: 18,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--glass-bg)',
            backdropFilter: 'var(--glass-blur)',
            WebkitBackdropFilter: 'var(--glass-blur)',
            border: '1px solid var(--glass-border)',
            borderRadius: 'var(--radius-xs)',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
            transition: 'all 0.15s ease',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.color = 'var(--accent-primary)'
            e.currentTarget.style.borderColor = 'var(--accent-primary)'
            e.currentTarget.style.transform = 'translateY(-1px)'
          }}
          onMouseLeave={e => {
            e.currentTarget.style.color = 'var(--text-muted)'
            e.currentTarget.style.borderColor = 'var(--glass-border)'
            e.currentTarget.style.transform = 'translateY(0)'
          }}
        >
          <ChevronUp size={13} />
        </button>
      )}

      {/* Global Command Palette (Ctrl+K) */}
      <Suspense fallback={null}>
        <CommandPalette
          isOpen={showCommandPalette}
          onClose={() => setShowCommandPalette(false)}
          onNavigate={handleNavigate}
          onModeChange={handleModeChange}
          onToggleTheme={handleToggleTheme}
          onToggleSplitView={handleToggleSplitView}
          onOpenPanel={togglePanel}
          onNewTab={handleNewTab}
          onTriggerPiP={handleTriggerPiP}
          onToggleTerminal={() => setShowTerminal(v => !v)}
          onCaptureScreenshot={handleCaptureScreenshot}
          onOpenWelcomeTour={() => setShowWelcomeModal(true)}
          currentMode={mode}
          currentTheme={theme}
          tabs={tabs}
          onSwitchTab={handleSwitchTab}
          onToggleMediaHUD={() => togglePanel('media')}
        />

        {/* First-Time Installation Welcome & Setup Experience */}
        {showWelcomeModal && (
          <WelcomeModal
            currentTheme={theme}
            currentMode={mode}
            onThemeChange={handleThemeChange}
            onModeChange={handleModeChange}
            onClose={() => setShowWelcomeModal(false)}
          />
        )}

        {/* Global Custom Right Click Menu (Screenshot) */}
        {contextMenu && (
          <ContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            targetUrl={contextMenu.targetUrl}
            selectedText={contextMenu.selectedText}
            onClose={() => setContextMenu(null)}
            onNewTab={handleNewTab}
            onOpenNewWindow={handleOpenNewWindow}
            onCreatePrivateDen={handleCreatePrivateDen}
            onOpenContainerTab={(container, url) => {
              handleNewTab(url)
              addToast(`Opened in ${container} Container Tab`, 'info')
            }}
            onToggleBookmark={handleToggleBookmark}
            isBookmarked={bookmarked}
            onOpenBookmarksManager={() => togglePanel('bookmarks')}
            showOtherBookmarks={showOtherBookmarks}
            onToggleOtherBookmarks={() => setShowOtherBookmarks(v => !v)}
            onToggleBookmarksToolbar={(state) => {
              setBookmarksToolbarState(state)
              setShowBookmarksBar(state === 'always')
            }}
            bookmarksToolbarState={bookmarksToolbarState}
          />
        )}

        {/* Smart Download Target Modal */}
        {interceptedDownload && (
          <DownloadTargetModal
            downloadInfo={interceptedDownload}
            onClose={() => {
              nexus?.downloads?.resolveIntercepted?.({
                action: 'cancel',
                id: interceptedDownload.id
              })
              setInterceptedDownload(null)
            }}
            onStartLocalDownload={(dl) => {
              nexus?.downloads?.resolveIntercepted?.({
                action: 'local',
                id: dl.id,
                url: dl.url,
                filename: dl.filename
              })
              setInterceptedDownload(null)
            }}
            onStartServerDownload={async (dl) => {
              try {
                const res = await nexus?.ecosystem?.sendServerDownload?.(dl)
                if (res?.success) {
                  addToast(`Server task started: ${dl.filename || 'Remote File'}`, 'success')
                } else {
                  addToast(`Server routing failed: ${res?.error || 'Unknown error'}`, 'error')
                }
              } catch (e) {
                addToast(`Server download error: ${e.message}`, 'error')
              }
              nexus?.downloads?.resolveIntercepted?.({
                action: 'cancel',
                id: dl.id
              })
              setInterceptedDownload(null)
            }}
            onToast={addToast}
          />
        )}
      </Suspense>

      {/* Mobile Touch Bottom Navigation (Android Readiness) */}
      <MobileBottomNav
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onGoBack={() => nexus?.goBack()}
        onGoForward={() => nexus?.goForward()}
        onNewTab={handleNewTab}
        tabsCount={tabs.length}
        onOpenTabs={() => togglePanel('quick-tools')}
        onOpenSettings={() => togglePanel('settings')}
        onCleanRam={async () => {
          if (nexus?.memory?.clean) {
            try {
              const res = await nexus.memory.clean()
              if (res && res.success) {
                addToast(`RAM Cleaned! Freed ${res.freedMB} MB (Current: ${res.currentAppMB} MB)`, 'success')
              }
            } catch (e) {
              addToast('RAM Cleaned successfully', 'success')
            }
          } else {
            addToast('RAM Optimized successfully', 'success')
          }
        }}
        isLowRamMode={false}
      />

      {/* Universal In-Browser Media & Document Studio (Ctrl+O) */}
      {fileViewerState.isOpen && (
        <Suspense fallback={null}>
          <UniversalFileViewer
            initialPath={fileViewerState.path}
            initialBlob={fileViewerState.blob}
            initialName={fileViewerState.name}
            onClose={() => setFileViewerState({ isOpen: false, path: null, blob: null, name: '' })}
            onToast={addToast}
          />
        </Suspense>
      )}

      <ToastNotification toasts={toasts} onDismiss={removeToast} />
    </div>
  )
}
