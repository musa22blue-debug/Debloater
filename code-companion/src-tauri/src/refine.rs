// Refine AI 6 backend: real hardware info, a guarded HTTP bridge for web research
// (needed because the webview cannot reach search APIs or most pages directly),
// and local LoRA/QLoRA training jobs.
//
// Security notes:
// - Web requests are validated before they leave the app: http/https only, no
//   credentials in the URL, private and loopback hosts blocked (except an
//   explicit localhost request from the desktop UI), DNS answers checked, no
//   redirect following, header/body/time/size limits, and API keys are never
//   sent over plain http. Headers and bodies are never logged.
// - Training runs only the embedded script, only inside its own job folder
//   under the app data folder. Nothing is installed automatically and no
//   system setting is changed.
use crate::error::{ApiError, ApiResult};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::Read;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, ToSocketAddrs};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;

pub const MAX_HTTP_BYTES: usize = 2_000_000;
pub const DEFAULT_HTTP_BYTES: usize = 400_000;
pub const MAX_HTTP_BODY: usize = 1_000_000;
pub const MAX_HEADERS: usize = 20;
pub const MIN_TIMEOUT_MS: u64 = 1_000;
pub const MAX_TIMEOUT_MS: u64 = 180_000;
pub const MAX_TRAIN_BYTES: usize = 20 * 1024 * 1024;
pub const MAX_BASE_MODEL_CHARS: usize = 200;
const TRAIN_SCRIPT: &str = include_str!("../../tools/refine_lora.py");
const PROBE_SCRIPT: &str = r#"
import importlib.util, json, platform
def info(name):
    try:
        if importlib.util.find_spec(name) is None:
            return None
        mod = __import__(name)
        return str(getattr(mod, "__version__", "installed"))[:40]
    except Exception:
        return None
names = ["torch", "peft", "transformers", "datasets", "accelerate", "bitsandbytes"]
pkgs = {n: info(n) for n in names}
cuda = False
mps = False
note = ""
if pkgs.get("torch"):
    try:
        import torch
        cuda = bool(torch.cuda.is_available())
        backends = getattr(torch, "backends", None)
        mps_backend = getattr(backends, "mps", None) if backends else None
        mps = bool(mps_backend and mps_backend.is_available())
        if cuda:
            note = "CUDA GPU found."
        elif mps:
            note = "Apple MPS GPU found."
        else:
            note = "No CUDA GPU was found. LoRA can run on CPU, but it is slow. QLoRA needs a CUDA GPU."
    except Exception as exc:
        note = "PyTorch is installed but could not start: " + str(exc)[:160]
else:
    note = "PyTorch is not installed."
print(json.dumps({"pythonVersion": platform.python_version(), "packages": pkgs, "accelerator": {"cuda": cuda, "mps": mps, "note": note}}))
"#;

/* ------------------------------- shapes --------------------------------- */

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub os: String,
    pub arch: String,
    pub cpus: usize,
    pub total_ram_mb: Option<u64>,
    pub available_ram_mb: Option<u64>,
    pub app_version: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpReq {
    pub url: String,
    #[serde(default)]
    pub method: Option<String>,
    #[serde(default)]
    pub headers: Option<HashMap<String, String>>,
    #[serde(default)]
    pub body: Option<String>,
    #[serde(default)]
    pub timeout_ms: Option<u64>,
    #[serde(default)]
    pub max_bytes: Option<usize>,
    #[serde(default)]
    pub allow_local: Option<bool>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HttpOut {
    pub ok: bool,
    pub status: u16,
    pub body: String,
    pub truncated: bool,
    pub final_url: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PythonInfo {
    pub available: bool,
    pub command: String,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
pub struct PackagesInfo {
    pub torch: Option<String>,
    pub peft: Option<String>,
    pub transformers: Option<String>,
    pub datasets: Option<String>,
    pub accelerate: Option<String>,
    pub bitsandbytes: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AcceleratorInfo {
    pub cuda: bool,
    pub mps: bool,
    pub note: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeOut {
    pub python: PythonInfo,
    pub packages: PackagesInfo,
    pub accelerator: AcceleratorInfo,
    pub ready: bool,
    pub message: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrainStartReq {
    pub job_id: String,
    pub base_model: String,
    pub config: Value,
    pub train_jsonl: String,
    #[serde(default)]
    pub val_jsonl: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TrainStartOut {
    pub job_id: String,
    pub started: bool,
    pub dir: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrainStatusReq {
    pub job_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrainStopReq {
    pub job_id: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrainStatusOut {
    pub job_id: String,
    pub state: String,
    pub step: u64,
    pub total_steps: u64,
    pub epoch: Option<f64>,
    pub loss: Option<f64>,
    pub eval_loss: Option<f64>,
    pub percent: f64,
    pub message: String,
    pub log_tail: Vec<String>,
    pub updated_at: Option<String>,
    pub output_dir: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TrainStopOut {
    pub requested: bool,
}

/* ----------------------------- system info ------------------------------ */

#[cfg(windows)]
fn memory_info() -> Option<(u64, u64)> {
    #[repr(C)]
    struct MemoryStatusEx {
        dw_length: u32,
        dw_memory_load: u32,
        ull_total_phys: u64,
        ull_avail_phys: u64,
        ull_total_page_file: u64,
        ull_avail_page_file: u64,
        ull_total_virtual: u64,
        ull_avail_virtual: u64,
        ull_avail_extended_virtual: u64,
    }
    #[allow(non_snake_case)]
    #[link(name = "kernel32")]
    extern "system" {
        fn GlobalMemoryStatusEx(lp_buffer: *mut MemoryStatusEx) -> i32;
    }
    let mut status = MemoryStatusEx {
        dw_length: std::mem::size_of::<MemoryStatusEx>() as u32,
        dw_memory_load: 0,
        ull_total_phys: 0,
        ull_avail_phys: 0,
        ull_total_page_file: 0,
        ull_avail_page_file: 0,
        ull_total_virtual: 0,
        ull_avail_virtual: 0,
        ull_avail_extended_virtual: 0,
    };
    // SAFETY: the structure is plain data with the documented size in dw_length.
    let ok = unsafe { GlobalMemoryStatusEx(&mut status) };
    if ok == 0 {
        None
    } else {
        Some((status.ull_total_phys / 1_048_576, status.ull_avail_phys / 1_048_576))
    }
}

#[cfg(target_os = "linux")]
fn memory_info() -> Option<(u64, u64)> {
    let text = fs::read_to_string("/proc/meminfo").ok()?;
    let mut total = None;
    let mut available = None;
    for line in text.lines() {
        let mut parts = line.split_whitespace();
        let key = parts.next().unwrap_or("");
        let value = parts.next().and_then(|raw| raw.parse::<u64>().ok());
        match key {
            "MemTotal:" => total = value.map(|kb| kb / 1024),
            "MemAvailable:" => available = value.map(|kb| kb / 1024),
            _ => {}
        }
    }
    match (total, available) {
        (Some(t), Some(a)) => Some((t, a)),
        (Some(t), None) => Some((t, 0)),
        _ => None,
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
fn memory_info() -> Option<(u64, u64)> {
    None
}

pub fn system_info() -> SystemInfo {
    let (total_ram_mb, available_ram_mb) = match memory_info() {
        Some((total, available)) => (Some(total), Some(available)),
        None => (None, None),
    };
    SystemInfo {
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        cpus: std::thread::available_parallelism().map(|n| n.get()).unwrap_or(0),
        total_ram_mb,
        available_ram_mb,
        app_version: crate::VERSION.to_string(),
    }
}

/* ------------------------------ URL guard ------------------------------- */

#[derive(Debug, Clone, PartialEq, Eq)]
struct ParsedUrl {
    scheme: String,
    host: String,
    port: u16,
    local_name: bool,
}

fn parse_url(raw: &str) -> Result<ParsedUrl, String> {
    let value = raw.trim();
    if value.is_empty() {
        return Err("The address is empty.".into());
    }
    if value.len() > 2048 {
        return Err("The address is too long.".into());
    }
    if value.chars().any(|ch| ch.is_control() || ch.is_whitespace()) {
        return Err("The address contains a space or control character.".into());
    }
    let Some((scheme_raw, rest)) = value.split_once("://") else {
        return Err("The address must start with http:// or https://.".into());
    };
    let scheme = scheme_raw.to_ascii_lowercase();
    if scheme != "http" && scheme != "https" {
        return Err("Only http and https addresses are allowed.".into());
    }
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if authority.is_empty() {
        return Err("The address has no host name.".into());
    }
    if authority.contains('@') {
        return Err("Addresses with a user name or password are not allowed.".into());
    }
    let (host, port_raw) = if let Some(after_bracket) = authority.strip_prefix('[') {
        let Some((inside, tail)) = after_bracket.split_once(']') else {
            return Err("The IPv6 address is not closed.".into());
        };
        if inside.parse::<Ipv6Addr>().is_err() {
            return Err("The IPv6 address is not valid.".into());
        }
        let port = if tail.is_empty() {
            None
        } else if let Some(rest) = tail.strip_prefix(':') {
            Some(rest)
        } else {
            return Err("The address has an invalid port.".into());
        };
        (inside.to_ascii_lowercase(), port)
    } else {
        if authority.matches(':').count() > 1 {
            return Err("The host name is not valid.".into());
        }
        match authority.split_once(':') {
            Some((name, port)) => (name.to_ascii_lowercase(), Some(port)),
            None => (authority.to_ascii_lowercase(), None),
        }
    };
    let host = host.trim_end_matches('.').to_string();
    if host.is_empty() {
        return Err("The address has no host name.".into());
    }
    let host_ok = host.parse::<IpAddr>().is_ok()
        || host.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.');
    if !host_ok || host.contains("..") {
        return Err("The host name is not valid.".into());
    }
    let port = match port_raw {
        Some(text) => match text.parse::<u16>() {
            Ok(0) | Err(_) => return Err("The port is not valid.".into()),
            Ok(port) => port,
        },
        None => if scheme == "https" { 443 } else { 80 },
    };
    let local_name = matches!(host.as_str(), "localhost" | "127.0.0.1" | "::1");
    Ok(ParsedUrl { scheme, host, port, local_name })
}

fn private_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => private_v4(v4),
        IpAddr::V6(v6) => private_v6(v6),
    }
}

fn private_v4(ip: Ipv4Addr) -> bool {
    let [a, b, c, _] = ip.octets();
    a == 0
        || a == 10
        || a == 127
        || (a == 100 && (64..=127).contains(&b))
        || (a == 169 && b == 254)
        || (a == 172 && (16..=31).contains(&b))
        || (a == 192 && b == 168)
        || (a == 192 && b == 0 && c == 0) // 192.0.0.0/24 IETF protocol assignments
        || (a == 198 && (b == 18 || b == 19)) // 198.18.0.0/15 benchmarking
        || (a == 192 && b == 0 && c == 2) // 192.0.2.0/24 documentation
        || (a == 198 && b == 51 && c == 100) // 198.51.100.0/24 documentation
        || (a == 203 && b == 0 && c == 113) // 203.0.113.0/24 documentation
        || a >= 224 // multicast, reserved and broadcast
}

fn private_v6(ip: Ipv6Addr) -> bool {
    let segments = ip.segments();
    if segments == [0, 0, 0, 0, 0, 0, 0, 0] || segments == [0, 0, 0, 0, 0, 0, 0, 1] {
        return true;
    }
    if (segments[0] & 0xfe00) == 0xfc00 // fc00::/7 unique local
        || (segments[0] & 0xffc0) == 0xfe80 // fe80::/10 link local
        || (segments[0] & 0xffc0) == 0xfec0 // fec0::/10 site local (deprecated)
        || (segments[0] & 0xff00) == 0xff00 // multicast
    {
        return true;
    }
    let high = segments[6];
    let low = segments[7];
    let v4 = Ipv4Addr::new((high >> 8) as u8, high as u8, (low >> 8) as u8, low as u8);
    // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible addresses.
    if segments[..6] == [0, 0, 0, 0, 0, 0xffff] || segments[..6] == [0, 0, 0, 0, 0, 0] {
        return v4.is_unspecified() || private_v4(v4);
    }
    // IPv4-translated (::ffff:0:0:0/96) and NAT64 (64:ff9b::/96) can carry a private IPv4 target.
    if segments[..6] == [0, 0, 0, 0, 0xffff, 0] || segments[..6] == [0x64, 0xff9b, 0, 0, 0, 0] {
        return private_v4(v4);
    }
    false
}

fn host_is_private(parsed: &ParsedUrl) -> bool {
    if parsed.local_name {
        return true;
    }
    if let Ok(ip) = parsed.host.parse::<IpAddr>() {
        return private_ip(ip);
    }
    let host = parsed.host.as_str();
    host.ends_with(".local") || host.ends_with(".localhost") || host.ends_with(".internal") || host.ends_with(".lan") || host.ends_with(".home.arpa")
}

fn validate_url(raw: &str, allow_local: bool) -> Result<ParsedUrl, String> {
    let parsed = parse_url(raw)?;
    if parsed.local_name {
        if allow_local {
            return Ok(parsed);
        }
        return Err("Local addresses are blocked for web requests.".into());
    }
    if host_is_private(&parsed) {
        return Err("Private and local network addresses are blocked for web requests.".into());
    }
    Ok(parsed)
}

fn sensitive_header(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "authorization" | "cookie" | "proxy-authorization" | "x-subscription-token" | "x-api-key"
    )
}

fn header_name_ok(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name.bytes().all(|b| b.is_ascii_alphanumeric() || b"!#$%&'*+-.^_`|~".contains(&b))
}

fn header_value_ok(value: &str) -> bool {
    value.len() <= 2048 && !value.chars().any(|ch| ch == '\r' || ch == '\n' || ch == '\0')
}

/* --------------------------- prepared request --------------------------- */

#[derive(Debug, Clone, PartialEq, Eq)]
struct PreparedRequest {
    url: String,
    method: String,
    headers: Vec<(String, String)>,
    body: String,
    timeout_ms: u64,
    max_bytes: usize,
    parsed: ParsedUrl,
}

fn prepare_http(req: HttpReq) -> ApiResult<PreparedRequest> {
    let allow_local = req.allow_local.unwrap_or(false);
    let raw_url = req.url.trim().to_string();
    let parsed = validate_url(&raw_url, allow_local).map_err(|msg| ApiError::new("URL_BLOCKED", msg))?;
    let method = req.method.unwrap_or_else(|| "GET".into()).trim().to_ascii_uppercase();
    if method != "GET" && method != "POST" {
        return Err(ApiError::new("METHOD", "Only GET and POST requests are allowed."));
    }
    let timeout_ms = req.timeout_ms.unwrap_or(15_000).clamp(MIN_TIMEOUT_MS, MAX_TIMEOUT_MS);
    let max_bytes = req.max_bytes.unwrap_or(DEFAULT_HTTP_BYTES).clamp(1, MAX_HTTP_BYTES);
    let mut headers: Vec<(String, String)> = req.headers.unwrap_or_default().into_iter().collect();
    if headers.len() > MAX_HEADERS {
        return Err(ApiError::new("HEADERS", format!("A request can send at most {MAX_HEADERS} headers.")));
    }
    for (name, value) in &headers {
        if !header_name_ok(name) || !header_value_ok(value) {
            return Err(ApiError::new("HEADERS", "A request header has an invalid name or value."));
        }
    }
    let body = req.body.unwrap_or_default();
    if body.len() > MAX_HTTP_BODY {
        return Err(ApiError::new("BODY", "The request body is too large."));
    }
    if method == "GET" && !body.is_empty() {
        return Err(ApiError::new("BODY", "A GET request cannot have a body."));
    }
    if parsed.scheme == "http" && !parsed.local_name && headers.iter().any(|(name, _)| sensitive_header(name)) {
        return Err(ApiError::new("URL_BLOCKED", "API keys and cookies are only sent over https."));
    }
    if method == "POST" && !headers.iter().any(|(name, _)| name.eq_ignore_ascii_case("content-type")) {
        headers.push(("Content-Type".into(), "application/json".into()));
    }
    Ok(PreparedRequest {
        url: raw_url,
        method,
        headers,
        body,
        timeout_ms,
        max_bytes,
        parsed,
    })
}

fn resolve_and_check(parsed: &ParsedUrl, allow_local: bool) -> ApiResult<()> {
    if let Ok(ip) = parsed.host.parse::<IpAddr>() {
        if private_ip(ip) && !(allow_local && parsed.local_name) {
            return Err(ApiError::new("URL_BLOCKED", "Private and local network addresses are blocked for web requests."));
        }
        return Ok(());
    }
    let addrs = match (parsed.host.as_str(), parsed.port).to_socket_addrs() {
        Ok(list) => list.collect::<Vec<_>>(),
        Err(_) => return Err(ApiError::new("NETWORK", format!("Could not find the host “{}”.", parsed.host))),
    };
    if addrs.is_empty() {
        return Err(ApiError::new("NETWORK", format!("Could not find the host “{}”.", parsed.host)));
    }
    for addr in addrs {
        if private_ip(addr.ip()) && !(allow_local && parsed.local_name) {
            return Err(ApiError::new("URL_BLOCKED", "The host name points to a private network address."));
        }
    }
    Ok(())
}

fn refine_agent(timeout_ms: u64) -> ureq::Agent {
    // Native TLS keeps the OS certificate store, the same approach as the updater.
    let tls = ureq::tls::TlsConfig::builder()
        .provider(ureq::tls::TlsProvider::NativeTls)
        .build();
    let timeout = Duration::from_millis(timeout_ms);
    let connect = Duration::from_millis(timeout_ms.min(5_000));
    ureq::Agent::config_builder()
        .tls_config(tls)
        .timeout_global(Some(timeout))
        .timeout_connect(Some(connect))
        .http_status_as_error(false)
        .max_redirects(0)
        .user_agent(&format!("CodeCompanion/{}", crate::VERSION))
        .build()
        .into()
}

fn http_error(err: &dyn std::fmt::Display) -> ApiError {
    let text = err.to_string();
    let lower = text.to_ascii_lowercase();
    if lower.contains("timeout") || lower.contains("timed out") {
        return ApiError::new("TIMEOUT", "The server did not answer in time.");
    }
    if lower.contains("redirect") {
        return ApiError::new("REDIRECT", "The server tried to redirect the request. Redirects are not followed.");
    }
    let short: String = text.chars().take(160).collect();
    ApiError::new("NETWORK", format!("Could not reach the server: {short}"))
}

/// Run one guarded HTTP GET or POST request. Never follows redirects.
pub fn http_request(req: HttpReq) -> ApiResult<HttpOut> {
    let prepared = prepare_http(req)?;
    let allow_local = prepared.parsed.local_name;
    resolve_and_check(&prepared.parsed, allow_local)?;
    let agent = refine_agent(prepared.timeout_ms);
    let mut response = if prepared.method == "GET" {
        let mut builder = agent.get(&prepared.url);
        for (name, value) in &prepared.headers {
            builder = builder.header(name.as_str(), value.as_str());
        }
        builder.call().map_err(|err| http_error(&err))?
    } else {
        let mut builder = agent.post(&prepared.url);
        for (name, value) in &prepared.headers {
            builder = builder.header(name.as_str(), value.as_str());
        }
        builder.send(prepared.body.as_bytes()).map_err(|err| http_error(&err))?
    };
    let status = response.status().as_u16();
    let limit = prepared.max_bytes as u64 + 1;
    let mut buf = Vec::new();
    response
        .body_mut()
        .with_config()
        .limit(limit)
        .reader()
        .read_to_end(&mut buf)
        .map_err(|err| http_error(&err))?;
    let truncated = buf.len() > prepared.max_bytes;
    if truncated {
        buf.truncate(prepared.max_bytes);
    }
    let body = String::from_utf8_lossy(&buf).into_owned();
    Ok(HttpOut {
        ok: (200..300).contains(&status),
        status,
        body,
        truncated,
        final_url: prepared.url,
    })
}

/* ------------------------------- Python --------------------------------- */

fn python_candidates() -> Vec<(String, Vec<String>)> {
    if cfg!(windows) {
        vec![("python".to_string(), vec![]), ("py".to_string(), vec!["-3".to_string()])]
    } else {
        vec![("python3".to_string(), vec![]), ("python".to_string(), vec![])]
    }
}

fn quiet_command(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

fn python_version(cmd: &str, prefix: &[String]) -> Option<String> {
    let output = quiet_command(cmd).args(prefix).arg("--version").stdin(Stdio::null()).output().ok()?;
    if !output.status.success() {
        return None;
    }
    let mut text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if text.is_empty() {
        text = String::from_utf8_lossy(&output.stderr).trim().to_string();
    }
    let first_line = text.lines().next().unwrap_or("").trim().to_string();
    if first_line.to_ascii_lowercase().starts_with("python") {
        Some(first_line)
    } else {
        None
    }
}

/// Find a working Python 3 on this PC. Returns the program, prefix args and version line.
pub fn find_python() -> Option<(String, Vec<String>, String)> {
    for (cmd, prefix) in python_candidates() {
        if let Some(version) = python_version(&cmd, &prefix) {
            return Some((cmd, prefix, version));
        }
    }
    None
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct ProbeRaw {
    python_version: String,
    packages: HashMap<String, Option<String>>,
    accelerator: ProbeAccelRaw,
}

#[derive(Debug, Deserialize, Default)]
#[serde(default)]
struct ProbeAccelRaw {
    cuda: bool,
    mps: bool,
    note: String,
}

fn package(packages: &HashMap<String, Option<String>>, name: &str) -> Option<String> {
    packages.get(name).and_then(|value| value.clone()).map(|v| v.chars().take(40).collect())
}

/// Ask the local Python for its real package versions. Nothing is installed.
pub fn probe_python() -> ProbeOut {
    let Some((cmd, prefix, version)) = find_python() else {
        let note = "Python 3 was not found on this PC.".to_string();
        return ProbeOut {
            python: PythonInfo { available: false, command: String::new(), version: None },
            packages: PackagesInfo::default(),
            accelerator: AcceleratorInfo { cuda: false, mps: false, note: note.clone() },
            ready: false,
            message: "Python 3 was not found. Install Python 3.9 or newer to train adapters.".into(),
        };
    };
    let display = if prefix.is_empty() { cmd.clone() } else { format!("{cmd} {}", prefix.join(" ")) };
    let output = quiet_command(&cmd)
        .args(&prefix)
        .arg("-c")
        .arg(PROBE_SCRIPT)
        .stdin(Stdio::null())
        .output();
    let mut probe = None;
    let mut probe_error = String::new();
    match output {
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            for line in stdout.lines().rev() {
                let trimmed = line.trim();
                if trimmed.starts_with('{') {
                    if let Ok(parsed) = serde_json::from_str::<ProbeRaw>(trimmed) {
                        probe = Some(parsed);
                        break;
                    }
                }
            }
            if probe.is_none() {
                let stderr = String::from_utf8_lossy(&out.stderr);
                probe_error = stderr.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("The package probe gave no result.").chars().take(200).collect();
            }
        }
        Err(err) => probe_error = format!("The package probe could not start: {err}"),
    }
    let Some(raw) = probe else {
        return ProbeOut {
            python: PythonInfo { available: true, command: display, version: Some(version) },
            packages: PackagesInfo::default(),
            accelerator: AcceleratorInfo { cuda: false, mps: false, note: "The package probe failed.".into() },
            ready: false,
            message: format!("Python answered the version check, but the package probe failed: {probe_error}"),
        };
    };
    let packages = PackagesInfo {
        torch: package(&raw.packages, "torch"),
        peft: package(&raw.packages, "peft"),
        transformers: package(&raw.packages, "transformers"),
        datasets: package(&raw.packages, "datasets"),
        accelerate: package(&raw.packages, "accelerate"),
        bitsandbytes: package(&raw.packages, "bitsandbytes"),
    };
    let missing: Vec<&str> = [
        ("torch", packages.torch.is_none()),
        ("transformers", packages.transformers.is_none()),
        ("peft", packages.peft.is_none()),
        ("datasets", packages.datasets.is_none()),
    ]
    .iter()
    .filter(|(_, absent)| *absent)
    .map(|(name, _)| *name)
    .collect();
    let ready = missing.is_empty();
    let note = if raw.accelerator.note.trim().is_empty() {
        if raw.accelerator.cuda {
            "CUDA GPU found.".to_string()
        } else if raw.accelerator.mps {
            "Apple MPS GPU found.".to_string()
        } else {
            "No CUDA GPU was found. LoRA can run on CPU, but it is slow. QLoRA needs a CUDA GPU.".to_string()
        }
    } else {
        raw.accelerator.note.chars().take(240).collect()
    };
    let message = if ready {
        format!("{} is ready for LoRA training.", version)
    } else {
        format!(
            "Missing Python packages: {}. Install them with: pip install torch transformers peft datasets accelerate bitsandbytes",
            missing.join(", ")
        )
    };
    ProbeOut {
        python: PythonInfo {
            available: true,
            command: display,
            version: Some(if raw.python_version.trim().is_empty() { version } else { raw.python_version }),
        },
        packages,
        accelerator: AcceleratorInfo { cuda: raw.accelerator.cuda, mps: raw.accelerator.mps, note },
        ready,
        message,
    }
}

/* ------------------------------ training -------------------------------- */

fn validate_job_id(job_id: &str) -> ApiResult<()> {
    let ok = (4..=40).contains(&job_id.len())
        && job_id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        && job_id.bytes().any(|b| b.is_ascii_alphanumeric())
        && !job_id.starts_with('-');
    if ok {
        Ok(())
    } else {
        Err(ApiError::new("INVALID_JOB", "The training job id is not valid."))
    }
}

fn job_dir(data_dir: &Path, job_id: &str) -> ApiResult<PathBuf> {
    validate_job_id(job_id)?;
    Ok(data_dir.join("refine").join("jobs").join(job_id))
}

fn write_atomic(path: &Path, text: &str) -> ApiResult<()> {
    let tmp = path.with_extension("tmp-write");
    fs::write(&tmp, text)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct RawStatus {
    state: Option<String>,
    step: Option<u64>,
    total_steps: Option<u64>,
    epoch: Option<f64>,
    loss: Option<f64>,
    eval_loss: Option<f64>,
    percent: Option<f64>,
    message: Option<String>,
    updated_at: Option<String>,
    output_dir: Option<String>,
}

fn finite(value: Option<f64>) -> Option<f64> {
    value.filter(|v| v.is_finite())
}

fn normalize_status(job_id: &str, raw: Option<RawStatus>, log_tail: Vec<String>) -> TrainStatusOut {
    let raw = raw.unwrap_or_default();
    let step = raw.step.unwrap_or(0);
    let total = raw.total_steps.unwrap_or(0);
    let state = match raw.state.as_deref().map(|s| s.trim().to_ascii_lowercase()) {
        Some(ref s) if s == "queued" => "queued".to_string(),
        Some(ref s) if s == "running" => "running".to_string(),
        Some(ref s) if s == "completed" => "completed".to_string(),
        Some(ref s) if s == "failed" => "failed".to_string(),
        Some(ref s) if s == "cancelled" => "cancelled".to_string(),
        Some(other) if !other.is_empty() => {
            let mut out = normalize_status(job_id, None, log_tail);
            out.state = "failed".into();
            out.message = format!("The training job reported an unknown state: {other}");
            return out;
        }
        _ => "queued".to_string(),
    };
    let computed = if total > 0 { step as f64 / total as f64 * 100.0 } else if state == "completed" { 100.0 } else { 0.0 };
    let percent = raw.percent.unwrap_or(computed).clamp(0.0, 100.0);
    TrainStatusOut {
        job_id: job_id.to_string(),
        state,
        step,
        total_steps: total,
        epoch: finite(raw.epoch),
        loss: finite(raw.loss),
        eval_loss: finite(raw.eval_loss),
        percent: (percent * 10.0).round() / 10.0,
        message: raw.message.unwrap_or_default(),
        log_tail,
        updated_at: raw.updated_at,
        output_dir: raw.output_dir,
    }
}

fn read_tail(path: &Path, max_lines: usize) -> Vec<String> {
    let Ok(bytes) = fs::read(path) else { return Vec::new() };
    let start = bytes.len().saturating_sub(32_768);
    let text = String::from_utf8_lossy(&bytes[start..]).into_owned();
    let mut lines: Vec<&str> = text.lines().collect();
    if start > 0 && !lines.is_empty() {
        lines.remove(0); // first line may be cut in half
    }
    let mut out: Vec<String> = lines
        .into_iter()
        .filter(|line| !line.trim().is_empty())
        .map(|line| {
            let clean = line.trim_end();
            if clean.chars().count() > 300 {
                format!("{}…", clean.chars().take(299).collect::<String>())
            } else {
                clean.to_string()
            }
        })
        .collect();
    if out.len() > max_lines {
        out = out.split_off(out.len() - max_lines);
    }
    out
}

fn read_status_file(dir: &Path) -> ApiResult<Option<RawStatus>> {
    let path = dir.join("status.json");
    if !path.exists() {
        return Ok(None);
    }
    let text = fs::read_to_string(&path)?;
    let raw = serde_json::from_str::<RawStatus>(&text)
        .map_err(|_| ApiError::new("STATUS", "The training status file could not be read."))?;
    Ok(Some(raw))
}

/// Start a training job in its own folder. Starts the embedded Python script.
pub fn train_start(data_dir: &Path, req: TrainStartReq) -> ApiResult<TrainStartOut> {
    let dir = job_dir(data_dir, &req.job_id)?;
    let base_model = req.base_model.trim();
    if base_model.is_empty() {
        return Err(ApiError::new("INVALID", "Choose a base model id or a local model folder."));
    }
    if base_model.chars().count() > MAX_BASE_MODEL_CHARS {
        return Err(ApiError::new("INVALID", "The base model name is too long."));
    }
    if !req.config.is_object() {
        return Err(ApiError::new("INVALID", "The training configuration must be an object."));
    }
    if req.train_jsonl.trim().is_empty() {
        return Err(ApiError::new("INVALID", "The training dataset is empty."));
    }
    if req.train_jsonl.len() > MAX_TRAIN_BYTES || req.val_jsonl.len() > MAX_TRAIN_BYTES {
        return Err(ApiError::new("INVALID", "The dataset is larger than 20 MB. Split it into smaller jobs."));
    }
    if dir.exists() {
        if let Ok(Some(raw)) = read_status_file(&dir) {
            if raw.state.as_deref() == Some("running") {
                return Err(ApiError::new("BUSY", "A training job with this id is already running."));
            }
        }
    }
    fs::create_dir_all(&dir)?;
    let _ = fs::remove_file(dir.join("cancel"));
    let _ = fs::remove_file(dir.join("status.json"));
    fs::write(dir.join("train.jsonl"), req.train_jsonl.as_bytes())?;
    fs::write(dir.join("val.jsonl"), req.val_jsonl.as_bytes())?;
    let mut config = req.config.as_object().cloned().unwrap_or_default();
    config.insert("baseModel".into(), Value::String(base_model.to_string()));
    fs::write(dir.join("config.json"), serde_json::to_string_pretty(&Value::Object(config)).unwrap_or_else(|_| "{}".into()))?;
    let script_path = dir.join("refine_lora.py");
    fs::write(&script_path, TRAIN_SCRIPT)?;

    let Some((cmd, prefix, _)) = find_python() else {
        return Err(ApiError::new("PYTHON", "Python 3 was not found. Install Python 3.9 or newer to train adapters."));
    };
    let queued = serde_json::json!({
        "state": "queued",
        "step": 0,
        "totalSteps": 0,
        "epoch": 0.0,
        "loss": null,
        "evalLoss": null,
        "percent": 0.0,
        "message": "Starting the Python trainer.",
        "outputDir": null,
        "updatedAt": crate::now_iso(),
    });
    let _ = write_atomic(&dir.join("status.json"), &queued.to_string());

    let log = OpenOptions::new().create(true).append(true).open(dir.join("train.log"))?;
    let log_err = log.try_clone()?;
    let child = quiet_command(&cmd)
        .args(&prefix)
        .arg("-u")
        .arg(&script_path)
        .arg("--job-dir")
        .arg(&dir)
        .current_dir(&dir)
        .stdin(Stdio::null())
        .stdout(Stdio::from(log))
        .stderr(Stdio::from(log_err))
        .spawn();
    match child {
        Ok(_) => Ok(TrainStartOut {
            job_id: req.job_id,
            started: true,
            dir: dir.to_string_lossy().into_owned(),
        }),
        Err(err) => Err(ApiError::new("PYTHON", format!("Python could not start: {err}"))),
    }
}

/// Read the real state of a training job from its status file and log tail.
pub fn train_status(data_dir: &Path, job_id: &str) -> ApiResult<TrainStatusOut> {
    let dir = job_dir(data_dir, job_id)?;
    if !dir.is_dir() {
        return Err(ApiError::new("JOB_NOT_FOUND", "No training job was found with this id."));
    }
    let raw = read_status_file(&dir)?;
    Ok(normalize_status(job_id, raw, read_tail(&dir.join("train.log"), 20)))
}

/// Ask a running training job to stop after its current step.
pub fn train_stop(data_dir: &Path, job_id: &str) -> ApiResult<TrainStopOut> {
    let dir = job_dir(data_dir, job_id)?;
    if !dir.is_dir() {
        return Err(ApiError::new("JOB_NOT_FOUND", "No training job was found with this id."));
    }
    fs::write(dir.join("cancel"), format!("cancel requested at {}\n", crate::now_iso()))?;
    Ok(TrainStopOut { requested: true })
}

/* -------------------------------- tests --------------------------------- */

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("cc-refine-test-{}-{}-{}", name, std::process::id(), crate::now_ms()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn req(url: &str) -> HttpReq {
        HttpReq {
            url: url.into(),
            method: None,
            headers: None,
            body: None,
            timeout_ms: None,
            max_bytes: None,
            allow_local: None,
        }
    }

    #[test]
    fn system_info_reports_real_cpu_and_os() {
        let info = system_info();
        assert!(!info.os.is_empty());
        assert!(!info.arch.is_empty());
        assert!(info.cpus >= 1);
        assert_eq!(info.app_version, crate::VERSION);
        #[cfg(windows)]
        {
            assert!(info.total_ram_mb.unwrap_or(0) > 0, "Windows memory FFI should report total RAM");
            assert!(info.available_ram_mb.unwrap_or(0) > 0);
        }
    }

    #[test]
    fn url_guard_allows_public_https_and_blocks_dangerous_targets() {
        assert!(validate_url("https://api.search.brave.com/res/v1/web/search?q=rust", false).is_ok());
        assert!(validate_url("https://example.com/page", false).is_ok());
        assert!(validate_url("ftp://example.com/file", false).is_err());
        assert!(validate_url("file:///C:/Windows/win.ini", false).is_err());
        assert!(validate_url("https://user:pass@example.com/", false).is_err());
        assert!(validate_url("https://localhost:18080/api/tags", false).is_err());
        assert!(validate_url("http://127.0.0.1:8080/", false).is_err());
        assert!(validate_url("http://[::1]:18080/", false).is_err());
        assert!(validate_url("http://localhost:18080/v1/models", true).is_ok());
        assert!(validate_url("http://127.0.0.1:8080/health", true).is_ok());
        assert!(validate_url("http://[::1]:8080/", true).is_ok());
        assert!(validate_url("http://192.168.1.20/", true).is_err(), "LAN hosts stay blocked even with allowLocal");
        assert!(validate_url("http://10.0.0.5/", true).is_err());
        assert!(validate_url("http://printer.local/", false).is_err());
        assert!(validate_url("https://example.com:99999/", false).is_err());
        assert!(validate_url("https:///nohost", false).is_err());
        assert!(validate_url("not a url", false).is_err());
    }

    #[test]
    fn private_address_ranges_are_detected() {
        for ip in [
            "127.0.0.1", "10.1.2.3", "172.16.4.9", "172.31.0.1", "192.168.0.1", "169.254.1.1", "100.64.0.1", "0.0.0.0",
            "224.0.0.1", "239.255.255.250", "240.0.0.1", "255.255.255.255", "192.0.0.1", "192.0.2.10", "198.18.0.1",
            "198.19.255.254", "198.51.100.7", "203.0.113.5",
        ] {
            assert!(private_ip(ip.parse().unwrap()), "{ip} should be private");
        }
        for ip in [
            "8.8.8.8", "1.1.1.1", "172.32.0.1", "93.184.216.34", "172.15.255.255", "100.128.0.1", "192.0.1.1", "192.0.3.1",
            "198.17.255.255", "198.20.0.1", "203.0.114.1",
        ] {
            assert!(!private_ip(ip.parse().unwrap()), "{ip} should be public");
        }
        assert!(private_ip("::1".parse().unwrap()));
        assert!(private_ip("fe80::1".parse().unwrap()));
        assert!(private_ip("fd00::1".parse().unwrap()));
        assert!(private_ip("fec0::1".parse().unwrap()));
        assert!(private_ip("::ffff:127.0.0.1".parse().unwrap()));
        assert!(private_ip("64:ff9b::7f00:1".parse().unwrap()));
        assert!(private_ip("::ffff:0:7f00:1".parse().unwrap()));
        assert!(!private_ip("64:ff9b::808:808".parse().unwrap()));
        assert!(!private_ip("2606:4700:4700::1111".parse().unwrap()));
    }

    #[test]
    fn request_limits_are_enforced_before_any_network_call() {
        // Timeout and size are clamped to safe limits.
        let prepared = prepare_http(HttpReq { timeout_ms: Some(1), max_bytes: Some(99_999_999), ..req("https://example.com/") }).unwrap();
        assert_eq!(prepared.timeout_ms, MIN_TIMEOUT_MS);
        assert_eq!(prepared.max_bytes, MAX_HTTP_BYTES);
        // Too many headers.
        let mut headers = HashMap::new();
        for i in 0..=MAX_HEADERS {
            headers.insert(format!("x-h-{i}"), "1".into());
        }
        let err = prepare_http(HttpReq { headers: Some(headers), ..req("https://example.com/") }).unwrap_err();
        assert_eq!(err.code, "HEADERS");
        // Header injection.
        let mut bad = HashMap::new();
        bad.insert("X-Test".into(), "value\r\nX-Evil: 1".into());
        assert_eq!(prepare_http(HttpReq { headers: Some(bad), ..req("https://example.com/") }).unwrap_err().code, "HEADERS");
        let mut bad_name = HashMap::new();
        bad_name.insert("Bad Header".into(), "1".into());
        assert_eq!(prepare_http(HttpReq { headers: Some(bad_name), ..req("https://example.com/") }).unwrap_err().code, "HEADERS");
        // Methods.
        assert_eq!(prepare_http(HttpReq { method: Some("DELETE".into()), ..req("https://example.com/") }).unwrap_err().code, "METHOD");
        // Body limits and GET bodies.
        let big = "a".repeat(MAX_HTTP_BODY + 1);
        assert_eq!(prepare_http(HttpReq { method: Some("POST".into()), body: Some(big), ..req("https://example.com/") }).unwrap_err().code, "BODY");
        assert_eq!(prepare_http(HttpReq { body: Some("x".into()), ..req("https://example.com/") }).unwrap_err().code, "BODY");
        // POST gets a JSON content type by default.
        let post = prepare_http(HttpReq { method: Some("post".into()), body: Some("{}".into()), ..req("https://example.com/api") }).unwrap();
        assert_eq!(post.method, "POST");
        assert!(post.headers.iter().any(|(name, value)| name.eq_ignore_ascii_case("content-type") && value == "application/json"));
    }

    #[test]
    fn api_keys_are_never_sent_over_plain_http() {
        let mut headers = HashMap::new();
        headers.insert("Authorization".into(), "Bearer secret".into());
        let err = prepare_http(HttpReq { headers: Some(headers.clone()), ..req("http://example.com/search") }).unwrap_err();
        assert_eq!(err.code, "URL_BLOCKED");
        assert!(prepare_http(HttpReq { headers: Some(headers), ..req("https://example.com/search") }).is_ok());
    }

    #[test]
    fn job_ids_are_validated() {
        for good in ["train-abc-123", "abcd", "job-2026-12-30-a1"] {
            assert!(validate_job_id(good).is_ok(), "{good} should be valid");
        }
        for bad in ["abc", "Train-1234", "train/../../x", "train job", "", "-train", "-----", "train_1", &"a".repeat(41)] {
            assert_eq!(validate_job_id(bad).unwrap_err().code, "INVALID_JOB", "{bad} should be invalid");
        }
    }

    #[test]
    fn status_normalises_real_files_and_computes_percent() {
        let raw: RawStatus = serde_json::from_str(
            r#"{"state":"running","step":5,"totalSteps":10,"epoch":0.5,"loss":1.25,"evalLoss":1.1,"message":"Step 5 of 10.","updatedAt":"2026-12-30T10:00:00.000Z","outputDir":null}"#,
        )
        .unwrap();
        let out = normalize_status("train-abc-123", Some(raw), vec!["line".into()]);
        assert_eq!(out.state, "running");
        assert_eq!(out.percent, 50.0);
        assert_eq!(out.loss, Some(1.25));
        assert_eq!(out.eval_loss, Some(1.1));
        assert_eq!(out.message, "Step 5 of 10.");

        let completed = normalize_status("train-abc-123", Some(RawStatus { state: Some("completed".into()), ..Default::default() }), vec![]);
        assert_eq!(completed.percent, 100.0);

        let missing = normalize_status("train-abc-123", None, vec![]);
        assert_eq!(missing.state, "queued");
        assert_eq!(missing.percent, 0.0);

        let odd = normalize_status("train-abc-123", Some(RawStatus { state: Some("exploded".into()), ..Default::default() }), vec![]);
        assert_eq!(odd.state, "failed");
        assert!(odd.message.contains("unknown state"));

        let clamped = normalize_status("train-abc-123", Some(RawStatus { state: Some("running".into()), step: Some(20), total_steps: Some(10), ..Default::default() }), vec![]);
        assert_eq!(clamped.percent, 100.0, "percent is clamped to 100");
    }

    #[test]
    fn missing_jobs_return_clear_errors() {
        let dir = temp_dir("missing");
        let status_err = train_status(&dir, "job-missing").unwrap_err();
        assert_eq!(status_err.code, "JOB_NOT_FOUND");
        let stop_err = train_stop(&dir, "job-missing").unwrap_err();
        assert_eq!(stop_err.code, "JOB_NOT_FOUND");
        let bad = train_status(&dir, "Bad Id!").unwrap_err();
        assert_eq!(bad.code, "INVALID_JOB");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn status_and_stop_read_a_real_job_folder() {
        let root = temp_dir("job");
        let data_dir = root.join("data");
        let dir = job_dir(&data_dir, "train-test-0001").unwrap();
        fs::create_dir_all(&dir).unwrap();
        fs::write(
            dir.join("status.json"),
            r#"{"state":"running","step":2,"totalSteps":8,"epoch":0.25,"loss":0.9,"evalLoss":null,"percent":25.0,"message":"Step 2 of 8.","outputDir":null,"updatedAt":"2026-12-30T10:00:00.000Z"}"#,
        )
        .unwrap();
        let mut log = String::new();
        for i in 1..=30 {
            log.push_str(&format!("line {i}\n"));
        }
        fs::write(dir.join("train.log"), log).unwrap();

        let status = train_status(&data_dir, "train-test-0001").unwrap();
        assert_eq!(status.state, "running");
        assert_eq!(status.step, 2);
        assert_eq!(status.percent, 25.0);
        assert_eq!(status.log_tail.len(), 20, "only the last 20 log lines are returned");
        assert_eq!(status.log_tail.first().unwrap(), "line 11");
        assert_eq!(status.log_tail.last().unwrap(), "line 30");

        assert!(train_stop(&data_dir, "train-test-0001").unwrap().requested);
        assert!(dir.join("cancel").exists(), "stop writes the cancel flag the trainer watches");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn start_validates_inputs_without_starting_python() {
        let dir = temp_dir("start");
        let config = serde_json::json!({"method": "lora"});
        let err = train_start(&dir, TrainStartReq { job_id: "Bad Id".into(), base_model: "x".into(), config: config.clone(), train_jsonl: "x".into(), val_jsonl: String::new() }).unwrap_err();
        assert_eq!(err.code, "INVALID_JOB");
        let err = train_start(&dir, TrainStartReq { job_id: "train-empty-1".into(), base_model: "  ".into(), config: config.clone(), train_jsonl: "x".into(), val_jsonl: String::new() }).unwrap_err();
        assert_eq!(err.code, "INVALID");
        let err = train_start(&dir, TrainStartReq { job_id: "train-empty-2".into(), base_model: "sshleifer/tiny-gpt2".into(), config: config.clone(), train_jsonl: "   ".into(), val_jsonl: String::new() }).unwrap_err();
        assert_eq!(err.code, "INVALID");
        let err = train_start(&dir, TrainStartReq { job_id: "train-empty-3".into(), base_model: "sshleifer/tiny-gpt2".into(), config: serde_json::json!("nope"), train_jsonl: "{}".into(), val_jsonl: String::new() }).unwrap_err();
        assert_eq!(err.code, "INVALID");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn embedded_trainer_script_is_present_and_has_expected_cli() {
        assert!(TRAIN_SCRIPT.contains("--job-dir"));
        assert!(TRAIN_SCRIPT.contains("--dry-run"));
        assert!(TRAIN_SCRIPT.contains("LoraConfig"));
        assert!(TRAIN_SCRIPT.contains("target_modules=\"all-linear\""));
        assert!(TRAIN_SCRIPT.contains("status.json"));
        assert!(TRAIN_SCRIPT.contains("BitsAndBytesConfig"));
        assert!(PROBE_SCRIPT.contains("find_spec"));
    }

    #[test]
    fn probe_reports_the_real_python_and_packages() {
        if let Some((_, _, version)) = find_python() {
            let probe = probe_python();
            assert!(probe.python.available, "python was found, so the probe should report it");
            let reported = probe.python.version.unwrap_or_default();
            assert!(
                reported.to_ascii_lowercase().starts_with("python") || reported.chars().next().map(|c| c.is_ascii_digit()).unwrap_or(false),
                "version should be a real Python version, got {reported:?}"
            );
            assert!(!version.is_empty());
            let expected_ready = probe.packages.torch.is_some()
                && probe.packages.transformers.is_some()
                && probe.packages.peft.is_some()
                && probe.packages.datasets.is_some();
            assert_eq!(probe.ready, expected_ready, "ready must match the packages that are really installed");
            assert!(!probe.message.is_empty());
            assert!(!probe.accelerator.note.is_empty());
            // Package versions come from the environment, never invented.
            if probe.packages.torch.is_none() {
                assert!(probe.message.contains("Missing Python packages") || probe.message.contains("failed"));
            }
        }
    }
}
