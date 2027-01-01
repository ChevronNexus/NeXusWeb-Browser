<div align="center">

<img src="assets/banner.png" alt="NeXusWeb Banner" width="100%" style="border-radius: 12px; margin-bottom: 18px;" />

<br/>

<img src="assets/nexusweb-logo.png" alt="NeXusWeb Browser Logo" width="132" height="132" style="border-radius: 50%;" />

# 🌐 NeXusWeb Browser — V11.5.0
### **Bundled Chromium 158 (CEF) + Native Rust Host**
*Built by **Chevron Nexus Software Private Limited** — [www.ChevronNexus.com](https://www.ChevronNexus.com)*

<br/>

[![Version](https://img.shields.io/badge/version-V11.5.0%20CEF%20158%20%2B%20Rust-00d4ff?style=for-the-badge)](https://github.com/ChevronNexus/NeXusWeb-Browser/tree/v11.5)
[![V11.0.0 Main](https://img.shields.io/badge/tauri%20edition-v11.0.0-38bdf8?style=for-the-badge)](https://github.com/ChevronNexus/NeXusWeb-Browser/tree/main)
[![Electron Final](https://img.shields.io/badge/electron%20final-v10.5.5-2ea44f?style=for-the-badge)](https://github.com/ChevronNexus/NeXusWeb-Browser/releases/tag/v10.5.5)
[![License](https://img.shields.io/badge/license-MIT%20%2F%20Sovereign-f97316?style=for-the-badge)](LICENSE)
[![Telemetry](https://img.shields.io/badge/telemetry-ZERO-blueviolet?style=for-the-badge)](#privacy--local-storage)

<p align="center">
  <b>NeXusWeb V11.5.0</b> replaces the OS WebView2 dependency with a bundled, sandboxed <b>Chromium 158 (CEF) + Rust</b> engine.<br/>
  Zero Microsoft Edge / WebView2 processes, real AdBlock &amp; YouTube Ad-Shield, native CRX3/CRX2 Chrome Web Store extensions, BYO WireGuard <code>.conf</code> support, and a true RAM-only Private Den.
</p>

[**Website**](https://www.ChevronNexus.com) • [**Why CEF 158**](#why-we-built-v1150) • [**What's in V11.5.0**](#whats-new-in-v1150) • [**Build from Source**](#build-from-source) • [**V11.5.5 Ventura Plan**](V11.5.5_MACOS_PLAN.md)

</div>

---

## Why We Built V11.5.0

V11.0.0 (preserved on [`main`](https://github.com/ChevronNexus/NeXusWeb-Browser/tree/main)) proved the Rust core, SQLite WAL storage, and zero-restart proxy relay — but still relied on Windows **WebView2** (`msedgewebview2.exe`), which limited Chrome Web Store extension support, network-level ad blocking, and cross-platform portability.

**V11.5.0** bundles **Chromium 158 (`cef-rs` + Windows sandbox)** directly inside a native Rust host while keeping the exact NeXusWeb frameless React 18 UI and developer tools.

---

## What's New in V11.5.0

* **⚡ Sandboxed Chromium 158 (`cef-rs`) + Rust Host (`src-cef/`):**
  * **Zero `msedgewebview2.exe` dependency:** Self-contained Chromium 158 runtime with hardware GPU sandbox enabled (`no_sandbox: 0`) and exit-code `38` auto-de-elevation handling.
  * **Origin-Locked `nexusui://` IPC:** Custom scheme serves the React UI shell and restricts `nexusui://app/__ipc/*` strictly to registered shell browser IDs (web origins receive HTTP 403 / `Failed to fetch`).
  * **Overlay-Managed Multi-Tab & Split View:** Tabs mount via `OverlayController` (`ALLOY` Views on Chromium 158) so the top tab/address bar, right drawers, and status bar stay crisp above web content.
* **🛡️ Built-in AdBlock, YouTube Ad-Shield & GPC/DNT (`adblock.rs` + `adblock_inject.js`):**
  * Network domain + path filtering (`Off | Standard | Strict`) with automatic exemption for Google Sign-In, Cloudflare Turnstile, reCAPTCHA, hCaptcha, `localhost`/LAN, and `googlevideo.com`.
  * YouTube Video Ad-Shield, Anti-Adblock Defuser, cosmetic CSS filtering, and live `Sec-GPC: 1` / `DNT: 1` headers.
* **🧩 Native Extensions & Direct Web Store Install (`extensions.rs`):**
  * CRX3/CRX2 header parsing, pure-Rust ZIP-slip / symlink / size-bomb validation, unpacked folder install, toggle ON/OFF, removal, and **Open UI** tab launching.
  * Direct **"Add to Chrome"** button hook on Chrome Web Store & Edge Add-ons pages *(note: newly installed extensions require a restart to register with `--load-extension`)*.
* **🔐 BYO WireGuard & WebRTC Leak Control (`wireguard.rs`):**
  * Import, validate, list, activate, and remove user-provided WireGuard `.conf` profiles with secret zeroization (`Zeroizing`) and zero `PrivateKey`/`PresharedKey` leakage to UI/logs.
  * Live `webrtc.ip_handling_policy` switching + zero-restart local Rust HTTP/HTTPS/SOCKS5 proxy relay.
* **🕵️ True RAM-Only Private Den:**
  * Opens an independent frameless window (`?private=1`) with an in-memory CEF `RequestContext` (`cache_path: ""`, `persist_session_cookies: 0`), VPN-only Control Center, blocked persistent downloads/bookmarks/settings/vault/history/extension mutations, and instant wipe on exit.
* **🚀 Productivity & Low-RAM Controls:**
  * Real Browser Task Manager (`Shift+Esc`), inactive tab hibernation + auto-wake on switch, native `Ctrl+F` find-in-page, Reader View extractor, uploaded custom image/GIF wallpapers (`nexusui://app/__wallpaper/`), and **16 passing Rust unit tests**.

---

## Architecture at a Glance

```text
┌──────────────────────────────────────────────────────────────────────┐
│                   Frameless React 18 UI Shell (src/)                 │
│ UnifiedHeader • AddressBar • SplitBar • Settings • QuickToolsDrawer  │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ nexusui://app/__ipc/<cmd> (browser-ID locked)
┌──────────────────────────────────▼───────────────────────────────────┐
│                    Rust Core + CEF 158 (src-cef/)                    │
│  lib.rs        → Sandboxed CEF init, proxy/extension flags, session  │
│  scheme.rs     → nexusui:// UI, __wallpaper/, & async IPC dispatcher │
│  state.rs      → Overlay tabs, Split View, RAM-only Private Den      │
│  adblock.rs    → Request/path filter + YouTube Ad-Shield + GPC/DNT   │
│  extensions.rs → CRX3/CRX2 + ZIP-slip validator + Open UI resolver   │
│  wireguard.rs  → BYO WireGuard .conf manager (zeroized secrets)      │
│  proxy_relay.rs→ Zero-restart HTTP/HTTPS/SOCKS5 relay + IP probe     │
│  storage.rs    → SQLite WAL + OS keyring Vault & offline TOTP 2FA    │
└──────────────────────────────────────────────────────────────────────┘
```

---

## Repository Layout (`v11.5` Branch)

```text
NeXusWeb-Browser/
├── .github/workflows/build.yml   # Windows CI build, Rust unit tests & stripped bundle
├── docs/                         # Privacy Policy, Terms & early notes
├── packaging/                    # strip_release.ps1, build_manifest.ps1 & CI matrix template
├── src/                          # React 18 UI, assets, styles & cefNexus IPC bridge
├── src-cef/                      # Rust + CEF 158 host (Cargo.toml, src/*.rs)
├── V11.5.0_PLAN.md               # V11.5.0 engineering plan & verified checklist
├── V11.5.5_MACOS_PLAN.md         # Next milestone: macOS 13+ (Ventura+) & Linux CI plan
├── index.html
├── package.json
└── vite.config.js
```

---

## Build from Source (Windows x64)

### Prerequisites
* [Node.js](https://nodejs.org/) v18 or v20+
* [Rust](https://rustup.rs/) with MSVC toolchain (`x86_64-pc-windows-msvc`)
* Visual Studio 2022 Build Tools (`Desktop development with C++`, CMake, Ninja)

### Commands
```powershell
git clone -b v11.5 https://github.com/ChevronNexus/NeXusWeb-Browser.git
cd NeXusWeb-Browser

# 1. Build React UI
npm install
npm run build

# 2. Run Rust unit tests (AdBlock, CRX/ZIP-slip, WireGuard)
cargo test --lib --manifest-path src-cef/Cargo.toml

# 3. Build CEF 158 + Rust host (downloads CEF 158 binary SDK on first run)
cargo build --release --manifest-path src-cef/Cargo.toml
```
*(Run `packaging/strip_release.ps1` after assembling the `dist/` & `locales/en-US.pak` folder to produce the lean ~377 MB portable bundle.)*

---

## Privacy & Local Storage

* **Zero telemetry:** No analytics SDKs, crash beacons, or tracking dispatchers.
* **Local SQLite WAL:** Normal profiles store bookmarks, history, notes, settings, extensions, and wallpapers under `%LOCALAPPDATA%\ChevronNexus\NeXusWeb-V11.5`.
* **RAM-only Private Den:** Uses an in-memory CEF `RequestContext` and rejects persistent SQLite/vault/extension/download writes.
* **Relay & BYO WireGuard honesty:** Public proxy presets route via third-party relays (avoid for banking/sensitive logins); WireGuard `.conf` profiles require the user's own VPN server & OS WireGuard client (`wireguard.com/install`).

---

## What's Next: V11.5.5

See [`V11.5.5_MACOS_PLAN.md`](V11.5.5_MACOS_PLAN.md) for the upcoming cross-platform milestone targeting **macOS 13+ (Ventura and later)** (`.app` / `.dmg` for Apple Silicon & Intel), Linux `.AppImage` / `.deb`, and Windows `/SILENT /UPDATE` CEF installer packaging.

---

## Legal & Contact

* 📄 [Privacy Policy](docs/Privacy%20Policy.txt) • [Terms & Conditions](docs/Terms&Conditions.txt) • [License](LICENSE)
* 🔒 [Security Policy](SECURITY.md) • [Contributing](CONTRIBUTING.md)

<div align="center">

<img src="assets/chevronnexus-logo.png" alt="Chevron Nexus Logo" width="88" height="88" style="border-radius: 12px; margin: 10px 0;" />

**Chevron Nexus Software Private Limited** — India  
[www.ChevronNexus.com](https://www.ChevronNexus.com) • [Mr.Ray_Mond@outlook.com](mailto:Mr.Ray_Mond@outlook.com)

© 2027 Chevron Nexus Software Private Limited. All Rights Reserved.

</div>
