/**
 * NeXusWeb — Native Encrypted DNS (DoH) & Proxy Routing Engine (V10.5.5)
 *
 * NOTE: Regional profiles configure encrypted DNS-over-HTTPS (DoH) resolver templates.
 * Actual traffic tunneling requires a user-provided HTTP/SOCKS5 proxy, PAC script,
 * or VPN Chrome Extension (no built-in remote VPN servers are bundled).
 */

const { app } = require('electron')

const REGIONAL_PROFILES = {
  direct: {
    id: 'direct',
    name: 'Direct (System DNS)',
    country: 'Local Network',
    flag: '🌐',
    dohTemplate: '',
    dohProvider: 'System Default DNS',
    proxyRules: 'direct://',
    isTunnel: false,
  },
  nl: {
    id: 'nl',
    name: 'Quad9 Privacy DoH (NL/CH)',
    country: 'Netherlands / Switzerland DNS',
    flag: '🇳🇱',
    dohTemplate: 'https://dns.quad9.net/dns-query',
    dohProvider: 'Quad9 Privacy Haven DoH',
    proxyRules: 'direct://',
    isTunnel: false,
  },
  sg: {
    id: 'sg',
    name: 'Cloudflare DoH (APAC)',
    country: 'Cloudflare Anycast DNS',
    flag: '🇸🇬',
    dohTemplate: 'https://cloudflare-dns.com/dns-query',
    dohProvider: 'Cloudflare Zero-Trust DoH',
    proxyRules: 'direct://',
    isTunnel: false,
  },
  us: {
    id: 'us',
    name: 'Google Encrypted DoH',
    country: 'Google Public DNS',
    flag: '🇺🇸',
    dohTemplate: 'https://dns.google/dns-query',
    dohProvider: 'Google Encrypted DoH',
    proxyRules: 'direct://',
    isTunnel: false,
  },
  uk: {
    id: 'uk',
    name: 'CleanBrowsing Security DoH',
    country: 'Filtered Security DNS',
    flag: '🇬🇧',
    dohTemplate: 'https://doh.cleanbrowsing.org/doh/security-filter/',
    dohProvider: 'CleanBrowsing Security DoH',
    proxyRules: 'direct://',
    isTunnel: false,
  },
  de: {
    id: 'de',
    name: 'Quad9 Europe DoH',
    country: 'Europe Privacy DNS',
    flag: '🇩🇪',
    dohTemplate: 'https://dns.quad9.net/dns-query',
    dohProvider: 'Quad9 Europe DoH',
    proxyRules: 'direct://',
    isTunnel: false,
  },
}

function applyDohTemplate(template) {
  try {
    if (!app || typeof app.configureHostResolver !== 'function') return
    if (template) {
      app.configureHostResolver({
        secureDnsMode: 'automatic',
        secureDnsServers: [template],
      })
    } else {
      app.configureHostResolver({
        secureDnsMode: 'off',
        secureDnsServers: [],
      })
    }
  } catch (e) {
    console.warn('[NeXusWeb DoH] Host resolver config warning:', e.message)
  }
}

class VpnEngine {
  constructor() {
    this.activeRegion = 'direct'
    this.activeMode = 'direct'
    this.customProxy = null
    this.stats = {
      requestsProtected: 0,
      dnsQueriesEncrypted: 0,
      activeRegion: 'direct',
      connectedAt: null,
    }
  }

  async start() {
    return true
  }

  async stop() {
    return true
  }

  async setRegion(region, customRules = null) {
    const cleanRegion = region || 'direct'
    if (customRules) {
      this.activeRegion = 'custom'
      this.activeMode = 'proxy'
      this.customProxy = customRules
      this.stats.activeRegion = 'custom'
      this.stats.connectedAt = Date.now()
      return {
        mode: 'proxy',
        region: 'custom',
        proxyRules: customRules,
        isTunnel: true,
        profile: {
          id: 'custom',
          name: 'Custom Proxy Tunnel',
          country: 'Custom Proxy Egress',
          flag: '⚡',
          dohProvider: 'Custom Gateway',
          proxyRules: customRules,
          isTunnel: true,
        },
      }
    }

    const profile = REGIONAL_PROFILES[cleanRegion] || REGIONAL_PROFILES.direct
    this.activeRegion = profile.id
    this.customProxy = null
    // Only mark as 'proxy' when an actual proxy route exists; DoH profiles keep direct routing
    this.activeMode = profile.dohTemplate ? 'doh' : 'direct'
    this.stats.activeRegion = profile.id
    this.stats.connectedAt = profile.dohTemplate ? Date.now() : null

    applyDohTemplate(profile.dohTemplate)

    return {
      mode: this.activeMode,
      region: profile.id,
      proxyRules: profile.proxyRules || 'direct://',
      isTunnel: false,
      profile,
    }
  }

  getConfig() {
    if (this.activeMode === 'proxy' && this.customProxy) {
      return {
        mode: 'proxy',
        region: 'custom',
        customProxy: this.customProxy,
        isTunnel: true,
        stats: this.stats,
        nodeInfo: {
          id: 'custom',
          name: 'Custom Proxy Tunnel',
          country: 'Custom Proxy Egress',
          flag: '⚡',
          dohProvider: 'Custom Gateway',
          proxyRules: this.customProxy,
          isTunnel: true,
        },
      }
    }
    const profile = REGIONAL_PROFILES[this.activeRegion] || REGIONAL_PROFILES.direct
    return {
      mode: this.activeMode,
      region: this.activeRegion,
      customProxy: null,
      isTunnel: false,
      stats: this.stats,
      nodeInfo: profile,
    }
  }
}

const vpnEngine = new VpnEngine()

module.exports = {
  vpnEngine,
  REGIONAL_PROFILES,
}
