use crate::storage::{Storage, VaultMeta};
use anyhow::{anyhow, bail, Result};
use keyring::Entry;
use rand::seq::SliceRandom;
use rand::RngCore;
use serde_json::Value;
use std::collections::HashMap;
use uuid::Uuid;
use zeroize::Zeroizing;

const KEYRING_VAULT_SERVICE: &str = "com.chevronnexus.nexusd.vault";

fn now_ts() -> String {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs().to_string())
        .unwrap_or_else(|_| "0".to_string())
}

fn secret_entry(id: &str) -> Result<Entry> {
    Entry::new(KEYRING_VAULT_SERVICE, id).map_err(|e| anyhow!("Keyring init failed: {}", e))
}

fn read_secret(id: &str) -> Option<Zeroizing<String>> {
    secret_entry(id)
        .ok()
        .and_then(|e| e.get_password().ok())
        .map(Zeroizing::new)
}

fn write_secret(id: &str, secret: &str) -> Result<()> {
    let entry = secret_entry(id)?;
    entry
        .set_password(secret)
        .map_err(|e| anyhow!("Failed saving password to OS keyring: {}", e))
}

fn delete_secret(id: &str) {
    if let Ok(entry) = secret_entry(id) {
        let _ = entry.delete_credential();
    }
}

pub fn list(storage: &Storage, query: Option<&str>) -> Result<Value> {
    let items = storage.list_vault_meta(query)?;
    let out: Vec<Value> = items
        .into_iter()
        .map(|m| {
            let password = read_secret(&m.id).map(|z| z.to_string()).unwrap_or_default();
            serde_json::json!({
                "id": m.id,
                "domain": m.domain,
                "url": m.url,
                "username": m.username,
                "password": password,
                "notes": m.notes,
                "createdAt": m.created_at,
                "updatedAt": m.updated_at,
            })
        })
        .collect();
    Ok(serde_json::json!(out))
}

pub fn for_domain(storage: &Storage, domain: &str) -> Result<Value> {
    let needle = domain.trim().to_lowercase();
    if needle.is_empty() {
        return Ok(Value::Null);
    }
    let items = storage.list_vault_meta(Some(&needle))?;
    if let Some(m) = items
        .into_iter()
        .find(|m| m.domain.to_lowercase() == needle || m.url.to_lowercase().contains(&needle))
    {
        let password = read_secret(&m.id).map(|z| z.to_string()).unwrap_or_default();
        return Ok(serde_json::json!({
            "id": m.id,
            "domain": m.domain,
            "url": m.url,
            "username": m.username,
            "password": password,
            "notes": m.notes,
        }));
    }
    Ok(Value::Null)
}

pub fn save(storage: &Storage, payload: &Value) -> Result<Value> {
    let domain = payload
        .get("domain")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_string();
    let url = payload
        .get("url")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or(&domain)
        .to_string();
    let username = payload
        .get("username")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_string();
    let password = Zeroizing::new(
        payload
            .get("password")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
    );
    let notes = payload
        .get("notes")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    if domain.is_empty() && url.is_empty() {
        bail!("Domain or URL is required");
    }

    let id = Uuid::new_v4().to_string();
    let ts = now_ts();
    let meta = VaultMeta {
        id: id.clone(),
        domain: if domain.is_empty() { url.clone() } else { domain },
        url,
        username,
        notes,
        created_at: ts.clone(),
        updated_at: ts,
    };

    write_secret(&id, &password)?;
    if let Err(err) = storage.insert_vault_meta(&meta) {
        delete_secret(&id);
        return Err(err);
    }

    Ok(serde_json::json!({
        "success": true,
        "id": id,
        "item": meta,
    }))
}

pub fn update(storage: &Storage, payload: &Value) -> Result<Value> {
    let id = payload
        .get("id")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    if id.is_empty() {
        bail!("Missing vault item id");
    }
    let patch = payload.get("patch").unwrap_or(payload);
    if let Some(pw) = patch.get("password").and_then(|v| v.as_str()) {
        write_secret(id, pw)?;
    }
    let updated = storage.update_vault_meta(
        id,
        patch.get("domain").and_then(|v| v.as_str()),
        patch.get("url").and_then(|v| v.as_str()),
        patch.get("username").and_then(|v| v.as_str()),
        patch.get("notes").and_then(|v| v.as_str()),
    )?;
    match updated {
        Some(meta) => Ok(serde_json::json!({ "success": true, "item": meta })),
        None => Ok(serde_json::json!({ "success": false, "error": "Vault item not found" })),
    }
}

pub fn delete(storage: &Storage, id: &str) -> Result<Value> {
    delete_secret(id);
    let removed = storage.delete_vault_meta(id)?;
    Ok(serde_json::json!({ "success": removed }))
}

pub fn clear(storage: &Storage) -> Result<Value> {
    for meta in storage.list_vault_meta(None)? {
        delete_secret(&meta.id);
    }
    storage.clear_vault_meta()?;
    Ok(serde_json::json!({ "success": true }))
}

pub fn generate_password(options: &Value) -> Value {
    let length = options
        .get("length")
        .and_then(|v| v.as_u64())
        .unwrap_or(20)
        .clamp(8, 128) as usize;
    let use_upper = options.get("uppercase").and_then(|v| v.as_bool()).unwrap_or(true);
    let use_lower = options.get("lowercase").and_then(|v| v.as_bool()).unwrap_or(true);
    let use_nums = options.get("numbers").and_then(|v| v.as_bool()).unwrap_or(true);
    let use_syms = options.get("symbols").and_then(|v| v.as_bool()).unwrap_or(true);

    let mut pools: Vec<&[u8]> = Vec::new();
    if use_upper {
        pools.push(b"ABCDEFGHJKLMNPQRSTUVWXYZ");
    }
    if use_lower {
        pools.push(b"abcdefghijkmnopqrstuvwxyz");
    }
    if use_nums {
        pools.push(b"23456789");
    }
    if use_syms {
        pools.push(b"!@#$%^&*()-_=+[]{}?");
    }
    if pools.is_empty() {
        pools.push(b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789");
    }

    let mut combined = Vec::new();
    let mut chars: Vec<char> = Vec::with_capacity(length);
    let mut rng = rand::rngs::OsRng;

    for pool in &pools {
        combined.extend_from_slice(pool);
        if chars.len() < length {
            let idx = (rng.next_u32() as usize) % pool.len();
            chars.push(pool[idx] as char);
        }
    }
    while chars.len() < length {
        let idx = (rng.next_u32() as usize) % combined.len();
        chars.push(combined[idx] as char);
    }
    chars.shuffle(&mut rng);

    let password: String = chars.into_iter().collect();
    let strength = score_password(&password);

    serde_json::json!({
        "password": password,
        "length": length,
        "strength": strength,
    })
}

fn score_password(pw: &str) -> &'static str {
    let mut classes = 0u8;
    if pw.chars().any(|c| c.is_ascii_lowercase()) {
        classes += 1;
    }
    if pw.chars().any(|c| c.is_ascii_uppercase()) {
        classes += 1;
    }
    if pw.chars().any(|c| c.is_ascii_digit()) {
        classes += 1;
    }
    if pw.chars().any(|c| !c.is_ascii_alphanumeric()) {
        classes += 1;
    }
    if pw.len() >= 16 && classes >= 3 {
        "strong"
    } else if pw.len() >= 12 && classes >= 2 {
        "good"
    } else {
        "weak"
    }
}

pub fn audit(storage: &Storage) -> Result<Value> {
    let items = storage.list_vault_meta(None)?;
    let total = items.len();
    let mut weak = 0usize;
    let mut counts: HashMap<String, usize> = HashMap::new();

    for m in &items {
        if let Some(pw) = read_secret(&m.id) {
            if score_password(&pw) == "weak" {
                weak += 1;
            }
            *counts.entry(pw.to_string()).or_insert(0) += 1;
        }
    }
    let reused: usize = counts.values().filter(|&&c| c > 1).map(|&c| c).sum();
    let penalty = ((weak * 15) + (reused * 10)).min(95);
    let health_score = if total == 0 { 100 } else { 100 - penalty };

    Ok(serde_json::json!({
        "total": total,
        "weak": weak,
        "reused": reused,
        "compromised": 0,
        "healthScore": health_score,
    }))
}

pub fn export_json(storage: &Storage) -> Result<Value> {
    let items = list(storage, None)?;
    Ok(serde_json::json!({
        "success": true,
        "format": "json",
        "mime": "application/json",
        "filename": "nexusweb-vault-export.json",
        "data": serde_json::to_string_pretty(&items)?,
    }))
}

pub fn import_json(storage: &Storage, payload: &Value) -> Result<Value> {
    let raw = payload.get("data").and_then(|v| v.as_str()).unwrap_or("[]");
    let entries: Vec<Value> = serde_json::from_str(raw)?;
    let mut imported = 0usize;
    for entry in &entries {
        if save(storage, entry).is_ok() {
            imported += 1;
        }
    }
    Ok(serde_json::json!({
        "success": true,
        "imported": imported,
    }))
}
