/**
 * networkFilter.js - NeXusWeb V10.5.5
 * Strict mode-based network isolation, ad blocking, accurate UA/Client Hints,
 * exact domain matching (no substring bypasses), safe HTTPS upgrades, and multi-window callbacks.
 */

const { checkAdOrTracker, adblockStats, matchesDomain } = require('./adblockEngine')
const { privacyStats } = require('./privacyFilter')
const { getSettings } = require('./storage')
const { recordRequestStart, recordRequestComplete, recordRequestError } = require('./requestInspector')

const CHROME_FULL_VER = (process.versions && process.versions.chrome) || '120.0.6099.291'
const CHROME_MAJOR = CHROME_FULL_VER.split('.')[0] || '120'
const NATIVE_CHROME_UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_MAJOR}.0.0.0 Safari/537.36`

let currentFilterMode = 'normal'
const sessionContexts = new WeakMap() // sess -> { onPrivacyEvent, getActiveTabId }
const httpFallbackHosts = new Set()   // hosts that failed HTTPS upgrade and should stay HTTP

const CHALLENGE_OR_AUTH_DOMAINS = [
  'challenges.cloudflare.com',
  'cloudflare.com',
  'google.com',
  'recaptcha.net',
  'hcaptcha.com',
  'gstatic.com',
  'googleapis.com',
  'youtube.com',
  'youtu.be',
]

function isLocalhost(urlStr) {
  try {
    const u = new URL(urlStr)
    const h = u.hostname.toLowerCase()
    return (
      h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '::1' || h === '[::1]' ||
      h.endsWith('.localhost') || h.endsWith('.local')
    )
  } catch (e) {
    return false
  }
}

function isLAN(urlStr) {
  try {
    const u = new URL(urlStr)
    const h = u.hostname.toLowerCase()
    if (/^192\.168\.\d+\.\d+$/.test(h)) return true
    if (/^10\.\d+\.\d+\.\d+$/.test(h)) return true
    if (/^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(h)) return true
    return false
  } catch (e) {
    return false
  }
}

function isFile(urlStr) {
  return urlStr.startsWith('file://') || urlStr.startsWith('data:') || urlStr.startsWith('blob:')
}

function isInternal(urlStr) {
  if (
    urlStr.startsWith('devtools://') || urlStr.startsWith('chrome-devtools://') ||
    urlStr.startsWith('chrome-extension://') || urlStr.startsWith('chrome://') ||
    urlStr.startsWith('about:') || urlStr.startsWith('nexusweb://')
  ) {
    return true
  }
  try {
    const u = new URL(urlStr)
    const h = u.hostname.toLowerCase()
    return h === 'fonts.googleapis.com' || h === 'fonts.gstatic.com'
  } catch (e) {
    return false
  }
}

function emitThrottledPrivacyEvent(ctx, eventData) {
  if (!ctx || !ctx.onPrivacyEvent) return
  ctx.pendingPrivacyEvent = eventData
  if (!ctx.privacyEventThrottleTimer) {
    ctx.privacyEventThrottleTimer = setTimeout(() => {
      ctx.privacyEventThrottleTimer = null
      if (ctx.pendingPrivacyEvent && ctx.onPrivacyEvent) {
        ctx.onPrivacyEvent(ctx.pendingPrivacyEvent)
        ctx.pendingPrivacyEvent = null
      }
    }, 1200)
  }
}

function markHttpFallbackHost(urlStr) {
  try {
    const u = new URL(urlStr)
    if (u.hostname) httpFallbackHosts.add(u.hostname.toLowerCase())
  } catch (e) {}
}

function setFilterMode(mode) {
  currentFilterMode = mode || 'normal'
  console.log(`[NeXusWeb] Network filter mode transitioned to: ${currentFilterMode}`)
}

function getFilterMode() {
  return currentFilterMode
}

function setupNetworkFilter(sess, mode, onPrivacyEvent, getActiveTabId) {
  if (mode) currentFilterMode = mode

  const existing = sessionContexts.get(sess)
  if (existing) {
    if (onPrivacyEvent) existing.onPrivacyEvent = onPrivacyEvent
    if (getActiveTabId) existing.getActiveTabId = getActiveTabId
    return
  }

  const ctx = {
    onPrivacyEvent: onPrivacyEvent || null,
    getActiveTabId: getActiveTabId || null,
    privacyEventThrottleTimer: null,
    pendingPrivacyEvent: null,
  }
  sessionContexts.set(sess, ctx)

  sess.webRequest.onBeforeSendHeaders({ urls: ['*://*/*'] }, (details, callback) => {
    const requestHeaders = details.requestHeaders || {}
    const reqUrl = details.url || ''

    let parsedReq = null
    try { parsedReq = new URL(reqUrl) } catch (e) {}
    const reqHost = parsedReq ? parsedReq.hostname.toLowerCase() : ''

    // Block remote websites from probing local NeXusWeb dev/internal ports
    if (
      details.initiator &&
      !isLocalhost(details.initiator) &&
      !isInternal(details.initiator) &&
      parsedReq &&
      isLocalhost(reqUrl) &&
      ['5173', '3000', '8080', '49152'].includes(parsedReq.port)
    ) {
      return callback({ cancel: true })
    }

    const isChallengeOrAuth = CHALLENGE_OR_AUTH_DOMAINS.some(d => matchesDomain(reqHost, d)) ||
                              (parsedReq && parsedReq.pathname.startsWith('/cdn-cgi/challenge-platform'))

    // Preserve Chromium's authentic Sec-CH-UA / Client Hints headers (prevents HTTP vs navigator.userAgentData mismatch on Google/Cloudflare)
    if (!isChallengeOrAuth) {
      requestHeaders['User-Agent'] = NATIVE_CHROME_UA
    }

    // Strip embedded/automation giveaway headers
    delete requestHeaders['X-Requested-With']
    delete requestHeaders['x-requested-with']
    delete requestHeaders['X-Electron-Version']
    delete requestHeaders['x-electron-version']
    delete requestHeaders['X-DevTools-Emulate-Network-Conditions-Client-Id']

    // Privacy headers only in strict mode, never on auth/challenge endpoints
    if (!isChallengeOrAuth && currentFilterMode === 'strict') {
      requestHeaders['DNT'] = '1'
      requestHeaders['Sec-GPC'] = '1'
      if (details.referrer && parsedReq) {
        try {
          const refUrl = new URL(details.referrer)
          if (refUrl.hostname !== parsedReq.hostname) {
            delete requestHeaders['Referer']
          }
        } catch (e) {
          delete requestHeaders['Referer']
        }
      }
    }

    callback({ cancel: false, requestHeaders })
  })

  sess.webRequest.onHeadersReceived({ urls: ['*://*/*'] }, (details, callback) => {
    const responseHeaders = details.responseHeaders || {}
    for (const key of Object.keys(responseHeaders)) {
      if (key.toLowerCase() === 'permissions-policy') {
        responseHeaders[key] = responseHeaders[key].map(val =>
          val.replace(/ch-ua-form-factors=[^,]*,?/gi, '').replace(/,\s*$/, '').trim()
        ).filter(Boolean)
      }
    }
    callback({ responseHeaders })
  })

  sess.webRequest.onBeforeRequest({ urls: ['*://*/*', 'ws://*/*', 'wss://*/*', 'file://*/*'] }, (details, callback) => {
    const url = details.url
    const activeTabId = ctx.getActiveTabId ? ctx.getActiveTabId() : null

    if (activeTabId && !url.startsWith('devtools://') && !url.startsWith('data:')) {
      recordRequestStart(activeTabId, details)
    }

    if (isInternal(url) || isFile(url)) {
      return callback({ cancel: false })
    }

    if (isLocalhost(url)) {
      return callback({ cancel: false })
    }

    switch (currentFilterMode) {
      case 'strict':
        return callback({ cancel: true })

      case 'lan':
        return callback({ cancel: !isLAN(url) })

      case 'normal': {
        if (isLAN(url)) return callback({ cancel: false })

        const settings = getSettings()
        const isAdblockDisabled = settings.adblockLevel === 'off'
        const whitelist = settings.adblockWhitelist || []

        if (!isAdblockDisabled) {
          const adCheck = checkAdOrTracker(url, whitelist)
          if (adCheck.isBlocked) {
            if (adCheck.category === 'ad') {
              adblockStats.adsBlocked++
              privacyStats.adsBlocked++
            } else {
              adblockStats.trackersBlocked++
              privacyStats.trackersBlocked++
            }
            emitThrottledPrivacyEvent(ctx, {
              type: 'ad-blocked',
              category: adCheck.category,
              domain: adCheck.domain,
              reason: adCheck.reason,
              url,
              totalBlocked: adblockStats.adsBlocked + adblockStats.trackersBlocked,
            })
            return callback({ cancel: true })
          }
        }

        // Upgrade HTTP -> HTTPS only if not already marked HTTP-only
        if (url.startsWith('http://') && settings.privacyShield?.httpsUpgrade !== false) {
          try {
            const h = new URL(url).hostname.toLowerCase()
            if (!httpFallbackHosts.has(h)) {
              const upgradedUrl = url.replace(/^http:\/\//, 'https://')
              adblockStats.httpsUpgrades++
              privacyStats.httpsUpgrades++
              return callback({ redirectURL: upgradedUrl })
            }
          } catch (e) {}
        }

        return callback({ cancel: false })
      }

      case 'dev':
      default:
        return callback({ cancel: false })
    }
  })

  sess.webRequest.onCompleted({ urls: ['*://*/*'] }, (details) => {
    const activeTabId = ctx.getActiveTabId ? ctx.getActiveTabId() : null
    if (activeTabId) recordRequestComplete(activeTabId, details)
  })

  sess.webRequest.onErrorOccurred({ urls: ['*://*/*'] }, (details) => {
    const activeTabId = ctx.getActiveTabId ? ctx.getActiveTabId() : null
    if (activeTabId) recordRequestError(activeTabId, details)
  })

  console.log(`[NeXusWeb] Dynamic Network Filter initialized (Chrome/${CHROME_MAJOR})`)
}

module.exports = {
  setupNetworkFilter,
  setFilterMode,
  getFilterMode,
  markHttpFallbackHost,
  isLocalhost,
  isLAN,
  isFile,
  NATIVE_CHROME_UA,
  CHROME_MAJOR,
}
