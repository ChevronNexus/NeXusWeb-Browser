use std::{
    cell::Cell,
    fs,
    path::{Path, PathBuf},
    ptr,
    sync::{Arc, Mutex},
};

use cef::{
    rc::Rc as _, wrap_resource_handler, wrap_scheme_handler_factory, Browser, Callback, CefString,
    Frame, ImplBrowser, ImplCallback, ImplPostData, ImplPostDataElement, ImplRequest,
    ImplResourceHandler, ImplResponse, ImplSchemeHandlerFactory, PostDataElement, Request,
    ResourceHandler, ResourceReadCallback, Response, SchemeHandlerFactory, WrapResourceHandler,
    WrapSchemeHandlerFactory,
};
use serde_json::Value;

use crate::{ipc, state};

pub const UI_SCHEME: &str = "nexusui";
pub const UI_DOMAIN: &str = "app";

fn mime_for_path(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("html") | Some("htm") => "text/html",
        Some("js") | Some("mjs") => "application/javascript",
        Some("css") => "text/css",
        Some("json") => "application/json",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("avif") => "image/avif",
        Some("bmp") => "image/bmp",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        Some("woff") => "font/woff",
        Some("ttf") => "font/ttf",
        Some("wasm") => "application/wasm",
        _ => "application/octet-stream",
    }
}

fn resolve_asset_bytes(dist_root: &Path, raw_url: &str) -> (i32, &'static str, Vec<u8>) {
    let Ok(parsed) = url::Url::parse(raw_url) else {
        return (400, "text/plain", b"Bad URL".to_vec());
    };
    let req_path = parsed.path().trim_start_matches('/');
    let rel = if req_path.is_empty() { "index.html" } else { req_path };

    let Ok(root_canon) = fs::canonicalize(dist_root) else {
        return (500, "text/plain", b"UI dist folder missing".to_vec());
    };
    let candidate = root_canon.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
    let target = match fs::canonicalize(&candidate) {
        Ok(c) if c.starts_with(&root_canon) && c.is_file() => c,
        _ => {
            if !rel.contains('.') {
                match fs::canonicalize(root_canon.join("index.html")) {
                    Ok(idx) if idx.starts_with(&root_canon) && idx.is_file() => idx,
                    _ => return (404, "text/plain", b"Not Found".to_vec()),
                }
            } else {
                return (404, "text/plain", b"Not Found".to_vec());
            }
        }
    };

    match fs::read(&target) {
        Ok(bytes) => (200, mime_for_path(&target), bytes),
        Err(_) => (500, "text/plain", b"Read Error".to_vec()),
    }
}

fn read_post_body(request: &Request) -> Vec<u8> {
    let Some(post_data) = request.post_data() else {
        return vec![];
    };
    let count = post_data.element_count();
    if count == 0 {
        return vec![];
    }
    let mut elements: Vec<Option<PostDataElement>> = vec![None; count];
    post_data.elements(Some(&mut elements));
    let mut body = Vec::new();
    for el in elements.into_iter().flatten() {
        let len = el.bytes_count();
        if len > 0 {
            let mut chunk = vec![0u8; len];
            let got = el.bytes(len, chunk.as_mut_ptr());
            chunk.truncate(got);
            body.extend_from_slice(&chunk);
        }
    }
    body
}

wrap_resource_handler! {
    struct StaticAssetHandler {
        status: i32,
        mime: &'static str,
        bytes: Vec<u8>,
        offset: Cell<usize>,
    }

    impl ResourceHandler {
        fn open(
            &self,
            _request: Option<&mut Request>,
            handle_request: Option<&mut ::std::os::raw::c_int>,
            _callback: Option<&mut Callback>,
        ) -> ::std::os::raw::c_int {
            if let Some(flag) = handle_request {
                *flag = 1;
            }
            1
        }

        fn response_headers(
            &self,
            response: Option<&mut Response>,
            response_length: Option<&mut i64>,
            _redirect_url: Option<&mut CefString>,
        ) {
            if let Some(resp) = response {
                resp.set_status(self.status);
                resp.set_mime_type(Some(&CefString::from(self.mime)));
                if self.mime.starts_with("text/")
                    || self.mime == "application/javascript"
                    || self.mime == "application/json"
                    || self.mime == "image/svg+xml"
                {
                    resp.set_charset(Some(&CefString::from("utf-8")));
                }
                resp.set_header_by_name(
                    Some(&CefString::from("Cache-Control")),
                    Some(&CefString::from("no-cache")),
                    1,
                );
            }
            if let Some(len) = response_length {
                *len = self.bytes.len() as i64;
            }
        }

        fn read(
            &self,
            data_out: *mut u8,
            bytes_to_read: ::std::os::raw::c_int,
            bytes_read: Option<&mut ::std::os::raw::c_int>,
            _callback: Option<&mut ResourceReadCallback>,
        ) -> ::std::os::raw::c_int {
            let off = self.offset.get();
            if off >= self.bytes.len() || bytes_to_read <= 0 {
                if let Some(out) = bytes_read {
                    *out = 0;
                }
                return 0;
            }
            let avail = self.bytes.len() - off;
            let to_copy = avail.min(bytes_to_read as usize);
            unsafe {
                ptr::copy_nonoverlapping(self.bytes.as_ptr().add(off), data_out, to_copy);
            }
            self.offset.set(off + to_copy);
            if let Some(out) = bytes_read {
                *out = to_copy as i32;
            }
            1
        }
    }
}

struct IpcResult {
    status: i32,
    bytes: Vec<u8>,
    offset: usize,
}

wrap_resource_handler! {
    struct AsyncIpcHandler {
        win_id: i64,
        cmd: String,
        body: Vec<u8>,
        result: Arc<Mutex<Option<IpcResult>>>,
    }

    impl ResourceHandler {
        fn open(
            &self,
            _request: Option<&mut Request>,
            handle_request: Option<&mut ::std::os::raw::c_int>,
            callback: Option<&mut Callback>,
        ) -> ::std::os::raw::c_int {
            // Defer response asynchronously so CEF's IO thread never blocks.
            if let Some(flag) = handle_request {
                *flag = 0;
            }
            let Some(cb) = callback.cloned() else {
                return 0;
            };
            let win_id = self.win_id;
            let cmd = self.cmd.clone();
            let args: Value = serde_json::from_slice(&self.body).unwrap_or(Value::Object(Default::default()));
            let slot = self.result.clone();
            // Callback is Send on CEF 158 (thread-safe refcounted object).
            struct SendCb(Callback);
            unsafe impl Send for SendCb {}
            let send_cb = SendCb(cb);

            state::state().rt.spawn(async move {
                let (status, bytes) = match ipc::dispatch(win_id, cmd, args).await {
                    Ok(val) => {
                        let json = serde_json::json!({ "value": val });
                        (200, serde_json::to_vec(&json).unwrap_or_else(|_| b"{\"value\":null}".to_vec()))
                    }
                    Err(err) => {
                        let json = serde_json::json!({ "__ipcError": err });
                        (400, serde_json::to_vec(&json).unwrap_or_else(|_| b"{\"__ipcError\":\"IPC error\"}".to_vec()))
                    }
                };
                if let Ok(mut guard) = slot.lock() {
                    *guard = Some(IpcResult { status, bytes, offset: 0 });
                }
                send_cb.0.cont();
            });
            1
        }

        fn response_headers(
            &self,
            response: Option<&mut Response>,
            response_length: Option<&mut i64>,
            _redirect_url: Option<&mut CefString>,
        ) {
            let (status, len) = self
                .result
                .lock()
                .ok()
                .and_then(|g| g.as_ref().map(|r| (r.status, r.bytes.len() as i64)))
                .unwrap_or((500, 0));
            if let Some(resp) = response {
                resp.set_status(status);
                resp.set_mime_type(Some(&CefString::from("application/json")));
                resp.set_charset(Some(&CefString::from("utf-8")));
                resp.set_header_by_name(
                    Some(&CefString::from("Cache-Control")),
                    Some(&CefString::from("no-store")),
                    1,
                );
            }
            if let Some(out_len) = response_length {
                *out_len = len;
            }
        }

        fn read(
            &self,
            data_out: *mut u8,
            bytes_to_read: ::std::os::raw::c_int,
            bytes_read: Option<&mut ::std::os::raw::c_int>,
            _callback: Option<&mut ResourceReadCallback>,
        ) -> ::std::os::raw::c_int {
            if bytes_to_read <= 0 {
                if let Some(out) = bytes_read {
                    *out = 0;
                }
                return 0;
            }
            let Ok(mut guard) = self.result.lock() else {
                if let Some(out) = bytes_read {
                    *out = 0;
                }
                return 0;
            };
            let Some(ref mut res) = *guard else {
                if let Some(out) = bytes_read {
                    *out = 0;
                }
                return 0;
            };
            if res.offset >= res.bytes.len() {
                if let Some(out) = bytes_read {
                    *out = 0;
                }
                return 0;
            }
            let to_copy = (res.bytes.len() - res.offset).min(bytes_to_read as usize);
            unsafe {
                ptr::copy_nonoverlapping(res.bytes.as_ptr().add(res.offset), data_out, to_copy);
            }
            res.offset += to_copy;
            if let Some(out) = bytes_read {
                *out = to_copy as i32;
            }
            1
        }
    }
}

wrap_scheme_handler_factory! {
    pub struct NexusUiSchemeFactory {
        dist_root: PathBuf,
    }

    impl SchemeHandlerFactory {
        fn create(
            &self,
            browser: Option<&mut Browser>,
            _frame: Option<&mut Frame>,
            _scheme_name: Option<&CefString>,
            request: Option<&mut Request>,
        ) -> Option<ResourceHandler> {
            let Some(req) = request else {
                return Some(StaticAssetHandler::new(400, "text/plain", b"No request".to_vec(), Cell::new(0)));
            };
            let raw_url = CefString::from(&req.url()).to_string();

            if let Ok(parsed) = url::Url::parse(&raw_url) {
                if let Some(wp_name) = parsed.path().strip_prefix("/__wallpaper/") {
                    let clean_name = wp_name.trim_matches('/');
                    let wp_dir = crate::app_data_dir().join("wallpapers");
                    if let (Ok(root_canon), Ok(target)) = (
                        fs::canonicalize(&wp_dir),
                        fs::canonicalize(wp_dir.join(clean_name)),
                    ) {
                        if target.starts_with(&root_canon) && target.is_file() {
                            if let Ok(bytes) = fs::read(&target) {
                                return Some(StaticAssetHandler::new(200, mime_for_path(&target), bytes, Cell::new(0)));
                            }
                        }
                    }
                    return Some(StaticAssetHandler::new(404, "text/plain", b"Wallpaper Not Found".to_vec(), Cell::new(0)));
                }
                if let Some(cmd) = parsed.path().strip_prefix("/__ipc/") {
                    // STRICT security gate: only registered shell browsers can invoke Rust IPC!
                    let Some(bid) = browser.map(|b| b.identifier()) else {
                        return Some(StaticAssetHandler::new(403, "application/json", b"{\"__ipcError\":\"Forbidden\"}".to_vec(), Cell::new(0)));
                    };
                    let Some(win_id) = state::shell_win_id(bid) else {
                        return Some(StaticAssetHandler::new(403, "application/json", b"{\"__ipcError\":\"Untrusted browser context\"}".to_vec(), Cell::new(0)));
                    };
                    let body = read_post_body(req);
                    return Some(AsyncIpcHandler::new(
                        win_id,
                        cmd.trim_matches('/').to_string(),
                        body,
                        Arc::new(Mutex::new(None)),
                    ));
                }
            }

            let (status, mime, bytes) = resolve_asset_bytes(&self.dist_root, &raw_url);
            Some(StaticAssetHandler::new(status, mime, bytes, Cell::new(0)))
        }
    }
}
