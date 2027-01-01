use anyhow::{bail, Context, Result};
use data_encoding::BASE64;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use uuid::Uuid;
use zeroize::Zeroizing;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const MAX_CONF_BYTES: usize = 128 * 1024;
const MAX_PROFILE_NAME_CHARS: usize = 80;

const NOTE_NOT_INSTALLED: &str =
    "BYO WireGuard mode (not a ChevronNexus-operated VPN). WireGuard client is not installed — install from wireguard.com/install to activate .conf tunnels.";
const NOTE_INSTALLED: &str =
    "BYO WireGuard mode (not a ChevronNexus-operated VPN). Tunnels connect directly to your own WireGuard endpoint using your local .conf file.";

#[derive(Debug, Clone, Serialize, Deserialize)]
struct ProfileMeta {
    id: String,
    name: String,
    endpoint: Option<String>,
    address: String,
    #[serde(rename = "allowedIps")]
    allowed_ips: Option<String>,
    #[serde(rename = "createdAt")]
    created_at: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct WireGuardStore {
    #[serde(rename = "activeProfileId", default)]
    active_profile_id: Option<String>,
    #[serde(default)]
    profiles: Vec<ProfileMeta>,
}

struct ParsedConfMeta {
    endpoint: Option<String>,
    address: String,
    allowed_ips: Option<String>,
}

#[derive(Clone)]
pub struct WireGuardManager {
    root_dir: PathBuf,
    store_path: PathBuf,
    store: Arc<Mutex<WireGuardStore>>,
}

impl WireGuardManager {
    pub fn new(data_dir: PathBuf) -> Self {
        let root_dir = data_dir.join("wireguard");
        let store_path = root_dir.join("profiles.json");
        let store = load_store(&store_path);
        Self {
            root_dir,
            store_path,
            store: Arc::new(Mutex::new(store)),
        }
    }

    pub fn status(&self) -> Value {
        let cli_path = detect_wireguard_cli();
        let installed = cli_path.is_some();
        let snapshot = self.store.lock().map(|g| g.clone()).unwrap_or_default();
        let profiles: Vec<Value> = snapshot
            .profiles
            .iter()
            .map(profile_to_json)
            .collect();
        let note = if installed {
            NOTE_INSTALLED
        } else {
            NOTE_NOT_INSTALLED
        };

        json!({
            "installed": installed,
            "cliPath": cli_path.map(|p| p.to_string_lossy().to_string()),
            "activeProfileId": snapshot.active_profile_id,
            "profiles": profiles,
            "note": note,
        })
    }

    /// Validates and imports a BYO WireGuard `.conf` profile.
    /// Sensitive fields (`PrivateKey`, `PresharedKey`) are stored only in the local
    /// `.conf` file and are never logged, cached in metadata, or returned to JS.
    pub fn import_config(&self, name: &str, content: &str) -> Result<Value> {
        if content.len() > MAX_CONF_BYTES {
            bail!("WireGuard config exceeds maximum allowed size (128 KB)");
        }
        let parsed = parse_and_validate_conf(content)?;

        fs::create_dir_all(&self.root_dir).with_context(|| {
            format!(
                "Failed to create WireGuard directory: {}",
                self.root_dir.display()
            )
        })?;

        // 15 chars total (`wg_` + 12 hex) stays within Linux IFNAMSIZ and Windows service limits.
        let id = format!("wg_{}", &Uuid::new_v4().simple().to_string()[..12]);
        validate_profile_id(&id)?;

        let conf_path = self.root_dir.join(format!("{id}.conf"));
        write_conf_file_secure(&conf_path, content)?;

        let safe_name = sanitize_profile_name(name);
        let meta = ProfileMeta {
            id: id.clone(),
            name: safe_name,
            endpoint: parsed.endpoint,
            address: parsed.address,
            allowed_ips: parsed.allowed_ips,
            created_at: now_iso_utc(),
        };

        let store_res = {
            let mut guard = self
                .store
                .lock()
                .map_err(|_| anyhow::anyhow!("WireGuard store lock poisoned"))?;
            guard.profiles.push(meta.clone());
            save_store(&self.store_path, &guard)
        };
        if let Err(err) = store_res {
            let _ = fs::remove_file(&conf_path);
            return Err(err);
        }

        Ok(json!({
            "success": true,
            "profile": profile_to_json(&meta),
            "status": self.status(),
        }))
    }

    pub fn remove_config(&self, id: &str) -> Result<Value> {
        validate_profile_id(id)?;

        let is_active = {
            let guard = self
                .store
                .lock()
                .map_err(|_| anyhow::anyhow!("WireGuard store lock poisoned"))?;
            if !guard.profiles.iter().any(|p| p.id == id) {
                bail!("WireGuard profile not found: {id}");
            }
            guard.active_profile_id.as_deref() == Some(id)
        };

        let mut warning: Option<String> = None;
        if is_active {
            match self.deactivate(id) {
                Ok(val) => {
                    if val.get("success").and_then(|v| v.as_bool()) == Some(false) {
                        warning = val
                            .get("error")
                            .and_then(|v| v.as_str())
                            .map(str::to_string);
                    }
                }
                Err(err) => {
                    warning = Some(err.to_string());
                }
            }
        }

        let conf_path = self.conf_path_checked(id)?;
        if let Ok(meta) = fs::symlink_metadata(&conf_path) {
            if meta.file_type().is_file() || meta.file_type().is_symlink() {
                fs::remove_file(&conf_path).with_context(|| {
                    format!("Failed to delete WireGuard config {}", conf_path.display())
                })?;
            }
        }

        {
            let mut guard = self
                .store
                .lock()
                .map_err(|_| anyhow::anyhow!("WireGuard store lock poisoned"))?;
            guard.profiles.retain(|p| p.id != id);
            if guard.active_profile_id.as_deref() == Some(id) {
                guard.active_profile_id = None;
            }
            save_store(&self.store_path, &guard)?;
        }

        Ok(json!({
            "success": true,
            "removedId": id,
            "warning": warning,
            "status": self.status(),
        }))
    }

    pub fn activate(&self, id: &str) -> Result<Value> {
        validate_profile_id(id)?;

        let prev_active = {
            let guard = self
                .store
                .lock()
                .map_err(|_| anyhow::anyhow!("WireGuard store lock poisoned"))?;
            if !guard.profiles.iter().any(|p| p.id == id) {
                bail!("WireGuard profile not found: {id}");
            }
            guard.active_profile_id.clone()
        };

        let conf_path = self.conf_path_checked(id)?;
        let meta = fs::symlink_metadata(&conf_path)
            .with_context(|| format!("WireGuard config file missing for profile {id}"))?;
        if meta.file_type().is_symlink() || !meta.is_file() {
            bail!("WireGuard config file must be a regular file");
        }

        let Some(cli) = detect_wireguard_cli() else {
            return Ok(json!({
                "success": false,
                "needsInstall": true,
                "error": "WireGuard client not installed. Install WireGuard from wireguard.com/install to activate BYO .conf tunnels.",
            }));
        };

        if let Some(old_id) = prev_active.as_deref() {
            if old_id != id && validate_profile_id(old_id).is_ok() {
                if let Ok(old_conf) = self.conf_path_checked(old_id) {
                    let _ = run_deactivate_cli(&cli, old_id, &old_conf);
                }
            }
        }

        match run_activate_cli(&cli, &conf_path) {
            CliOutcome::Success => {
                let mut guard = self
                    .store
                    .lock()
                    .map_err(|_| anyhow::anyhow!("WireGuard store lock poisoned"))?;
                guard.active_profile_id = Some(id.to_string());
                save_store(&self.store_path, &guard)?;
                drop(guard);
                Ok(json!({
                    "success": true,
                    "activeProfileId": id,
                    "status": self.status(),
                }))
            }
            CliOutcome::NeedsElevation(details) => Ok(json!({
                "success": false,
                "needsInstall": false,
                "needsElevation": true,
                "error": "Administrator/root privileges are required to activate a WireGuard tunnel. Run NeXusWeb elevated or activate this .conf directly in the WireGuard app.",
                "details": details,
            })),
            CliOutcome::Failed(error) => Ok(json!({
                "success": false,
                "needsInstall": false,
                "needsElevation": false,
                "error": error,
            })),
        }
    }

    pub fn deactivate(&self, id: &str) -> Result<Value> {
        validate_profile_id(id)?;

        let Some(cli) = detect_wireguard_cli() else {
            return Ok(json!({
                "success": false,
                "needsInstall": true,
                "error": "WireGuard client not installed. Install WireGuard from wireguard.com/install to activate BYO .conf tunnels.",
            }));
        };

        let conf_path = self.conf_path_checked(id)?;
        match run_deactivate_cli(&cli, id, &conf_path) {
            CliOutcome::Success => {
                let mut guard = self
                    .store
                    .lock()
                    .map_err(|_| anyhow::anyhow!("WireGuard store lock poisoned"))?;
                if guard.active_profile_id.as_deref() == Some(id) {
                    guard.active_profile_id = None;
                    save_store(&self.store_path, &guard)?;
                }
                drop(guard);
                Ok(json!({
                    "success": true,
                    "activeProfileId": Value::Null,
                    "status": self.status(),
                }))
            }
            CliOutcome::NeedsElevation(details) => Ok(json!({
                "success": false,
                "needsInstall": false,
                "needsElevation": true,
                "error": "Administrator/root privileges are required to deactivate the WireGuard tunnel service. Run NeXusWeb elevated or disconnect it in the WireGuard app.",
                "details": details,
            })),
            CliOutcome::Failed(error) => Ok(json!({
                "success": false,
                "needsInstall": false,
                "needsElevation": false,
                "error": error,
            })),
        }
    }

    fn conf_path_checked(&self, id: &str) -> Result<PathBuf> {
        validate_profile_id(id)?;
        let path = self.root_dir.join(format!("{id}.conf"));
        if path.parent() != Some(self.root_dir.as_path()) {
            bail!("Invalid WireGuard profile path");
        }
        Ok(path)
    }
}

enum CliOutcome {
    Success,
    NeedsElevation(String),
    Failed(String),
}

#[cfg(target_os = "windows")]
fn run_activate_cli(cli: &Path, conf_path: &Path) -> CliOutcome {
    let output = Command::new(cli)
        .arg("/installtunnelservice")
        .arg(conf_path)
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    classify_cli_result(output, "install WireGuard tunnel service")
}

#[cfg(target_os = "windows")]
fn run_deactivate_cli(cli: &Path, tunnel_name: &str, _conf_path: &Path) -> CliOutcome {
    let output = Command::new(cli)
        .arg("/uninstalltunnelservice")
        .arg(tunnel_name)
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    classify_cli_result(output, "uninstall WireGuard tunnel service")
}

#[cfg(not(target_os = "windows"))]
fn run_activate_cli(cli: &Path, conf_path: &Path) -> CliOutcome {
    let output = Command::new(cli).arg("up").arg(conf_path).output();
    classify_cli_result(output, "bring up WireGuard tunnel")
}

#[cfg(not(target_os = "windows"))]
fn run_deactivate_cli(cli: &Path, _tunnel_name: &str, conf_path: &Path) -> CliOutcome {
    let output = Command::new(cli).arg("down").arg(conf_path).output();
    classify_cli_result(output, "bring down WireGuard tunnel")
}

fn classify_cli_result(
    output: std::io::Result<std::process::Output>,
    action: &str,
) -> CliOutcome {
    let out = match output {
        Ok(o) => o,
        Err(err) => {
            #[cfg(target_os = "windows")]
            if err.raw_os_error() == Some(740) || err.raw_os_error() == Some(5) {
                return CliOutcome::NeedsElevation(sanitize_cli_output(&err.to_string()));
            }
            return CliOutcome::Failed(format!(
                "Failed to {action}: {}",
                sanitize_cli_output(&err.to_string())
            ));
        }
    };
    if out.status.success() {
        return CliOutcome::Success;
    }

    let stderr = String::from_utf8_lossy(&out.stderr);
    let stdout = String::from_utf8_lossy(&out.stdout);
    let combined = if stderr.trim().is_empty() {
        stdout.trim().to_string()
    } else {
        stderr.trim().to_string()
    };
    let clean = sanitize_cli_output(&combined);
    let lower = clean.to_ascii_lowercase();
    let code = out.status.code().unwrap_or(-1);

    let is_elevation = lower.contains("access is denied")
        || lower.contains("requires elevation")
        || lower.contains("administrator")
        || lower.contains("must be run as root")
        || lower.contains("operation not permitted")
        || lower.contains("permission denied")
        || lower.contains("cap_net_admin")
        || lower.contains("error 5")
        || code == 5
        || code == 740;

    if is_elevation {
        CliOutcome::NeedsElevation(if clean.is_empty() {
            format!("WireGuard exited with status {code}")
        } else {
            clean
        })
    } else if clean.is_empty() {
        CliOutcome::Failed(format!("Failed to {action} (exit code {code})"))
    } else {
        CliOutcome::Failed(format!("Failed to {action} (exit code {code}): {clean}"))
    }
}

/// Defense-in-depth redaction so CLI output never accidentally leaks a 32-byte base64 key.
fn sanitize_cli_output(text: &str) -> String {
    let strip_punct = |c: char| matches!(c, '"' | '\'' | ',' | ';' | ':' | '(' | ')');
    let redacted: Vec<String> = text
        .split_whitespace()
        .map(|tok| {
            let trimmed = tok.trim_matches(strip_punct);
            if is_valid_wg_key(trimmed) {
                return "[REDACTED_KEY]".to_string();
            }
            if let Some((k, v)) = trimmed.split_once('=') {
                if is_valid_wg_key(v.trim_matches(strip_punct)) {
                    return format!("{k}=[REDACTED_KEY]");
                }
            }
            tok.to_string()
        })
        .collect();
    let joined = redacted.join(" ");
    let truncated: String = joined.chars().take(600).collect();
    if truncated.len() < joined.len() {
        format!("{truncated}...")
    } else {
        joined
    }
}

#[cfg(target_os = "windows")]
fn detect_wireguard_cli() -> Option<PathBuf> {
    let mut candidates = vec![
        PathBuf::from(r"C:\Program Files\WireGuard\wireguard.exe"),
        PathBuf::from(r"C:\Program Files (x86)\WireGuard\wireguard.exe"),
    ];
    if let Some(pf) = std::env::var_os("ProgramFiles") {
        candidates.push(PathBuf::from(pf).join("WireGuard").join("wireguard.exe"));
    }
    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            candidates.push(dir.join("wireguard.exe"));
        }
    }
    candidates.into_iter().find(|p| p.is_file())
}

#[cfg(not(target_os = "windows"))]
fn detect_wireguard_cli() -> Option<PathBuf> {
    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let candidate = dir.join("wg-quick");
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    for fixed in [
        "/usr/bin/wg-quick",
        "/usr/local/bin/wg-quick",
        "/opt/homebrew/bin/wg-quick",
    ] {
        let candidate = PathBuf::from(fixed);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn parse_and_validate_conf(content: &str) -> Result<ParsedConfMeta> {
    if content.contains('\0') {
        bail!("WireGuard config contains invalid null bytes");
    }

    #[derive(Clone, Copy, PartialEq, Eq)]
    enum Section {
        None,
        Interface,
        Peer,
        Other,
    }

    let mut section = Section::None;
    let mut has_interface = false;
    let mut has_private_key = false;
    let mut address: Option<String> = None;

    let mut peer_count = 0usize;
    let mut current_peer_has_pubkey = false;
    let mut first_endpoint: Option<String> = None;
    let mut first_allowed_ips: Option<String> = None;

    for (idx, raw_line) in content.lines().enumerate() {
        let line_no = idx + 1;
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') || line.starts_with(';') {
            continue;
        }

        if line.starts_with('[') && line.ends_with(']') {
            if section == Section::Peer && !current_peer_has_pubkey {
                bail!("WireGuard [Peer] section is missing required PublicKey");
            }
            let sec_name = line[1..line.len() - 1].trim().to_ascii_lowercase();
            section = match sec_name.as_str() {
                "interface" => {
                    if has_interface {
                        bail!("Duplicate [Interface] section in WireGuard config");
                    }
                    has_interface = true;
                    Section::Interface
                }
                "peer" => {
                    peer_count += 1;
                    current_peer_has_pubkey = false;
                    Section::Peer
                }
                _ => Section::Other,
            };
            continue;
        }

        // Never echo line contents in error messages (could contain a PrivateKey).
        let (raw_key, raw_val) = line
            .split_once('=')
            .ok_or_else(|| anyhow::anyhow!("Malformed WireGuard config entry on line {line_no}"))?;
        let key = raw_key.trim().to_ascii_lowercase();
        let val = raw_val.trim();
        if val.chars().any(|c| c.is_control()) {
            bail!("Invalid control character in WireGuard config on line {line_no}");
        }

        match section {
            Section::Interface => match key.as_str() {
                "privatekey" => {
                    if has_private_key {
                        bail!("Duplicate PrivateKey in [Interface] section");
                    }
                    validate_wg_key(val, "[Interface] PrivateKey")?;
                    has_private_key = true;
                }
                "address" => {
                    validate_address_list(val)?;
                    address = Some(val.to_string());
                }
                _ => {}
            },
            Section::Peer => match key.as_str() {
                "publickey" => {
                    validate_wg_key(val, "[Peer] PublicKey")?;
                    current_peer_has_pubkey = true;
                }
                "presharedkey" => {
                    validate_wg_key(val, "[Peer] PresharedKey")?;
                }
                "endpoint" => {
                    if !val.is_empty() && first_endpoint.is_none() {
                        first_endpoint = Some(val.to_string());
                    }
                }
                "allowedips" => {
                    if !val.is_empty() && first_allowed_ips.is_none() {
                        first_allowed_ips = Some(val.to_string());
                    }
                }
                _ => {}
            },
            Section::None => {
                bail!("WireGuard config setting appears outside a section on line {line_no}");
            }
            Section::Other => {}
        }
    }

    if !has_interface {
        bail!("WireGuard config is missing required [Interface] section");
    }
    if !has_private_key {
        bail!("WireGuard [Interface] section is missing required PrivateKey");
    }
    let address =
        address.ok_or_else(|| anyhow::anyhow!("WireGuard [Interface] section is missing required Address"))?;
    if peer_count == 0 {
        bail!("WireGuard config is missing required [Peer] section");
    }
    if section == Section::Peer && !current_peer_has_pubkey {
        bail!("WireGuard [Peer] section is missing required PublicKey");
    }

    Ok(ParsedConfMeta {
        endpoint: first_endpoint,
        address,
        allowed_ips: first_allowed_ips,
    })
}

fn validate_wg_key(raw: &str, field_name: &str) -> Result<()> {
    let key = Zeroizing::new(raw.trim().to_string());
    if !is_valid_wg_key(&key) {
        bail!("Invalid {field_name} (expected a 32-byte base64 WireGuard key)");
    }
    Ok(())
}

fn is_valid_wg_key(s: &str) -> bool {
    s.len() == 44 && matches!(BASE64.decode(s.as_bytes()), Ok(bytes) if bytes.len() == 32)
}

fn validate_address_list(raw: &str) -> Result<()> {
    let parts: Vec<&str> = raw.split(',').map(str::trim).filter(|s| !s.is_empty()).collect();
    if parts.is_empty() {
        bail!("WireGuard [Interface] Address cannot be empty");
    }
    for entry in parts {
        let (ip_str, prefix_opt) = match entry.split_once('/') {
            Some((ip, p)) => (ip.trim(), Some(p.trim())),
            None => (entry, None),
        };
        let ip: IpAddr = ip_str
            .parse()
            .map_err(|_| anyhow::anyhow!("Invalid IP address in [Interface] Address"))?;
        if let Some(prefix_str) = prefix_opt {
            let prefix: u8 = prefix_str
                .parse()
                .map_err(|_| anyhow::anyhow!("Invalid CIDR prefix in [Interface] Address"))?;
            let max_prefix = match ip {
                IpAddr::V4(_) => 32,
                IpAddr::V6(_) => 128,
            };
            if prefix > max_prefix {
                bail!("CIDR prefix out of range in [Interface] Address");
            }
        }
    }
    Ok(())
}

fn validate_profile_id(id: &str) -> Result<()> {
    if id.is_empty() || id.len() > 64 {
        bail!("Invalid WireGuard profile ID length");
    }
    if id.starts_with('-') {
        bail!("WireGuard profile ID must not start with '-'");
    }
    if !id
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    {
        bail!("WireGuard profile ID contains disallowed characters");
    }
    Ok(())
}

fn sanitize_profile_name(name: &str) -> String {
    let no_ctrl: String = name.chars().filter(|c| !c.is_control()).collect();
    let cleaned: String = no_ctrl
        .trim()
        .chars()
        .take(MAX_PROFILE_NAME_CHARS)
        .collect();
    if cleaned.is_empty() {
        "WireGuard Profile".to_string()
    } else {
        cleaned
    }
}

fn write_conf_file_secure(path: &Path, content: &str) -> Result<()> {
    let normalized = Zeroizing::new(content.replace("\r\n", "\n"));
    fs::write(path, normalized.as_bytes())
        .with_context(|| format!("Failed to write WireGuard config {}", path.display()))?;
    #[cfg(unix)]
    {
        let perms = fs::Permissions::from_mode(0o600);
        let _ = fs::set_permissions(path, perms);
    }
    Ok(())
}

fn load_store(path: &Path) -> WireGuardStore {
    let raw = match fs::read_to_string(path) {
        Ok(s) => s,
        Err(_) => return WireGuardStore::default(),
    };
    serde_json::from_str::<WireGuardStore>(&raw).unwrap_or_default()
}

fn save_store(path: &Path, store: &WireGuardStore) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension(format!("json.tmp.{}", Uuid::new_v4().simple()));
    let bytes = serde_json::to_vec_pretty(store)?;
    fs::write(&tmp, bytes)?;
    if let Err(err) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(err.into());
    }
    Ok(())
}

fn profile_to_json(meta: &ProfileMeta) -> Value {
    json!({
        "id": meta.id,
        "name": meta.name,
        "endpoint": meta.endpoint,
        "address": meta.address,
        "allowedIps": meta.allowed_ips,
        "createdAt": meta.created_at,
    })
}

fn now_iso_utc() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let days = (secs / 86_400) as i64;
    let tod = secs % 86_400;
    let hour = tod / 3_600;
    let min = (tod % 3_600) / 60;
    let sec = tod % 60;
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let mut y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    if m <= 2 {
        y += 1;
    }
    format!("{y:04}-{m:02}-{d:02}T{hour:02}:{min:02}:{sec:02}Z")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "nexusweb_wg_test_{}_{}",
            label,
            Uuid::new_v4().simple()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn key_of(seed: u8) -> String {
        BASE64.encode(&[seed; 32])
    }

    #[test]
    fn import_never_leaks_private_or_preshared_keys() {
        let dir = test_temp_dir("no_leak");
        let mgr = WireGuardManager::new(dir.clone());
        let priv_key = key_of(0x11);
        let pub_key = key_of(0x22);
        let psk = key_of(0x33);

        let conf = format!(
            "[Interface]\n\
             PrivateKey = {priv_key}\n\
             Address = 10.7.0.2/32, fd00::2/128\n\
             DNS = 1.1.1.1\n\
             \n\
             [Peer]\n\
             PublicKey = {pub_key}\n\
             PresharedKey = {psk}\n\
             Endpoint = vpn.example.com:51820\n\
             AllowedIPs = 0.0.0.0/0, ::/0\n"
        );

        let res = mgr.import_config("Home Tunnel", &conf).unwrap();
        let res_str = serde_json::to_string(&res).unwrap();
        assert!(!res_str.contains(&priv_key));
        assert!(!res_str.contains(&psk));
        assert!(!res_str.to_ascii_lowercase().contains("privatekey"));
        assert!(!res_str.to_ascii_lowercase().contains("presharedkey"));

        let profile = &res["profile"];
        assert_eq!(profile["name"], "Home Tunnel");
        assert_eq!(profile["endpoint"], "vpn.example.com:51820");
        assert_eq!(profile["address"], "10.7.0.2/32, fd00::2/128");
        assert_eq!(profile["allowedIps"], "0.0.0.0/0, ::/0");
        assert!(profile["createdAt"].as_str().is_some());

        let status_str = serde_json::to_string(&mgr.status()).unwrap();
        assert!(!status_str.contains(&priv_key));
        assert!(!status_str.contains(&psk));

        let store_disk = fs::read_to_string(dir.join("wireguard").join("profiles.json")).unwrap();
        assert!(!store_disk.contains(&priv_key));
        assert!(!store_disk.contains(&psk));

        let id = profile["id"].as_str().unwrap();
        let conf_file = dir.join("wireguard").join(format!("{id}.conf"));
        assert!(conf_file.is_file());

        let removed = mgr.remove_config(id).unwrap();
        assert_eq!(removed["success"], true);
        assert!(!conf_file.exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn validates_wireguard_conf_sections_and_fields() {
        let priv_key = key_of(0x44);
        let pub_key = key_of(0x55);

        // Missing [Peer]
        let no_peer = format!("[Interface]\nPrivateKey = {priv_key}\nAddress = 10.0.0.2/32\n");
        assert!(parse_and_validate_conf(&no_peer).is_err());

        // Missing PrivateKey
        let no_priv = format!("[Interface]\nAddress = 10.0.0.2/32\n[Peer]\nPublicKey = {pub_key}\n");
        assert!(parse_and_validate_conf(&no_priv).is_err());

        // Missing Address
        let no_addr = format!("[Interface]\nPrivateKey = {priv_key}\n[Peer]\nPublicKey = {pub_key}\n");
        assert!(parse_and_validate_conf(&no_addr).is_err());

        // Missing Peer PublicKey
        let no_pub = format!("[Interface]\nPrivateKey = {priv_key}\nAddress = 10.0.0.2/32\n[Peer]\nEndpoint = 1.2.3.4:51820\n");
        assert!(parse_and_validate_conf(&no_pub).is_err());

        // Invalid key must not be echoed in error
        let bad_key = "definitely-not-a-secret-key-value";
        let err = parse_and_validate_conf(&format!(
            "[Interface]\nPrivateKey = {bad_key}\nAddress = 10.0.0.2/32\n[Peer]\nPublicKey = {pub_key}\n"
        ))
        .err()
        .unwrap()
        .to_string();
        assert!(!err.contains(bad_key));

        // Invalid CIDR prefix
        let bad_cidr = format!(
            "[Interface]\nPrivateKey = {priv_key}\nAddress = 10.0.0.2/33\n[Peer]\nPublicKey = {pub_key}\n"
        );
        assert!(parse_and_validate_conf(&bad_cidr).is_err());
    }

    #[test]
    fn validates_profile_id_and_redacts_cli_keys() {
        assert!(validate_profile_id("wg_0123456789ab").is_ok());
        assert!(validate_profile_id("my-tunnel_1").is_ok());
        for bad in ["", "../evil", "a/b", "a\\b", "-flag", "wg.conf", "has space"] {
            assert!(validate_profile_id(bad).is_err());
        }

        let secret = key_of(0x99);
        let cleaned = sanitize_cli_output(&format!("error reading key={secret} failed"));
        assert!(!cleaned.contains(&secret));
        let cleaned_space = sanitize_cli_output(&format!("error reading {secret} failed"));
        assert!(!cleaned_space.contains(&secret));
        assert!(cleaned_space.contains("[REDACTED_KEY]"));
    }
}
