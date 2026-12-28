use anyhow::{bail, Result};
use serde_json::Value;
use std::collections::HashMap;
use std::net::SocketAddr;
use std::process::Command;
use std::time::Duration;
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
use tokio::net::TcpStream;

const COMMON_DEV_PORTS: &[u16] = &[
    1420, 3000, 3001, 4173, 4200, 5000, 5173, 5174, 5500, 8000, 8080, 8081, 8888, 9000, 9222,
];

pub async fn scan_dev_ports() -> Value {
    let mut handles = Vec::with_capacity(COMMON_DEV_PORTS.len());
    for &port in COMMON_DEV_PORTS {
        handles.push(tokio::spawn(async move {
            let addr = SocketAddr::from(([127, 0, 0, 1], port));
            let open = tokio::time::timeout(Duration::from_millis(120), TcpStream::connect(addr))
                .await
                .map(|r| r.is_ok())
                .unwrap_or(false);
            if open {
                Some(serde_json::json!({
                    "port": port,
                    "url": format!("http://127.0.0.1:{}", port),
                    "protocol": "http",
                    "label": guess_port_label(port),
                }))
            } else {
                None
            }
        }));
    }

    let mut found = Vec::new();
    for handle in handles {
        if let Ok(Some(item)) = handle.await {
            found.push(item);
        }
    }
    serde_json::json!(found)
}

fn guess_port_label(port: u16) -> &'static str {
    match port {
        1420 => "Tauri / Vite",
        3000 | 3001 => "Node / React / Next.js",
        4173 => "Vite Preview",
        4200 => "Angular",
        5000 => "Flask / .NET / API",
        5173 | 5174 => "Vite Dev Server",
        5500 => "Live Server",
        8000 => "Python / Django / FastAPI",
        8080 | 8081 => "HTTP Proxy / Dev API",
        8888 => "Jupyter",
        9000 => "PHP-FPM / Sonar / API",
        9222 => "CDP Debug Port",
        _ => "Local Server",
    }
}

pub fn list_detailed_ports() -> Value {
    let mut sys = System::new();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        ProcessRefreshKind::new().with_memory(),
    );

    let listeners = collect_tcp_listeners();
    let mut out = Vec::new();
    let mut seen = HashMap::<(u16, u32), bool>::new();

    for (port, pid) in listeners {
        if seen.insert((port, pid), true).is_some() {
            continue;
        }
        let proc_info = sys.process(Pid::from_u32(pid));
        let name = proc_info
            .map(|p| p.name().to_string_lossy().to_string())
            .unwrap_or_else(|| "unknown".to_string());
        let mem_mb = proc_info
            .map(|p| (p.memory() as f64) / (1024.0 * 1024.0))
            .unwrap_or(0.0);

        out.push(serde_json::json!({
            "port": port,
            "pid": pid,
            "processName": name,
            "memoryMB": (mem_mb * 10.0).round() / 10.0,
            "protocol": "TCP",
            "url": format!("http://127.0.0.1:{}", port),
        }));
    }

    out.sort_by_key(|v| v.get("port").and_then(|p| p.as_u64()).unwrap_or(0));
    serde_json::json!(out)
}

#[cfg(target_os = "windows")]
fn collect_tcp_listeners() -> Vec<(u16, u32)> {
    let Ok(output) = Command::new("netstat").args(["-ano", "-p", "tcp"]).output() else {
        return Vec::new();
    };
    let text = String::from_utf8_lossy(&output.stdout);
    let mut res = Vec::new();
    for line in text.lines() {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() >= 5 && cols[0].eq_ignore_ascii_case("TCP") && cols[3].eq_ignore_ascii_case("LISTENING") {
            if let (Some(port_str), Ok(pid)) = (cols[1].rsplit(':').next(), cols[4].parse::<u32>()) {
                if let Ok(port) = port_str.parse::<u16>() {
                    res.push((port, pid));
                }
            }
        }
    }
    res
}

#[cfg(not(target_os = "windows"))]
fn collect_tcp_listeners() -> Vec<(u16, u32)> {
    let mut res = Vec::new();
    if let Ok(output) = Command::new("lsof")
        .args(["-iTCP", "-sTCP:LISTEN", "-P", "-n"])
        .output()
    {
        let text = String::from_utf8_lossy(&output.stdout);
        for line in text.lines().skip(1) {
            let cols: Vec<&str> = line.split_whitespace().collect();
            if cols.len() >= 9 {
                let pid = cols[1].parse::<u32>().unwrap_or(0);
                if let Some(port_part) = cols[8].rsplit(':').next() {
                    if let Ok(port) = port_part.parse::<u16>() {
                        if pid > 0 {
                            res.push((port, pid));
                        }
                    }
                }
            }
        }
    }
    res
}

pub fn kill_pid(pid: u32) -> Result<Value> {
    if pid <= 4 {
        bail!("Refusing to terminate protected system PID {}", pid);
    }
    if pid == std::process::id() {
        bail!("Refusing to terminate nexusd itself");
    }

    let mut sys = System::new();
    let target = Pid::from_u32(pid);
    sys.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[target]),
        ProcessRefreshKind::new(),
    );

    if let Some(proc_ref) = sys.process(target) {
        let ok = proc_ref.kill();
        return Ok(serde_json::json!({
            "success": ok,
            "pid": pid,
        }));
    }
    Ok(serde_json::json!({
        "success": false,
        "pid": pid,
        "error": "Process not found",
    }))
}

pub fn system_stats() -> Value {
    let mut sys = System::new();
    sys.refresh_memory();
    let self_pid = Pid::from_u32(std::process::id());
    sys.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[self_pid]),
        ProcessRefreshKind::new().with_memory(),
    );

    let total_mb = sys.total_memory() / (1024 * 1024);
    let free_mb = sys.available_memory() / (1024 * 1024);
    let daemon_mb = sys
        .process(self_pid)
        .map(|p| (p.memory() as f64) / (1024.0 * 1024.0))
        .unwrap_or(0.0);

    serde_json::json!({
        "appUsageMB": (daemon_mb * 10.0).round() / 10.0,
        "daemonUsageMB": (daemon_mb * 10.0).round() / 10.0,
        "totalSystemMB": total_mb,
        "freeSystemMB": free_mb,
        "isLowRamMode": true,
    })
}
