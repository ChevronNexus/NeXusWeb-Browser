import React, { useState, useEffect, useRef } from 'react'
import mammoth from 'mammoth'
import heic2any from 'heic2any'
import {
  X, FileText, Image as ImageIcon, Music, Video, Download, RotateCw,
  ZoomIn, ZoomOut, Maximize2, Minimize2, Volume2, VolumeX, Play, Pause,
  RefreshCw, Copy, Check, Eye, Sun, Moon, Sparkles, FolderOpen, Printer,
  FlipHorizontal, FlipVertical, Search, Type
} from 'lucide-react'

const nexus = window.nexus

const DOCX_ALLOWED_TAGS = new Set([
  'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BR', 'HR',
  'STRONG', 'B', 'EM', 'I', 'U', 'S', 'DEL', 'SUB', 'SUP', 'MARK',
  'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE',
  'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD',
  'A', 'IMG', 'SPAN', 'DIV',
])

function isSafeDocxHref(urlStr) {
  try {
    const u = new URL(urlStr, 'https://example.invalid')
    return u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:'
  } catch {
    return false
  }
}

function isSafeDocxImgSrc(urlStr) {
  const trimmed = String(urlStr || '').trim()
  if (/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(trimmed)) return true
  try {
    const u = new URL(trimmed)
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

function sanitizeDocxHtml(rawHtml) {
  if (typeof DOMParser === 'undefined') return ''
  const doc = new DOMParser().parseFromString(String(rawHtml || ''), 'text/html')
  const walk = (node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.COMMENT_NODE) {
        child.remove()
        continue
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue
      const tag = child.tagName.toUpperCase()
      if (!DOCX_ALLOWED_TAGS.has(tag)) {
        if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'FORM', 'INPUT', 'BUTTON'].includes(tag)) {
          child.remove()
        } else {
          walk(child)
          child.replaceWith(...Array.from(child.childNodes))
        }
        continue
      }
      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase()
        if (tag === 'A' && name === 'href' && isSafeDocxHref(attr.value)) {
          child.setAttribute('rel', 'noopener noreferrer')
          child.setAttribute('target', '_blank')
          continue
        }
        if (tag === 'IMG' && (name === 'alt' || (name === 'src' && isSafeDocxImgSrc(attr.value)))) {
          continue
        }
        if ((tag === 'TD' || tag === 'TH') && (name === 'colspan' || name === 'rowspan')) {
          continue
        }
        child.removeAttribute(attr.name)
      }
      walk(child)
    }
  }
  walk(doc.body)
  return doc.body.innerHTML
}

export default function UniversalFileViewer({
  initialPath = null,
  initialBlob = null,
  initialName = '',
  onClose,
  onToast
}) {
  const [fileInfo, setFileInfo] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [activeTab, setActiveTab] = useState('view') // 'view' | 'raw' | 'details'

  // Image Controls State
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [flipH, setFlipH] = useState(false)
  const [flipV, setFlipV] = useState(false)
  const [invertColors, setInvertColors] = useState(false)
  const [isPanning, setIsPanning] = useState(false)
  const [panPosition, setPanPosition] = useState({ x: 0, y: 0 })
  const [startPan, setStartPan] = useState({ x: 0, y: 0 })
  const [heicConvertedUrl, setHeicConvertedUrl] = useState(null)

  // Document Controls State
  const [docHtml, setDocHtml] = useState('')
  const [docError, setDocError] = useState(null)
  const [docTheme, setDocTheme] = useState('dark') // 'dark' | 'sepia' | 'light'
  const [fontSize, setFontSize] = useState(15)
  const [lineWrap, setLineWrap] = useState(true)
  const [copied, setCopied] = useState(false)

  // Audio / Video Visualizer State
  const [isPlaying, setIsPlaying] = useState(false)
  const [playbackSpeed, setPlaybackSpeed] = useState(1)
  const [audioVolume, setAudioVolume] = useState(1)
  const [isMuted, setIsMuted] = useState(false)
  const [capturedFrame, setCapturedFrame] = useState(null)

  const mediaRef = useRef(null)
  const canvasRef = useRef(null)
  const audioContextRef = useRef(null)
  const analyserRef = useRef(null)
  const animationFrameRef = useRef(null)

  // Load File
  const loadFile = async (filePath, rawBlob = null, customName = '') => {
    setLoading(true)
    setError(null)
    setZoom(1)
    setRotation(0)
    setFlipH(false)
    setFlipV(false)
    setInvertColors(false)
    setPanPosition({ x: 0, y: 0 })
    setHeicConvertedUrl(null)
    setDocHtml('')
    setDocError(null)

    try {
      if (filePath) {
        const res = await nexus?.fileViewer?.readFile(filePath)
        if (!res || !res.success) {
          throw new Error(res?.error || 'Failed to read file from disk')
        }
        setFileInfo(res)
        await processFileContent(res)
      } else if (rawBlob) {
        const ext = (customName.split('.').pop() || 'dat').toLowerCase()
        const isText = ['txt', 'md', 'json', 'csv', 'log', 'rtf', 'html', 'xml', 'js', 'py'].includes(ext)
        const info = {
          name: customName || 'Unsaved File',
          path: null,
          ext,
          size: rawBlob.size,
          mtime: Date.now(),
          isText,
          textContent: isText ? await rawBlob.text() : null,
          blob: rawBlob,
          uri: URL.createObjectURL(rawBlob)
        }
        setFileInfo(info)
        await processFileContent(info)
      }
    } catch (err) {
      console.error('[UniversalFileViewer] Load error:', err)
      setError(err.message || 'Failed to load file')
    } finally {
      setLoading(false)
    }
  }

  const processFileContent = async (info) => {
    const ext = info.ext.toLowerCase()

    // 1. Word Documents (.docx, .doc)
    if (ext === 'docx' || ext === 'doc') {
      try {
        let arrayBuffer
        if (info.base64Content) {
          const binaryString = window.atob(info.base64Content)
          const len = binaryString.length
          const bytes = new Uint8Array(len)
          for (let i = 0; i < len; i++) {
            bytes[i] = binaryString.charCodeAt(i)
          }
          arrayBuffer = bytes.buffer
        } else if (info.blob) {
          arrayBuffer = await info.blob.arrayBuffer()
        }

        if (arrayBuffer) {
          const result = await mammoth.convertToHtml({ arrayBuffer })
          setDocHtml(sanitizeDocxHtml(result.value || '<p><em>Empty Word Document</em></p>'))
        }
      } catch (docErr) {
        console.error('[UniversalFileViewer] Mammoth conversion error:', docErr)
        setDocHtml('')
        setDocError(`Failed to parse Word document: ${docErr?.message || 'Unknown error'}`)
      }
    }

    // 2. iPhone HEIC / HEIF Images
    if (ext === 'heic' || ext === 'heif') {
      try {
        let blob = info.blob
        if (!blob && info.base64Content) {
          const byteCharacters = atob(info.base64Content)
          const byteNumbers = new Array(byteCharacters.length)
          for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i)
          }
          const byteArray = new Uint8Array(byteNumbers)
          blob = new Blob([byteArray], { type: 'image/heic' })
        }

        if (blob) {
          const conversionResult = await heic2any({
            blob,
            toType: 'image/jpeg',
            quality: 0.92
          })
          const finalBlob = Array.isArray(conversionResult) ? conversionResult[0] : conversionResult
          const convertedUrl = URL.createObjectURL(finalBlob)
          setHeicConvertedUrl(convertedUrl)
        }
      } catch (heicErr) {
        console.error('[UniversalFileViewer] HEIC conversion error:', heicErr)
        setError(`HEIC Decoder Notice: ${heicErr.message}`)
      }
    }
  }

  useEffect(() => {
    if (initialPath || initialBlob) {
      loadFile(initialPath, initialBlob, initialName)
    }
  }, [initialPath, initialBlob, initialName])

  // Audio Visualizer Setup
  useEffect(() => {
    if (!mediaRef.current || !canvasRef.current) return
    const mediaElem = mediaRef.current
    const ext = fileInfo?.ext?.toLowerCase()
    const isAudioOrVideo = ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'mp4', 'mov', 'webm', 'mkv', 'hevc'].includes(ext)

    if (isAudioOrVideo && !audioContextRef.current) {
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext
        const ctx = new AudioContext()
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 128
        const source = ctx.createMediaElementSource(mediaElem)
        source.connect(analyser)
        analyser.connect(ctx.destination)

        audioContextRef.current = ctx
        analyserRef.current = analyser

        const canvas = canvasRef.current
        const canvasCtx = canvas.getContext('2d')
        const bufferLength = analyser.frequencyBinCount
        const dataArray = new Uint8Array(bufferLength)

        const draw = () => {
          animationFrameRef.current = requestAnimationFrame(draw)
          analyser.getByteFrequencyData(dataArray)
          canvasCtx.clearRect(0, 0, canvas.width, canvas.height)

          const barWidth = (canvas.width / bufferLength) * 2
          let barHeight
          let x = 0

          for (let i = 0; i < bufferLength; i++) {
            barHeight = (dataArray[i] / 255) * canvas.height
            const gradient = canvasCtx.createLinearGradient(0, canvas.height, 0, 0)
            gradient.addColorStop(0, '#00d4ff')
            gradient.addColorStop(0.5, '#3b82f6')
            gradient.addColorStop(1, '#a855f7')

            canvasCtx.fillStyle = gradient
            canvasCtx.fillRect(x, canvas.height - barHeight, barWidth - 1, barHeight)
            x += barWidth
          }
        }

        draw()
      } catch (e) {
        console.warn('[UniversalFileViewer] Audio visualizer setup notice:', e.message)
      }
    }

    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current)
    }
  }, [fileInfo])

  // Open native file dialog
  const handleOpenAnother = async () => {
    try {
      const res = await nexus?.fileViewer?.openFileDialog()
      if (res && !res.canceled && res.filePaths && res.filePaths.length > 0) {
        loadFile(res.filePaths[0])
      }
    } catch (e) {
      onToast?.('Failed to open file dialog', 'error')
    }
  }

  // Native Frame Capture for Videos
  const handleCaptureFrame = () => {
    if (!mediaRef.current) return
    const video = mediaRef.current
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 1920
    canvas.height = video.videoHeight || 1080
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const dataUrl = canvas.toDataURL('image/png')
    setCapturedFrame(dataUrl)
    onToast?.('Captured video frame at full resolution!', 'success')
  }

  // Export / Convert Image Format
  const handleExportImage = async (targetFormat = 'png') => {
    try {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.src = heicConvertedUrl || (fileInfo?.base64Content ? `data:image/${fileInfo.ext};base64,${fileInfo.base64Content}` : fileInfo?.uri)
      img.onload = async () => {
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth || img.width
        canvas.height = img.naturalHeight || img.height
        const ctx = canvas.getContext('2d')

        if (rotation !== 0) {
          ctx.translate(canvas.width / 2, canvas.height / 2)
          ctx.rotate((rotation * Math.PI) / 180)
          ctx.drawImage(img, -canvas.width / 2, -canvas.height / 2)
        } else {
          ctx.drawImage(img, 0, 0)
        }

        const mime = targetFormat === 'png' ? 'image/png' : (targetFormat === 'webp' ? 'image/webp' : 'image/jpeg')
        const base64 = canvas.toDataURL(mime, 0.95).split(',')[1]
        const defaultName = (fileInfo?.name?.replace(/\.[^/.]+$/, '') || 'export') + `.${targetFormat}`

        const saveRes = await nexus?.fileViewer?.saveFile({
          defaultName,
          base64Data: base64,
          filterName: `${targetFormat.toUpperCase()} Image`,
          extension: targetFormat
        })

        if (saveRes?.success) {
          onToast?.(`Exported image to ${saveRes.filePath}`, 'success')
        }
      }
    } catch (e) {
      onToast?.(`Export failed: ${e.message}`, 'error')
    }
  }

  // Pan Image Handlers
  const handleMouseDown = (e) => {
    if (zoom <= 1) return
    setIsPanning(true)
    setStartPan({ x: e.clientX - panPosition.x, y: e.clientY - panPosition.y })
  }

  const handleMouseMove = (e) => {
    if (!isPanning) return
    setPanPosition({
      x: e.clientX - startPan.x,
      y: e.clientY - startPan.y
    })
  }

  const handleMouseUp = () => setIsPanning(false)

  const ext = fileInfo?.ext?.toLowerCase() || ''
  const isImage = ['jpg', 'jpeg', 'png', 'gif', 'svg', 'webp', 'bmp', 'ico', 'heic', 'heif', 'avif'].includes(ext)
  const isAudio = ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac'].includes(ext)
  const isVideo = ['mp4', 'mov', 'webm', 'mkv', 'avi', 'hevc'].includes(ext)
  const isDoc = ['docx', 'doc', 'pdf'].includes(ext)
  const isTextCode = fileInfo?.isText || ['txt', 'md', 'json', 'csv', 'log', 'rtf', 'html', 'xml', 'js', 'py', 'c', 'cpp', 'cs', 'rs', 'go', 'java', 'sql', 'sh', 'bat', 'cmd', 'ps1', 'ini', 'env', 'yml', 'yaml', 'toml'].includes(ext)

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(5, 7, 15, 0.94)',
        backdropFilter: 'blur(20px)',
        display: 'flex',
        flexDirection: 'column',
        animation: 'fadeIn 0.2s ease',
        userSelect: 'none',
      }}
      onMouseUp={handleMouseUp}
    >
      {/* ── Top Studio Toolbar ── */}
      <div
        style={{
          height: 52,
          borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
          background: 'rgba(15, 23, 42, 0.85)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 16px',
          gap: 12,
        }}
      >
        {/* Left: File Badge & Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 200 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: 'linear-gradient(135deg, rgba(0, 212, 255, 0.2), rgba(168, 85, 247, 0.2))',
              border: '1px solid rgba(0, 212, 255, 0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#00d4ff',
            }}
          >
            {isImage ? <ImageIcon size={16} /> : isAudio ? <Music size={16} /> : isVideo ? <Video size={16} /> : <FileText size={16} />}
          </div>

          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {fileInfo?.name || 'Pro Media & Document Studio'}
              </span>
              {ext && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    padding: '1px 6px',
                    borderRadius: 4,
                    background: 'rgba(0, 212, 255, 0.15)',
                    color: '#00d4ff',
                    border: '1px solid rgba(0, 212, 255, 0.3)',
                    textTransform: 'uppercase',
                  }}
                >
                  {ext}
                </span>
              )}
            </div>
            {fileInfo?.size && (
              <div style={{ fontSize: 11, color: '#94a3b8' }}>
                {(fileInfo.size / (1024 * 1024)).toFixed(2)} MB · Universal Studio Engine
              </div>
            )}
          </div>
        </div>

        {/* Center: Contextual Tool Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Image Toolbar */}
          {isImage && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.05)', padding: '4px 8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)' }}>
              <button
                onClick={() => setZoom(prev => Math.max(0.2, Number((prev - 0.2).toFixed(1))))}
                className="glass-btn"
                style={{ padding: '5px 7px' }}
                title="Zoom Out"
              >
                <ZoomOut size={14} />
              </button>
              <span style={{ fontSize: 11, fontWeight: 600, color: '#cbd5e1', minWidth: 42, textAlign: 'center' }}>
                {Math.round(zoom * 100)}%
              </span>
              <button
                onClick={() => setZoom(prev => Math.min(10, Number((prev + 0.2).toFixed(1))))}
                className="glass-btn"
                style={{ padding: '5px 7px' }}
                title="Zoom In"
              >
                <ZoomIn size={14} />
              </button>
              <button
                onClick={() => { setZoom(1); setPanPosition({ x: 0, y: 0 }); }}
                className="glass-btn"
                style={{ padding: '5px 7px' }}
                title="Reset Zoom & Pan"
              >
                1:1
              </button>
              <div style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.15)' }} />
              <button
                onClick={() => setRotation(r => (r + 90) % 360)}
                className="glass-btn"
                style={{ padding: '5px 7px' }}
                title="Rotate 90°"
              >
                <RotateCw size={14} />
              </button>
              <button
                onClick={() => setFlipH(f => !f)}
                className="glass-btn"
                style={{ padding: '5px 7px', background: flipH ? 'rgba(0,212,255,0.2)' : 'transparent' }}
                title="Flip Horizontally"
              >
                <FlipHorizontal size={14} />
              </button>
              <button
                onClick={() => setFlipV(f => !f)}
                className="glass-btn"
                style={{ padding: '5px 7px', background: flipV ? 'rgba(0,212,255,0.2)' : 'transparent' }}
                title="Flip Vertically"
              >
                <FlipVertical size={14} />
              </button>
              <button
                onClick={() => setInvertColors(i => !i)}
                className="glass-btn"
                style={{ padding: '5px 7px', background: invertColors ? 'rgba(168,85,247,0.25)' : 'transparent' }}
                title="Invert Colors"
              >
                <Sparkles size={14} />
              </button>
              <div style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.15)' }} />
              <button
                onClick={() => handleExportImage('png')}
                className="glass-btn"
                style={{ padding: '5px 8px', fontSize: 11, fontWeight: 600, color: '#00d4ff' }}
                title="Export as PNG"
              >
                <Download size={13} />
                <span>PNG</span>
              </button>
              <button
                onClick={() => handleExportImage('jpeg')}
                className="glass-btn"
                style={{ padding: '5px 8px', fontSize: 11, fontWeight: 600, color: '#e2e8f0' }}
                title="Export as JPEG"
              >
                <span>JPEG</span>
              </button>
            </div>
          )}

          {/* Document & Text Toolbar */}
          {(isDoc || isTextCode) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.05)', padding: '4px 8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)' }}>
              {/* Reading Theme Toggle */}
              {ext === 'docx' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                  <button
                    onClick={() => setDocTheme('dark')}
                    className="glass-btn"
                    style={{ padding: '4px 7px', background: docTheme === 'dark' ? 'rgba(0,212,255,0.2)' : 'transparent' }}
                    title="Dark Reading Mode"
                  >
                    <Moon size={13} />
                  </button>
                  <button
                    onClick={() => setDocTheme('sepia')}
                    className="glass-btn"
                    style={{ padding: '4px 7px', background: docTheme === 'sepia' ? 'rgba(217,119,6,0.3)' : 'transparent' }}
                    title="Sepia Reading Mode"
                  >
                    <Eye size={13} />
                  </button>
                  <button
                    onClick={() => setDocTheme('light')}
                    className="glass-btn"
                    style={{ padding: '4px 7px', background: docTheme === 'light' ? 'rgba(255,255,255,0.3)' : 'transparent' }}
                    title="Light Reading Mode"
                  >
                    <Sun size={13} />
                  </button>
                  <div style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.15)' }} />
                </div>
              )}

              {/* Font Size Scaling */}
              <button
                onClick={() => setFontSize(s => Math.max(10, s - 1))}
                className="glass-btn"
                style={{ padding: '4px 7px' }}
                title="Decrease Font Size"
              >
                A-
              </button>
              <span style={{ fontSize: 11, color: '#cbd5e1', minWidth: 28, textAlign: 'center' }}>
                {fontSize}px
              </span>
              <button
                onClick={() => setFontSize(s => Math.min(32, s + 1))}
                className="glass-btn"
                style={{ padding: '4px 7px' }}
                title="Increase Font Size"
              >
                A+
              </button>

              {isTextCode && (
                <>
                  <div style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.15)' }} />
                  <button
                    onClick={() => setLineWrap(w => !w)}
                    className="glass-btn"
                    style={{ padding: '4px 7px', background: lineWrap ? 'rgba(0,212,255,0.2)' : 'transparent' }}
                    title="Toggle Word Wrap"
                  >
                    <Type size={13} />
                  </button>
                  <button
                    onClick={() => {
                      if (fileInfo?.textContent) {
                        navigator.clipboard.writeText(fileInfo.textContent)
                        setCopied(true)
                        setTimeout(() => setCopied(false), 2000)
                        onToast?.('Copied full text to clipboard', 'info')
                      }
                    }}
                    className="glass-btn"
                    style={{ padding: '4px 8px', fontSize: 11, color: copied ? '#4ade80' : '#e2e8f0' }}
                  >
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </>
              )}

              <button
                onClick={() => window.print()}
                className="glass-btn"
                style={{ padding: '4px 7px' }}
                title="Print Document"
              >
                <Printer size={13} />
              </button>
            </div>
          )}

          {/* Video & Audio Controls */}
          {(isVideo || isAudio) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.05)', padding: '4px 8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)' }}>
              {/* Playback speed selector */}
              {[0.5, 1, 1.5, 2].map(speed => (
                <button
                  key={speed}
                  onClick={() => {
                    setPlaybackSpeed(speed)
                    if (mediaRef.current) mediaRef.current.playbackRate = speed
                  }}
                  className="glass-btn"
                  style={{
                    padding: '3px 6px',
                    fontSize: 10.5,
                    fontWeight: 700,
                    background: playbackSpeed === speed ? 'rgba(0,212,255,0.25)' : 'transparent',
                    color: playbackSpeed === speed ? '#00d4ff' : '#cbd5e1'
                  }}
                >
                  {speed}x
                </button>
              ))}

              {isVideo && (
                <>
                  <div style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.15)' }} />
                  <button
                    onClick={handleCaptureFrame}
                    className="glass-btn"
                    style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, color: '#f59e0b' }}
                    title="Capture Video Frame"
                  >
                    <Sparkles size={13} />
                    <span>Capture Frame</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right: Actions & Close */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={handleOpenAnother}
            className="glass-btn glass-btn-primary"
            style={{ padding: '6px 12px', fontSize: 11.5, fontWeight: 600 }}
            title="Open Another File (Ctrl+O)"
          >
            <FolderOpen size={14} />
            <span>Open File</span>
          </button>

          <button
            onClick={onClose}
            className="glass-btn"
            style={{
              width: 32,
              height: 32,
              padding: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '50%',
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#ef4444',
            }}
            title="Close Studio (Esc)"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* ── Main Studio Viewer Canvas ── */}
      <div
        style={{
          flex: 1,
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          background: 'radial-gradient(circle at 50% 50%, rgba(15, 23, 42, 0.6) 0%, rgba(3, 7, 18, 0.95) 100%)',
        }}
      >
        {loading && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, color: '#00d4ff' }}>
            <RefreshCw size={28} style={{ animation: 'spin 1s infinite linear' }} />
            <span style={{ fontSize: 13, fontWeight: 600 }}>Decoding File Stream…</span>
          </div>
        )}

        {error && (
          <div style={{ background: 'rgba(239, 68, 68, 0.15)', border: '1px solid #ef4444', borderRadius: 12, padding: '20px 28px', maxWidth: 500, textAlign: 'center' }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#ef4444', marginBottom: 6 }}>Could Not Render File</div>
            <div style={{ fontSize: 12.5, color: '#fca5a5', lineHeight: 1.4 }}>{error}</div>
            <button
              onClick={handleOpenAnother}
              className="glass-btn glass-btn-primary"
              style={{ marginTop: 16, margin: '16px auto 0' }}
            >
              Open a Different File
            </button>
          </div>
        )}

        {/* 1. Pro Image Studio Render */}
        {!loading && !error && isImage && (
          <div
            style={{
              width: '100%',
              height: '100%',
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: zoom > 1 ? (isPanning ? 'grabbing' : 'grab') : 'default',
            }}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
          >
            <img
              src={heicConvertedUrl || (fileInfo?.base64Content ? `data:image/${ext === 'svg' ? 'svg+xml' : ext};base64,${fileInfo.base64Content}` : fileInfo?.uri)}
              alt={fileInfo?.name}
              style={{
                maxWidth: zoom <= 1 ? '90%' : 'none',
                maxHeight: zoom <= 1 ? '85vh' : 'none',
                transform: `translate(${panPosition.x}px, ${panPosition.y}px) scale(${zoom}) rotate(${rotation}deg) scaleX(${flipH ? -1 : 1}) scaleY(${flipV ? -1 : 1})`,
                filter: invertColors ? 'invert(1) hue-rotate(180deg)' : 'none',
                transition: isPanning ? 'none' : 'transform 0.1s ease',
                borderRadius: 8,
                boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
                pointerEvents: zoom > 1 ? 'none' : 'auto',
              }}
              draggable={false}
            />
          </div>
        )}

        {/* 2. Word Document Render (.docx) */}
        {!loading && !error && ext === 'docx' && (
          <div
            style={{
              width: '100%',
              height: '100%',
              overflowY: 'auto',
              display: 'flex',
              justifyContent: 'center',
              padding: '40px 20px',
            }}
          >
            <div
              style={{
                maxWidth: 860,
                width: '100%',
                background: docTheme === 'dark' ? '#0f172a' : (docTheme === 'sepia' ? '#fbf0d9' : '#ffffff'),
                color: docTheme === 'dark' ? '#f1f5f9' : (docTheme === 'sepia' ? '#433422' : '#1e293b'),
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: 12,
                padding: '48px 56px',
                fontSize: `${fontSize}px`,
                lineHeight: 1.7,
                boxShadow: '0 25px 60px rgba(0,0,0,0.5)',
              }}
            >
              {docError ? (
                <div style={{ color: '#ef4444', padding: 20 }}>{docError}</div>
              ) : (
                <div dangerouslySetInnerHTML={{ __html: docHtml }} />
              )}
            </div>
          </div>
        )}

        {/* 3. PDF Viewer Render (.pdf) */}
        {!loading && !error && ext === 'pdf' && (
          <div style={{ width: '100%', height: '100%' }}>
            <iframe
              src={fileInfo?.uri || (fileInfo?.base64Content ? `data:application/pdf;base64,${fileInfo.base64Content}` : '')}
              title={fileInfo?.name}
              style={{ width: '100%', height: '100%', border: 'none' }}
            />
          </div>
        )}

        {/* 4. Text & Code Viewer Render */}
        {!loading && !error && isTextCode && ext !== 'docx' && ext !== 'pdf' && (
          <div
            style={{
              width: '95%',
              height: '92%',
              background: '#090d16',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 12,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 50px rgba(0,0,0,0.7)',
            }}
          >
            <div style={{ padding: '8px 16px', background: 'rgba(255,255,255,0.03)', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: '#94a3b8' }}>
              <span>Monospace Code & Document Inspector</span>
              <span>{(fileInfo?.textContent || '').split('\n').length} Lines</span>
            </div>
            <div style={{ flex: 1, overflow: 'auto', padding: '16px 20px', fontFamily: 'var(--font-mono, "Fira Code", monospace)', fontSize: `${fontSize}px`, color: '#e2e8f0', whiteSpace: lineWrap ? 'pre-wrap' : 'pre', lineHeight: 1.6 }}>
              {fileInfo?.textContent || 'Empty File'}
            </div>
          </div>
        )}

        {/* 5. Studio Audio Player Render */}
        {!loading && !error && isAudio && (
          <div
            style={{
              maxWidth: 580,
              width: '90%',
              background: 'rgba(15, 23, 42, 0.9)',
              border: '1px solid rgba(0, 212, 255, 0.3)',
              borderRadius: 20,
              padding: '32px 28px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 20,
              boxShadow: '0 20px 60px rgba(0,0,0,0.8), 0 0 30px rgba(0,212,255,0.15)',
            }}
          >
            {/* Audio Icon & Waveform */}
            <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'linear-gradient(135deg, #00d4ff, #818cf8)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#000', boxShadow: '0 10px 30px rgba(0,212,255,0.4)' }}>
              <Music size={36} />
            </div>

            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>{fileInfo?.name}</div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>Studio High-Fidelity Audio Engine</div>
            </div>

            {/* Real-time Spectrum Visualizer Canvas */}
            <canvas
              ref={canvasRef}
              width={480}
              height={90}
              style={{ width: '100%', height: 90, borderRadius: 8, background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.06)' }}
            />

            <audio
              ref={mediaRef}
              src={fileInfo?.uri || (fileInfo?.base64Content ? `data:audio/${ext};base64,${fileInfo.base64Content}` : '')}
              controls
              style={{ width: '100%', marginTop: 8 }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
            />
          </div>
        )}

        {/* 6. Studio Video Player Render */}
        {!loading && !error && isVideo && (
          <div
            style={{
              width: '100%',
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 20,
            }}
          >
            <video
              ref={mediaRef}
              src={fileInfo?.uri || (fileInfo?.base64Content ? `data:video/${ext};base64,${fileInfo.base64Content}` : '')}
              controls
              autoPlay
              style={{
                maxWidth: '95%',
                maxHeight: '85vh',
                borderRadius: 12,
                boxShadow: '0 25px 60px rgba(0,0,0,0.8)',
                outline: 'none',
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
            />
          </div>
        )}
      </div>
    </div>
  )
}
