use crate::proxy_relay::{probe_upstream, ProxyRelay, UpstreamProxy};
use crate::storage::Storage;
use serde_json::{Map, Value};
use std::time::{Duration, Instant};

#[derive(Debug, Clone)]
pub struct PublicRelayNode {
    pub id: &'static str,
    pub name: &'static str,
    pub country: &'static str,
    pub flag: &'static str,
    pub desc: &'static str,
    pub url: &'static str,
    pub default_online: bool,
    pub note: &'static str,
}

/// Third-party public HTTPS CONNECT proxies carried over from V9.6.0.
/// Default route is ALWAYS `direct`. Public relays are strictly opt-in and
/// never labeled as ChevronNexus-owned VPNs or encrypted WireGuard tunnels.
pub const PUBLIC_NODES: &[PublicRelayNode] = &[
    PublicRelayNode {
        id: "sg",
        name: "Singapore",
        country: "SG",
        flag: "🇸🇬",
        desc: "Third-Party Relay (Leaseweb SG)",
        url: "https://sg4.cdnflow.net:3178",
        default_online: true,
        note: "Verified online (~700ms). Third-party public HTTPS proxy.",
    },
    PublicRelayNode {
        id: "uk",
        name: "United Kingdom",
        country: "GB",
        flag: "🇬🇧",
        desc: "Third-Party Relay (Leaseweb UK)",
        url: "https://uk25.contentnode.net:16927",
        default_online: true,
        note: "Verified online (~1.1s). Third-party public HTTPS proxy.",
    },
    PublicRelayNode {
        id: "nl",
        name: "Netherlands",
        country: "NL",
        flag: "🇳🇱",
        desc: "Third-Party Relay (Unstable)",
        url: "https://nl126.servefaststatic.work:443",
        default_online: false,
        note: "TLS handshake OK, CONNECT timed out in live test. Use Probe to re-check.",
    },
    PublicRelayNode {
        id: "us",
        name: "United States",
        country: "US",
        flag: "🇺🇸",
        desc: "Offline (Timed Out)",
        url: "https://us25.datafrenzy.org:4463",
        default_online: false,
        note: "Node offline (TCP timeout in live check).",
    },
];

pub fn find_node(id: &str) -> Option<&'static PublicRelayNode> {
    let key = id.trim().to_ascii_lowercase();
    PUBLIC_NODES.iter().find(|n| n.id == key)
}

pub fn initial_upstream_from_storage(storage: &Storage) -> Option<UpstreamProxy> {
    let settings = storage.get_settings().ok()?;
    let custom = settings
        .get("customProxy")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if !custom.is_empty() {
        return UpstreamProxy::parse(custom).ok();
    }
    let region = settings
        .get("proxyRegion")
        .and_then(|v| v.as_str())
        .unwrap_or("direct")
        .trim()
        .to_ascii_lowercase();
    if region == "direct" || region.is_empty() {
        return None;
    }
    let node = find_node(&region)?;
    UpstreamProxy::parse(node.url).ok()
}

pub fn nodes_json() -> Value {
    let mut arr = Vec::with_capacity(PUBLIC_NODES.len() + 1);
    arr.push(serde_json::json!({
        "id": "direct",
        "name": "Direct Route",
        "country": "Local",
        "flag": "🌐",
        "desc": "Hardware Network (Default)",
        "online": true,
        "thirdParty": false,
        "note": "Direct OS connection with no proxy relay.",
    }));
    for n in PUBLIC_NODES {
        arr.push(serde_json::json!({
            "id": n.id,
            "name": n.name,
            "country": n.country,
            "flag": n.flag,
            "desc": n.desc,
            "online": n.default_online,
            "thirdParty": true,
            "note": n.note,
        }));
    }
    Value::Array(arr)
}

pub fn get_config(storage: &Storage, relay: &ProxyRelay) -> Value {
    let settings = storage.get_settings().unwrap_or(Value::Null);
    let custom = settings
        .get("customProxy")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let region = settings
        .get("proxyRegion")
        .and_then(|v| v.as_str())
        .unwrap_or("direct")
        .trim()
        .to_ascii_lowercase();

    if !custom.is_empty() && relay.get_upstream().is_some() {
        return serde_json::json!({
            "mode": "custom",
            "region": "custom",
            "proxyRules": custom,
            "relayPort": relay.port(),
            "isTunnel": true,
            "isThirdParty": false,
            "restartRequired": false,
            "nodes": nodes_json(),
            "note": "Routing live via custom proxy through local Rust relay (zero restart).",
        });
    }

    if let Some(node) = find_node(&region) {
        if relay.get_upstream().is_some() {
            return serde_json::json!({
                "mode": "relay",
                "region": node.id,
                "provider": node.name,
                "relayPort": relay.port(),
                "isTunnel": true,
                "isThirdParty": true,
                "restartRequired": false,
                "nodes": nodes_json(),
                "note": "Third-party public HTTPS relay active (zero restart). Avoid for banking or passwords.",
            });
        }
    }

    serde_json::json!({
        "mode": "direct",
        "region": "direct",
        "relayPort": relay.port(),
        "isTunnel": false,
        "isThirdParty": false,
        "restartRequired": false,
        "nodes": nodes_json(),
        "note": "Direct OS connection (zero-restart relay standing by).",
    })
}

pub fn set_region(storage: &Storage, relay: &ProxyRelay, region: &str) -> Result<Value, String> {
    let key = region.trim().to_ascii_lowercase();
    if key.is_empty() || key == "direct" {
        relay.set_upstream(None);
        let patch = serde_json::json!({
            "proxyRegion": "direct",
            "customProxy": "",
        });
        storage.update_settings(&patch).map_err(|e| e.to_string())?;
        crate::tabs::debug_log("PROXY switched -> direct (zero restart)");
        return Ok(serde_json::json!({
            "success": true,
            "mode": "direct",
            "region": "direct",
            "isTunnel": false,
            "isThirdParty": false,
            "restartRequired": false,
        }));
    }

    let node = find_node(&key)
        .ok_or_else(|| format!("Unknown relay region '{}'. Choose direct, sg, uk, or nl.", key))?;
    if node.id == "us" {
        return Err("US relay (us25.datafrenzy.org) is offline (TCP timeout). Pick SG, UK, or set a custom proxy.".to_string());
    }

    let upstream = UpstreamProxy::parse(node.url).map_err(|e| e.to_string())?;
    relay.set_upstream(Some(upstream));
    let patch = serde_json::json!({
        "proxyRegion": node.id,
        "customProxy": "",
    });
    storage.update_settings(&patch).map_err(|e| e.to_string())?;
    crate::tabs::debug_log(&format!("PROXY switched -> {} ({}) zero restart", node.id, node.url));

    Ok(serde_json::json!({
        "success": true,
        "mode": "relay",
        "region": node.id,
        "provider": node.name,
        "isTunnel": true,
        "isThirdParty": true,
        "restartRequired": false,
        "note": node.note,
    }))
}

pub fn set_custom_proxy(storage: &Storage, relay: &ProxyRelay, raw: &str) -> Result<Value, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return set_region(storage, relay, "direct");
    }

    let upstream = UpstreamProxy::parse(trimmed).map_err(|e| e.to_string())?;
    relay.set_upstream(Some(upstream));
    let patch = serde_json::json!({
        "customProxy": trimmed,
        "proxyRegion": "custom",
    });
    storage.update_settings(&patch).map_err(|e| e.to_string())?;
    crate::tabs::debug_log("PROXY switched -> custom (zero restart)");

    Ok(serde_json::json!({
        "success": true,
        "mode": "custom",
        "region": "custom",
        "proxyRules": trimmed,
        "isTunnel": true,
        "isThirdParty": false,
        "restartRequired": false,
    }))
}

pub async fn probe_nodes(relay: &ProxyRelay) -> Value {
    let tls = relay.tls_connector();
    let mut handles = Vec::with_capacity(PUBLIC_NODES.len());
    for node in PUBLIC_NODES {
        let tls_c = tls.clone();
        handles.push(tokio::spawn(async move {
            let parsed = match UpstreamProxy::parse(node.url) {
                Ok(u) => u,
                Err(e) => {
                    return (
                        node.id,
                        serde_json::json!({ "online": false, "error": e.to_string() }),
                    );
                }
            };
            match probe_upstream(&parsed, &tls_c).await {
                Ok(ms) => (
                    node.id,
                    serde_json::json!({ "online": true, "latencyMs": ms }),
                ),
                Err(e) => (
                    node.id,
                    serde_json::json!({ "online": false, "error": e.to_string() }),
                ),
            }
        }));
    }

    let mut out = Map::new();
    for h in handles {
        if let Ok((id, val)) = h.await {
            out.insert(id.to_string(), val);
        }
    }
    Value::Object(out)
}

/// Checks exit IP strictly through the active local Rust relay when a proxy/relay is enabled.
/// Never falls back to direct OS routing when a proxy is active, preventing V9's IPv6 leak.
pub async fn check_ip(storage: &Storage, relay: &ProxyRelay) -> Value {
    let active_upstream = relay.get_upstream();
    let is_proxy = active_upstream.is_some();
    let settings = storage.get_settings().unwrap_or(Value::Null);
    let region = settings
        .get("proxyRegion")
        .and_then(|v| v.as_str())
        .unwrap_or("direct")
        .to_ascii_lowercase();
    let is_third_party = is_proxy && region != "custom" && find_node(&region).is_some();

    let mut builder = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .no_proxy();
    if is_proxy {
        match reqwest::Proxy::all(relay.local_proxy_url()) {
            Ok(p) => {
                builder = builder.proxy(p);
            }
            Err(e) => {
                return serde_json::json!({
                    "success": false,
                    "isProxy": true,
                    "error": format!("Failed configuring local relay client: {}", e),
                });
            }
        }
    }

    let Ok(client) = builder.build() else {
        return serde_json::json!({ "success": false, "error": "Failed creating HTTP client" });
    };

    let start = Instant::now();
    if let Ok(resp) = client
        .get("https://ipinfo.io/json")
        .header("Connection", "close")
        .send()
        .await
    {
        if let Ok(json) = resp.json::<Value>().await {
            if let Some(ip) = json.get("ip").and_then(|v| v.as_str()) {
                return serde_json::json!({
                    "success": true,
                    "ip": ip,
                    "country": json.get("country").and_then(|v| v.as_str()).unwrap_or("Unknown"),
                    "city": json.get("city").and_then(|v| v.as_str()).unwrap_or(""),
                    "isp": json.get("org").and_then(|v| v.as_str()).unwrap_or(""),
                    "latencyMs": start.elapsed().as_millis() as u64,
                    "isProxy": is_proxy,
                    "isThirdParty": is_third_party,
                    "mode": if !is_proxy { "direct" } else if is_third_party { "relay" } else { "custom" },
                    "region": if is_proxy { region } else { "direct".to_string() },
                });
            }
        }
    }

    if let Ok(resp) = client
        .get("https://api.ipify.org?format=json")
        .header("Connection", "close")
        .send()
        .await
    {
        if let Ok(json) = resp.json::<Value>().await {
            if let Some(ip) = json.get("ip").and_then(|v| v.as_str()) {
                return serde_json::json!({
                    "success": true,
                    "ip": ip,
                    "country": if is_proxy { "Proxied" } else { "Direct" },
                    "city": "",
                    "isp": "",
                    "latencyMs": start.elapsed().as_millis() as u64,
                    "isProxy": is_proxy,
                    "isThirdParty": is_third_party,
                    "mode": if !is_proxy { "direct" } else if is_third_party { "relay" } else { "custom" },
                    "region": if is_proxy { region } else { "direct".to_string() },
                });
            }
        }
    }

    serde_json::json!({
        "success": false,
        "isProxy": is_proxy,
        "isThirdParty": is_third_party,
        "error": if is_proxy {
            "Active proxy relay failed to reach IP lookup service (node may be offline or timed out). Traffic was not leaked to direct."
        } else {
            "Unable to reach IP lookup service (check internet connection)."
        },
    })
}
