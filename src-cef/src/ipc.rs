use serde_json::Value;

use crate::{
    env_reader, http_client, ports, proxy,
    state::{
        apply_settings_live, close_tab, create_browser_window, create_tab, emit_to_shell,
        extract_reader_article, is_private_win, kill_task_pid, list_task_manager_tasks,
        measure_memory_stats, navigate, perf_stats, post_ui, sleep_inactive_tabs, state,
        switch_tab, sync_bounds_ui, toggle_devtools_ui, window_action, with_active_browser_ui,
        TabMeta, MAIN_WIN_ID,
    },
    totp, vault,
};
use cef::{ImplBrowser, ImplBrowserHost};

fn arg_str<'a>(args: &'a Value, key: &str) -> Option<&'a str> {
    args.get(key).and_then(|v| v.as_str())
}

fn arg_u32(args: &Value, key: &str) -> Option<u32> {
    args.get(key).and_then(|v| v.as_u64()).map(|n| n as u32)
}

fn arg_f64(args: &Value, key: &str) -> Option<f64> {
    args.get(key).and_then(|v| v.as_f64())
}

fn arg_bool(args: &Value, key: &str) -> bool {
    args.get(key).and_then(|v| v.as_bool()).unwrap_or(false)
}

pub async fn dispatch(win_id: i64, cmd: String, args: Value) -> Result<Value, String> {
    let st = state();
    let is_priv = is_private_win(win_id);

    match cmd.as_str() {
        // ── Window Controls ──────────────────────────────────────────────────
        "win_minimize" => {
            window_action(win_id, "minimize");
            Ok(Value::Bool(true))
        }
        "win_toggle_maximize" => {
            window_action(win_id, "maximize");
            Ok(Value::Bool(true))
        }
        "win_close" => {
            window_action(win_id, "close");
            Ok(Value::Bool(true))
        }
        "win_start_drag" => {
            window_action(win_id, "drag");
            Ok(Value::Bool(true))
        }
        "win_is_private" => Ok(Value::Bool(is_priv)),
        "win_open_private_den" => {
            let init_url = arg_str(&args, "url")
                .unwrap_or("nexusweb://home")
                .to_string();
            post_ui(move || {
                create_browser_window(true, init_url);
            });
            Ok(Value::Bool(true))
        }
        "win_wipe_and_exit" => {
            // RAM-only RequestContext is vaporized automatically when window closes!
            window_action(win_id, "close");
            Ok(Value::Bool(true))
        }

        // ── Tabs & Navigation ────────────────────────────────────────────────
        "tab_create" => {
            let url = arg_str(&args, "url").unwrap_or("nexusweb://home");
            let id = create_tab(win_id, url)?;
            Ok(serde_json::json!(id))
        }
        "tab_close" => {
            if let Some(tid) = arg_u32(&args, "tabId") {
                close_tab(win_id, tid);
            }
            Ok(Value::Null)
        }
        "tab_switch" => {
            if let Some(tid) = arg_u32(&args, "tabId") {
                switch_tab(win_id, tid);
            }
            Ok(Value::Null)
        }
        "tab_reopen" => {
            let last_url = st
                .inner
                .lock()
                .ok()
                .and_then(|mut g| g.windows.get_mut(&win_id).and_then(|w| w.closed_urls.pop()));
            if let Some(u) = last_url {
                let id = create_tab(win_id, &u)?;
                Ok(serde_json::json!(id))
            } else {
                Ok(Value::Null)
            }
        }
        "tab_list" => {
            let list: Vec<TabMeta> = st
                .inner
                .lock()
                .ok()
                .and_then(|g| {
                    let ctx = g.windows.get(&win_id)?;
                    Some(
                        ctx.order
                            .iter()
                            .filter_map(|id| g.tabs.get(id).cloned())
                            .collect(),
                    )
                })
                .unwrap_or_default();
            Ok(serde_json::to_value(list).unwrap_or(Value::Array(vec![])))
        }
        "tab_active" => {
            let aid = st
                .inner
                .lock()
                .ok()
                .and_then(|g| g.windows.get(&win_id).and_then(|w| w.active_tab_id));
            Ok(aid.map(|id| serde_json::json!(id)).unwrap_or(Value::Null))
        }
        "tab_navigate" => {
            let url = arg_str(&args, "url").unwrap_or("nexusweb://home");
            let tid = arg_u32(&args, "tabId");
            navigate(win_id, tid, url)?;
            Ok(Value::Null)
        }
        "tab_go_back" => {
            with_active_browser_ui(win_id, |b| b.go_back());
            Ok(Value::Null)
        }
        "tab_go_forward" => {
            with_active_browser_ui(win_id, |b| b.go_forward());
            Ok(Value::Null)
        }
        "tab_reload" => {
            with_active_browser_ui(win_id, |b| b.reload());
            Ok(Value::Null)
        }
        "tab_zoom_set" => {
            let factor = arg_f64(&args, "factor").unwrap_or(1.0).clamp(0.25, 3.0);
            let zoom_level = factor.ln() / 1.2_f64.ln();
            let tid = arg_u32(&args, "tabId");
            if let Ok(mut g) = st.inner.lock() {
                let target = tid.or_else(|| g.windows.get(&win_id).and_then(|w| w.active_tab_id));
                if let Some(id) = target {
                    if let Some(t) = g.tabs.get_mut(&id).filter(|t| t.win_id == win_id) {
                        t.zoom_factor = factor;
                    }
                    drop(g);
                    emit_to_shell(
                        win_id,
                        "nexus-zoom-changed",
                        serde_json::json!({ "tabId": id, "zoomFactor": factor }),
                    );
                }
            }
            with_active_browser_ui(win_id, move |b| {
                if let Some(h) = b.host() {
                    h.set_zoom_level(zoom_level);
                }
            });
            Ok(serde_json::json!(factor))
        }
        "tab_devtools" => {
            toggle_devtools_ui(win_id);
            Ok(Value::Null)
        }
        "tab_pin" => {
            let pinned = arg_bool(&args, "pinned");
            if let Some(tid) = arg_u32(&args, "tabId") {
                if let Ok(mut g) = st.inner.lock() {
                    if let Some(t) = g.tabs.get_mut(&tid).filter(|t| t.win_id == win_id) {
                        t.is_pinned = pinned;
                    }
                }
            }
            Ok(serde_json::json!({ "success": true, "pinned": pinned }))
        }
        "tab_find" => {
            let text = arg_str(&args, "text").unwrap_or("").to_string();
            let forward = args
                .get("opts")
                .and_then(|o| o.get("forward"))
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            let match_case = args
                .get("opts")
                .and_then(|o| o.get("matchCase"))
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let find_next = args
                .get("opts")
                .and_then(|o| o.get("findNext"))
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            with_active_browser_ui(win_id, move |b| {
                if let Some(h) = b.host() {
                    h.find(
                        Some(&cef::CefString::from(text.as_str())),
                        forward as i32,
                        match_case as i32,
                        find_next as i32,
                    );
                }
            });
            Ok(Value::Null)
        }
        "tab_find_stop" => {
            with_active_browser_ui(win_id, |b| {
                if let Some(h) = b.host() {
                    h.stop_finding(1);
                }
            });
            Ok(Value::Null)
        }

        // ── Layout & Split View ──────────────────────────────────────────────
        "layout_set_bookmarks" => {
            let open = arg_bool(&args, "open");
            update_layout(win_id, |l| l.bookmarks_open = open);
            Ok(Value::Bool(true))
        }
        "layout_set_statusbar" => {
            let open = arg_bool(&args, "open");
            update_layout(win_id, |l| l.status_bar_open = open);
            Ok(Value::Bool(true))
        }
        "layout_set_terminal" => {
            let open = arg_bool(&args, "open");
            let min = arg_bool(&args, "minimized");
            update_layout(win_id, |l| {
                l.terminal_open = open;
                l.terminal_minimized = min;
            });
            Ok(Value::Bool(true))
        }
        "layout_set_drawer" => {
            let drawer = arg_str(&args, "drawer").map(|s| s.to_string());
            update_layout(win_id, |l| {
                l.drawer_active = drawer.filter(|s| !s.is_empty());
            });
            Ok(Value::Bool(true))
        }
        "layout_set_drawer_width" => {
            let width = arg_f64(&args, "width").unwrap_or(0.0).max(0.0);
            update_layout(win_id, |l| l.drawer_width = width);
            Ok(Value::Bool(true))
        }
        "layout_set_reader" => {
            let active = arg_bool(&args, "active");
            update_layout(win_id, |l| l.reader_active = active);
            Ok(Value::Bool(true))
        }
        "layout_set_menu" => {
            let open = arg_bool(&args, "open");
            update_layout(win_id, |l| l.menu_open = open);
            Ok(Value::Bool(true))
        }
        "layout_set_overlay" => {
            let open = arg_bool(&args, "open");
            update_layout(win_id, |l| l.overlay_open = open);
            Ok(Value::Bool(true))
        }
        "split_toggle" => {
            let (enabled, split_id, ratio) = {
                let mut g = st.inner.lock().map_err(|_| "Lock")?;
                let ctx = g.windows.get_mut(&win_id).ok_or("Window missing")?;
                ctx.split_enabled = !ctx.split_enabled;
                if ctx.split_enabled && ctx.split_tab_id.is_none() {
                    let active = ctx.active_tab_id;
                    ctx.split_tab_id = ctx.order.iter().copied().find(|id| Some(*id) != active);
                }
                (ctx.split_enabled, ctx.split_tab_id, ctx.split_ratio)
            };
            emit_to_shell(
                win_id,
                "nexus-split-changed",
                serde_json::json!({ "enabled": enabled, "splitTabId": split_id, "splitRatio": ratio }),
            );
            post_ui(move || sync_bounds_ui(win_id));
            Ok(Value::Bool(enabled))
        }
        "split_set_tab" => {
            if let Some(tid) = arg_u32(&args, "tabId") {
                let (enabled, ratio) = {
                    let mut g = st.inner.lock().map_err(|_| "Lock")?;
                    if g.tabs.get(&tid).map(|t| t.win_id) != Some(win_id) {
                        return Ok(Value::Null);
                    }
                    let ctx = g.windows.get_mut(&win_id).ok_or("Window missing")?;
                    ctx.split_tab_id = Some(tid);
                    (ctx.split_enabled, ctx.split_ratio)
                };
                emit_to_shell(
                    win_id,
                    "nexus-split-changed",
                    serde_json::json!({ "enabled": enabled, "splitTabId": tid, "splitRatio": ratio }),
                );
                post_ui(move || sync_bounds_ui(win_id));
            }
            Ok(Value::Null)
        }
        "split_set_ratio" => {
            let ratio = arg_f64(&args, "ratio").unwrap_or(0.5).clamp(0.2, 0.8);
            if let Ok(mut g) = st.inner.lock() {
                if let Some(ctx) = g.windows.get_mut(&win_id) {
                    ctx.split_ratio = ratio;
                }
            }
            post_ui(move || sync_bounds_ui(win_id));
            Ok(serde_json::json!(ratio))
        }
        "split_get_state" => {
            let res = st
                .inner
                .lock()
                .ok()
                .and_then(|g| {
                    let ctx = g.windows.get(&win_id)?;
                    Some(serde_json::json!({
                        "enabled": ctx.split_enabled,
                        "splitTabId": ctx.split_tab_id,
                        "activeTabId": ctx.active_tab_id,
                        "splitRatio": ctx.split_ratio,
                    }))
                })
                .unwrap_or_else(|| serde_json::json!({ "enabled": false, "splitTabId": null, "splitRatio": 0.5 }));
            Ok(res)
        }

        // ── Per-Window Modes ─────────────────────────────────────────────────
        "mode_get" => {
            let mode = st
                .inner
                .lock()
                .ok()
                .and_then(|g| g.windows.get(&win_id).map(|w| w.mode.clone()))
                .unwrap_or_else(|| "normal".to_string());
            Ok(serde_json::json!(mode))
        }
        "mode_set" => {
            let clean = match arg_str(&args, "mode").unwrap_or("normal") {
                "strict" => "strict",
                "lan" => "lan",
                "dev" => "dev",
                _ => "normal",
            };
            if let Ok(mut g) = st.inner.lock() {
                if let Some(ctx) = g.windows.get_mut(&win_id) {
                    ctx.mode = clean.to_string();
                }
            }
            emit_to_shell(win_id, "nexus-mode-changed", serde_json::json!(clean));
            Ok(serde_json::json!({ "success": true, "mode": clean }))
        }

        // ── Zero-Restart Local Proxy Relay ───────────────────────────────────
        "proxy_get_config" => Ok(proxy::get_config(&st.storage, &st.proxy_relay)),
        "proxy_set_mode" => {
            let region = arg_str(&args, "region").unwrap_or("direct");
            proxy::set_region(&st.storage, &st.proxy_relay, region)
        }
        "proxy_set_custom" => {
            let url = arg_str(&args, "proxyUrl").unwrap_or("");
            proxy::set_custom_proxy(&st.storage, &st.proxy_relay, url)
        }
        "proxy_probe_nodes" => Ok(proxy::probe_nodes(&st.proxy_relay).await),
        "proxy_check_ip" => Ok(proxy::check_ip(&st.storage, &st.proxy_relay).await),

        // ── Settings (Blocked from Private Den) ──────────────────────────────
        "settings_get" => st.storage.get_settings().map_err(|e| e.to_string()),
        "settings_update" => {
            if is_priv {
                return Err("Settings cannot be modified from Private Den".to_string());
            }
            let patch = args.get("patch").cloned().unwrap_or(Value::Object(Default::default()));
            let updated = st.storage.update_settings(&patch).map_err(|e| e.to_string())?;
            apply_settings_live(&updated);
            emit_to_shell(MAIN_WIN_ID, "nexus-settings-changed", updated.clone());
            Ok(updated)
        }
        "settings_reset" => {
            if is_priv {
                return Err("Settings cannot be reset from Private Den".to_string());
            }
            let reset = st.storage.reset_settings().map_err(|e| e.to_string())?;
            apply_settings_live(&reset);
            emit_to_shell(MAIN_WIN_ID, "nexus-settings-changed", reset.clone());
            Ok(reset)
        }
        "settings_save_wallpaper" => {
            if is_priv {
                return Err("Wallpaper cannot be changed from Private Den".to_string());
            }
            let filename = arg_str(&args, "filename").unwrap_or("wallpaper.png");
            let b64 = arg_str(&args, "dataBase64").unwrap_or("");
            if b64.is_empty() {
                return Err("Empty image data".to_string());
            }
            let ext = std::path::Path::new(filename)
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_else(|| "png".to_string());
            let clean_ext = match ext.as_str() {
                "png" | "jpg" | "jpeg" | "gif" | "webp" | "avif" | "svg" | "bmp" => ext.as_str(),
                _ => return Err("Unsupported image format. Use PNG, JPG, GIF, WEBP, AVIF, or SVG.".to_string()),
            };
            let bytes = data_encoding::BASE64
                .decode(b64.as_bytes())
                .map_err(|_| "Invalid base64 image data".to_string())?;
            if bytes.len() > 25 * 1024 * 1024 {
                return Err("Wallpaper file exceeds 25 MB limit.".to_string());
            }
            let wp_dir = crate::app_data_dir().join("wallpapers");
            std::fs::create_dir_all(&wp_dir).map_err(|e| e.to_string())?;
            let out_name = format!("custom.{clean_ext}");
            std::fs::write(wp_dir.join(&out_name), &bytes).map_err(|e| e.to_string())?;
            let ts = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0);
            let file_url = format!("nexusui://app/__wallpaper/{out_name}?t={ts}");
            Ok(serde_json::json!({ "success": true, "fileUrl": file_url }))
        }

        // ── Bookmarks & History (Disabled in Private Den) ────────────────────
        "bookmarks_list" => {
            if is_priv {
                return Ok(Value::Array(vec![]));
            }
            st.storage.list_bookmarks().map_err(|e| e.to_string())
        }
        "bookmarks_add" => {
            if is_priv {
                return Err("Bookmarks are disabled in Private Den".to_string());
            }
            let url = arg_str(&args, "url").unwrap_or("");
            let title = arg_str(&args, "title").unwrap_or(url);
            let favicon = arg_str(&args, "favicon");
            st.storage.add_bookmark(url, title, favicon).map_err(|e| e.to_string())
        }
        "bookmarks_remove" => {
            if is_priv {
                return Err("Bookmarks are disabled in Private Den".to_string());
            }
            let id = arg_str(&args, "id").unwrap_or("");
            st.storage.remove_bookmark(id).map_err(|e| e.to_string())
        }
        "bookmarks_check" => {
            if is_priv {
                return Ok(Value::Bool(false));
            }
            let url = arg_str(&args, "url").unwrap_or("");
            Ok(Value::Bool(st.storage.is_bookmarked(url).unwrap_or(false)))
        }
        "history_list" => {
            if is_priv {
                return Ok(Value::Array(vec![]));
            }
            st.storage.list_history().map_err(|e| e.to_string())
        }
        "history_clear" => {
            if is_priv {
                return Err("History cannot be modified from Private Den".to_string());
            }
            st.storage.clear_history().map_err(|e| e.to_string())
        }
        "history_delete" => {
            if is_priv {
                return Err("History cannot be modified from Private Den".to_string());
            }
            let id = arg_str(&args, "id").unwrap_or("");
            st.storage.delete_history_item(id).map_err(|e| e.to_string())
        }

        // ── Ports & Memory ───────────────────────────────────────────────────
        "ports_scan" => Ok(ports::scan_dev_ports().await),
        "ports_list" => Ok(ports::list_detailed_ports()),
        "ports_kill" => {
            let pid = arg_u32(&args, "pid").unwrap_or(0);
            ports::kill_pid(pid).map_err(|e| e.to_string())
        }
        "memory_stats" => Ok(measure_memory_stats()),
        "memory_clean" => {
            let before = measure_memory_stats()["appUsageMB"].as_u64().unwrap_or(0);
            Ok(serde_json::json!({
                "success": true,
                "beforeMB": before,
                "currentAppMB": before,
                "freedMB": 0,
            }))
        }

        // ── Terminal (PTY) ───────────────────────────────────────────────────
        "terminal_create" => {
            let id = arg_str(&args, "id").unwrap_or("term-1");
            let cols = arg_u32(&args, "cols").unwrap_or(80) as u16;
            let rows = arg_u32(&args, "rows").unwrap_or(24) as u16;
            st.terminals.create(win_id, id, cols, rows).map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        "terminal_write" => {
            let id = arg_str(&args, "id").unwrap_or("term-1");
            let data = arg_str(&args, "data").unwrap_or("");
            st.terminals.write(id, data).map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        "terminal_resize" => {
            let id = arg_str(&args, "id").unwrap_or("term-1");
            let cols = arg_u32(&args, "cols").unwrap_or(80) as u16;
            let rows = arg_u32(&args, "rows").unwrap_or(24) as u16;
            st.terminals.resize(id, cols, rows).map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        "terminal_destroy" => {
            let id = arg_str(&args, "id").unwrap_or("term-1");
            st.terminals.destroy(id).map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }

        // ── Notes / Env / HTTP / Vault / TOTP / Downloads ────────────────────
        "notes_get" => {
            let key = arg_str(&args, "urlKey").unwrap_or("global");
            st.storage.get_note(key).map_err(|e| e.to_string())
        }
        "notes_save" => {
            if is_priv {
                return Err("Notes are disabled in Private Den".to_string());
            }
            let key = arg_str(&args, "urlKey").unwrap_or("global");
            let content = arg_str(&args, "content").unwrap_or("");
            st.storage.save_note(key, content).map_err(|e| e.to_string())
        }
        "notes_get_all" => st.storage.get_all_notes().map_err(|e| e.to_string()),
        "env_find" => env_reader::find_env_files(arg_str(&args, "dir")).map_err(|e| e.to_string()),
        "env_read" => {
            let p = arg_str(&args, "filePath").unwrap_or("");
            env_reader::read_env_file(p).map_err(|e| e.to_string())
        }
        "http_send" => {
            let payload = args.get("payload").cloned().unwrap_or(Value::Null);
            match http_client::send_request(&payload).await {
                Ok(res) => Ok(res),
                Err(err) => Ok(serde_json::json!({ "success": false, "error": err.to_string(), "duration": 0 })),
            }
        }
        "vault_list" => vault::list(&st.storage, arg_str(&args, "query")).map_err(|e| e.to_string()),
        "vault_for_domain" => vault::for_domain(&st.storage, arg_str(&args, "domain").unwrap_or("")).map_err(|e| e.to_string()),
        "vault_save" => {
            if is_priv {
                return Err("Vault cannot be modified from Private Den".to_string());
            }
            vault::save(&st.storage, args.get("payload").unwrap_or(&Value::Null)).map_err(|e| e.to_string())
        }
        "vault_update" => {
            if is_priv {
                return Err("Vault cannot be modified from Private Den".to_string());
            }
            vault::update(&st.storage, args.get("payload").unwrap_or(&Value::Null)).map_err(|e| e.to_string())
        }
        "vault_delete" => {
            if is_priv {
                return Err("Vault cannot be modified from Private Den".to_string());
            }
            vault::delete(&st.storage, arg_str(&args, "id").unwrap_or("")).map_err(|e| e.to_string())
        }
        "vault_clear" => {
            if is_priv {
                return Err("Vault cannot be modified from Private Den".to_string());
            }
            vault::clear(&st.storage).map_err(|e| e.to_string())
        }
        "vault_generate" => Ok(vault::generate_password(args.get("options").unwrap_or(&Value::Null))),
        "vault_audit" => vault::audit(&st.storage).map_err(|e| e.to_string()),
        "vault_export" => vault::export_json(&st.storage).map_err(|e| e.to_string()),
        "vault_import" => vault::import_json(&st.storage, args.get("payload").unwrap_or(&Value::Null)).map_err(|e| e.to_string()),
        "totp_setup" => totp::setup_totp(&st.storage, arg_str(&args, "account")).map_err(|e| e.to_string()),
        "totp_verify" => totp::verify_totp(
            &st.storage,
            arg_str(&args, "code").unwrap_or(""),
            arg_str(&args, "account"),
        )
        .map_err(|e| e.to_string()),
        "downloads_list" => Ok(serde_json::to_value(st.downloads.list()).unwrap_or(Value::Array(vec![]))),
        "downloads_start" => {
            if is_priv {
                return Err("Persistent downloads are disabled in Private Den".to_string());
            }
            let payload = args.get("payload").cloned().unwrap_or(Value::Null);
            st.downloads
                .start(st.rt.handle(), win_id, &payload)
                .map_err(|e| e.to_string())
        }
        "downloads_remove" => {
            let id = arg_str(&args, "id").unwrap_or("");
            Ok(serde_json::to_value(st.downloads.remove(id)).unwrap_or(Value::Array(vec![])))
        }
        "downloads_clear" => Ok(serde_json::to_value(st.downloads.clear()).unwrap_or(Value::Array(vec![]))),

        // ── Phase 3: AdBlock & Privacy Stats ─────────────────────────────────
        "adblock_get_stats" | "privacy_get_stats" => Ok(st.adblock.get_stats()),
        "adblock_clear_stats" => Ok(st.adblock.clear_stats()),

        // ── Phase 4: Native Extensions & BYO WireGuard ───────────────────────
        "extensions_list" => Ok(st.extensions.list()),
        "extensions_install_store" => {
            if is_priv {
                return Err("Extensions cannot be installed from Private Den".to_string());
            }
            let input = arg_str(&args, "input").unwrap_or("");
            st.extensions.install_from_store(input).await.map_err(|e| e.to_string())
        }
        "extensions_install_folder" => {
            if is_priv {
                return Err("Extensions cannot be installed from Private Den".to_string());
            }
            let folder = arg_str(&args, "folder").unwrap_or("");
            st.extensions.install_from_folder(folder).map_err(|e| e.to_string())
        }
        "extensions_toggle" => {
            if is_priv {
                return Err("Extensions cannot be modified from Private Den".to_string());
            }
            let id = arg_str(&args, "id").unwrap_or("");
            let enabled = arg_bool(&args, "enabled");
            st.extensions.toggle(id, enabled).map_err(|e| e.to_string())
        }
        "extensions_remove" => {
            if is_priv {
                return Err("Extensions cannot be removed from Private Den".to_string());
            }
            let id = arg_str(&args, "id").unwrap_or("");
            st.extensions.remove(id).map_err(|e| e.to_string())
        }
        "extensions_open_popup" => {
            let id = arg_str(&args, "id").unwrap_or("");
            if !st.loaded_ext_ids.contains(id) {
                return Ok(serde_json::json!({
                    "success": false,
                    "error": "Restart NeXusWeb V11.5 to load newly installed extensions into the CEF runtime."
                }));
            }
            let ui_url = st.extensions.resolve_ui_url(id).map_err(|e| e.to_string())?;
            create_tab(win_id, &ui_url)?;
            Ok(serde_json::json!({ "success": true, "url": ui_url }))
        }
        "extensions_scripts_get" => {
            let s = st.storage.get_settings().unwrap_or(Value::Null);
            Ok(s.get("customUserscripts").cloned().unwrap_or(Value::Array(vec![])))
        }
        "extensions_scripts_save" => {
            if is_priv {
                return Err("Userscripts cannot be modified in Private Den".to_string());
            }
            let list = args.get("list").cloned().unwrap_or(Value::Array(vec![]));
            let _ = st.storage.update_settings(&serde_json::json!({ "customUserscripts": list }));
            Ok(list)
        }
        "wireguard_status" => Ok(st.wireguard.status()),
        "wireguard_import" => {
            if is_priv {
                return Err("WireGuard profiles cannot be modified from Private Den".to_string());
            }
            let name = arg_str(&args, "name").unwrap_or("Tunnel");
            let content = arg_str(&args, "content").unwrap_or("");
            st.wireguard.import_config(name, content).map_err(|e| e.to_string())
        }
        "wireguard_remove" => {
            if is_priv {
                return Err("WireGuard profiles cannot be modified from Private Den".to_string());
            }
            let id = arg_str(&args, "id").unwrap_or("");
            st.wireguard.remove_config(id).map_err(|e| e.to_string())
        }
        "wireguard_activate" => {
            let id = arg_str(&args, "id").unwrap_or("");
            st.wireguard.activate(id).map_err(|e| e.to_string())
        }
        "wireguard_deactivate" => {
            let id = arg_str(&args, "id").unwrap_or("");
            st.wireguard.deactivate(id).map_err(|e| e.to_string())
        }

        // ── Phase 5: Task Manager, Tab Hibernation & Reader View ─────────────
        "tasks_list" => Ok(list_task_manager_tasks()),
        "tasks_kill" => Ok(kill_task_pid(arg_u32(&args, "pid").unwrap_or(0))),
        "perf_get_stats" => Ok(perf_stats(win_id)),
        "perf_sleep_inactive" => Ok(sleep_inactive_tabs(win_id)),
        "reader_extract" => Ok(extract_reader_article(win_id).await),

        other => Err(format!("Unknown IPC command: {other}")),
    }
}

fn update_layout<F: FnOnce(&mut crate::state::LayoutState)>(win_id: i64, f: F) {
    if let Ok(mut g) = state().inner.lock() {
        if let Some(ctx) = g.windows.get_mut(&win_id) {
            f(&mut ctx.layout);
        }
    }
    post_ui(move || sync_bounds_ui(win_id));
}
