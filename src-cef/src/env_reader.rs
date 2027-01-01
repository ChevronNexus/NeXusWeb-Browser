use anyhow::{bail, Result};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

const MAX_DEPTH: usize = 3;
const MAX_ENV_BYTES: u64 = 256 * 1024;
const SKIP_DIRS: &[&str] = &[
    "node_modules",
    ".git",
    "target",
    "dist",
    "dist-electron",
    "build",
    "__pycache__",
];

fn is_env_filename(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    name == ".env" || name.starts_with(".env.")
}

pub fn find_env_files(dir: Option<&str>) -> Result<Value> {
    let root = match dir.map(str::trim).filter(|s| !s.is_empty()) {
        Some(d) => PathBuf::from(d),
        None => std::env::current_dir()?,
    };
    if !root.is_dir() {
        return Ok(serde_json::json!([]));
    }
    let mut found = Vec::new();
    walk_dir(&root, 0, &mut found);
    Ok(serde_json::json!(found))
}

fn walk_dir(dir: &Path, depth: usize, out: &mut Vec<Value>) {
    if depth > MAX_DEPTH || out.len() >= 100 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= 100 {
            break;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if path.is_dir() {
            if !SKIP_DIRS.iter().any(|s| *s == name) {
                walk_dir(&path, depth + 1, out);
            }
        } else if is_env_filename(&path) {
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            out.push(serde_json::json!({
                "name": name,
                "path": path.to_string_lossy(),
                "size": size,
            }));
        }
    }
}

pub fn read_env_file(raw_path: &str) -> Result<Value> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        bail!("Missing filePath");
    }
    let canonical = fs::canonicalize(trimmed)?;
    if !canonical.is_file() || !is_env_filename(&canonical) {
        bail!("Access restricted: only .env and .env.* files may be read");
    }
    let meta = fs::metadata(&canonical)?;
    if meta.len() > MAX_ENV_BYTES {
        bail!("File exceeds {} byte limit", MAX_ENV_BYTES);
    }

    let content = fs::read_to_string(&canonical)?;
    let mut entries = Vec::new();
    for line in content.lines() {
        let s = line.trim();
        if s.is_empty() || s.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = s.split_once('=') {
            let key = k.trim().to_string();
            let val = v.trim().trim_matches('"').trim_matches('\'').to_string();
            entries.push(serde_json::json!({
                "key": key,
                "value": val,
            }));
        }
    }

    Ok(serde_json::json!({
        "path": canonical.to_string_lossy(),
        "name": canonical.file_name().and_then(|n| n.to_str()).unwrap_or(".env"),
        "raw": content,
        "entries": entries,
    }))
}
