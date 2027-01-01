use crate::storage::Storage;
use anyhow::{anyhow, Result};
use data_encoding::BASE32_NOPAD;
use hmac::{Hmac, Mac};
use keyring::Entry;
use qrcode::render::svg;
use qrcode::QrCode;
use rand::RngCore;
use serde_json::Value;
use sha1::Sha1;
use std::time::{SystemTime, UNIX_EPOCH};
use zeroize::Zeroizing;

const KEYRING_SERVICE: &str = "com.chevronnexus.nexusd.totp";
const DEFAULT_ACCOUNT: &str = "nexus-local-sync";
type HmacSha1 = Hmac<Sha1>;

pub fn setup_totp(storage: &Storage, account: Option<&str>) -> Result<Value> {
    let acct = account.filter(|s| !s.trim().is_empty()).unwrap_or(DEFAULT_ACCOUNT);
    let mut raw_secret = [0u8; 20];
    rand::rngs::OsRng.fill_bytes(&mut raw_secret);
    let secret_b32 = Zeroizing::new(BASE32_NOPAD.encode(&raw_secret));
    raw_secret.iter_mut().for_each(|b| *b = 0);

    // Persist secret inside the OS Keychain / Credential Manager / Secret Service.
    let entry = Entry::new(KEYRING_SERVICE, acct)?;
    entry
        .set_password(&secret_b32)
        .map_err(|e| anyhow!("Failed to store TOTP secret in OS keyring: {}", e))?;

    storage.set_totp_enabled(acct, false)?;

    let issuer = "NeXusWeb";
    let otpauth_url = format!(
        "otpauth://totp/{}:{}?secret={}&issuer={}&algorithm=SHA1&digits=6&period=30",
        issuer, acct, *secret_b32, issuer
    );

    let qr = QrCode::new(otpauth_url.as_bytes())?;
    let qr_svg = qr
        .render::<svg::Color<'_>>()
        .min_dimensions(200, 200)
        .dark_color(svg::Color("#0a0d14"))
        .light_color(svg::Color("#ffffff"))
        .build();

    Ok(serde_json::json!({
        "success": true,
        "account": acct,
        "secret": *secret_b32,
        "otpauthUrl": otpauth_url,
        "qrSvg": qr_svg,
        "offline": true,
    }))
}

pub fn verify_totp(storage: &Storage, code: &str, account: Option<&str>) -> Result<Value> {
    let acct = account.filter(|s| !s.trim().is_empty()).unwrap_or(DEFAULT_ACCOUNT);
    let cleaned: String = code.chars().filter(|c| c.is_ascii_digit()).collect();
    if cleaned.len() != 6 {
        return Ok(serde_json::json!({
            "success": false,
            "verified": false,
            "error": "Enter a valid 6-digit TOTP code.",
        }));
    }

    let entry = Entry::new(KEYRING_SERVICE, acct)?;
    let secret_b32 = Zeroizing::new(
        entry
            .get_password()
            .map_err(|e| anyhow!("No pending TOTP secret found in OS keyring: {}", e))?,
    );
    let secret_bytes = BASE32_NOPAD
        .decode(secret_b32.trim().to_ascii_uppercase().as_bytes())
        .map_err(|_| anyhow!("Stored TOTP secret is invalid Base32"))?;

    let step = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() / 30)
        .unwrap_or(0);

    let mut matched = false;
    for offset in [-1i64, 0, 1] {
        let candidate_step = (step as i64 + offset) as u64;
        let expected = compute_hotp(&secret_bytes, candidate_step)?;
        if constant_time_eq(expected.as_bytes(), cleaned.as_bytes()) {
            matched = true;
            break;
        }
    }

    if matched {
        storage.set_totp_enabled(acct, true)?;
    }

    Ok(serde_json::json!({
        "success": matched,
        "verified": matched,
        "account": acct,
    }))
}

fn compute_hotp(secret: &[u8], counter: u64) -> Result<String> {
    let mut mac = HmacSha1::new_from_slice(secret)?;
    mac.update(&counter.to_be_bytes());
    let digest = mac.finalize().into_bytes();
    let offset = (digest[19] & 0x0f) as usize;
    let bin = ((digest[offset] as u32 & 0x7f) << 24)
        | ((digest[offset + 1] as u32) << 16)
        | ((digest[offset + 2] as u32) << 8)
        | (digest[offset + 3] as u32);
    Ok(format!("{:06}", bin % 1_000_000))
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}
