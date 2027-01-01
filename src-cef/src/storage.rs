use anyhow::{Context, Result};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultMeta {
    pub id: String,
    pub domain: String,
    pub url: String,
    pub username: String,
    pub notes: String,
    #[serde(rename = "createdAt")]
    pub created_at: String,
    #[serde(rename = "updatedAt")]
    pub updated_at: String,
}

#[derive(Clone)]
pub struct Storage {
    conn: Arc<Mutex<Connection>>,
    db_path: PathBuf,
    data_dir: PathBuf,
}

impl Storage {
    pub fn open_default() -> Result<Self> {
        let base = dirs::data_local_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("ChevronNexus")
            .join("NeXusWeb-V11.5");
        std::fs::create_dir_all(&base)
            .with_context(|| format!("Failed to create data directory {}", base.display()))?;
        let db_path = base.join("nexus.sqlite3");
        Self::open_at(db_path, base)
    }

    pub fn open_at(db_path: PathBuf, data_dir: PathBuf) -> Result<Self> {
        let conn = Connection::open(&db_path)
            .with_context(|| format!("Failed to open SQLite DB {}", db_path.display()))?;
        conn.execute_batch(
            r#"
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS notes (
                url_key TEXT PRIMARY KEY,
                content TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS bookmarks (
                id TEXT PRIMARY KEY,
                url TEXT NOT NULL UNIQUE,
                title TEXT NOT NULL,
                favicon TEXT,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS history (
                id TEXT PRIMARY KEY,
                url TEXT NOT NULL,
                title TEXT NOT NULL,
                visited_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS vault_meta (
                id TEXT PRIMARY KEY,
                domain TEXT NOT NULL,
                url TEXT NOT NULL,
                username TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS totp_secrets (
                account TEXT PRIMARY KEY,
                enabled INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            );
            "#,
        )?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
            db_path,
            data_dir,
        })
    }

    pub fn path(&self) -> &PathBuf {
        &self.db_path
    }

    pub fn data_dir(&self) -> &PathBuf {
        &self.data_dir
    }

    fn now_secs() -> i64 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0)
    }

    fn now_millis() -> i64 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0)
    }

    // ── Settings ─────────────────────────────────────────────────────────────
    pub fn get_settings(&self) -> Result<Value> {
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        let raw: Option<String> = conn
            .query_row("SELECT value FROM settings WHERE key = 'app_settings'", [], |r| r.get(0))
            .optional()?;
        let mut base = serde_json::json!({
            "theme": "dark",
            "defaultMode": "normal",
            "homePage": "nexusweb://home",
            "showBookmarksBar": false,
            "lowRamMode": true,
            "hardwareAcceleration": true,
            "searchEngine": {
                "id": "duckduckgo",
                "name": "DuckDuckGo (Privacy)",
                "url": "https://duckduckgo.com/?q={query}",
                "homeUrl": "https://duckduckgo.com",
                "icon": "🦆"
            },
            "version": "11.0.0"
        });
        if let Some(json_str) = raw {
            if let Ok(Value::Object(saved)) = serde_json::from_str::<Value>(&json_str) {
                if let Some(obj) = base.as_object_mut() {
                    for (k, v) in saved {
                        obj.insert(k, v);
                    }
                    obj.insert("version".to_string(), Value::String("11.0.0".to_string()));
                }
            }
        }
        Ok(base)
    }

    pub fn update_settings(&self, patch: &Value) -> Result<Value> {
        let mut current = self.get_settings()?;
        if let (Some(dst), Some(src)) = (current.as_object_mut(), patch.as_object()) {
            for (k, v) in src {
                dst.insert(k.clone(), v.clone());
            }
            dst.insert("version".to_string(), Value::String("11.0.0".to_string()));
        }
        let encoded = serde_json::to_string(&current)?;
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('app_settings', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![encoded],
        )?;
        Ok(current)
    }

    pub fn reset_settings(&self) -> Result<Value> {
        {
            let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
            conn.execute("DELETE FROM settings WHERE key = 'app_settings'", [])?;
        }
        self.get_settings()
    }

    // ── Bookmarks ────────────────────────────────────────────────────────────
    pub fn list_bookmarks(&self) -> Result<Value> {
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        let mut stmt = conn.prepare(
            "SELECT id, url, title, favicon, created_at FROM bookmarks ORDER BY created_at DESC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "url": r.get::<_, String>(1)?,
                "title": r.get::<_, String>(2)?,
                "favicon": r.get::<_, Option<String>>(3)?,
                "createdAt": r.get::<_, i64>(4)?,
            }))
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(Value::Array(out))
    }

    pub fn add_bookmark(&self, url: &str, title: &str, favicon: Option<&str>) -> Result<Value> {
        let id = Uuid::new_v4().to_string();
        let now = Self::now_millis();
        {
            let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
            conn.execute(
                "INSERT INTO bookmarks (id, url, title, favicon, created_at) VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(url) DO UPDATE SET title = excluded.title, favicon = excluded.favicon",
                params![id, url, title, favicon, now],
            )?;
        }
        self.list_bookmarks()
    }

    pub fn remove_bookmark(&self, id: &str) -> Result<Value> {
        {
            let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
            conn.execute("DELETE FROM bookmarks WHERE id = ?1 OR url = ?1", params![id])?;
        }
        self.list_bookmarks()
    }

    pub fn is_bookmarked(&self, url: &str) -> Result<bool> {
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        let hit: Option<String> = conn
            .query_row("SELECT id FROM bookmarks WHERE url = ?1", params![url], |r| r.get(0))
            .optional()?;
        Ok(hit.is_some())
    }

    // ── History ──────────────────────────────────────────────────────────────
    pub fn add_history(&self, url: &str, title: &str) -> Result<()> {
        if url.is_empty() || url.starts_with("nexusweb://") || url.starts_with("about:") {
            return Ok(());
        }
        let id = Uuid::new_v4().to_string();
        let now = Self::now_millis();
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        conn.execute("DELETE FROM history WHERE url = ?1", params![url])?;
        conn.execute(
            "INSERT INTO history (id, url, title, visited_at) VALUES (?1, ?2, ?3, ?4)",
            params![id, url, if title.is_empty() { url } else { title }, now],
        )?;
        conn.execute(
            "DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY visited_at DESC LIMIT 500)",
            [],
        )?;
        Ok(())
    }

    pub fn list_history(&self) -> Result<Value> {
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        let mut stmt = conn.prepare(
            "SELECT id, url, title, visited_at FROM history ORDER BY visited_at DESC LIMIT 300",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "url": r.get::<_, String>(1)?,
                "title": r.get::<_, String>(2)?,
                "visitedAt": r.get::<_, i64>(3)?,
            }))
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(Value::Array(out))
    }

    pub fn clear_history(&self) -> Result<Value> {
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        conn.execute("DELETE FROM history", [])?;
        Ok(Value::Array(vec![]))
    }

    pub fn delete_history_item(&self, id_or_url: &str) -> Result<Value> {
        {
            let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
            conn.execute(
                "DELETE FROM history WHERE id = ?1 OR url = ?1",
                params![id_or_url],
            )?;
        }
        self.list_history()
    }

    // ── Notes ────────────────────────────────────────────────────────────────
    pub fn get_note(&self, url_key: &str) -> Result<Value> {
        let key = normalize_note_key(url_key);
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        let content: Option<String> = conn
            .query_row("SELECT content FROM notes WHERE url_key = ?1", params![key], |r| r.get(0))
            .optional()?;
        Ok(serde_json::json!({
            "urlKey": key,
            "content": content.unwrap_or_default(),
            "isGlobal": key == "global",
        }))
    }

    pub fn save_note(&self, url_key: &str, content: &str) -> Result<Value> {
        let key = normalize_note_key(url_key);
        let now = Self::now_secs().to_string();
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        conn.execute(
            "INSERT INTO notes (url_key, content, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(url_key) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at",
            params![key, content, now],
        )?;
        Ok(serde_json::json!({
            "urlKey": key,
            "content": content,
            "isGlobal": key == "global",
            "updatedAt": now,
        }))
    }

    pub fn get_all_notes(&self) -> Result<Value> {
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        let mut stmt = conn.prepare("SELECT url_key, content FROM notes ORDER BY updated_at DESC")?;
        let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        let mut global = String::new();
        let mut per_url: HashMap<String, String> = HashMap::new();
        for row in rows {
            let (k, v) = row?;
            if k == "global" {
                global = v;
            } else {
                per_url.insert(k, v);
            }
        }
        Ok(serde_json::json!({ "global": global, "perUrl": per_url }))
    }

    // ── Vault Metadata ───────────────────────────────────────────────────────
    pub fn insert_vault_meta(&self, meta: &VaultMeta) -> Result<()> {
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        conn.execute(
            "INSERT INTO vault_meta (id, domain, url, username, notes, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                meta.id,
                meta.domain,
                meta.url,
                meta.username,
                meta.notes,
                meta.created_at,
                meta.updated_at
            ],
        )?;
        Ok(())
    }

    pub fn update_vault_meta(
        &self,
        id: &str,
        domain: Option<&str>,
        url: Option<&str>,
        username: Option<&str>,
        notes: Option<&str>,
    ) -> Result<Option<VaultMeta>> {
        let existing = self.get_vault_meta(id)?;
        let Some(mut item) = existing else {
            return Ok(None);
        };
        if let Some(d) = domain {
            item.domain = d.to_string();
        }
        if let Some(u) = url {
            item.url = u.to_string();
        }
        if let Some(usr) = username {
            item.username = usr.to_string();
        }
        if let Some(n) = notes {
            item.notes = n.to_string();
        }
        item.updated_at = Self::now_secs().to_string();
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        conn.execute(
            "UPDATE vault_meta SET domain=?2, url=?3, username=?4, notes=?5, updated_at=?6 WHERE id=?1",
            params![item.id, item.domain, item.url, item.username, item.notes, item.updated_at],
        )?;
        Ok(Some(item))
    }

    pub fn get_vault_meta(&self, id: &str) -> Result<Option<VaultMeta>> {
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        conn.query_row(
            "SELECT id, domain, url, username, notes, created_at, updated_at FROM vault_meta WHERE id = ?1",
            params![id],
            |r| {
                Ok(VaultMeta {
                    id: r.get(0)?,
                    domain: r.get(1)?,
                    url: r.get(2)?,
                    username: r.get(3)?,
                    notes: r.get(4)?,
                    created_at: r.get(5)?,
                    updated_at: r.get(6)?,
                })
            },
        )
        .optional()
        .map_err(Into::into)
    }

    pub fn list_vault_meta(&self, query: Option<&str>) -> Result<Vec<VaultMeta>> {
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        let mut stmt = conn.prepare(
            "SELECT id, domain, url, username, notes, created_at, updated_at
             FROM vault_meta ORDER BY updated_at DESC",
        )?;
        let q = query.unwrap_or("").trim().to_lowercase();
        let rows = stmt.query_map([], |r| {
            Ok(VaultMeta {
                id: r.get(0)?,
                domain: r.get(1)?,
                url: r.get(2)?,
                username: r.get(3)?,
                notes: r.get(4)?,
                created_at: r.get(5)?,
                updated_at: r.get(6)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            let item = row?;
            if q.is_empty()
                || item.domain.to_lowercase().contains(&q)
                || item.username.to_lowercase().contains(&q)
                || item.url.to_lowercase().contains(&q)
            {
                out.push(item);
            }
        }
        Ok(out)
    }

    pub fn delete_vault_meta(&self, id: &str) -> Result<bool> {
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        let changed = conn.execute("DELETE FROM vault_meta WHERE id = ?1", params![id])?;
        Ok(changed > 0)
    }

    pub fn clear_vault_meta(&self) -> Result<()> {
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        conn.execute("DELETE FROM vault_meta", [])?;
        Ok(())
    }

    // ── TOTP Flags ───────────────────────────────────────────────────────────
    pub fn set_totp_enabled(&self, account: &str, enabled: bool) -> Result<()> {
        let now = Self::now_secs().to_string();
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        conn.execute(
            "INSERT INTO totp_secrets (account, enabled, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(account) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at",
            params![account, if enabled { 1 } else { 0 }, now],
        )?;
        Ok(())
    }

    pub fn is_totp_enabled(&self, account: &str) -> Result<bool> {
        let conn = self.conn.lock().map_err(|_| anyhow::anyhow!("DB lock poisoned"))?;
        let flag: Option<i64> = conn
            .query_row(
                "SELECT enabled FROM totp_secrets WHERE account = ?1",
                params![account],
                |r| r.get(0),
            )
            .optional()?;
        Ok(flag.unwrap_or(0) != 0)
    }
}

fn normalize_note_key(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("global") {
        "global".to_string()
    } else {
        trimmed.chars().take(512).collect()
    }
}
