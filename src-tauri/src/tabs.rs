use crate::storage::Storage;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{
    webview::{PageLoadEvent, WebviewBuilder},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Rect, WebviewUrl,
};

pub fn debug_log(msg: &str) {
    let path = dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("NeXusWeb-V11-Tauri")
        .join("debug.log");
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        let secs = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let _ = writeln!(f, "[{}] {}", secs, msg);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TabMeta {
    pub id: u32,
    #[serde(skip)]
    pub win_label: String,
    #[serde(skip)]
    pub is_private: bool,
    pub label: String,
    pub url: String,
    pub title: String,
    pub favicon: Option<String>,
    pub loading: bool,
    #[serde(rename = "isPlayingAudio")]
    pub is_playing_audio: bool,
    #[serde(rename = "isMuted")]
    pub is_muted: bool,
    #[serde(rename = "isPinned")]
    pub is_pinned: bool,
    #[serde(rename = "zoomFactor")]
    pub zoom_factor: f64,
    #[serde(skip)]
    pub has_webview: bool,
}

#[derive(Debug, Clone)]
pub struct LayoutState {
    pub bookmarks_open: bool,
    pub status_bar_open: bool,
    pub terminal_open: bool,
    pub terminal_minimized: bool,
    pub drawer_active: Option<String>,
    pub drawer_width: f64,
    pub reader_active: bool,
    pub menu_open: bool,
    pub overlay_open: bool,
    pub fullscreen: bool,
}

impl Default for LayoutState {
    fn default() -> Self {
        Self {
            bookmarks_open: false,
            status_bar_open: true,
            terminal_open: false,
            terminal_minimized: false,
            drawer_active: None,
            drawer_width: 0.0,
            reader_active: false,
            menu_open: false,
            overlay_open: false,
            fullscreen: false,
        }
    }
}

pub struct WindowContext {
    pub shell_label: String,
    pub is_private: bool,
    pub mode: String,
    pub data_dir: PathBuf,
    pub order: Vec<u32>,
    pub closed_urls: Vec<String>,
    pub active_tab_id: Option<u32>,
    pub split_enabled: bool,
    pub split_tab_id: Option<u32>,
    pub split_ratio: f64,
    pub layout: LayoutState,
    pub last_shell_size: Option<(i32, i32)>,
    pub last_tab_rect: HashMap<u32, (bool, i32, i32, i32, i32)>,
}

pub struct TabManagerInner {
    pub next_id: u32,
    pub tabs: HashMap<u32, TabMeta>,
    pub windows: HashMap<String, WindowContext>,
}

#[derive(Clone)]
pub struct TabManager {
    pub inner: Arc<Mutex<TabManagerInner>>,
    pub storage: Storage,
    syncing: Arc<AtomicBool>,
}

pub fn is_home_url(url: &str) -> bool {
    let trimmed = url.trim();
    trimmed.is_empty()
        || trimmed.starts_with("nexusweb://")
        || trimmed.starts_with("about:home")
}

fn is_localhost_host(host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    h == "localhost"
        || h == "127.0.0.1"
        || h == "0.0.0.0"
        || h == "::1"
        || h == "[::1]"
        || h.ends_with(".localhost")
}

fn is_lan_host(host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    if is_localhost_host(&h) || h.ends_with(".local") {
        return true;
    }
    let parts: Vec<u8> = h.split('.').filter_map(|p| p.parse::<u8>().ok()).collect();
    if parts.len() == 4 {
        if parts[0] == 10 {
            return true;
        }
        if parts[0] == 192 && parts[1] == 168 {
            return true;
        }
        if parts[0] == 172 && (16..=31).contains(&parts[1]) {
            return true;
        }
    }
    false
}

/// Real network isolation enforcement matching NeXusWeb's 4 Sovereign Modes.
pub fn check_mode_allowed(mode: &str, raw_url: &str) -> Result<(), String> {
    if is_home_url(raw_url) {
        return Ok(());
    }
    let parsed = url::Url::parse(raw_url).map_err(|e| format!("Invalid URL: {}", e))?;
    let scheme = parsed.scheme().to_ascii_lowercase();
    if matches!(scheme.as_str(), "file" | "about" | "blob" | "data") {
        return Ok(());
    }
    if !matches!(scheme.as_str(), "http" | "https") {
        return Err(format!("Unsupported URL scheme: {}", scheme));
    }
    let host = parsed.host_str().unwrap_or("");
    match mode {
        "strict" => {
            if is_localhost_host(host) {
                Ok(())
            } else {
                Err(format!(
                    "Blocked by STRICT Offline Mode: {} (only localhost & local files allowed)",
                    host
                ))
            }
        }
        "lan" => {
            if is_lan_host(host) {
                Ok(())
            } else {
                Err(format!(
                    "Blocked by LAN Mode: {} (only localhost & private LAN allowed)",
                    host
                ))
            }
        }
        _ => Ok(()),
    }
}

fn is_fullscreen_drawer(drawer: &str) -> bool {
    matches!(
        drawer,
        "settings"
            | "about"
            | "passwords"
            | "apiWorkbench"
            | "help"
            | "taskManager"
            | "sync"
            | "cast"
            | "webapp"
            | "themes"
            | "performance"
            | "fileViewer"
            | "media"
            | "welcome"
            | "modesInfo"
    )
}

impl TabManager {
    pub fn new(storage: Storage) -> Self {
        let webview_data_dir = storage.data_dir().join("WebViewData");
        let _ = std::fs::create_dir_all(&webview_data_dir);
        let mut windows = HashMap::new();
        windows.insert(
            "main".to_string(),
            WindowContext {
                shell_label: "shell".to_string(),
                is_private: false,
                mode: "normal".to_string(),
                data_dir: webview_data_dir,
                order: Vec::new(),
                closed_urls: Vec::new(),
                active_tab_id: None,
                split_enabled: false,
                split_tab_id: None,
                split_ratio: 0.5,
                layout: LayoutState::default(),
                last_shell_size: None,
                last_tab_rect: HashMap::new(),
            },
        );
        Self {
            inner: Arc::new(Mutex::new(TabManagerInner {
                next_id: 1,
                tabs: HashMap::new(),
                windows,
            })),
            storage,
            syncing: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn register_private_window(&self, win_label: &str, shell_label: &str, data_dir: PathBuf) {
        let _ = std::fs::create_dir_all(&data_dir);
        if let Ok(mut g) = self.inner.lock() {
            g.windows.insert(
                win_label.to_string(),
                WindowContext {
                    shell_label: shell_label.to_string(),
                    is_private: true,
                    mode: "normal".to_string(),
                    data_dir,
                    order: Vec::new(),
                    closed_urls: Vec::new(),
                    active_tab_id: None,
                    split_enabled: false,
                    split_tab_id: None,
                    split_ratio: 0.5,
                    layout: LayoutState::default(),
                    last_shell_size: None,
                    last_tab_rect: HashMap::new(),
                },
            );
        }
    }

    pub fn is_private_window(&self, win_label: &str) -> bool {
        self.inner
            .lock()
            .ok()
            .and_then(|g| g.windows.get(win_label).map(|w| w.is_private))
            .unwrap_or(false)
    }

    pub fn cleanup_private_window(&self, app: &AppHandle, win_label: &str) -> Option<PathBuf> {
        let (labels, temp_dir) = {
            let Ok(mut g) = self.inner.lock() else {
                return None;
            };
            let Some(ctx) = g.windows.remove(win_label) else {
                return None;
            };
            let mut labels = vec![ctx.shell_label.clone()];
            for tid in ctx.order {
                if let Some(t) = g.tabs.remove(&tid) {
                    labels.push(t.label);
                }
            }
            (labels, if ctx.is_private { Some(ctx.data_dir) } else { None })
        };
        for lbl in labels {
            if let Some(wv) = app.get_webview(&lbl) {
                let _ = wv.close();
            }
        }
        temp_dir
    }

    pub fn list_tabs(&self, win_label: &str) -> Vec<TabMeta> {
        let Ok(g) = self.inner.lock() else {
            return vec![];
        };
        let Some(ctx) = g.windows.get(win_label) else {
            return vec![];
        };
        ctx.order
            .iter()
            .filter_map(|id| g.tabs.get(id).cloned())
            .collect()
    }

    pub fn active_tab_id(&self, win_label: &str) -> Option<u32> {
        self.inner
            .lock()
            .ok()
            .and_then(|g| g.windows.get(win_label).and_then(|w| w.active_tab_id))
    }

    pub fn get_mode(&self, win_label: &str) -> String {
        self.inner
            .lock()
            .ok()
            .and_then(|g| g.windows.get(win_label).map(|w| w.mode.clone()))
            .unwrap_or_else(|| "normal".to_string())
    }

    pub fn set_mode(&self, app: &AppHandle, win_label: &str, mode: &str) {
        let clean = match mode {
            "strict" | "lan" | "dev" => mode.to_string(),
            _ => "normal".to_string(),
        };
        if let Ok(mut g) = self.inner.lock() {
            if let Some(ctx) = g.windows.get_mut(win_label) {
                ctx.mode = clean.clone();
            }
        }
        let _ = app.emit_to(win_label, "nexus-mode-changed", clean);
    }

    pub fn create_tab(&self, app: &AppHandle, win_label: &str, raw_url: &str) -> Result<u32, String> {
        let url = if raw_url.trim().is_empty() {
            "nexusweb://home".to_string()
        } else {
            raw_url.trim().to_string()
        };

        let mode = self.get_mode(win_label);
        if !is_home_url(&url) {
            if let Err(reason) = check_mode_allowed(&mode, &url) {
                let _ = app.emit_to(win_label, "nexus-nav-error", serde_json::json!({ "message": reason }));
                return Err(reason);
            }
        }

        let (id, meta, should_spawn) = {
            let mut g = self.inner.lock().map_err(|_| "Tab lock poisoned")?;
            let is_private = g
                .windows
                .get(win_label)
                .map(|w| w.is_private)
                .unwrap_or(false);
            let id = g.next_id;
            g.next_id += 1;
            let label = format!("tab-{}", id);
            let title = if is_home_url(&url) {
                if is_private { "Private Den" } else { "Home" }.to_string()
            } else {
                url.split("://")
                    .nth(1)
                    .unwrap_or(&url)
                    .split('/')
                    .next()
                    .unwrap_or("New Tab")
                    .to_string()
            };
            let meta = TabMeta {
                id,
                win_label: win_label.to_string(),
                is_private,
                label,
                url: url.clone(),
                title,
                favicon: None,
                loading: !is_home_url(&url),
                is_playing_audio: false,
                is_muted: false,
                is_pinned: false,
                zoom_factor: 1.0,
                has_webview: false,
            };
            g.tabs.insert(id, meta.clone());
            if let Some(ctx) = g.windows.get_mut(win_label) {
                ctx.order.push(id);
                ctx.active_tab_id = Some(id);
            }
            (id, meta, !is_home_url(&url))
        };

        let _ = app.emit_to(
            win_label,
            "nexus-tab-created",
            serde_json::json!({
                "tabId": meta.id,
                "url": meta.url,
                "title": meta.title,
            }),
        );
        let _ = app.emit_to(win_label, "nexus-active-tab-changed", id);

        if !meta.is_private {
            debug_log(&format!("create_tab win={} id={} priv=false url={}", win_label, id, url));
        }
        if should_spawn {
            self.ensure_child_webview(app, win_label, id, &url)?;
        }
        self.sync_bounds(app, win_label);
        Ok(id)
    }

    pub fn navigate(&self, app: &AppHandle, win_label: &str, tab_id: Option<u32>, raw_url: &str) -> Result<(), String> {
        let target_id = match tab_id.or_else(|| self.active_tab_id(win_label)) {
            Some(id) => id,
            None => return self.create_tab(app, win_label, raw_url).map(|_| ()),
        };
        let url = if raw_url.trim().is_empty() {
            "nexusweb://home".to_string()
        } else {
            raw_url.trim().to_string()
        };

        let mode = self.get_mode(win_label);
        if !is_home_url(&url) {
            if let Err(reason) = check_mode_allowed(&mode, &url) {
                if !self.is_private_window(win_label) {
                    debug_log(&format!("navigate BLOCKED mode={} url={}", mode, url));
                }
                let _ = app.emit_to(win_label, "nexus-nav-error", serde_json::json!({ "message": reason }));
                let _ = app.emit_to(
                    win_label,
                    "nexus-tab-loading",
                    serde_json::json!({ "tabId": target_id, "loading": false }),
                );
                return Err(reason);
            }
        }

        let (label, had_wv, is_private) = {
            let mut g = self.inner.lock().map_err(|_| "Tab lock poisoned")?;
            let Some(tab) = g.tabs.get_mut(&target_id) else {
                return Err("Tab not found".to_string());
            };
            if tab.win_label != win_label {
                return Err("Tab belongs to another window".to_string());
            }
            tab.url = url.clone();
            if is_home_url(&url) {
                tab.title = if tab.is_private { "Private Den" } else { "Home" }.to_string();
                tab.loading = false;
            } else {
                tab.loading = true;
            }
            (tab.label.clone(), tab.has_webview, tab.is_private)
        };

        let bm = if is_private {
            false
        } else {
            self.storage.is_bookmarked(&url).unwrap_or(false)
        };
        let _ = app.emit_to(
            win_label,
            "nexus-tab-updated",
            serde_json::json!({
                "tabId": target_id,
                "url": url,
                "bookmarked": bm,
            }),
        );

        if is_home_url(&url) {
            if let Some(wv) = app.get_webview(&label) {
                let _ = wv.hide();
                set_webview_low_memory(&wv, true);
            }
            let _ = app.emit_to(win_label, "nexus-show-home", ());
        } else if had_wv {
            if let Some(wv) = app.get_webview(&label) {
                let parsed = url::Url::parse(&url).map_err(|e| format!("Invalid URL: {}", e))?;
                wv.navigate(parsed).map_err(|e| e.to_string())?;
                let _ = wv.show();
                set_webview_low_memory(&wv, false);
            } else {
                self.ensure_child_webview(app, win_label, target_id, &url)?;
            }
        } else {
            self.ensure_child_webview(app, win_label, target_id, &url)?;
        }

        self.sync_bounds(app, win_label);
        Ok(())
    }

    pub fn switch_tab(&self, app: &AppHandle, win_label: &str, tab_id: u32) -> Result<(), String> {
        let (url, is_private) = {
            let mut g = self.inner.lock().map_err(|_| "Tab lock poisoned")?;
            let Some(tab) = g.tabs.get(&tab_id) else {
                return Ok(());
            };
            if tab.win_label != win_label {
                return Ok(());
            }
            let url = tab.url.clone();
            let priv_flag = tab.is_private;
            if let Some(ctx) = g.windows.get_mut(win_label) {
                ctx.active_tab_id = Some(tab_id);
            }
            (url, priv_flag)
        };
        let bm = if is_private {
            false
        } else {
            self.storage.is_bookmarked(&url).unwrap_or(false)
        };
        let _ = app.emit_to(win_label, "nexus-active-tab-changed", tab_id);
        let _ = app.emit_to(
            win_label,
            "nexus-tab-updated",
            serde_json::json!({
                "tabId": tab_id,
                "url": url,
                "bookmarked": bm,
            }),
        );
        self.sync_bounds(app, win_label);
        Ok(())
    }

    pub fn close_tab(&self, app: &AppHandle, win_label: &str, tab_id: u32) -> Result<bool, String> {
        let (closed_label, next_active, need_home_tab, is_private) = {
            let mut g = self.inner.lock().map_err(|_| "Tab lock poisoned")?;
            if g.tabs.get(&tab_id).map(|t| t.win_label.as_str()) != Some(win_label) {
                return Ok(false);
            }
            let Some(removed) = g.tabs.remove(&tab_id) else {
                return Ok(false);
            };
            let mut next_active = None;
            let mut need_home = false;
            if let Some(ctx) = g.windows.get_mut(win_label) {
                ctx.order.retain(|id| *id != tab_id);
                ctx.last_tab_rect.remove(&tab_id);
                if !removed.is_private && !is_home_url(&removed.url) {
                    ctx.closed_urls.push(removed.url.clone());
                    if ctx.closed_urls.len() > 25 {
                        ctx.closed_urls.remove(0);
                    }
                }
                if ctx.split_tab_id == Some(tab_id) {
                    ctx.split_tab_id = None;
                    ctx.split_enabled = false;
                }
                if ctx.active_tab_id == Some(tab_id) {
                    ctx.active_tab_id = ctx.order.last().copied();
                }
                next_active = ctx.active_tab_id;
                need_home = ctx.order.is_empty();
            }
            (removed.label, next_active, need_home, removed.is_private)
        };

        if let Some(wv) = app.get_webview(&closed_label) {
            let _ = wv.close();
        }
        let _ = app.emit_to(win_label, "nexus-tab-removed", tab_id);

        if need_home_tab {
            let _ = self.create_tab(app, win_label, "nexusweb://home");
        } else if let Some(next_id) = next_active {
            let _ = self.switch_tab(app, win_label, next_id);
        }
        self.sync_bounds(app, win_label);
        Ok(!is_private && !self.has_visible_web_tab(win_label))
    }

    pub fn has_visible_web_tab(&self, win_label: &str) -> bool {
        let Ok(g) = self.inner.lock() else { return false };
        let Some(ctx) = g.windows.get(win_label) else {
            return false;
        };
        ctx.active_tab_id
            .and_then(|id| g.tabs.get(&id))
            .map(|t| !is_home_url(&t.url))
            .unwrap_or(false)
    }

    pub fn reopen_closed_tab(&self, app: &AppHandle, win_label: &str) -> Result<Option<u32>, String> {
        let last_url = {
            let mut g = self.inner.lock().map_err(|_| "Tab lock poisoned")?;
            g.windows.get_mut(win_label).and_then(|c| c.closed_urls.pop())
        };
        if let Some(url) = last_url {
            let id = self.create_tab(app, win_label, &url)?;
            return Ok(Some(id));
        }
        Ok(None)
    }

    pub fn eval_on_active(&self, app: &AppHandle, win_label: &str, js: &str) {
        let label = {
            let Ok(g) = self.inner.lock() else { return };
            g.windows
                .get(win_label)
                .and_then(|c| c.active_tab_id)
                .and_then(|id| g.tabs.get(&id))
                .filter(|t| t.has_webview)
                .map(|t| t.label.clone())
        };
        if let Some(label) = label {
            if let Some(wv) = app.get_webview(&label) {
                let _ = wv.eval(js);
            }
        }
    }

    pub fn set_zoom(&self, app: &AppHandle, win_label: &str, tab_id: Option<u32>, factor: f64) -> f64 {
        let clamped = factor.clamp(0.25, 3.0);
        let (target_id, label) = {
            let Ok(mut g) = self.inner.lock() else {
                return clamped;
            };
            let active = g.windows.get(win_label).and_then(|c| c.active_tab_id);
            let Some(tid) = tab_id.or(active) else {
                return clamped;
            };
            if let Some(t) = g.tabs.get_mut(&tid).filter(|t| t.win_label == win_label) {
                t.zoom_factor = clamped;
                (tid, if t.has_webview { Some(t.label.clone()) } else { None })
            } else {
                return clamped;
            }
        };
        if let Some(lbl) = label {
            if let Some(wv) = app.get_webview(&lbl) {
                let _ = wv.set_zoom(clamped);
            }
        }
        let _ = app.emit_to(
            win_label,
            "nexus-zoom-changed",
            serde_json::json!({ "tabId": target_id, "zoomFactor": clamped }),
        );
        clamped
    }

    pub fn toggle_devtools(&self, app: &AppHandle, win_label: &str) {
        let label = {
            let Ok(g) = self.inner.lock() else { return };
            let shell = g
                .windows
                .get(win_label)
                .map(|c| c.shell_label.clone())
                .unwrap_or_else(|| "shell".to_string());
            g.windows
                .get(win_label)
                .and_then(|c| c.active_tab_id)
                .and_then(|id| g.tabs.get(&id))
                .filter(|t| t.has_webview && !is_home_url(&t.url))
                .map(|t| t.label.clone())
                .unwrap_or(shell)
        };
        if let Some(wv) = app.get_webview(&label) {
            if wv.is_devtools_open() {
                wv.close_devtools();
            } else {
                wv.open_devtools();
            }
        }
    }

    pub fn update_layout<F: FnOnce(&mut LayoutState)>(&self, app: &AppHandle, win_label: &str, f: F) {
        if let Ok(mut g) = self.inner.lock() {
            if let Some(ctx) = g.windows.get_mut(win_label) {
                f(&mut ctx.layout);
            }
        }
        self.sync_bounds(app, win_label);
    }

    pub fn toggle_split(&self, app: &AppHandle, win_label: &str) -> bool {
        let (enabled, split_id, ratio) = {
            let Ok(mut g) = self.inner.lock() else {
                return false;
            };
            let Some(ctx) = g.windows.get_mut(win_label) else {
                return false;
            };
            ctx.split_enabled = !ctx.split_enabled;
            if ctx.split_enabled && ctx.split_tab_id.is_none() {
                let active = ctx.active_tab_id;
                ctx.split_tab_id = ctx.order.iter().copied().find(|id| Some(*id) != active);
            }
            (ctx.split_enabled, ctx.split_tab_id, ctx.split_ratio)
        };
        let _ = app.emit_to(
            win_label,
            "nexus-split-changed",
            serde_json::json!({
                "enabled": enabled,
                "splitTabId": split_id,
                "splitRatio": ratio,
            }),
        );
        self.sync_bounds(app, win_label);
        enabled
    }

    pub fn set_split_tab(&self, app: &AppHandle, win_label: &str, tab_id: u32) {
        let (enabled, ratio) = {
            let Ok(mut g) = self.inner.lock() else { return };
            let owns_tab = g.tabs.get(&tab_id).map(|t| t.win_label.as_str()) == Some(win_label);
            if !owns_tab {
                return;
            }
            let Some(ctx) = g.windows.get_mut(win_label) else {
                return;
            };
            ctx.split_tab_id = Some(tab_id);
            (ctx.split_enabled, ctx.split_ratio)
        };
        let _ = app.emit_to(
            win_label,
            "nexus-split-changed",
            serde_json::json!({
                "enabled": enabled,
                "splitTabId": tab_id,
                "splitRatio": ratio,
            }),
        );
        self.sync_bounds(app, win_label);
    }

    pub fn set_split_ratio(&self, app: &AppHandle, win_label: &str, ratio: f64) -> f64 {
        let clamped = ratio.clamp(0.2, 0.8);
        if let Ok(mut g) = self.inner.lock() {
            if let Some(ctx) = g.windows.get_mut(win_label) {
                ctx.split_ratio = clamped;
            }
        }
        self.sync_bounds(app, win_label);
        clamped
    }

    pub fn get_split_state(&self, win_label: &str) -> serde_json::Value {
        let Ok(g) = self.inner.lock() else {
            return serde_json::json!({ "enabled": false, "splitTabId": null, "splitRatio": 0.5 });
        };
        let Some(ctx) = g.windows.get(win_label) else {
            return serde_json::json!({ "enabled": false, "splitTabId": null, "splitRatio": 0.5 });
        };
        serde_json::json!({
            "enabled": ctx.split_enabled,
            "splitTabId": ctx.split_tab_id,
            "activeTabId": ctx.active_tab_id,
            "splitRatio": ctx.split_ratio,
        })
    }

    fn ensure_child_webview(&self, app: &AppHandle, win_label: &str, tab_id: u32, raw_url: &str) -> Result<(), String> {
        let parsed = url::Url::parse(raw_url).map_err(|e| format!("Invalid URL '{}': {}", raw_url, e))?;
        let Some(target_win) = app.get_window(win_label) else {
            return Err(format!("Window {} not found", win_label));
        };

        let (label, data_dir, is_private) = {
            let g = self.inner.lock().map_err(|_| "Tab lock poisoned")?;
            let Some(tab) = g.tabs.get(&tab_id) else {
                return Err("Tab missing".to_string());
            };
            let dir = g
                .windows
                .get(win_label)
                .map(|w| w.data_dir.clone())
                .unwrap_or_else(|| self.storage.data_dir().join("WebViewData"));
            (tab.label.clone(), dir, tab.is_private)
        };

        if app.get_webview(&label).is_some() {
            return Ok(());
        }

        let mgr_nav = self.clone();
        let app_nav = app.clone();
        let win_nav = win_label.to_string();

        let mgr_title = self.clone();
        let app_title = app.clone();
        let win_title = win_label.to_string();

        let mgr_load = self.clone();
        let app_load = app.clone();
        let win_load = win_label.to_string();

        let builder = WebviewBuilder::new(&label, WebviewUrl::External(parsed.clone()))
            .data_directory(data_dir)
            .on_navigation(move |url| {
                let mode = mgr_nav.get_mode(&win_nav);
                match check_mode_allowed(&mode, url.as_str()) {
                    Ok(()) => true,
                    Err(reason) => {
                        if !is_private {
                            debug_log(&format!("on_navigation BLOCKED win={} mode={} url={}", win_nav, mode, url));
                        }
                        let _ = app_nav.emit_to(&win_nav, "nexus-nav-error", serde_json::json!({ "message": reason }));
                        false
                    }
                }
            })
            .on_document_title_changed(move |_wv, title| {
                let url_now = {
                    let Ok(mut g) = mgr_title.inner.lock() else {
                        return;
                    };
                    if let Some(t) = g.tabs.get_mut(&tab_id) {
                        t.title = title.clone();
                        t.url.clone()
                    } else {
                        return;
                    }
                };
                if !is_private {
                    let _ = mgr_title.storage.add_history(&url_now, &title);
                }
                let _ = app_title.emit_to(
                    &win_title,
                    "nexus-tab-updated",
                    serde_json::json!({ "tabId": tab_id, "title": title }),
                );
            })
            .on_page_load(move |_wv, payload| {
                let url_str = payload.url().to_string();
                let is_loading = matches!(payload.event(), PageLoadEvent::Started);
                let title_now = {
                    let Ok(mut g) = mgr_load.inner.lock() else {
                        return;
                    };
                    if let Some(t) = g.tabs.get_mut(&tab_id) {
                        t.url = url_str.clone();
                        t.loading = is_loading;
                        t.title.clone()
                    } else {
                        return;
                    }
                };
                if !is_private && !is_loading {
                    let _ = mgr_load.storage.add_history(&url_str, &title_now);
                }
                let bm = if is_private {
                    false
                } else {
                    mgr_load.storage.is_bookmarked(&url_str).unwrap_or(false)
                };
                let _ = app_load.emit_to(
                    &win_load,
                    "nexus-tab-loading",
                    serde_json::json!({ "tabId": tab_id, "loading": is_loading }),
                );
                let _ = app_load.emit_to(
                    &win_load,
                    "nexus-tab-updated",
                    serde_json::json!({
                        "tabId": tab_id,
                        "url": url_str,
                        "canGoBack": true,
                        "canGoForward": true,
                        "bookmarked": bm,
                    }),
                );
            });

        let scale = target_win.scale_factor().unwrap_or(1.0);
        let init_size = target_win
            .inner_size()
            .map(|p| ((p.width as f64 / scale).max(200.0), (p.height as f64 / scale - 102.0).max(200.0)))
            .unwrap_or((1000.0, 650.0));
        match target_win.add_child(
            builder,
            LogicalPosition::new(0.0, 80.0),
            LogicalSize::new(init_size.0, init_size.1),
        ) {
            Ok(wv) => {
                debug_log(&format!("add_child OK win={} label={}", win_label, label));
                let _ = wv.show();
                let _ = wv.set_focus();
            }
            Err(e) => {
                let msg = format!("Failed creating native WebView tab: {}", e);
                debug_log(&format!("add_child ERR label={} err={}", label, msg));
                return Err(msg);
            }
        }

        if let Ok(mut g) = self.inner.lock() {
            if let Some(t) = g.tabs.get_mut(&tab_id) {
                t.has_webview = true;
            }
        }
        Ok(())
    }

    pub fn sync_bounds(&self, app: &AppHandle, win_label: &str) {
        if self
            .syncing
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return;
        }
        struct SyncGuard<'a>(&'a AtomicBool);
        impl<'a> Drop for SyncGuard<'a> {
            fn drop(&mut self) {
                self.0.store(false, Ordering::SeqCst);
            }
        }
        let _guard = SyncGuard(&self.syncing);

        let Some(target_win) = app.get_window(win_label) else {
            return;
        };
        let scale = target_win.scale_factor().unwrap_or(1.0);
        let Ok(phys) = target_win.inner_size() else {
            return;
        };
        let win_w = (phys.width as f64) / scale;
        let win_h = (phys.height as f64) / scale;
        let shell_key = (win_w.round() as i32, win_h.round() as i32);

        let snapshot = {
            let Ok(mut g) = self.inner.lock() else { return };
            let Some(ctx) = g.windows.get_mut(win_label) else {
                return;
            };
            let shell_changed = ctx.last_shell_size != Some(shell_key);
            if shell_changed {
                ctx.last_shell_size = Some(shell_key);
            }
            let shell_label = ctx.shell_label.clone();
            let active_id = ctx.active_tab_id;
            let split_enabled = ctx.split_enabled;
            let split_id = ctx.split_tab_id;
            let split_ratio = ctx.split_ratio;
            let layout = ctx.layout.clone();
            let prev_rects = ctx.last_tab_rect.clone();
            let tab_ids = ctx.order.clone();
            let win_tabs: Vec<TabMeta> = tab_ids
                .iter()
                .filter_map(|id| g.tabs.get(id).cloned())
                .collect();
            (
                shell_label,
                shell_changed,
                active_id,
                split_enabled,
                split_id,
                split_ratio,
                layout,
                win_tabs,
                prev_rects,
            )
        };
        let (shell_label, shell_changed, active_id, split_enabled, split_id, split_ratio, layout, win_tabs, prev_rects) = snapshot;

        if shell_changed {
            if let Some(shell) = app.get_webview(&shell_label) {
                let _ = shell.set_bounds(Rect {
                    position: LogicalPosition::new(0.0, 0.0).into(),
                    size: LogicalSize::new(win_w.max(1.0), win_h.max(1.0)).into(),
                });
            }
        }

        let hide_all = layout.reader_active
            || layout.menu_open
            || layout.overlay_open
            || layout
                .drawer_active
                .as_deref()
                .map(is_fullscreen_drawer)
                .unwrap_or(false);

        let top = if layout.fullscreen {
            0.0
        } else {
            80.0
                + if layout.bookmarks_open { 30.0 } else { 0.0 }
                + if split_enabled { 34.0 } else { 0.0 }
        };
        let bottom = if layout.fullscreen {
            0.0
        } else {
            (if layout.status_bar_open { 22.0 } else { 0.0 })
                + if layout.terminal_open && !layout.terminal_minimized {
                    260.0
                } else {
                    0.0
                }
        };
        let right = if layout.fullscreen {
            0.0
        } else if let Some(ref drawer) = layout.drawer_active {
            if layout.drawer_width > 0.0 {
                layout.drawer_width
            } else {
                match drawer.as_str() {
                    "bookmarks" => 320.0,
                    "menu" => 275.0,
                    _ => 380.0,
                }
            }
        } else {
            0.0
        };

        let avail_w = (win_w - right).max(0.0);
        let avail_h = (win_h - top - bottom).max(0.0);
        let mut next_rects = HashMap::new();
        let mut any_changed = shell_changed;
        let mut active_is_web = false;

        for tab in &win_tabs {
            if !tab.has_webview {
                continue;
            }
            let Some(wv) = app.get_webview(&tab.label) else {
                continue;
            };

            let is_active = Some(tab.id) == active_id;
            let is_split = split_enabled && Some(tab.id) == split_id && Some(tab.id) != active_id;
            let visible = !(hide_all || is_home_url(&tab.url) || avail_w < 10.0 || avail_h < 10.0 || (!is_active && !is_split));
            if visible {
                active_is_web = true;
            }

            let (tx, ty, tw, th) = if !visible {
                (0.0, top, 0.0, 0.0)
            } else if split_enabled && split_id.is_some() && split_id != active_id {
                let gap = 6.0;
                let left_w = ((avail_w - gap) * split_ratio).max(10.0);
                let right_w = (avail_w - gap - left_w).max(10.0);
                if is_active {
                    (0.0, top, left_w, avail_h)
                } else {
                    (left_w + gap, top, right_w, avail_h)
                }
            } else {
                (0.0, top, avail_w, avail_h)
            };

            let key = (visible, tx.round() as i32, ty.round() as i32, tw.round() as i32, th.round() as i32);
            next_rects.insert(tab.id, key);
            if prev_rects.get(&tab.id) == Some(&key) {
                continue;
            }
            let prev_vis = prev_rects.get(&tab.id).map(|r| r.0);
            any_changed = true;

            if !visible {
                let _ = wv.hide();
                if prev_vis != Some(false) {
                    set_webview_low_memory(&wv, true);
                }
            } else {
                let _ = wv.set_bounds(Rect {
                    position: LogicalPosition::new(tx, ty).into(),
                    size: LogicalSize::new(tw, th).into(),
                });
                let _ = wv.show();
                if prev_vis != Some(true) {
                    set_webview_low_memory(&wv, false);
                }
            }
        }

        if any_changed {
            if let Some(shell) = app.get_webview(&shell_label) {
                let shell_idle = active_is_web
                    && !hide_all
                    && layout.drawer_active.is_none()
                    && (!layout.terminal_open || layout.terminal_minimized);
                set_webview_low_memory(&shell, shell_idle);
            }
            if let Ok(mut g) = self.inner.lock() {
                if let Some(ctx) = g.windows.get_mut(win_label) {
                    ctx.last_tab_rect = next_rects;
                }
            }
        }
    }

    pub fn compact_memory(&self, app: &AppHandle) {
        let snapshot: Vec<(String, String, Option<u32>, bool, Option<u32>, LayoutState, Vec<TabMeta>)> = {
            let Ok(g) = self.inner.lock() else { return };
            g.windows
                .iter()
                .map(|(wl, ctx)| {
                    let tabs = ctx.order.iter().filter_map(|id| g.tabs.get(id).cloned()).collect();
                    (
                        wl.clone(),
                        ctx.shell_label.clone(),
                        ctx.active_tab_id,
                        ctx.split_enabled,
                        ctx.split_tab_id,
                        ctx.layout.clone(),
                        tabs,
                    )
                })
                .collect()
        };
        for (_wl, shell_label, active_id, split_enabled, split_id, layout, tabs) in snapshot {
            let mut active_is_web = false;
            for tab in &tabs {
                if !tab.has_webview {
                    continue;
                }
                let shown = (Some(tab.id) == active_id || (split_enabled && Some(tab.id) == split_id))
                    && !is_home_url(&tab.url);
                if shown {
                    active_is_web = true;
                } else if let Some(wv) = app.get_webview(&tab.label) {
                    set_webview_low_memory(&wv, true);
                }
            }
            if layout.drawer_active.is_none() && !layout.reader_active && !layout.menu_open {
                if let Some(shell) = app.get_webview(&shell_label) {
                    // Always trim shell when no drawer/overlay is open — wakes back on click.
                    set_webview_low_memory(&shell, active_is_web || tabs.iter().all(|t| is_home_url(&t.url)));
                }
            }
        }
    }
}

#[cfg(target_os = "windows")]
pub fn set_webview_low_memory(wv: &tauri::Webview, low: bool) {
    let _ = wv.with_webview(move |platform_wv| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows_core::Interface;
        if let Ok(core) = platform_wv.controller().CoreWebView2() {
            if let Ok(core19) = core.cast::<ICoreWebView2_19>() {
                let level = if low {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                } else {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                };
                let _ = core19.SetMemoryUsageTargetLevel(level);
            }
        }
    });
}

#[cfg(not(target_os = "windows"))]
pub fn set_webview_low_memory(_wv: &tauri::Webview, _low: bool) {}
