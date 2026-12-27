/**
 * adblockEngine.js - NeXusWeb V10.5.5
 * Built-in Ad Blocker & YouTube Video Ad-Shield
 * - Exact domain/subdomain matching (prevents substring bypasses)
 * - Accurate separate categorization of ads vs trackers
 * - Safe YouTube anti-adblock cleanup (no global .opened removal)
 * - Targeted cosmetic CSS filter respecting whitelist/toggle
 */

const AD_DOMAINS = [
  // Google / DoubleClick / AdSense / YouTube Ad Networks
  'doubleclick.net', 'adservice.google.com', 'pagead2.googlesyndication.com',
  'googlesyndication.com', 'googleadservices.com', 'partnerad.l.google.com',
  'pubads.g.doubleclick.net', 'static.doubleclick.net', 'securepubads.g.doubleclick.net',
  'ad.youtube.com', 'ads.youtube.com',

  // Major Ad Networks & RTB Exchanges
  'adnxs.com', 'amazon-adsystem.com', 'adsrvr.org', 'rubiconproject.com',
  'pubmatic.com', 'openx.net', 'casalemedia.com', 'serving-sys.com',
  'advertising.com', 'adroll.com', 'criteo.com', 'criteo.net',
  'taboola.com', 'outbrain.com', 'media.net', 'revcontent.com',
  'mgid.com', 'bidvertiser.com', 'infolinks.com', 'buysellads.com',
  'popads.net', 'propellerads.com', 'adcash.com', 'ezoic.com',
  'adblade.com', 'adform.net', 'smartadserver.com', 'zergnet.com',
  'yieldmo.com', 'sovrn.com', 'sonobi.com', 'triplelift.com',
  'sharethrough.com', 'indexexchange.com', 'undertone.com', 'teads.tv',
  'adcolony.com', 'unityads.unity3d.com', 'applovin.com', 'ironsrc.com',
  'vungle.com', 'chartboost.com', 'smaato.net', 'inmobi.com',
]

const TRACKER_DOMAINS = [
  'google-analytics.com', 'googletagmanager.com', 'googletagservices.com',
  'connect.facebook.net', 'pixel.facebook.com', 'an.facebook.com',
  'scorecardresearch.com', 'chartbeat.com', 'quantserve.com',
  'quantcount.com', 'segment.io', 'segment.com', 'hotjar.com',
  'clarity.ms', 'mixpanel.com', 'amplitude.com', 'heapanalytics.com',
  'fullstory.com', 'crazyegg.com', 'mouseflow.com', 'branch.io',
  'appsflyer.com', 'adjust.com', 'onesignal.com', 'optimizely.com',
  'smartlook.com', 'bugsnag.com', 'inspectlet.com',
  'luckyorange.com', 'matomo.org', 'statcounter.com', 'clicky.com',
  'mc.yandex.ru',
]

const AD_AND_TRACKER_DOMAINS = [...AD_DOMAINS, ...TRACKER_DOMAINS]

const AD_PATH_PATTERNS = [
  { pattern: /\/api\/stats\/ads/i, category: 'ad' },
  { pattern: /\/pagead\//i, category: 'ad' },
  { pattern: /\/ads?\/(banner|pop|video|inline)/i, category: 'ad' },
  { pattern: /\/analytics\.js/i, category: 'tracker' },
  { pattern: /\/gtag\/js/i, category: 'tracker' },
  { pattern: /\/pixel\.(gif|png|jpe?g)/i, category: 'tracker' },
]

const HARD_WHITELIST_DOMAINS = [
  'cloudflare.com',
  'challenges.cloudflare.com',
  'recaptcha.net',
  'hcaptcha.com',
  'gstatic.com',
  'googleapis.com',
]

function matchesDomain(hostname, domain) {
  if (!hostname || !domain) return false
  const h = hostname.toLowerCase()
  const d = domain.toLowerCase().replace(/^\.+/, '')
  return h === d || h.endsWith('.' + d)
}

const adblockStats = {
  adsBlocked: 0,
  trackersBlocked: 0,
  youtubeAdsSkipped: 0,
  httpsUpgrades: 0,
  domainsWhitelisted: [],
}

/**
 * YouTube Real-Time Video Ad Fast-Forwarder, Skipper, Banner Cleaner & Ambient Defuser
 */
const YOUTUBE_AD_SHIELD_SCRIPT = `
(function() {
  if (window.__nexus_yt_adshield_active) return;
  window.__nexus_yt_adshield_active = true;

  const style = document.createElement('style');
  style.id = 'nexus-yt-adblock-css';
  style.textContent = \`
    #player-ads,
    #masthead-ad,
    ytd-ad-slot-renderer,
    ytd-in-feed-ad-layout-renderer,
    ytd-banner-promo-renderer,
    ytd-promoted-video-renderer,
    ytd-promoted-sparkles-web-renderer,
    ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"],
    .ytp-ad-progress-list,
    .ytp-ad-message-container,
    .ytp-ad-overlay-container,
    .ytp-ad-overlay-image,
    .ytp-ad-text-overlay,
    .ytp-ad-action-interstitial,
    ytd-enforcement-message-view-model,
    #offer-module,
    ytd-rich-item-renderer:has(ytd-ad-slot-renderer),
    ytd-compact-promoted-item-renderer,
    #cinematics,
    #cinematics-container,
    canvas.ytd-cinematics-renderer,
    .ytd-cinematics-renderer,
    [cinematics-enabled] #cinematics {
      display: none !important;
      visibility: hidden !important;
      height: 0 !important;
      opacity: 0 !important;
      pointer-events: none !important;
    }
  \`;
  (document.head || document.documentElement).appendChild(style);

  let wasAdPlaying = false;
  let originalRate = 1.0;
  let originalMuted = false;
  let hasTriggeredAutoNext = false;

  function processYouTubeAds() {
    try {
      const player = document.getElementById('movie_player') || document.querySelector('.html5-video-player');
      const video = document.querySelector('video.html5-main-video') || document.querySelector('video');
      if (!video) return;

      const isAdActive = !!(
        (player && (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting'))) ||
        document.querySelector('.ytp-ad-player-overlay-layout, .ytp-ad-preview-container')
      );

      if (isAdActive) {
        if (!wasAdPlaying) {
          wasAdPlaying = true;
          originalRate = video.playbackRate && video.playbackRate <= 2.0 ? video.playbackRate : 1.0;
          originalMuted = !!video.muted;
          try { window.__nexus_ad_skipped_count = (window.__nexus_ad_skipped_count || 0) + 1; } catch (e) {}
        }

        video.muted = true;
        video.playbackRate = 16.0;
        if (Number.isFinite(video.duration) && video.duration > 0 && video.duration < 600) {
          video.currentTime = video.duration;
        }

        const skipButtons = document.querySelectorAll(
          '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, .ytp-ad-overlay-close-button, .ytp-ad-skip-button-slot button'
        );
        for (const btn of skipButtons) {
          if (btn && typeof btn.click === 'function' && !btn.id?.includes('visit-advertiser') && !btn.className?.includes('visit-advertiser')) {
            btn.click();
          }
        }
      } else {
        if (wasAdPlaying) {
          wasAdPlaying = false;
          video.playbackRate = originalRate || 1.0;
          video.muted = originalMuted;
        }

        if (Number.isFinite(video.currentTime) && Number.isFinite(video.duration) && video.currentTime < video.duration - 2) {
          hasTriggeredAutoNext = false;
        }

        if (video.ended || (Number.isFinite(video.duration) && video.duration > 0 && video.currentTime >= video.duration - 0.2)) {
          if (!hasTriggeredAutoNext) {
            hasTriggeredAutoNext = true;
            const upNextLink = document.querySelector('a.ytp-autonav-endscreen-link-container');
            const nextBtn = document.querySelector('.ytp-next-button');
            if (upNextLink && typeof upNextLink.click === 'function') {
              upNextLink.click();
            } else if (nextBtn && nextBtn.getAttribute('aria-disabled') !== 'true' && typeof nextBtn.click === 'function') {
              nextBtn.click();
            }
          }
        }
      }

      // Only remove enforcement dialog and its direct backdrop (never touch arbitrary .opened menus)
      const antiAdblockModal = document.querySelector('ytd-enforcement-message-view-model');
      if (antiAdblockModal) {
        const dialog = antiAdblockModal.closest('tp-yt-paper-dialog');
        if (dialog) dialog.remove();
        else antiAdblockModal.remove();
        document.querySelectorAll('tp-yt-iron-overlay-backdrop.opened').forEach(b => b.remove());
        if (video.paused) {
          video.play().catch(() => {});
        }
      }
    } catch (err) {}
  }

  try {
    window.localStorage.setItem('yt-player-ambient-mode', 'false');
  } catch (e) {}

  let debounceTimeout = null;
  const observer = new MutationObserver(() => {
    if (debounceTimeout) return;
    debounceTimeout = setTimeout(() => {
      debounceTimeout = null;
      processYouTubeAds();
    }, 500);
  });
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      if (document.body) observer.observe(document.body, { childList: true, subtree: true });
    }, { once: true });
  }
  processYouTubeAds();
})();
`

/**
 * Targeted In-Page Cosmetic CSS Filter (avoids hiding generic app layout containers)
 */
const UNIVERSAL_COSMETIC_ADBLOCK_SCRIPT = `
(function() {
  if (window.__nexus_cosmetic_adblock_injected) return;
  window.__nexus_cosmetic_adblock_injected = true;

  try {
    const style = document.createElement('style');
    style.id = 'nexus-universal-adblock-css';
    style.textContent = \`
      [id^="google_ads_"],
      ins.adsbygoogle,
      div[class*="taboola-"],
      div[class*="outbrain-"],
      div[data-ad-unit],
      div[data-ad-slot],
      div[id^="ad-div-"],
      iframe[src*="doubleclick.net"],
      iframe[src*="googlesyndication.com"],
      iframe[src*="adservice.google"],
      iframe[src*="criteo.com"],
      iframe[src*="taboola.com"],
      iframe[src*="outbrain.com"] {
        display: none !important;
        visibility: hidden !important;
        height: 0 !important;
        width: 0 !important;
        opacity: 0 !important;
        pointer-events: none !important;
      }
    \`;
    (document.head || document.documentElement).appendChild(style);
  } catch (e) {}
})();
`

function checkAdOrTracker(urlStr, whitelist = []) {
  if (!urlStr || typeof urlStr !== 'string') return { isBlocked: false }

  try {
    const u = new URL(urlStr)
    const hostname = u.hostname.toLowerCase()
    const pathname = u.pathname

    // Hard whitelist for auth, captcha & challenge endpoints using exact hostname matching
    if (
      HARD_WHITELIST_DOMAINS.some(d => matchesDomain(hostname, d)) ||
      matchesDomain(hostname, 'google.com') ||
      pathname.startsWith('/cdn-cgi/challenge-platform') ||
      pathname.startsWith('/cdn-cgi/rum')
    ) {
      return { isBlocked: false, isWhitelisted: true }
    }

    // Yandex Metrika path-scoped rule
    if (matchesDomain(hostname, 'yandex.ru') && pathname.startsWith('/metrika')) {
      return { isBlocked: true, domain: 'yandex.ru/metrika', category: 'tracker', reason: 'tracker-path-pattern' }
    }

    // User domain whitelist
    for (const w of whitelist) {
      if (w && matchesDomain(hostname, w)) {
        return { isBlocked: false, isWhitelisted: true }
      }
    }

    for (const domain of AD_DOMAINS) {
      if (matchesDomain(hostname, domain)) {
        return { isBlocked: true, domain, category: 'ad', reason: 'ad-network-domain' }
      }
    }

    for (const domain of TRACKER_DOMAINS) {
      if (matchesDomain(hostname, domain)) {
        return { isBlocked: true, domain, category: 'tracker', reason: 'tracker-domain' }
      }
    }

    for (const rule of AD_PATH_PATTERNS) {
      if (rule.pattern.test(pathname)) {
        return { isBlocked: true, domain: hostname, category: rule.category, reason: 'tracker-path-pattern' }
      }
    }
  } catch (e) {}

  return { isBlocked: false }
}

module.exports = {
  AD_DOMAINS,
  TRACKER_DOMAINS,
  AD_AND_TRACKER_DOMAINS,
  AD_PATH_PATTERNS,
  adblockStats,
  checkAdOrTracker,
  matchesDomain,
  YOUTUBE_AD_SHIELD_SCRIPT,
  UNIVERSAL_COSMETIC_ADBLOCK_SCRIPT,
}
