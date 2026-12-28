#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod downloader;
mod env_reader;
mod http_client;
mod ports;
mod proxy;
mod proxy_relay;
mod storage;
mod tabs;
mod terminal;
mod totp;
mod updater;
mod vault;

use downloader::DownloadManager;
use proxy_relay::ProxyRelay;
use serde_json::Value;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use storage::Storage;
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
use tabs::TabManager;
use tauri::{
    webview::WebviewBuilder, window::WindowBuilder, AppHandle, Emitter, LogicalPosition,
    LogicalSize, State, WebviewUrl, Window, WindowEvent,
};
use terminal::TerminalManager;

#[cfg(target_os = "windows")]
fn trim_pid_working_set(pid: u32) {
    const PROCESS_SET_QUOTA: u32 = 0x0100;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    extern "system" {
        fn OpenProcess(access: u32, inherit: i32, pid: u32) -> *mut std::ffi::c_void;
        fn SetProcessWorkingSetSize(
            proc_handle: *mut std::ffi::c_void,
            min_size: usize,
            max_size: usize,
        ) -> i32;
        fn CloseHandle(handle: *mut std::ffi::c_void) -> i32;
    }
    unsafe {
        let h = OpenProcess(PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if !h.is_null() {
            let _ = SetProcessWorkingSetSize(h, usize::MAX, usize::MAX);
            let _ = CloseHandle(h);
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn trim_pid_working_set(_pid: u32) {}

struct MemTracker {
    sys: System,
    tracked_pids: Vec<u32>,
    last_full_scan: Option<Instant>,
}

impl MemTracker {
    fn new() -> Self {
        Self {
            sys: System::new(),
            tracked_pids: Vec::new(),
            last_full_scan: None,
        }
    }

    fn measure(&mut self, force_full_scan: bool) -> (u64, u64, f64, u64, u64) {
        let self_pid = std::process::id();
        let need_full = force_full_scan
            || self.tracked_pids.is_empty()
            || self
                .last_full_scan
                .map(|t| t.elapsed() >= Duration::from_secs(30))
                .unwrap_or(true);

        if need_full {
            self.sys.refresh_processes_specifics(
                ProcessesToUpdate::All,
                ProcessRefreshKind::new().with_memory(),
            );
            let self_p = Pid::from_u32(self_pid);
            let mut pids = vec![self_pid];
            for (pid, proc_info) in self.sys.processes() {
                if proc_info.parent() == Some(self_p) {
                    pids.push(pid.as_u32());
                } else if proc_info
                    .name()
                    .to_string_lossy()
                    .to_ascii_lowercase()
                    .contains("webview2")
                {
                    if let Some(ppid) = proc_info.parent() {
                        if let Some(parent) = self.sys.process(ppid) {
                            if parent.parent() == Some(self_p) {
                                pids.push(pid.as_u32());
                            }
                        }
                    }
                }
            }
            pids.sort_unstable();
            pids.dedup();
            self.tracked_pids = pids;
            self.last_full_scan = Some(Instant::now());
        } else {
            let pid_list: Vec<Pid> = self.tracked_pids.iter().copied().map(Pid::from_u32).collect();
            self.sys.refresh_processes_specifics(
                ProcessesToUpdate::Some(&pid_list),
                ProcessRefreshKind::new().with_memory(),
            );
        }

        self.sys.refresh_memory();
        let mut total_bytes = 0u64;
        let mut rust_bytes = 0u64;
        let mut proc_count = 0u64;
        for &pid in &self.tracked_pids {
            if let Some(p) = self.sys.process(Pid::from_u32(pid)) {
                let m = p.memory();
                total_bytes += m;
                if pid == self_pid {
                    rust_bytes = m;
                }
                proc_count += 1;
            }
        }
        let app_mb = ((total_bytes as f64) / (1024.0 * 1024.0)).round() as u64;
        let rust_mb = ((rust_bytes as f64) / (1024.0 * 1024.0) * 10.0).round() / 10.0;
        let total_sys_mb = self.sys.total_memory() / (1024 * 1024);
        let free_sys_mb = self.sys.available_memory() / (1024 * 1024);
        (app_mb, proc_count.max(1), rust_mb, total_sys_mb, free_sys_mb)
    }

    fn trim_all(&mut self) -> (u64, u64) {
        let before = self.measure(true).0;
        for &pid in &self.tracked_pids {
            trim_pid_working_set(pid);
        }
        std::thread::sleep(Duration::from_millis(120));
        let after = self.measure(true).0;
        (before, after)
    }
}

#[derive(Clone)]
struct AppState {
    storage: Storage,
    tabs: TabManager,
    terminals: TerminalManager,
    downloads: DownloadManager,
    proxy_relay: ProxyRelay,
    updater: updater::UpdaterState,
    mem: Arc<Mutex<MemTracker>>,
    priv_counter: Arc<AtomicU32>,
}

fn schedule_deferred_trim(app: AppHandle, state: AppState) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(1500)).await;
        let tabs = state.tabs.clone();
        let app_c = app.clone();
        let _ = app.run_on_main_thread(move || {
            tabs.compact_memory(&app_c);
        });
        let mem_arc = state.mem.clone();
        let _ = tokio::task::spawn_blocking(move || {
            if let Ok(mut tracker) = mem_arc.lock() {
                let _ = tracker.trim_all();
            }
        })
        .await;
    });
}

// ── Tabs & Navigation (Scoped per Window: Main or Private Den) ───────────────
#[tauri::command]
async fn tab_create(
    window: Window,
    app: AppHandle,
    state: State<'_, AppState>,
    url: Option<String>,
) -> Result<u32, String> {
    let tabs = state.tabs.clone();
    let wl = window.label().to_string();
    let target = url.unwrap_or_else(|| "nexusweb://home".to_string());
    let app_clone = app.clone();
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(tabs.create_tab(&app_clone, &wl, &target));
    })
    .map_err(|e| e.to_string())?;
    rx.await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn tab_close(window: Window, app: AppHandle, state: State<'_, AppState>, tab_id: u32) -> Result<(), String> {
    let wl = window.label().to_string();
    let should_trim = state.tabs.close_tab(&app, &wl, tab_id)?;
    if should_trim {
        schedule_deferred_trim(app, state.inner().clone());
    }
    Ok(())
}

#[tauri::command]
fn tab_switch(window: Window, app: AppHandle, state: State<'_, AppState>, tab_id: u32) -> Result<(), String> {
    state.tabs.switch_tab(&app, window.label(), tab_id)
}

#[tauri::command]
fn tab_reopen(window: Window, app: AppHandle, state: State<'_, AppState>) -> Result<Option<u32>, String> {
    state.tabs.reopen_closed_tab(&app, window.label())
}

#[tauri::command]
fn tab_list(window: Window, state: State<'_, AppState>) -> Value {
    serde_json::to_value(state.tabs.list_tabs(window.label())).unwrap_or(Value::Array(vec![]))
}

#[tauri::command]
fn tab_active(window: Window, state: State<'_, AppState>) -> Option<u32> {
    state.tabs.active_tab_id(window.label())
}

#[tauri::command]
async fn tab_navigate(
    window: Window,
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    tab_id: Option<u32>,
) -> Result<(), String> {
    let tabs = state.tabs.clone();
    let wl = window.label().to_string();
    let is_home = tabs::is_home_url(&url);
    let app_clone = app.clone();
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(tabs.navigate(&app_clone, &wl, tab_id, &url));
    })
    .map_err(|e| e.to_string())?;
    let res = rx.await.map_err(|e| e.to_string())?;
    if is_home {
        schedule_deferred_trim(app, state.inner().clone());
    }
    res
}

#[tauri::command]
fn tab_go_back(window: Window, app: AppHandle, state: State<'_, AppState>) {
    state.tabs.eval_on_active(&app, window.label(), "window.history.back()");
}

#[tauri::command]
fn tab_go_forward(window: Window, app: AppHandle, state: State<'_, AppState>) {
    state.tabs.eval_on_active(&app, window.label(), "window.history.forward()");
}

#[tauri::command]
fn tab_reload(window: Window, app: AppHandle, state: State<'_, AppState>) {
    state.tabs.eval_on_active(&app, window.label(), "window.location.reload()");
}

#[tauri::command]
fn tab_zoom_set(
    window: Window,
    app: AppHandle,
    state: State<'_, AppState>,
    factor: f64,
    tab_id: Option<u32>,
) -> f64 {
    state.tabs.set_zoom(&app, window.label(), tab_id, factor)
}

#[tauri::command]
fn tab_devtools(window: Window, app: AppHandle, state: State<'_, AppState>) {
    state.tabs.toggle_devtools(&app, window.label());
}

#[tauri::command]
fn tab_pin(state: State<'_, AppState>, tab_id: u32, pinned: bool) -> Value {
    if let Ok(mut g) = state.tabs.inner.lock() {
        if let Some(t) = g.tabs.get_mut(&tab_id) {
            t.is_pinned = pinned;
        }
    }
    serde_json::json!({ "success": true, "pinned": pinned })
}

#[tauri::command]
fn debug_js_log(window: Window, state: State<'_, AppState>, msg: String) {
    if state.tabs.is_private_window(window.label()) {
        return;
    }
    tabs::debug_log(&format!("JS: {}", msg));
}

// ── Layout & Split View ──────────────────────────────────────────────────────
#[tauri::command]
fn layout_set_bookmarks(window: Window, app: AppHandle, state: State<'_, AppState>, open: bool) {
    state.tabs.update_layout(&app, window.label(), |l| l.bookmarks_open = open);
}

#[tauri::command]
fn layout_set_statusbar(window: Window, app: AppHandle, state: State<'_, AppState>, open: bool) {
    state.tabs.update_layout(&app, window.label(), |l| l.status_bar_open = open);
}

#[tauri::command]
fn layout_set_terminal(
    window: Window,
    app: AppHandle,
    state: State<'_, AppState>,
    open: bool,
    minimized: bool,
) {
    state.tabs.update_layout(&app, window.label(), |l| {
        l.terminal_open = open;
        l.terminal_minimized = minimized;
    });
}

#[tauri::command]
fn layout_set_drawer(
    window: Window,
    app: AppHandle,
    state: State<'_, AppState>,
    drawer: Option<String>,
) {
    state.tabs.update_layout(&app, window.label(), |l| {
        l.drawer_active = drawer.filter(|s| !s.is_empty());
        if l.drawer_active.is_none() {
            l.drawer_width = 0.0;
        }
    });
}

#[tauri::command]
fn layout_set_drawer_width(window: Window, app: AppHandle, state: State<'_, AppState>, width: f64) {
    state.tabs.update_layout(&app, window.label(), |l| l.drawer_width = width.max(0.0));
}

#[tauri::command]
fn layout_set_reader(window: Window, app: AppHandle, state: State<'_, AppState>, active: bool) {
    state.tabs.update_layout(&app, window.label(), |l| l.reader_active = active);
}

#[tauri::command]
fn layout_set_menu(window: Window, app: AppHandle, state: State<'_, AppState>, open: bool) {
    state.tabs.update_layout(&app, window.label(), |l| l.menu_open = open);
}

#[tauri::command]
fn layout_set_overlay(window: Window, app: AppHandle, state: State<'_, AppState>, open: bool) {
    state.tabs.update_layout(&app, window.label(), |l| l.overlay_open = open);
}

#[tauri::command]
fn split_toggle(window: Window, app: AppHandle, state: State<'_, AppState>) -> bool {
    state.tabs.toggle_split(&app, window.label())
}

#[tauri::command]
fn split_set_tab(window: Window, app: AppHandle, state: State<'_, AppState>, tab_id: u32) {
    state.tabs.set_split_tab(&app, window.label(), tab_id);
}

#[tauri::command]
fn split_set_ratio(window: Window, app: AppHandle, state: State<'_, AppState>, ratio: f64) -> f64 {
    state.tabs.set_split_ratio(&app, window.label(), ratio)
}

#[tauri::command]
fn split_get_state(window: Window, state: State<'_, AppState>) -> Value {
    state.tabs.get_split_state(window.label())
}

// ── Window Controls & Real Ephemeral Private Den ─────────────────────────────
#[tauri::command]
fn win_minimize(window: Window) {
    let _ = window.minimize();
}

#[tauri::command]
fn win_toggle_maximize(window: Window, app: AppHandle) {
    let max = window.is_maximized().unwrap_or(false);
    if max {
        let _ = window.unmaximize();
        let _ = app.emit_to(window.label(), "nexus-window-state", "normal");
    } else {
        let _ = window.maximize();
        let _ = app.emit_to(window.label(), "nexus-window-state", "maximized");
    }
}

#[tauri::command]
fn win_close(window: Window) {
    let _ = window.close();
}

#[tauri::command]
fn win_start_drag(window: Window) {
    let _ = window.start_dragging();
}

#[tauri::command]
fn win_is_private(window: Window, state: State<'_, AppState>) -> bool {
    state.tabs.is_private_window(window.label())
}

fn spawn_private_dir_cleanup(dir: std::path::PathBuf) {
    let _ = std::fs::remove_dir_all(&dir);
    std::thread::spawn(move || {
        for wait_ms in [400u64, 1200, 2500] {
            if !dir.exists() {
                return;
            }
            std::thread::sleep(Duration::from_millis(wait_ms));
            let _ = std::fs::remove_dir_all(&dir);
        }
    });
}

#[tauri::command]
async fn win_open_private_den(
    app: AppHandle,
    state: State<'_, AppState>,
    url: Option<String>,
) -> Result<bool, String> {
    let n = state.priv_counter.fetch_add(1, Ordering::SeqCst) + 1;
    let win_label = format!("private-{}", n);
    let shell_label = format!("shell-priv-{}", n);
    let temp_dir = std::env::temp_dir().join(format!("NeXusWeb-Private-{}", uuid::Uuid::new_v4()));
    let init_url = url.unwrap_or_else(|| "nexusweb://home".to_string());
    let tabs = state.tabs.clone();
    let app_clone = app.clone();

    let (tx, rx) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let res = (|| -> Result<(), String> {
            tabs.register_private_window(&win_label, &shell_label, temp_dir.clone());
            let priv_win = WindowBuilder::new(&app_clone, &win_label)
                .title("NeXusWeb V11 — Private Den")
                .decorations(false)
                .inner_size(1200.0, 780.0)
                .min_inner_size(640.0, 480.0)
                .center()
                .build()
                .map_err(|e| e.to_string())?;

            let shell_builder = WebviewBuilder::new(
                &shell_label,
                WebviewUrl::App("index.html?private=1".into()),
            )
            .data_directory(temp_dir);

            priv_win
                .add_child(
                    shell_builder,
                    LogicalPosition::new(0.0, 0.0),
                    LogicalSize::new(1200.0, 780.0),
                )
                .map_err(|e| e.to_string())?;

            let handle_ev = app_clone.clone();
            let tabs_ev = tabs.clone();
            let wl_ev = win_label.clone();
            priv_win.on_window_event(move |event| match event {
                WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
                    tabs_ev.sync_bounds(&handle_ev, &wl_ev);
                }
                WindowEvent::Destroyed => {
                    if let Some(dir) = tabs_ev.cleanup_private_window(&handle_ev, &wl_ev) {
                        spawn_private_dir_cleanup(dir);
                    }
                }
                _ => {}
            });

            let _ = tabs.create_tab(&app_clone, &win_label, &init_url);
            Ok(())
        })();
        let _ = tx.send(res);
    })
    .map_err(|e| e.to_string())?;

    rx.await.map_err(|e| e.to_string())??;
    Ok(true)
}

#[tauri::command]
fn win_wipe_and_exit(window: Window, app: AppHandle, state: State<'_, AppState>) {
    let wl = window.label().to_string();
    if state.tabs.is_private_window(&wl) {
        if let Some(dir) = state.tabs.cleanup_private_window(&app, &wl) {
            spawn_private_dir_cleanup(dir);
        }
    }
    let _ = window.close();
}

// ── Mode / Proxy / Settings / Bookmarks / History ────────────────────────────
#[tauri::command]
fn mode_get(window: Window, state: State<'_, AppState>) -> String {
    state.tabs.get_mode(window.label())
}

#[tauri::command]
fn mode_set(window: Window, app: AppHandle, state: State<'_, AppState>, mode: String) -> Value {
    let wl = window.label();
    state.tabs.set_mode(&app, wl, &mode);
    serde_json::json!({ "success": true, "mode": state.tabs.get_mode(wl) })
}

#[tauri::command]
fn proxy_get_config(state: State<'_, AppState>) -> Value {
    proxy::get_config(&state.storage, &state.proxy_relay)
}

#[tauri::command]
fn proxy_set_mode(state: State<'_, AppState>, region: String) -> Result<Value, String> {
    proxy::set_region(&state.storage, &state.proxy_relay, &region)
}

#[tauri::command]
fn proxy_set_custom(state: State<'_, AppState>, proxy_url: String) -> Result<Value, String> {
    proxy::set_custom_proxy(&state.storage, &state.proxy_relay, &proxy_url)
}

#[tauri::command]
async fn proxy_probe_nodes(state: State<'_, AppState>) -> Result<Value, String> {
    let relay = state.proxy_relay.clone();
    Ok(proxy::probe_nodes(&relay).await)
}

#[tauri::command]
async fn proxy_check_ip(state: State<'_, AppState>) -> Result<Value, String> {
    let storage = state.storage.clone();
    let relay = state.proxy_relay.clone();
    Ok(proxy::check_ip(&storage, &relay).await)
}

#[tauri::command]
fn settings_get(state: State<'_, AppState>) -> Result<Value, String> {
    state.storage.get_settings().map_err(|e| e.to_string())
}

#[tauri::command]
fn settings_update(
    window: Window,
    app: AppHandle,
    state: State<'_, AppState>,
    patch: Value,
) -> Result<Value, String> {
    if state.tabs.is_private_window(window.label()) {
        return Err("Settings cannot be modified from Private Den".to_string());
    }
    let updated = state.storage.update_settings(&patch).map_err(|e| e.to_string())?;
    let _ = app.emit_to("main", "nexus-settings-changed", updated.clone());
    Ok(updated)
}

#[tauri::command]
fn settings_reset(window: Window, app: AppHandle, state: State<'_, AppState>) -> Result<Value, String> {
    if state.tabs.is_private_window(window.label()) {
        return Err("Settings cannot be reset from Private Den".to_string());
    }
    let reset = state.storage.reset_settings().map_err(|e| e.to_string())?;
    let _ = app.emit_to("main", "nexus-settings-changed", reset.clone());
    Ok(reset)
}

#[tauri::command]
fn bookmarks_list(window: Window, state: State<'_, AppState>) -> Result<Value, String> {
    if state.tabs.is_private_window(window.label()) {
        return Ok(Value::Array(vec![]));
    }
    state.storage.list_bookmarks().map_err(|e| e.to_string())
}

#[tauri::command]
fn bookmarks_add(
    window: Window,
    state: State<'_, AppState>,
    url: String,
    title: Option<String>,
    favicon: Option<String>,
) -> Result<Value, String> {
    if state.tabs.is_private_window(window.label()) {
        return Err("Bookmarks are disabled in Private Den".to_string());
    }
    state
        .storage
        .add_bookmark(&url, title.as_deref().unwrap_or(&url), favicon.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn bookmarks_remove(window: Window, state: State<'_, AppState>, id: String) -> Result<Value, String> {
    if state.tabs.is_private_window(window.label()) {
        return Err("Bookmarks are disabled in Private Den".to_string());
    }
    state.storage.remove_bookmark(&id).map_err(|e| e.to_string())
}

#[tauri::command]
fn bookmarks_check(window: Window, state: State<'_, AppState>, url: String) -> bool {
    if state.tabs.is_private_window(window.label()) {
        return false;
    }
    state.storage.is_bookmarked(&url).unwrap_or(false)
}

#[tauri::command]
fn history_list(window: Window, state: State<'_, AppState>) -> Result<Value, String> {
    if state.tabs.is_private_window(window.label()) {
        return Ok(Value::Array(vec![]));
    }
    state.storage.list_history().map_err(|e| e.to_string())
}

#[tauri::command]
fn history_clear(state: State<'_, AppState>) -> Result<Value, String> {
    state.storage.clear_history().map_err(|e| e.to_string())
}

#[tauri::command]
fn history_delete(state: State<'_, AppState>, id: String) -> Result<Value, String> {
    state.storage.delete_history_item(&id).map_err(|e| e.to_string())
}

// ── Ports & Real Working-Set RAM Limiter ─────────────────────────────────────
#[tauri::command]
async fn ports_scan() -> Value {
    ports::scan_dev_ports().await
}

#[tauri::command]
fn ports_list() -> Value {
    ports::list_detailed_ports()
}

#[tauri::command]
fn ports_kill(pid: u32) -> Result<Value, String> {
    ports::kill_pid(pid).map_err(|e| e.to_string())
}

#[tauri::command]
async fn memory_stats(state: State<'_, AppState>) -> Result<Value, String> {
    let mem_arc = state.mem.clone();
    let low_ram = state
        .storage
        .get_settings()
        .ok()
        .and_then(|s| s.get("lowRamMode").and_then(|v| v.as_bool()))
        .unwrap_or(true);
    tokio::task::spawn_blocking(move || {
        let mut tracker = mem_arc.lock().map_err(|_| "Memory tracker lock poisoned".to_string())?;
        let (app_mb, proc_count, rust_mb, total_sys_mb, free_sys_mb) = tracker.measure(false);
        Ok(serde_json::json!({
            "appUsageMB": app_mb,
            "workingSetMB": app_mb,
            "processCount": proc_count,
            "rustCoreMB": rust_mb,
            "totalSystemMB": total_sys_mb,
            "freeSystemMB": free_sys_mb,
            "isLowRamMode": low_ram,
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn memory_clean(app: AppHandle, state: State<'_, AppState>) -> Result<Value, String> {
    let tabs = state.tabs.clone();
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        tabs.compact_memory(&app_clone);
    });
    tokio::time::sleep(Duration::from_millis(180)).await;

    let mem_arc = state.mem.clone();
    let (before_mb, after_mb) = tokio::task::spawn_blocking(move || {
        let mut tracker = mem_arc.lock().map_err(|_| "Memory tracker lock poisoned".to_string())?;
        Ok::<(u64, u64), String>(tracker.trim_all())
    })
    .await
    .map_err(|e| e.to_string())??;

    let freed_mb = before_mb.saturating_sub(after_mb);
    Ok(serde_json::json!({
        "success": true,
        "beforeMB": before_mb,
        "currentAppMB": after_mb,
        "freedMB": freed_mb,
    }))
}

// ── Terminal (PTY) ───────────────────────────────────────────────────────────
#[tauri::command]
fn terminal_create(
    window: Window,
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    state
        .terminals
        .create(app, window.label().to_string(), &id, cols, rows)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn terminal_write(state: State<'_, AppState>, id: String, data: String) -> Result<(), String> {
    state.terminals.write(&id, &data).map_err(|e| e.to_string())
}

#[tauri::command]
fn terminal_resize(state: State<'_, AppState>, id: String, cols: u16, rows: u16) -> Result<(), String> {
    state.terminals.resize(&id, cols, rows).map_err(|e| e.to_string())
}

#[tauri::command]
fn terminal_destroy(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.terminals.destroy(&id).map_err(|e| e.to_string())
}

// ── Notes / Env / HTTP / Vault / TOTP / Downloads ────────────────────────────
#[tauri::command]
fn notes_get(state: State<'_, AppState>, url_key: Option<String>) -> Result<Value, String> {
    state.storage.get_note(url_key.as_deref().unwrap_or("global")).map_err(|e| e.to_string())
}

#[tauri::command]
fn notes_save(
    window: Window,
    state: State<'_, AppState>,
    url_key: Option<String>,
    content: String,
) -> Result<Value, String> {
    if state.tabs.is_private_window(window.label()) {
        return Err("Notes are disabled in Private Den".to_string());
    }
    state.storage.save_note(url_key.as_deref().unwrap_or("global"), &content).map_err(|e| e.to_string())
}

#[tauri::command]
fn notes_get_all(state: State<'_, AppState>) -> Result<Value, String> {
    state.storage.get_all_notes().map_err(|e| e.to_string())
}

#[tauri::command]
fn env_find(dir: Option<String>) -> Result<Value, String> {
    env_reader::find_env_files(dir.as_deref()).map_err(|e| e.to_string())
}

#[tauri::command]
fn env_read(file_path: String) -> Result<Value, String> {
    env_reader::read_env_file(&file_path).map_err(|e| e.to_string())
}

#[tauri::command]
async fn http_send(payload: Value) -> Value {
    match http_client::send_request(&payload).await {
        Ok(res) => res,
        Err(err) => serde_json::json!({ "success": false, "error": err.to_string(), "duration": 0 }),
    }
}

#[tauri::command]
fn vault_list(state: State<'_, AppState>, query: Option<String>) -> Result<Value, String> {
    vault::list(&state.storage, query.as_deref()).map_err(|e| e.to_string())
}

#[tauri::command]
fn vault_for_domain(state: State<'_, AppState>, domain: String) -> Result<Value, String> {
    vault::for_domain(&state.storage, &domain).map_err(|e| e.to_string())
}

#[tauri::command]
fn vault_save(state: State<'_, AppState>, payload: Value) -> Result<Value, String> {
    vault::save(&state.storage, &payload).map_err(|e| e.to_string())
}

#[tauri::command]
fn vault_update(state: State<'_, AppState>, payload: Value) -> Result<Value, String> {
    vault::update(&state.storage, &payload).map_err(|e| e.to_string())
}

#[tauri::command]
fn vault_delete(state: State<'_, AppState>, id: String) -> Result<Value, String> {
    vault::delete(&state.storage, &id).map_err(|e| e.to_string())
}

#[tauri::command]
fn vault_clear(state: State<'_, AppState>) -> Result<Value, String> {
    vault::clear(&state.storage).map_err(|e| e.to_string())
}

#[tauri::command]
fn vault_generate(options: Option<Value>) -> Value {
    vault::generate_password(&options.unwrap_or(Value::Null))
}

#[tauri::command]
fn vault_audit(state: State<'_, AppState>) -> Result<Value, String> {
    vault::audit(&state.storage).map_err(|e| e.to_string())
}

#[tauri::command]
fn vault_export(state: State<'_, AppState>) -> Result<Value, String> {
    vault::export_json(&state.storage).map_err(|e| e.to_string())
}

#[tauri::command]
fn vault_import(state: State<'_, AppState>, payload: Value) -> Result<Value, String> {
    vault::import_json(&state.storage, &payload).map_err(|e| e.to_string())
}

#[tauri::command]
fn totp_setup(state: State<'_, AppState>, account: Option<String>) -> Result<Value, String> {
    totp::setup_totp(&state.storage, account.as_deref()).map_err(|e| e.to_string())
}

#[tauri::command]
fn totp_verify(state: State<'_, AppState>, code: String, account: Option<String>) -> Result<Value, String> {
    totp::verify_totp(&state.storage, &code, account.as_deref()).map_err(|e| e.to_string())
}

#[tauri::command]
fn downloads_list(state: State<'_, AppState>) -> Value {
    serde_json::to_value(state.downloads.list()).unwrap_or(Value::Array(vec![]))
}

#[tauri::command]
fn downloads_start(
    window: Window,
    app: AppHandle,
    state: State<'_, AppState>,
    payload: Value,
) -> Result<Value, String> {
    if state.tabs.is_private_window(window.label()) {
        return Err("Persistent downloads are disabled in Private Den".to_string());
    }
    state
        .downloads
        .start(app, window.label().to_string(), &payload)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn downloads_remove(state: State<'_, AppState>, id: String) -> Value {
    serde_json::to_value(state.downloads.remove(&id)).unwrap_or(Value::Array(vec![]))
}

#[tauri::command]
fn downloads_clear(state: State<'_, AppState>) -> Value {
    serde_json::to_value(state.downloads.clear()).unwrap_or(Value::Array(vec![]))
}

#[tauri::command]
async fn updater_check(app: AppHandle, state: State<'_, AppState>) -> Result<Value, String> {
    Ok(state.updater.check(&app).await)
}

#[tauri::command]
async fn updater_download(app: AppHandle, state: State<'_, AppState>, asset_url: Option<String>) -> Result<Value, String> {
    state.updater.download(&app, state.storage.data_dir(), asset_url).await
}

#[tauri::command]
fn updater_cancel(app: AppHandle, state: State<'_, AppState>) -> Value {
    state.updater.cancel(&app)
}

#[tauri::command]
fn updater_install(app: AppHandle, state: State<'_, AppState>) -> Result<Value, String> {
    state.updater.install(&app)
}

#[tauri::command]
fn updater_get_state(state: State<'_, AppState>) -> Value {
    state.updater.get_state()
}

fn configure_webview2_env(storage: &Storage, relay_port: u16) {
    let settings = storage.get_settings().unwrap_or(Value::Null);
    let mut flags = vec![
        "--disable-features=BackForwardCache,msEdgeEnableNurturingFramework,msEdgeSidebarV2,msUndersideButton".to_string(),
        format!("--proxy-server=http://127.0.0.1:{}", relay_port),
        "--proxy-bypass-list=<local>;tauri.localhost;*.localhost;localhost;127.0.0.1;[::1];*.local;192.168.*;10.*;172.16.*".to_string(),
    ];
    let low_ram = settings
        .get("lowRamMode")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    if low_ram {
        flags.push("--js-flags=--max-old-space-size=512".to_string());
        flags.push("--disk-cache-size=52428800".to_string());
    }
    let hw_accel = settings
        .get("hardwareAcceleration")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    if !hw_accel {
        flags.push("--disable-gpu".to_string());
    }
    let joined = flags.join(" ");
    tabs::debug_log(&format!("WEBVIEW2_ARGS={}", joined));
    std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", joined);
}

fn main() {
    let storage = Storage::open_default().expect("Failed opening NeXusWeb V11 SQLite storage");
    let initial_upstream = proxy::initial_upstream_from_storage(&storage);
    let proxy_relay = ProxyRelay::bind(initial_upstream).expect("Failed binding NeXusWeb local proxy relay");
    configure_webview2_env(&storage, proxy_relay.port());

    let app_state = AppState {
        tabs: TabManager::new(storage.clone()),
        storage,
        terminals: TerminalManager::new(),
        downloads: DownloadManager::default(),
        proxy_relay,
        updater: updater::UpdaterState::default(),
        mem: Arc::new(Mutex::new(MemTracker::new())),
        priv_counter: Arc::new(AtomicU32::new(0)),
    };
    let setup_state = app_state.clone();

    tauri::Builder::default()
        .manage(app_state)
        .setup(move |app| {
            setup_state.proxy_relay.spawn_accept_loop();
            let main_win = WindowBuilder::new(app, "main")
                .title("NeXusWeb V11")
                .decorations(false)
                .inner_size(1280.0, 820.0)
                .min_inner_size(640.0, 480.0)
                .center()
                .build()?;

            let shell_builder = WebviewBuilder::new("shell", WebviewUrl::App("index.html".into()))
                .data_directory(setup_state.storage.data_dir().join("WebViewData"));

            main_win.add_child(
                shell_builder,
                LogicalPosition::new(0.0, 0.0),
                LogicalSize::new(1280.0, 820.0),
            )?;

            let handle_for_resize = app.handle().clone();
            let tabs_for_resize = setup_state.tabs.clone();
            main_win.on_window_event(move |event| {
                if matches!(event, WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. }) {
                    tabs_for_resize.sync_bounds(&handle_for_resize, "main");
                }
            });

            let init_url = std::env::args()
                .nth(1)
                .filter(|a| a.starts_with("http://") || a.starts_with("https://") || a.starts_with("file://"))
                .unwrap_or_else(|| "nexusweb://home".to_string());
            let tabs_init = setup_state.tabs.clone();
            let handle_init = app.handle().clone();
            tabs::debug_log(&format!("setup starting init_url={}", init_url));
            let _ = tabs_init.create_tab(&handle_init, "main", &init_url);

            if tabs::is_home_url(&init_url) {
                schedule_deferred_trim(handle_init, setup_state.clone());
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            tab_create,
            tab_close,
            tab_switch,
            tab_reopen,
            tab_list,
            tab_active,
            tab_navigate,
            debug_js_log,
            tab_go_back,
            tab_go_forward,
            tab_reload,
            tab_zoom_set,
            tab_devtools,
            tab_pin,
            layout_set_bookmarks,
            layout_set_statusbar,
            layout_set_terminal,
            layout_set_drawer,
            layout_set_drawer_width,
            layout_set_reader,
            layout_set_menu,
            layout_set_overlay,
            split_toggle,
            split_set_tab,
            split_set_ratio,
            split_get_state,
            win_minimize,
            win_toggle_maximize,
            win_close,
            win_start_drag,
            win_is_private,
            win_open_private_den,
            win_wipe_and_exit,
            mode_get,
            mode_set,
            proxy_get_config,
            proxy_set_mode,
            proxy_set_custom,
            proxy_probe_nodes,
            proxy_check_ip,
            settings_get,
            settings_update,
            settings_reset,
            bookmarks_list,
            bookmarks_add,
            bookmarks_remove,
            bookmarks_check,
            history_list,
            history_clear,
            history_delete,
            ports_scan,
            ports_list,
            ports_kill,
            memory_stats,
            memory_clean,
            terminal_create,
            terminal_write,
            terminal_resize,
            terminal_destroy,
            notes_get,
            notes_save,
            notes_get_all,
            env_find,
            env_read,
            http_send,
            vault_list,
            vault_for_domain,
            vault_save,
            vault_update,
            vault_delete,
            vault_clear,
            vault_generate,
            vault_audit,
            vault_export,
            vault_import,
            totp_setup,
            totp_verify,
            downloads_list,
            downloads_start,
            downloads_remove,
            downloads_clear,
            updater_check,
            updater_download,
            updater_cancel,
            updater_install,
            updater_get_state,
        ])
        .run(tauri::generate_context!())
        .expect("error while running NeXusWeb V11 Tauri");
}
