use anyhow::{bail, Result};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tokio::io::AsyncWriteExt;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadItem {
    pub id: String,
    pub filename: String,
    #[serde(rename = "savePath")]
    pub save_path: String,
    #[serde(rename = "receivedBytes")]
    pub received_bytes: u64,
    #[serde(rename = "totalBytes")]
    pub total_bytes: u64,
    pub state: String,
    pub url: String,
    #[serde(rename = "isPaused")]
    pub is_paused: bool,
}

#[derive(Clone, Default)]
pub struct DownloadManager {
    items: Arc<Mutex<Vec<DownloadItem>>>,
}

fn sanitize_filename(raw: &str) -> String {
    let base = Path::new(raw)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("download.bin");
    let cleaned: String = base
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        format!("download_{}.bin", Uuid::new_v4().simple())
    } else {
        trimmed.chars().take(180).collect()
    }
}

impl DownloadManager {
    pub fn list(&self) -> Vec<DownloadItem> {
        self.items.lock().map(|v| v.clone()).unwrap_or_default()
    }

    pub fn remove(&self, id: &str) -> Vec<DownloadItem> {
        if let Ok(mut list) = self.items.lock() {
            list.retain(|item| item.id != id);
            return list.clone();
        }
        Vec::new()
    }

    pub fn clear(&self) -> Vec<DownloadItem> {
        if let Ok(mut list) = self.items.lock() {
            list.retain(|item| item.state == "progressing");
            return list.clone();
        }
        Vec::new()
    }

    pub fn start(
        &self,
        rt: &tokio::runtime::Handle,
        win_id: i64,
        payload: &Value,
    ) -> Result<Value> {
        let url = payload
            .get("url")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .unwrap_or("")
            .to_string();
        if !url.starts_with("http://") && !url.starts_with("https://") {
            bail!("Only http:// and https:// download URLs are permitted");
        }

        let guessed = payload
            .get("filename")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| {
                url.split('?')
                    .next()
                    .unwrap_or("download.bin")
                    .rsplit('/')
                    .next()
                    .unwrap_or("download.bin")
                    .to_string()
            });
        let safe_name = sanitize_filename(&guessed);
        let target_dir = payload
            .get("saveDir")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .map(PathBuf::from)
            .or_else(dirs::download_dir)
            .unwrap_or_else(|| PathBuf::from("."));
        let final_path = target_dir.join(&safe_name);
        let part_path = target_dir.join(format!("{}.part", safe_name));
        let id = Uuid::new_v4().to_string();

        let item = DownloadItem {
            id: id.clone(),
            filename: safe_name.clone(),
            save_path: final_path.to_string_lossy().to_string(),
            received_bytes: 0,
            total_bytes: 0,
            state: "progressing".to_string(),
            url: url.clone(),
            is_paused: false,
        };
        if let Ok(mut list) = self.items.lock() {
            list.insert(0, item);
        }
        crate::state::emit_to_shell(
            win_id,
            "nexus-downloads-updated",
            serde_json::to_value(self.list()).unwrap_or(Value::Array(vec![])),
        );

        let mgr = self.clone();
        let task_id = id.clone();
        let spawn_final = final_path.clone();
        rt.spawn(async move {
            let res = stream_download(win_id, &mgr, &task_id, &url, &part_path, &spawn_final).await;
            if res.is_err() {
                if let Ok(mut list) = mgr.items.lock() {
                    if let Some(entry) = list.iter_mut().find(|d| d.id == task_id) {
                        entry.state = "interrupted".to_string();
                    }
                }
                crate::state::emit_to_shell(
                    win_id,
                    "nexus-downloads-updated",
                    serde_json::to_value(mgr.list()).unwrap_or(Value::Array(vec![])),
                );
            }
        });

        Ok(serde_json::json!({
            "success": true,
            "id": id,
            "filename": safe_name,
            "savePath": final_path.to_string_lossy(),
        }))
    }
}

async fn stream_download(
    win_id: i64,
    mgr: &DownloadManager,
    id: &str,
    url: &str,
    part_path: &Path,
    final_path: &Path,
) -> Result<()> {
    if let Some(parent) = final_path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    let resp = reqwest::Client::new().get(url).send().await?.error_for_status()?;
    let total = resp.content_length().unwrap_or(0);
    let mut stream = resp.bytes_stream();
    let mut file = tokio::fs::File::create(part_path).await?;
    let mut received: u64 = 0;

    while let Some(chunk) = stream.next().await {
        let data = chunk?;
        file.write_all(&data).await?;
        received += data.len() as u64;
        if let Ok(mut list) = mgr.items.lock() {
            if let Some(entry) = list.iter_mut().find(|d| d.id == id) {
                entry.received_bytes = received;
                entry.total_bytes = total;
            }
        }
        crate::state::emit_to_shell(
            win_id,
            "nexus-downloads-updated",
            serde_json::to_value(mgr.list()).unwrap_or(Value::Array(vec![])),
        );
    }
    file.flush().await?;
    drop(file);
    tokio::fs::rename(part_path, final_path).await?;

    if let Ok(mut list) = mgr.items.lock() {
        if let Some(entry) = list.iter_mut().find(|d| d.id == id) {
            entry.state = "completed".to_string();
            entry.received_bytes = received;
            entry.total_bytes = total.max(received);
        }
    }
    crate::state::emit_to_shell(
        win_id,
        "nexus-downloads-updated",
        serde_json::to_value(mgr.list()).unwrap_or(Value::Array(vec![])),
    );
    Ok(())
}
