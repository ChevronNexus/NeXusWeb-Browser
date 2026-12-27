/**
 * NeXusWeb URL & Search Query Resolution Utility
 * Handles omnibox input, homepage searches, command palette, and bookmark navigation.
 * Chevron Nexus Software Private Limited — NeXusWeb V10.5.5
 */

export function normalizeSearchEngineUrl(searchEngine, query) {
  const engineUrl = typeof searchEngine === 'object' && searchEngine?.url 
    ? searchEngine.url 
    : (typeof searchEngine === 'string' && searchEngine 
      ? searchEngine 
      : 'https://duckduckgo.com/?q={query}');
  
  if (engineUrl.includes('{query}')) {
    return engineUrl.replace('{query}', encodeURIComponent(query));
  }
  return `${engineUrl}${encodeURIComponent(query)}`;
}

export function resolveNavigationUrl(rawInput, searchEngine = 'https://duckduckgo.com/?q={query}') {
  if (!rawInput) return 'nexusweb://home';
  const trimmed = String(rawInput).trim();
  if (!trimmed || trimmed === 'nexusweb://home') return 'nexusweb://home';

  // 1. Direct Protocols (http, https, file, data, blob, about, chrome, nexusweb)
  if (/^(https?|file|data|blob|about|chrome|nexusweb|devtools|chrome-extension):\/\//i.test(trimmed) || trimmed === 'about:blank') {
    return trimmed;
  }

  // 2. Numeric-only port e.g. "3000" or "8080" or "5173"
  if (/^\d{2,5}$/.test(trimmed)) {
    return `http://localhost:${trimmed}`;
  }

  // 3. Localhost & IPv4 Addresses e.g. "localhost:3000", "127.0.0.1:8080", "192.168.1.1"
  if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/.*)?$/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  if (/^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/.test(trimmed)) {
    return `http://${trimmed}`;
  }

  // 4. Valid Domain names with any subdomains (e.g. "google.com", "www.google.com", "news.ycombinator.com", "site.co.uk", "app.local:8080/path")
  if (/^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(:\d+)?(\/.*)?$/i.test(trimmed) && !trimmed.includes(' ')) {
    return `https://${trimmed}`;
  }

  // 5. Short intranet or dev hostnames with explicit port e.g. "my-macbook:3000", "webserver:8080"
  if (/^[a-zA-Z0-9-]+:\d+(\/.*)?$/i.test(trimmed) && !trimmed.includes(' ')) {
    return `http://${trimmed}`;
  }

  // 6. Otherwise: Treat as Search Query
  return normalizeSearchEngineUrl(searchEngine, trimmed);
}

