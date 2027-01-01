use std::net::IpAddr;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::RwLock;

use serde::Serialize;
use serde_json::{json, Value};
use url::Url;

const ADBLOCK_INJECT_JS: &str = include_str!("adblock_inject.js");

const HARD_WHITELIST_DOMAINS: &[&str] = &[
    // Google Sign-In & required static assets
    "accounts.google.com",
    "apis.google.com",
    "oauth2.googleapis.com",
    "ssl.gstatic.com",
    "accounts.gstatic.com",
    "accounts.youtube.com",
    // Cloudflare Turnstile
    "challenges.cloudflare.com",
    // hCaptcha
    "hcaptcha.com",
    // reCAPTCHA fallback domain
    "recaptcha.net",
];

const AD_DOMAINS: &[&str] = &[
    "doubleclick.net",
    "googlesyndication.com",
    "googleadservices.com",
    "taboola.com",
    "outbrain.com",
    "pubmatic.com",
    "rubiconproject.com",
    "adnxs.com",
    "popads.net",
    "propellerads.com",
    "zedo.com",
    "mgid.com",
    "revcontent.com",
];

const AD_HOST_PREFIXES: &[&str] = &["adservice.google.", "criteo."];

const AD_PATH_SUBSTRINGS: &[&str] = &[
    "/pagead/",
    "/api/stats/ads",
    "/ptracking",
    "/midroll",
    "/doubleclick.net",
];

const TRACKER_DOMAINS: &[&str] = &[
    "google-analytics.com",
    "googletagmanager.com",
    "connect.facebook.net",
    "analytics.tiktok.com",
    "bat.bing.com",
    "scorecardresearch.com",
    "hotjar.com",
    "mixpanel.com",
    "amplitude.com",
    "segment.io",
    "segment.com",
    "fullstory.com",
    "clarity.ms",
    "mouseflow.com",
    "quantserve.com",
];

const TRACKER_PATH_SUBSTRINGS: &[&str] = &[
    "/gtag/js",
    "/analytics.js",
    "/fbevents.js",
    "/collect?",
];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum AdblockLevel {
    Off,
    Standard,
    Strict,
}

impl AdblockLevel {
    pub fn from_str_lossy(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "off" | "disabled" | "none" | "false" | "0" => Self::Off,
            "strict" | "aggressive" | "high" => Self::Strict,
            _ => Self::Standard,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Off => "off",
            Self::Standard => "standard",
            Self::Strict => "strict",
        }
    }
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct AdblockStats {
    #[serde(rename = "adsBlocked")]
    pub ads_blocked: u64,
    #[serde(rename = "trackersBlocked")]
    pub trackers_blocked: u64,
    #[serde(rename = "youtubeAdsSkipped")]
    pub youtube_ads_skipped: u64,
    #[serde(rename = "httpsUpgrades")]
    pub https_upgrades: u64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum BlockDecision {
    Allow,
    BlockAd,
    BlockTracker,
    UpgradeHttps(String),
}

#[derive(Clone, Debug)]
struct AdblockConfig {
    level: AdblockLevel,
    yt_ad_shield: bool,
    yt_anti_adblock: bool,
    cosmetic_hiding: bool,
    https_upgrade: bool,
    whitelist: Vec<String>,
}

impl Default for AdblockConfig {
    fn default() -> Self {
        Self {
            level: AdblockLevel::Standard,
            yt_ad_shield: true,
            yt_anti_adblock: true,
            cosmetic_hiding: true,
            https_upgrade: false,
            whitelist: Vec::new(),
        }
    }
}

pub struct AdblockEngine {
    config: RwLock<AdblockConfig>,
    ads_blocked: AtomicU64,
    trackers_blocked: AtomicU64,
    youtube_ads_skipped: AtomicU64,
    https_upgrades: AtomicU64,
}

impl Default for AdblockEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl AdblockEngine {
    pub fn new() -> Self {
        Self {
            config: RwLock::new(AdblockConfig::default()),
            ads_blocked: AtomicU64::new(0),
            trackers_blocked: AtomicU64::new(0),
            youtube_ads_skipped: AtomicU64::new(0),
            https_upgrades: AtomicU64::new(0),
        }
    }

    pub fn update_from_settings(&self, settings: &Value) {
        let Some(obj) = settings.as_object() else {
            return;
        };
        let mut cfg = self.config.write().unwrap_or_else(|e| e.into_inner());

        if let Some(level_val) = obj.get("adblockLevel") {
            if let Some(s) = level_val.as_str() {
                cfg.level = AdblockLevel::from_str_lossy(s);
            } else if let Some(b) = level_val.as_bool() {
                cfg.level = if b {
                    AdblockLevel::Standard
                } else {
                    AdblockLevel::Off
                };
            }
        }
        if let Some(v) = obj
            .get("youtubeAdShield")
            .or_else(|| obj.get("ytAdShield"))
            .and_then(parse_bool_lossy)
        {
            cfg.yt_ad_shield = v;
        }
        if let Some(v) = obj
            .get("antiAdblockDefuser")
            .or_else(|| obj.get("ytAntiAdblock"))
            .and_then(parse_bool_lossy)
        {
            cfg.yt_anti_adblock = v;
        }
        if let Some(v) = obj
            .get("cosmeticFiltering")
            .or_else(|| obj.get("cosmeticHiding"))
            .and_then(parse_bool_lossy)
        {
            cfg.cosmetic_hiding = v;
        }
        if let Some(v) = obj
            .get("httpsOnly")
            .or_else(|| obj.get("httpsUpgrade"))
            .and_then(parse_bool_lossy)
        {
            cfg.https_upgrade = v;
        }
        if let Some(wl) = obj.get("adblockWhitelist") {
            cfg.whitelist = parse_whitelist_value(wl);
        }
    }

    pub fn is_hard_whitelisted(host: &str) -> bool {
        let raw = host.trim().to_ascii_lowercase();
        if raw.is_empty() {
            return false;
        }
        if raw.starts_with("nexusui://") || raw == "nexusui" {
            return true;
        }
        let normalized = normalize_host(&raw);
        if normalized.is_empty() {
            return false;
        }
        if is_localhost_or_lan(&normalized) {
            return true;
        }
        HARD_WHITELIST_DOMAINS
            .iter()
            .any(|domain| is_host_in_domain(&normalized, domain))
    }

    pub fn evaluate(&self, url: &str, page_host: &str, is_main_frame: bool) -> BlockDecision {
        let trimmed = url.trim();
        if trimmed.is_empty() {
            return BlockDecision::Allow;
        }
        let lower_url = trimmed.to_ascii_lowercase();
        if lower_url.starts_with("nexusui://") {
            return BlockDecision::Allow;
        }
        let Ok(parsed) = Url::parse(trimmed) else {
            return BlockDecision::Allow;
        };
        let scheme = parsed.scheme();
        if scheme != "http" && scheme != "https" {
            return BlockDecision::Allow;
        }
        let Some(raw_host) = parsed.host_str() else {
            return BlockDecision::Allow;
        };
        let req_host = normalize_host(raw_host);
        if req_host.is_empty() || is_localhost_or_lan(&req_host) || Self::is_hard_whitelisted(&req_host)
        {
            return BlockDecision::Allow;
        }

        let path_lower = parsed.path().to_ascii_lowercase();
        if is_challenge_path(&path_lower) {
            return BlockDecision::Allow;
        }

        let norm_page_host = normalize_host(page_host);
        if !norm_page_host.is_empty() && is_auth_or_captcha_domain(&norm_page_host) {
            return BlockDecision::Allow;
        }

        let cfg = self.config.read().unwrap_or_else(|e| e.into_inner()).clone();

        if is_host_in_list(&req_host, &cfg.whitelist)
            || (!norm_page_host.is_empty() && is_host_in_list(&norm_page_host, &cfg.whitelist))
        {
            return BlockDecision::Allow;
        }

        // Main-frame navigations are never blocked, only optionally upgraded to HTTPS.
        if is_main_frame {
            if cfg.https_upgrade && scheme == "http" {
                let mut upgraded = parsed;
                if upgraded.set_scheme("https").is_ok() {
                    self.https_upgrades.fetch_add(1, Ordering::Relaxed);
                    return BlockDecision::UpgradeHttps(upgraded.to_string());
                }
            }
            return BlockDecision::Allow;
        }

        if cfg.level == AdblockLevel::Off {
            return BlockDecision::Allow;
        }

        // Never block YouTube media streams on googlevideo.com.
        if is_host_in_domain(&req_host, "googlevideo.com") {
            return BlockDecision::Allow;
        }

        let path_and_query = match parsed.query() {
            Some(q) => format!("{path_lower}?{}", q.to_ascii_lowercase()),
            None => path_lower,
        };

        if matches_ad_rule(&req_host, &path_and_query) {
            self.ads_blocked.fetch_add(1, Ordering::Relaxed);
            return BlockDecision::BlockAd;
        }

        if cfg.level == AdblockLevel::Strict && matches_tracker_rule(&req_host, &path_and_query) {
            self.trackers_blocked.fetch_add(1, Ordering::Relaxed);
            return BlockDecision::BlockTracker;
        }

        BlockDecision::Allow
    }

    pub fn record_yt_ad_skipped(&self, count: u64) {
        if count > 0 {
            self.youtube_ads_skipped.fetch_add(count, Ordering::Relaxed);
        }
    }

    pub fn get_stats(&self) -> Value {
        let stats = AdblockStats {
            ads_blocked: self.ads_blocked.load(Ordering::Relaxed),
            trackers_blocked: self.trackers_blocked.load(Ordering::Relaxed),
            youtube_ads_skipped: self.youtube_ads_skipped.load(Ordering::Relaxed),
            https_upgrades: self.https_upgrades.load(Ordering::Relaxed),
        };
        serde_json::to_value(stats).unwrap_or_else(|_| json!({}))
    }

    pub fn clear_stats(&self) -> Value {
        self.ads_blocked.store(0, Ordering::Relaxed);
        self.trackers_blocked.store(0, Ordering::Relaxed);
        self.youtube_ads_skipped.store(0, Ordering::Relaxed);
        self.https_upgrades.store(0, Ordering::Relaxed);
        self.get_stats()
    }

    pub fn build_injection_script(&self, page_url: &str) -> Option<String> {
        let trimmed = page_url.trim();
        let parsed = Url::parse(trimmed).ok()?;
        let scheme = parsed.scheme();
        if scheme != "http" && scheme != "https" {
            return None;
        }
        let host = normalize_host(parsed.host_str()?);
        if host.is_empty() || Self::is_hard_whitelisted(&host) {
            return None;
        }
        if is_challenge_path(&parsed.path().to_ascii_lowercase()) {
            return None;
        }

        let cfg = self.config.read().unwrap_or_else(|e| e.into_inner()).clone();
        if cfg.level == AdblockLevel::Off {
            return None;
        }
        if is_host_in_list(&host, &cfg.whitelist) {
            return None;
        }

        let is_youtube = is_youtube_host(&host);
        let should_run = cfg.cosmetic_hiding || (is_youtube && (cfg.yt_ad_shield || cfg.yt_anti_adblock));
        if !should_run {
            return None;
        }

        let cfg_json = json!({
            "ytAdShield": cfg.yt_ad_shield,
            "ytAntiAdblock": cfg.yt_anti_adblock,
            "cosmeticHiding": cfg.cosmetic_hiding,
            "isYouTube": is_youtube,
            "level": cfg.level.as_str(),
        });

        Some(format!(
            "(function(){{window.__NEXUS_ADSHIELD_CFG__={};\n{}\n}})();",
            cfg_json, ADBLOCK_INJECT_JS
        ))
    }
}

fn parse_bool_lossy(value: &Value) -> Option<bool> {
    match value {
        Value::Bool(b) => Some(*b),
        Value::Number(n) => n.as_i64().map(|i| i != 0),
        Value::String(s) => match s.trim().to_ascii_lowercase().as_str() {
            "true" | "1" | "yes" | "on" => Some(true),
            "false" | "0" | "no" | "off" => Some(false),
            _ => None,
        },
        _ => None,
    }
}

fn parse_whitelist_value(value: &Value) -> Vec<String> {
    let mut out = Vec::new();
    match value {
        Value::Array(items) => {
            for item in items {
                if let Some(s) = item.as_str() {
                    push_normalized_whitelist(&mut out, s);
                }
            }
        }
        Value::String(s) => {
            let trimmed = s.trim();
            if trimmed.starts_with('[') {
                if let Ok(Value::Array(items)) = serde_json::from_str::<Value>(trimmed) {
                    for item in items {
                        if let Some(entry) = item.as_str() {
                            push_normalized_whitelist(&mut out, entry);
                        }
                    }
                    return out;
                }
            }
            for part in trimmed.split(|c: char| c == ',' || c == ';' || c.is_whitespace()) {
                push_normalized_whitelist(&mut out, part);
            }
        }
        _ => {}
    }
    out
}

fn push_normalized_whitelist(out: &mut Vec<String>, raw: &str) {
    let host = normalize_host(raw);
    if !host.is_empty() && !out.contains(&host) {
        out.push(host);
    }
}

fn normalize_host(raw: &str) -> String {
    let mut s = raw.trim().to_ascii_lowercase();
    if s.is_empty() {
        return String::new();
    }
    if let Some((_, rest)) = s.split_once("://") {
        s = rest.to_string();
    }
    if let Some((before_path, _)) = s.split_once(|c| c == '/' || c == '?' || c == '#') {
        s = before_path.to_string();
    }
    if let Some((_, after_at)) = s.rsplit_once('@') {
        s = after_at.to_string();
    }
    if s.starts_with('[') {
        if let Some(end) = s.find(']') {
            s = s[1..end].to_string();
        }
    } else if s.bytes().filter(|&b| b == b':').count() == 1 {
        if let Some((host_only, _)) = s.split_once(':') {
            s = host_only.to_string();
        }
    }
    while let Some(stripped) = s.strip_prefix("*.") {
        s = stripped.to_string();
    }
    s.trim_matches('.').to_string()
}

fn is_localhost_or_lan(host: &str) -> bool {
    if host == "localhost" || host.ends_with(".localhost") || host.ends_with(".local") {
        return true;
    }
    if let Ok(ip) = host.parse::<IpAddr>() {
        return match ip {
            IpAddr::V4(v4) => {
                v4.is_loopback() || v4.is_private() || v4.is_link_local() || v4.is_unspecified()
            }
            IpAddr::V6(v6) => {
                let seg0 = v6.segments()[0];
                v6.is_loopback()
                    || v6.is_unspecified()
                    || (seg0 & 0xfe00) == 0xfc00
                    || (seg0 & 0xffc0) == 0xfe80
            }
        };
    }
    false
}

fn is_auth_or_captcha_domain(host: &str) -> bool {
    HARD_WHITELIST_DOMAINS
        .iter()
        .any(|domain| is_host_in_domain(host, domain))
}

fn is_host_in_domain(host: &str, domain: &str) -> bool {
    host == domain
        || (host.len() > domain.len()
            && host.ends_with(domain)
            && host.as_bytes()[host.len() - domain.len() - 1] == b'.')
}

fn host_has_label_prefix(host: &str, prefix: &str) -> bool {
    host.starts_with(prefix) || host.contains(&format!(".{prefix}"))
}

fn is_host_in_list(host: &str, list: &[String]) -> bool {
    list.iter().any(|entry| is_host_in_domain(host, entry))
}

fn is_challenge_path(path_lower: &str) -> bool {
    path_lower == "/recaptcha"
        || path_lower.contains("/recaptcha/")
        || path_lower.contains("/cdn-cgi/challenge-platform/")
}

fn is_youtube_host(host: &str) -> bool {
    is_host_in_domain(host, "youtube.com") || is_host_in_domain(host, "youtube-nocookie.com")
}

fn matches_ad_rule(host: &str, path_and_query: &str) -> bool {
    if AD_DOMAINS.iter().any(|domain| is_host_in_domain(host, domain)) {
        return true;
    }
    if AD_HOST_PREFIXES
        .iter()
        .any(|prefix| host_has_label_prefix(host, prefix))
    {
        return true;
    }
    AD_PATH_SUBSTRINGS
        .iter()
        .any(|needle| path_and_query.contains(needle))
}

fn matches_tracker_rule(host: &str, path_and_query: &str) -> bool {
    if TRACKER_DOMAINS
        .iter()
        .any(|domain| is_host_in_domain(host, domain))
    {
        return true;
    }
    TRACKER_PATH_SUBSTRINGS
        .iter()
        .any(|needle| path_and_query.contains(needle))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn level_parsing_defaults_to_standard() {
        assert_eq!(AdblockLevel::from_str_lossy("off"), AdblockLevel::Off);
        assert_eq!(AdblockLevel::from_str_lossy("DISABLED"), AdblockLevel::Off);
        assert_eq!(AdblockLevel::from_str_lossy("strict"), AdblockLevel::Strict);
        assert_eq!(AdblockLevel::from_str_lossy("Aggressive"), AdblockLevel::Strict);
        assert_eq!(AdblockLevel::from_str_lossy("standard"), AdblockLevel::Standard);
        assert_eq!(AdblockLevel::from_str_lossy("unknown"), AdblockLevel::Standard);
        assert_eq!(AdblockLevel::from_str_lossy(""), AdblockLevel::Standard);
    }

    #[test]
    fn hard_whitelist_allows_auth_captcha_and_local() {
        for host in [
            "accounts.google.com",
            "apis.google.com",
            "oauth2.googleapis.com",
            "ssl.gstatic.com",
            "accounts.gstatic.com",
            "accounts.youtube.com",
            "challenges.cloudflare.com",
            "hcaptcha.com",
            "newassets.hcaptcha.com",
            "js.hcaptcha.com",
            "localhost",
            "localhost:5173",
            "dev.localhost",
            "127.0.0.1",
            "[::1]",
            "::1",
            "192.168.1.42",
            "10.0.0.8",
            "172.16.5.1",
            "nas.local",
            "nexusui://shell/index.html",
        ] {
            assert!(
                AdblockEngine::is_hard_whitelisted(host),
                "expected {host} to be hard-whitelisted"
            );
        }

        assert!(!AdblockEngine::is_hard_whitelisted("www.google.com"));
        assert!(!AdblockEngine::is_hard_whitelisted("doubleclick.net"));
        assert!(!AdblockEngine::is_hard_whitelisted("example.com"));
    }

    #[test]
    fn recaptcha_and_challenge_paths_are_allowed() {
        let engine = AdblockEngine::new();
        engine.update_from_settings(&json!({ "adblockLevel": "strict" }));

        assert_eq!(
            engine.evaluate(
                "https://www.google.com/recaptcha/api.js",
                "example.com",
                false
            ),
            BlockDecision::Allow
        );
        assert_eq!(
            engine.evaluate(
                "https://example.com/cdn-cgi/challenge-platform/scripts/jsd/main.js",
                "example.com",
                false
            ),
            BlockDecision::Allow
        );
        assert_eq!(
            engine.evaluate("nexusui://app/index.html", "nexusui://app", true),
            BlockDecision::Allow
        );
        assert_eq!(
            engine.evaluate(
                "https://stats.g.doubleclick.net/r/collect?v=1",
                "accounts.google.com",
                false
            ),
            BlockDecision::Allow
        );
    }

    #[test]
    fn standard_blocks_ads_but_allows_trackers() {
        let engine = AdblockEngine::new();

        assert_eq!(
            engine.evaluate(
                "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
                "news.example",
                false
            ),
            BlockDecision::BlockAd
        );
        assert_eq!(
            engine.evaluate(
                "https://adservice.google.co.uk/adsid/integrator.js",
                "news.example",
                false
            ),
            BlockDecision::BlockAd
        );
        assert_eq!(
            engine.evaluate(
                "https://static.criteo.net/js/ld/ld.js",
                "news.example",
                false
            ),
            BlockDecision::BlockAd
        );
        assert_eq!(
            engine.evaluate(
                "https://www.youtube.com/api/stats/ads?adunit=1",
                "www.youtube.com",
                false
            ),
            BlockDecision::BlockAd
        );
        assert_eq!(
            engine.evaluate(
                "https://www.google-analytics.com/analytics.js",
                "news.example",
                false
            ),
            BlockDecision::Allow
        );
        assert_eq!(
            engine.evaluate(
                "https://doubleclick.net/ad-landing",
                "news.example",
                true
            ),
            BlockDecision::Allow
        );
        assert_eq!(
            engine.evaluate("https://notdoubleclick.net/app.js", "news.example", false),
            BlockDecision::Allow
        );

        let stats = engine.get_stats();
        assert_eq!(stats["adsBlocked"], 4);
        assert_eq!(stats["trackersBlocked"], 0);
    }

    #[test]
    fn strict_blocks_trackers_and_off_allows_everything() {
        let engine = AdblockEngine::new();
        engine.update_from_settings(&json!({ "adblockLevel": "strict" }));

        assert_eq!(
            engine.evaluate(
                "https://www.googletagmanager.com/gtag/js?id=G-123",
                "shop.example",
                false
            ),
            BlockDecision::BlockTracker
        );
        assert_eq!(
            engine.evaluate(
                "https://connect.facebook.net/en_US/fbevents.js",
                "shop.example",
                false
            ),
            BlockDecision::BlockTracker
        );
        assert_eq!(
            engine.evaluate(
                "https://metrics.shop.example/collect?cid=abc",
                "shop.example",
                false
            ),
            BlockDecision::BlockTracker
        );
        assert_eq!(
            engine.evaluate(
                "https://metrics.shop.example/collection/items",
                "shop.example",
                false
            ),
            BlockDecision::Allow
        );

        engine.update_from_settings(&json!({ "adblockLevel": "off" }));
        assert_eq!(
            engine.evaluate(
                "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
                "shop.example",
                false
            ),
            BlockDecision::Allow
        );
        assert_eq!(
            engine.evaluate(
                "https://www.google-analytics.com/analytics.js",
                "shop.example",
                false
            ),
            BlockDecision::Allow
        );

        let stats = engine.get_stats();
        assert_eq!(stats["trackersBlocked"], 3);
        let cleared = engine.clear_stats();
        assert_eq!(cleared["trackersBlocked"], 0);
        assert_eq!(cleared["adsBlocked"], 0);
    }

    #[test]
    fn user_whitelist_exempts_matching_pages_and_domains() {
        let engine = AdblockEngine::new();
        engine.update_from_settings(&json!({
            "adblockLevel": "strict",
            "adblockWhitelist": ["https://Example.COM/path", "trusted.net"]
        }));

        assert_eq!(
            engine.evaluate(
                "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
                "www.example.com",
                false
            ),
            BlockDecision::Allow
        );
        assert_eq!(
            engine.evaluate(
                "https://sub.trusted.net/analytics.js",
                "other.example",
                false
            ),
            BlockDecision::Allow
        );
        assert!(engine
            .build_injection_script("https://www.example.com/article")
            .is_none());
    }

    #[test]
    fn https_upgrade_only_applies_to_non_local_main_frames() {
        let engine = AdblockEngine::new();
        engine.update_from_settings(&json!({ "httpsOnly": true }));

        assert_eq!(
            engine.evaluate("http://example.com/page?a=1", "example.com", true),
            BlockDecision::UpgradeHttps("https://example.com/page?a=1".to_string())
        );
        assert_eq!(
            engine.evaluate("http://example.com/style.css", "example.com", false),
            BlockDecision::Allow
        );
        assert_eq!(
            engine.evaluate("http://localhost:3000/app", "localhost", true),
            BlockDecision::Allow
        );
        assert_eq!(
            engine.evaluate("http://192.168.1.10/admin", "192.168.1.10", true),
            BlockDecision::Allow
        );
        assert_eq!(engine.get_stats()["httpsUpgrades"], 1);
    }

    #[test]
    fn googlevideo_streams_are_never_blocked() {
        let engine = AdblockEngine::new();
        engine.update_from_settings(&json!({ "adblockLevel": "strict" }));

        assert_eq!(
            engine.evaluate(
                "https://rr1---sn-abcd.googlevideo.com/videoplayback?ctier=L&expire=999",
                "www.youtube.com",
                false
            ),
            BlockDecision::Allow
        );
        assert_eq!(
            engine.evaluate(
                "https://rr2.googlevideo.com/ptracking?id=123",
                "www.youtube.com",
                false
            ),
            BlockDecision::Allow
        );
    }

    #[test]
    fn injection_script_respects_host_and_settings() {
        let engine = AdblockEngine::new();

        let yt_script = engine
            .build_injection_script("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
            .expect("expected YouTube injection script");
        assert!(yt_script.contains("\"isYouTube\":true"));
        assert!(yt_script.contains("\"ytAdShield\":true"));
        assert!(yt_script.contains("__nexusAdShieldInstalled"));

        assert!(engine
            .build_injection_script("https://accounts.google.com/signin")
            .is_none());
        assert!(engine
            .build_injection_script("https://challenges.cloudflare.com/turnstile")
            .is_none());
        assert!(engine
            .build_injection_script("https://www.google.com/recaptcha/api2/demo")
            .is_none());
        assert!(engine
            .build_injection_script("nexusui://home/index.html")
            .is_none());

        engine.update_from_settings(&json!({
            "cosmeticHiding": false,
            "ytAdShield": false,
            "ytAntiAdblock": false
        }));
        assert!(engine
            .build_injection_script("https://www.youtube.com/watch?v=abc")
            .is_none());

        engine.record_yt_ad_skipped(2);
        assert_eq!(engine.get_stats()["youtubeAdsSkipped"], 2);
    }
}
