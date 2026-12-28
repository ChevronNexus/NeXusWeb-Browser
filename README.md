<div align="center">

<img src="assets/banner.png" alt="NeXusWeb Banner" width="100%" style="border-radius: 12px; margin-bottom: 18px;" />

<br/>

<img src="assets/nexusweb-logo.png" alt="NeXusWeb Browser Logo" width="132" height="132" style="border-radius: 50%;" />

# 🌐 NeXusWeb Browser — V11.0.0
### **Local-First Developer Browser & Privacy Client**
*Built by **Chevron Nexus Software Private Limited** — [www.ChevronNexus.com](https://www.ChevronNexus.com)*

<br/>

[![Version](https://img.shields.io/badge/version-V11.0.0%20Tauri%20%2B%20Rust-00d4ff?style=for-the-badge)](https://github.com/ChevronNexus/NeXusWeb-Browser)
[![Previous Stable](https://img.shields.io/badge/electron%20final-v10.5.5-2ea44f?style=for-the-badge)](https://github.com/ChevronNexus/NeXusWeb-Browser/releases/tag/v10.5.5)
[![Backend](https://img.shields.io/badge/core-Rust%20%2B%20Tauri%202-f97316?style=for-the-badge)](#architecture-at-a-glance)
[![License](https://img.shields.io/badge/license-MIT%20%2F%20Sovereign-38bdf8?style=for-the-badge)](LICENSE)
[![Telemetry](https://img.shields.io/badge/telemetry-ZERO-blueviolet?style=for-the-badge)](#privacy--local-storage)

<p align="center">
  <b>NeXusWeb V11.0.0</b> leaves Electron 28 behind and moves the browser host to <b>Rust + Tauri 2</b>.<br/>
  Same frameless React UI and dev tools you already know — now backed by SQLite WAL, a zero-restart Rust proxy relay, an isolated Private Den, and a ~8.5 MB native binary.
</p>

[**Website**](https://www.ChevronNexus.com) • [**Why V11**](#why-we-left-electron) • [**What's in V11.0.0**](#whats-new-in-v1100) • [**Build from Source**](#build-from-source) • [**Shortcuts**](#keyboard-shortcuts) • [**V11.5 Roadmap**](#next-up-v1150)

</div>

---

## Why We Left Electron

V10.5.5 (still preserved on [`stable-v10.5.5`](https://github.com/ChevronNexus/NeXusWeb-Browser/tree/stable-v10.5.5) and [GitHub Releases](https://github.com/ChevronNexus/NeXusWeb-Browser/releases/tag/v10.5.5)) was the final Electron 28 release. Moving off Electron wasn't about chasing a trend — two real-world walls forced the jump:

1. **Outdated Chromium (120):** Electron 28 shipped Chromium 120, which Google Sign-In (`accounts.google.com`) and modern anti-bot checks started rejecting outright.
2. **Baseline Memory Floor:** Even with Low-RAM flags and `app.asar` trimming, Electron carried a ~200 MB+ multi-process floor before you even opened real work.

**V11.0.0** keeps the exact React 18 UI (`UnifiedHeader`, `AddressBar`, `SettingsPanel`, `QuickToolsDrawer`, `DevSuite`) and rewrites the host layer in **Rust** (`Tauri 2` + `WebView2` on Windows).

---

## What's New in V11.0.0

* **🦀 Native Rust Host (`~8.5 MB` Binary):** Replaces the Electron/Node main process with Rust (`tokio`, `rusqlite` in WAL mode, `portable-pty`, `sysinfo`, `rustls`, `keyring`).
* **🕵️ Isolated Private Den + VPN-Only Control Center:**
  * Opens in its own independent window with a dedicated temporary profile directory (wiped with retries on close).
  * Scoped `emit_to` events, zero history/bookmarks/notes/settings writes, and Private Den URLs redacted from logs.
  * Control Center inside Private Den shows **VPN / Proxy + Wipe & Exit** only — no Utilities or DevSuite clutter.
* **⚡ Zero-Restart Local Rust Proxy Relay:** Switch between **Direct**, opt-in public relays, or your own `http://`, `https://`, and `socks5://` proxy live without restarting the browser.
* **🧭 Network Modes That Actually Enforce (`Normal | LAN | Strict | Dev`):** Per-window navigation checks blocking external hosts in `Strict` mode and non-private IPs in `LAN` mode.
* **⚙️ Redesigned Settings:** 6 grouped categories, 16 views, live cross-section search, and JSON export/import.
* **🛠️ Full DevSuite Carried Over:**
  * Embedded multi-tab PTY terminal (`portable-pty` + `@xterm/xterm`)
  * Localhost Port Radar + PID killer
  * REST & GraphQL API Workbench + `.env` workspace reader
  * Password Vault (OS keyring + AES/PBKDF2 + unbiased generator) & offline RFC 6238 TOTP 2FA QR
  * Multi-pane Split View, Bookmarks, History, ScratchPad, and Universal File Viewer (`PDF`, `DOCX`, `Markdown`, `HEIC`, media)

---

## Architecture at a Glance

```text
┌───────────────────────────────────────────────────────────────────┐
│                  Frameless React 18 Shell (src/)                  │
│   UnifiedHeader • AddressBar • SplitBar • Settings • DevSuite     │
└───────────────────────────────┬───────────────────────────────────┘
                                │ window.nexus (src/bridge/tauriNexus.js)
┌───────────────────────────────▼───────────────────────────────────┐
│                     Rust Core (src-tauri/src/)                    │
│  tabs.rs         → Multi-tab WebView2 child views & Private Den   │
│  storage.rs      → SQLite WAL (bookmarks, history, notes, prefs)  │
│  proxy_relay.rs  → Local HTTP/HTTPS/SOCKS5 relay (zero restart)   │
│  vault.rs/totp.rs→ OS Keyring vault + offline Base32 TOTP 2FA     │
│  terminal.rs     → Native PTY sessions (portable-pty)             │
│  ports.rs        → Active dev server & PID scanner                │
│  downloader.rs   → Multi-part / resumable file downloads          │
└───────────────────────────────────────────────────────────────────┘
```

---

## Repository Layout

```text
NeXusWeb-Browser/
├── .github/                  # CI workflow (build.yml) & issue/PR templates
├── assets/                   # Logos & README banner
├── docs/                     # Architecture notes, Privacy Policy, Terms
├── src/                      # React 18 UI, themes, components & tauriNexus bridge
├── src-tauri/                # Rust backend (Cargo.toml, tauri.conf.json, src/*.rs)
├── index.html
├── package.json
└── vite.config.js
```

---

## Build from Source

> [!NOTE]
> **Packages & Installers:** Source code for `V11.0.0` lives here on `main`. Prebuilt release installers are published separately on [GitHub Releases](https://github.com/ChevronNexus/NeXusWeb-Browser/releases). If you want the older Electron edition, check out the [`stable-v10.5.5`](https://github.com/ChevronNexus/NeXusWeb-Browser/tree/stable-v10.5.5) branch.

### Prerequisites (Windows 10/11 x64)
* [Node.js](https://nodejs.org/) v18 or v20+
* [Rust](https://rustup.rs/) (`stable` toolchain) + Microsoft C++ Build Tools (MSVC)
* Microsoft Edge WebView2 Runtime (preinstalled on Windows 10/11)

### Commands
```bash
git clone https://github.com/ChevronNexus/NeXusWeb-Browser.git
cd NeXusWeb-Browser

# 1. Install frontend dependencies & build the React shell
npm install
npm run build

# 2. Build the Rust / Tauri 2 host
cargo build --release --manifest-path src-tauri/Cargo.toml
```

---

## Privacy & Local Storage

* **Zero telemetry:** No analytics SDKs, crash reporters, or background pings leave your machine.
* **Local SQLite WAL:** Bookmarks, history, notes, and settings live locally in `%LOCALAPPDATA%`.
* **Relay honesty:** Public relay presets route through third-party proxies — fine for quick checks, **not** recommended for banking or sensitive logins. Use Direct or your own trusted proxy for sensitive traffic.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| <kbd>Ctrl</kbd> + <kbd>T</kbd> / <kbd>Ctrl</kbd> + <kbd>W</kbd> | New tab / Close active tab |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>N</kbd> | Open **Private Den** |
| <kbd>Ctrl</kbd> + <kbd>L</kbd> | Focus address bar |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> | Command Palette |
| <kbd>Ctrl</kbd> + <kbd>\\</kbd> | Toggle Split View |
| <kbd>Ctrl</kbd> + <kbd>\`</kbd> | Toggle embedded terminal |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd> | Password & AutoFill Vault |
| <kbd>Ctrl</kbd> + <kbd>B</kbd> / <kbd>Ctrl</kbd> + <kbd>H</kbd> | Bookmarks / History |
| <kbd>Ctrl</kbd> + <kbd>J</kbd> | Downloads |
| <kbd>F12</kbd> | Open DevTools |

---

## Next Up: V11.5.0

V11.0.0 proved the Rust core, and **V11.5.0** is already in the works to drop the system WebView2 dependency completely:
* Bundled **Chromium 158 (CEF)** runtime — same engine on Windows, Linux, and macOS 14+
* Built-in network/path AdBlock + YouTube Ad-Shield + GPC/DNT
* Chrome Web Store `.crx` & unpacked extension manager
* BYO WireGuard `.conf` tunnel manager + true RAM-only Private Den (`cache_path: ""`)

---

## Legal & Contact

* 📄 [Privacy Policy](docs/Privacy%20Policy.txt) • [Terms & Conditions](docs/Terms&Conditions.txt) • [License](LICENSE)
* 🔒 [Security Policy](SECURITY.md) • [Contributing](CONTRIBUTING.md)

<div align="center">

<img src="assets/chevronnexus-logo.png" alt="Chevron Nexus Logo" width="88" height="88" style="border-radius: 12px; margin: 10px 0;" />

**Chevron Nexus Software Private Limited** — India  
[www.ChevronNexus.com](https://www.ChevronNexus.com) • [Mr.Ray_Mond@outlook.com](mailto:Mr.Ray_Mond@outlook.com)

© 2026 Chevron Nexus Software Private Limited. All Rights Reserved.

</div>
