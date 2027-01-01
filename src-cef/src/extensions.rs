use anyhow::{bail, Context, Result};
use data_encoding::BASE64;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use url::Url;
use uuid::Uuid;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const MAX_CRX_BYTES: usize = 80 * 1024 * 1024;
const MAX_ZIP_FILES: usize = 5_000;
const MAX_ZIP_UNCOMPRESSED_BYTES: u64 = 150 * 1024 * 1024;
const MAX_ICON_BYTES: u64 = 256 * 1024;
const MAX_MANIFEST_BYTES: u64 = 2 * 1024 * 1024;
const MAX_MESSAGES_BYTES: u64 = 4 * 1024 * 1024;
const MAX_EOCD_COMMENT_LEN: usize = u16::MAX as usize;

const EOCD_SIGNATURE: &[u8; 4] = b"PK\x05\x06";
const CDFH_SIGNATURE: &[u8; 4] = b"PK\x01\x02";
const LFH_SIGNATURE: &[u8; 4] = b"PK\x03\x04";
const CRX_MAGIC: &[u8; 4] = b"Cr24";

const S_IFMT: u32 = 0o170_000;
const S_IFLNK: u32 = 0o120_000;
const S_IFREG: u32 = 0o100_000;
const S_IFDIR: u32 = 0o040_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum StoreSource {
    Chrome,
    Edge,
}

impl StoreSource {
    fn as_str(self) -> &'static str {
        match self {
            StoreSource::Chrome => "chrome-web-store",
            StoreSource::Edge => "edge-addons",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct ExtensionRecord {
    id: String,
    name: String,
    version: String,
    description: String,
    enabled: bool,
    source: String,
    path: String,
    #[serde(rename = "iconPath", default)]
    icon_path: Option<String>,
    #[serde(rename = "popupPath", default)]
    popup_path: Option<String>,
    #[serde(rename = "manifestVersion")]
    manifest_version: u32,
}

#[derive(Debug, Clone)]
struct ParsedManifest {
    name: String,
    version: String,
    description: String,
    manifest_version: u32,
    icon_path: Option<String>,
    popup_path: Option<String>,
}

struct TempDirGuard(PathBuf);

impl Drop for TempDirGuard {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[derive(Clone)]
pub struct ExtensionManager {
    root_dir: PathBuf,
    registry_path: PathBuf,
    records: Arc<Mutex<Vec<ExtensionRecord>>>,
}

impl ExtensionManager {
    pub fn new(data_dir: PathBuf) -> Self {
        let root_dir = data_dir.join("extensions");
        let registry_path = root_dir.join("registry.json");
        let records = load_registry(&registry_path);
        Self {
            root_dir,
            registry_path,
            records: Arc::new(Mutex::new(records)),
        }
    }

    pub fn list(&self) -> Value {
        let snapshot = self.records.lock().map(|g| g.clone()).unwrap_or_default();
        let arr: Vec<Value> = snapshot.iter().map(record_to_json).collect();
        Value::Array(arr)
    }

    pub fn enabled_paths(&self) -> Vec<PathBuf> {
        let snapshot = self.records.lock().map(|g| g.clone()).unwrap_or_default();
        snapshot
            .into_iter()
            .filter(|rec| rec.enabled)
            .map(|rec| PathBuf::from(rec.path))
            .filter(|p| p.is_dir())
            .collect()
    }

    pub fn enabled_ids(&self) -> HashSet<String> {
        let snapshot = self.records.lock().map(|g| g.clone()).unwrap_or_default();
        snapshot
            .into_iter()
            .filter(|rec| rec.enabled && Path::new(&rec.path).is_dir())
            .map(|rec| rec.id)
            .collect()
    }

    /// Computes Chromium's deterministic unpacked extension ID for a directory path.
    pub fn runtime_extension_id(ext_path: &Path) -> String {
        #[cfg(target_os = "windows")]
        let bytes: Vec<u8> = {
            use std::os::windows::ffi::OsStrExt;
            ext_path
                .as_os_str()
                .encode_wide()
                .flat_map(|w| w.to_le_bytes())
                .collect()
        };
        #[cfg(not(target_os = "windows"))]
        let bytes: Vec<u8> = ext_path.to_string_lossy().as_bytes().to_vec();

        let digest = Sha256::digest(&bytes);
        let mut out = String::with_capacity(32);
        for b in &digest[..16] {
            out.push((b'a' + (b >> 4)) as char);
            out.push((b'a' + (b & 0x0f)) as char);
        }
        out
    }

    pub fn resolve_ui_url(&self, id: &str) -> Result<String> {
        validate_extension_id(id)?;
        let rec = {
            let guard = self
                .records
                .lock()
                .map_err(|_| anyhow::anyhow!("Extension registry lock poisoned"))?;
            guard
                .iter()
                .find(|r| r.id == id)
                .cloned()
                .ok_or_else(|| anyhow::anyhow!("Extension not found: {id}"))?
        };
        let ext_dir = Path::new(&rec.path);
        if !ext_dir.is_dir() {
            bail!("Extension folder is missing on disk");
        }
        let runtime_id = Self::runtime_extension_id(ext_dir);
        let mut rel = rec.popup_path.clone();
        if rel.is_none() {
            if let Ok(raw) = fs::read_to_string(ext_dir.join("manifest.json")) {
                if let Ok(v) = serde_json::from_str::<Value>(&raw) {
                    let cand = v
                        .get("options_page")
                        .and_then(|s| s.as_str())
                        .or_else(|| {
                            v.get("options_ui")
                                .and_then(|o| o.get("page"))
                                .and_then(|s| s.as_str())
                        })
                        .or_else(|| {
                            v.get("sandbox")
                                .and_then(|s| s.get("pages"))
                                .and_then(|a| a.as_array())
                                .and_then(|a| a.first())
                                .and_then(|s| s.as_str())
                        });
                    if let Some(c) = cand {
                        rel = normalize_existing_asset_path(ext_dir, c);
                    }
                }
            }
        }
        if rel.is_none() {
            for fallback in ["popup.html", "index.html", "options.html"] {
                if let Some(found) = normalize_existing_asset_path(ext_dir, fallback) {
                    rel = Some(found);
                    break;
                }
            }
        }
        Ok(match rel {
            Some(page) => format!("chrome-extension://{runtime_id}/{}", page.trim_start_matches('/')),
            None => "chrome://extensions/".to_string(),
        })
    }

    pub fn extract_extension_id(input: &str) -> Option<String> {
        detect_store_target(input).map(|(_, id)| id)
    }

    pub fn install_from_folder(&self, folder: &str) -> Result<Value> {
        let trimmed = folder.trim();
        if trimmed.is_empty() {
            bail!("Extension folder path cannot be empty");
        }

        let src_path = PathBuf::from(trimmed);
        let src_meta = fs::symlink_metadata(&src_path)
            .with_context(|| format!("Extension folder not found: {}", src_path.display()))?;
        if src_meta.file_type().is_symlink() {
            bail!("Refusing to install extension from a symlinked folder");
        }
        if !src_meta.is_dir() {
            bail!("Selected extension path is not a directory");
        }

        let canonical_src = fs::canonicalize(&src_path)
            .with_context(|| format!("Failed to resolve folder path: {}", src_path.display()))?;

        // Validate manifest before copying anything into extension storage.
        let _ = parse_extension_manifest(&canonical_src)?;

        fs::create_dir_all(&self.root_dir).with_context(|| {
            format!(
                "Failed to create extensions directory: {}",
                self.root_dir.display()
            )
        })?;

        let canonical_root =
            fs::canonicalize(&self.root_dir).unwrap_or_else(|_| self.root_dir.clone());
        if canonical_src.starts_with(&canonical_root) {
            bail!("Cannot install an extension folder that is already inside the extensions store");
        }

        let ext_id = derive_folder_extension_id(&canonical_src);
        validate_extension_id(&ext_id)?;

        let staging_root = self
            .root_dir
            .join(format!(".tmp-{}", Uuid::new_v4().simple()));
        let staging_ext = staging_root.join("unpacked");
        fs::create_dir_all(&staging_ext)?;
        let _guard = TempDirGuard(staging_root.clone());

        let mut file_count = 0usize;
        let mut total_bytes = 0u64;
        copy_dir_no_symlinks(
            &canonical_src,
            &staging_ext,
            &mut file_count,
            &mut total_bytes,
            MAX_ZIP_FILES,
            MAX_ZIP_UNCOMPRESSED_BYTES,
        )?;

        let manifest = parse_extension_manifest(&staging_ext)?;
        let final_dir = self.root_dir.join(&ext_id);
        swap_staging_dir(&staging_root, &staging_ext, &final_dir)?;

        let record = ExtensionRecord {
            id: ext_id,
            name: manifest.name,
            version: manifest.version,
            description: manifest.description,
            enabled: true,
            source: "folder".to_string(),
            path: final_dir.to_string_lossy().to_string(),
            icon_path: manifest.icon_path,
            popup_path: manifest.popup_path,
            manifest_version: manifest.manifest_version,
        };

        let all_extensions = self.upsert_record(record.clone())?;
        Ok(json!({
            "success": true,
            "extension": record_to_json(&record),
            "allExtensions": all_extensions,
        }))
    }

    pub async fn install_from_store(&self, input: &str) -> Result<Value> {
        let (store, ext_id) = detect_store_target(input)
            .ok_or_else(|| anyhow::anyhow!("Invalid extension ID or Chrome/Edge store URL"))?;
        validate_extension_id(&ext_id)?;

        let download_url = match store {
            StoreSource::Chrome => format!(
                "https://clients2.google.com/service/update2/crx?response=redirect&prodversion=158.0&acceptformat=crx2,crx3&x=id%3D{ext_id}%26uc"
            ),
            StoreSource::Edge => format!(
                "https://edge.microsoft.com/extensionwebstorebase/v1/crx?response=redirect&x=id%3D{ext_id}%26installsource%3Dondemand%26uc"
            ),
        };

        let crx_bytes = download_crx(&download_url).await?;
        let zip_slice = strip_crx_header(&crx_bytes)?;
        validate_zip_archive(zip_slice)?;

        fs::create_dir_all(&self.root_dir).with_context(|| {
            format!(
                "Failed to create extensions directory: {}",
                self.root_dir.display()
            )
        })?;

        let staging_root = self
            .root_dir
            .join(format!(".tmp-{}", Uuid::new_v4().simple()));
        let staging_zip = staging_root.join("archive.zip");
        let staging_ext = staging_root.join("unpacked");
        fs::create_dir_all(&staging_ext)?;
        let _guard = TempDirGuard(staging_root.clone());

        fs::write(&staging_zip, zip_slice).context("Failed to write temporary ZIP archive")?;
        extract_zip_with_os(&staging_zip, &staging_ext)?;

        // Re-verify extracted contents to defend against mismatched/dishonest ZIP metadata.
        let mut file_count = 0usize;
        let mut total_bytes = 0u64;
        verify_extracted_tree(
            &staging_ext,
            &mut file_count,
            &mut total_bytes,
            MAX_ZIP_FILES,
            MAX_ZIP_UNCOMPRESSED_BYTES,
        )?;

        let manifest = parse_extension_manifest(&staging_ext)?;
        let final_dir = self.root_dir.join(&ext_id);
        swap_staging_dir(&staging_root, &staging_ext, &final_dir)?;

        let record = ExtensionRecord {
            id: ext_id,
            name: manifest.name,
            version: manifest.version,
            description: manifest.description,
            enabled: true,
            source: store.as_str().to_string(),
            path: final_dir.to_string_lossy().to_string(),
            icon_path: manifest.icon_path,
            popup_path: manifest.popup_path,
            manifest_version: manifest.manifest_version,
        };

        let all_extensions = self.upsert_record(record.clone())?;
        Ok(json!({
            "success": true,
            "extension": record_to_json(&record),
            "allExtensions": all_extensions,
        }))
    }

    pub fn toggle(&self, id: &str, enabled: bool) -> Result<Value> {
        validate_extension_id(id)?;
        let (updated, all_extensions) = {
            let mut guard = self
                .records
                .lock()
                .map_err(|_| anyhow::anyhow!("Extension registry lock poisoned"))?;
            let rec = guard
                .iter_mut()
                .find(|r| r.id == id)
                .ok_or_else(|| anyhow::anyhow!("Extension not found: {id}"))?;
            rec.enabled = enabled;
            let updated = rec.clone();
            save_registry(&self.registry_path, &guard)?;
            let list = Value::Array(guard.iter().map(record_to_json).collect());
            (updated, list)
        };
        Ok(json!({
            "success": true,
            "extension": record_to_json(&updated),
            "allExtensions": all_extensions,
        }))
    }

    pub fn remove(&self, id: &str) -> Result<Value> {
        validate_extension_id(id)?;
        let all_extensions = {
            let mut guard = self
                .records
                .lock()
                .map_err(|_| anyhow::anyhow!("Extension registry lock poisoned"))?;
            let pos = guard
                .iter()
                .position(|r| r.id == id)
                .ok_or_else(|| anyhow::anyhow!("Extension not found: {id}"))?;

            let target = self.root_dir.join(id);
            if target.parent() != Some(self.root_dir.as_path()) {
                bail!("Refusing to remove invalid extension path");
            }
            if let Ok(meta) = fs::symlink_metadata(&target) {
                if meta.file_type().is_symlink() {
                    fs::remove_file(&target)
                        .with_context(|| format!("Failed to unlink symlink {}", target.display()))?;
                } else if meta.is_dir() {
                    fs::remove_dir_all(&target).with_context(|| {
                        format!("Failed to delete extension folder {}", target.display())
                    })?;
                } else {
                    fs::remove_file(&target)
                        .with_context(|| format!("Failed to delete extension entry {}", target.display()))?;
                }
            }

            guard.remove(pos);
            save_registry(&self.registry_path, &guard)?;
            Value::Array(guard.iter().map(record_to_json).collect())
        };
        Ok(json!({
            "success": true,
            "removedId": id,
            "allExtensions": all_extensions,
        }))
    }

    fn upsert_record(&self, record: ExtensionRecord) -> Result<Value> {
        let mut guard = self
            .records
            .lock()
            .map_err(|_| anyhow::anyhow!("Extension registry lock poisoned"))?;
        if let Some(existing) = guard.iter_mut().find(|r| r.id == record.id) {
            *existing = record;
        } else {
            guard.push(record);
        }
        save_registry(&self.registry_path, &guard)?;
        Ok(Value::Array(guard.iter().map(record_to_json).collect()))
    }
}

fn load_registry(path: &Path) -> Vec<ExtensionRecord> {
    let raw = match fs::read_to_string(path) {
        Ok(s) => s,
        Err(_) => return Vec::new(),
    };
    serde_json::from_str::<Vec<ExtensionRecord>>(&raw).unwrap_or_default()
}

fn save_registry(path: &Path, records: &[ExtensionRecord]) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension(format!("json.tmp.{}", Uuid::new_v4().simple()));
    let bytes = serde_json::to_vec_pretty(records)?;
    fs::write(&tmp, bytes)?;
    if let Err(err) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(err.into());
    }
    Ok(())
}

fn record_to_json(rec: &ExtensionRecord) -> Value {
    let icon = rec
        .icon_path
        .as_deref()
        .and_then(|rel| load_icon_data_uri(Path::new(&rec.path), rel));
    json!({
        "id": rec.id,
        "name": rec.name,
        "version": rec.version,
        "description": rec.description,
        "enabled": rec.enabled,
        "source": rec.source,
        "path": rec.path,
        "icon": icon,
        "popupPath": rec.popup_path,
        "manifestVersion": rec.manifest_version,
    })
}

fn detect_store_target(input: &str) -> Option<(StoreSource, String)> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return None;
    }

    // Raw 32-character Chrome/Edge extension ID ([a-p]{32}).
    if is_crx_id(trimmed) {
        return Some((StoreSource::Chrome, trimmed.to_ascii_lowercase()));
    }

    let candidate = if trimmed.contains("://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    };
    let parsed = Url::parse(&candidate).ok()?;
    let host = parsed.host_str()?.to_ascii_lowercase();
    let path_lower = parsed.path().to_ascii_lowercase();

    let (store, prefix_ok) = match host.as_str() {
        "chromewebstore.google.com" => (StoreSource::Chrome, path_lower.starts_with("/detail/")),
        "chrome.google.com" => (
            StoreSource::Chrome,
            path_lower.starts_with("/webstore/detail/"),
        ),
        "microsoftedge.microsoft.com" => (
            StoreSource::Edge,
            path_lower.starts_with("/addons/detail/"),
        ),
        _ => return None,
    };
    if !prefix_ok {
        return None;
    }

    let segments = parsed.path_segments()?;
    let id = segments
        .rev()
        .find(|seg| is_crx_id(seg))?
        .to_ascii_lowercase();
    Some((store, id))
}

fn is_crx_id(s: &str) -> bool {
    s.len() == 32
        && s.bytes()
            .all(|b| (b'a'..=b'p').contains(&b) || (b'A'..=b'P').contains(&b))
}

fn validate_extension_id(id: &str) -> Result<()> {
    if id.is_empty() || id.len() > 128 {
        bail!("Invalid extension ID length");
    }
    if id.starts_with('-') || id == "." || id == ".." {
        bail!("Invalid extension ID");
    }
    if !id
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    {
        bail!("Extension ID contains disallowed characters");
    }
    Ok(())
}

fn derive_folder_extension_id(canonical_path: &Path) -> String {
    let folder_name = canonical_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("ext");
    let mut slug: String = folder_name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect();
    while slug.contains("--") {
        slug = slug.replace("--", "-");
    }
    let slug = slug.trim_matches('-');
    let slug = if slug.is_empty() {
        "ext"
    } else {
        &slug[..slug.len().min(32)]
    };

    // Deterministic FNV-1a 64-bit hash so reinstalling the same folder updates in place.
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in canonical_path.to_string_lossy().as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("local-{slug}-{hash:016x}")
}

async fn download_crx(url: &str) -> Result<Vec<u8>> {
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(60))
        .redirect(reqwest::redirect::Policy::limited(10))
        .user_agent("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36")
        .build()
        .context("Failed to initialize CRX HTTP client")?;

    let resp = client
        .get(url)
        .send()
        .await
        .context("Failed to reach extension store")?;
    if !resp.status().is_success() {
        bail!("Extension store returned HTTP {}", resp.status());
    }
    if let Some(len) = resp.content_length() {
        if len > MAX_CRX_BYTES as u64 {
            bail!("CRX package exceeds maximum allowed size of 80 MB");
        }
    }

    let mut stream = resp.bytes_stream();
    let mut buf = Vec::new();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.context("Failed while downloading CRX package")?;
        if buf.len().saturating_add(chunk.len()) > MAX_CRX_BYTES {
            bail!("CRX package exceeds maximum allowed size of 80 MB");
        }
        buf.extend_from_slice(&chunk);
    }
    if buf.is_empty() {
        bail!("Extension store returned an empty package");
    }
    Ok(buf)
}

/// Validates and strips a CRX3 or CRX2 header, returning the embedded ZIP slice.
pub fn strip_crx_header(data: &[u8]) -> Result<&[u8]> {
    if data.len() < 12 {
        bail!("CRX data is too short");
    }
    if &data[0..4] != CRX_MAGIC {
        bail!("Invalid CRX magic header (expected Cr24)");
    }
    let version = read_u32_le(data, 4)?;
    let zip_start = match version {
        3 => {
            let header_len = read_u32_le(data, 8)? as usize;
            12usize
                .checked_add(header_len)
                .ok_or_else(|| anyhow::anyhow!("CRX3 header length overflow"))?
        }
        2 => {
            if data.len() < 16 {
                bail!("CRX2 header is truncated");
            }
            let pubkey_len = read_u32_le(data, 8)? as usize;
            let sig_len = read_u32_le(data, 12)? as usize;
            16usize
                .checked_add(pubkey_len)
                .and_then(|v| v.checked_add(sig_len))
                .ok_or_else(|| anyhow::anyhow!("CRX2 header length overflow"))?
        }
        other => bail!("Unsupported CRX format version: {other}"),
    };

    if zip_start >= data.len() {
        bail!("CRX header extends past end of package");
    }
    let zip_slice = &data[zip_start..];
    if !zip_slice.starts_with(LFH_SIGNATURE) && !zip_slice.starts_with(EOCD_SIGNATURE) {
        bail!("CRX payload does not start with a valid ZIP header");
    }
    Ok(zip_slice)
}

/// Validates a ZIP archive's central directory and local headers in pure Rust
/// to reject ZIP-slip paths, symlinks, encrypted entries, and size/count bombs
/// before invoking an OS extractor.
pub fn validate_zip_archive(data: &[u8]) -> Result<()> {
    validate_zip_archive_with_limits(data, MAX_ZIP_FILES, MAX_ZIP_UNCOMPRESSED_BYTES)
}

fn validate_zip_archive_with_limits(
    data: &[u8],
    max_files: usize,
    max_uncompressed_bytes: u64,
) -> Result<()> {
    if data.len() < 22 {
        bail!("ZIP archive is too short");
    }

    let search_start = data.len().saturating_sub(22 + MAX_EOCD_COMMENT_LEN);
    let mut eocd_pos = None;
    for i in (search_start..=data.len() - 22).rev() {
        if &data[i..i + 4] == EOCD_SIGNATURE {
            let comment_len = read_u16_le(data, i + 20)? as usize;
            if i + 22 + comment_len == data.len() {
                eocd_pos = Some(i);
                break;
            }
        }
    }
    let eocd_pos = eocd_pos.ok_or_else(|| anyhow::anyhow!("Missing ZIP end-of-central-directory record"))?;

    let disk_no = read_u16_le(data, eocd_pos + 4)?;
    let start_disk = read_u16_le(data, eocd_pos + 6)?;
    let entries_on_disk = read_u16_le(data, eocd_pos + 8)?;
    let total_entries = read_u16_le(data, eocd_pos + 10)?;
    let cd_size_u32 = read_u32_le(data, eocd_pos + 12)?;
    let cd_offset_u32 = read_u32_le(data, eocd_pos + 16)?;

    if disk_no != 0 || start_disk != 0 || entries_on_disk != total_entries {
        bail!("Multi-disk ZIP archives are not supported");
    }
    if total_entries == u16::MAX || cd_size_u32 == u32::MAX || cd_offset_u32 == u32::MAX {
        bail!("ZIP64 archives are not supported for extensions");
    }
    let total_entries = total_entries as usize;
    if total_entries == 0 {
        bail!("ZIP archive contains no entries");
    }
    if total_entries > max_files {
        bail!("ZIP archive exceeds maximum entry count ({max_files})");
    }

    let cd_size = cd_size_u32 as usize;
    let cd_offset = cd_offset_u32 as usize;
    let cd_end = cd_offset
        .checked_add(cd_size)
        .ok_or_else(|| anyhow::anyhow!("ZIP central directory offset overflow"))?;
    if cd_end > eocd_pos {
        bail!("ZIP central directory extends past EOCD record");
    }

    let mut pos = cd_offset;
    let mut seen_entries = 0usize;
    let mut total_uncompressed = 0u64;

    while pos < cd_end {
        if pos + 46 > cd_end || &data[pos..pos + 4] != CDFH_SIGNATURE {
            bail!("Malformed ZIP central directory entry");
        }
        let version_made_by = read_u16_le(data, pos + 4)?;
        let flags = read_u16_le(data, pos + 8)?;
        let method = read_u16_le(data, pos + 10)?;
        let compressed_size = read_u32_le(data, pos + 20)?;
        let uncompressed_size = read_u32_le(data, pos + 24)?;
        let name_len = read_u16_le(data, pos + 28)? as usize;
        let extra_len = read_u16_le(data, pos + 30)? as usize;
        let comment_len = read_u16_le(data, pos + 32)? as usize;
        let external_attrs = read_u32_le(data, pos + 38)?;
        let local_offset = read_u32_le(data, pos + 42)? as usize;

        if (flags & 0x0001) != 0 {
            bail!("Encrypted ZIP entries are not supported");
        }
        if compressed_size == u32::MAX || uncompressed_size == u32::MAX {
            bail!("ZIP64 entry sizes are not supported");
        }

        let entry_end = pos
            .checked_add(46)
            .and_then(|v| v.checked_add(name_len))
            .and_then(|v| v.checked_add(extra_len))
            .and_then(|v| v.checked_add(comment_len))
            .ok_or_else(|| anyhow::anyhow!("ZIP entry header overflow"))?;
        if entry_end > cd_end {
            bail!("ZIP central directory entry is truncated");
        }

        let name = std::str::from_utf8(&data[pos + 46..pos + 46 + name_len])
            .context("ZIP entry filename is not valid UTF-8")?;
        validate_zip_entry_path(name)?;

        // Reject Unix/macOS symlinks and special device nodes.
        let host_os = (version_made_by >> 8) as u8;
        let unix_mode = external_attrs >> 16;
        let file_type = unix_mode & S_IFMT;
        if file_type == S_IFLNK {
            bail!("ZIP archive contains a symlink entry: {name}");
        }
        if (host_os == 3 || host_os == 19)
            && file_type != 0
            && file_type != S_IFREG
            && file_type != S_IFDIR
        {
            bail!("ZIP archive contains an unsupported special file entry: {name}");
        }

        total_uncompressed = total_uncompressed
            .checked_add(uncompressed_size as u64)
            .ok_or_else(|| anyhow::anyhow!("ZIP total size overflow"))?;
        if total_uncompressed > max_uncompressed_bytes {
            bail!("ZIP archive exceeds maximum uncompressed size limit");
        }

        // Cross-check the corresponding local file header against the central directory.
        let lfh_min_end = local_offset
            .checked_add(30)
            .ok_or_else(|| anyhow::anyhow!("ZIP local header offset overflow"))?;
        if lfh_min_end > cd_offset || &data[local_offset..local_offset + 4] != LFH_SIGNATURE {
            bail!("ZIP local file header is missing or corrupted");
        }
        let lfh_flags = read_u16_le(data, local_offset + 6)?;
        let lfh_method = read_u16_le(data, local_offset + 8)?;
        let lfh_uncompressed = read_u32_le(data, local_offset + 22)?;
        let lfh_name_len = read_u16_le(data, local_offset + 26)? as usize;
        let lfh_name_end = lfh_min_end
            .checked_add(lfh_name_len)
            .ok_or_else(|| anyhow::anyhow!("ZIP local header name overflow"))?;
        if lfh_name_end > cd_offset {
            bail!("ZIP local file header filename is truncated");
        }
        let lfh_name = std::str::from_utf8(&data[local_offset + 30..lfh_name_end])
            .context("ZIP local filename is not valid UTF-8")?;
        if lfh_name != name {
            bail!("ZIP local and central header filenames do not match");
        }
        if lfh_method != method {
            bail!("ZIP local and central header compression methods do not match");
        }
        if (lfh_flags & 0x08) == 0 && lfh_uncompressed != uncompressed_size {
            bail!("ZIP local and central header uncompressed sizes do not match");
        }

        seen_entries += 1;
        if seen_entries > max_files {
            bail!("ZIP archive exceeds maximum entry count ({max_files})");
        }
        pos = entry_end;
    }

    if seen_entries != total_entries {
        bail!("ZIP central directory entry count mismatch");
    }
    Ok(())
}

/// Strictly validates a ZIP entry path to prevent ZIP-slip path traversal.
pub fn validate_zip_entry_path(name: &str) -> Result<()> {
    if name.is_empty() {
        bail!("ZIP entry path is empty");
    }
    if name.contains('\0') {
        bail!("ZIP entry path contains a null byte");
    }
    if name.contains('\\') {
        bail!("ZIP entry path contains disallowed backslash separator");
    }
    if name.starts_with('/') {
        bail!("ZIP entry path must not be absolute");
    }
    if name.contains(':') {
        bail!("ZIP entry path contains disallowed drive or stream prefix");
    }

    let trimmed = name.strip_suffix('/').unwrap_or(name);
    if trimmed.is_empty() {
        bail!("ZIP entry path is invalid");
    }
    if trimmed == "." {
        return Ok(());
    }
    let normalized = trimmed.strip_prefix("./").unwrap_or(trimmed);
    for seg in normalized.split('/') {
        if seg.is_empty() || seg == "." || seg == ".." {
            bail!("ZIP entry path contains disallowed segment");
        }
        if is_windows_reserved_name(seg) {
            bail!("ZIP entry path uses a reserved device name");
        }
    }
    Ok(())
}

fn is_windows_reserved_name(segment: &str) -> bool {
    let base = segment.split('.').next().unwrap_or(segment).trim_end();
    matches!(
        base.to_ascii_uppercase().as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

fn read_u16_le(data: &[u8], offset: usize) -> Result<u16> {
    let end = offset
        .checked_add(2)
        .ok_or_else(|| anyhow::anyhow!("ZIP offset overflow"))?;
    let bytes: [u8; 2] = data
        .get(offset..end)
        .ok_or_else(|| anyhow::anyhow!("Unexpected end of ZIP data"))?
        .try_into()?;
    Ok(u16::from_le_bytes(bytes))
}

fn read_u32_le(data: &[u8], offset: usize) -> Result<u32> {
    let end = offset
        .checked_add(4)
        .ok_or_else(|| anyhow::anyhow!("ZIP offset overflow"))?;
    let bytes: [u8; 4] = data
        .get(offset..end)
        .ok_or_else(|| anyhow::anyhow!("Unexpected end of ZIP data"))?
        .try_into()?;
    Ok(u32::from_le_bytes(bytes))
}

#[cfg(target_os = "windows")]
fn extract_zip_with_os(zip_path: &Path, dest_dir: &Path) -> Result<()> {
    // Prefer built-in bsdtar (fast, handles zero DOS timestamps in CRXs cleanly).
    let tar_res = Command::new("tar.exe")
        .arg("-xf")
        .arg(zip_path)
        .arg("-C")
        .arg(dest_dir)
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    if let Ok(out) = tar_res {
        if out.status.success() {
            return Ok(());
        }
    }

    // Reset staging folder before fallback extractor.
    let _ = fs::remove_dir_all(dest_dir);
    fs::create_dir_all(dest_dir)?;

    // Pass paths through environment variables to avoid shell quoting bugs.
    let out = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "Expand-Archive -LiteralPath $env:NEXUS_EXT_ZIP -DestinationPath $env:NEXUS_EXT_DEST -Force",
        ])
        .env("NEXUS_EXT_ZIP", zip_path)
        .env("NEXUS_EXT_DEST", dest_dir)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .context("Failed to launch Windows ZIP extractor")?;

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        bail!("Failed to extract extension archive: {}", stderr.trim());
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn extract_zip_with_os(zip_path: &Path, dest_dir: &Path) -> Result<()> {
    let out = Command::new("unzip")
        .args(["-q", "-o"])
        .arg(zip_path)
        .arg("-d")
        .arg(dest_dir)
        .output()
        .context("Failed to launch unzip (ensure unzip is installed)")?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        bail!("Failed to extract extension archive: {}", stderr.trim());
    }
    Ok(())
}

fn copy_dir_no_symlinks(
    src: &Path,
    dst: &Path,
    file_count: &mut usize,
    total_bytes: &mut u64,
    max_files: usize,
    max_bytes: u64,
) -> Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let src_child = entry.path();
        let meta = fs::symlink_metadata(&src_child)?;
        let ftype = meta.file_type();
        if ftype.is_symlink() {
            bail!(
                "Refusing to copy symlink inside extension folder: {}",
                src_child.display()
            );
        }
        let dst_child = dst.join(entry.file_name());
        if ftype.is_dir() {
            copy_dir_no_symlinks(
                &src_child,
                &dst_child,
                file_count,
                total_bytes,
                max_files,
                max_bytes,
            )?;
        } else if ftype.is_file() {
            *file_count += 1;
            if *file_count > max_files {
                bail!("Extension folder exceeds maximum file count ({max_files})");
            }
            *total_bytes = total_bytes
                .checked_add(meta.len())
                .ok_or_else(|| anyhow::anyhow!("Extension folder size overflow"))?;
            if *total_bytes > max_bytes {
                bail!("Extension folder exceeds maximum total size limit");
            }
            fs::copy(&src_child, &dst_child)?;
        } else {
            bail!(
                "Refusing to copy unsupported special file: {}",
                src_child.display()
            );
        }
    }
    Ok(())
}

fn verify_extracted_tree(
    dir: &Path,
    file_count: &mut usize,
    total_bytes: &mut u64,
    max_files: usize,
    max_bytes: u64,
) -> Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let meta = fs::symlink_metadata(&path)?;
        let ftype = meta.file_type();
        if ftype.is_symlink() {
            bail!("Extracted archive contains a symlink; aborting");
        }
        if ftype.is_dir() {
            verify_extracted_tree(&path, file_count, total_bytes, max_files, max_bytes)?;
        } else if ftype.is_file() {
            *file_count += 1;
            if *file_count > max_files {
                bail!("Extracted extension exceeds maximum file count ({max_files})");
            }
            *total_bytes = total_bytes
                .checked_add(meta.len())
                .ok_or_else(|| anyhow::anyhow!("Extracted extension size overflow"))?;
            if *total_bytes > max_bytes {
                bail!("Extracted extension exceeds maximum uncompressed size limit");
            }
        } else {
            bail!("Extracted archive contains an unsupported special file; aborting");
        }
    }
    Ok(())
}

fn swap_staging_dir(staging_root: &Path, staging_ext: &Path, final_dir: &Path) -> Result<()> {
    if final_dir.exists() {
        let backup = staging_root.join("backup");
        fs::rename(final_dir, &backup).with_context(|| {
            format!(
                "Failed to move existing extension directory aside: {}",
                final_dir.display()
            )
        })?;
        if let Err(err) = fs::rename(staging_ext, final_dir) {
            let _ = fs::rename(&backup, final_dir);
            return Err(err).with_context(|| {
                format!("Failed to install extension to {}", final_dir.display())
            });
        }
    } else {
        fs::rename(staging_ext, final_dir)
            .with_context(|| format!("Failed to install extension to {}", final_dir.display()))?;
    }
    Ok(())
}

fn parse_extension_manifest(ext_dir: &Path) -> Result<ParsedManifest> {
    let manifest_path = ext_dir.join("manifest.json");
    let meta = fs::symlink_metadata(&manifest_path)
        .context("Extension is missing manifest.json")?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        bail!("manifest.json must be a regular file");
    }
    if meta.len() > MAX_MANIFEST_BYTES {
        bail!("manifest.json exceeds maximum allowed size");
    }

    let raw = fs::read_to_string(&manifest_path).context("Failed to read manifest.json")?;
    let json: Value = serde_json::from_str(&raw).context("manifest.json is not valid JSON")?;
    let obj = json
        .as_object()
        .ok_or_else(|| anyhow::anyhow!("manifest.json root must be a JSON object"))?;

    let manifest_version = obj
        .get("manifest_version")
        .and_then(|v| v.as_u64())
        .ok_or_else(|| anyhow::anyhow!("manifest.json is missing manifest_version"))?;
    if manifest_version != 2 && manifest_version != 3 {
        bail!("Unsupported manifest_version {manifest_version} (expected 2 or 3)");
    }

    let default_locale = obj.get("default_locale").and_then(|v| v.as_str());
    let messages = load_locale_messages(ext_dir, default_locale);

    let raw_name = obj
        .get("name")
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow::anyhow!("manifest.json is missing name"))?;
    let name = resolve_localized_messages(raw_name, &messages).trim().to_string();
    if name.is_empty() {
        bail!("manifest.json name cannot be empty");
    }

    let version = obj
        .get("version")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| anyhow::anyhow!("manifest.json is missing version"))?
        .to_string();

    let description = obj
        .get("description")
        .and_then(|v| v.as_str())
        .map(|s| resolve_localized_messages(s, &messages).trim().to_string())
        .unwrap_or_default();

    let popup_candidate = obj
        .get("action")
        .and_then(|a| a.get("default_popup"))
        .and_then(|v| v.as_str())
        .or_else(|| {
            obj.get("browser_action")
                .and_then(|a| a.get("default_popup"))
                .and_then(|v| v.as_str())
        })
        .or_else(|| {
            obj.get("page_action")
                .and_then(|a| a.get("default_popup"))
                .and_then(|v| v.as_str())
        });
    let popup_path = popup_candidate.and_then(|raw| normalize_existing_asset_path(ext_dir, raw));

    let icon_path = pick_icon_path(obj, ext_dir);

    Ok(ParsedManifest {
        name,
        version,
        description,
        manifest_version: manifest_version as u32,
        icon_path,
        popup_path,
    })
}

fn load_locale_messages(ext_dir: &Path, default_locale: Option<&str>) -> HashMap<String, String> {
    let mut candidates: Vec<String> = Vec::new();
    if let Some(loc) = default_locale {
        if is_safe_locale_segment(loc) {
            candidates.push(loc.to_string());
        }
    }
    for fallback in ["en", "en_US", "en_GB"] {
        if !candidates.iter().any(|c| c.eq_ignore_ascii_case(fallback)) {
            candidates.push(fallback.to_string());
        }
    }

    for locale in candidates {
        let path = ext_dir.join("_locales").join(&locale).join("messages.json");
        let meta = match fs::symlink_metadata(&path) {
            Ok(m) if !m.file_type().is_symlink() && m.is_file() && m.len() <= MAX_MESSAGES_BYTES => m,
            _ => continue,
        };
        let _ = meta;
        let raw = match fs::read_to_string(&path) {
            Ok(s) => s,
            Err(_) => continue,
        };
        let parsed: Value = match serde_json::from_str(&raw) {
            Ok(v) => v,
            Err(_) => continue,
        };
        let Some(map) = parsed.as_object() else {
            continue;
        };
        let mut out = HashMap::with_capacity(map.len());
        for (k, v) in map {
            if let Some(msg) = v.get("message").and_then(|m| m.as_str()) {
                out.insert(k.to_ascii_lowercase(), msg.to_string());
            }
        }
        if !out.is_empty() {
            return out;
        }
    }
    HashMap::new()
}

fn is_safe_locale_segment(loc: &str) -> bool {
    !loc.is_empty()
        && loc.len() <= 32
        && loc
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn resolve_localized_messages(input: &str, messages: &HashMap<String, String>) -> String {
    if messages.is_empty() || !input.contains("__MSG_") {
        return input.to_string();
    }
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(start) = rest.find("__MSG_") {
        out.push_str(&rest[..start]);
        let after_prefix = &rest[start + 6..];
        if let Some(end) = after_prefix.find("__") {
            let key = &after_prefix[..end];
            if let Some(replacement) = messages.get(&key.to_ascii_lowercase()) {
                out.push_str(replacement);
            } else {
                out.push_str(&rest[start..start + 6 + end + 2]);
            }
            rest = &after_prefix[end + 2..];
        } else {
            out.push_str(&rest[start..]);
            return out;
        }
    }
    out.push_str(rest);
    out
}

fn pick_icon_path(obj: &serde_json::Map<String, Value>, ext_dir: &Path) -> Option<String> {
    let icon_sources = [
        obj.get("icons"),
        obj.get("action").and_then(|a| a.get("default_icon")),
        obj.get("browser_action").and_then(|a| a.get("default_icon")),
        obj.get("page_action").and_then(|a| a.get("default_icon")),
    ];

    for source in icon_sources.into_iter().flatten() {
        if let Some(s) = source.as_str() {
            if let Some(valid) = normalize_existing_asset_path(ext_dir, s) {
                return Some(valid);
            }
        } else if let Some(map) = source.as_object() {
            for preferred in ["128", "96", "64", "48", "32", "16"] {
                if let Some(raw) = map.get(preferred).and_then(|v| v.as_str()) {
                    if let Some(valid) = normalize_existing_asset_path(ext_dir, raw) {
                        return Some(valid);
                    }
                }
            }
            for v in map.values() {
                if let Some(raw) = v.as_str() {
                    if let Some(valid) = normalize_existing_asset_path(ext_dir, raw) {
                        return Some(valid);
                    }
                }
            }
        }
    }
    None
}

fn normalize_existing_asset_path(ext_dir: &Path, raw: &str) -> Option<String> {
    let normalized = raw.trim().replace('\\', "/");
    let normalized = normalized
        .strip_prefix("./")
        .unwrap_or(&normalized)
        .strip_prefix('/')
        .unwrap_or(&normalized);
    if normalized.is_empty() || validate_zip_entry_path(normalized).is_err() {
        return None;
    }
    let mut path = ext_dir.to_path_buf();
    for seg in normalized.split('/') {
        path.push(seg);
    }
    let meta = fs::symlink_metadata(&path).ok()?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        return None;
    }
    Some(normalized.to_string())
}

fn load_icon_data_uri(ext_dir: &Path, rel_path: &str) -> Option<String> {
    if validate_zip_entry_path(rel_path).is_err() {
        return None;
    }
    let mut path = ext_dir.to_path_buf();
    for seg in rel_path.split('/') {
        path.push(seg);
    }
    let meta = fs::symlink_metadata(&path).ok()?;
    if meta.file_type().is_symlink() || !meta.is_file() || meta.len() > MAX_ICON_BYTES {
        return None;
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())?;
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "ico" => "image/x-icon",
        _ => return None,
    };
    let bytes = fs::read(&path).ok()?;
    Some(format!("data:{mime};base64,{}", BASE64.encode(&bytes)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn build_test_zip(
        entries: &[(&str, &[u8], u32, u8)],
        local_name_override: Option<&str>,
    ) -> Vec<u8> {
        let mut out = Vec::new();
        let mut cd = Vec::new();

        for (idx, &(name, payload, external_attrs, host_os)) in entries.iter().enumerate() {
            let local_offset = out.len() as u32;
            let local_name = if idx == 0 {
                local_name_override.unwrap_or(name)
            } else {
                name
            };
            let local_name_bytes = local_name.as_bytes();
            let name_bytes = name.as_bytes();
            let size = payload.len() as u32;

            // Local file header (method 0 = stored).
            out.extend_from_slice(LFH_SIGNATURE);
            out.extend_from_slice(&20u16.to_le_bytes()); // version needed
            out.extend_from_slice(&0u16.to_le_bytes()); // flags
            out.extend_from_slice(&0u16.to_le_bytes()); // method
            out.extend_from_slice(&0u16.to_le_bytes()); // mod time
            out.extend_from_slice(&0u16.to_le_bytes()); // mod date
            out.extend_from_slice(&0u32.to_le_bytes()); // crc32 (unused by validator)
            out.extend_from_slice(&size.to_le_bytes()); // compressed size
            out.extend_from_slice(&size.to_le_bytes()); // uncompressed size
            out.extend_from_slice(&(local_name_bytes.len() as u16).to_le_bytes());
            out.extend_from_slice(&0u16.to_le_bytes()); // extra len
            out.extend_from_slice(local_name_bytes);
            out.extend_from_slice(payload);

            // Central directory file header.
            cd.extend_from_slice(CDFH_SIGNATURE);
            let version_made_by = ((host_os as u16) << 8) | 20;
            cd.extend_from_slice(&version_made_by.to_le_bytes());
            cd.extend_from_slice(&20u16.to_le_bytes()); // version needed
            cd.extend_from_slice(&0u16.to_le_bytes()); // flags
            cd.extend_from_slice(&0u16.to_le_bytes()); // method
            cd.extend_from_slice(&0u16.to_le_bytes()); // mod time
            cd.extend_from_slice(&0u16.to_le_bytes()); // mod date
            cd.extend_from_slice(&0u32.to_le_bytes()); // crc32
            cd.extend_from_slice(&size.to_le_bytes());
            cd.extend_from_slice(&size.to_le_bytes());
            cd.extend_from_slice(&(name_bytes.len() as u16).to_le_bytes());
            cd.extend_from_slice(&0u16.to_le_bytes()); // extra len
            cd.extend_from_slice(&0u16.to_le_bytes()); // comment len
            cd.extend_from_slice(&0u16.to_le_bytes()); // disk start
            cd.extend_from_slice(&0u16.to_le_bytes()); // internal attrs
            cd.extend_from_slice(&external_attrs.to_le_bytes());
            cd.extend_from_slice(&local_offset.to_le_bytes());
            cd.extend_from_slice(name_bytes);
        }

        let cd_offset = out.len() as u32;
        let cd_size = cd.len() as u32;
        out.extend_from_slice(&cd);

        // End of central directory.
        let count = entries.len() as u16;
        out.extend_from_slice(EOCD_SIGNATURE);
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(&count.to_le_bytes());
        out.extend_from_slice(&count.to_le_bytes());
        out.extend_from_slice(&cd_size.to_le_bytes());
        out.extend_from_slice(&cd_offset.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out
    }

    #[test]
    fn extract_extension_id_formats() {
        let id = "cjpalhdlnbpafiamejdnhcphjbkeiagm";
        assert_eq!(
            ExtensionManager::extract_extension_id(id).as_deref(),
            Some(id)
        );
        assert_eq!(
            ExtensionManager::extract_extension_id(&id.to_ascii_uppercase()).as_deref(),
            Some(id)
        );
        assert_eq!(
            ExtensionManager::extract_extension_id(&format!(
                "https://chromewebstore.google.com/detail/ublock-origin/{id}?hl=en"
            ))
            .as_deref(),
            Some(id)
        );
        assert_eq!(
            ExtensionManager::extract_extension_id(&format!(
                "https://chrome.google.com/webstore/detail/ublock-origin/{id}/"
            ))
            .as_deref(),
            Some(id)
        );
        let edge_url = format!(
            "https://microsoftedge.microsoft.com/addons/detail/ublock-origin/{id}"
        );
        assert_eq!(
            detect_store_target(&edge_url),
            Some((StoreSource::Edge, id.to_string()))
        );
        assert_eq!(ExtensionManager::extract_extension_id("not-an-id"), None);
        assert_eq!(
            ExtensionManager::extract_extension_id(&format!(
                "https://example.com/detail/foo/{id}"
            )),
            None
        );
    }

    #[test]
    fn strip_crx3_and_crx2_headers() {
        let zip = build_test_zip(&[("manifest.json", b"{}", 0, 0)], None);

        // CRX3
        let fake_header = b"proto-header";
        let mut crx3 = Vec::new();
        crx3.extend_from_slice(b"Cr24");
        crx3.extend_from_slice(&3u32.to_le_bytes());
        crx3.extend_from_slice(&(fake_header.len() as u32).to_le_bytes());
        crx3.extend_from_slice(fake_header);
        crx3.extend_from_slice(&zip);
        assert_eq!(strip_crx_header(&crx3).unwrap(), zip.as_slice());

        // CRX2
        let pubkey = b"pubkey";
        let sig = b"sigbytes";
        let mut crx2 = Vec::new();
        crx2.extend_from_slice(b"Cr24");
        crx2.extend_from_slice(&2u32.to_le_bytes());
        crx2.extend_from_slice(&(pubkey.len() as u32).to_le_bytes());
        crx2.extend_from_slice(&(sig.len() as u32).to_le_bytes());
        crx2.extend_from_slice(pubkey);
        crx2.extend_from_slice(sig);
        crx2.extend_from_slice(&zip);
        assert_eq!(strip_crx_header(&crx2).unwrap(), zip.as_slice());

        // Bad magic / version / truncation
        assert!(strip_crx_header(b"PK\x03\x041234567890").is_err());
        let mut bad_ver = crx3.clone();
        bad_ver[4..8].copy_from_slice(&4u32.to_le_bytes());
        assert!(strip_crx_header(&bad_ver).is_err());
        assert!(strip_crx_header(&crx3[..10]).is_err());
    }

    #[test]
    fn zip_slip_path_and_archive_validation() {
        assert!(validate_zip_entry_path("manifest.json").is_ok());
        assert!(validate_zip_entry_path("icons/128.png").is_ok());
        assert!(validate_zip_entry_path("_locales/en/").is_ok());

        for bad in [
            "",
            "../evil.js",
            "a/../../evil.js",
            "./../evil.js",
            "/etc/passwd",
            "a\\b.js",
            "..\\evil.js",
            "C:/evil.js",
            "C:evil.js",
            "file.txt:ads",
            "a/./b.js",
            "CON.txt",
            "foo\0bar",
        ] {
            assert!(
                validate_zip_entry_path(bad).is_err(),
                "expected rejection for path {bad:?}"
            );
        }

        let valid_zip = build_test_zip(&[("manifest.json", b"{}", 0, 0)], None);
        assert!(validate_zip_archive(&valid_zip).is_ok());

        let traversal_zip = build_test_zip(&[("../evil.js", b"x", 0, 0)], None);
        assert!(validate_zip_archive(&traversal_zip).is_err());

        let mismatch_zip = build_test_zip(&[("safe.js", b"x", 0, 0)], Some("../evil.js"));
        assert!(validate_zip_archive(&mismatch_zip).is_err());

        let symlink_zip = build_test_zip(&[("link", b"/etc/passwd", (S_IFLNK | 0o777) << 16, 3)], None);
        assert!(validate_zip_archive(&symlink_zip).is_err());

        let too_many_zip = build_test_zip(
            &[("a.js", b"1", 0, 0), ("b.js", b"2", 0, 0)],
            None,
        );
        assert!(validate_zip_archive_with_limits(&too_many_zip, 1, 1024).is_err());

        let too_big_zip = build_test_zip(&[("big.bin", &[0u8; 64], 0, 0)], None);
        assert!(validate_zip_archive_with_limits(&too_big_zip, 10, 32).is_err());
    }

    #[test]
    fn extension_id_and_i18n_validation() {
        assert!(validate_extension_id("cjpalhdlnbpafiamejdnhcphjbkeiagm").is_ok());
        assert!(validate_extension_id("local-my-ext-0123456789abcdef").is_ok());
        for bad in ["", ".", "..", "../x", "a/b", "a\\b", "C:", "-flag"] {
            assert!(validate_extension_id(bad).is_err());
        }

        let mut msgs = HashMap::new();
        msgs.insert("extname".to_string(), "Sample Extension".to_string());
        assert_eq!(
            resolve_localized_messages("__MSG_extName__", &msgs),
            "Sample Extension"
        );
        assert_eq!(
            resolve_localized_messages("Prefix __MSG_extName__!", &msgs),
            "Prefix Sample Extension!"
        );
    }
}
