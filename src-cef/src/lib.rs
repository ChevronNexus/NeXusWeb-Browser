mod adblock;
mod downloader;
mod env_reader;
mod extensions;
mod http_client;
mod ipc;
mod ports;
mod proxy;
mod proxy_relay;
mod scheme;
mod state;
mod storage;
mod terminal;
mod totp;
mod vault;
mod wireguard;

use std::{env, ffi::c_void, fs, io::Write, path::PathBuf};

use cef::{
    api_hash, execute_process, get_exit_code, initialize, register_scheme_handler_factory,
    run_message_loop, shutdown, wrap_app, wrap_browser_process_handler, App,
    BrowserProcessHandler, CefString, CommandLine, ImplApp, ImplBrowserProcessHandler,
    ImplCommandLine, ImplSchemeRegistrar, LogSeverity, MainArgs, SchemeOptions, SchemeRegistrar,
    Settings, WrapApp, WrapBrowserProcessHandler, rc::Rc as _,
};

use extensions::ExtensionManager;
use proxy_relay::ProxyRelay;
use scheme::{NexusUiSchemeFactory, UI_DOMAIN, UI_SCHEME};
use storage::Storage;
use wireguard::WireGuardManager;

const RESULT_CODE_AUTO_DE_ELEVATED: i32 = 38;

pub fn log_line(msg: &str) {
    let path = app_data_dir().join("nexus-v11-5.log");
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "{msg}");
    }
}

pub fn app_data_dir() -> PathBuf {
    let base = env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(env::temp_dir);
    let dir = base.join("ChevronNexus").join("NeXusWeb-V11.5");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn clear_chrome_session_restore(data_dir: &PathBuf) {
    let default_dir = data_dir.join("Default");
    let _ = fs::remove_dir_all(default_dir.join("Sessions"));
    let _ = fs::remove_dir_all(default_dir.join("Sessions_Encrypted"));
    let prefs_path = default_dir.join("Preferences");
    if let Ok(raw) = fs::read_to_string(&prefs_path) {
        let patched = raw
            .replace("\"exit_type\":\"Crashed\"", "\"exit_type\":\"Normal\"")
            .replace("\"exited_cleanly\":false", "\"exited_cleanly\":true");
        if patched != raw {
            let _ = fs::write(&prefs_path, patched);
        }
    }
}

fn ui_dist_dir() -> PathBuf {
    if let Ok(exe) = env::current_exe() {
        if let Some(parent) = exe.parent() {
            let beside = parent.join("dist");
            if beside.join("index.html").is_file() {
                return beside;
            }
        }
    }
    PathBuf::from(r"F:\NeXusWeb\prototype V11.5\app\dist")
}

wrap_browser_process_handler! {
    struct NexusBrowserProcessHandler {
        dist_dir: PathBuf,
    }

    impl BrowserProcessHandler {
        fn on_context_initialized(&self) {
            let mut factory = NexusUiSchemeFactory::new(self.dist_dir.clone());
            register_scheme_handler_factory(
                Some(&CefString::from(UI_SCHEME)),
                Some(&CefString::from(UI_DOMAIN)),
                Some(&mut factory),
            );
            let webrtc_pol = state::state()
                .webrtc_policy
                .lock()
                .map(|g| g.clone())
                .unwrap_or_else(|_| "default_public_interface_only".to_string());
            state::apply_webrtc_policy_ui(&webrtc_pol);
            let init_url = env::args()
                .nth(1)
                .filter(|a| a.starts_with("http://") || a.starts_with("https://") || a.starts_with("file://"))
                .unwrap_or_else(|| "nexusweb://home".to_string());
            state::create_browser_window(false, init_url);
            log_line("[V11.5] Main frameless window & IPC initialized");
        }
    }
}

wrap_app! {
    struct NexusApp {
        dist_dir: PathBuf,
        relay_port: u16,
        ext_paths: Vec<String>,
        disable_gpu: bool,
    }

    impl App {
        fn on_register_custom_schemes(&self, registrar: Option<&mut SchemeRegistrar>) {
            if let Some(reg) = registrar {
                let opts = SchemeOptions::STANDARD.get_raw()
                    | SchemeOptions::SECURE.get_raw()
                    | SchemeOptions::CORS_ENABLED.get_raw()
                    | SchemeOptions::FETCH_ENABLED.get_raw();
                reg.add_custom_scheme(Some(&CefString::from(UI_SCHEME)), opts);
            }
        }

        fn on_before_command_line_processing(
            &self,
            process_type: Option<&CefString>,
            command_line: Option<&mut CommandLine>,
        ) {
            if process_type.is_some_and(|p| !p.to_string().is_empty()) {
                return;
            }
            if let Some(cmd) = command_line {
                cmd.append_switch(Some(&CefString::from("disable-session-crashed-bubble")));
                cmd.append_switch(Some(&CefString::from("no-default-browser-check")));
                cmd.append_switch(Some(&CefString::from("disable-restore-session-state")));
                cmd.append_switch_with_value(
                    Some(&CefString::from("disable-features")),
                    Some(&CefString::from("OnDeviceModel,OptimizationGuideModelDownloading,OptimizationHintsFetching")),
                );
                if self.relay_port > 0 {
                    let proxy_arg = format!("http://127.0.0.1:{}", self.relay_port);
                    cmd.append_switch_with_value(
                        Some(&CefString::from("proxy-server")),
                        Some(&CefString::from(proxy_arg.as_str())),
                    );
                    cmd.append_switch_with_value(
                        Some(&CefString::from("proxy-bypass-list")),
                        Some(&CefString::from("<local>;nexusui;*.localhost;localhost;127.0.0.1;[::1];*.local;192.168.*;10.*;172.16.*")),
                    );
                }
                if self.disable_gpu {
                    cmd.append_switch(Some(&CefString::from("disable-gpu")));
                    cmd.append_switch(Some(&CefString::from("disable-gpu-compositing")));
                }
                if !self.ext_paths.is_empty() {
                    let joined = self.ext_paths.join(",");
                    cmd.append_switch_with_value(
                        Some(&CefString::from("load-extension")),
                        Some(&CefString::from(joined.as_str())),
                    );
                }
            }
        }

        fn browser_process_handler(&self) -> Option<BrowserProcessHandler> {
            Some(NexusBrowserProcessHandler::new(self.dist_dir.clone()))
        }
    }
}

#[no_mangle]
pub extern "system" fn RunWinMain(
    h_instance: *mut c_void,
    _lp_cmd_line: *mut u16,
    _n_cmd_show: i32,
    sandbox_info: *mut c_void,
    _version_info: *mut c_void,
) -> i32 {
    let _ = api_hash(cef::sys::CEF_API_VERSION_LAST, 0);

    let main_args = MainArgs {
        instance: cef::sys::HINSTANCE(h_instance.cast()),
    };
    let dist_dir = ui_dist_dir();
    let sandbox_ptr = sandbox_info.cast::<u8>();

    // Subprocesses exit early before initializing SQLite or binding the proxy relay!
    let mut sub_app = NexusApp::new(dist_dir.clone(), 0, vec![], false);
    let sub_exit = execute_process(Some(&main_args), Some(&mut sub_app), sandbox_ptr);
    if sub_exit >= 0 {
        return sub_exit;
    }

    let rt = match tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
    {
        Ok(r) => r,
        Err(e) => {
            log_line(&format!("[V11.5] ERROR: Tokio runtime failed: {e}"));
            return 1;
        }
    };
    let storage = match Storage::open_default() {
        Ok(s) => s,
        Err(e) => {
            log_line(&format!("[V11.5] ERROR: SQLite open failed: {e}"));
            return 1;
        }
    };
    let initial_upstream = proxy::initial_upstream_from_storage(&storage);
    let _rt_guard = rt.enter();
    let proxy_relay = match ProxyRelay::bind(initial_upstream) {
        Ok(r) => {
            r.spawn_accept_loop();
            r
        }
        Err(e) => {
            log_line(&format!("[V11.5] ERROR: ProxyRelay bind failed: {e}"));
            return 1;
        }
    };
    let relay_port = proxy_relay.port();
    drop(_rt_guard);

    let data_dir = app_data_dir();
    let extensions = ExtensionManager::new(data_dir.clone());
    let wireguard = WireGuardManager::new(data_dir.clone());
    let ext_paths: Vec<String> = extensions
        .enabled_paths()
        .into_iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect();
    let loaded_ext_ids = extensions.enabled_ids();
    let disable_gpu = storage
        .get_settings()
        .ok()
        .and_then(|s| s.get("hardwareAcceleration").and_then(|v| v.as_bool()))
        .map(|hw| !hw)
        .unwrap_or(false);

    state::init_global_state(
        storage,
        proxy_relay,
        extensions,
        wireguard,
        rt,
        dist_dir.clone(),
        loaded_ext_ids,
    );

    clear_chrome_session_restore(&data_dir);
    let log_file = data_dir.join("cef.log");
    let settings = Settings {
        no_sandbox: 0,
        root_cache_path: CefString::from(data_dir.to_string_lossy().as_ref()),
        cache_path: CefString::from(data_dir.join("Default").to_string_lossy().as_ref()),
        persist_session_cookies: 1,
        log_file: CefString::from(log_file.to_string_lossy().as_ref()),
        log_severity: LogSeverity::WARNING,
        ..Default::default()
    };

    let mut app = NexusApp::new(dist_dir, relay_port, ext_paths, disable_gpu);
    log_line(&format!("[V11.5] Initializing CEF 158 (sandbox=ON, relay=127.0.0.1:{relay_port})"));
    if initialize(Some(&main_args), Some(&settings), Some(&mut app), sandbox_ptr) == 0 {
        let code = get_exit_code();
        if code == RESULT_CODE_AUTO_DE_ELEVATED {
            log_line("[V11.5] Auto-de-elevated from Admin (exit code 38)");
            return 0;
        }
        log_line(&format!("[V11.5] ERROR: cef::initialize failed (exit_code={code})"));
        return code.max(1);
    }

    run_message_loop();
    shutdown();
    log_line("[V11.5] Clean shutdown complete");
    0
}
