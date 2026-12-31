//! Assistant IA opt-in (Gemini) et recherche Open Food Facts.
//!
//! - La clé API Gemini reste stockée localement dans `<app_data_dir>/data/ai-secrets.json`
//!   (permissions `0600` sur macOS/Unix), jamais dans `AppData` ni dans les exports JSON.
//! - La clé n'est jamais renvoyée en clair au front une fois enregistrée (`masked_key`).
//! - Toutes les requêtes HTTP externes passent par Rust (la CSP bloque `fetch` depuis le webview).

use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::net::IpAddr;
use std::path::PathBuf;
use std::sync::Once;
use std::time::Duration;
use tauri::{AppHandle, Manager};

const DEFAULT_MODEL: &str = "gemini-2.5-flash";
const EXCLUDED_MODEL_PARTS: [&str; 9] = [
    "embedding",
    "imagen",
    "veo",
    "tts",
    "aqa",
    "robotics",
    "computer-use",
    "audio-dialog",
    "live",
];
const MAX_FETCH_BYTES: usize = 2 * 1024 * 1024;
const MAX_HTML_TEXT_CHARS: usize = 24_000;

static RUSTLS_INIT: Once = Once::new();

fn ensure_rustls_provider() {
    RUSTLS_INIT.call_once(|| {
        let _ = rustls::crypto::ring::default_provider().install_default();
    });
}

fn http_client(timeout_secs: u64) -> Result<Client, String> {
    ensure_rustls_provider();
    Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .user_agent("Sitos/2.0 (macOS personal cooking app)")
        .build()
        .map_err(|e| format!("Impossible d'initialiser le client réseau : {e}"))
}

fn secrets_path(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|_| "DATA_DIR_UNAVAILABLE".to_string())?;
    Ok(base.join("data").join("ai-secrets.json"))
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AiSecrets {
    gemini_api_key: Option<String>,
    gemini_model: Option<String>,
}

fn read_secrets(path: &PathBuf) -> AiSecrets {
    let Ok(raw) = fs::read_to_string(path) else {
        return AiSecrets::default();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

fn write_secrets(path: &PathBuf, secrets: &AiSecrets) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Dossier des secrets : {e}"))?;
    }
    let tmp = path.with_extension("json.tmp");
    let mut text = serde_json::to_string_pretty(secrets).map_err(|e| e.to_string())?;
    text.push('\n');
    fs::write(&tmp, text).map_err(|e| format!("Écriture des secrets : {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600));
    }
    fs::rename(&tmp, path).map_err(|e| format!("Remplacement des secrets : {e}"))?;
    Ok(())
}

fn mask_key(key: &str) -> String {
    let chars: Vec<char> = key.chars().collect();
    if chars.len() <= 8 {
        return "••••".to_string();
    }
    let prefix: String = chars[..4].iter().collect();
    let suffix: String = chars[chars.len() - 4..].iter().collect();
    format!("{prefix}••••{suffix}")
}

fn is_valid_gemini_model_id(id: &str) -> bool {
    let len = id.len();
    (8..=64).contains(&len)
        && id.starts_with("gemini-")
        && !id.contains("..")
        && id.bytes().all(|b| {
            b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'.' | b'-' | b'_')
        })
}

fn sanitize_model(model: Option<&str>) -> String {
    if let Some(m) = model {
        let trimmed = m.trim();
        if is_valid_gemini_model_id(trimmed) {
            return trimmed.to_string();
        }
    }
    DEFAULT_MODEL.to_string()
}

fn require_key(app: &AppHandle) -> Result<(String, String), String> {
    let secrets = read_secrets(&secrets_path(app)?);
    let key = secrets
        .gemini_api_key
        .map(|k| k.trim().to_string())
        .filter(|k| !k.is_empty())
        .ok_or_else(|| {
            "Aucune clé API Gemini configurée. Ajoute-la dans Paramètres › Assistant IA (Gemini)."
                .to_string()
        })?;
    let model = sanitize_model(secrets.gemini_model.as_deref());
    Ok((key, model))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConfigStatus {
    pub configured: bool,
    pub masked_key: Option<String>,
    pub model: String,
}

#[tauri::command]
pub fn get_ai_config(app: AppHandle) -> Result<AiConfigStatus, String> {
    let secrets = read_secrets(&secrets_path(&app)?);
    let key = secrets
        .gemini_api_key
        .map(|k| k.trim().to_string())
        .filter(|k| !k.is_empty());
    Ok(AiConfigStatus {
        configured: key.is_some(),
        masked_key: key.as_deref().map(mask_key),
        model: sanitize_model(secrets.gemini_model.as_deref()),
    })
}

#[tauri::command]
pub fn save_ai_config(
    app: AppHandle,
    api_key: Option<String>,
    model: Option<String>,
) -> Result<AiConfigStatus, String> {
    let path = secrets_path(&app)?;
    let mut secrets = read_secrets(&path);
    if let Some(k) = api_key {
        let trimmed = k.trim();
        if !trimmed.is_empty() {
            secrets.gemini_api_key = Some(trimmed.to_string());
        }
    }
    if let Some(m) = model {
        secrets.gemini_model = Some(sanitize_model(Some(&m)));
    }
    write_secrets(&path, &secrets)?;
    get_ai_config(app)
}

#[tauri::command]
pub fn clear_ai_key(app: AppHandle) -> Result<AiConfigStatus, String> {
    let path = secrets_path(&app)?;
    let mut secrets = read_secrets(&path);
    secrets.gemini_api_key = None;
    write_secrets(&path, &secrets)?;
    get_ai_config(app)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModelOption {
    pub id: String,
    pub display_name: String,
    pub description: Option<String>,
}

#[tauri::command]
pub async fn list_ai_models(app: AppHandle) -> Result<Vec<AiModelOption>, String> {
    let (key, _) = require_key(&app)?;
    let client = http_client(15)?;
    let res = client
        .get("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100")
        .header("x-goog-api-key", &key)
        .send()
        .await
        .map_err(|e| format!("Erreur réseau vers Gemini : {e}"))?;

    let status = res.status();
    let body = res.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(friendly_gemini_error(status.as_u16(), &body));
    }

    let payload: Value =
        serde_json::from_str(&body).map_err(|_| "Réponse Gemini illisible.".to_string())?;
    let mut out = Vec::new();
    if let Some(models) = payload.get("models").and_then(|m| m.as_array()) {
        for item in models {
            let Some(raw_name) = item.get("name").and_then(|n| n.as_str()) else {
                continue;
            };
            let id = raw_name.strip_prefix("models/").unwrap_or(raw_name).trim();
            if !is_valid_gemini_model_id(id) {
                continue;
            }
            if EXCLUDED_MODEL_PARTS.iter().any(|part| id.contains(part)) {
                continue;
            }
            let supports_generate = item
                .get("supportedGenerationMethods")
                .and_then(|m| m.as_array())
                .map(|arr| arr.iter().any(|v| v.as_str() == Some("generateContent")))
                .unwrap_or(false);
            if !supports_generate {
                continue;
            }
            let display_name = item
                .get("displayName")
                .and_then(|d| d.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| id.to_string());
            let description = item
                .get("description")
                .and_then(|d| d.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            out.push(AiModelOption {
                id: id.to_string(),
                display_name,
                description,
            });
        }
    }
    Ok(out)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiTestResult {
    pub ok: bool,
    pub model: String,
}

#[tauri::command]
pub async fn test_ai_connection(app: AppHandle) -> Result<AiTestResult, String> {
    let (key, model) = require_key(&app)?;
    let client = http_client(15)?;
    let url = format!("https://generativelanguage.googleapis.com/v1beta/models/{model}");
    let res = client
        .get(&url)
        .header("x-goog-api-key", &key)
        .send()
        .await
        .map_err(|e| format!("Erreur réseau vers Gemini : {e}"))?;

    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(friendly_gemini_error(status.as_u16(), &body));
    }

    Ok(AiTestResult { ok: true, model })
}

fn friendly_gemini_error(status: u16, body: &str) -> String {
    let lower = body.to_lowercase();
    if status == 400 && lower.contains("api key") || status == 401 || status == 403 {
        return "Clé API Gemini invalide ou refusée. Vérifie la clé dans Paramètres.".to_string();
    }
    if status == 429 {
        return "Quota Gemini dépassé pour le moment. Réessaie dans quelques instants.".to_string();
    }
    if status == 404 {
        return "Modèle Gemini indisponible avec cette clé. Essaie gemini-2.5-flash.".to_string();
    }
    let detail = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|v| {
            v.get("error")
                .and_then(|e| e.get("message"))
                .and_then(|m| m.as_str())
                .map(|s| s.to_string())
        })
        .unwrap_or_else(|| format!("HTTP {status}"));
    format!("Erreur Gemini : {detail}")
}

fn extract_gemini_text(payload: &Value) -> Result<String, String> {
    let candidates = payload
        .get("candidates")
        .and_then(|c| c.as_array())
        .ok_or_else(|| "Réponse Gemini vide ou bloquée.".to_string())?;
    let text = candidates
        .first()
        .and_then(|c| c.get("content"))
        .and_then(|c| c.get("parts"))
        .and_then(|p| p.as_array())
        .and_then(|parts| {
            parts
                .iter()
                .find_map(|p| p.get("text").and_then(|t| t.as_str()))
        })
        .ok_or_else(|| "Gemini n'a pas renvoyé de texte exploitable.".to_string())?;
    Ok(strip_json_fences(text))
}

fn strip_json_fences(input: &str) -> String {
    let trimmed = input.trim();
    if let Some(rest) = trimmed.strip_prefix("```json") {
        if let Some(inner) = rest.strip_suffix("```") {
            return inner.trim().to_string();
        }
    }
    if let Some(rest) = trimmed.strip_prefix("```") {
        if let Some(inner) = rest.strip_suffix("```") {
            return inner.trim().to_string();
        }
    }
    trimmed.to_string()
}

async fn call_gemini_json(
    client: &Client,
    api_key: &str,
    model: &str,
    parts: Vec<Value>,
) -> Result<Value, String> {
    let endpoint =
        format!("https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent");
    let body = json!({
        "contents": [{ "parts": parts }],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json"
        }
    });
    let res = client
        .post(&endpoint)
        .header("x-goog-api-key", api_key)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Erreur réseau vers Gemini : {e}"))?;
    let status = res.status();
    let text = res
        .text()
        .await
        .map_err(|e| format!("Lecture réponse Gemini : {e}"))?;
    if !status.is_success() {
        return Err(friendly_gemini_error(status.as_u16(), &text));
    }
    let parsed_outer: Value =
        serde_json::from_str(&text).map_err(|e| format!("JSON Gemini invalide : {e}"))?;
    let inner_text = extract_gemini_text(&parsed_outer)?;
    serde_json::from_str(&inner_text)
        .map_err(|e| format!("Format de données Gemini inattendu : {e}"))
}

fn is_youtube_url(raw: &str) -> bool {
    let lower = raw.to_lowercase();
    lower.contains("youtube.com/watch")
        || lower.contains("youtube.com/shorts/")
        || lower.contains("m.youtube.com/watch")
        || lower.contains("youtu.be/")
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for byte in input.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(byte as char);
        } else {
            out.push('%');
            out.push_str(&format!("{byte:02X}"));
        }
    }
    out
}

fn validate_public_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("L'URL doit commencer par https:// ou http://".to_string());
    }
    let rest = trimmed
        .split_once("://")
        .map(|(_, r)| r)
        .unwrap_or_default();
    let host_port = rest.split(['/', '?', '#']).next().unwrap_or_default();
    let host_port = host_port
        .rsplit_once('@')
        .map(|(_, h)| h)
        .unwrap_or(host_port);
    let host = if host_port.starts_with('[') {
        host_port
            .split(']')
            .next()
            .unwrap_or_default()
            .trim_start_matches('[')
    } else {
        host_port.split(':').next().unwrap_or_default()
    }
    .to_lowercase();

    if host.is_empty()
        || host == "localhost"
        || host.ends_with(".local")
        || host.ends_with(".internal")
    {
        return Err("Adresse locale ou privée refusée.".to_string());
    }
    if let Ok(ip) = host.parse::<IpAddr>() {
        if is_private_ip(ip) {
            return Err("Adresse IP locale ou privée refusée.".to_string());
        }
    }
    Ok(trimmed.to_string())
}

fn is_private_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_broadcast()
        }
        IpAddr::V6(v6) => {
            v6.is_loopback() || v6.is_unspecified() || (v6.segments()[0] & 0xfe00) == 0xfc00
        }
    }
}

async fn fetch_text_limited(client: &Client, url: &str) -> Result<String, String> {
    let mut res = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Impossible de charger la page : {e}"))?;
    if !res.status().is_success() {
        return Err(format!(
            "La page a répondu avec le statut HTTP {}.",
            res.status().as_u16()
        ));
    }
    let mut buf: Vec<u8> = Vec::new();
    while let Some(chunk) = res
        .chunk()
        .await
        .map_err(|e| format!("Erreur de lecture de la page : {e}"))?
    {
        buf.extend_from_slice(&chunk);
        if buf.len() >= MAX_FETCH_BYTES {
            buf.truncate(MAX_FETCH_BYTES);
            break;
        }
    }
    Ok(String::from_utf8_lossy(&buf).into_owned())
}

fn extract_og_image(html: &str) -> Option<String> {
    let lower = html.to_lowercase();
    for key in [
        "property=\"og:image\"",
        "property='og:image'",
        "name=\"og:image\"",
        "name=\"twitter:image\"",
    ] {
        if let Some(pos) = lower.find(key) {
            let start = pos.saturating_sub(180);
            let end = (pos + 400).min(html.len());
            let slice = &html[start..end];
            if let Some(url) = extract_attr_value(slice, "content") {
                if url.starts_with("https://") || url.starts_with("http://") {
                    return Some(decode_html_entities(&url));
                }
            }
        }
    }
    None
}

fn extract_attr_value(slice: &str, attr: &str) -> Option<String> {
    let lower = slice.to_lowercase();
    let needle = format!("{attr}=");
    let idx = lower.find(&needle)?;
    let after = slice[idx + needle.len()..].trim_start();
    let quote = after.chars().next()?;
    if quote != '"' && quote != '\'' {
        return None;
    }
    let rest = &after[1..];
    let end = rest.find(quote)?;
    Some(rest[..end].to_string())
}

fn extract_json_ld_blocks(html: &str) -> Vec<String> {
    let mut blocks = Vec::new();
    let lower = html.to_lowercase();
    let mut cursor = 0;
    while let Some(pos) = lower[cursor..].find("application/ld+json") {
        let abs = cursor + pos;
        let Some(tag_end_rel) = lower[abs..].find('>') else {
            break;
        };
        let content_start = abs + tag_end_rel + 1;
        let Some(close_rel) = lower[content_start..].find("</script>") else {
            break;
        };
        let content = html[content_start..content_start + close_rel].trim();
        if content.to_lowercase().contains("recipe") || content.len() < 12_000 {
            blocks.push(content.to_string());
        }
        cursor = content_start + close_rel + 9;
    }
    blocks
}

fn html_to_plain_text(html: &str) -> String {
    let mut stripped = String::with_capacity(html.len() / 2);
    let mut in_tag = false;
    let mut skip_block = false;
    let lower = html.to_lowercase();
    let bytes = html.as_bytes();
    let lower_bytes = lower.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        if !in_tag && lower_bytes[i..].starts_with(b"<script") {
            skip_block = true;
            in_tag = true;
            i += 7;
            continue;
        }
        if !in_tag && lower_bytes[i..].starts_with(b"<style") {
            skip_block = true;
            in_tag = true;
            i += 6;
            continue;
        }
        if skip_block {
            if lower_bytes[i..].starts_with(b"</script>") {
                skip_block = false;
                in_tag = false;
                i += 9;
                continue;
            }
            if lower_bytes[i..].starts_with(b"</style>") {
                skip_block = false;
                in_tag = false;
                i += 8;
                continue;
            }
            i += 1;
            continue;
        }
        if bytes[i] == b'<' {
            in_tag = true;
            stripped.push(' ');
            i += 1;
            continue;
        }
        if bytes[i] == b'>' {
            in_tag = false;
            i += 1;
            continue;
        }
        if !in_tag {
            let ch = html[i..].chars().next().unwrap_or(' ');
            stripped.push(ch);
            i += ch.len_utf8();
        } else {
            i += 1;
        }
    }

    let decoded = decode_html_entities(&stripped);
    let compact = decoded.split_whitespace().collect::<Vec<_>>().join(" ");
    compact.chars().take(MAX_HTML_TEXT_CHARS).collect()
}

fn decode_html_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
        .replace("&#x27;", "'")
}

fn extract_youtube_short_description(html: &str) -> Option<String> {
    let marker = "\"shortDescription\":\"";
    let start = html.find(marker)? + marker.len();
    let mut escaped = String::new();
    let mut prev_backslash = false;
    for ch in html[start..].chars() {
        if ch == '"' && !prev_backslash {
            break;
        }
        escaped.push(ch);
        prev_backslash = ch == '\\' && !prev_backslash;
    }
    let wrapped = format!("\"{escaped}\"");
    serde_json::from_str::<String>(&wrapped).ok()
}

fn recipe_prompt() -> &'static str {
    "Tu es un assistant culinaire précis. Extrais la recette complète en français et réponds UNIQUEMENT avec un objet JSON valide suivant exactement ce schéma :\n\
{\n  \"name\": \"Nom court et clair de la recette\",\n  \"dishType\": \"Plat | Entrée | Accompagnement | Petit-déjeuner | Dessert | Sauce | Autre\",\n  \"portions\": 2,\n  \"prepMinutes\": 20,\n  \"fridgeDays\": 3,\n  \"coverUrl\": null,\n  \"source\": \"\",\n  \"note\": \"\",\n  \"tags\": [],\n  \"ingredients\": [\n    { \"name\": \"nom de l'ingrédient\", \"amount\": 200, \"unit\": \"g | ml | piece\", \"raw\": \"texte d'origine\", \"note\": \"\" }\n  ],\n  \"steps\": [\"Étape 1 claire et concise\", \"Étape 2...\"]\n}\n\
Règles :\n- Convertis kg en g, L/cl/dl en ml, c. à s. en 15 g/ml, c. à c. en 5 g/ml quand pertinent.\n- Garde des noms d'ingrédients génériques en français (ex: 'courgette', 'huile d'olive', 'œuf', 'ail').\n- Sépare bien chaque étape d'exécution.\n- Si une info est absente, mets une estimation raisonnable (portions: 2, fridgeDays: 3, prepMinutes: 20)."
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawImportedIngredient {
    pub name: String,
    pub amount: Option<f64>,
    pub unit: Option<String>,
    pub raw: Option<String>,
    pub note: Option<String>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiRecipeDraft {
    pub name: String,
    pub dish_type: Option<String>,
    pub portions: Option<f64>,
    pub prep_minutes: Option<f64>,
    pub fridge_days: Option<f64>,
    pub cover_url: Option<String>,
    pub source: Option<String>,
    pub note: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub ingredients: Vec<RawImportedIngredient>,
    #[serde(default)]
    pub steps: Vec<String>,
}

#[tauri::command]
pub async fn gemini_extract_recipe(
    app: AppHandle,
    url: Option<String>,
    text: Option<String>,
    image_base64: Option<String>,
    image_mime: Option<String>,
) -> Result<AiRecipeDraft, String> {
    let (api_key, model) = require_key(&app)?;
    let client = http_client(45)?;
    let mut fallback_cover: Option<String> = None;
    let mut source_url: Option<String> = None;

    let mut result_json: Option<Value> = None;

    if let Some(raw_url) = url.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let valid_url = validate_public_url(raw_url)?;
        source_url = Some(valid_url.clone());

        if is_youtube_url(&valid_url) {
            let mut yt_title: Option<String> = None;
            let oembed_url = format!(
                "https://www.youtube.com/oembed?url={}&format=json",
                percent_encode(&valid_url)
            );
            if let Ok(res) = client.get(&oembed_url).send().await {
                if res.status().is_success() {
                    if let Ok(meta) = res.json::<Value>().await {
                        yt_title = meta
                            .get("title")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string());
                        fallback_cover = meta
                            .get("thumbnail_url")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string());
                    }
                }
            }

            let yt_parts = vec![
                json!({ "text": format!("{}\n\nAnalyse cette vidéo de recette YouTube (titre indicatif : {}).", recipe_prompt(), yt_title.as_deref().unwrap_or("inconnu")) }),
                json!({ "fileData": { "fileUri": valid_url } }),
            ];

            match call_gemini_json(&client, &api_key, &model, yt_parts).await {
                Ok(val) => result_json = Some(val),
                Err(_) => {
                    let html = fetch_text_limited(&client, &valid_url).await?;
                    let desc = extract_youtube_short_description(&html).unwrap_or_default();
                    let body_text = if desc.trim().is_empty() {
                        html_to_plain_text(&html)
                    } else {
                        desc
                    };
                    if fallback_cover.is_none() {
                        fallback_cover = extract_og_image(&html);
                    }
                    let fallback_parts = vec![json!({
                        "text": format!(
                            "{}\n\nSource YouTube : {}\nTitre : {}\nDescription :\n{}",
                            recipe_prompt(),
                            valid_url,
                            yt_title.as_deref().unwrap_or(""),
                            body_text
                        )
                    })];
                    result_json =
                        Some(call_gemini_json(&client, &api_key, &model, fallback_parts).await?);
                }
            }
        } else {
            let html = fetch_text_limited(&client, &valid_url).await?;
            fallback_cover = extract_og_image(&html);
            let json_ld = extract_json_ld_blocks(&html).join("\n---\n");
            let plain = html_to_plain_text(&html);
            let content = if json_ld.is_empty() {
                format!("URL : {valid_url}\n\nContenu de la page :\n{plain}")
            } else {
                format!(
                    "URL : {valid_url}\n\nDonnées structurées JSON-LD :\n{json_ld}\n\nExtrait texte :\n{}",
                    plain.chars().take(8000).collect::<String>()
                )
            };
            let parts = vec![json!({ "text": format!("{}\n\n{}", recipe_prompt(), content) })];
            result_json = Some(call_gemini_json(&client, &api_key, &model, parts).await?);
        }
    }

    if result_json.is_none() {
        let mut parts: Vec<Value> = vec![json!({ "text": recipe_prompt() })];
        if let Some(t) = text.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            parts.push(json!({ "text": format!("Texte de la recette :\n{t}") }));
        }
        if let Some(b64) = image_base64
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let mime = image_mime
                .as_deref()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("image/jpeg");
            parts.push(json!({ "inlineData": { "mimeType": mime, "data": b64 } }));
        }
        if parts.len() == 1 {
            return Err("Fournis un lien, un texte ou une image à analyser.".to_string());
        }
        result_json = Some(call_gemini_json(&client, &api_key, &model, parts).await?);
    }

    let mut draft: AiRecipeDraft = serde_json::from_value(result_json.unwrap())
        .map_err(|e| format!("Recette renvoyée invalide : {e}"))?;
    if draft
        .cover_url
        .as_deref()
        .map(str::trim)
        .unwrap_or("")
        .is_empty()
    {
        draft.cover_url = fallback_cover;
    }
    if draft
        .source
        .as_deref()
        .map(str::trim)
        .unwrap_or("")
        .is_empty()
    {
        draft.source = source_url;
    }
    Ok(draft)
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiReceiptItem {
    pub raw_label: String,
    pub name: String,
    pub amount: f64,
    pub unit: String,
}

#[tauri::command]
pub async fn gemini_parse_receipt(
    app: AppHandle,
    image_base64: String,
    image_mime: String,
) -> Result<Vec<AiReceiptItem>, String> {
    let (api_key, model) = require_key(&app)?;
    let client = http_client(45)?;
    let mime = if image_mime.trim().is_empty() {
        "image/jpeg"
    } else {
        image_mime.trim()
    };
    let prompt = "Tu es un lecteur expert de tickets de caisse et captures de courses Drive français (Carrefour, Leclerc, Auchan, Intermarché, Lidl, Picard, Monoprix…).\n\
Analyse cette image et extrais UNIQUEMENT les produits alimentaires (ignore sacs, consignes, remises, totaux, TVA, produits ménagers).\n\
Décode les abréviations des tickets en noms français clairs et simples (ex: 'CRGTTE BIO' -> 'courgette', 'SKYR NAT 4X100G' -> 'skyr', amount: 400, unit: 'g').\n\
Réponds UNIQUEMENT avec un tableau JSON :\n\
[{\"rawLabel\": \"texte du ticket\", \"name\": \"nom clair\", \"amount\": 500, \"unit\": \"g | ml | piece\"}]";

    let parts = vec![
        json!({ "text": prompt }),
        json!({ "inlineData": { "mimeType": mime, "data": image_base64 } }),
    ];
    let val = call_gemini_json(&client, &api_key, &model, parts).await?;
    let items: Vec<AiReceiptItem> = serde_json::from_value(val)
        .map_err(|e| format!("Liste d'articles renvoyée invalide : {e}"))?;
    Ok(items)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OffProduct {
    pub code: String,
    pub name: String,
    pub brand: Option<String>,
    pub kcal: f64,
    pub protein: f64,
    pub carbs: f64,
    pub sugars: f64,
    pub fat: f64,
    pub sat_fat: f64,
    pub fiber: f64,
    pub salt: f64,
}

fn num_from_value(v: Option<&Value>) -> f64 {
    match v {
        Some(Value::Number(n)) => n.as_f64().unwrap_or(0.0),
        Some(Value::String(s)) => s.replace(',', ".").parse::<f64>().unwrap_or(0.0),
        _ => 0.0,
    }
}

#[tauri::command]
pub async fn search_open_food_facts(query: String) -> Result<Vec<OffProduct>, String> {
    let q = query.trim();
    if q.len() < 2 {
        return Ok(Vec::new());
    }
    let client = http_client(12)?;
    let url = format!(
        "https://world.openfoodfacts.org/cgi/search.pl?search_terms={}&search_simple=1&action=process&json=1&page_size=12&lc=fr&fields=code,product_name,product_name_fr,brands,nutriments",
        percent_encode(q)
    );
    let res = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Open Food Facts inaccessible : {e}"))?;
    if !res.status().is_success() {
        return Err(format!(
            "Open Food Facts a répondu HTTP {}.",
            res.status().as_u16()
        ));
    }
    let body: Value = res
        .json()
        .await
        .map_err(|e| format!("Réponse Open Food Facts invalide : {e}"))?;
    let mut out = Vec::new();
    if let Some(products) = body.get("products").and_then(|p| p.as_array()) {
        for p in products {
            let name = p
                .get("product_name_fr")
                .and_then(|v| v.as_str())
                .filter(|s| !s.trim().is_empty())
                .or_else(|| {
                    p.get("product_name")
                        .and_then(|v| v.as_str())
                        .filter(|s| !s.trim().is_empty())
                });
            let Some(name) = name else { continue };
            let nut = p.get("nutriments");
            let kcal = num_from_value(nut.and_then(|n| n.get("energy-kcal_100g")));
            if kcal <= 0.0 {
                continue;
            }
            let code = p
                .get("code")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let brand = p
                .get("brands")
                .and_then(|v| v.as_str())
                .map(|s| s.split(',').next().unwrap_or(s).trim().to_string())
                .filter(|s| !s.is_empty());
            out.push(OffProduct {
                code,
                name: name.trim().to_string(),
                brand,
                kcal: (kcal * 10.0).round() / 10.0,
                protein: (num_from_value(nut.and_then(|n| n.get("proteins_100g"))) * 10.0).round()
                    / 10.0,
                carbs: (num_from_value(nut.and_then(|n| n.get("carbohydrates_100g"))) * 10.0)
                    .round()
                    / 10.0,
                sugars: (num_from_value(nut.and_then(|n| n.get("sugars_100g"))) * 10.0).round()
                    / 10.0,
                fat: (num_from_value(nut.and_then(|n| n.get("fat_100g"))) * 10.0).round() / 10.0,
                sat_fat: (num_from_value(nut.and_then(|n| n.get("saturated-fat_100g"))) * 10.0)
                    .round()
                    / 10.0,
                fiber: (num_from_value(nut.and_then(|n| n.get("fiber_100g"))) * 10.0).round()
                    / 10.0,
                salt: (num_from_value(nut.and_then(|n| n.get("salt_100g"))) * 100.0).round()
                    / 100.0,
            });
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_api_keys_safely() {
        assert_eq!(mask_key("AIzaSyD1234567890abcd"), "AIza••••abcd");
        assert_eq!(mask_key("short"), "••••");
    }

    #[test]
    fn rejects_private_urls() {
        assert!(validate_public_url("http://127.0.0.1:8080/x").is_err());
        assert!(validate_public_url("http://localhost/test").is_err());
        assert!(validate_public_url("http://192.168.1.10/").is_err());
        assert!(validate_public_url("file:///etc/passwd").is_err());
        assert!(validate_public_url("https://www.marmiton.org/recettes/test").is_ok());
    }

    #[test]
    fn validates_gemini_model_ids() {
        assert!(is_valid_gemini_model_id("gemini-2.5-flash"));
        assert!(is_valid_gemini_model_id("gemini-3-flash-preview"));
        assert!(is_valid_gemini_model_id("gemini-3.1-pro-preview"));
        assert!(is_valid_gemini_model_id("gemini-3.8-flash"));
        assert!(!is_valid_gemini_model_id("gpt-4o"));
        assert!(!is_valid_gemini_model_id("gemini-../evil"));
        assert!(!is_valid_gemini_model_id("gemini-2.5 flash"));
        assert!(!is_valid_gemini_model_id("gemini-"));
    }

    #[test]
    fn strips_json_fences_and_extracts_html_text() {
        assert_eq!(strip_json_fences("```json\n{\"a\":1}\n```"), "{\"a\":1}");
        let html = "<html><head><meta property=\"og:image\" content=\"https://example.com/p.jpg\"></head><body><script>var x=1;</script><h1>Pâtes</h1><p>200&nbsp;g</p></body></html>";
        assert_eq!(
            extract_og_image(html).as_deref(),
            Some("https://example.com/p.jpg")
        );
        assert_eq!(html_to_plain_text(html), "Pâtes 200 g");
    }
}
