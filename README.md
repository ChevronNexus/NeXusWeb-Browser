<div align="center">

<img src="assets/banner.png" alt="NeXusWeb Banner" width="100%" style="border-radius: 12px; margin-bottom: 20px;" />

<br/>

<img src="assets/nexusweb-logo.png" alt="NeXusWeb Browser Logo" width="140" height="140" style="border-radius: 50%;" />

# 🌐 NeXusWeb Browser (V10.5.5 — Final Electron Edition)
### **Sovereign Privacy-First Web Infrastructure & Developer Browser**
*Crafted by **Chevron Nexus Software Private Limited** — [www.ChevronNexus.com](https://www.ChevronNexus.com)*

<br/>

[![Version](https://img.shields.io/badge/stable-v10.5.5_Final_Electron-00d4ff.svg?style=for-the-badge&logo=electron)](https://github.com/ChevronNexus/NeXusWeb-Browser/releases/tag/v10.5.5)
[![Next](https://img.shields.io/badge/next-V11_Coming_Soon-7c3aed.svg?style=for-the-badge&logo=rust)](#-whats-next-nexusweb-v11-coming-soon)
[![Platform](https://img.shields.io/badge/platform-Windows%20|%20Linux%20|%20macOS%20(V11.5)-0078D6.svg?style=for-the-badge&logo=windows)](https://github.com/ChevronNexus/NeXusWeb-Browser)
[![License](https://img.shields.io/badge/license-MIT%20%2F%20Sovereign-2ea44f.svg?style=for-the-badge)](LICENSE)
[![Zero Telemetry](https://img.shields.io/badge/telemetry-ZERO%20(100%25%20Private)-blueviolet.svg?style=for-the-badge)](#-core-architectural-philosophy)

<p align="center">
  <b>NeXusWeb</b> is a sovereign web browser engineered for developers, power users, and privacy-first workflows.<br/>
  <b>V10.5.5</b> is the final, hardened <b>Electron 28 (Chromium 120)</b> release — featuring lean packaging, DPAPI-encrypted local secrets, offline RFC 6238 2FA, WebSocket sync, sanitized Reader View, real tab hibernation, and honest Low-RAM telemetry — as development shifts to <b>NeXusWeb V11</b>.
</p>

[**Website**](https://www.ChevronNexus.com) • [**Download v10.5.5**](https://github.com/ChevronNexus/NeXusWeb-Browser/releases/tag/v10.5.5) • [**V10.5.5 Highlights**](#-v1055-final-electron-edition-highlights) • [**Prototypes Matrix**](#-complete-prototype-evolution-matrix-v1-to-v1055) • [**V11 Coming Soon**](#-whats-next-nexusweb-v11-coming-soon) • [**Privacy Policy**](docs/Privacy%20Policy.txt) • [**Terms**](docs/Terms&Conditions.txt)

</div>

---

## 📑 Table of Contents
- [🏛️ Core Architectural Philosophy](#️-core-architectural-philosophy)
- [📜 Complete Prototype Evolution Matrix (V1 to V10.5.5)](#-complete-prototype-evolution-matrix-v1-to-v1055)
- [🚀 V10.5.5 (Final Electron Edition) Highlights](#-v1055-final-electron-edition-highlights)
- [⚠️ Known Electron 28 Limitations (Addressed in V11)](#️-known-electron-28-limitations-addressed-in-v11)
- [🔄 ChevronNexus Sync Engine](#-chevronnexus-sync-engine)
- [🛠️ Integrated Developer Workbenches](#️-integrated-developer-workbenches)
- [🧭 What's Next: NeXusWeb V11 (Coming Soon)](#-whats-next-nexusweb-v11-coming-soon)
- [💻 Quick Start & Installation](#-quick-start--installation)
- [⌨️ Global Keyboard Shortcuts Reference](#️-global-keyboard-shortcuts-reference)
- [⚖️ Privacy, Security & Legal Compliance](#️-privacy-security--legal-compliance)
- [🏢 About Chevron Nexus Software](#-about-chevron-nexus-software)

---

## 🏛️ Core Architectural Philosophy

NeXusWeb is built around **local-first digital sovereignty**:

> [!IMPORTANT]
> **Zero Built-in Telemetry:** NeXusWeb does not ship analytics beacons, profiling scripts, or telemetry dispatchers. Browsing history, bookmarks, notes, and saved credentials stay locally inside your OS user-data directory unless you explicitly enable Sync to a server you control.

* **🔒 Local-First Data Residency:** Atomic JSON storage with in-memory caching for bookmarks, history, notes, settings, and download history.
* **🔐 Encrypted Local Secrets (V10.5.5):** Password Vault entries, autofill profiles, sync tokens, and the embedded sync server's JWT secret are encrypted at rest via Electron `safeStorage` (Windows DPAPI).
* **🛡️ Client-Side Zero-Knowledge Sync:** Optional multi-device sync encrypts payloads client-side with **AES-256-GCM** using keys derived via **PBKDF2** (600,000 rounds).

---

## 📜 Complete Prototype Evolution Matrix (V1 to V10.5.5)

Across the project's Electron era, NeXusWeb evolved through 10 prototype generations *(this repository hosts the clean **V10.5.5** source at root; earlier prototype snapshots remain preserved in git history)*:

| Prototype | Version | Major Features & Architectural Milestones |
| :--- | :--- | :--- |
| **Prototype V1** | `v1.0.0` | **Genesis:** 3-Mode Network Architecture (*Strict Offline*, *Local Network*, *Developer Mode*), embedded PTY Terminal (`@xterm/xterm` + `node-pty`), localhost port scanner. |
| **Prototype V2** | `v2.0.0` | **Developer Workspace:** ScratchPad markdown notes, Media Panel & HUD, basic split view, download manager, find bar (`Ctrl+F`). |
| **Prototype V3** | `v3.0.0` | **Network Intelligence:** Command Palette (`Ctrl+K`), live Request Inspector, `.env` file reader, Reader Mode, persistent Bookmarks bar. |
| **Prototype V4** | `v4.0.0` | **API Workbenches:** REST/GraphQL API Workbench, Chrome Extension Loader (MV2/MV3), Theme Customizer, Resource Monitor. |
| **Prototype V5** | `v5.0.0` | **Glassmorphic UI & Sandbox:** Private Den ephemeral sandbox, QuickTools drawer, custom context menu, live viewport resizing. |
| **Stable V6.5** | `v6.5.0` | **Installer & Split Resizer:** Dynamic proportional split divider, native C# setup builder (`SetupInstaller.cs`), updater foundation. |
| **Prototype V7** | `v7.0.0` – `v7.5.0` | **DoH & Media Engine:** Encrypted DNS-over-HTTPS (DoH) profiles (`vpnEngine.js`), custom video player controls & PiP, HTML5 Fullscreen handling. |
| **Prototype V8** | `v8.1.0` – `v8.5.0` | **DevStudio & Performance:** Password & AutoFill Studio, YouTube ad skipper, Browser Task Manager, Media Casting, standalone WebApps, tab hibernation foundation. |
| **Prototype V9** | `v9.0.1` – `v9.6.0` | **Sovereign Sync:** Embedded `/command` dispatcher, WebSocket push design, 12-word recovery seed, TOTP 2FA scaffolding, multi-platform build scripts. |
| **Prototype V10** | `v10.0.0` – `v10.5.0` | **Universal File Viewer & Ecosystem:** Local file studio (PDF, DOCX, HEIC, Markdown, JSON, media), ChevronNexus Home (Pro) LAN server discovery, unified header & right bookmarks drawer. |
| **V10.5.5 *(Final Electron)*** | **`v10.5.5`** | **Security, Stability & Lean Release:** Cut `app.asar` from ~437 MB to **~58.8 MB** (installer **~135.4 MB**), unpacked & signed `node-pty`, DPAPI vault encryption, real offline Base32 TOTP 2FA + WebSocket sync + Send Tab, fixed proxy extension bridge auth, sanitized Reader View, real `about:blank` tab hibernation, Low-RAM & GPU Acceleration toggles, and honest `privateBytes` RAM reporting. |

---

## 🚀 V10.5.5 (Final Electron Edition) Highlights

* **Lean Packaging & Signed Terminal Backend:** Excluded ~332 MB of leftover legacy binaries from `app.asar` (`437.37 MB` → `58.83 MB`; setup `253.42 MB` → `135.40 MB`). Properly unpacked and Authenticode-signed `node-pty` binaries (`conpty.dll`, `OpenConsole.exe`, `winpty-agent.exe`, `winpty.dll`).
* **Low-RAM Telemetry & Controls:**
  * Status bar reports **non-duplicated `privateBytes`** across all Chromium processes instead of double-counting shared DLLs (hover for process count and working set).
  * **Turbo Low-RAM Mode** (`--max-old-space-size=512`, 64 MB caches, `--renderer-process-limit=3`, `--disable-gpu-shader-disk-cache` on Low-RAM mode or PCs ≤ 4.5 GB RAM).
  * **Hardware GPU Acceleration Toggle** in Performance Panel (saves ~150–220 MB GPU process RAM on low-end PCs after restart).
  * **Real Tab Hibernation:** Parks sleeping tabs at `about:blank`, protecting active, split-pane, pinned, audible, and exact-match whitelisted tabs, then restores URL and scroll position on wake.
* **Security & Injection Hardening:**
  * Password Vault and autofill profiles encrypted at rest with Windows DPAPI (`safeStorage`) with automatic migration from legacy plaintext JSON; RFC 4180 CSV import; exact domain/subdomain matching; unbiased `crypto.randomInt` generator.
  * Reader View sanitized with a strict `DOMParser` allowlist before rendering inside the Electron shell (plus duplicate-block extraction fix, entity-safe TTS/copy, persisted preferences, width/line-spacing/speed popover, and dedicated print window).
  * Fixed Chrome proxy extension bridge auth (`x-nexus-auth`), immediate `session.removeExtension` on disable/remove, `allowFileAccess: false` default, ZIP-slip guards across installer/updater/CRX extraction, `execFile` integer PID checks, HTML escaping in error pages, and single-instance locking.
  * Hardened HTTPS-only auto-updater with redirect limits, cancel support, and SHA-256 verification against release notes / `setup-manifest.json`.
* **Built-in Ad-Shield & YouTube Optimization:** Built-in domain/path blocklist with separate ad vs tracker counters, exact hostname whitelist matching, targeted cosmetic CSS, YouTube ad fast-forward/skipper (without removing global `.opened` menus), Ambient Mode defuser, and YouTube-scoped AV1 → VP9/H.264 decode preference.
* **Universal Local File Viewer:** Open PDF, DOCX (`mammoth`), Markdown, TXT, JSON, CSV, HEIC (`heic2any`), images, audio, and video locally with dialog-scoped file access.
* **Privacy & Routing Clarity:** Regional profiles in `vpnEngine.js` configure **encrypted DNS-over-HTTPS (DoH)** templates via `app.configureHostResolver`. Full IP tunneling uses your own HTTP/SOCKS5/PAC proxy or proxy Chrome extension.

---

## ⚠️ Known Electron 28 Limitations (Addressed in V11)

* **Google Sign-In:** Electron `28.3.3` embeds **Chromium 120** (late 2023). Google Sign-In (`accounts.google.com/v3/signin`) actively rejects outdated Chromium builds and embedded Electron `BrowserView` logins. Moving off Electron 28 is a primary goal for **NeXusWeb V11**.
* **Baseline Engine RAM:** Even with Low-RAM Mode and `privateBytes` reporting, Electron carries a multi-process baseline floor (~195–250 MB idle, higher with heavy tabs/DevTools).

---

## 🔄 ChevronNexus Sync Engine

* **Client-Side Zero-Knowledge E2EE:** AES-256-GCM encryption with PBKDF2 (600,000 rounds); encryption tokens and cached keys protected locally via `safeStorage` (DPAPI) so sync works across restarts without persisting the 12-word recovery phrase.
* **Hardened Embedded Sync Server (`127.0.0.1:8080`):**
  * Persistent JWT secret, active session verification on every request (revoked/wiped devices lose access immediately), and per-user ownership checks (IDOR protection).
  * **Offline Base32 RFC 6238 TOTP 2FA:** Secrets never leave your device (zero external QR API calls); verified with ±1 window HMAC-SHA1 and enforced on login.
  * Real `/api/sync/ws` WebSocket invalidations, `/api/sync/send-tab`, loopback-only CORS, 10 MB body cap, constant-time comparisons, and atomic DB writes.

---

## 🛠️ Integrated Developer Workbenches

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        NeXusWeb DevSuite                               │
├───────────────────┬───────────────────┬────────────────────────────────┤
│ ⚡ API Workbench  │ 🔌 Port Manager   │ 🔍 Request Inspector           │
│ REST & GraphQL    │ Detects 3000/5173 │ Real-time HTTP/HTTPS logger    │
│ 15s Timeout       │ Validated Kill    │ Per-Tab Cleanup on Close       │
├───────────────────┼───────────────────┼────────────────────────────────┤
│ 📝 ScratchPad     │ 💻 Dev Terminal   │ 🧩 Chrome Extensions           │
│ Multi-Tab Markdown│ Multi-tab node-pty│ Chrome/Edge Store + Unpacked   │
│ Per-URL Notes     │ PowerShell Default│ Live Unload + Proxy Auth Fix   │
└───────────────────┴───────────────────┴────────────────────────────────┘
```

---

## 🧭 What's Next: NeXusWeb V11 (Coming Soon)

> [!TIP]
> **NeXusWeb V11 is actively in development!**  
> **V10.5.5** is the final stable Electron 28 release — V11 replaces Electron internally with a lean **Rust** backend and modern Chromium engine while keeping 100% of NeXusWeb's frameless UI and developer tools.

| Milestone | Status | Planned Architecture & Highlights |
| :--- | :---: | :--- |
| **NeXusWeb V11.0.0** | `In Testing` | **Tauri 2 + Rust Core (`~8.5 MB` host binary):** Preserves the exact NeXusWeb frameless UI (`UnifiedHeader`, `AddressBar`, `Normal \| LAN \| Strict \| Dev`, `Split View`, `Bookmarks`, `Terminal`, `Port Manager`, `Vault`, offline `2FA QR`), SQLite WAL storage, real ephemeral **Private Den**, zero-restart local proxy relay, modern web compatibility (**Google Sign-In** & **Cloudflare Turnstile**), and significantly lower idle RAM/CPU with Working-Set compaction. |
| **NeXusWeb V11.5.0** | `Roadmap` | **ChevronNexus Built-in Chromium Runtime:** Replace system WebView2 with a bundled Chromium runtime across **Windows, Linux, and macOS 14+**, native **Chrome Web Store & Edge Add-ons** support, full **Built-in AdBlock & YouTube Ad-Shield Engine** (network/path filtering, auto-skip, anti-adblock defuser, cosmetic CSS, live stats), ChevronNexus-owned **WireGuard VPN/tunnel servers**, Reader View, Find-in-Page, screenshots, and opt-in WebRTC UDP leak control. |

### Seamless Upgrade from V10.5.5
Users running [**NeXusWeb v10.5.5**](https://github.com/ChevronNexus/NeXusWeb-Browser/releases/tag/v10.5.5) will receive V11 automatically through **Settings → Updates & Releases** once `v11.0.0` is published on GitHub Releases (HTTPS download, SHA-256 verification, silent upgrade, and automatic relaunch via `updater.exe`).

*(See [`docs/info.txt`](docs/info.txt) for early architecture notes.)*

---

## 📂 Repository Structure

```text
NeXusWeb-Browser/
├── .github/                  # Issue/PR templates & Windows build workflow (V10.5.5)
├── assets/                   # Banner & brand logos
├── docs/                     # info.txt, Privacy Policy & Terms & Conditions
├── electron/                 # Main process, IPC, sync engine, adblock, vault & DoH
├── scripts/                  # Packaging, C# installer/updater/uninstaller & signing scripts
├── src/                      # React 18 UI components, assets, styles & utils
├── capacitor.config.json     # Android packaging config
├── CONTRIBUTING.md
├── index.html
├── LICENSE
├── nexusweb.desktop          # Linux desktop entry
├── package.json
├── README.md
├── SECURITY.md
└── vite.config.js
```

---

## 💻 Quick Start & Installation

### Prerequisites
* [Node.js](https://nodejs.org/) v18.0+ or v20.0+
* [Git](https://git-scm.com/)
* Windows 10/11 (with .NET Framework 4.5+ for native C# setup/uninstaller/updater builds) or Linux x64

### 1. Clone & Run
```bash
git clone https://github.com/ChevronNexus/NeXusWeb-Browser.git
cd NeXusWeb-Browser
npm install
npm run dev
```
*(Prebuilt installers like `NeXusWeb-Setup-v10.5.5.exe` (~135 MB) exceed GitHub's 100 MB file limit and belong on [GitHub Releases](https://github.com/ChevronNexus/NeXusWeb-Browser/releases).)*

### 2. Package Standalone Windows App (V10.5.5 pipeline)
```bash
npm run build:vite
npm run package
```

### 3. Build Signed Self-Extracting Windows Setup (`.exe`)
```bash
npm run build:setup
```

### 4. Build Linux Package
```bash
npm run build:linux
```

---

## ⌨️ Global Keyboard Shortcuts Reference

| Shortcut | Action Description |
| :--- | :--- |
| <kbd>Ctrl</kbd> + <kbd>T</kbd> | Open New Tab |
| <kbd>Ctrl</kbd> + <kbd>W</kbd> | Close Active Tab |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>T</kbd> | Reopen Last Closed Tab |
| <kbd>Ctrl</kbd> + <kbd>Tab</kbd> / <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Tab</kbd> | Switch to Next / Previous Tab |
| <kbd>Ctrl</kbd> + <kbd>1..9</kbd> | Jump Directly to Tab (1 to 9) |
| <kbd>Ctrl</kbd> + <kbd>L</kbd> / <kbd>Alt</kbd> + <kbd>D</kbd> | Focus Omnibox / Address Bar |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> | Open Command Palette & Quick Switcher |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>N</kbd> | Open **Private Den** Ephemeral Sandbox |
| <kbd>Ctrl</kbd> + <kbd>\\</kbd> / <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd> | Toggle Side-by-Side Split View |
| <kbd>Ctrl</kbd> + <kbd>\`</kbd> | Toggle Integrated Developer Terminal |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd> | Open Password & AutoFill Studio |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>A</kbd> | Open Extensions Management Center |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>M</kbd> | Open Performance & Memory Saver |
| <kbd>Shift</kbd> + <kbd>Esc</kbd> | Open Browser Task Manager |
| <kbd>Ctrl</kbd> + <kbd>J</kbd> | Open Downloads Manager |
| <kbd>Ctrl</kbd> + <kbd>H</kbd> | Open History Panel |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>B</kbd> | Toggle Bookmarks Bar |
| <kbd>F11</kbd> | Toggle True HTML5 Fullscreen |
| <kbd>F12</kbd> / <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>I</kbd> | Open Chromium Developer Tools |

---

## ⚖️ Privacy, Security & Legal Compliance

* **Indian Digital Personal Data Protection Act, 2023 (DPDP Act):** Local-first design with zero built-in telemetry.
* **Information Technology Act, 2000 (Section 79 Safe Harbor):** Neutral client-side browser tooling.
* **EU GDPR & California CCPA/CPRA:** Privacy-by-design local residency.
* **Legal Documents:**
  * 📄 [**NeXusWeb Privacy Policy**](docs/Privacy%20Policy.txt)
  * 📄 [**NeXusWeb Terms & Conditions**](docs/Terms&Conditions.txt)

---

## 🏢 About Chevron Nexus Software

<div align="center">

<img src="assets/chevronnexus-logo.png" alt="Chevron Nexus Logo" width="100" height="100" style="border-radius: 12px; margin-bottom: 10px;" />

### **Chevron Nexus Software Private Limited**
*Pioneering Sovereign Personal Computing Infrastructure & Developer Tools*

📍 India  
🌐 **Website:** [www.ChevronNexus.com](https://www.ChevronNexus.com)  
📧 **Privacy Office:** [Mr.Ray_Mond@outlook.com](mailto:Mr.Ray_Mond@outlook.com)  
⚖️ **Legal Counsel:** [BlackflagR1@hotmail.com](mailto:BlackflagR1@hotmail.com)  

---

© 2026 **Chevron Nexus Software Private Limited**. All Rights Reserved.

</div>
