use std::{
    cell::RefCell,
    collections::{HashMap, HashSet},
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, OnceLock,
    },
};

use cef::{
    browser_view_create, image_create, post_task, quit_message_loop,
    request_context_create_context, request_context_get_global_context, value_create,
    window_create_top_level, wrap_browser_view_delegate, wrap_client, wrap_display_handler,
    wrap_download_handler, wrap_life_span_handler, wrap_load_handler, wrap_request_handler,
    wrap_resource_request_handler, wrap_task, wrap_window_delegate, BeforeDownloadCallback,
    Browser, BrowserSettings, BrowserView, BrowserViewDelegate, Callback, CefString,
    ChromeToolbarType, Client, DictionaryValue, DisplayHandler, DockingMode, DownloadHandler,
    DownloadItem, DownloadItemCallback, Frame, ImplBeforeDownloadCallback, ImplBrowser,
    ImplBrowserHost, ImplBrowserView, ImplBrowserViewDelegate, ImplClient, ImplDisplayHandler,
    ImplDownloadHandler, ImplDownloadItem, ImplFrame, ImplImage, ImplLifeSpanHandler,
    ImplLoadHandler, ImplOverlayController, ImplPanel, ImplPanelDelegate, ImplPreferenceManager,
    ImplRequest, ImplRequestContext, ImplRequestHandler, ImplResourceRequestHandler, ImplTask,
    ImplValue, ImplView, ImplViewDelegate, ImplWindow, ImplWindowDelegate, LifeSpanHandler,
    LoadHandler, LogSeverity, OverlayController, PopupFeatures, Rect, Request, RequestContext,
    RequestContextSettings, RequestHandler, ResourceRequestHandler, ReturnValue, RuntimeStyle,
    Size, Task, ThreadId, View, Window, WindowDelegate, WindowInfo, WindowOpenDisposition,
    WrapBrowserViewDelegate, WrapClient, WrapDisplayHandler, WrapDownloadHandler,
    WrapLifeSpanHandler, WrapLoadHandler, WrapRequestHandler, WrapResourceRequestHandler,
    WrapTask, WrapWindowDelegate, rc::Rc as _,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sysinfo::{Pid, ProcessesToUpdate, System};

use crate::{
    adblock::{AdblockEngine, BlockDecision},
    downloader::DownloadManager,
    extensions::ExtensionManager,
    proxy_relay::ProxyRelay,
    scheme::{NexusUiSchemeFactory, UI_DOMAIN, UI_SCHEME},
    storage::Storage,
    terminal::TerminalManager,
    wireguard::WireGuardManager,
};

const APP_LOGO_PNG: &[u8] = include_bytes!("../../src/assets/logo.png");
pub const MAIN_WIN_ID: i64 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TabMeta {
    pub id: u32,
    #[serde(skip)]
    pub win_id: i64,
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
    pub has_browser: bool,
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

pub struct WindowCtx {
    pub is_private: bool,
    pub mode: String,
    pub order: Vec<u32>,
    pub closed_urls: Vec<String>,
    pub active_tab_id: Option<u32>,
    pub split_enabled: bool,
    pub split_tab_id: Option<u32>,
    pub split_ratio: f64,
    pub layout: LayoutState,
    pub shell_browser_id: Option<i32>,
}

pub struct StateInner {
    pub next_win_id: i64,
    pub next_tab_id: u32,
    pub windows: HashMap<i64, WindowCtx>,
    pub tabs: HashMap<u32, TabMeta>,
    pub shell_to_win: HashMap<i32, i64>,
    pub sleeping_tabs: HashSet<u32>,
}

pub struct AppState {
    pub inner: Mutex<StateInner>,
    pub storage: Storage,
    pub proxy_relay: ProxyRelay,
    pub downloads: DownloadManager,
    pub terminals: TerminalManager,
    pub adblock: AdblockEngine,
    pub extensions: ExtensionManager,
    pub loaded_ext_ids: HashSet<String>,
    pub wireguard: WireGuardManager,
    pub send_gpc: AtomicBool,
    pub send_dnt: AtomicBool,
    pub webrtc_policy: Mutex<String>,
    pub dist_dir: PathBuf,
    pub rt: tokio::runtime::Runtime,
}

static GLOBAL_STATE: OnceLock<Arc<AppState>> = OnceLock::new();

pub fn init_global_state(
    storage: Storage,
    proxy_relay: ProxyRelay,
    extensions: ExtensionManager,
    wireguard: WireGuardManager,
    rt: tokio::runtime::Runtime,
    dist_dir: PathBuf,
    loaded_ext_ids: HashSet<String>,
) {
    let adblock = AdblockEngine::new();
    let settings = storage.get_settings().unwrap_or(Value::Null);
    adblock.update_from_settings(&settings);
    let send_gpc = settings
        .get("sendGpcHeader")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let send_dnt = settings
        .get("sendDntHeader")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let webrtc_policy = settings
        .get("webrtcPolicy")
        .and_then(|v| v.as_str())
        .unwrap_or("default_public_interface_only")
        .to_string();

    let mut windows = HashMap::new();
    windows.insert(
        MAIN_WIN_ID,
        WindowCtx {
            is_private: false,
            mode: "normal".to_string(),
            order: Vec::new(),
            closed_urls: Vec::new(),
            active_tab_id: None,
            split_enabled: false,
            split_tab_id: None,
            split_ratio: 0.5,
            layout: LayoutState::default(),
            shell_browser_id: None,
        },
    );
    let _ = GLOBAL_STATE.set(Arc::new(AppState {
        inner: Mutex::new(StateInner {
            next_win_id: 2,
            next_tab_id: 1,
            windows,
            tabs: HashMap::new(),
            shell_to_win: HashMap::new(),
            sleeping_tabs: HashSet::new(),
        }),
        storage,
        proxy_relay,
        downloads: DownloadManager::default(),
        terminals: TerminalManager::new(),
        adblock,
        extensions,
        loaded_ext_ids,
        wireguard,
        send_gpc: AtomicBool::new(send_gpc),
        send_dnt: AtomicBool::new(send_dnt),
        webrtc_policy: Mutex::new(webrtc_policy),
        dist_dir,
        rt,
    }));
}

pub fn apply_settings_live(settings: &Value) {
    let st = state();
    st.adblock.update_from_settings(settings);
    if let Some(v) = settings.get("sendGpcHeader").and_then(|v| v.as_bool()) {
        st.send_gpc.store(v, Ordering::Relaxed);
    }
    if let Some(v) = settings.get("sendDntHeader").and_then(|v| v.as_bool()) {
        st.send_dnt.store(v, Ordering::Relaxed);
    }
    if let Some(pol) = settings.get("webrtcPolicy").and_then(|v| v.as_str()) {
        let clean = match pol {
            "disable_non_proxied_udp" => "disable_non_proxied_udp",
            "default_public_interface_only" => "default_public_interface_only",
            _ => "default",
        };
        if let Ok(mut g) = st.webrtc_policy.lock() {
            *g = clean.to_string();
        }
        let owned = clean.to_string();
        post_ui(move || apply_webrtc_policy_ui(&owned));
    }
}

pub fn apply_webrtc_policy_ui(policy: &str) {
    if let Some(ctx) = request_context_get_global_context() {
        if let Some(val) = value_create() {
            val.set_string(Some(&CefString::from(policy)));
            let mut val = val;
            let mut err = CefString::from("");
            let ok = ctx.set_preference(
                Some(&CefString::from("webrtc.ip_handling_policy")),
                Some(&mut val),
                Some(&mut err),
            );
            if ok == 0 {
                crate::log_line(&format!("[V11.5] webrtc.ip_handling_policy pref note: {err}"));
            }
        }
    }
}

pub fn state() -> &'static Arc<AppState> {
    GLOBAL_STATE.get().expect("AppState not initialized")
}

// ── UI-thread-only CEF Views handles ─────────────────────────────────────────
struct UiWindow {
    window: Window,
    shell_bv: BrowserView,
    tab_bvs: HashMap<u32, BrowserView>,
    tab_overlays: HashMap<u32, OverlayController>,
    // Overlays waiting for CEF BrowserHost::close_browser to finish before calling ov.destroy().
    closing_overlays: HashMap<i32, OverlayController>,
    // RAM-only RequestContext kept alive for Private Den windows.
    private_rc: Option<RequestContext>,
    last_max: bool,
}

thread_local! {
    static UI_WINDOWS: RefCell<HashMap<i64, UiWindow>> = RefCell::new(HashMap::new());
}

wrap_task! {
    struct ClosureTask {
        func: Arc<Mutex<Option<Box<dyn FnOnce() + Send>>>>,
    }

    impl Task {
        fn execute(&self) {
            if let Ok(mut slot) = self.func.lock() {
                if let Some(f) = slot.take() {
                    f();
                }
            }
        }
    }
}

pub fn post_ui<F: FnOnce() + Send + 'static>(f: F) {
    let mut task = ClosureTask::new(Arc::new(Mutex::new(Some(Box::new(f)))));
    post_task(ThreadId::UI, Some(&mut task));
}

pub fn is_home_url(url: &str) -> bool {
    let u = url.trim().to_ascii_lowercase();
    u.is_empty() || u == "nexusweb://home" || u == "about:blank" || u == "nexusweb://newtab"
}

fn is_fullscreen_drawer(drawer: &str) -> bool {
    matches!(
        drawer,
        "settings"
            | "about"
            | "passwords"
            | "api-workbench"
            | "apiWorkbench"
            | "help"
            | "shortcuts"
            | "task-manager"
            | "taskManager"
            | "sync"
            | "cast"
            | "webapp-install"
            | "webapp"
            | "theme"
            | "themes"
            | "performance"
            | "fileViewer"
            | "welcome"
            | "modesInfo"
    )
}

fn is_oauth_popup_url(raw_url: &str) -> bool {
    let Ok(parsed) = url::Url::parse(raw_url) else {
        return false;
    };
    let Some(host) = parsed.host_str() else {
        return false;
    };
    let h = host.to_ascii_lowercase();
    matches!(
        h.as_str(),
        "accounts.google.com"
            | "login.microsoftonline.com"
            | "login.live.com"
            | "appleid.apple.com"
            | "auth0.com"
    ) || (h == "github.com" && parsed.path().starts_with("/login"))
        || (h == "discord.com" && parsed.path().starts_with("/oauth2"))
        || h.ends_with(".auth0.com")
        || h.ends_with(".okta.com")
}

fn normalize_popup_url(raw_url: &str) -> Option<String> {
    let trimmed = raw_url.trim();
    if trimmed.is_empty() {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower == "chrome://newtab" || lower == "chrome://newtab/" || lower == "about:newtab" {
        return Some("nexusweb://home".to_string());
    }
    if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("file://")
        || lower.starts_with("chrome-extension://")
        || lower.starts_with("chrome://")
    {
        return Some(trimmed.to_string());
    }
    None
}

fn is_localhost_host(host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    h == "localhost" || h == "127.0.0.1" || h == "::1" || h == "[::1]" || h.ends_with(".localhost")
}

fn is_lan_host(host: &str) -> bool {
    if is_localhost_host(host) {
        return true;
    }
    let h = host.trim_matches(['[', ']']);
    if let Ok(ip) = h.parse::<std::net::IpAddr>() {
        return match ip {
            std::net::IpAddr::V4(v4) => v4.is_private() || v4.is_loopback() || v4.is_link_local(),
            std::net::IpAddr::V6(v6) => v6.is_loopback(),
        };
    }
    h.ends_with(".local")
}

pub fn check_mode_allowed(mode: &str, raw_url: &str) -> Result<(), String> {
    if mode == "normal" || mode == "dev" || is_home_url(raw_url) {
        return Ok(());
    }
    let lower = raw_url.to_ascii_lowercase();
    if lower.starts_with("nexusui://")
        || lower.starts_with("chrome://")
        || lower.starts_with("chrome-extension://")
        || lower.starts_with("data:")
        || lower.starts_with("blob:")
        || lower.starts_with("file://")
    {
        return Ok(());
    }
    let Ok(parsed) = url::Url::parse(raw_url) else {
        return Ok(());
    };
    let host = parsed.host_str().unwrap_or("");
    match mode {
        "strict" => {
            if is_localhost_host(host) {
                Ok(())
            } else {
                Err(format!(
                    "Blocked by STRICT Offline Mode: {host} (only localhost & local files allowed)"
                ))
            }
        }
        "lan" => {
            if is_lan_host(host) {
                Ok(())
            } else {
                Err(format!(
                    "Blocked by LAN Mode: {host} (only localhost & private LAN allowed)"
                ))
            }
        }
        _ => Ok(()),
    }
}

pub fn shell_win_id(browser_id: i32) -> Option<i64> {
    state()
        .inner
        .lock()
        .ok()
        .and_then(|g| g.shell_to_win.get(&browser_id).copied())
}

pub fn is_private_win(win_id: i64) -> bool {
    state()
        .inner
        .lock()
        .ok()
        .and_then(|g| g.windows.get(&win_id).map(|w| w.is_private))
        .unwrap_or(false)
}

pub fn emit_to_shell(win_id: i64, event_name: &str, payload: Value) {
    let ev_json = serde_json::to_string(event_name).unwrap_or_else(|_| "\"\"".to_string());
    let pay_json = serde_json::to_string(&payload).unwrap_or_else(|_| "null".to_string());
    let js = format!("window.__NEXUS_EMIT__ && window.__NEXUS_EMIT__({ev_json}, {pay_json});");
    post_ui(move || {
        UI_WINDOWS.with(|map| {
            if let Some(uw) = map.borrow().get(&win_id) {
                if let Some(browser) = uw.shell_bv.browser() {
                    if let Some(frame) = browser.main_frame() {
                        frame.execute_java_script(Some(&CefString::from(js.as_str())), None, 0);
                    }
                }
            }
        });
    });
}

// ── Shell Browser Client ─────────────────────────────────────────────────────
wrap_life_span_handler! {
    struct ShellLifeSpanHandler {
        win_id: i64,
    }

    impl LifeSpanHandler {
        fn on_after_created(&self, browser: Option<&mut Browser>) {
            if let Some(b) = browser {
                let bid = b.identifier();
                if let Ok(mut g) = state().inner.lock() {
                    g.shell_to_win.insert(bid, self.win_id);
                    if let Some(w) = g.windows.get_mut(&self.win_id) {
                        w.shell_browser_id = Some(bid);
                    }
                }
            }
        }

        fn on_before_close(&self, browser: Option<&mut Browser>) {
            if let Some(b) = browser {
                let bid = b.identifier();
                if let Ok(mut g) = state().inner.lock() {
                    g.shell_to_win.remove(&bid);
                }
            }
        }

        fn on_before_popup(
            &self,
            _browser: Option<&mut Browser>,
            _frame: Option<&mut Frame>,
            _popup_id: ::std::os::raw::c_int,
            target_url: Option<&CefString>,
            _target_frame_name: Option<&CefString>,
            _target_disposition: WindowOpenDisposition,
            _user_gesture: ::std::os::raw::c_int,
            _popup_features: Option<&PopupFeatures>,
            _window_info: Option<&mut WindowInfo>,
            _client: Option<&mut Option<Client>>,
            _settings: Option<&mut BrowserSettings>,
            _extra_info: Option<&mut Option<DictionaryValue>>,
            _no_javascript_access: Option<&mut ::std::os::raw::c_int>,
        ) -> ::std::os::raw::c_int {
            // Never allow links clicked in the React shell (e.g. Chrome Web Store) to spawn raw Chromium windows!
            if let Some(u) = target_url.and_then(|s| normalize_popup_url(&s.to_string())) {
                let wid = self.win_id;
                post_ui(move || {
                    let _ = create_tab(wid, &u);
                });
            }
            1
        }
    }
}

wrap_request_handler! {
    struct ShellRequestHandler {
        win_id: i64,
    }

    impl RequestHandler {
        fn on_before_browse(
            &self,
            _browser: Option<&mut Browser>,
            frame: Option<&mut Frame>,
            request: Option<&mut Request>,
            _user_gesture: ::std::os::raw::c_int,
            _is_redirect: ::std::os::raw::c_int,
        ) -> ::std::os::raw::c_int {
            if frame.is_some_and(|f| f.is_main() == 0) {
                return 0;
            }
            let Some(req) = request else { return 0 };
            let raw = CefString::from(&req.url()).to_string();
            let lower = raw.to_ascii_lowercase();
            // Shell frame must stay on nexusui://app/ — redirect any external link click into a NeXusWeb tab.
            if !lower.starts_with("nexusui://") && !lower.starts_with("about:blank") {
                if let Some(u) = normalize_popup_url(&raw) {
                    let wid = self.win_id;
                    post_ui(move || {
                        let _ = create_tab(wid, &u);
                    });
                }
                return 1;
            }
            0
        }

        fn on_open_urlfrom_tab(
            &self,
            _browser: Option<&mut Browser>,
            _frame: Option<&mut Frame>,
            target_url: Option<&CefString>,
            _target_disposition: WindowOpenDisposition,
            _user_gesture: ::std::os::raw::c_int,
        ) -> ::std::os::raw::c_int {
            if let Some(u) = target_url.and_then(|s| normalize_popup_url(&s.to_string())) {
                let wid = self.win_id;
                post_ui(move || {
                    let _ = create_tab(wid, &u);
                });
            }
            1
        }
    }
}

wrap_client! {
    struct ShellClient {
        win_id: i64,
    }

    impl Client {
        fn life_span_handler(&self) -> Option<LifeSpanHandler> {
            Some(ShellLifeSpanHandler::new(self.win_id))
        }
        fn request_handler(&self) -> Option<RequestHandler> {
            Some(ShellRequestHandler::new(self.win_id))
        }
    }
}

wrap_browser_view_delegate! {
    struct NoToolbarViewDelegate {}

    impl ViewDelegate {}

    impl BrowserViewDelegate {
        fn browser_runtime_style(&self) -> RuntimeStyle {
            // Multiple BrowserViews (shell + tabs + split view) require ALLOY style per CEF 158 Views rules.
            // Still runs on the full Chromium 158 Chrome-runtime engine (same Blink/V8/TLS/UA/MSE).
            RuntimeStyle::ALLOY
        }

        fn chrome_toolbar_type(&self, _bv: Option<&mut BrowserView>) -> ChromeToolbarType {
            ChromeToolbarType::NONE
        }

        fn on_popup_browser_view_created(
            &self,
            _bv: Option<&mut BrowserView>,
            _popup: Option<&mut BrowserView>,
            _is_devtools: ::std::os::raw::c_int,
        ) -> ::std::os::raw::c_int {
            // Allow native popup windows for OAuth (Google Sign-In) & DevTools.
            0
        }
    }
}

// ── Tab Browser Client ───────────────────────────────────────────────────────
wrap_resource_request_handler! {
    struct TabResourceRequestHandler {
        tab_id: u32,
    }

    impl ResourceRequestHandler {
        fn on_before_resource_load(
            &self,
            _browser: Option<&mut Browser>,
            frame: Option<&mut Frame>,
            request: Option<&mut Request>,
            _callback: Option<&mut Callback>,
        ) -> ReturnValue {
            let Some(req) = request else {
                return ReturnValue::CONTINUE;
            };
            let st = state();
            if st.send_gpc.load(Ordering::Relaxed) {
                req.set_header_by_name(
                    Some(&CefString::from("Sec-GPC")),
                    Some(&CefString::from("1")),
                    1,
                );
            }
            if st.send_dnt.load(Ordering::Relaxed) {
                req.set_header_by_name(
                    Some(&CefString::from("DNT")),
                    Some(&CefString::from("1")),
                    1,
                );
            }
            let url = CefString::from(&req.url()).to_string();
            let is_main = frame.is_some_and(|f| f.is_main() != 0);
            let page_host = st
                .inner
                .lock()
                .ok()
                .and_then(|g| g.tabs.get(&self.tab_id).map(|t| t.url.clone()))
                .and_then(|u| url::Url::parse(&u).ok().and_then(|p| p.host_str().map(str::to_string)))
                .unwrap_or_default();

            match st.adblock.evaluate(&url, &page_host, is_main) {
                BlockDecision::Allow => ReturnValue::CONTINUE,
                BlockDecision::BlockAd | BlockDecision::BlockTracker => ReturnValue::CANCEL,
                BlockDecision::UpgradeHttps(new_url) => {
                    req.set_url(Some(&CefString::from(new_url.as_str())));
                    ReturnValue::CONTINUE
                }
            }
        }
    }
}

wrap_download_handler! {
    struct TabDownloadHandler {
        win_id: i64,
        is_private: bool,
    }

    impl DownloadHandler {
        fn can_download(
            &self,
            _browser: Option<&mut Browser>,
            _url: Option<&CefString>,
            _request_method: Option<&CefString>,
        ) -> ::std::os::raw::c_int {
            if self.is_private {
                emit_to_shell(
                    self.win_id,
                    "nexus-nav-error",
                    serde_json::json!({ "message": "Downloads are blocked in Private Den to leave zero disk trace." }),
                );
                return 0;
            }
            1
        }

        fn on_before_download(
            &self,
            _browser: Option<&mut Browser>,
            _download_item: Option<&mut DownloadItem>,
            suggested_name: Option<&CefString>,
            callback: Option<&mut BeforeDownloadCallback>,
        ) -> ::std::os::raw::c_int {
            if self.is_private {
                return 0;
            }
            if let Some(cb) = callback {
                let name = suggested_name
                    .map(|s| s.to_string())
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| "download.bin".to_string());
                let path = dirs::download_dir()
                    .unwrap_or_else(std::env::temp_dir)
                    .join(name);
                cb.cont(Some(&CefString::from(path.to_string_lossy().as_ref())), 1);
                return 1;
            }
            0
        }

        fn on_download_updated(
            &self,
            _browser: Option<&mut Browser>,
            download_item: Option<&mut DownloadItem>,
            _callback: Option<&mut DownloadItemCallback>,
        ) {
            if self.is_private {
                return;
            }
            if let Some(item) = download_item {
                let full_path = CefString::from(&item.full_path()).to_string();
                let state_str = if item.is_complete() != 0 {
                    "completed"
                } else if item.is_canceled() != 0 {
                    "cancelled"
                } else {
                    "progressing"
                };
                emit_to_shell(
                    self.win_id,
                    "nexus-downloads-updated",
                    serde_json::json!([{
                        "id": format!("cef-{}", item.id()),
                        "filename": std::path::Path::new(&full_path).file_name().and_then(|n| n.to_str()).unwrap_or("download"),
                        "savePath": full_path,
                        "receivedBytes": item.received_bytes(),
                        "totalBytes": item.total_bytes(),
                        "state": state_str,
                        "url": CefString::from(&item.url()).to_string(),
                        "isPaused": false
                    }]),
                );
            }
        }
    }
}

wrap_request_handler! {
    struct TabRequestHandler {
        win_id: i64,
        tab_id: u32,
    }

    impl RequestHandler {
        fn on_before_browse(
            &self,
            _browser: Option<&mut Browser>,
            frame: Option<&mut Frame>,
            request: Option<&mut Request>,
            _user_gesture: ::std::os::raw::c_int,
            _is_redirect: ::std::os::raw::c_int,
        ) -> ::std::os::raw::c_int {
            if frame.is_some_and(|f| f.is_main() == 0) {
                return 0;
            }
            let Some(req) = request else { return 0 };
            let url = CefString::from(&req.url()).to_string();
            let lower = url.to_ascii_lowercase();
            if lower == "chrome://newtab" || lower == "chrome://newtab/" || lower == "about:newtab" {
                let wid = self.win_id;
                let tid = self.tab_id;
                post_ui(move || {
                    let _ = navigate(wid, Some(tid), "nexusweb://home");
                });
                return 1;
            }
            let mode = state()
                .inner
                .lock()
                .ok()
                .and_then(|g| g.windows.get(&self.win_id).map(|w| w.mode.clone()))
                .unwrap_or_else(|| "normal".to_string());
            if let Err(reason) = check_mode_allowed(&mode, &url) {
                emit_to_shell(
                    self.win_id,
                    "nexus-nav-error",
                    serde_json::json!({ "message": reason }),
                );
                return 1; // Cancel navigation
            }
            0
        }

        fn on_open_urlfrom_tab(
            &self,
            _browser: Option<&mut Browser>,
            _frame: Option<&mut Frame>,
            target_url: Option<&CefString>,
            target_disposition: WindowOpenDisposition,
            _user_gesture: ::std::os::raw::c_int,
        ) -> ::std::os::raw::c_int {
            if target_disposition == WindowOpenDisposition::CURRENT_TAB {
                return 0;
            }
            if let Some(u) = target_url.and_then(|s| normalize_popup_url(&s.to_string())) {
                let wid = self.win_id;
                post_ui(move || {
                    let _ = create_tab(wid, &u);
                });
                return 1;
            }
            0
        }

        fn resource_request_handler(
            &self,
            _browser: Option<&mut Browser>,
            _frame: Option<&mut Frame>,
            _request: Option<&mut Request>,
            _is_navigation: ::std::os::raw::c_int,
            _is_download: ::std::os::raw::c_int,
            _request_initiator: Option<&CefString>,
            _disable_default_handling: Option<&mut ::std::os::raw::c_int>,
        ) -> Option<ResourceRequestHandler> {
            Some(TabResourceRequestHandler::new(self.tab_id))
        }
    }
}

wrap_display_handler! {
    struct TabDisplayHandler {
        win_id: i64,
        tab_id: u32,
        is_private: bool,
    }

    impl DisplayHandler {
        fn on_title_change(&self, _browser: Option<&mut Browser>, title: Option<&CefString>) {
            let t = title.map(|s| s.to_string()).unwrap_or_default();
            let url_now = {
                let Ok(mut g) = state().inner.lock() else { return };
                if let Some(tab) = g.tabs.get_mut(&self.tab_id) {
                    tab.title = t.clone();
                    tab.url.clone()
                } else {
                    return;
                }
            };
            if !self.is_private && !is_home_url(&url_now) {
                let _ = state().storage.add_history(&url_now, &t);
            }
            emit_to_shell(
                self.win_id,
                "nexus-tab-updated",
                serde_json::json!({ "tabId": self.tab_id, "title": t }),
            );
        }

        fn on_address_change(
            &self,
            _browser: Option<&mut Browser>,
            frame: Option<&mut Frame>,
            url: Option<&CefString>,
        ) {
            if frame.is_some_and(|f| f.is_main() == 0) {
                return;
            }
            let u = url.map(|s| s.to_string()).unwrap_or_default();
            if let Ok(mut g) = state().inner.lock() {
                if let Some(tab) = g.tabs.get_mut(&self.tab_id) {
                    tab.url = u.clone();
                }
            }
            let bm = if self.is_private {
                false
            } else {
                state().storage.is_bookmarked(&u).unwrap_or(false)
            };
            emit_to_shell(
                self.win_id,
                "nexus-tab-updated",
                serde_json::json!({ "tabId": self.tab_id, "url": u, "bookmarked": bm }),
            );
        }

        fn on_console_message(
            &self,
            _browser: Option<&mut Browser>,
            _level: LogSeverity,
            message: Option<&CefString>,
            _source: Option<&CefString>,
            _line: ::std::os::raw::c_int,
        ) -> ::std::os::raw::c_int {
            if let Some(msg) = message {
                let s = msg.to_string();
                if s.contains("__NEXUS_YT_AD_SKIPPED__") {
                    state().adblock.record_yt_ad_skipped(1);
                    return 1;
                }
                if let Some(raw_url) = s.strip_prefix("__NEXUS_CWS_INSTALL__:") {
                    let target = raw_url.trim().to_string();
                    let wid = self.win_id;
                    if !self.is_private && !target.is_empty() {
                        state().rt.spawn(async move {
                            match state().extensions.install_from_store(&target).await {
                                Ok(val) => {
                                    let name = val
                                        .get("extension")
                                        .and_then(|e| e.get("name"))
                                        .and_then(|n| n.as_str())
                                        .unwrap_or("Extension");
                                    emit_to_shell(
                                        wid,
                                        "nexus-ext-installed",
                                        serde_json::json!({
                                            "success": true,
                                            "message": format!("Installed \"{name}\"! Restart NeXusWeb V11.5 to activate."),
                                        }),
                                    );
                                }
                                Err(e) => {
                                    emit_to_shell(
                                        wid,
                                        "nexus-nav-error",
                                        serde_json::json!({ "message": format!("Extension install failed: {e}") }),
                                    );
                                }
                            }
                        });
                    }
                    return 1;
                }
            }
            0
        }
    }
}

wrap_load_handler! {
    struct TabLoadHandler {
        win_id: i64,
        tab_id: u32,
        is_private: bool,
    }

    impl LoadHandler {
        fn on_loading_state_change(
            &self,
            browser: Option<&mut Browser>,
            is_loading: ::std::os::raw::c_int,
            can_go_back: ::std::os::raw::c_int,
            can_go_forward: ::std::os::raw::c_int,
        ) {
            let loading = is_loading != 0;
            let (url_now, title_now) = {
                let Ok(mut g) = state().inner.lock() else { return };
                if let Some(tab) = g.tabs.get_mut(&self.tab_id) {
                    if let Some(b) = browser {
                        if let Some(f) = b.main_frame() {
                            let u = CefString::from(&f.url()).to_string();
                            if !u.is_empty() {
                                tab.url = u;
                            }
                        }
                    }
                    tab.loading = loading;
                    (tab.url.clone(), tab.title.clone())
                } else {
                    return;
                }
            };
            if !self.is_private && !loading && !is_home_url(&url_now) {
                let _ = state().storage.add_history(&url_now, &title_now);
            }
            let bm = if self.is_private {
                false
            } else {
                state().storage.is_bookmarked(&url_now).unwrap_or(false)
            };
            emit_to_shell(
                self.win_id,
                "nexus-tab-loading",
                serde_json::json!({ "tabId": self.tab_id, "loading": loading }),
            );
            emit_to_shell(
                self.win_id,
                "nexus-tab-updated",
                serde_json::json!({
                    "tabId": self.tab_id,
                    "url": url_now,
                    "canGoBack": can_go_back != 0,
                    "canGoForward": can_go_forward != 0,
                    "bookmarked": bm,
                }),
            );
        }

        fn on_load_end(
            &self,
            _browser: Option<&mut Browser>,
            frame: Option<&mut Frame>,
            _http_status_code: ::std::os::raw::c_int,
        ) {
            let Some(f) = frame else { return };
            if f.is_main() == 0 {
                return;
            }
            let url_now = CefString::from(&f.url()).to_string();
            if let Some(script) = state().adblock.build_injection_script(&url_now) {
                f.execute_java_script(Some(&CefString::from(script.as_str())), None, 0);
            }
            let lower = url_now.to_ascii_lowercase();
            if lower.starts_with("https://chromewebstore.google.com/detail/")
                || lower.starts_with("https://chrome.google.com/webstore/detail/")
                || lower.starts_with("https://microsoftedge.microsoft.com/addons/detail/")
            {
                let cws_bridge = r#"(function(){
                  if (window.__nexusCwsHooked) return; window.__nexusCwsHooked = true;
                  document.addEventListener('click', function(ev) {
                    var btn = ev.target && ev.target.closest ? ev.target.closest('button, [role="button"]') : null;
                    if (!btn) return;
                    var txt = (btn.innerText || btn.getAttribute('aria-label') || '').trim().toLowerCase();
                    if (!txt || txt.includes('remove') || txt.includes('installed')) return;
                    if (txt.includes('add to chrome') || txt.includes('add to edge') || txt.includes('available on chrome') || txt === 'get') {
                      ev.preventDefault(); ev.stopPropagation();
                      console.log('__NEXUS_CWS_INSTALL__:' + location.href);
                    }
                  }, true);
                })();"#;
                f.execute_java_script(Some(&CefString::from(cws_bridge)), None, 0);
            }
        }
    }
}

wrap_life_span_handler! {
    struct TabLifeSpanHandler {
        win_id: i64,
    }

    impl LifeSpanHandler {
        fn on_before_popup(
            &self,
            _browser: Option<&mut Browser>,
            _frame: Option<&mut Frame>,
            _popup_id: ::std::os::raw::c_int,
            target_url: Option<&CefString>,
            _target_frame_name: Option<&CefString>,
            target_disposition: WindowOpenDisposition,
            _user_gesture: ::std::os::raw::c_int,
            _popup_features: Option<&PopupFeatures>,
            _window_info: Option<&mut WindowInfo>,
            _client: Option<&mut Option<Client>>,
            _settings: Option<&mut BrowserSettings>,
            _extra_info: Option<&mut Option<DictionaryValue>>,
            _no_javascript_access: Option<&mut ::std::os::raw::c_int>,
        ) -> ::std::os::raw::c_int {
            let raw = target_url.map(|s| s.to_string()).unwrap_or_default();
            // Keep OAuth sign-in popups native so window.opener callbacks succeed.
            if target_disposition == WindowOpenDisposition::NEW_POPUP && is_oauth_popup_url(&raw) {
                return 0;
            }
            // Route target="_blank", window.open, extension tabs & new-window links into NeXusWeb tabs
            // instead of letting CEF spawn raw unbranded Chromium windows.
            if let Some(u) = normalize_popup_url(&raw) {
                let wid = self.win_id;
                post_ui(move || {
                    let _ = create_tab(wid, &u);
                });
            }
            1
        }

        fn on_before_close(&self, browser: Option<&mut Browser>) {
            let Some(b) = browser else { return };
            let bid = b.identifier();
            let wid = self.win_id;
            let ov = UI_WINDOWS.with(|map| {
                let mut m = map.borrow_mut();
                m.get_mut(&wid)?.closing_overlays.remove(&bid)
            });
            if let Some(ov) = ov {
                ov.destroy();
            }
        }
    }
}

wrap_client! {
    struct TabClient {
        win_id: i64,
        tab_id: u32,
        is_private: bool,
    }

    impl Client {
        fn life_span_handler(&self) -> Option<LifeSpanHandler> {
            Some(TabLifeSpanHandler::new(self.win_id))
        }
        fn request_handler(&self) -> Option<RequestHandler> {
            Some(TabRequestHandler::new(self.win_id, self.tab_id))
        }
        fn display_handler(&self) -> Option<DisplayHandler> {
            Some(TabDisplayHandler::new(self.win_id, self.tab_id, self.is_private))
        }
        fn load_handler(&self) -> Option<LoadHandler> {
            Some(TabLoadHandler::new(self.win_id, self.tab_id, self.is_private))
        }
        fn download_handler(&self) -> Option<DownloadHandler> {
            Some(TabDownloadHandler::new(self.win_id, self.is_private))
        }
    }
}

// ── Top-Level Frameless Window Delegate ──────────────────────────────────────
wrap_window_delegate! {
    struct NexusWindowDelegate {
        win_id: i64,
        is_private: bool,
        shell_bv: RefCell<Option<BrowserView>>,
        private_rc: RefCell<Option<RequestContext>>,
    }

    impl ViewDelegate {}

    impl PanelDelegate {}

    impl WindowDelegate {
        fn on_window_created(&self, window: Option<&mut Window>) {
            let Some(window) = window else { return };
            let title = if self.is_private {
                "NeXusWeb V11.5 — Private Den (RAM-Only)"
            } else {
                "NeXusWeb V11.5"
            };
            window.set_title(Some(&CefString::from(title)));
            if let Some(mut img) = image_create() {
                if img.add_png(1.0, Some(APP_LOGO_PNG)) != 0 {
                    window.set_window_icon(Some(&mut img));
                    window.set_window_app_icon(Some(&mut img));
                }
            }

            // shell_bv uses CefWindow's FillLayout so it always spans 100% of the frameless window.
            // Tab BrowserViews are mounted via add_overlay_view(DockingMode::CUSTOM) so FillLayout
            // NEVER stretches them over the top toolbar or bottom status bar!
            let Some(shell_bv) = self.shell_bv.borrow_mut().take() else { return };
            let mut shell_view = View::from(&shell_bv);
            window.add_child_view(Some(&mut shell_view));

            let size = if self.is_private {
                Size { width: 1200, height: 780 }
            } else {
                Size { width: 1280, height: 820 }
            };
            window.center_window(Some(&size));

            let private_rc = self.private_rc.borrow_mut().take();
            UI_WINDOWS.with(|map| {
                map.borrow_mut().insert(
                    self.win_id,
                    UiWindow {
                        window: window.clone(),
                        shell_bv,
                        tab_bvs: HashMap::new(),
                        tab_overlays: HashMap::new(),
                        closing_overlays: HashMap::new(),
                        private_rc,
                        last_max: false,
                    },
                );
            });

            window.show();
            sync_bounds_ui(self.win_id);
        }

        fn on_window_bounds_changed(&self, window: Option<&mut Window>, _new_bounds: Option<&Rect>) {
            sync_bounds_ui(self.win_id);
            if let Some(w) = window {
                let is_max = w.is_maximized() != 0;
                let changed = UI_WINDOWS.with(|map| {
                    if let Some(uw) = map.borrow_mut().get_mut(&self.win_id) {
                        if uw.last_max != is_max {
                            uw.last_max = is_max;
                            return true;
                        }
                    }
                    false
                });
                if changed {
                    emit_to_shell(
                        self.win_id,
                        "nexus-window-state",
                        serde_json::json!({ "isMaximized": is_max }),
                    );
                }
            }
        }

        fn on_window_destroyed(&self, _window: Option<&mut Window>) {
            let remaining = UI_WINDOWS.with(|map| {
                map.borrow_mut().remove(&self.win_id);
                map.borrow().len()
            });
            if let Ok(mut g) = state().inner.lock() {
                if let Some(ctx) = g.windows.remove(&self.win_id) {
                    if let Some(bid) = ctx.shell_browser_id {
                        g.shell_to_win.remove(&bid);
                    }
                    for tid in ctx.order {
                        g.tabs.remove(&tid);
                    }
                }
            }
            if remaining == 0 {
                quit_message_loop();
            }
        }

        fn initial_bounds(&self, _window: Option<&mut Window>) -> Rect {
            if self.is_private {
                Rect { x: 100, y: 80, width: 1200, height: 780 }
            } else {
                Rect { x: 80, y: 60, width: 1280, height: 820 }
            }
        }

        fn is_frameless(&self, _window: Option<&mut Window>) -> ::std::os::raw::c_int { 1 }
        fn can_resize(&self, _window: Option<&mut Window>) -> ::std::os::raw::c_int { 1 }
        fn can_maximize(&self, _window: Option<&mut Window>) -> ::std::os::raw::c_int { 1 }
        fn can_minimize(&self, _window: Option<&mut Window>) -> ::std::os::raw::c_int { 1 }
        fn can_close(&self, _window: Option<&mut Window>) -> ::std::os::raw::c_int { 1 }
        fn window_runtime_style(&self) -> RuntimeStyle { RuntimeStyle::ALLOY }
    }
}

pub fn create_browser_window(is_private: bool, init_url: String) -> i64 {
    let win_id = if !is_private {
        MAIN_WIN_ID
    } else {
        let Ok(mut g) = state().inner.lock() else { return -1 };
        let id = g.next_win_id;
        g.next_win_id += 1;
        g.windows.insert(
            id,
            WindowCtx {
                is_private: true,
                mode: "normal".to_string(),
                order: Vec::new(),
                closed_urls: Vec::new(),
                active_tab_id: None,
                split_enabled: false,
                split_tab_id: None,
                split_ratio: 0.5,
                layout: LayoutState::default(),
                shell_browser_id: None,
            },
        );
        id
    };

    let mut private_rc = if is_private {
        // True RAM-only CEF RequestContext — zero cookies/cache/history written to disk!
        let rc_settings = RequestContextSettings {
            cache_path: CefString::from(""),
            persist_session_cookies: 0,
            ..Default::default()
        };
        let rc = request_context_create_context(Some(&rc_settings), None);
        if let Some(ref ctx) = rc {
            // Register nexusui:// scheme handler on the isolated context (global registration does NOT apply here!).
            let mut factory = NexusUiSchemeFactory::new(state().dist_dir.clone());
            ctx.register_scheme_handler_factory(
                Some(&CefString::from(UI_SCHEME)),
                Some(&CefString::from(UI_DOMAIN)),
                Some(&mut factory),
            );
            let webrtc_pol = state()
                .webrtc_policy
                .lock()
                .map(|g| g.clone())
                .unwrap_or_else(|_| "default_public_interface_only".to_string());
            if let Some(mut val) = value_create() {
                val.set_string(Some(&CefString::from(webrtc_pol.as_str())));
                let mut err = CefString::from("");
                let _ = ctx.set_preference(
                    Some(&CefString::from("webrtc.ip_handling_policy")),
                    Some(&mut val),
                    Some(&mut err),
                );
            }
        }
        rc
    } else {
        None
    };

    let shell_url = if is_private {
        "nexusui://app/index.html?private=1"
    } else {
        "nexusui://app/index.html"
    };
    let mut shell_client = ShellClient::new(win_id);
    let mut bv_delegate = NoToolbarViewDelegate::new();
    let Some(shell_bv) = browser_view_create(
        Some(&mut shell_client),
        Some(&CefString::from(shell_url)),
        Some(&BrowserSettings::default()),
        None,
        private_rc.as_mut(),
        Some(&mut bv_delegate),
    ) else {
        return -1;
    };

    let mut win_delegate = NexusWindowDelegate::new(
        win_id,
        is_private,
        RefCell::new(Some(shell_bv)),
        RefCell::new(private_rc),
    );
    let _win = window_create_top_level(Some(&mut win_delegate));

    let _ = create_tab(win_id, &init_url);
    win_id
}

pub fn sync_bounds_ui(win_id: i64) {
    let snapshot = {
        let Ok(g) = state().inner.lock() else { return };
        let Some(ctx) = g.windows.get(&win_id) else { return };
        let tabs: Vec<TabMeta> = ctx
            .order
            .iter()
            .filter_map(|id| g.tabs.get(id).cloned())
            .collect();
        (
            ctx.active_tab_id,
            ctx.split_enabled,
            ctx.split_tab_id,
            ctx.split_ratio,
            ctx.layout.clone(),
            tabs,
        )
    };
    let (active_id, split_enabled, split_id, split_ratio, layout, tabs) = snapshot;

    // Clone CEF handles before calling set_bounds/set_visible so re-entrant callbacks cannot panic.
    let ui_snap = UI_WINDOWS.with(|map| {
        let map_ref = map.borrow();
        let uw = map_ref.get(&win_id)?;
        let size = uw.window.size();
        let tab_handles: Vec<(u32, OverlayController)> = uw
            .tab_overlays
            .iter()
            .map(|(k, v)| (*k, v.clone()))
            .collect();
        Some((uw.window.is_minimized() != 0, size, tab_handles))
    });
    let Some((is_minimized, size, tab_handles)) = ui_snap else { return };
    if is_minimized || size.width < 10 || size.height < 10 {
        return;
    }

    let win_w = size.width.max(1);
    let win_h = size.height.max(1);

    let hide_all = layout.reader_active
        || layout.menu_open
        || layout.overlay_open
        || layout
            .drawer_active
            .as_deref()
            .map(is_fullscreen_drawer)
            .unwrap_or(false);

    let top = if layout.fullscreen {
        0
    } else {
        80 + if layout.bookmarks_open { 30 } else { 0 } + if split_enabled { 28 } else { 0 }
    };
    let bottom = if layout.fullscreen {
        0
    } else {
        (if layout.status_bar_open { 22 } else { 0 })
            + if layout.terminal_open && !layout.terminal_minimized { 260 } else { 0 }
    };
    let right = if layout.fullscreen {
        0
    } else if let Some(ref drawer) = layout.drawer_active {
        if layout.drawer_width > 0.0 {
            layout.drawer_width.round() as i32
        } else {
            match drawer.as_str() {
                "bookmarks" => 320,
                "menu" => 275,
                "quick-tools" => 360,
                _ => 380,
            }
        }
    } else {
        0
    };

    let avail_w = (win_w - right).max(0);
    let avail_h = (win_h - top - bottom).max(0);

    for tab in &tabs {
        let Some((_, ov)) = tab_handles.iter().find(|(id, _)| *id == tab.id) else { continue };
        let is_active = Some(tab.id) == active_id;
        let is_split = split_enabled && Some(tab.id) == split_id && Some(tab.id) != active_id;
        let visible = !(hide_all || is_home_url(&tab.url) || avail_w < 10 || avail_h < 10 || (!is_active && !is_split));

        if !visible {
            ov.set_visible(0);
        } else if split_enabled && split_id.is_some() && split_id != active_id {
            let gap = 6;
            let left_w = (((avail_w - gap) as f64) * split_ratio).round() as i32;
            let left_w = left_w.max(10);
            let right_w = (avail_w - gap - left_w).max(10);
            if is_active {
                ov.set_bounds(Some(&Rect { x: 0, y: top, width: left_w, height: avail_h }));
            } else {
                ov.set_bounds(Some(&Rect { x: left_w + gap, y: top, width: right_w, height: avail_h }));
            }
            ov.set_visible(1);
        } else {
            ov.set_bounds(Some(&Rect { x: 0, y: top, width: avail_w, height: avail_h }));
            ov.set_visible(1);
        }
    }
}

fn ensure_tab_browser_ui(win_id: i64, tab_id: u32, url: &str) {
    let is_private = is_private_win(win_id);
    let prep = UI_WINDOWS.with(|map| {
        let m = map.borrow();
        let uw = m.get(&win_id)?;
        if let Some(existing) = uw.tab_bvs.get(&tab_id) {
            return Some((uw.window.clone(), uw.private_rc.clone(), Some(existing.clone())));
        }
        Some((uw.window.clone(), uw.private_rc.clone(), None))
    });
    let Some((win, mut private_rc, existing)) = prep else { return };
    if let Some(bv) = existing {
        if let Some(b) = bv.browser() {
            if let Some(f) = b.main_frame() {
                f.load_url(Some(&CefString::from(url)));
            }
        }
        sync_bounds_ui(win_id);
        return;
    }

    let mut client = TabClient::new(win_id, tab_id, is_private);
    let mut delegate = NoToolbarViewDelegate::new();
    let Some(bv) = browser_view_create(
        Some(&mut client),
        Some(&CefString::from(url)),
        Some(&BrowserSettings::default()),
        None,
        private_rc.as_mut(),
        Some(&mut delegate),
    ) else {
        return;
    };
    let mut view = View::from(&bv);
    // Add as an overlay widget so CefWindow's FillLayout NEVER stretches tab content over shell UI.
    let Some(ov) = win.add_overlay_view(Some(&mut view), DockingMode::CUSTOM, 1) else {
        crate::log_line("[V11.5] ERROR: add_overlay_view returned None");
        return;
    };
    ov.set_visible(0);
    UI_WINDOWS.with(|map| {
        if let Some(uw) = map.borrow_mut().get_mut(&win_id) {
            uw.tab_bvs.insert(tab_id, bv);
            uw.tab_overlays.insert(tab_id, ov);
        }
    });
    if let Ok(mut g) = state().inner.lock() {
        if let Some(tab) = g.tabs.get_mut(&tab_id) {
            tab.has_browser = true;
        }
    }
    sync_bounds_ui(win_id);
}

pub fn create_tab(win_id: i64, raw_url: &str) -> Result<u32, String> {
    let url = if raw_url.trim().is_empty() {
        "nexusweb://home".to_string()
    } else {
        raw_url.trim().to_string()
    };
    let (id, meta, mode, is_private) = {
        let mut g = state().inner.lock().map_err(|_| "State lock poisoned")?;
        let (mode, is_private) = match g.windows.get(&win_id) {
            Some(w) => (w.mode.clone(), w.is_private),
            None => return Err("Window missing".to_string()),
        };
        if !is_home_url(&url) {
            if let Err(reason) = check_mode_allowed(&mode, &url) {
                drop(g);
                emit_to_shell(win_id, "nexus-nav-error", serde_json::json!({ "message": reason }));
                return Err(reason);
            }
        }
        let id = g.next_tab_id;
        g.next_tab_id += 1;
        let title = if is_home_url(&url) {
            if is_private { "Private Den" } else { "Home" }.to_string()
        } else {
            url.split("://").nth(1).unwrap_or(&url).split('/').next().unwrap_or("New Tab").to_string()
        };
        let meta = TabMeta {
            id,
            win_id,
            is_private,
            label: format!("tab-{id}"),
            url: url.clone(),
            title,
            favicon: None,
            loading: !is_home_url(&url),
            is_playing_audio: false,
            is_muted: false,
            is_pinned: false,
            zoom_factor: 1.0,
            has_browser: false,
        };
        g.tabs.insert(id, meta.clone());
        if let Some(ctx) = g.windows.get_mut(&win_id) {
            ctx.order.push(id);
            ctx.active_tab_id = Some(id);
        }
        (id, meta, mode, is_private)
    };
    let _ = (mode, is_private);

    emit_to_shell(
        win_id,
        "nexus-tab-created",
        serde_json::json!({ "tabId": meta.id, "url": meta.url, "title": meta.title }),
    );
    emit_to_shell(win_id, "nexus-active-tab-changed", serde_json::json!(id));

    if !is_home_url(&url) {
        let u = url.clone();
        post_ui(move || ensure_tab_browser_ui(win_id, id, &u));
    } else {
        post_ui(move || sync_bounds_ui(win_id));
    }
    Ok(id)
}

pub fn navigate(win_id: i64, tab_id: Option<u32>, raw_url: &str) -> Result<(), String> {
    let url = if raw_url.trim().is_empty() {
        "nexusweb://home".to_string()
    } else {
        raw_url.trim().to_string()
    };
    let target_id = {
        let Ok(g) = state().inner.lock() else { return Err("Lock".into()) };
        tab_id.or_else(|| g.windows.get(&win_id).and_then(|w| w.active_tab_id))
    };
    let Some(tid) = target_id else {
        return create_tab(win_id, &url).map(|_| ());
    };

    let (mode, is_private) = {
        let Ok(mut g) = state().inner.lock() else { return Err("Lock".into()) };
        let Some(w) = g.windows.get(&win_id) else { return Err("Window missing".into()) };
        let (mode, is_priv) = (w.mode.clone(), w.is_private);
        if !is_home_url(&url) {
            if let Err(reason) = check_mode_allowed(&mode, &url) {
                drop(g);
                emit_to_shell(win_id, "nexus-nav-error", serde_json::json!({ "message": reason }));
                emit_to_shell(
                    win_id,
                    "nexus-tab-loading",
                    serde_json::json!({ "tabId": tid, "loading": false }),
                );
                return Err(reason);
            }
        }
        let Some(tab) = g.tabs.get_mut(&tid) else { return Err("Tab not found".into()) };
        if tab.win_id != win_id {
            return Err("Tab belongs to another window".into());
        }
        tab.url = url.clone();
        if is_home_url(&url) {
            tab.title = if is_priv { "Private Den" } else { "Home" }.to_string();
            tab.loading = false;
        } else {
            tab.loading = true;
        }
        (mode, is_priv)
    };
    let _ = mode;

    let bm = if is_private {
        false
    } else {
        state().storage.is_bookmarked(&url).unwrap_or(false)
    };
    emit_to_shell(
        win_id,
        "nexus-tab-updated",
        serde_json::json!({ "tabId": tid, "url": url, "bookmarked": bm }),
    );
    if is_home_url(&url) {
        emit_to_shell(win_id, "nexus-show-home", serde_json::json!(null));
        post_ui(move || sync_bounds_ui(win_id));
    } else {
        let u = url.clone();
        post_ui(move || ensure_tab_browser_ui(win_id, tid, &u));
    }
    Ok(())
}

pub fn switch_tab(win_id: i64, tab_id: u32) {
    let (url, is_private, was_sleeping) = {
        let Ok(mut g) = state().inner.lock() else { return };
        let Some(tab) = g.tabs.get(&tab_id) else { return };
        if tab.win_id != win_id { return; }
        let (u, p) = (tab.url.clone(), tab.is_private);
        if let Some(ctx) = g.windows.get_mut(&win_id) {
            ctx.active_tab_id = Some(tab_id);
        }
        let woke = g.sleeping_tabs.remove(&tab_id);
        (u, p, woke)
    };
    let bm = if is_private {
        false
    } else {
        state().storage.is_bookmarked(&url).unwrap_or(false)
    };
    emit_to_shell(win_id, "nexus-active-tab-changed", serde_json::json!(tab_id));
    emit_to_shell(
        win_id,
        "nexus-tab-updated",
        serde_json::json!({ "tabId": tab_id, "url": url, "bookmarked": bm }),
    );
    if was_sleeping && !is_home_url(&url) {
        let u = url.clone();
        post_ui(move || ensure_tab_browser_ui(win_id, tab_id, &u));
    } else {
        post_ui(move || sync_bounds_ui(win_id));
    }
}

pub fn close_tab(win_id: i64, tab_id: u32) {
    let (next_active, need_home) = {
        let Ok(mut g) = state().inner.lock() else { return };
        if g.tabs.get(&tab_id).map(|t| t.win_id) != Some(win_id) {
            return;
        }
        let Some(removed) = g.tabs.remove(&tab_id) else { return };
        let mut next = None;
        let mut home = false;
        if let Some(ctx) = g.windows.get_mut(&win_id) {
            ctx.order.retain(|id| *id != tab_id);
            if !removed.is_private && !is_home_url(&removed.url) {
                ctx.closed_urls.push(removed.url);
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
            next = ctx.active_tab_id;
            home = ctx.order.is_empty();
        }
        (next, home)
    };

    post_ui(move || {
        let removed = UI_WINDOWS.with(|map| {
            let mut m = map.borrow_mut();
            let uw = m.get_mut(&win_id)?;
            Some((uw.tab_overlays.remove(&tab_id), uw.tab_bvs.remove(&tab_id)))
        });
        if let Some((mut ov, bv)) = removed {
            let mut handled = false;
            if let Some(ref bv) = bv {
                if let Some(b) = bv.browser() {
                    let bid = b.identifier();
                    if let Some(h) = b.host() {
                        if let Some(ov_ref) = ov.take() {
                            ov_ref.set_visible(0);
                            UI_WINDOWS.with(|map| {
                                if let Some(uw) = map.borrow_mut().get_mut(&win_id) {
                                    uw.closing_overlays.insert(bid, ov_ref);
                                }
                            });
                        }
                        h.close_browser(1);
                        handled = true;
                    }
                }
            }
            if !handled {
                if let Some(ov_ref) = ov.take() {
                    ov_ref.destroy();
                }
            }
        }
        sync_bounds_ui(win_id);
    });

    emit_to_shell(win_id, "nexus-tab-removed", serde_json::json!(tab_id));
    if need_home {
        let _ = create_tab(win_id, "nexusweb://home");
    } else if let Some(nid) = next_active {
        switch_tab(win_id, nid);
    }
}

pub fn with_active_browser_ui<F: FnOnce(&Browser) + Send + 'static>(win_id: i64, f: F) {
    let tid = state()
        .inner
        .lock()
        .ok()
        .and_then(|g| g.windows.get(&win_id).and_then(|w| w.active_tab_id));
    let Some(tid) = tid else { return };
    post_ui(move || {
        UI_WINDOWS.with(|map| {
            if let Some(uw) = map.borrow().get(&win_id) {
                if let Some(bv) = uw.tab_bvs.get(&tid) {
                    if let Some(b) = bv.browser() {
                        f(&b);
                    }
                }
            }
        });
    });
}

pub fn window_action(win_id: i64, action: &'static str) {
    post_ui(move || {
        // Clone handle and drop RefCell borrow BEFORE calling CEF — minimize/maximize/close
        // synchronously fire on_window_bounds_changed / on_window_destroyed which re-borrow UI_WINDOWS!
        let win = UI_WINDOWS.with(|map| map.borrow().get(&win_id).map(|uw| uw.window.clone()));
        let Some(win) = win else { return };
        match action {
            "minimize" => win.minimize(),
            "maximize" => {
                if win.is_maximized() != 0 {
                    win.restore();
                } else {
                    win.maximize();
                }
            }
            "close" => win.close(),
            "drag" => {
                #[cfg(target_os = "windows")]
                unsafe {
                    use windows_sys::Win32::Foundation::HWND;
                    use windows_sys::Win32::UI::Input::KeyboardAndMouse::ReleaseCapture;
                    use windows_sys::Win32::UI::WindowsAndMessaging::{
                        PostMessageW, HTCAPTION, WM_NCLBUTTONDOWN,
                    };
                    let raw_hwnd = win.window_handle().0 as HWND;
                    ReleaseCapture();
                    PostMessageW(raw_hwnd, WM_NCLBUTTONDOWN, HTCAPTION as usize, 0);
                }
            }
            _ => {}
        }
    });
}

pub fn toggle_devtools_ui(win_id: i64) {
    let tid = state()
        .inner
        .lock()
        .ok()
        .and_then(|g| g.windows.get(&win_id).and_then(|w| w.active_tab_id));
    post_ui(move || {
        UI_WINDOWS.with(|map| {
            if let Some(uw) = map.borrow().get(&win_id) {
                let bv = tid
                    .and_then(|id| uw.tab_bvs.get(&id))
                    .unwrap_or(&uw.shell_bv);
                if let Some(b) = bv.browser() {
                    if let Some(h) = b.host() {
                        if h.has_dev_tools() != 0 {
                            h.close_dev_tools();
                        } else {
                            h.show_dev_tools(None, None, None, None);
                        }
                    }
                }
            }
        });
    });
}

pub fn measure_memory_stats() -> Value {
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All);
    sys.refresh_memory();
    let mut total_bytes: u64 = 0;
    let mut proc_count: u64 = 0;
    for proc_info in sys.processes().values() {
        let name = proc_info.name().to_string_lossy().to_ascii_lowercase();
        if name.contains("nexusweb-v11.5") || name.contains("nexusweb_v11_5") {
            total_bytes += proc_info.memory();
            proc_count += 1;
        }
    }
    let app_mb = total_bytes / (1024 * 1024);
    let total_sys_mb = sys.total_memory() / (1024 * 1024);
    let free_sys_mb = sys.available_memory() / (1024 * 1024);
    serde_json::json!({
        "appUsageMB": app_mb,
        "workingSetMB": app_mb,
        "processCount": proc_count,
        "rustCoreMB": 0,
        "totalSystemMB": total_sys_mb,
        "freeSystemMB": free_sys_mb,
        "isLowRamMode": true,
    })
}

pub fn sleep_inactive_tabs(win_id: i64) -> Value {
    let candidates: Vec<u32> = {
        let Ok(mut g) = state().inner.lock() else {
            return serde_json::json!({ "success": false, "discardedNow": 0, "estimatedFreedMB": 0 });
        };
        let Some(ctx) = g.windows.get(&win_id) else {
            return serde_json::json!({ "success": false, "discardedNow": 0, "estimatedFreedMB": 0 });
        };
        let active = ctx.active_tab_id;
        let split = if ctx.split_enabled { ctx.split_tab_id } else { None };
        let order = ctx.order.clone();
        let mut list = Vec::new();
        for tid in order {
            if Some(tid) == active || Some(tid) == split {
                continue;
            }
            if let Some(tab) = g.tabs.get_mut(&tid) {
                if !tab.is_pinned && !tab.is_playing_audio && tab.has_browser && !is_home_url(&tab.url) {
                    tab.has_browser = false;
                    g.sleeping_tabs.insert(tid);
                    list.push(tid);
                }
            }
        }
        list
    };
    let count = candidates.len();
    if count > 0 {
        let ids = candidates.clone();
        post_ui(move || {
            let removed: Vec<(Option<OverlayController>, BrowserView)> = UI_WINDOWS.with(|map| {
                let mut m = map.borrow_mut();
                let Some(uw) = m.get_mut(&win_id) else { return vec![] };
                ids.into_iter()
                    .filter_map(|id| {
                        let bv = uw.tab_bvs.remove(&id)?;
                        Some((uw.tab_overlays.remove(&id), bv))
                    })
                    .collect()
            });
            for (mut ov, bv) in removed {
                let mut handled = false;
                if let Some(b) = bv.browser() {
                    let bid = b.identifier();
                    if let Some(h) = b.host() {
                        if let Some(ov_ref) = ov.take() {
                            ov_ref.set_visible(0);
                            UI_WINDOWS.with(|map| {
                                if let Some(uw) = map.borrow_mut().get_mut(&win_id) {
                                    uw.closing_overlays.insert(bid, ov_ref);
                                }
                            });
                        }
                        h.close_browser(1);
                        handled = true;
                    }
                }
                if !handled {
                    if let Some(ov_ref) = ov.take() {
                        ov_ref.destroy();
                    }
                }
            }
        });
    }
    serde_json::json!({
        "success": true,
        "discardedNow": count,
        "estimatedFreedMB": count * 45,
    })
}

pub fn perf_stats(win_id: i64) -> Value {
    let (total_tabs, sleeping) = state()
        .inner
        .lock()
        .ok()
        .and_then(|g| {
            let ctx = g.windows.get(&win_id)?;
            let sleep_count = ctx.order.iter().filter(|id| g.sleeping_tabs.contains(id)).count();
            Some((ctx.order.len(), sleep_count))
        })
        .unwrap_or((0, 0));
    serde_json::json!({
        "totalTabs": total_tabs,
        "sleepingTabsCount": sleeping,
        "estimatedSavedMB": sleeping * 45,
    })
}

pub fn list_task_manager_tasks() -> Value {
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All);
    let mut tasks = Vec::new();
    let mut total_mem_mb: f64 = 0.0;
    let mut total_cpu: f32 = 0.0;
    let my_pid = std::process::id();

    for (pid, p) in sys.processes() {
        let name = p.name().to_string_lossy().to_string();
        let lower = name.to_ascii_lowercase();
        if !lower.contains("nexusweb-v11.5") && !lower.contains("nexusweb_v11_5") {
            continue;
        }
        let pid_u32 = pid.as_u32();
        let mem_mb = (p.memory() as f64) / (1024.0 * 1024.0);
        let cpu = p.cpu_usage();
        total_mem_mb += mem_mb;
        total_cpu += cpu;
        let ptype = if pid_u32 == my_pid {
            "browser"
        } else {
            "subprocess"
        };
        let icon = if pid_u32 == my_pid { "🌐" } else { "⚙️" };
        tasks.push(serde_json::json!({
            "pid": pid_u32,
            "name": if pid_u32 == my_pid { "NeXusWeb Browser Host" } else { "Chromium Subprocess" },
            "icon": icon,
            "cpuPercent": (cpu * 10.0).round() / 10.0,
            "memoryMB": (mem_mb * 10.0).round() / 10.0,
            "type": ptype,
            "isKillable": pid_u32 != my_pid,
        }));
    }
    let count = tasks.len();
    serde_json::json!({
        "success": true,
        "tasks": tasks,
        "summary": {
            "totalMemMB": (total_mem_mb * 10.0).round() / 10.0,
            "totalCpuPercent": (total_cpu * 10.0).round() / 10.0,
            "processCount": count,
        }
    })
}

pub fn kill_task_pid(pid_u32: u32) -> Value {
    if pid_u32 == std::process::id() {
        return serde_json::json!({ "success": false, "error": "Refusing to kill main browser host process." });
    }
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All);
    if let Some(p) = sys.process(Pid::from_u32(pid_u32)) {
        let lower = p.name().to_string_lossy().to_ascii_lowercase();
        if !lower.contains("nexusweb-v11.5") && !lower.contains("nexusweb_v11_5") {
            return serde_json::json!({ "success": false, "error": "Target PID is not a NeXusWeb subprocess." });
        }
        let ok = p.kill();
        serde_json::json!({ "success": ok })
    } else {
        serde_json::json!({ "success": false, "error": "Process not found" })
    }
}

pub async fn extract_reader_article(win_id: i64) -> Value {
    let (url, title) = state()
        .inner
        .lock()
        .ok()
        .and_then(|g| {
            let aid = g.windows.get(&win_id)?.active_tab_id?;
            let t = g.tabs.get(&aid)?;
            Some((t.url.clone(), t.title.clone()))
        })
        .unwrap_or_default();
    if is_home_url(&url) || (!url.starts_with("http://") && !url.starts_with("https://")) {
        return serde_json::json!({ "success": false, "error": "Open an http/https article first." });
    }
    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
    {
        Ok(c) => c,
        Err(e) => return serde_json::json!({ "success": false, "error": e.to_string() }),
    };
    let html = match client.get(&url).send().await {
        Ok(r) => match r.text().await {
            Ok(t) => t,
            Err(e) => return serde_json::json!({ "success": false, "error": e.to_string() }),
        },
        Err(e) => return serde_json::json!({ "success": false, "error": e.to_string() }),
    };
    // Strip dangerous blocks; ReaderMode sanitizes further via DOMParser.
    let lower = html.to_ascii_lowercase();
    let body_slice = if let (Some(a), Some(b)) = (lower.find("<article"), lower.find("</article>")) {
        if b > a { &html[a..b + 10] } else { &html }
    } else if let (Some(a), Some(b)) = (lower.find("<main"), lower.find("</main>")) {
        if b > a { &html[a..b + 7] } else { &html }
    } else if let (Some(a), Some(b)) = (lower.find("<body"), lower.find("</body>")) {
        if b > a { &html[a..b + 7] } else { &html }
    } else {
        &html
    };
    let mut cleaned = body_slice.to_string();
    for tag in ["script", "style", "iframe", "noscript", "svg"] {
        loop {
            let l = cleaned.to_ascii_lowercase();
            let open = format!("<{tag}");
            let close = format!("</{tag}>");
            let Some(start) = l.find(&open) else { break };
            if let Some(end_rel) = l[start..].find(&close) {
                cleaned.replace_range(start..start + end_rel + close.len(), "");
            } else {
                break;
            }
        }
    }
    let words = cleaned
        .split_whitespace()
        .filter(|w| !w.starts_with('<'))
        .count();
    let site = url::Url::parse(&url)
        .ok()
        .and_then(|u| u.host_str().map(str::to_string))
        .unwrap_or_default();
    serde_json::json!({
        "success": true,
        "title": title,
        "siteName": site,
        "url": url,
        "wordCount": words,
        "readingTimeMinutes": (words / 200).max(1),
        "cleanHtml": cleaned,
    })
}
