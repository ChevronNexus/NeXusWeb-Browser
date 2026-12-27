import React, { useState, useEffect, useRef, useMemo } from 'react'
import {
  BookOpen, X, Volume2, Pause, Square,
  Printer, Copy, Check, Type, Globe, FileText, AlignLeft, AlignJustify,
  ChevronDown, Sliders, RefreshCw
} from 'lucide-react'

const LICENSE_FREE_FONTS = [
  { id: 'inter', name: 'Inter', category: 'Modern Sans', family: '"Inter", sans-serif', desc: 'Crisp, high legibility neo-grotesque' },
  { id: 'merriweather', name: 'Merriweather', category: 'Editorial Serif', family: '"Merriweather", Georgia, serif', desc: 'Designed specifically for screen reading' },
  { id: 'lora', name: 'Lora', category: 'Contemporary Serif', family: '"Lora", serif', desc: 'Balanced literary curves and calligraphy' },
  { id: 'roboto-serif', name: 'Roboto Serif', category: 'Longform Serif', family: '"Roboto Serif", serif', desc: 'Refined readability for long articles' },
  { id: 'literata', name: 'Literata', category: 'E-Book Serif', family: '"Literata", Georgia, serif', desc: 'Designed for Google Play Books' },
  { id: 'playfair', name: 'Playfair Display', category: 'High-Contrast Serif', family: '"Playfair Display", serif', desc: 'Editorial elegance and character' },
  { id: 'plus-jakarta', name: 'Plus Jakarta Sans', category: 'Geometric Sans', family: '"Plus Jakarta Sans", sans-serif', desc: 'Clean, modern geometric aesthetic' },
  { id: 'open-sans', name: 'Open Sans', category: 'Neutral Sans', family: '"Open Sans", sans-serif', desc: 'Optimized for print, web, and mobile' },
  { id: 'source-serif', name: 'Source Serif 4', category: 'Scholarly Serif', family: '"Source Serif 4", serif', desc: 'Adobe open-source typeface' },
  { id: 'fira-code', name: 'Fira Code', category: 'Technical Mono', family: '"Fira Code", "JetBrains Mono", monospace', desc: 'Monospaced with programming ligatures' },
]

// Strict DOMParser allowlist sanitizer (prevents XSS inside the privileged Electron renderer!)
const ALLOWED_TAGS = new Set([
  'article', 'section', 'div', 'span', 'p', 'br', 'hr',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'strong', 'b', 'em', 'i', 'u', 's', 'mark', 'small', 'sub', 'sup', 'abbr', 'cite', 'q', 'time',
  'blockquote', 'pre', 'code', 'kbd', 'samp',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
  'figure', 'figcaption', 'img', 'a',
])
const DROP_WITH_CONTENT = new Set(['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'svg', 'math', 'form', 'button', 'input', 'select', 'textarea', 'canvas'])
const ALLOWED_ATTRS = new Set(['href', 'src', 'alt', 'title', 'colspan', 'rowspan', 'class', 'datetime', 'target', 'rel'])

function isSafeUrl(val, isImage = false) {
  const s = String(val || '').trim()
  if (!s) return false
  if (s.startsWith('#')) return !isImage
  if (isImage && /^data:image\/(png|jpe?g|gif|webp|avif);base64,/i.test(s)) return true
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch (e) {
    return false
  }
}

function sanitizeReaderHtml(rawHtml) {
  if (!rawHtml || typeof rawHtml !== 'string') return ''
  try {
    const doc = new DOMParser().parseFromString(rawHtml, 'text/html')
    const walk = (node) => {
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === 8) {
          child.remove()
          continue
        }
        if (child.nodeType !== 1) continue
        const tag = child.tagName.toLowerCase()
        if (DROP_WITH_CONTENT.has(tag)) {
          child.remove()
          continue
        }
        if (!ALLOWED_TAGS.has(tag)) {
          walk(child)
          while (child.firstChild) child.parentNode.insertBefore(child.firstChild, child)
          child.remove()
          continue
        }
        for (const attr of Array.from(child.attributes)) {
          const name = attr.name.toLowerCase()
          if (name.startsWith('on') || !ALLOWED_ATTRS.has(name)) {
            child.removeAttribute(attr.name)
            continue
          }
          if (name === 'href' && !isSafeUrl(attr.value, false)) {
            child.removeAttribute('href')
          } else if (name === 'src' && !isSafeUrl(attr.value, true)) {
            child.removeAttribute('src')
          } else if (name === 'class') {
            // Only keep internal reader styling classes
            const kept = attr.value.split(/\s+/).filter(c => c.startsWith('reader-')).join(' ')
            if (kept) child.setAttribute('class', kept)
            else child.removeAttribute('class')
          }
        }
        if (tag === 'a' && child.getAttribute('href')) {
          child.setAttribute('target', '_blank')
          child.setAttribute('rel', 'noopener noreferrer')
        }
        walk(child)
      }
    }
    walk(doc.body)
    return doc.body.innerHTML
  } catch (e) {
    return ''
  }
}

function htmlToPlainText(rawHtml) {
  if (!rawHtml) return ''
  try {
    const doc = new DOMParser().parseFromString(rawHtml, 'text/html')
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim()
  } catch (e) {
    return String(rawHtml).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  }
}

export default function ReaderMode({ activeTabId, onClose }) {
  const [article, setArticle] = useState(null)
  const [extractError, setExtractError] = useState('')
  const [loading, setLoading] = useState(true)
  const [viewMode, setViewMode] = useState('clean')
  const [fontSize, setFontSize] = useState(19)
  const [lineHeight, setLineHeight] = useState(1.85)
  const [maxWidth, setMaxWidth] = useState(780)
  const [selectedFont, setSelectedFont] = useState('merriweather')
  const [textAlign, setTextAlign] = useState('left')
  const [readerTheme, setReaderTheme] = useState('dark')
  const [scrollProgress, setScrollProgress] = useState(0)
  const [copied, setCopied] = useState(false)
  const [showFontMenu, setShowFontMenu] = useState(false)
  const [showAppearanceMenu, setShowAppearanceMenu] = useState(false)

  const [isSpeaking, setIsSpeaking] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [speechRate, setSpeechRate] = useState(1.0)
  const fontMenuRef = useRef(null)
  const appearanceMenuRef = useRef(null)
  const contentRef = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const persistReaderPref = (patch) => {
    try {
      window.nexus?.settings?.update?.(patch)
    } catch (e) {}
  }

  const extractContent = async () => {
    setLoading(true)
    setExtractError('')
    setScrollProgress(0)
    try {
      const res = await window.nexus?.readerMode?.extract(activeTabId)
      if (res?.success) {
        setArticle(res)
      } else {
        setArticle(null)
        setExtractError(res?.error || 'This page may contain dynamic client-rendered scripts or no long-form article text.')
      }
    } catch (e) {
      setArticle(null)
      setExtractError(e?.message || 'Unable to extract readable content from this page.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    window.nexus?.settings?.get?.().then(s => {
      if (s?.readerFont) setSelectedFont(s.readerFont)
      if (s?.readerFontSize) setFontSize(s.readerFontSize)
      if (s?.readerLineHeight) setLineHeight(s.readerLineHeight)
      if (s?.readerTheme) setReaderTheme(s.readerTheme)
      if (s?.readerMaxWidth) setMaxWidth(s.readerMaxWidth)
      if (s?.readerViewMode) setViewMode(s.readerViewMode)
    })
  }, [])

  useEffect(() => {
    extractContent()
    return () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    }
  }, [activeTabId])

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        stopSpeech()
        onCloseRef.current?.()
      }
    }
    window.addEventListener('keydown', handleKeyDown)

    const handleClickOutside = (e) => {
      if (fontMenuRef.current && !fontMenuRef.current.contains(e.target)) {
        setShowFontMenu(false)
      }
      if (appearanceMenuRef.current && !appearanceMenuRef.current.contains(e.target)) {
        setShowAppearanceMenu(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handleClickOutside)
      stopSpeech()
    }
  }, [])

  const sanitizedHtml = useMemo(() => {
    if (!article) return ''
    const raw = viewMode === 'full' ? (article.fullPageHtml || article.cleanHtml) : article.cleanHtml
    return sanitizeReaderHtml(raw)
  }, [article, viewMode])

  const handleScroll = (e) => {
    const el = e.target
    const total = el.scrollHeight - el.clientHeight
    setScrollProgress(total > 0 ? Math.min(100, Math.max(0, (el.scrollTop / total) * 100)) : 0)
  }

  const handleContentClick = (e) => {
    const anchor = e.target.closest?.('a')
    if (!anchor) return
    const href = anchor.getAttribute('href')
    if (!href || href.startsWith('#')) return
    e.preventDefault()
    if (isSafeUrl(href, false)) {
      window.nexus?.createTab?.(href)
      onClose?.()
    }
  }

  const startSpeech = () => {
    if (!('speechSynthesis' in window)) return
    if (isPaused) {
      window.speechSynthesis.resume()
      setIsPaused(false)
      setIsSpeaking(true)
      return
    }
    window.speechSynthesis.cancel()
    if (!article) return

    const bodyText = htmlToPlainText(sanitizedHtml)
    const plainText = `${article.title || ''}. ${article.byline ? `By ${article.byline}.` : ''} ${bodyText}`
    const utterance = new SpeechSynthesisUtterance(plainText)
    utterance.rate = speechRate
    utterance.onend = () => { setIsSpeaking(false); setIsPaused(false) }
    utterance.onerror = () => { setIsSpeaking(false); setIsPaused(false) }
    window.speechSynthesis.speak(utterance)
    setIsSpeaking(true)
    setIsPaused(false)
  }

  const pauseSpeech = () => {
    if ('speechSynthesis' in window && isSpeaking) {
      window.speechSynthesis.pause()
      setIsPaused(true)
      setIsSpeaking(false)
    }
  }

  const stopSpeech = () => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      setIsSpeaking(false)
      setIsPaused(false)
    }
  }

  const handleCopy = () => {
    if (!article) return
    const plain = `${article.title || ''}\n\n${htmlToPlainText(sanitizedHtml)}`
    navigator.clipboard.writeText(plain)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handlePrint = () => {
    if (!article) return
    const printWin = window.open('', '_blank', 'width=900,height=700')
    if (!printWin) {
      window.print()
      return
    }
    const safeTitle = String(article.title || 'Article').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const safeByline = String(article.byline || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    printWin.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${safeTitle}</title><style>body{font-family:Georgia,serif;max-width:720px;margin:40px auto;padding:0 24px;line-height:1.7;color:#111}img{max-width:100%;height:auto}pre{background:#f5f5f5;padding:12px;overflow:auto;border-radius:6px}blockquote{border-left:3px solid #999;margin:16px 0;padding-left:16px;color:#444}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:6px 8px}</style></head><body><h1>${safeTitle}</h1>${safeByline ? `<p><em>By ${safeByline}</em></p>` : ''}${sanitizedHtml}</body></html>`)
    printWin.document.close()
    printWin.focus()
    printWin.print()
  }

  const themes = {
    dark: { bg: '#0e111a', cardBg: 'rgba(20, 24, 38, 0.94)', text: '#e2e8f0', muted: '#94a3b8', border: 'rgba(255, 255, 255, 0.10)', accent: '#00d4ff', tagBg: 'rgba(0, 212, 255, 0.12)', hoverBg: 'rgba(255, 255, 255, 0.08)' },
    sepia: { bg: '#fbf0d9', cardBg: 'rgba(244, 232, 208, 0.96)', text: '#3d2e1e', muted: '#7a6652', border: 'rgba(61, 46, 30, 0.15)', accent: '#c05621', tagBg: 'rgba(192, 86, 33, 0.12)', hoverBg: 'rgba(61, 46, 30, 0.08)' },
    warm: { bg: '#faf8f5', cardBg: 'rgba(240, 237, 230, 0.96)', text: '#2d3748', muted: '#718096', border: 'rgba(0, 0, 0, 0.08)', accent: '#3182ce', tagBg: 'rgba(49, 130, 206, 0.12)', hoverBg: 'rgba(0, 0, 0, 0.05)' },
    light: { bg: '#ffffff', cardBg: 'rgba(248, 250, 252, 0.96)', text: '#0f172a', muted: '#64748b', border: 'rgba(0, 0, 0, 0.10)', accent: '#0284c7', tagBg: 'rgba(2, 132, 199, 0.12)', hoverBg: 'rgba(0, 0, 0, 0.06)' },
    oled: { bg: '#000000', cardBg: 'rgba(12, 12, 12, 0.96)', text: '#f1f5f9', muted: '#64748b', border: 'rgba(255, 255, 255, 0.15)', accent: '#38bdf8', tagBg: 'rgba(56, 189, 248, 0.15)', hoverBg: 'rgba(255, 255, 255, 0.10)' },
  }[readerTheme] || { bg: '#0e111a', cardBg: 'rgba(20, 24, 38, 0.94)', text: '#e2e8f0', muted: '#94a3b8', border: 'rgba(255, 255, 255, 0.10)', accent: '#00d4ff', tagBg: 'rgba(0, 212, 255, 0.12)', hoverBg: 'rgba(255, 255, 255, 0.08)' }

  const activeFontObj = LICENSE_FREE_FONTS.find(f => f.id === selectedFont) || LICENSE_FREE_FONTS[0]

  return (
    <div
      className="reader-mode-full-overlay"
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: themes.bg,
        color: themes.text,
        zIndex: 9000,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        animation: 'fadeIn 0.18s ease',
      }}
    >
      <style>{`
        .reader-content-body p { margin-bottom: 1.05em; }
        .reader-content-body h1, .reader-content-body h2, .reader-content-body h3, .reader-content-body h4 { margin: 1.45em 0 0.55em; line-height: 1.3; font-weight: 700; }
        .reader-content-body ul, .reader-content-body ol { margin: 0.9em 0 1.1em 1.5em; }
        .reader-content-body li { margin-bottom: 0.35em; }
        .reader-content-body blockquote { margin: 1.2em 0; padding: 0.6em 1em; border-left: 3px solid ${themes.accent}; opacity: 0.92; font-style: italic; }
        .reader-content-body pre { margin: 1.2em 0; padding: 14px 16px; border-radius: 8px; overflow-x: auto; background: ${themes.hoverBg}; border: 1px solid ${themes.border}; font-family: "JetBrains Mono", "Fira Code", monospace; font-size: 0.85em; }
        .reader-content-body code { font-family: "JetBrains Mono", "Fira Code", monospace; font-size: 0.88em; }
        .reader-content-body img { max-width: 100%; height: auto; border-radius: 8px; }
        .reader-content-body .reader-img-wrap { text-align: center; margin: 1.4em 0; }
        .reader-content-body .reader-table-wrap { overflow-x: auto; margin: 1.2em 0; }
        .reader-content-body table { width: 100%; border-collapse: collapse; }
        .reader-content-body th, .reader-content-body td { border: 1px solid ${themes.border}; padding: 8px 10px; text-align: left; }
        .reader-content-body a { color: ${themes.accent}; text-decoration: underline; text-underline-offset: 2px; }
        .reader-content-body hr { margin: 2em 0; border: none; border-top: 1px solid ${themes.border}; }
      `}</style>

      {/* Scroll Progress Bar */}
      <div style={{
        height: 3, width: `${scrollProgress}%`, background: themes.accent,
        position: 'absolute', top: 0, left: 0, zIndex: 9002, transition: 'width 0.08s ease',
      }} />

      {/* Control Header */}
      <div style={{
        minHeight: 54, backgroundColor: themes.cardBg, borderBottom: `1px solid ${themes.border}`,
        display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
        gap: 8, padding: '8px 16px', zIndex: 9001, userSelect: 'none', flexShrink: 0,
      }}>
        {/* Left: Mode Switcher */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', background: themes.hoverBg, border: `1px solid ${themes.border}`, borderRadius: 8, padding: 2 }}>
            {[
              { id: 'clean', label: 'Clean Article', icon: FileText, title: 'Distraction-free article extraction' },
              { id: 'full', label: 'Full Webpage', icon: Globe, title: 'Complete cleaned webpage content' },
            ].map(m => {
              const Icon = m.icon
              return (
                <button
                  key={m.id}
                  onClick={() => { setViewMode(m.id); persistReaderPref({ readerViewMode: m.id }) }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6, padding: '5px 11px',
                    fontSize: 11.5, fontWeight: 600, borderRadius: 6, border: 'none', cursor: 'pointer',
                    background: viewMode === m.id ? themes.accent : 'transparent',
                    color: viewMode === m.id ? (readerTheme === 'dark' || readerTheme === 'oled' ? '#000000' : '#ffffff') : themes.muted,
                  }}
                  title={m.title}
                >
                  <Icon size={13} />
                  <span>{m.label}</span>
                </button>
              )
            })}
          </div>

          <button
            onClick={extractContent}
            style={{ border: `1px solid ${themes.border}`, background: 'transparent', color: themes.muted, padding: '6px 8px', borderRadius: 6, cursor: 'pointer', display: 'flex', alignItems: 'center' }}
            title="Reload & re-extract page content"
          >
            <RefreshCw size={13} className={loading ? 'spin' : ''} />
          </button>
        </div>

        {/* Center: Typography & Theme */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <div ref={fontMenuRef} style={{ position: 'relative' }}>
            <button
              onClick={() => setShowFontMenu(v => !v)}
              style={{
                display: 'flex', alignItems: 'center', gap: 7, padding: '6px 11px',
                background: showFontMenu ? themes.tagBg : themes.hoverBg,
                border: `1px solid ${showFontMenu ? themes.accent : themes.border}`,
                borderRadius: 7, color: themes.text, cursor: 'pointer', fontSize: 12, fontWeight: 600, fontFamily: activeFontObj.family,
              }}
              title="Select reading font"
            >
              <Type size={14} style={{ color: themes.accent }} />
              <span>{activeFontObj.name}</span>
              <ChevronDown size={13} style={{ color: themes.muted }} />
            </button>

            {showFontMenu && (
              <div style={{
                position: 'absolute', top: 'calc(100% + 8px)', left: '50%', transform: 'translateX(-50%)',
                width: 300, maxHeight: 380, overflowY: 'auto', backgroundColor: themes.cardBg,
                border: `1px solid ${themes.border}`, borderRadius: 12, boxShadow: '0 16px 40px rgba(0,0,0,0.65)', padding: 8, zIndex: 9999,
              }}>
                {LICENSE_FREE_FONTS.map(f => (
                  <div
                    key={f.id}
                    onClick={() => { setSelectedFont(f.id); persistReaderPref({ readerFont: f.id }); setShowFontMenu(false) }}
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px',
                      borderRadius: 8, background: selectedFont === f.id ? themes.tagBg : 'transparent',
                      border: selectedFont === f.id ? `1px solid ${themes.accent}` : '1px solid transparent', cursor: 'pointer',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 600, color: themes.text, fontFamily: f.family }}>{f.name}</div>
                      <div style={{ fontSize: 10, color: themes.muted }}>{f.category} · {f.desc}</div>
                    </div>
                    {selectedFont === f.id && <Check size={14} style={{ color: themes.accent }} />}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', background: themes.hoverBg, border: `1px solid ${themes.border}`, borderRadius: 7, padding: '2px 4px' }}>
            <button onClick={() => setFontSize(s => { const n = Math.max(14, s - 1); persistReaderPref({ readerFontSize: n }); return n })} style={{ border: 'none', background: 'transparent', color: themes.text, padding: '4px 7px', cursor: 'pointer', fontSize: 11, fontWeight: 700 }} title="Decrease font size">A-</button>
            <span style={{ fontSize: 11, fontWeight: 600, color: themes.muted, minWidth: 24, textAlign: 'center' }}>{fontSize}</span>
            <button onClick={() => setFontSize(s => { const n = Math.min(32, s + 1); persistReaderPref({ readerFontSize: n }); return n })} style={{ border: 'none', background: 'transparent', color: themes.text, padding: '4px 7px', cursor: 'pointer', fontSize: 12, fontWeight: 700 }} title="Increase font size">A+</button>
          </div>

          {/* Layout & Speech Tuning Popover */}
          <div ref={appearanceMenuRef} style={{ position: 'relative' }}>
            <button
              onClick={() => setShowAppearanceMenu(v => !v)}
              style={{
                display: 'flex', alignItems: 'center', gap: 5, padding: '6px 9px',
                background: showAppearanceMenu ? themes.tagBg : themes.hoverBg,
                border: `1px solid ${showAppearanceMenu ? themes.accent : themes.border}`,
                borderRadius: 7, color: themes.text, cursor: 'pointer', fontSize: 11.5, fontWeight: 600,
              }}
              title="Width, Line Height & Speech Speed"
            >
              <Sliders size={13} style={{ color: themes.accent }} />
            </button>

            {showAppearanceMenu && (
              <div style={{
                position: 'absolute', top: 'calc(100% + 8px)', left: '50%', transform: 'translateX(-50%)',
                width: 240, backgroundColor: themes.cardBg, border: `1px solid ${themes.border}`,
                borderRadius: 12, boxShadow: '0 16px 40px rgba(0,0,0,0.65)', padding: 12, zIndex: 9999,
                display: 'flex', flexDirection: 'column', gap: 10, fontSize: 11,
              }}>
                <div>
                  <div style={{ color: themes.muted, marginBottom: 4, fontWeight: 600 }}>Column Width</div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {[{ l: 'Narrow', v: 640 }, { l: 'Medium', v: 780 }, { l: 'Wide', v: 980 }].map(opt => (
                      <button key={opt.v} onClick={() => { setMaxWidth(opt.v); persistReaderPref({ readerMaxWidth: opt.v }) }}
                        style={{ flex: 1, padding: '4px 0', borderRadius: 6, border: `1px solid ${maxWidth === opt.v ? themes.accent : themes.border}`, background: maxWidth === opt.v ? themes.tagBg : 'transparent', color: themes.text, cursor: 'pointer', fontSize: 11 }}>
                        {opt.l}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div style={{ color: themes.muted, marginBottom: 4, fontWeight: 600 }}>Line Spacing ({lineHeight.toFixed(2)})</div>
                  <input type="range" min="1.3" max="2.4" step="0.05" value={lineHeight}
                    onChange={e => { const n = Number(e.target.value); setLineHeight(n); persistReaderPref({ readerLineHeight: n }) }}
                    style={{ width: '100%', accentColor: themes.accent }} />
                </div>
                <div>
                  <div style={{ color: themes.muted, marginBottom: 4, fontWeight: 600 }}>Speech Speed ({speechRate.toFixed(1)}x)</div>
                  <input type="range" min="0.7" max="2.0" step="0.1" value={speechRate}
                    onChange={e => setSpeechRate(Number(e.target.value))}
                    style={{ width: '100%', accentColor: themes.accent }} />
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', background: themes.hoverBg, border: `1px solid ${themes.border}`, borderRadius: 7, padding: 2 }}>
            <button onClick={() => setTextAlign('left')} style={{ border: 'none', background: textAlign === 'left' ? themes.tagBg : 'transparent', color: textAlign === 'left' ? themes.accent : themes.muted, padding: '4px 6px', borderRadius: 5, cursor: 'pointer', display: 'flex' }} title="Align Left"><AlignLeft size={13} /></button>
            <button onClick={() => setTextAlign('justify')} style={{ border: 'none', background: textAlign === 'justify' ? themes.tagBg : 'transparent', color: textAlign === 'justify' ? themes.accent : themes.muted, padding: '4px 6px', borderRadius: 5, cursor: 'pointer', display: 'flex' }} title="Justify Text"><AlignJustify size={13} /></button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: themes.hoverBg, border: `1px solid ${themes.border}`, borderRadius: 8, padding: '3px 6px' }}>
            {[
              { id: 'dark', bg: '#0e111a', border: '#38bdf8', label: 'Dark Obsidian' },
              { id: 'sepia', bg: '#fbf0d9', border: '#c05621', label: 'Sepia Paper' },
              { id: 'warm', bg: '#faf8f5', border: '#718096', label: 'Warm Cream' },
              { id: 'light', bg: '#ffffff', border: '#0284c7', label: 'Clean Light' },
              { id: 'oled', bg: '#000000', border: '#ffffff', label: 'OLED Pitch Black' },
            ].map(t => (
              <div
                key={t.id}
                onClick={() => { setReaderTheme(t.id); persistReaderPref({ readerTheme: t.id }) }}
                style={{
                  width: 17, height: 17, borderRadius: '50%', backgroundColor: t.bg,
                  border: readerTheme === t.id ? `2px solid ${t.border}` : '1px solid rgba(128,128,128,0.4)',
                  cursor: 'pointer', transform: readerTheme === t.id ? 'scale(1.15)' : 'scale(1)',
                }}
                title={t.label}
              />
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: themes.hoverBg, border: `1px solid ${themes.border}`, borderRadius: 7, padding: '2px 6px' }}>
            {!isSpeaking ? (
              <button onClick={startSpeech} disabled={!article} style={{ border: 'none', background: 'transparent', color: themes.accent, cursor: article ? 'pointer' : 'default', opacity: article ? 1 : 0.4, display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, padding: '4px 6px' }} title="Listen to Article (Text-to-Speech)">
                <Volume2 size={14} /><span>Listen</span>
              </button>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button onClick={pauseSpeech} style={{ border: 'none', background: 'transparent', color: themes.accent, cursor: 'pointer', padding: 4 }} title="Pause speech"><Pause size={13} /></button>
                <button onClick={stopSpeech} style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', padding: 4 }} title="Stop speech"><Square size={13} /></button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button onClick={handleCopy} disabled={!article} style={{ border: `1px solid ${themes.border}`, background: themes.hoverBg, color: themes.text, padding: '6px 10px', borderRadius: 7, cursor: article ? 'pointer' : 'default', opacity: article ? 1 : 0.4, display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600 }} title="Copy clean text">
            {copied ? <Check size={13} style={{ color: '#22c55e' }} /> : <Copy size={13} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button onClick={handlePrint} disabled={!article} style={{ border: `1px solid ${themes.border}`, background: themes.hoverBg, color: themes.text, padding: '6px 8px', borderRadius: 7, cursor: article ? 'pointer' : 'default', opacity: article ? 1 : 0.4, display: 'flex', alignItems: 'center' }} title="Print Clean Article">
            <Printer size={14} />
          </button>
          <button onClick={onClose} style={{ border: 'none', background: 'transparent', color: themes.muted, padding: 6, borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', marginLeft: 4 }} title="Exit Reader Mode (Esc)">
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Reading Canvas */}
      <div
        ref={contentRef}
        onScroll={handleScroll}
        onClick={handleContentClick}
        style={{
          flex: 1, overflowY: 'auto', padding: '40px 24px 80px',
          display: 'flex', justifyContent: 'center', fontFamily: activeFontObj.family,
          lineHeight, scrollbarWidth: 'thin',
        }}
      >
        <div style={{ width: '100%', maxWidth }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '120px 0', color: themes.muted }}>
              <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <BookOpen size={20} style={{ color: themes.accent }} />
                <span>Extracting page content...</span>
              </div>
              <div style={{ fontSize: 12 }}>Parsing structured webpage layout</div>
            </div>
          ) : !article ? (
            <div style={{ textAlign: 'center', padding: '120px 0', color: themes.muted }}>
              <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>Unable to extract readable content</div>
              <div style={{ fontSize: 12, maxWidth: 380, margin: '0 auto 16px' }}>{extractError}</div>
              <button onClick={extractContent} style={{ padding: '7px 16px', background: themes.accent, border: 'none', borderRadius: 6, color: readerTheme === 'dark' || readerTheme === 'oled' ? '#000000' : '#ffffff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                Retry Extraction
              </button>
            </div>
          ) : (
            <article style={{ textAlign }}>
              <header style={{ marginBottom: 36, paddingBottom: 24, borderBottom: `1px solid ${themes.border}` }}>
                {article.siteName && (
                  <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: themes.accent, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Globe size={13} />
                    <span>{article.siteName}</span>
                    <span>•</span>
                    <span style={{ color: themes.muted, textTransform: 'none', fontWeight: 500 }}>{article.readingTimeMinutes} min read ({article.wordCount} words)</span>
                  </div>
                )}
                <h1 style={{ fontSize: fontSize * 1.75, fontWeight: 700, lineHeight: 1.25, letterSpacing: '-0.02em', color: themes.text, marginBottom: 16, fontFamily: activeFontObj.family }}>
                  {article.title}
                </h1>
                {article.byline && (
                  <div style={{ fontSize: 13, color: themes.muted, fontStyle: 'italic' }}>By {article.byline}</div>
                )}
              </header>

              {article.leadImg && viewMode === 'clean' && isSafeUrl(article.leadImg, true) && (
                <div style={{ marginBottom: 32, textAlign: 'center' }}>
                  <img src={article.leadImg} alt="" style={{ maxWidth: '100%', borderRadius: 12, boxShadow: '0 8px 30px rgba(0,0,0,0.25)' }} onError={e => { e.target.style.display = 'none' }} />
                </div>
              )}

              <div
                className="reader-content-body"
                style={{ fontSize, color: themes.text }}
                dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
              />

              {article.url && isSafeUrl(article.url, false) && (
                <footer style={{ marginTop: 60, paddingTop: 24, borderTop: `1px solid ${themes.border}`, fontSize: 12, color: themes.muted }}>
                  <div>Original Source: <a href={article.url} target="_blank" rel="noopener noreferrer" style={{ color: themes.accent, textDecoration: 'none' }}>{article.url}</a></div>
                </footer>
              )}
            </article>
          )}
        </div>
      </div>
    </div>
  )
}
