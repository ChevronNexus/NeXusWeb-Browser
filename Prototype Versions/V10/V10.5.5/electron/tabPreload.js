/**
 * tabPreload.js - NeXusWeb V10.5.5 Tab Runtime Preload
 * - Preserves authentic Chromium prototype behavior (no fake arrow-function window.chrome stub, no navigator.webdriver deletion)
 * - Scoped YouTube Ambient Mode defuser + Hardware Video Decode codec preference (VP9/H.264)
 * - Safe Ctrl+Wheel zoom forwarding via IPC
 */

const { webFrame, ipcRenderer } = require('electron')

const MAIN_WORLD_STEALTH_SCRIPT = `
(function() {
  if (window.__nexus_main_stealth_injected) return;
  window.__nexus_main_stealth_injected = true;

  try {
    // 1. Only override navigator.webdriver if Chromium explicitly reports true
    try {
      if (navigator.webdriver === true) {
        const navProto = Object.getPrototypeOf(navigator) || Navigator.prototype;
        if (navProto) {
          Object.defineProperty(navProto, 'webdriver', {
            get: () => false,
            enumerable: true,
            configurable: true,
          });
        }
      }
    } catch (e) {}

    // 2. YouTube-only optimizations: defuse Ambient Mode canvas blur & prefer HW-decoded VP9/H.264 over SW AV1
    const host = (window.location && window.location.hostname || '').toLowerCase();
    const isYouTube = host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be';
    if (isYouTube) {
      try {
        window.localStorage.setItem('yt-player-ambient-mode', 'false');
      } catch (e) {}

      try {
        const isAv1 = (t) => typeof t === 'string' && /av01|av1/i.test(t);
        if (typeof MediaSource !== 'undefined' && typeof MediaSource.isTypeSupported === 'function') {
          const origIsType = MediaSource.isTypeSupported.bind(MediaSource);
          MediaSource.isTypeSupported = function(mimeType) {
            if (isAv1(mimeType)) return false;
            return origIsType(mimeType);
          };
        }
        if (typeof HTMLMediaElement !== 'undefined' && typeof HTMLMediaElement.prototype.canPlayType === 'function') {
          const origCanPlay = HTMLMediaElement.prototype.canPlayType;
          HTMLMediaElement.prototype.canPlayType = function(mimeType) {
            if (isAv1(mimeType)) return '';
            return origCanPlay.call(this, mimeType);
          };
        }
        if (navigator.mediaCapabilities && typeof navigator.mediaCapabilities.decodingInfo === 'function') {
          const origDecInfo = navigator.mediaCapabilities.decodingInfo.bind(navigator.mediaCapabilities);
          navigator.mediaCapabilities.decodingInfo = function(config) {
            const ct = config && config.video && config.video.contentType;
            if (isAv1(ct)) {
              return Promise.resolve({ supported: false, smooth: false, powerEfficient: false });
            }
            return origDecInfo(config);
          };
        }
      } catch (e) {}
    }
  } catch (e) {}
})();
`

try {
  if (webFrame && typeof webFrame.executeJavaScriptInIsolatedWorld === 'function') {
    webFrame.executeJavaScriptInIsolatedWorld(0, [{ code: MAIN_WORLD_STEALTH_SCRIPT }])
  } else if (webFrame && typeof webFrame.executeJavaScript === 'function') {
    webFrame.executeJavaScript(MAIN_WORLD_STEALTH_SCRIPT).catch(() => {})
  }
} catch (e) {
  try {
    if (webFrame && typeof webFrame.executeJavaScript === 'function') {
      webFrame.executeJavaScript(MAIN_WORLD_STEALTH_SCRIPT).catch(() => {})
    }
  } catch (err) {}
}

try {
  window.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      const dir = e.deltaY < 0 ? 'in' : 'out'
      ipcRenderer.send('zoom-wheel', dir)
    }
  }, { passive: false })
} catch (e) {}

module.exports = {
  MAIN_WORLD_STEALTH_SCRIPT,
}
