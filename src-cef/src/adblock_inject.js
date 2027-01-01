(() => {
  if (window.__nexusAdShieldInstalled) return;
  window.__nexusAdShieldInstalled = true;

  const cfg = window.__NEXUS_ADSHIELD_CFG__ || {};
  if (String(cfg.level || '').toLowerCase() === 'off') return;

  const HARD_WHITELIST_DOMAINS = [
    'accounts.google.com',
    'apis.google.com',
    'oauth2.googleapis.com',
    'ssl.gstatic.com',
    'accounts.gstatic.com',
    'accounts.youtube.com',
    'challenges.cloudflare.com',
    'hcaptcha.com',
    'recaptcha.net',
  ];

  function matchesDomain(host, domain) {
    return host === domain || host.endsWith('.' + domain);
  }

  function isPrivateOrLocalHost(host) {
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]'
    ) {
      return true;
    }
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!ipv4) return false;
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }

  function isProtectedPage() {
    const host = (location.hostname || '').toLowerCase().replace(/\.$/, '');
    const path = (location.pathname || '').toLowerCase();
    if (!host || isPrivateOrLocalHost(host)) return true;
    if (HARD_WHITELIST_DOMAINS.some((d) => matchesDomain(host, d))) return true;
    if (
      path === '/recaptcha' ||
      path.includes('/recaptcha/') ||
      path.includes('/cdn-cgi/challenge-platform/')
    ) {
      return true;
    }
    return false;
  }

  if (isProtectedPage()) return;

  const COSMETIC_STYLE_ID = 'nexus-cosmetic-shield';
  const COSMETIC_CSS = [
    'ytd-ad-slot-renderer',
    'ytd-banner-promo-renderer',
    'ytd-in-feed-ad-layout-renderer',
    'ytd-display-ad-renderer',
    '.ytp-ad-overlay-container',
    '.ytp-ad-text-overlay',
    '.video-ads',
    'ins.adsbygoogle',
    '[id^="google_ads_iframe"]',
    '[data-ad-slot]',
    'ytd-promoted-sparkles-web-renderer',
    'ytd-promoted-video-renderer',
    'ytd-statement-banner-renderer',
    'ytd-merch-shelf-renderer',
    'tp-yt-paper-dialog ytd-enforcement-message-view-model',
  ].join(',\n') + ' { display: none !important; }';

  function injectCosmeticStyle() {
    if (!cfg.cosmeticHiding) return;
    if (document.getElementById(COSMETIC_STYLE_ID)) return;
    const target = document.head || document.documentElement;
    if (!target) return;
    const style = document.createElement('style');
    style.id = COSMETIC_STYLE_ID;
    style.textContent = COSMETIC_CSS;
    target.appendChild(style);
  }

  if (cfg.cosmeticHiding) {
    injectCosmeticStyle();
    if (!document.getElementById(COSMETIC_STYLE_ID)) {
      document.addEventListener('DOMContentLoaded', injectCosmeticStyle, { once: true });
    }
  }

  const hostLower = (location.hostname || '').toLowerCase().replace(/\.$/, '');
  const isYouTube =
    Boolean(cfg.isYouTube) &&
    (matchesDomain(hostLower, 'youtube.com') || matchesDomain(hostLower, 'youtube-nocookie.com'));

  if (!isYouTube || (!cfg.ytAdShield && !cfg.ytAntiAdblock)) return;

  const SKIP_SELECTORS = [
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-ad-skip-button-slot button',
  ];

  let skippedAdsCount = 0;
  let observedPlayer = null;
  let playerObserver = null;
  let playerGuardTimer = null;
  let bodyObserver = null;

  const adState = {
    active: false,
    skippedReported: false,
    video: null,
    savedMuted: false,
    savedPlaybackRate: 1,
  };

  function getPlayer() {
    return document.querySelector('.html5-video-player');
  }

  function getMainVideo(player) {
    const scope = player || getPlayer();
    return scope ? scope.querySelector('video.html5-main-video, video') : null;
  }

  function reportAdSkippedOnce() {
    if (adState.skippedReported) return;
    adState.skippedReported = true;
    skippedAdsCount += 1;
    window.__nexusYtAdsSkipped = skippedAdsCount;
    try {
      console.debug('__NEXUS_YT_AD_SKIPPED__');
    } catch (_) {
      // Ignore console errors in restricted frames.
    }
  }

  function restoreVideoState(fallbackVideo) {
    const video = adState.video && adState.video.isConnected ? adState.video : fallbackVideo;
    if (video) {
      if (video.muted !== adState.savedMuted) {
        video.muted = adState.savedMuted;
      }
      if (video.playbackRate !== adState.savedPlaybackRate) {
        try {
          video.playbackRate = adState.savedPlaybackRate;
        } catch (_) {
          // Ignore unsupported playbackRate assignments.
        }
      }
    }
    adState.active = false;
    adState.skippedReported = false;
    adState.video = null;
  }

  function clickSkipButtons(player) {
    let clicked = false;
    for (const sel of SKIP_SELECTORS) {
      const buttons = player.querySelectorAll(sel);
      for (const btn of buttons) {
        if (btn && typeof btn.click === 'function' && btn.offsetParent !== null) {
          try {
            btn.click();
            clicked = true;
          } catch (_) {
            // Ignore synthetic click restrictions.
          }
        }
      }
    }
    return clicked;
  }

  function runAdGuard() {
    if (!cfg.ytAdShield) return;
    const player = getPlayer();
    if (!player || !player.isConnected) {
      stopPlayerGuard();
      return;
    }

    const video = getMainVideo(player);
    const adShowing =
      player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');

    if (adShowing) {
      if (!adState.active) {
        adState.active = true;
        adState.skippedReported = false;
        adState.video = video;
        adState.savedMuted = video ? Boolean(video.muted) : false;
        adState.savedPlaybackRate =
          video && Number.isFinite(video.playbackRate) && video.playbackRate > 0 && video.playbackRate <= 4
            ? video.playbackRate
            : 1;
      } else if (video && !adState.video) {
        adState.video = video;
      }

      const skipped = clickSkipButtons(player);
      if (video) {
        if (!video.muted) video.muted = true;
        if (video.playbackRate !== 16) {
          try {
            video.playbackRate = 16;
          } catch (_) {
            // Ignore unsupported playbackRate assignments.
          }
        }
        if (
          Number.isFinite(video.duration) &&
          video.duration > 0.2 &&
          video.currentTime < video.duration - 0.15
        ) {
          try {
            video.currentTime = video.duration - 0.1;
          } catch (_) {
            // Ignore seek errors during ad transition.
          }
        }
      }
      if (skipped || video) {
        reportAdSkippedOnce();
      }
    } else if (adState.active) {
      restoreVideoState(video);
    }
  }

  function hasOtherOpenDialog(excluded) {
    const dialogs = document.querySelectorAll('tp-yt-paper-dialog');
    for (const dialog of dialogs) {
      if (dialog === excluded) continue;
      if (dialog.hasAttribute('opened') || dialog.style.display === 'block') {
        const style = window.getComputedStyle(dialog);
        if (style.display !== 'none' && style.visibility !== 'hidden') {
          return true;
        }
      }
    }
    return false;
  }

  function dismissEnforcementDialogs() {
    if (!cfg.ytAntiAdblock) return;
    const models = document.querySelectorAll('ytd-enforcement-message-view-model');
    if (!models.length) return;

    let dismissedAny = false;
    let lastDialog = null;

    for (const model of models) {
      const dialog = model.closest('tp-yt-paper-dialog');
      if (dialog) {
        const dismissBtn = dialog.querySelector(
          '#dismiss-button button, button[aria-label*="Close" i], button[aria-label*="Dismiss" i]'
        );
        if (dismissBtn && typeof dismissBtn.click === 'function') {
          try {
            dismissBtn.click();
          } catch (_) {
            // Fall through to hiding only this enforcement dialog.
          }
        }
        dialog.style.setProperty('display', 'none', 'important');
        dialog.removeAttribute('opened');
        lastDialog = dialog;
        dismissedAny = true;
      }
      model.style.setProperty('display', 'none', 'important');
      dismissedAny = true;
    }

    if (!dismissedAny) return;

    if (!hasOtherOpenDialog(lastDialog)) {
      const backdrops = document.querySelectorAll('tp-yt-iron-overlay-backdrop.opened');
      for (const backdrop of backdrops) {
        backdrop.classList.remove('opened');
        backdrop.style.setProperty('display', 'none', 'important');
      }
      if (document.body && document.body.style.overflow === 'hidden') {
        document.body.style.overflow = '';
      }
    }

    const video = getMainVideo();
    if (video && video.paused) {
      try {
        const playResult = video.play();
        if (playResult && typeof playResult.catch === 'function') {
          playResult.catch(() => {});
        }
      } catch (_) {
        // Ignore autoplay policy rejections.
      }
    }
  }

  function stopPlayerGuard() {
    if (playerGuardTimer !== null) {
      clearInterval(playerGuardTimer);
      playerGuardTimer = null;
    }
    if (playerObserver) {
      playerObserver.disconnect();
      playerObserver = null;
    }
    observedPlayer = null;
  }

  function attachPlayerGuard() {
    if (!cfg.ytAdShield) return;
    const player = getPlayer();
    if (!player || !player.isConnected) {
      stopPlayerGuard();
      return;
    }
    if (player === observedPlayer && playerGuardTimer !== null) {
      runAdGuard();
      return;
    }
    stopPlayerGuard();
    observedPlayer = player;
    playerObserver = new MutationObserver(() => {
      runAdGuard();
    });
    playerObserver.observe(player, {
      attributes: true,
      attributeFilter: ['class'],
      childList: true,
      subtree: true,
    });
    playerGuardTimer = setInterval(runAdGuard, 250);
    runAdGuard();
  }

  function containsEnforcementNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (typeof node.matches === 'function' && node.matches('ytd-enforcement-message-view-model')) {
      return true;
    }
    return (
      typeof node.querySelector === 'function' &&
      Boolean(node.querySelector('ytd-enforcement-message-view-model'))
    );
  }

  function startDiscoveryObserver() {
    if (bodyObserver) return;
    const root = document.documentElement;
    if (!root) return;
    bodyObserver = new MutationObserver((mutations) => {
      let checkPlayer = cfg.ytAdShield && (!observedPlayer || !observedPlayer.isConnected);
      let checkEnforcement = false;

      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (cfg.ytAntiAdblock && !checkEnforcement && containsEnforcementNode(node)) {
            checkEnforcement = true;
          }
          if (
            cfg.ytAdShield &&
            !checkPlayer &&
            ((typeof node.matches === 'function' && node.matches('.html5-video-player')) ||
              (typeof node.querySelector === 'function' && node.querySelector('.html5-video-player')))
          ) {
            checkPlayer = true;
          }
        }
      }

      if (checkPlayer) attachPlayerGuard();
      if (checkEnforcement) dismissEnforcementDialogs();
    });
    bodyObserver.observe(root, { childList: true, subtree: true });
  }

  function onNavigateOrReady() {
    if (cfg.cosmeticHiding) injectCosmeticStyle();
    if (cfg.ytAdShield) attachPlayerGuard();
    if (cfg.ytAntiAdblock) dismissEnforcementDialogs();
    startDiscoveryObserver();
  }

  onNavigateOrReady();
  document.addEventListener('DOMContentLoaded', onNavigateOrReady, { once: true });
  window.addEventListener('yt-navigate-finish', onNavigateOrReady);
  window.addEventListener('popstate', onNavigateOrReady);
})();
