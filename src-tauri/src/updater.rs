use futures_util::StreamExt;
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;

const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");
const GITHUB_REPO: &str = "ChevronNexus/NeXusWeb-Browser";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAsset {
    pub name: String,
    pub size: u64,
    pub download_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub is_update_available: bool,
    pub current_version: String,
    pub latest_version: String,
    pub release_name: String,
    pub release_notes: String,
    pub html_url: String,
    pub expected_sha256: Option<String>,
    pub asset: Option<UpdateAsset>,
    pub github_repo: String,
}

#[derive(Clone)]
pub struct UpdaterState {
    inner: Arc<Mutex<UpdaterInner>>,
    cancel_flag: Arc<AtomicBool>,
}

struct UpdaterInner {
    status: String,
    update_info: Option<UpdateInfo>,
    downloaded_path: Option<PathBuf>,
    last_error: Option<String>,
}

impl Default for UpdaterState {
    fn default() -> Self {
        Self {
            inner: Arc::new(Mutex::new(UpdaterInner {
                status: "idle".to_string(),
                update_info: None,
                downloaded_path: None,
                last_error: None,
            })),
            cancel_flag: Arc::new(AtomicBool::new(false)),
        }
    }
}

fn parse_semver(v: &str) -> (u64, u64, u64) {
    let clean = v.trim().trim_start_matches(['v', 'V']);
    let core = clean.split('-').next().unwrap_or("");
    let mut parts = core.split('.').map(|p| p.parse::<u64>().unwrap_or(0));
    (
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
    )
}

fn is_newer(current: &str, remote: &str) -> bool {
    parse_semver(remote) > parse_semver(current)
}

fn extract_sha256_hex(text: &str) -> Option<String> {
    for tok in text.split(|c: char| !c.is_ascii_hexdigit()) {
        if tok.len() == 64 && tok.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Some(tok.to_ascii_lowercase());
        }
    }
    None
}

fn sha256_file_hex(path: &Path) -> Result<String, String> {
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    std::io::copy(&mut file, &mut hasher).map_err(|e| e.to_string())?;
    let digest = hasher.finalize();
    Ok(digest.iter().map(|b| format!("{b:02x}")).collect())
}

fn build_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(12))
        .timeout(Duration::from_secs(120))
        .redirect(reqwest::redirect::Policy::limited(5))
        .user_agent(format!("NeXusWeb-Browser/{CURRENT_VERSION}"))
        .build()
        .map_err(|e| e.to_string())
}

impl UpdaterState {
    pub fn get_state(&self) -> Value {
        let g = self.inner.lock().ok();
        match g {
            Some(st) => serde_json::json!({
                "status": st.status,
                "currentVersion": CURRENT_VERSION,
                "updateInfo": st.update_info,
                "downloadedPath": st.downloaded_path.as_ref().map(|p| p.to_string_lossy().to_string()),
                "error": st.last_error,
            }),
            None => serde_json::json!({ "status": "idle", "currentVersion": CURRENT_VERSION }),
        }
    }

    pub async fn check(&self, app: &AppHandle) -> Value {
        if let Ok(mut g) = self.inner.lock() {
            g.status = "checking".to_string();
            g.last_error = None;
        }
        let _ = app.emit_to(
            "main",
            "updater-status-changed",
            serde_json::json!({ "status": "checking", "currentVersion": CURRENT_VERSION }),
        );

        let api_url = format!("https://api.github.com/repos/{GITHUB_REPO}/releases/latest");
        let client = match build_client() {
            Ok(c) => c,
            Err(e) => return self.fail_check(app, e),
        };
        let resp = match client
            .get(&api_url)
            .header("Accept", "application/vnd.github+json")
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) => return self.fail_check(app, format!("GitHub check failed: {e}")),
        };
        if !resp.status().is_success() {
            return self.fail_check(app, format!("GitHub API returned HTTP {}", resp.status()));
        }
        let rel: Value = match resp.json().await {
            Ok(v) => v,
            Err(e) => return self.fail_check(app, format!("Invalid GitHub JSON: {e}")),
        };

        let tag = rel.get("tag_name").and_then(|v| v.as_str()).unwrap_or("");
        let latest = tag.trim_start_matches(['v', 'V']).to_string();
        let has_update = is_newer(CURRENT_VERSION, &latest);
        let body = rel.get("body").and_then(|v| v.as_str()).unwrap_or("").to_string();
        let html_url = rel
            .get("html_url")
            .and_then(|v| v.as_str())
            .unwrap_or("https://github.com/ChevronNexus/NeXusWeb-Browser/releases")
            .to_string();
        let release_name = rel
            .get("name")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| format!("NeXusWeb v{latest}"));

        let assets = rel.get("assets").and_then(|a| a.as_array()).cloned().unwrap_or_default();
        let setup_asset = assets
            .iter()
            .find(|a| {
                let n = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
                n.ends_with(".exe") && n.to_ascii_lowercase().contains("setup")
            })
            .or_else(|| {
                assets.iter().find(|a| {
                    let n = a.get("name").and_then(|v| v.as_str()).unwrap_or("").to_ascii_lowercase();
                    n.ends_with(".exe") && !n.contains("uninstall") && !n.contains("updater")
                })
            });

        let asset = setup_asset.and_then(|a| {
            let url = a.get("browser_download_url")?.as_str()?;
            if !url.starts_with("https://") {
                return None;
            }
            Some(UpdateAsset {
                name: a.get("name")?.as_str()?.to_string(),
                size: a.get("size").and_then(|v| v.as_u64()).unwrap_or(0),
                download_url: url.to_string(),
            })
        });

        let mut expected_sha256 = extract_sha256_hex(&body);
        if expected_sha256.is_none() {
            if let Some(m_url) = assets
                .iter()
                .find(|a| a.get("name").and_then(|v| v.as_str()) == Some("setup-manifest.json"))
                .and_then(|a| a.get("browser_download_url").and_then(|v| v.as_str()))
                .filter(|u| u.starts_with("https://"))
            {
                if let Ok(mr) = client.get(m_url).send().await {
                    if let Ok(mj) = mr.json::<Value>().await {
                        if let Some(s) = mj.get("setupSha256").and_then(|v| v.as_str()) {
                            if s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()) {
                                expected_sha256 = Some(s.to_ascii_lowercase());
                            }
                        }
                    }
                }
            }
        }

        let info = UpdateInfo {
            is_update_available: has_update,
            current_version: CURRENT_VERSION.to_string(),
            latest_version: latest,
            release_name,
            release_notes: body,
            html_url,
            expected_sha256,
            asset,
            github_repo: format!("https://github.com/{GITHUB_REPO}"),
        };

        let status = if has_update { "available" } else { "up-to-date" };
        if let Ok(mut g) = self.inner.lock() {
            g.status = status.to_string();
            g.update_info = Some(info.clone());
        }
        let payload = serde_json::json!({
            "status": status,
            "isUpdateAvailable": info.is_update_available,
            "currentVersion": info.current_version,
            "latestVersion": info.latest_version,
            "releaseName": info.release_name,
            "releaseNotes": info.release_notes,
            "htmlUrl": info.html_url,
            "expectedSha256": info.expected_sha256,
            "asset": info.asset,
            "githubRepo": info.github_repo,
        });
        let _ = app.emit_to("main", "updater-status-changed", payload.clone());
        payload
    }

    fn fail_check(&self, app: &AppHandle, err: String) -> Value {
        if let Ok(mut g) = self.inner.lock() {
            g.status = "error".to_string();
            g.last_error = Some(err.clone());
        }
        let payload = serde_json::json!({
            "isUpdateAvailable": false,
            "status": "error",
            "error": err,
            "currentVersion": CURRENT_VERSION,
            "githubRepo": format!("https://github.com/{GITHUB_REPO}"),
        });
        let _ = app.emit_to("main", "updater-status-changed", payload.clone());
        payload
    }

    pub async fn download(&self, app: &AppHandle, data_dir: &Path, asset_url: Option<String>) -> Result<Value, String> {
        let (target_url, expected_sha, fallback_name) = {
            let g = self.inner.lock().map_err(|_| "Updater lock poisoned")?;
            let url = asset_url
                .filter(|u| !u.trim().is_empty())
                .or_else(|| g.update_info.as_ref()?.asset.as_ref().map(|a| a.download_url.clone()))
                .ok_or_else(|| "No release installer download URL available.".to_string())?;
            let sha = g.update_info.as_ref().and_then(|i| i.expected_sha256.clone());
            let ver = g
                .update_info
                .as_ref()
                .map(|i| i.latest_version.clone())
                .unwrap_or_else(|| "latest".to_string());
            (url, sha, format!("NeXusWeb-Setup-v{ver}.exe"))
        };

        if !target_url.starts_with("https://") {
            return Err("Refused non-HTTPS update download URL.".to_string());
        }

        self.cancel_flag.store(false, Ordering::Relaxed);
        if let Ok(mut g) = self.inner.lock() {
            g.status = "downloading".to_string();
            g.last_error = None;
        }
        let _ = app.emit_to("main", "updater-status-changed", serde_json::json!({ "status": "downloading" }));

        let updates_dir = data_dir.join("updates");
        std::fs::create_dir_all(&updates_dir).map_err(|e| e.to_string())?;
        let raw_name = target_url
            .split('?')
            .next()
            .and_then(|p| p.rsplit('/').next())
            .filter(|s| !s.is_empty())
            .unwrap_or(&fallback_name);
        let safe_name: String = raw_name
            .chars()
            .map(|c| if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') { '_' } else { c })
            .collect();
        let dest = updates_dir.join(safe_name);

        let client = build_client()?;
        let resp = client.get(&target_url).send().await.map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("Download failed with HTTP {}", resp.status()));
        }
        let total = resp.content_length().unwrap_or(0);
        let mut downloaded: u64 = 0;

        let mut file = tokio::fs::File::create(&dest).await.map_err(|e| e.to_string())?;
        let mut stream = resp.bytes_stream();
        while let Some(chunk_res) = stream.next().await {
            if self.cancel_flag.load(Ordering::Relaxed) {
                drop(file);
                let _ = tokio::fs::remove_file(&dest).await;
                if let Ok(mut g) = self.inner.lock() {
                    g.status = "idle".to_string();
                }
                let _ = app.emit_to("main", "updater-status-changed", serde_json::json!({ "status": "idle", "canceled": true }));
                return Err("Download canceled".to_string());
            }
            let chunk = chunk_res.map_err(|e| e.to_string())?;
            file.write_all(&chunk).await.map_err(|e| e.to_string())?;
            downloaded += chunk.len() as u64;
            let pct = if total > 0 { ((downloaded * 100) / total).min(100) } else { 0 };
            let _ = app.emit_to(
                "main",
                "updater-progress",
                serde_json::json!({
                    "percent": pct,
                    "downloadedBytes": downloaded,
                    "totalBytes": total,
                }),
            );
        }
        file.flush().await.map_err(|e| e.to_string())?;
        drop(file);

        let actual_sha = sha256_file_hex(&dest)?;
        if let Some(ref exp) = expected_sha {
            if &actual_sha != exp {
                let _ = std::fs::remove_file(&dest);
                return Err("SHA-256 verification failed — downloaded installer was rejected.".to_string());
            }
        }

        if let Ok(mut g) = self.inner.lock() {
            g.status = "downloaded".to_string();
            g.downloaded_path = Some(dest.clone());
        }
        let res = serde_json::json!({
            "success": true,
            "status": "downloaded",
            "filePath": dest.to_string_lossy().to_string(),
            "sha256": actual_sha,
        });
        let _ = app.emit_to("main", "updater-status-changed", res.clone());
        Ok(res)
    }

    pub fn cancel(&self, app: &AppHandle) -> Value {
        self.cancel_flag.store(true, Ordering::Relaxed);
        if let Ok(mut g) = self.inner.lock() {
            g.status = "idle".to_string();
        }
        let _ = app.emit_to("main", "updater-status-changed", serde_json::json!({ "status": "idle", "canceled": true }));
        serde_json::json!({ "success": true })
    }

    pub fn install(&self, app: &AppHandle) -> Result<Value, String> {
        let dl_path = {
            let g = self.inner.lock().map_err(|_| "Updater lock poisoned")?;
            g.downloaded_path
                .clone()
                .ok_or_else(|| "No downloaded update installer found.".to_string())?
        };
        if !dl_path.is_file() {
            return Err("Downloaded installer is missing on disk.".to_string());
        }

        let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let exe_dir = current_exe
            .parent()
            .ok_or_else(|| "Cannot resolve install directory".to_string())?;
        let updater_exe = exe_dir.join("updater.exe");

        if updater_exe.is_file() {
            std::process::Command::new(&updater_exe)
                .arg("--source")
                .arg(&dl_path)
                .arg("--target")
                .arg(exe_dir)
                .arg("--pid")
                .arg(std::process::id().to_string())
                .arg("--launch")
                .arg(&current_exe)
                .spawn()
                .map_err(|e| format!("Failed to launch updater.exe: {e}"))?;
        } else {
            std::process::Command::new(&dl_path)
                .args(["/SILENT", "/UPDATE"])
                .spawn()
                .map_err(|e| format!("Failed to launch setup installer: {e}"))?;
        }

        let app_c = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(250));
            app_c.exit(0);
        });
        Ok(serde_json::json!({ "success": true }))
    }
}
