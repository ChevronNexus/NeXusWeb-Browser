/**
 * mediaInjector.js
 * Injected scripts for Picture-in-Picture, Distraction-free Reader Mode,
 * and Media HUD state synchronization.
 */

const PIP_INJECTOR_SCRIPT = `
(async function() {
  try {
    const videos = Array.from(document.querySelectorAll('video'));
    if (videos.length === 0) return { success: false, error: 'No video element found on this page' };
    const targetVideo = videos.find(v => !v.paused) || videos.sort((a,b) => (b.offsetWidth * b.offsetHeight) - (a.offsetWidth * a.offsetHeight))[0];
    if (!targetVideo) return { success: false, error: 'No suitable video found' };

    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
      return { success: true, pip: false, message: 'Exited Picture-in-Picture' };
    } else {
      await targetVideo.requestPictureInPicture();
      return { success: true, pip: true, message: 'Floating video active 📺' };
    }
  } catch(e) {
    return { success: false, error: e.message };
  }
})()
`

const READER_MODE_EXTRACTOR_SCRIPT = `
(function() {
  try {
    if (window.location.protocol === 'about:' || window.location.href === 'about:blank') {
      return { success: false, error: 'Open an article or webpage first to use Reader View.' };
    }

    const title = (document.querySelector('meta[property="og:title"]')?.content ||
                   document.querySelector('h1')?.innerText ||
                   document.title || 'Untitled Article').trim();

    const byline = (document.querySelector('meta[name="author"]')?.content ||
                    document.querySelector('meta[property="article:author"]')?.content ||
                    document.querySelector('[rel="author"]')?.innerText ||
                    document.querySelector('.author, .byline, .by-author, .article-author, [itemprop="author"]')?.innerText || '').trim();

    const siteName = (document.querySelector('meta[property="og:site_name"]')?.content ||
                      window.location.hostname.replace(/^www\\./, '')).trim();

    let leadImg = document.querySelector('meta[property="og:image"]')?.content ||
                  document.querySelector('article img, main img, .post-content img, .article-body img, [itemprop="image"]')?.src || '';
    if (leadImg) {
      try { leadImg = new URL(leadImg, window.location.href).href; } catch (e) { leadImg = ''; }
    }

    const stripJunk = (rootEl) => {
      const junkSelectors = [
        'script', 'style', 'noscript', 'object', 'embed', 'svg', 'canvas', 'nav', 'header', 'footer',
        'aside', '.ad', '.ads', '.advertisement', '.social-share',
        '.share-buttons', '.comments', '#comments', '.sidebar',
        '.cookie-banner', '.cookie-notice', '.newsletter-signup', 'iframe', 'button', 'form', 'input', 'select', 'textarea',
        '.related-articles', '.recommended', '.nav-links', '#cookie-notice', '.banner-ad',
        '.vector-header', '.vector-page-toolbar', '.vector-column-end', '#mw-navigation', '#mw-head', '#mw-panel',
        '.mw-editsection', '.noprint', '.mw-jump-link', '.navbox', '.sitelist', '.vector-menu'
      ];
      junkSelectors.forEach(sel => {
        try { rootEl.querySelectorAll(sel).forEach(el => el.remove()); } catch (e) {}
      });

      // Strip inline event handlers and unsafe URLs
      rootEl.querySelectorAll('*').forEach(el => {
        Array.from(el.attributes || []).forEach(attr => {
          const name = attr.name.toLowerCase();
          const val = (attr.value || '').trim().toLowerCase();
          if (name.startsWith('on') || name === 'srcdoc') {
            el.removeAttribute(attr.name);
          } else if ((name === 'href' || name === 'src' || name === 'xlink:href') && (val.startsWith('javascript:') || val.startsWith('vbscript:') || val.startsWith('data:text/html'))) {
            el.removeAttribute(attr.name);
          }
        });
      });

      // Resolve relative images and skip 1x1 tracking pixels
      rootEl.querySelectorAll('img').forEach(img => {
        const w = Number(img.getAttribute('width') || 0);
        const h = Number(img.getAttribute('height') || 0);
        if ((w === 1 && h === 1) || (img.getAttribute('alt') === '' && /pixel|beacon|spacer/i.test(img.getAttribute('src') || ''))) {
          img.remove();
          return;
        }
        const rawSrc = img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('src');
        if (rawSrc) {
          try {
            img.setAttribute('src', new URL(rawSrc, window.location.href).href);
          } catch (e) {}
        }
      });

      // Resolve relative links and force safe target
      rootEl.querySelectorAll('a').forEach(a => {
        const rawHref = a.getAttribute('href');
        if (rawHref && !rawHref.startsWith('#')) {
          try {
            const abs = new URL(rawHref, window.location.href);
            if (abs.protocol === 'http:' || abs.protocol === 'https:') {
              a.setAttribute('href', abs.href);
              a.setAttribute('target', '_blank');
              a.setAttribute('rel', 'noopener noreferrer');
            } else {
              a.removeAttribute('href');
            }
          } catch (e) {}
        }
      });
    };

    const targetContainers = Array.from(document.querySelectorAll('.mw-parser-output, #mw-content-text, #bodyContent, article, [itemprop="articleBody"], main, .article-content, .post-content, .entry-content, .story-body, .article-body, #article-body, .content-body, #content, #main-content, .main-content, .wiki-content, .documentation, .markdown-body, .prose'));

    let bestContainer = null;
    let maxScore = 0;
    for (const c of targetContainers) {
      const pCount = c.querySelectorAll('p, h2, h3, pre, blockquote').length;
      const textLen = (c.innerText || '').trim().length;
      const score = pCount * 50 + Math.min(textLen, 5000) * 0.1;
      if (score > maxScore) {
        maxScore = score;
        bestContainer = c;
      }
    }
    if (!bestContainer || maxScore < 100) {
      bestContainer = document.body;
    }

    const articleClone = bestContainer.cloneNode(true);
    stripJunk(articleClone);

    // Emit top-level readable blocks ONLY (prevents duplicate nested <p>/<img> inside <blockquote>/<figure>/<ul>)
    const BLOCK_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'blockquote', 'pre', 'ul', 'ol', 'table', 'figure', 'hr', 'img']);
    const emitted = new Set();
    let cleanHtml = '';

    const walk = (el) => {
      if (!el || el.nodeType !== 1) return;
      const tag = el.tagName.toLowerCase();
      if (BLOCK_TAGS.has(tag)) {
        // Avoid duplicating any descendant inside an already emitted block
        let parent = el.parentElement;
        while (parent) {
          if (emitted.has(parent)) return;
          parent = parent.parentElement;
        }
        const inner = el.innerHTML ? el.innerHTML.trim() : '';
        if (tag === 'img') {
          const src = el.getAttribute('src');
          if (src) {
            emitted.add(el);
            cleanHtml += '<div class="reader-img-wrap"><img src="' + src.replace(/"/g, '&quot;') + '" alt="' + (el.getAttribute('alt') || '').replace(/"/g, '&quot;') + '" /></div>';
          }
          return;
        }
        if (tag === 'hr') {
          emitted.add(el);
          cleanHtml += '<hr />';
          return;
        }
        if (!inner) return;
        emitted.add(el);
        if (tag === 'table') {
          cleanHtml += '<div class="reader-table-wrap"><table>' + inner + '</table></div>';
        } else {
          cleanHtml += '<' + tag + '>' + inner + '</' + tag + '>';
        }
        return;
      }
      for (const child of el.children) {
        walk(child);
      }
    };
    walk(articleClone);

    if (!cleanHtml || cleanHtml.replace(/<[^>]+>/g, '').trim().length < 60) {
      cleanHtml = articleClone.innerHTML;
    }

    const fullClone = document.body.cloneNode(true);
    stripJunk(fullClone);
    const fullPageHtml = fullClone.innerHTML;

    const textOnly = (articleClone.textContent || '').replace(/\\s+/g, ' ').trim();
    const wordCount = textOnly ? textOnly.split(/\\s+/).filter(Boolean).length : 0;
    const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));

    return {
      success: true,
      title,
      byline,
      siteName,
      leadImg,
      cleanHtml,
      fullPageHtml,
      wordCount,
      readingTimeMinutes,
      url: window.location.href,
    };
  } catch (e) {
    return { success: false, error: e.message };
  }
})()
`

const MEDIA_HUD_CONTROL_SCRIPT = (command, value) => {
  const safeCmd = JSON.stringify(String(command || ''))
  const safeVal = JSON.stringify(typeof value === 'number' && Number.isFinite(value) ? value : null)
  return `
(function() {
  try {
    const cmd = ${safeCmd};
    const val = ${safeVal};
    const mediaList = Array.from(document.querySelectorAll('video, audio'));
    if (mediaList.length === 0) return { success: false, error: 'No media found' };
    const primary = mediaList.find(m => !m.paused) || mediaList[0];

    switch (cmd) {
      case 'play-pause':
        if (primary.paused) primary.play();
        else primary.pause();
        return { success: true, paused: primary.paused, isPlaying: !primary.paused };

      case 'skip-forward':
        primary.currentTime = Math.min(primary.duration || Infinity, primary.currentTime + 10);
        return { success: true, currentTime: primary.currentTime, duration: primary.duration };

      case 'skip-backward':
        primary.currentTime = Math.max(0, primary.currentTime - 10);
        return { success: true, currentTime: primary.currentTime, duration: primary.duration };

      case 'seek':
        if (typeof val === 'number') {
          primary.currentTime = val;
        }
        return { success: true, currentTime: primary.currentTime };

      case 'volume':
        if (typeof val === 'number') {
          primary.volume = Math.max(0, Math.min(1, val));
          if (primary.volume > 0) primary.muted = false;
        }
        return { success: true, volume: primary.volume, muted: primary.muted };

      case 'rate':
        if (typeof val === 'number') {
          primary.playbackRate = val;
        }
        return { success: true, playbackRate: primary.playbackRate };

      case 'mute-toggle':
        primary.muted = !primary.muted;
        return { success: true, muted: primary.muted };

      case 'get-state':
        return {
          success: true,
          hasMedia: true,
          paused: primary.paused,
          isPlaying: !primary.paused,
          currentTime: primary.currentTime || 0,
          duration: primary.duration || 0,
          volume: primary.volume || 1,
          muted: !!primary.muted,
          playbackRate: primary.playbackRate || 1,
          videoTitle: document.title,
        };

      default:
        return { success: true };
    }
  } catch (e) {
    return { success: false, error: e.message };
  }
})()
`
}

module.exports = {
  PIP_INJECTOR_SCRIPT,
  READER_MODE_EXTRACTOR_SCRIPT,
  MEDIA_HUD_CONTROL_SCRIPT,
}
