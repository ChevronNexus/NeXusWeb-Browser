use anyhow::{bail, Result};
use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use reqwest::Method;
use serde_json::Value;
use std::collections::HashMap;
use std::str::FromStr;
use std::time::{Duration, Instant};

const MAX_RESPONSE_BYTES: usize = 5 * 1024 * 1024;

pub async fn send_request(payload: &Value) -> Result<Value> {
    let url_str = payload
        .get("url")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    if !url_str.starts_with("http://") && !url_str.starts_with("https://") {
        bail!("Only http:// and https:// URLs are permitted");
    }

    let method_str = payload
        .get("method")
        .and_then(|v| v.as_str())
        .unwrap_or("GET")
        .to_ascii_uppercase();
    let method = Method::from_bytes(method_str.as_bytes())?;

    let mut headers = HeaderMap::new();
    if let Some(obj) = payload.get("headers").and_then(|v| v.as_object()) {
        for (k, v) in obj {
            if let Some(val_str) = v.as_str() {
                if let (Ok(name), Ok(val)) = (
                    HeaderName::from_str(k),
                    HeaderValue::from_str(val_str),
                ) {
                    headers.insert(name, val);
                }
            }
        }
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()?;

    let mut req = client.request(method, url_str).headers(headers);
    if let Some(body) = payload.get("body") {
        if let Some(text) = body.as_str() {
            if !text.is_empty() {
                req = req.body(text.to_string());
            }
        } else if !body.is_null() {
            req = req.json(body);
        }
    }

    let started = Instant::now();
    let resp = req.send().await?;
    let status = resp.status().as_u16();
    let status_text = resp.status().canonical_reason().unwrap_or("").to_string();

    let mut resp_headers = HashMap::new();
    for (k, v) in resp.headers() {
        resp_headers.insert(k.to_string(), v.to_str().unwrap_or("").to_string());
    }

    let bytes = resp.bytes().await?;
    let truncated = bytes.len() > MAX_RESPONSE_BYTES;
    let slice = if truncated {
        &bytes[..MAX_RESPONSE_BYTES]
    } else {
        &bytes[..]
    };
    let body_text = String::from_utf8_lossy(slice).to_string();
    let duration = started.elapsed().as_millis() as u64;

    Ok(serde_json::json!({
        "success": true,
        "status": status,
        "statusText": status_text,
        "headers": resp_headers,
        "body": body_text,
        "truncated": truncated,
        "size": bytes.len(),
        "duration": duration,
    }))
}
