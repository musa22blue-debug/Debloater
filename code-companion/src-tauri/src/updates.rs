// Auto-updater backend: feed validation, update checks, verified downloads, zip staging
// and the apply-update helper that swaps files after the app closes.
use crate::core::Core;
use crate::crypto::sha256_hex;
use crate::error::{ApiError, ApiResult};
use crate::zipx;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

pub const DEFAULT_FEED_URL: &str = "https://code-companion-updates-57erjf-preview.freebuff.site/updates/latest.json";
pub const MAX_FEED_BYTES: usize = 256 * 1024;
pub const MAX_DOWNLOAD_BYTES: u64 = 512 * 1024 * 1024;
pub const UPDATE_EXE_NAME: &str = "Code Companion.exe";
const FEED_TIMEOUT_SECS: u64 = 8;
const DOWNLOAD_CONNECT_SECS: u64 = 10;
const DOWNLOAD_TOTAL_SECS: u64 = 600;

/* ------------------------------- shapes --------------------------------- */

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseInfo {
    pub version: String,
    pub codename: String,
    pub published: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size_bytes: Option<u64>,
    #[serde(default)]
    pub notes: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub download_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha256: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min_version: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheck {
    pub status: String, // "available" | "up_to_date" | "error"
    pub checked_at: String,
    pub current_version: String,
    pub channel: String,
    pub latest: Option<ReleaseInfo>,
    pub error: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_code: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub skipped: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateState {
    pub current: ReleaseInfo,
    pub channel: String,
    pub feed_url: String,
    pub default_feed_url: String,
    pub auto_check: bool,
    pub skipped_version: Option<String>,
    pub last_check: Option<UpdateCheck>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StagedUpdate {
    pub dir: String,
    pub exe_name: String,
    pub files: Vec<String>,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DownloadOut {
    pub path: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub file_name: String,
    pub staged: Option<StagedUpdate>,
    pub is_installer: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InstallOut {
    pub ok: bool,
    pub message: String,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckReq {
    #[serde(default)]
    pub force: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetPrefsReq {
    pub token: String,
    #[serde(default)]
    pub feed_url: Option<String>,
    #[serde(default)]
    pub channel: Option<String>,
    #[serde(default)]
    pub auto_check: Option<bool>,
    #[serde(default)]
    pub skipped_version: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadReq {
    pub token: String,
    pub url: String,
    pub sha256: String,
    #[serde(default)]
    pub size_bytes: Option<u64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallReq {
    pub token: String,
    pub path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WhatsNewSeenReq {
    pub token: String,
    pub version: String,
}

/* --------------------------- current release ---------------------------- */

pub fn current_release() -> ReleaseInfo {
    ReleaseInfo {
        version: crate::VERSION.to_string(),
        codename: crate::CODENAME.to_string(),
        published: crate::PUBLISHED.to_string(),
        size_bytes: None,
        notes: crate::CURRENT_NOTES.iter().map(|s| s.to_string()).collect(),
        download_url: None,
        sha256: None,
        min_version: None,
        url: None,
    }
}

/* ----------------------------- URL safety ------------------------------- */

fn is_local_http(rest: &str) -> bool {
    let host_port = rest.split(['/', '?', '#']).next().unwrap_or("");
    let host = if host_port.starts_with('[') {
        host_port.split(']').next().unwrap_or("").trim_start_matches('[')
    } else {
        host_port.split(':').next().unwrap_or("")
    };
    let host = host.to_ascii_lowercase();
    host == "127.0.0.1" || host == "localhost"
}

/// True for https URLs and for http URLs that point at this computer only.
pub fn url_is_allowed(raw: &str) -> bool {
    let value = raw.trim();
    if value.is_empty() || value.len() > 2048 || value.chars().any(|c| c.is_control() || c.is_whitespace() || c == '"') {
        return false;
    }
    let lower = value.to_ascii_lowercase();
    if let Some(rest) = lower.strip_prefix("https://") {
        return !rest.is_empty() && !rest.starts_with('/') && (rest.contains('.') || rest.starts_with("localhost"));
    }
    if let Some(rest) = lower.strip_prefix("http://") {
        return is_local_http(rest);
    }
    false
}

pub fn validate_feed_url(raw: &str) -> ApiResult<String> {
    let value = raw.trim().to_string();
    if !url_is_allowed(&value) {
        return Err(ApiError::new(
            "VALIDATION",
            "The update address must start with https:// (http://localhost and http://127.0.0.1 are allowed for testing).",
        ));
    }
    Ok(value)
}

/* ------------------------- safe file name (test 10) --------------------- */

const RESERVED_NAMES: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
    "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// Turn any untrusted text into one plain file name (no folders, no drive letters,
/// no reserved Windows device names, no control characters).
pub fn safe_file_name(input: &str) -> String {
    // A full URL is allowed as input: drop its query and fragment before taking the name.
    let full = input.trim();
    let trimmed = if full.contains("://") {
        full.split(['?', '#']).next().unwrap_or(full).trim_end_matches(['/', '\\'])
    } else {
        full.trim_end_matches(['/', '\\'])
    };
    // Take the last path segment, treating both slash styles as separators.
    let segment = trimmed.rsplit(['/', '\\']).next().unwrap_or("").trim();
    // Drop a Windows drive prefix like "C:" if it survived.
    let segment = match segment.find(':') {
        Some(pos) if pos <= 2 => segment[pos + 1..].trim(),
        Some(_) => segment.rsplit(':').next().unwrap_or("").trim(),
        None => segment,
    };
    let mut cleaned: String = segment
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*'))
        .collect();
    // Trim dots and spaces at both ends (Windows drops trailing dots/spaces).
    while cleaned.starts_with('.') || cleaned.starts_with(' ') {
        cleaned.remove(0);
    }
    while cleaned.ends_with('.') || cleaned.ends_with(' ') {
        cleaned.pop();
    }
    if cleaned.is_empty() {
        return "download.bin".to_string();
    }
    let stem = cleaned.split('.').next().unwrap_or("").trim().to_ascii_uppercase();
    if RESERVED_NAMES.contains(&stem.as_str()) {
        cleaned = format!("file-{cleaned}");
    }
    if cleaned.chars().count() > 100 {
        // Keep the extension when shortening.
        let ext = Path::new(&cleaned).extension().and_then(|e| e.to_str()).map(|e| format!(".{}", &e.chars().take(12).collect::<String>())).unwrap_or_default();
        let base: String = cleaned.chars().take(100 - ext.chars().count()).collect();
        cleaned = format!("{base}{ext}");
    }
    if cleaned.is_empty() {
        "download.bin".to_string()
    } else {
        cleaned
    }
}

/* ------------------------------ feed parsing ---------------------------- */

#[derive(Debug, Deserialize)]
struct RawFeed {
    #[serde(default)]
    schema: Option<u32>,
    #[serde(default)]
    app: Option<String>,
    #[serde(default)]
    channels: Option<HashMap<String, RawChannel>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawChannel {
    #[serde(default)]
    version: Option<String>,
    #[serde(default)]
    codename: Option<String>,
    #[serde(default)]
    published: Option<String>,
    #[serde(default)]
    size_bytes: Option<u64>,
    #[serde(default)]
    download_url: Option<String>,
    #[serde(default)]
    sha256: Option<String>,
    #[serde(default)]
    min_version: Option<String>,
    #[serde(default)]
    notes: Option<Vec<String>>,
    #[serde(default)]
    url: Option<String>,
}

#[derive(Debug, Clone)]
pub struct FeedDoc {
    pub channels: HashMap<String, ReleaseInfo>,
}

fn bad_feed(message: &str) -> ApiError {
    ApiError::new("BAD_FEED", message)
}

fn clean_note(text: &str) -> String {
    let cleaned: String = text.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.chars().count() > 600 {
        let mut out: String = collapsed.chars().take(599).collect();
        out.push('…');
        out
    } else {
        collapsed
    }
}

/// Parse and validate an update feed. Every channel is validated; any unsafe link rejects the feed.
pub fn parse_feed(body: &str) -> ApiResult<FeedDoc> {
    if body.len() > MAX_FEED_BYTES {
        return Err(bad_feed("The update feed is too large."));
    }
    let raw: RawFeed = serde_json::from_str(body).map_err(|_| bad_feed("The update feed is not valid JSON."))?;
    if raw.schema != Some(1) {
        return Err(bad_feed("The update feed uses an unsupported schema."));
    }
    if raw.app.as_deref() != Some("code-companion") {
        return Err(bad_feed("This update feed belongs to a different app."));
    }
    let raw_channels = raw.channels.ok_or_else(|| bad_feed("The update feed has no channels."))?;
    if raw_channels.is_empty() {
        return Err(bad_feed("The update feed has no channels."));
    }
    let mut channels = HashMap::new();
    for (name, ch) in raw_channels {
        let channel_name = name.trim().to_lowercase();
        if channel_name != "stable" && channel_name != "beta" {
            continue;
        }
        let version = ch.version.unwrap_or_default().trim().trim_start_matches('v').to_string();
        let parsed = semver::Version::parse(&version).map_err(|_| bad_feed("The update feed has an invalid version number."))?;
        let _ = parsed;
        let codename = clean_note(ch.codename.as_deref().unwrap_or("Update"));
        let codename = if codename.is_empty() { "Update".to_string() } else { codename.chars().take(32).collect() };
        let published = clean_note(ch.published.as_deref().unwrap_or(""));
        let notes: Vec<String> = ch
            .notes
            .unwrap_or_default()
            .into_iter()
            .map(|n| clean_note(&n))
            .filter(|n| !n.is_empty())
            .take(40)
            .collect();
        let download_url = match ch.download_url {
            Some(url) if !url.trim().is_empty() => {
                if !url_is_allowed(&url) {
                    return Err(bad_feed("The update feed has an unsafe download link. Downloads must use HTTPS."));
                }
                Some(url.trim().to_string())
            }
            _ => None,
        };
        let sha256 = match ch.sha256 {
            Some(value) if !value.trim().is_empty() => {
                let normalized = value.trim().to_ascii_lowercase();
                if normalized.len() != 64 || !normalized.bytes().all(|b| b.is_ascii_hexdigit()) {
                    return Err(bad_feed("The update feed has an invalid SHA-256 checksum."));
                }
                Some(normalized)
            }
            _ => None,
        };
        if download_url.is_some() && sha256.is_none() {
            return Err(bad_feed("The update feed is missing the update file's SHA-256 checksum."));
        }
        let min_version = match ch.min_version {
            Some(value) if !value.trim().is_empty() => {
                let v = value.trim().trim_start_matches('v').to_string();
                semver::Version::parse(&v).map_err(|_| bad_feed("The update feed has an invalid minimum version."))?;
                Some(v)
            }
            _ => None,
        };
        let url = match ch.url {
            Some(value) if !value.trim().is_empty() => {
                if !url_is_allowed(&value) {
                    return Err(bad_feed("The update feed has an unsafe notes link."));
                }
                Some(value.trim().to_string())
            }
            _ => None,
        };
        channels.insert(
            channel_name,
            ReleaseInfo {
                version,
                codename,
                published,
                size_bytes: ch.size_bytes,
                notes,
                download_url,
                sha256,
                min_version,
                url,
            },
        );
    }
    if channels.is_empty() {
        return Err(bad_feed("The update feed has no stable or beta channel."));
    }
    Ok(FeedDoc { channels })
}

/* ------------------------------- HTTP ----------------------------------- */

fn http_agent(timeout_secs: u64, connect_secs: u64) -> ureq::Agent {
    // Use the OS TLS stack (SChannel on Windows). ureq's default provider is rustls,
    // which panics when the `rustls` feature is not compiled in.
    let tls = ureq::tls::TlsConfig::builder()
        .provider(ureq::tls::TlsProvider::NativeTls)
        .build();
    ureq::Agent::config_builder()
        .tls_config(tls)
        .timeout_global(Some(Duration::from_secs(timeout_secs)))
        .timeout_connect(Some(Duration::from_secs(connect_secs)))
        .http_status_as_error(false)
        .max_redirects(5)
        .user_agent(&format!("CodeCompanion/{}", crate::VERSION))
        .build()
        .into()
}

pub fn fetch_feed_text(url: &str) -> ApiResult<String> {
    let url = validate_feed_url(url).map_err(|_| bad_feed("The update feed address is not allowed."))?;
    let agent = http_agent(FEED_TIMEOUT_SECS, FEED_TIMEOUT_SECS);
    let mut response = agent
        .get(&url)
        .call()
        .map_err(|_| ApiError::new("NETWORK", "Could not reach the update server. Check your connection."))?;
    let status = response.status().as_u16();
    if !(200..300).contains(&status) {
        return Err(bad_feed(&format!("The update server answered with status {status}.")));
    }
    let mut body = String::new();
    response
        .body_mut()
        .with_config()
        .limit(MAX_FEED_BYTES as u64 + 1)
        .reader()
        .read_to_string(&mut body)
        .map_err(|_| bad_feed("The update feed is too large or could not be read."))?;
    if body.len() > MAX_FEED_BYTES {
        return Err(bad_feed("The update feed is too large."));
    }
    Ok(body)
}

/// Compare a feed document with the running version. Pure so it is easy to test.
pub fn decide_update(
    feed: &FeedDoc,
    channel: &str,
    current_version: &str,
    skipped_version: Option<&str>,
    force: bool,
    checked_at: &str,
) -> UpdateCheck {
    let Some(latest) = feed.channels.get(channel) else {
        return UpdateCheck {
            status: "error".into(),
            checked_at: checked_at.into(),
            current_version: current_version.into(),
            channel: channel.into(),
            latest: None,
            error: Some(format!("The update feed has no “{channel}” channel yet.")),
            error_code: Some("BAD_FEED".into()),
            skipped: None,
        };
    };
    let current = semver::Version::parse(current_version).ok();
    let newest = semver::Version::parse(&latest.version).ok();
    let available = match (current, newest) {
        (Some(c), Some(n)) => n > c,
        _ => false,
    };
    let is_skipped = skipped_version.is_some_and(|s| !s.is_empty() && s == latest.version);
    if available && is_skipped && !force {
        return UpdateCheck {
            status: "up_to_date".into(),
            checked_at: checked_at.into(),
            current_version: current_version.into(),
            channel: channel.into(),
            latest: Some(latest.clone()),
            error: None,
            error_code: None,
            skipped: Some(true),
        };
    }
    UpdateCheck {
        status: if available { "available".into() } else { "up_to_date".into() },
        checked_at: checked_at.into(),
        current_version: current_version.into(),
        channel: channel.into(),
        latest: Some(latest.clone()),
        error: None,
        error_code: None,
        skipped: None,
    }
}

/* ----------------------------- core methods ----------------------------- */

impl Core {
    pub fn update_state(&self) -> UpdateState {
        let prefs = self.prefs_snapshot();
        UpdateState {
            current: current_release(),
            channel: prefs.channel.clone(),
            feed_url: prefs.feed_url.clone().unwrap_or_else(|| DEFAULT_FEED_URL.to_string()),
            default_feed_url: DEFAULT_FEED_URL.to_string(),
            auto_check: prefs.auto_check,
            skipped_version: prefs.skipped_version.clone(),
            last_check: prefs.last_check.clone(),
        }
    }

    /// Check for an update. Never fails: network and feed problems come back as status "error".
    pub fn update_check(&self, force: bool) -> UpdateCheck {
        let prefs = self.prefs_snapshot();
        let feed_url = prefs.feed_url.clone().unwrap_or_else(|| DEFAULT_FEED_URL.to_string());
        let channel = prefs.channel.clone();
        let checked_at = crate::now_iso();
        let result = match fetch_feed_text(&feed_url).and_then(|text| parse_feed(&text)) {
            Ok(feed) => decide_update(
                &feed,
                &channel,
                crate::VERSION,
                prefs.skipped_version.as_deref(),
                force,
                &checked_at,
            ),
            Err(err) => UpdateCheck {
                status: "error".into(),
                checked_at: checked_at.clone(),
                current_version: crate::VERSION.to_string(),
                channel: channel.clone(),
                latest: None,
                error: Some(err.message.clone()),
                error_code: Some(if err.code == "BAD_FEED" { "BAD_FEED".into() } else { "NETWORK".into() }),
                skipped: None,
            },
        };
        let _ = self.update_prefs(|p| {
            p.last_check = Some(result.clone());
        });
        self.audit(
            "system",
            "update.check",
            &format!("status={} channel={} current={}", result.status, channel, crate::VERSION),
            result.status != "error",
        );
        result
    }

    pub fn update_set_prefs(&self, req: SetPrefsReq) -> ApiResult<UpdateState> {
        let owner = self.require_owner(&req.token)?;
        let mut changes: Vec<String> = Vec::new();
        let new_feed = match req.feed_url.as_deref() {
            Some(value) if value.trim().is_empty() => {
                changes.push("feed=default".into());
                Some(None)
            }
            Some(value) => {
                let valid = validate_feed_url(value)?;
                changes.push(format!("feed={valid}"));
                Some(Some(valid))
            }
            None => None,
        };
        let new_channel = match req.channel.as_deref() {
            Some(value) => {
                let ch = value.trim().to_lowercase();
                if ch != "stable" && ch != "beta" {
                    return Err(ApiError::new("VALIDATION", "The update channel must be “stable” or “beta”."));
                }
                changes.push(format!("channel={ch}"));
                Some(ch)
            }
            None => None,
        };
        let new_skipped = match req.skipped_version.as_deref() {
            Some(value) if value.trim().is_empty() => {
                changes.push("skipped=cleared".into());
                Some(None)
            }
            Some(value) => {
                let v = value.trim().trim_start_matches('v').to_string();
                semver::Version::parse(&v).map_err(|_| ApiError::new("VALIDATION", "That version number is not valid."))?;
                changes.push(format!("skipped={v}"));
                Some(Some(v))
            }
            None => None,
        };
        self.update_prefs(|p| {
            let mut feed_or_channel_changed = false;
            if let Some(feed) = new_feed {
                if p.feed_url != feed {
                    feed_or_channel_changed = true;
                }
                p.feed_url = feed;
            }
            if let Some(channel) = new_channel {
                if p.channel != channel {
                    feed_or_channel_changed = true;
                }
                p.channel = channel;
            }
            if let Some(skipped) = new_skipped {
                p.skipped_version = skipped;
            }
            if let Some(auto) = req.auto_check {
                p.auto_check = auto;
                changes.push(format!("autoCheck={auto}"));
            }
            if feed_or_channel_changed {
                p.last_check = None;
            }
        })?;
        self.audit(&owner.username, "update.prefs", &changes.join(" "), true);
        Ok(self.update_state())
    }

    pub fn whats_new_mark_seen(&self, req: WhatsNewSeenReq) -> ApiResult<()> {
        self.require_session(&req.token)?;
        let version: String = req.version.trim().chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-').take(24).collect();
        if version.is_empty() {
            return Err(ApiError::new("VALIDATION", "A version number is required."));
        }
        self.update_prefs(|p| {
            p.whats_new_seen = Some(version);
        })?;
        Ok(())
    }

    pub fn update_download(&self, req: DownloadReq) -> ApiResult<DownloadOut> {
        let owner = self.require_owner(&req.token)?;
        let url = req.url.trim().to_string();
        if !url_is_allowed(&url) {
            return Err(ApiError::new("VALIDATION", "Updates can only be downloaded over HTTPS."));
        }
        let expected = req.sha256.trim().to_ascii_lowercase();
        if expected.len() != 64 || !expected.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(ApiError::new("VALIDATION", "A SHA-256 checksum is required to download an update."));
        }
        if let Some(size) = req.size_bytes {
            if size > MAX_DOWNLOAD_BYTES {
                return Err(ApiError::new("TOO_LARGE", "That update is larger than the 512 MB limit."));
            }
        }
        let updates_dir = self.paths.updates_dir();
        std::fs::create_dir_all(&updates_dir)?;
        let file_name = safe_file_name(url.split(['?', '#']).next().unwrap_or(&url));
        let part_path = updates_dir.join(format!("{file_name}.part"));
        let final_path = updates_dir.join(&file_name);
        if final_path.exists() {
            let _ = std::fs::remove_file(&final_path);
        }

        let agent = http_agent(DOWNLOAD_TOTAL_SECS, DOWNLOAD_CONNECT_SECS);
        let mut response = agent
            .get(&url)
            .call()
            .map_err(|_| ApiError::new("NETWORK", "Could not download the update. Check your connection."))?;
        let status = response.status().as_u16();
        if !(200..300).contains(&status) {
            return Err(ApiError::new("NETWORK", format!("The update server answered with status {status}.")));
        }
        if let Some(len) = response.body().content_length() {
            if len > MAX_DOWNLOAD_BYTES {
                return Err(ApiError::new("TOO_LARGE", "That update is larger than the 512 MB limit."));
            }
        }

        let result = (|| -> ApiResult<(u64, Vec<u8>)> {
            let mut file = std::fs::File::create(&part_path)?;
            let mut reader = response.body_mut().with_config().limit(MAX_DOWNLOAD_BYTES + 1).reader();
            let mut buf = vec![0u8; 64 * 1024];
            let mut total: u64 = 0;
            let mut hasher = Sha256::new();
            loop {
                let n = reader.read(&mut buf).map_err(|_| ApiError::new("NETWORK", "The download stopped early. Check your connection and try again."))?;
                if n == 0 {
                    break;
                }
                total += n as u64;
                if total > MAX_DOWNLOAD_BYTES {
                    return Err(ApiError::new("TOO_LARGE", "That update is larger than the 512 MB limit."));
                }
                hasher.update(&buf[..n]);
                file.write_all(&buf[..n])?;
            }
            file.flush()?;
            drop(file);
            let digest = hex::encode(hasher.finalize());
            if digest != expected {
                return Err(ApiError::new(
                    "HASH_MISMATCH",
                    "The update file failed its security check (SHA-256 mismatch). Nothing was installed.",
                ));
            }
            Ok((total, digest.into_bytes()))
        })();

        let (total, digest_bytes) = match result {
            Ok(value) => value,
            Err(err) => {
                let _ = std::fs::remove_file(&part_path);
                return Err(err);
            }
        };
        std::fs::rename(&part_path, &final_path)?;
        let digest_hex = String::from_utf8_lossy(&digest_bytes).to_string();

        let lower_name = file_name.to_ascii_lowercase();
        let is_zip = lower_name.ends_with(".zip");
        let is_installer = lower_name.ends_with(".exe") || lower_name.ends_with(".msi");
        let staged = if is_zip {
            match stage_zip(&final_path) {
                Ok(staged) => Some(staged),
                Err(err) => {
                    let _ = std::fs::remove_file(&final_path);
                    return Err(err);
                }
            }
        } else {
            None
        };

        self.audit(
            &owner.username,
            "update.download",
            &format!("file={file_name} bytes={total} sha256=verified"),
            true,
        );
        Ok(DownloadOut {
            path: display_path(&final_path),
            size_bytes: total,
            sha256: digest_hex,
            file_name,
            staged,
            is_installer,
        })
    }

    /// Start installing a verified update. Returns the message for the UI; the caller exits the app.
    pub fn update_install(&self, req: InstallReq) -> ApiResult<InstallOut> {
        let owner = self.require_owner(&req.token)?;
        let updates_dir = self.paths.updates_dir();
        std::fs::create_dir_all(&updates_dir)?;
        let updates_canon = std::fs::canonicalize(&updates_dir)?;
        let candidate = PathBuf::from(req.path.trim());
        let canonical = std::fs::canonicalize(&candidate)
            .map_err(|_| ApiError::new("NOT_FOUND", "That update file is no longer there. Download it again."))?;
        if !canonical.starts_with(&updates_canon) {
            return Err(ApiError::new("UNSAFE_PATH", "The update must be a file inside Code Companion's own update folder."));
        }
        if canonical.is_dir() {
            return self.install_staged(&owner.username, &canonical, &updates_canon);
        }
        let lower = canonical.file_name().and_then(|n| n.to_str()).unwrap_or("").to_ascii_lowercase();
        if lower.ends_with(".exe") || lower.ends_with(".msi") {
            spawn_detached_installer(&canonical)?;
            self.audit(&owner.username, "update.install", "Installer started.", true);
            return Ok(InstallOut {
                ok: true,
                message: "The installer is starting. Code Companion will close now so it can finish.".into(),
            });
        }
        if lower.ends_with(".zip") {
            let staged = stage_zip(&canonical)?;
            let dir = PathBuf::from(&staged.dir);
            return self.install_staged(&owner.username, &dir, &updates_canon);
        }
        Err(ApiError::new("VALIDATION", "That file is not an update package."))
    }

    fn install_staged(&self, actor: &str, staging: &Path, updates_canon: &Path) -> ApiResult<InstallOut> {
        let staging = std::fs::canonicalize(staging)
            .map_err(|_| ApiError::new("NOT_FOUND", "That update folder is no longer there. Download it again."))?;
        let staging = staging.as_path();
        if !staging.starts_with(updates_canon) {
            return Err(ApiError::new("UNSAFE_PATH", "The update must be inside Code Companion's own update folder."));
        }
        let staged_exe = find_update_exe(staging)
            .ok_or_else(|| ApiError::new("BAD_FEED", "The update package does not contain Code Companion.exe."))?;
        let next_name = staged_exe.file_name().and_then(|n| n.to_str()).unwrap_or(UPDATE_EXE_NAME).to_string();
        let current_exe = std::env::current_exe()?;
        let app_dir = current_exe
            .parent()
            .ok_or_else(|| ApiError::new("IO", "Could not find the Code Companion program folder."))?
            .to_path_buf();
        let current_name = current_exe.file_name().and_then(|n| n.to_str()).unwrap_or("Code Companion.exe").to_string();
        let script_path = staging.join("apply-update.cmd");
        let script = build_apply_script(staging, &app_dir, &current_name, &next_name, true);
        std::fs::write(&script_path, script.as_bytes())?;
        spawn_apply_script(&script_path, staging)?;
        self.audit(
            actor,
            "update.install",
            &format!("staged={} next={next_name}", staging.file_name().and_then(|n| n.to_str()).unwrap_or("staging")),
            true,
        );
        Ok(InstallOut {
            ok: true,
            message: "Update started. Code Companion will close and restart in a moment.".into(),
        })
    }
}

/* ------------------------- staging, install helpers --------------------- */

/// Strip the Windows verbatim prefix so paths look normal in the UI.
pub fn display_path(path: &Path) -> String {
    let text = path.to_string_lossy().to_string();
    text.strip_prefix(r"\\?\").unwrap_or(&text).to_string()
}

fn version_from_name(name: &str) -> Option<String> {
    // Look at the plain file name (no folders, query or fragment), then at each token.
    // "code-companion-1.1.0-windows-x64.zip" and "code-companion-v2.4.10.zip" both yield
    // the leading numeric version; anything without one yields None.
    let clean = name.split(['?', '#']).next().unwrap_or(name);
    for token in clean.split(['-', '_', ' ', '/', '\\']) {
        let candidate = token.trim().trim_start_matches(['v', 'V']);
        let bytes = candidate.as_bytes();
        let mut end = 0usize;
        let mut dots = 0usize;
        while end < bytes.len() {
            let b = bytes[end];
            if b.is_ascii_digit() {
                end += 1;
            } else if b == b'.'
                && dots < 2
                && end > 0
                && bytes[end - 1].is_ascii_digit()
                && bytes.get(end + 1).is_some_and(|n| n.is_ascii_digit())
            {
                dots += 1;
                end += 1;
            } else {
                break;
            }
        }
        if dots == 0 {
            continue;
        }
        let numeric = &candidate[..end];
        let padded = if dots == 1 { format!("{numeric}.0") } else { numeric.to_string() };
        if let Ok(parsed) = semver::Version::parse(&padded) {
            return Some(parsed.to_string());
        }
    }
    None
}

pub fn find_update_exe(dir: &Path) -> Option<PathBuf> {
    let mut stack = vec![dir.to_path_buf()];
    let mut found: Vec<PathBuf> = Vec::new();
    while let Some(current) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&current) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                stack.push(path);
            } else if path
                .file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.eq_ignore_ascii_case(UPDATE_EXE_NAME))
            {
                found.push(path);
            }
        }
    }
    found.sort();
    found.into_iter().next()
}

/// Extract a downloaded zip into updates/staging-<name>/ and check that it contains the app.
pub fn stage_zip(zip_path: &Path) -> ApiResult<StagedUpdate> {
    let updates_dir = zip_path
        .parent()
        .ok_or_else(|| ApiError::new("IO", "The update file has no folder."))?;
    let stem = zip_path.file_stem().and_then(|s| s.to_str()).unwrap_or("update");
    let stem = safe_file_name(stem).to_ascii_lowercase().replace(['.', ' '], "-");
    let staging = updates_dir.join(format!("staging-{stem}"));
    if staging.exists() {
        std::fs::remove_dir_all(&staging)?;
    }
    let bytes = std::fs::read(zip_path)?;
    let files = match zipx::extract_zip(&bytes, &staging) {
        Ok(files) => files,
        Err(err) => {
            let _ = std::fs::remove_dir_all(&staging);
            return Err(err);
        }
    };
    let Some(exe) = find_update_exe(&staging) else {
        let _ = std::fs::remove_dir_all(&staging);
        return Err(ApiError::new("BAD_FEED", "The update package does not contain Code Companion.exe."));
    };
    let exe_name = exe.file_name().and_then(|n| n.to_str()).unwrap_or(UPDATE_EXE_NAME).to_string();
    let version = version_from_name(zip_path.file_name().and_then(|n| n.to_str()).unwrap_or(""));
    Ok(StagedUpdate { dir: display_path(&staging), exe_name, files, version })
}

/// Batch script that waits for the app to exit, swaps files, restarts and deletes itself.
pub fn build_apply_script(staging: &Path, target: &Path, current_exe_name: &str, next_exe_name: &str, relaunch: bool) -> String {
    let staging = display_path(staging);
    let target = display_path(target);
    let mut lines = vec![
        "@echo off".to_string(),
        "setlocal EnableExtensions".to_string(),
        "rem Code Companion update helper: waits for the app to close, swaps files and restarts it.".to_string(),
        "ping -n 4 127.0.0.1 >nul".to_string(),
        format!("set \"TARGET={target}\""),
        format!("set \"STAGING={staging}\""),
        format!("set \"CURRENT={current_exe_name}\""),
        format!("set \"NEXT={next_exe_name}\""),
        "if exist \"%TARGET%\\%CURRENT%.old\" del /F /Q \"%TARGET%\\%CURRENT%.old\" >nul 2>&1".to_string(),
        "rem Wait up to about 20 seconds for the app to let go of its exe, then swap.".to_string(),
        "set \"TRIES=0\"".to_string(),
        ":cclock".to_string(),
        "if not exist \"%TARGET%\\%CURRENT%\" goto cccopy".to_string(),
        "move /Y \"%TARGET%\\%CURRENT%\" \"%TARGET%\\%CURRENT%.old\" >nul 2>&1".to_string(),
        "if not exist \"%TARGET%\\%CURRENT%\" goto cccopy".to_string(),
        "set /a TRIES+=1".to_string(),
        "if %TRIES% GEQ 20 goto cccopy".to_string(),
        "ping -n 2 127.0.0.1 >nul".to_string(),
        "goto cclock".to_string(),
        ":cccopy".to_string(),
        "xcopy /E /I /Y /Q \"%STAGING%\\*\" \"%TARGET%\\\" >nul".to_string(),
        "if errorlevel 1 goto ccrollback".to_string(),
        "if exist \"%TARGET%\\%CURRENT%.old\" del /F /Q \"%TARGET%\\%CURRENT%.old\" >nul 2>&1".to_string(),
        "if exist \"%TARGET%\\apply-update.cmd\" del /F /Q \"%TARGET%\\apply-update.cmd\" >nul 2>&1".to_string(),
        "goto ccfinish".to_string(),
        ":ccrollback".to_string(),
        "if exist \"%TARGET%\\%CURRENT%.old\" move /Y \"%TARGET%\\%CURRENT%.old\" \"%TARGET%\\%CURRENT%\" >nul 2>&1".to_string(),
        ":ccfinish".to_string(),
    ];
    if relaunch {
        lines.push("start \"\" \"%TARGET%\\%NEXT%\"".to_string());
    }
    lines.push("start /b \"\" cmd /c del \"%~f0\" >nul 2>&1".to_string());
    lines.join("\r\n") + "\r\n"
}

/// Rust version of the file swap, used by tests and as the reference for the script.
pub fn perform_swap(staging: &Path, target: &Path, current_exe_name: &str, next_exe_name: &str) -> ApiResult<()> {
    let current_path = target.join(current_exe_name);
    let backup_path = target.join(format!("{current_exe_name}.old"));
    let had_current = current_path.exists();
    if backup_path.exists() {
        std::fs::remove_file(&backup_path)?;
    }
    if had_current {
        // Match the helper script: give the closing app a moment to release its exe.
        let mut renamed = false;
        let mut last_err = None;
        for attempt in 0..20 {
            match std::fs::rename(&current_path, &backup_path) {
                Ok(()) => { renamed = true; break; }
                Err(err) => {
                    last_err = Some(err);
                    if attempt < 19 {
                        std::thread::sleep(std::time::Duration::from_millis(500));
                    }
                }
            }
        }
        if !renamed {
            return Err(last_err.map(ApiError::from).unwrap_or_else(|| ApiError::new("IO", "Code Companion is still running, so its program file could not be replaced.")));
        }
    }
    let copy_result = copy_dir_contents(staging, target);
    if let Err(err) = copy_result {
        if had_current && backup_path.exists() {
            let _ = std::fs::rename(&backup_path, &current_path);
        }
        return Err(err);
    }
    if backup_path.exists() {
        let _ = std::fs::remove_file(&backup_path);
    }
    let _ = std::fs::remove_file(target.join("apply-update.cmd"));
    if !target.join(next_exe_name).exists() {
        return Err(ApiError::new("IO", "The update did not place Code Companion.exe in the program folder."));
    }
    Ok(())
}

fn copy_dir_contents(from: &Path, to: &Path) -> ApiResult<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let src = entry.path();
        let name = entry.file_name();
        if name == "apply-update.cmd" || name.to_string_lossy().ends_with(".part") {
            continue;
        }
        let dst = to.join(&name);
        if src.is_dir() {
            copy_dir_contents(&src, &dst)?;
        } else {
            std::fs::copy(&src, &dst)?;
        }
    }
    Ok(())
}

#[cfg(windows)]
fn spawn_detached_installer(path: &Path) -> ApiResult<()> {
    use std::os::windows::process::CommandExt;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    let path = PathBuf::from(display_path(path));
    let mut cmd = std::process::Command::new(&path);
    if let Some(parent) = path.parent() {
        cmd.current_dir(parent);
    }
    cmd.creation_flags(CREATE_NEW_PROCESS_GROUP);
    cmd.spawn().map_err(|e| ApiError::new("IO", format!("Could not start the installer: {e}")))?;
    Ok(())
}

#[cfg(not(windows))]
fn spawn_detached_installer(path: &Path) -> ApiResult<()> {
    std::process::Command::new(path)
        .spawn()
        .map_err(|e| ApiError::new("IO", format!("Could not start the installer: {e}")))?;
    Ok(())
}

#[cfg(windows)]
fn spawn_apply_script(script: &Path, cwd: &Path) -> ApiResult<()> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    // canonicalize() returns \\?\ paths. cmd.exe answers those with a syntax error and
    // never runs the script, which left the app closed with no window after an update.
    let script = PathBuf::from(display_path(script));
    let cwd = PathBuf::from(display_path(cwd));
    std::process::Command::new("cmd")
        .arg("/C")
        .arg(&script)
        .current_dir(&cwd)
        .creation_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|e| ApiError::new("IO", format!("Could not start the update helper: {e}")))?;
    Ok(())
}

#[cfg(not(windows))]
fn spawn_apply_script(script: &Path, cwd: &Path) -> ApiResult<()> {
    std::process::Command::new("sh")
        .arg(script)
        .current_dir(cwd)
        .spawn()
        .map_err(|e| ApiError::new("IO", format!("Could not start the update helper: {e}")))?;
    Ok(())
}

/// Verify a digest string without touching the filesystem (used by the Security Lab).
pub fn verify_digest_hex(data: &[u8], expected_hex: &str) -> ApiResult<String> {
    let actual = sha256_hex(data);
    if actual.eq_ignore_ascii_case(expected_hex.trim()) {
        Ok(actual)
    } else {
        Err(ApiError::new("HASH_MISMATCH", "The update file failed its security check (SHA-256 mismatch)."))
    }
}

/// Directory size in bytes, used for the owner data summary.
pub fn dir_size(path: &Path) -> u64 {
    let mut total = 0u64;
    let mut stack = vec![path.to_path_buf()];
    while let Some(current) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&current) else { continue };
        for entry in entries.flatten() {
            let p = entry.path();
            match entry.metadata() {
                Ok(meta) if meta.is_dir() => stack.push(p),
                Ok(meta) => total = total.saturating_add(meta.len()),
                Err(_) => {}
            }
        }
    }
    total
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_feed(version: &str) -> String {
        format!(
            r#"{{
              "schema": 1,
              "app": "code-companion",
              "channels": {{
                "stable": {{
                  "version": "{version}",
                  "codename": "Ember",
                  "published": "2027-01-10",
                  "sizeBytes": 42000000,
                  "downloadUrl": "https://example.com/code-companion-{version}-windows-x64.zip",
                  "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                  "minVersion": "1.0.0",
                  "notes": ["One change.", "Two change.", "  "]
                }}
              }}
            }}"#
        )
    }

    #[test]
    fn feed_parses_and_cleans_notes() {
        let feed = parse_feed(&sample_feed("1.1.0")).unwrap();
        let stable = feed.channels.get("stable").unwrap();
        assert_eq!(stable.version, "1.1.0");
        assert_eq!(stable.codename, "Ember");
        assert_eq!(stable.notes, vec!["One change.", "Two change."]);
        assert_eq!(stable.sha256.as_deref().unwrap().len(), 64);
    }

    #[test]
    fn feed_rejects_bad_inputs() {
        assert_eq!(parse_feed("not json").unwrap_err().code, "BAD_FEED");
        assert_eq!(parse_feed("{}").unwrap_err().code, "BAD_FEED");
        let wrong_app = sample_feed("1.1.0").replace("\"code-companion\"", "\"other-app\"");
        assert!(parse_feed(&wrong_app).unwrap_err().message.contains("different app"));
        let http_link = sample_feed("1.1.0").replace("https://example.com/code-companion", "http://example.com/code-companion");
        assert!(parse_feed(&http_link).unwrap_err().message.contains("HTTPS"));
        let no_checksum = sample_feed("1.1.0").replace("\"sha256\": \"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",", "");
        assert!(parse_feed(&no_checksum).is_err());
        let bad_hash = sample_feed("1.1.0").replace("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "zzzz");
        assert!(parse_feed(&bad_hash).is_err());
        let bad_version = sample_feed("not-a-version");
        assert!(parse_feed(&bad_version).is_err());
        // Localhost http downloads are allowed for testing.
        let local = sample_feed("1.1.0").replace("https://example.com/", "http://127.0.0.1:8765/");
        assert!(parse_feed(&local).is_ok());
    }

    #[test]
    fn url_rules_are_strict() {
        assert!(url_is_allowed("https://example.com/updates/latest.json"));
        assert!(url_is_allowed("http://127.0.0.1:8765/feed.json"));
        assert!(url_is_allowed("http://localhost/feed.json"));
        assert!(!url_is_allowed("http://example.com/feed.json"));
        assert!(!url_is_allowed("ftp://example.com/feed.json"));
        assert!(!url_is_allowed("file:///C:/Windows/win.ini"));
        assert!(!url_is_allowed("https://"));
        assert!(!url_is_allowed("javascript:alert(1)"));
        assert!(!url_is_allowed("https://example.com/a b"));
        assert!(!url_is_allowed("http://127.0.0.1.evil.com/feed.json"));
    }

    #[test]
    fn update_decisions_cover_available_current_and_skipped() {
        let feed = parse_feed(&sample_feed("1.1.0")).unwrap();
        let newer = decide_update(&feed, "stable", "1.0.0", None, false, "now");
        assert_eq!(newer.status, "available");
        assert_eq!(newer.latest.as_ref().unwrap().version, "1.1.0");
        let same = decide_update(&feed, "stable", "1.1.0", None, false, "now");
        assert_eq!(same.status, "up_to_date");
        let older = decide_update(&feed, "stable", "2.0.0", None, false, "now");
        assert_eq!(older.status, "up_to_date");
        let skipped = decide_update(&feed, "stable", "1.0.0", Some("1.1.0"), false, "now");
        assert_eq!(skipped.status, "up_to_date");
        assert_eq!(skipped.skipped, Some(true));
        let forced = decide_update(&feed, "stable", "1.0.0", Some("1.1.0"), true, "now");
        assert_eq!(forced.status, "available");
        let missing = decide_update(&feed, "beta", "1.0.0", None, false, "now");
        assert_eq!(missing.status, "error");
        assert_eq!(missing.error_code.as_deref(), Some("BAD_FEED"));
    }

    #[test]
    fn safe_file_names_are_flat_and_safe() {
        assert_eq!(safe_file_name("..\\..\\evil.exe"), "evil.exe");
        assert_eq!(safe_file_name("C:\\Windows\\System32\\x.dll"), "x.dll");
        assert_eq!(safe_file_name("con"), "file-con");
        assert_eq!(safe_file_name("aux.zip"), "file-aux.zip");
        assert_eq!(safe_file_name("a/b/c.zip"), "c.zip");
        assert_eq!(safe_file_name(""), "download.bin");
        assert_eq!(safe_file_name(".."), "download.bin");
        assert_eq!(safe_file_name("..."), "download.bin");
        assert_eq!(safe_file_name("   "), "download.bin");
        assert_eq!(safe_file_name("bad<name>?\u{0}.exe"), "badname.exe");
        assert_eq!(safe_file_name("NUL.txt"), "file-NUL.txt");
        assert_eq!(safe_file_name("COM1"), "file-COM1");
        assert_eq!(safe_file_name("https://x.test/dir/code-companion-1.1.0.zip?token=abc"), "code-companion-1.1.0.zip");
        let long = safe_file_name(&format!("{}.zip", "a".repeat(300)));
        assert!(long.chars().count() <= 100);
        assert!(long.ends_with(".zip"));
    }

    #[test]
    fn digest_verification_accepts_and_rejects() {
        let data = b"code companion update payload";
        let good = sha256_hex(data);
        assert_eq!(verify_digest_hex(data, &good).unwrap(), good);
        assert_eq!(verify_digest_hex(data, &good.to_uppercase()).unwrap(), good);
        let err = verify_digest_hex(data, &"0".repeat(64)).unwrap_err();
        assert_eq!(err.code, "HASH_MISMATCH");
    }

    #[test]
    fn version_is_extracted_from_file_names() {
        assert_eq!(version_from_name("code-companion-1.1.0-windows-x64.zip").as_deref(), Some("1.1.0"));
        assert_eq!(version_from_name("code-companion-v2.4.10.zip").as_deref(), Some("2.4.10"));
        assert_eq!(version_from_name("update.zip"), None);
    }

    #[test]
    fn swap_replaces_files_and_keeps_the_new_exe() {
        let root = std::env::temp_dir().join(format!("cc-swap-{}", uuid::Uuid::new_v4()));
        let staging = root.join("staging");
        let target = root.join("target");
        std::fs::create_dir_all(&staging).unwrap();
        std::fs::create_dir_all(&target).unwrap();
        std::fs::write(target.join("Code Companion.exe"), b"old exe").unwrap();
        std::fs::write(target.join("old-only.txt"), b"keep me").unwrap();
        std::fs::write(staging.join("Code Companion.exe"), b"new exe").unwrap();
        std::fs::write(staging.join("apply-update.cmd"), b"script").unwrap();
        perform_swap(&staging, &target, "Code Companion.exe", "Code Companion.exe").unwrap();
        assert_eq!(std::fs::read(target.join("Code Companion.exe")).unwrap(), b"new exe");
        assert!(target.join("old-only.txt").exists());
        assert!(!target.join("Code Companion.exe.old").exists());
        assert!(!target.join("apply-update.cmd").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(windows)]
    #[test]
    fn generated_apply_script_really_swaps_files() {
        let root = std::env::temp_dir().join(format!("cc-script-{}", uuid::Uuid::new_v4()));
        let staging = root.join("staging");
        let target = root.join("target");
        std::fs::create_dir_all(&staging).unwrap();
        std::fs::create_dir_all(&target).unwrap();
        std::fs::write(target.join("Code Companion.exe"), b"old exe").unwrap();
        std::fs::write(staging.join("Code Companion.exe"), b"new exe").unwrap();
        let script = build_apply_script(&staging, &target, "Code Companion.exe", "Code Companion.exe", false);
        assert!(script.contains("xcopy /E /I /Y /Q"));
        assert!(script.contains(":ccrollback"));
        assert!(script.contains("del \"%~f0\""));
        let script_path = staging.join("apply-update.cmd");
        std::fs::write(&script_path, script).unwrap();
        let status = std::process::Command::new("cmd")
            .arg("/C")
            .arg(&script_path)
            .current_dir(&staging)
            .status()
            .unwrap();
        assert!(status.success());
        // The script waits 3 seconds (ping -n 4).
        let deadline = std::time::Instant::now() + Duration::from_secs(15);
        let mut swapped = false;
        while std::time::Instant::now() < deadline {
            if std::fs::read(target.join("Code Companion.exe")).map(|d| d == b"new exe").unwrap_or(false) {
                swapped = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(200));
        }
        assert!(swapped, "the helper script should replace Code Companion.exe");
        std::thread::sleep(Duration::from_millis(800));
        assert!(!target.join("Code Companion.exe.old").exists(), "backup is removed after a good copy");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(windows)]
    #[test]
    fn helper_runs_from_a_canonical_verbatim_staging_path() {
        // install_staged() canonicalizes the staging folder, which yields \\?\C:\... paths.
        // cmd.exe rejects those as a script argument, so the helper must get a plain path.
        let root = std::env::temp_dir().join(format!("cc-verbatim-{}", uuid::Uuid::new_v4()));
        let staging = root.join("staging folder");
        let target = root.join("target folder");
        std::fs::create_dir_all(&staging).unwrap();
        std::fs::create_dir_all(&target).unwrap();
        std::fs::write(target.join("Code Companion.exe"), b"old exe").unwrap();
        std::fs::write(staging.join("Code Companion.exe"), b"new exe").unwrap();
        let canon_staging = std::fs::canonicalize(&staging).unwrap();
        assert!(canon_staging.to_string_lossy().starts_with(r"\\?"), "canonicalize returns a verbatim path on Windows");
        let script = build_apply_script(&canon_staging, &target, "Code Companion.exe", "Code Companion.exe", false);
        let script_path = canon_staging.join("apply-update.cmd");
        std::fs::write(&script_path, script).unwrap();
        spawn_apply_script(&script_path, &canon_staging).unwrap();
        let deadline = std::time::Instant::now() + Duration::from_secs(15);
        let mut swapped = false;
        while std::time::Instant::now() < deadline {
            if std::fs::read(target.join("Code Companion.exe")).map(|d| d == b"new exe").unwrap_or(false) {
                swapped = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(150));
        }
        assert!(swapped, "the helper started from a canonical staging path must swap the exe");
        std::thread::sleep(Duration::from_millis(500));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(windows)]
    #[test]
    fn helper_waits_for_a_locked_exe_then_swaps() {
        use std::os::windows::fs::OpenOptionsExt;
        let root = std::env::temp_dir().join(format!("cc-retry-{}", uuid::Uuid::new_v4()));
        let staging = root.join("staging folder");
        let target = root.join("target folder");
        std::fs::create_dir_all(&staging).unwrap();
        std::fs::create_dir_all(&target).unwrap();
        std::fs::write(target.join("Code Companion.exe"), b"old exe").unwrap();
        std::fs::write(staging.join("Code Companion.exe"), b"new exe").unwrap();
        // Hold the old exe open with no sharing, the way Windows holds a running program.
        let lock = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .share_mode(0)
            .open(target.join("Code Companion.exe"))
            .unwrap();
        let canon_staging = std::fs::canonicalize(&staging).unwrap();
        let script = build_apply_script(&canon_staging, &target, "Code Companion.exe", "Code Companion.exe", false);
        let script_path = canon_staging.join("apply-update.cmd");
        std::fs::write(&script_path, script).unwrap();
        spawn_apply_script(&script_path, &canon_staging).unwrap();
        // Keep the exe locked past the first swap attempt (the 3 s wait), then let go.
        // A helper without the retry loop gives up here and never swaps the file.
        std::thread::sleep(Duration::from_millis(4300));
        drop(lock);
        let deadline = std::time::Instant::now() + Duration::from_secs(15);
        let mut swapped = false;
        while std::time::Instant::now() < deadline {
            if std::fs::read(target.join("Code Companion.exe")).map(|d| d == b"new exe").unwrap_or(false) {
                swapped = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(150));
        }
        assert!(swapped, "the helper must retry until the locked exe is free, then swap it");
        std::thread::sleep(Duration::from_millis(700));
        assert!(!target.join("Code Companion.exe.old").exists(), "backup is removed after a good copy");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(windows)]
    #[test]
    fn detached_installer_spawns_from_a_verbatim_path() {
        let sys = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let sample = PathBuf::from(sys).join("System32").join("whoami.exe");
        if !sample.exists() {
            return;
        }
        let root = std::env::temp_dir().join(format!("cc-inst-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let copy = root.join("fake setup.exe");
        std::fs::copy(&sample, &copy).unwrap();
        let canon = std::fs::canonicalize(&copy).unwrap();
        assert!(canon.to_string_lossy().starts_with(r"\\?"), "canonicalize returns a verbatim path on Windows");
        let spawned = spawn_detached_installer(&canon);
        std::thread::sleep(Duration::from_millis(400));
        let _ = std::fs::remove_dir_all(&root);
        spawned.expect("the installer must start from a canonical verbatim path");
    }

    #[test]
    fn stage_zip_requires_code_companion_exe() {
        let root = std::env::temp_dir().join(format!("cc-stage-{}", uuid::Uuid::new_v4()));
        let updates = root.join("updates");
        std::fs::create_dir_all(&updates).unwrap();
        // Build zips with the same tiny writer used by the zipx tests.
        let good_zip = build_stored_zip(&[("Code Companion.exe", b"new exe"), ("readme.txt", b"notes")]);
        let good_path = updates.join("code-companion-1.2.0-windows-x64.zip");
        std::fs::write(&good_path, &good_zip).unwrap();
        let staged = stage_zip(&good_path).unwrap();
        assert_eq!(staged.exe_name, "Code Companion.exe");
        assert_eq!(staged.version.as_deref(), Some("1.2.0"));
        assert!(Path::new(&staged.dir).join("Code Companion.exe").exists());
        assert!(staged.dir.contains("staging-"));

        let bad_path = updates.join("code-companion-1.3.0.zip");
        std::fs::write(&bad_path, build_stored_zip(&[("readme.txt", b"no exe here")])).unwrap();
        let err = stage_zip(&bad_path).unwrap_err();
        assert_eq!(err.code, "BAD_FEED");
        assert!(err.message.contains("does not contain Code Companion.exe"));

        let slip_path = updates.join("slip.zip");
        std::fs::write(&slip_path, build_stored_zip(&[("../evil.exe", b"x")])).unwrap();
        assert!(stage_zip(&slip_path).is_err());
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Tiny stored-method zip builder for tests in this module.
    fn build_stored_zip(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut out = Vec::new();
        let mut central = Vec::new();
        for (name, data) in files {
            let offset = out.len() as u32;
            let mut hasher = crc32fast::Hasher::new();
            hasher.update(data);
            let crc = hasher.finalize();
            out.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
            out.extend_from_slice(&[20, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
            out.extend_from_slice(&crc.to_le_bytes());
            out.extend_from_slice(&(data.len() as u32).to_le_bytes());
            out.extend_from_slice(&(data.len() as u32).to_le_bytes());
            out.extend_from_slice(&(name.len() as u16).to_le_bytes());
            out.extend_from_slice(&0u16.to_le_bytes());
            out.extend_from_slice(name.as_bytes());
            out.extend_from_slice(data);
            central.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
            central.extend_from_slice(&[20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
            central.extend_from_slice(&crc.to_le_bytes());
            central.extend_from_slice(&(data.len() as u32).to_le_bytes());
            central.extend_from_slice(&(data.len() as u32).to_le_bytes());
            central.extend_from_slice(&(name.len() as u16).to_le_bytes());
            central.extend_from_slice(&[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
            central.extend_from_slice(&offset.to_le_bytes());
            central.extend_from_slice(name.as_bytes());
        }
        let cd_offset = out.len() as u32;
        let cd_size = central.len() as u32;
        out.extend_from_slice(&central);
        out.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
        out.extend_from_slice(&[0, 0, 0, 0]);
        out.extend_from_slice(&(files.len() as u16).to_le_bytes());
        out.extend_from_slice(&(files.len() as u16).to_le_bytes());
        out.extend_from_slice(&cd_size.to_le_bytes());
        out.extend_from_slice(&cd_offset.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out
    }

    #[test]
    fn dir_size_sums_files() {
        let root = std::env::temp_dir().join(format!("cc-dirsize-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(root.join("a")).unwrap();
        std::fs::write(root.join("a/one.bin"), vec![0u8; 100]).unwrap();
        std::fs::write(root.join("two.bin"), vec![0u8; 50]).unwrap();
        assert_eq!(dir_size(&root), 150);
        assert_eq!(dir_size(&root.join("missing")), 0);
        let _ = std::fs::remove_dir_all(&root);
    }
}
