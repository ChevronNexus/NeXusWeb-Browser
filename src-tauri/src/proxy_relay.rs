use anyhow::{anyhow, bail, Context, Result};
use data_encoding::BASE64;
use rustls::{ClientConfig, RootCertStore};
use rustls_pki_types::ServerName;
use std::net::IpAddr;
use std::sync::{Arc, RwLock};
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::watch;
use tokio_rustls::TlsConnector;
use url::Url;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_HEADER_BYTES: usize = 64 * 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UpstreamKind {
    Http,
    Https,
    Socks5,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UpstreamProxy {
    pub kind: UpstreamKind,
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub password: Option<String>,
    pub raw_url: String,
}

impl UpstreamProxy {
    pub fn parse(raw: &str) -> Result<Self> {
        let trimmed = raw.trim();
        let url = Url::parse(trimmed).with_context(|| format!("Invalid proxy URL: {}", trimmed))?;
        let kind = match url.scheme().to_ascii_lowercase().as_str() {
            "http" => UpstreamKind::Http,
            "https" => UpstreamKind::Https,
            "socks5" | "socks5h" => UpstreamKind::Socks5,
            other => bail!(
                "Unsupported proxy scheme '{}://'. Use http://, https://, or socks5://",
                other
            ),
        };
        let host = url
            .host_str()
            .ok_or_else(|| anyhow!("Proxy URL is missing a host"))?
            .trim_matches(|c| c == '[' || c == ']')
            .to_string();
        let port = url.port_or_known_default().unwrap_or(match kind {
            UpstreamKind::Http => 8080,
            UpstreamKind::Https => 443,
            UpstreamKind::Socks5 => 1080,
        });
        let username = if !url.username().is_empty() {
            Some(url.username().to_string())
        } else {
            None
        };
        let password = url.password().map(str::to_string);
        Ok(Self {
            kind,
            host,
            port,
            username,
            password,
            raw_url: trimmed.to_string(),
        })
    }

    pub fn auth_header(&self) -> Option<String> {
        let user = self.username.as_deref()?;
        let pass = self.password.as_deref().unwrap_or("");
        let encoded = BASE64.encode(format!("{}:{}", user, pass).as_bytes());
        Some(format!("Basic {}", encoded))
    }
}

struct RelayInner {
    port: u16,
    upstream: RwLock<Option<UpstreamProxy>>,
    gen_tx: watch::Sender<u64>,
    tls: TlsConnector,
    pending_listener: std::sync::Mutex<Option<std::net::TcpListener>>,
}

#[derive(Clone)]
pub struct ProxyRelay {
    inner: Arc<RelayInner>,
}

fn build_tls_connector() -> TlsConnector {
    let mut roots = RootCertStore::empty();
    roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let mut cfg = ClientConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
        .with_safe_default_protocol_versions()
        .expect("Failed configuring TLS protocol versions")
        .with_root_certificates(roots)
        .with_no_client_auth();
    cfg.alpn_protocols = vec![b"http/1.1".to_vec()];
    TlsConnector::from(Arc::new(cfg))
}

impl ProxyRelay {
    /// Synchronously binds `127.0.0.1:0` so its port can be passed to WebView2 before window creation.
    pub fn bind(initial_upstream: Option<UpstreamProxy>) -> Result<Self> {
        let std_listener = std::net::TcpListener::bind("127.0.0.1:0")
            .context("Failed binding local NeXusWeb proxy relay on 127.0.0.1:0")?;
        std_listener.set_nonblocking(true)?;
        let port = std_listener.local_addr()?.port();
        let (gen_tx, _) = watch::channel(0u64);
        let inner = Arc::new(RelayInner {
            port,
            upstream: RwLock::new(initial_upstream),
            gen_tx,
            tls: build_tls_connector(),
            pending_listener: std::sync::Mutex::new(Some(std_listener)),
        });
        Ok(Self { inner })
    }

    /// Starts accepting connections on the Tauri async runtime (idempotent).
    pub fn spawn_accept_loop(&self) {
        let maybe_listener = self
            .inner
            .pending_listener
            .lock()
            .ok()
            .and_then(|mut g| g.take());
        let Some(std_listener) = maybe_listener else {
            return;
        };
        let inner = self.inner.clone();
        let port = inner.port;
        tauri::async_runtime::spawn(async move {
            let listener = match TcpListener::from_std(std_listener) {
                Ok(l) => l,
                Err(e) => {
                    crate::tabs::debug_log(&format!("PROXY_RELAY bind error: {}", e));
                    return;
                }
            };
            crate::tabs::debug_log(&format!("PROXY_RELAY listening on http://127.0.0.1:{}", port));
            loop {
                match listener.accept().await {
                    Ok((stream, _)) => {
                        let _ = stream.set_nodelay(true);
                        let inner_c = inner.clone();
                        tokio::spawn(async move {
                            if let Err(e) = handle_client(stream, inner_c).await {
                                let msg = e.to_string();
                                if !msg.contains("connection reset")
                                    && !msg.contains("early eof")
                                    && !msg.contains("broken pipe")
                                    && !msg.contains("aborted")
                                {
                                    crate::tabs::debug_log(&format!("PROXY_RELAY req err: {}", msg));
                                }
                            }
                        });
                    }
                    Err(e) => {
                        crate::tabs::debug_log(&format!("PROXY_RELAY accept err: {}", e));
                        tokio::time::sleep(Duration::from_millis(50)).await;
                    }
                }
            }
        });
    }

    pub fn port(&self) -> u16 {
        self.inner.port
    }

    pub fn local_proxy_url(&self) -> String {
        format!("http://127.0.0.1:{}", self.inner.port)
    }

    pub fn get_upstream(&self) -> Option<UpstreamProxy> {
        self.inner.upstream.read().ok().and_then(|g| g.clone())
    }

    pub fn set_upstream(&self, upstream: Option<UpstreamProxy>) {
        if let Ok(mut g) = self.inner.upstream.write() {
            *g = upstream;
        }
        // Bump generation so existing idle/keep-alive tunnels switch promptly.
        let next = self.inner.gen_tx.borrow().wrapping_add(1);
        let _ = self.inner.gen_tx.send(next);
    }

    pub fn tls_connector(&self) -> TlsConnector {
        self.inner.tls.clone()
    }
}

pub fn is_bypass_host(host: &str) -> bool {
    let h = host.trim().trim_matches(|c| c == '[' || c == ']').to_ascii_lowercase();
    if h.is_empty()
        || h == "localhost"
        || h == "tauri.localhost"
        || h.ends_with(".localhost")
        || h.ends_with(".local")
    {
        return true;
    }
    if let Ok(ip) = h.parse::<IpAddr>() {
        return match ip {
            IpAddr::V4(v4) => {
                v4.is_loopback() || v4.is_private() || v4.is_link_local() || v4.is_unspecified()
            }
            IpAddr::V6(v6) => {
                v6.is_loopback() || v6.is_unspecified() || (v6.segments()[0] & 0xfe00) == 0xfc00
            }
        };
    }
    false
}

fn format_host_port(host: &str, port: u16) -> String {
    if host.contains(':') {
        format!("[{}]:{}", host, port)
    } else {
        format!("{}:{}", host, port)
    }
}

fn parse_authority(target: &str, default_port: u16) -> Result<(String, u16)> {
    let t = target.trim();
    if let Some(rest) = t.strip_prefix('[') {
        if let Some(end) = rest.find(']') {
            let host = rest[..end].to_string();
            let port = rest[end + 1..]
                .strip_prefix(':')
                .and_then(|p| p.parse::<u16>().ok())
                .unwrap_or(default_port);
            return Ok((host, port));
        }
        bail!("Malformed IPv6 authority: {}", t);
    }
    if let Some((h, p)) = t.rsplit_once(':') {
        let port = p.parse::<u16>().with_context(|| format!("Invalid port in {}", t))?;
        return Ok((h.to_string(), port));
    }
    Ok((t.to_string(), default_port))
}

async fn read_http_head<S: AsyncRead + Unpin>(stream: &mut S) -> Result<(Vec<u8>, Vec<u8>)> {
    let mut buf = Vec::with_capacity(4096);
    let mut tmp = [0u8; 4096];
    loop {
        if let Some(pos) = find_double_crlf(&buf) {
            let head = buf[..pos + 4].to_vec();
            let leftover = buf[pos + 4..].to_vec();
            return Ok((head, leftover));
        }
        if buf.len() >= MAX_HEADER_BYTES {
            bail!("HTTP header exceeded {} bytes", MAX_HEADER_BYTES);
        }
        let n = tokio::time::timeout(HANDSHAKE_TIMEOUT, stream.read(&mut tmp))
            .await
            .context("Timed out reading HTTP headers")??;
        if n == 0 {
            bail!("early eof reading HTTP headers");
        }
        buf.extend_from_slice(&tmp[..n]);
    }
}

fn find_double_crlf(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n")
}

async fn send_error(client: &mut TcpStream, status: &str, msg: &str) {
    let body = format!("NeXusWeb Proxy Relay: {}\n", msg);
    let resp = format!(
        "HTTP/1.1 {}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        status,
        body.len(),
        body
    );
    let _ = client.write_all(resp.as_bytes()).await;
    let _ = client.flush().await;
}

trait AsyncStream: AsyncRead + AsyncWrite + Unpin + Send {}
impl<T: AsyncRead + AsyncWrite + Unpin + Send> AsyncStream for T {}

async fn connect_upstream_stream(
    upstream: &UpstreamProxy,
    tls: &TlsConnector,
) -> Result<Box<dyn AsyncStream>> {
    let addr = format_host_port(&upstream.host, upstream.port);
    let tcp = tokio::time::timeout(CONNECT_TIMEOUT, TcpStream::connect(&addr))
        .await
        .with_context(|| format!("Timed out connecting to proxy {}", addr))?
        .with_context(|| format!("Failed connecting to proxy {}", addr))?;
    let _ = tcp.set_nodelay(true);

    if upstream.kind == UpstreamKind::Https {
        let server_name = ServerName::try_from(upstream.host.clone())
            .map_err(|_| anyhow!("Invalid TLS server name '{}'", upstream.host))?;
        let tls_stream = tokio::time::timeout(HANDSHAKE_TIMEOUT, tls.connect(server_name, tcp))
            .await
            .with_context(|| format!("TLS handshake timed out with proxy {}", addr))?
            .with_context(|| format!("TLS handshake failed with proxy {}", addr))?;
        Ok(Box::new(tls_stream))
    } else {
        Ok(Box::new(tcp))
    }
}

async fn open_http_connect_tunnel(
    upstream: &UpstreamProxy,
    tls: &TlsConnector,
    target_host: &str,
    target_port: u16,
) -> Result<(Box<dyn AsyncStream>, Vec<u8>)> {
    let mut remote = connect_upstream_stream(upstream, tls).await?;
    let authority = format_host_port(target_host, target_port);
    let mut req = format!(
        "CONNECT {} HTTP/1.1\r\nHost: {}\r\n",
        authority, authority
    );
    if let Some(auth) = upstream.auth_header() {
        req.push_str(&format!("Proxy-Authorization: {}\r\n", auth));
    }
    req.push_str("\r\n");
    remote.write_all(req.as_bytes()).await?;
    remote.flush().await?;

    let (head, leftover) = read_http_head(&mut remote).await?;
    let head_str = String::from_utf8_lossy(&head);
    let status_line = head_str.lines().next().unwrap_or("");
    let ok = status_line.split_whitespace().nth(1) == Some("200");
    if !ok {
        bail!("Upstream proxy rejected CONNECT: {}", status_line);
    }
    Ok((remote, leftover))
}

async fn open_socks5_tunnel(
    upstream: &UpstreamProxy,
    target_host: &str,
    target_port: u16,
) -> Result<Box<dyn AsyncStream>> {
    let addr = format_host_port(&upstream.host, upstream.port);
    let mut tcp = tokio::time::timeout(CONNECT_TIMEOUT, TcpStream::connect(&addr))
        .await
        .with_context(|| format!("Timed out connecting to SOCKS5 proxy {}", addr))?
        .with_context(|| format!("Failed connecting to SOCKS5 proxy {}", addr))?;
    let _ = tcp.set_nodelay(true);

    let has_auth = upstream.username.is_some();
    if has_auth {
        tcp.write_all(&[0x05, 0x02, 0x00, 0x02]).await?;
    } else {
        tcp.write_all(&[0x05, 0x01, 0x00]).await?;
    }
    let mut method_resp = [0u8; 2];
    tokio::time::timeout(HANDSHAKE_TIMEOUT, tcp.read_exact(&mut method_resp)).await??;
    if method_resp[0] != 0x05 {
        bail!("Invalid SOCKS5 version byte");
    }
    match method_resp[1] {
        0x00 => {}
        0x02 => {
            let user = upstream.username.as_deref().unwrap_or("").as_bytes();
            let pass = upstream.password.as_deref().unwrap_or("").as_bytes();
            if user.len() > 255 || pass.len() > 255 {
                bail!("SOCKS5 credentials too long");
            }
            let mut auth = Vec::with_capacity(3 + user.len() + pass.len());
            auth.push(0x01);
            auth.push(user.len() as u8);
            auth.extend_from_slice(user);
            auth.push(pass.len() as u8);
            auth.extend_from_slice(pass);
            tcp.write_all(&auth).await?;
            let mut auth_resp = [0u8; 2];
            tokio::time::timeout(HANDSHAKE_TIMEOUT, tcp.read_exact(&mut auth_resp)).await??;
            if auth_resp[1] != 0x00 {
                bail!("SOCKS5 authentication failed");
            }
        }
        other => bail!("SOCKS5 auth method unsupported: {}", other),
    }

    let mut req = Vec::with_capacity(7 + target_host.len());
    req.extend_from_slice(&[0x05, 0x01, 0x00]);
    match target_host.parse::<IpAddr>() {
        Ok(IpAddr::V4(v4)) => {
            req.push(0x01);
            req.extend_from_slice(&v4.octets());
        }
        Ok(IpAddr::V6(v6)) => {
            req.push(0x04);
            req.extend_from_slice(&v6.octets());
        }
        Err(_) => {
            let hb = target_host.as_bytes();
            if hb.len() > 255 {
                bail!("Target hostname too long for SOCKS5");
            }
            req.push(0x03);
            req.push(hb.len() as u8);
            req.extend_from_slice(hb);
        }
    }
    req.extend_from_slice(&target_port.to_be_bytes());
    tcp.write_all(&req).await?;

    let mut hdr = [0u8; 4];
    tokio::time::timeout(HANDSHAKE_TIMEOUT, tcp.read_exact(&mut hdr)).await??;
    if hdr[1] != 0x00 {
        bail!("SOCKS5 CONNECT failed with code {}", hdr[1]);
    }
    let to_skip = match hdr[3] {
        0x01 => 4 + 2,
        0x04 => 16 + 2,
        0x03 => {
            let mut len = [0u8; 1];
            tokio::time::timeout(HANDSHAKE_TIMEOUT, tcp.read_exact(&mut len)).await??;
            (len[0] as usize) + 2
        }
        other => bail!("Invalid SOCKS5 ATYP {}", other),
    };
    let mut skip = vec![0u8; to_skip];
    tokio::time::timeout(HANDSHAKE_TIMEOUT, tcp.read_exact(&mut skip)).await??;
    Ok(Box::new(tcp))
}

async fn pump_with_cancel(
    mut client: TcpStream,
    mut remote: Box<dyn AsyncStream>,
    mut gen_rx: watch::Receiver<u64>,
    cancel_on_switch: bool,
) -> Result<()> {
    if cancel_on_switch {
        tokio::select! {
            res = tokio::io::copy_bidirectional(&mut client, &mut remote) => {
                let _ = res;
            }
            _ = gen_rx.changed() => {}
        }
    } else {
        let _ = tokio::io::copy_bidirectional(&mut client, &mut remote).await;
    }
    Ok(())
}

fn rewrite_http_request(head: &[u8], origin_form: &str, inject_proxy_auth: Option<&str>) -> Vec<u8> {
    let text = String::from_utf8_lossy(head);
    let mut lines = text.split("\r\n");
    let first = lines.next().unwrap_or("");
    let mut parts = first.split_whitespace();
    let method = parts.next().unwrap_or("GET");
    let _target = parts.next().unwrap_or("/");
    let version = parts.next().unwrap_or("HTTP/1.1");

    let mut out = format!("{} {} {}\r\n", method, origin_form, version);
    for line in lines {
        if line.is_empty() {
            break;
        }
        let lower = line.to_ascii_lowercase();
        if lower.starts_with("proxy-connection:") {
            continue;
        }
        if inject_proxy_auth.is_none() && lower.starts_with("proxy-authorization:") {
            continue;
        }
        if inject_proxy_auth.is_some() && lower.starts_with("proxy-authorization:") {
            continue;
        }
        out.push_str(line);
        out.push_str("\r\n");
    }
    if let Some(auth) = inject_proxy_auth {
        out.push_str(&format!("Proxy-Authorization: {}\r\n", auth));
    }
    out.push_str("\r\n");
    out.into_bytes()
}

async fn handle_client(mut client: TcpStream, inner: Arc<RelayInner>) -> Result<()> {
    let (head, leftover) = read_http_head(&mut client).await?;
    let head_str = String::from_utf8_lossy(&head);
    let first_line = head_str.lines().next().unwrap_or("");
    let mut parts = first_line.split_whitespace();
    let method = parts.next().unwrap_or("").to_string();
    let target = parts.next().unwrap_or("").to_string();
    if method.is_empty() || target.is_empty() {
        send_error(&mut client, "400 Bad Request", "Malformed HTTP proxy request").await;
        return Ok(());
    }

    let upstream = inner.upstream.read().ok().and_then(|g| g.clone());
    let gen_rx = inner.gen_tx.subscribe();

    if method.eq_ignore_ascii_case("CONNECT") {
        let (host, port) = match parse_authority(&target, 443) {
            Ok(v) => v,
            Err(e) => {
                send_error(&mut client, "400 Bad Request", &e.to_string()).await;
                return Ok(());
            }
        };
        let use_upstream = upstream.as_ref().filter(|_| !is_bypass_host(&host));
        let (remote, remote_leftover) = match use_upstream {
            None => {
                let addr = format_host_port(&host, port);
                match tokio::time::timeout(CONNECT_TIMEOUT, TcpStream::connect(&addr)).await {
                    Ok(Ok(tcp)) => {
                        let _ = tcp.set_nodelay(true);
                        (Box::new(tcp) as Box<dyn AsyncStream>, Vec::new())
                    }
                    Ok(Err(e)) => {
                        send_error(&mut client, "502 Bad Gateway", &e.to_string()).await;
                        return Ok(());
                    }
                    Err(_) => {
                        send_error(&mut client, "504 Gateway Timeout", "Direct connect timed out").await;
                        return Ok(());
                    }
                }
            }
            Some(up) if matches!(up.kind, UpstreamKind::Http | UpstreamKind::Https) => {
                match open_http_connect_tunnel(up, &inner.tls, &host, port).await {
                    Ok(v) => v,
                    Err(e) => {
                        send_error(&mut client, "502 Bad Gateway", &e.to_string()).await;
                        return Ok(());
                    }
                }
            }
            Some(up) => match open_socks5_tunnel(up, &host, port).await {
                Ok(s) => (s, Vec::new()),
                Err(e) => {
                    send_error(&mut client, "502 Bad Gateway", &e.to_string()).await;
                    return Ok(());
                }
            },
        };

        client
            .write_all(b"HTTP/1.1 200 Connection Established\r\n\r\n")
            .await?;
        let mut remote = remote;
        if !leftover.is_empty() {
            remote.write_all(&leftover).await?;
        }
        if !remote_leftover.is_empty() {
            client.write_all(&remote_leftover).await?;
        }
        pump_with_cancel(client, remote, gen_rx, !is_bypass_host(&host)).await?;
        return Ok(());
    }

    // Plain HTTP request forwarded through the local proxy
    let parsed = match Url::parse(&target) {
        Ok(u) => u,
        Err(_) => {
            send_error(&mut client, "400 Bad Request", "Expected absolute HTTP URL or CONNECT").await;
            return Ok(());
        }
    };
    let host = parsed
        .host_str()
        .unwrap_or("")
        .trim_matches(|c| c == '[' || c == ']')
        .to_string();
    let port = parsed.port_or_known_default().unwrap_or(80);
    let mut origin_form = parsed.path().to_string();
    if origin_form.is_empty() {
        origin_form.push('/');
    }
    if let Some(q) = parsed.query() {
        origin_form.push('?');
        origin_form.push_str(q);
    }

    let use_upstream = upstream.as_ref().filter(|_| !is_bypass_host(&host));
    let mut remote: Box<dyn AsyncStream> = match use_upstream {
        None => {
            let addr = format_host_port(&host, port);
            match tokio::time::timeout(CONNECT_TIMEOUT, TcpStream::connect(&addr)).await {
                Ok(Ok(tcp)) => {
                    let _ = tcp.set_nodelay(true);
                    Box::new(tcp)
                }
                Ok(Err(e)) => {
                    send_error(&mut client, "502 Bad Gateway", &e.to_string()).await;
                    return Ok(());
                }
                Err(_) => {
                    send_error(&mut client, "504 Gateway Timeout", "Direct HTTP connect timed out").await;
                    return Ok(());
                }
            }
        }
        Some(up) if matches!(up.kind, UpstreamKind::Http | UpstreamKind::Https) => {
            match connect_upstream_stream(up, &inner.tls).await {
                Ok(s) => s,
                Err(e) => {
                    send_error(&mut client, "502 Bad Gateway", &e.to_string()).await;
                    return Ok(());
                }
            }
        }
        Some(up) => match open_socks5_tunnel(up, &host, port).await {
            Ok(s) => s,
            Err(e) => {
                send_error(&mut client, "502 Bad Gateway", &e.to_string()).await;
                return Ok(());
            }
        },
    };

    let rewritten = match use_upstream {
        Some(up) if matches!(up.kind, UpstreamKind::Http | UpstreamKind::Https) => {
            let auth = up.auth_header();
            rewrite_http_request(&head, &target, auth.as_deref())
        }
        _ => rewrite_http_request(&head, &origin_form, None),
    };
    remote.write_all(&rewritten).await?;
    if !leftover.is_empty() {
        remote.write_all(&leftover).await?;
    }
    pump_with_cancel(client, remote, gen_rx, !is_bypass_host(&host)).await?;
    Ok(())
}

/// Probes an upstream proxy by establishing a real tunnel to api.ipify.org:443.
pub async fn probe_upstream(upstream: &UpstreamProxy, tls: &TlsConnector) -> Result<u64> {
    let start = std::time::Instant::now();
    let mut remote = match upstream.kind {
        UpstreamKind::Http | UpstreamKind::Https => {
            open_http_connect_tunnel(upstream, tls, "api.ipify.org", 443).await?.0
        }
        UpstreamKind::Socks5 => open_socks5_tunnel(upstream, "api.ipify.org", 443).await?,
    };
    let _ = remote.shutdown().await;
    Ok(start.elapsed().as_millis() as u64)
}
