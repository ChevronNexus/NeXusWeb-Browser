use anyhow::{anyhow, bail, Result};
use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

const MAX_TERMINALS: usize = 16;

struct TerminalSession {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn portable_pty::Child + Send>,
}

#[derive(Clone, Default)]
pub struct TerminalManager {
    sessions: Arc<Mutex<HashMap<String, TerminalSession>>>,
}

impl TerminalManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create(&self, app: AppHandle, win_label: String, id: &str, cols: u16, rows: u16) -> Result<()> {
        let id = id.trim();
        if id.is_empty() {
            bail!("Terminal session id is required");
        }
        let mut map = self
            .sessions
            .lock()
            .map_err(|_| anyhow!("Terminal map lock poisoned"))?;
        if map.contains_key(id) {
            return Ok(());
        }
        if map.len() >= MAX_TERMINALS {
            bail!("Maximum concurrent terminal sessions ({}) reached", MAX_TERMINALS);
        }

        let pty_system = native_pty_system();
        let pair = pty_system.openpty(PtySize {
            rows: rows.clamp(5, 300),
            cols: cols.clamp(10, 500),
            pixel_width: 0,
            pixel_height: 0,
        })?;

        let cmd = default_shell_command();
        let child = pair.slave.spawn_command(cmd)?;
        drop(pair.slave);

        let mut reader = pair.master.try_clone_reader()?;
        let writer = pair.master.take_writer()?;

        let session_id = id.to_string();
        std::thread::spawn(move || {
            let mut buf = [0u8; 4096];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        let chunk = String::from_utf8_lossy(&buf[..n]).to_string();
                        let _ = app.emit_to(
                            &win_label,
                            "nexus-terminal-data",
                            serde_json::json!({ "id": session_id, "data": chunk }),
                        );
                    }
                    Err(_) => break,
                }
            }
            let _ = app.emit_to(
                &win_label,
                "nexus-terminal-exit",
                serde_json::json!({ "id": session_id }),
            );
        });

        map.insert(
            id.to_string(),
            TerminalSession {
                master: pair.master,
                writer,
                child,
            },
        );
        Ok(())
    }

    pub fn write(&self, id: &str, data: &str) -> Result<()> {
        let mut map = self
            .sessions
            .lock()
            .map_err(|_| anyhow!("Terminal map lock poisoned"))?;
        let Some(session) = map.get_mut(id) else {
            bail!("Unknown terminal session: {}", id);
        };
        session.writer.write_all(data.as_bytes())?;
        session.writer.flush()?;
        Ok(())
    }

    pub fn resize(&self, id: &str, cols: u16, rows: u16) -> Result<()> {
        let map = self
            .sessions
            .lock()
            .map_err(|_| anyhow!("Terminal map lock poisoned"))?;
        let Some(session) = map.get(id) else {
            bail!("Unknown terminal session: {}", id);
        };
        session.master.resize(PtySize {
            rows: rows.clamp(5, 300),
            cols: cols.clamp(10, 500),
            pixel_width: 0,
            pixel_height: 0,
        })?;
        Ok(())
    }

    pub fn destroy(&self, id: &str) -> Result<()> {
        let mut map = self
            .sessions
            .lock()
            .map_err(|_| anyhow!("Terminal map lock poisoned"))?;
        if let Some(mut session) = map.remove(id) {
            let _ = session.child.kill();
        }
        Ok(())
    }
}

fn default_shell_command() -> CommandBuilder {
    #[cfg(target_os = "windows")]
    {
        let mut cmd = CommandBuilder::new("powershell.exe");
        cmd.arg("-NoLogo");
        cmd
    }
    #[cfg(not(target_os = "windows"))]
    {
        let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".to_string());
        CommandBuilder::new(shell)
    }
}
