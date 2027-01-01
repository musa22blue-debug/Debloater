// Refine AI 6 built-in local inference engine.
//
// Refine AI 6 owns its inference runtime: the official llama.cpp `llama-server`
// worker is bundled with the app, started on 127.0.0.1 on a random loopback
// port with a random per-run API key only when a model is needed, and killed
// again when the model is unloaded, when the idle timeout expires, or when the
// app exits. It is never a permanent background service and no third-party
// server is contacted.
//
// The Rust side owns the process, the model files, download integrity and RAM
// accounting. The webview talks to the worker over loopback HTTP.

use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::error::{ApiError, ApiResult};

pub const RUNTIME_BUILD: &str = "b13815";
pub const RUNTIME_NAME: &str = "llama.cpp";
const DEFAULT_CONTEXT: u32 = 8192;
const DEFAULT_CTX_MIN: u32 = 1024;
const DEFAULT_CTX_MAX: u32 = 32768;
const IDLE_DEFAULT_SEC: u64 = 600;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadStatus {
    pub running: bool,
    pub file: String,
    pub label: String,
    pub total_bytes: u64,
    pub done_bytes: u64,
    pub error: String,
    pub message: String,
}

impl Default for DownloadStatus {
    fn default() -> Self {
        Self {
            running: false,
            file: String::new(),
            label: String::new(),
            total_bytes: 0,
            done_bytes: 0,
            error: String::new(),
            message: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalModel {
    pub file: String,
    pub path: String,
    pub size_bytes: u64,
    pub sha256: Option<String>,
    pub verified: bool,
    pub source: Option<String>,
    pub licence: Option<String>,
    pub quant: Option<String>,
    pub label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LoadedInfo {
    pub file: String,
    pub name: String,
    pub size_bytes: u64,
    pub quant: String,
    pub params: String,
    pub source: String,
    pub licence: String,
    pub sha256: Option<String>,
    pub context_tokens: u32,
    pub threads: u32,
    pub backend: String,
    pub loaded_at_ms: u64,
    pub load_ms: u64,
    pub pid: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineStatus {
    pub runtime_available: bool,
    pub runtime_name: String,
    pub runtime_build: String,
    pub runtime_version: String,
    pub runtime_path: String,
    pub runtime_error: String,
    pub models_dir: String,
    pub loaded: bool,
    pub model: Option<LoadedInfo>,
    pub endpoint: String,
    pub api_key: String,
    pub pid: Option<u32>,
    pub idle_timeout_sec: u64,
    pub idle_remaining_sec: u64,
    pub busy: u32,
    pub last_used_ago_sec: u64,
    pub last_unload_reason: String,
    pub last_error: String,
    pub system_total_ram_mb: Option<u64>,
    pub system_available_ram_mb: Option<u64>,
    pub measured_ram_mb: u64,
    pub models: Vec<LocalModel>,
    pub download: DownloadStatus,
    pub context_tokens: u32,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadRequest {
    pub file: String,
    #[serde(default)]
    pub context_tokens: Option<u32>,
    #[serde(default)]
    pub idle_timeout_sec: Option<u64>,
    #[serde(default)]
    pub threads: Option<u32>,
    #[serde(default)]
    pub backend: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadRequest {
    pub file: String,
    pub url: String,
    pub sha256: String,
    pub size_bytes: u64,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub licence: String,
    #[serde(default)]
    pub quant: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TouchRequest {
    #[serde(default)]
    pub busy: bool,
}

struct Engine {
    child: Option<Child>,
    job: Option<JobGuard>,
    port: Option<u16>,
    api_key: String,
    model: Option<LoadedInfo>,
    started_at: Option<Instant>,
    last_used: Instant,
    busy: u32,
    avail_before_mb: Option<u64>,
    idle_timeout_sec: u64,
    last_unload_reason: String,
    last_error: String,
}

impl Engine {
    fn new() -> Self {
        Self {
            child: None,
            job: None,
            port: None,
            api_key: String::new(),
            model: None,
            started_at: None,
            last_used: Instant::now(),
            busy: 0,
            avail_before_mb: None,
            idle_timeout_sec: IDLE_DEFAULT_SEC,
            last_unload_reason: String::new(),
            last_error: String::new(),
        }
    }
}

struct Download {
    status: DownloadStatus,
    cancel: Option<std::sync::Arc<AtomicBool>>,
}

impl Download {
    fn new() -> Self {
        Self { status: DownloadStatus::default(), cancel: None }
    }
}

static ENGINE: OnceLock<Mutex<Engine>> = OnceLock::new();
static DOWNLOAD: OnceLock<Mutex<Download>> = OnceLock::new();
static MONITOR: AtomicBool = AtomicBool::new(false);
static LOADING: AtomicBool = AtomicBool::new(false);
static RESOURCE_DIR: OnceLock<PathBuf> = OnceLock::new();
static MODELS_DIR: OnceLock<PathBuf> = OnceLock::new();

fn engine() -> &'static Mutex<Engine> {
    ENGINE.get_or_init(|| Mutex::new(Engine::new()))
}

fn download() -> &'static Mutex<Download> {
    DOWNLOAD.get_or_init(|| Mutex::new(Download::new()))
}

/* ------------------------------ paths ----------------------------------- */

pub fn set_resource_dir(dir: PathBuf) {
    let _ = RESOURCE_DIR.set(dir);
}

pub fn set_models_dir(dir: PathBuf) {
    let _ = MODELS_DIR.set(dir);
}

pub fn models_dir() -> PathBuf {
    if let Ok(custom) = std::env::var("REFINE_MODELS_DIR") {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    if let Some(dir) = MODELS_DIR.get() {
        return dir.clone();
    }
    let base = dirs::data_dir().unwrap_or_else(std::env::temp_dir).join("Code Companion");
    base.join("models")
}

fn exe_dir() -> Option<PathBuf> {
    std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.to_path_buf()))
}

/// Find the bundled llama-server runtime. Returns the directory that holds it.
pub fn runtime_dir() -> Option<PathBuf> {
    let exe_name = if cfg!(windows) { "llama-server.exe" } else { "llama-server" };
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(custom) = std::env::var("REFINE_LLAMA_DIR") {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            candidates.push(PathBuf::from(trimmed));
        }
    }
    if let Some(res) = RESOURCE_DIR.get() {
        candidates.push(res.join("llama"));
        candidates.push(res.join("binaries").join("llama"));
    }
    if let Some(exe) = exe_dir() {
        candidates.push(exe.join("llama"));
        candidates.push(exe.join("binaries").join("llama"));
        candidates.push(exe.join("resources").join("llama"));
    }
    // Development fallback: the repository copy next to src-tauri.
    candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries").join("llama"));
    for dir in candidates {
        if dir.join(exe_name).is_file() {
            return Some(dir);
        }
    }
    None
}

fn runtime_exe() -> Option<PathBuf> {
    let name = if cfg!(windows) { "llama-server.exe" } else { "llama-server" };
    runtime_dir().map(|dir| dir.join(name))
}

/* ------------------------------ job object ------------------------------ */

/// On Windows a Job Object with KILL_ON_JOB_CLOSE makes sure the worker dies
/// with the app even if the app crashes. Dropping the guard closes the handle.
struct JobGuard {
    #[cfg(windows)]
    handle: isize,
}

#[cfg(windows)]
mod win_job {
    use std::ffi::c_void;

    pub const JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS: u32 = 9;
    pub const JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE: u32 = 0x0000_2000;

    #[repr(C)]
    #[derive(Default)]
    pub struct JobObjectBasicLimitInformation {
        pub per_process_user_time_limit: i64,
        pub per_job_user_time_limit: i64,
        pub limit_flags: u32,
        pub minimum_working_set_size: usize,
        pub maximum_working_set_size: usize,
        pub active_process_limit: u32,
        pub affinity: usize,
        pub priority_class: u32,
        pub scheduling_class: u32,
    }

    #[repr(C)]
    #[derive(Default)]
    pub struct IoCounters {
        pub read_operation_count: u64,
        pub write_operation_count: u64,
        pub other_operation_count: u64,
        pub read_transfer_count: u64,
        pub write_transfer_count: u64,
        pub other_transfer_count: u64,
    }

    #[repr(C)]
    #[derive(Default)]
    pub struct JobObjectExtendedLimitInformation {
        pub basic_limit_information: JobObjectBasicLimitInformation,
        pub io_info: IoCounters,
        pub process_memory_limit: usize,
        pub job_memory_limit: usize,
        pub peak_process_memory_used: usize,
        pub peak_job_memory_used: usize,
    }

    #[link(name = "kernel32")]
    extern "system" {
        pub fn CreateJobObjectW(attributes: *mut c_void, name: *const u16) -> isize;
        pub fn SetInformationJobObject(
            job: isize,
            info_class: u32,
            info: *mut c_void,
            length: u32,
        ) -> i32;
        pub fn AssignProcessToJobObject(job: isize, process: isize) -> i32;
        pub fn CloseHandle(handle: isize) -> i32;
    }
}

#[cfg(windows)]
fn make_kill_on_close_job() -> Option<JobGuard> {
    use std::mem::size_of;
    use win_job::*;
    // SAFETY: documented Win32 calls with plain-old-data structures of the
    // exact size the API expects; the handle is checked before use.
    unsafe {
        let handle = CreateJobObjectW(std::ptr::null_mut(), std::ptr::null());
        if handle == 0 {
            return None;
        }
        let mut info = JobObjectExtendedLimitInformation::default();
        info.basic_limit_information.limit_flags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        let ok = SetInformationJobObject(
            handle,
            JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS,
            &mut info as *mut JobObjectExtendedLimitInformation as *mut std::ffi::c_void,
            size_of::<JobObjectExtendedLimitInformation>() as u32,
        );
        if ok == 0 {
            CloseHandle(handle);
            return None;
        }
        Some(JobGuard { handle })
    }
}

#[cfg(windows)]
fn assign_to_job(job: &JobGuard, child: &Child) -> bool {
    use std::os::windows::io::AsRawHandle;
    use win_job::AssignProcessToJobObject;
    let process = child.as_raw_handle() as isize;
    // SAFETY: both handles are valid for the duration of the call.
    unsafe { AssignProcessToJobObject(job.handle, process) != 0 }
}

#[cfg(windows)]
impl Drop for JobGuard {
    fn drop(&mut self) {
        // SAFETY: the handle came from CreateJobObjectW and is closed once.
        unsafe {
            win_job::CloseHandle(self.handle);
        }
    }
}

/* ------------------------------ helpers --------------------------------- */

fn memory_mb() -> (Option<u64>, Option<u64>) {
    let info = crate::refine::system_info();
    (info.total_ram_mb, info.available_ram_mb)
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn valid_file_name(name: &str) -> bool {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.len() > 120 || !trimmed.ends_with(".gguf") {
        return false;
    }
    trimmed.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
}

fn valid_sha256(value: &str) -> bool {
    let v = value.trim();
    v.len() == 64 && v.chars().all(|c| c.is_ascii_hexdigit())
}

fn quant_from_name(name: &str) -> Option<String> {
    let upper = name.to_ascii_uppercase();
    for q in ["Q4_K_M", "Q4_K_S", "Q5_K_M", "Q5_K_S", "Q6_K", "Q8_0", "Q4_0", "Q3_K_M", "Q3_K_S", "Q2_K", "F16", "BF16", "IQ4_XS", "IQ4_NL"] {
        if upper.contains(q) {
            return Some(q.to_string());
        }
    }
    None
}

fn params_from_name(name: &str) -> String {
    let re_like: Vec<char> = name.chars().collect();
    let mut i = 0;
    while i + 2 < re_like.len() {
        if re_like[i].is_ascii_digit() && re_like[i + 1] == 'B' {
            let mut start = i;
            while start > 0 && (re_like[start - 1].is_ascii_digit() || re_like[start - 1] == '.') {
                start -= 1;
            }
            let token: String = re_like[start..=i + 1].iter().collect();
            if token.chars().next().map(|c| c.is_ascii_digit()).unwrap_or(false) {
                return token;
            }
        }
        i += 1;
    }
    String::new()
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct Sidecar {
    sha256: Option<String>,
    source: Option<String>,
    licence: Option<String>,
    label: Option<String>,
    quant: Option<String>,
}

fn read_sidecar(path: &Path) -> Sidecar {
    let meta = path.with_extension("gguf.json");
    fs::read_to_string(meta).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

/* ------------------------------ model scan ------------------------------- */

pub fn list_models() -> Vec<LocalModel> {
    let dir = models_dir();
    let mut out = Vec::new();
    let Ok(entries) = fs::read_dir(&dir) else { return out };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else { continue };
        if !name.to_ascii_lowercase().ends_with(".gguf") {
            continue;
        }
        let Ok(meta) = entry.metadata() else { continue };
        if !meta.is_file() || meta.len() < 1024 * 1024 {
            continue;
        }
        let sidecar = read_sidecar(&path);
        let sha = sidecar.sha256.clone().filter(|s| valid_sha256(s));
        out.push(LocalModel {
            file: name.to_string(),
            path: path.to_string_lossy().into_owned(),
            size_bytes: meta.len(),
            verified: sha.is_some(),
            sha256: sha,
            source: sidecar.source.clone(),
            licence: sidecar.licence.clone(),
            quant: sidecar.quant.clone().or_else(|| quant_from_name(name)),
            label: sidecar.label.clone(),
        });
    }
    out.sort_by(|a, b| a.file.to_lowercase().cmp(&b.file.to_lowercase()));
    out
}

/* ------------------------------ status ---------------------------------- */

fn http_health(port: u16, api_key: &str) -> bool {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_millis(1500)))
        .http_status_as_error(false)
        .build()
        .into();
    let url = format!("http://127.0.0.1:{port}/health");
    match agent.get(&url).header("Authorization", &format!("Bearer {api_key}")).call() {
        Ok(mut resp) => {
            if resp.status().as_u16() != 200 {
                return false;
            }
            let mut text = String::new();
            let _ = resp.body_mut().with_config().limit(2048).reader().read_to_string(&mut text);
            text.contains("\"ok\"") || text.trim().is_empty()
        }
        Err(_) => false,
    }
}

/// Number of CPU threads the worker should use: an explicit request (clamped to
/// 1..=64) or the real logical CPU count when the caller does not ask for one.
fn resolve_threads(requested: Option<u32>) -> u32 {
    match requested.unwrap_or(0) {
        0 => std::thread::available_parallelism().map(|n| n.get() as u32).unwrap_or(1).clamp(1, 64),
        n => n.clamp(1, 64),
    }
}

/// True when a loaded, idle worker has been unused for at least its idle timeout.
fn idle_due(loaded: bool, busy: u32, idle_timeout_sec: u64, idle_for: Duration) -> bool {
    loaded && busy == 0 && idle_timeout_sec > 0 && idle_for >= Duration::from_secs(idle_timeout_sec)
}

fn kill_child(engine: &mut Engine, reason: &str) {
    if let Some(mut child) = engine.child.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
    engine.job = None;
    engine.port = None;
    engine.api_key.clear();
    engine.model = None;
    engine.started_at = None;
    engine.busy = 0;
    engine.avail_before_mb = None;
    engine.last_unload_reason = reason.to_string();
}

fn reap_if_exited(engine: &mut Engine) {
    let exited = match engine.child.as_mut() {
        Some(child) => match child.try_wait() {
            Ok(Some(status)) => Some(format!("The local model process stopped unexpectedly ({status}).")),
            Ok(None) => None,
            Err(_) => None,
        },
        None => None,
    };
    if exited.is_some() {
        if let Some(mut child) = engine.child.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        engine.job = None;
        engine.port = None;
        engine.api_key.clear();
        engine.model = None;
        engine.started_at = None;
        engine.busy = 0;
        engine.avail_before_mb = None;
            engine.last_unload_reason = "exited".into();
        engine.last_error = exited.unwrap_or_default();
    }
}

pub fn status_snapshot() -> EngineStatus {
    let (total_mb, avail_mb) = memory_mb();
    let mut engine = engine().lock().unwrap_or_else(|e| e.into_inner());
    reap_if_exited(&mut engine);
    let loaded = engine.child.is_some() && engine.model.is_some();
    let now = Instant::now();
    let idle_elapsed = now.duration_since(engine.last_used).as_secs();
    let idle_remaining = if loaded && engine.idle_timeout_sec > 0 && engine.busy == 0 {
        engine.idle_timeout_sec.saturating_sub(idle_elapsed)
    } else {
        0
    };
    let measured = if loaded {
        match (engine.avail_before_mb, avail_mb) {
            (Some(before), Some(now_avail)) if before > now_avail => before - now_avail,
            _ => 0,
        }
    } else {
        0
    };
    let runtime = runtime_exe();
    let dl = download().lock().unwrap_or_else(|e| e.into_inner()).status.clone();
    EngineStatus {
        runtime_available: runtime.is_some(),
        runtime_name: RUNTIME_NAME.to_string(),
        runtime_build: RUNTIME_BUILD.to_string(),
        runtime_version: format!("{RUNTIME_NAME} {RUNTIME_BUILD} (CPU)"),
        runtime_path: runtime.map(|p| p.to_string_lossy().into_owned()).unwrap_or_default(),
        runtime_error: if runtime_exe().is_some() {
            String::new()
        } else {
            "The bundled llama.cpp worker was not found beside the app. Reinstall Refine AI 6.".into()
        },
        models_dir: models_dir().to_string_lossy().into_owned(),
        loaded,
        model: if loaded { engine.model.clone() } else { None },
        endpoint: if loaded {
            engine.port.map(|p| format!("http://127.0.0.1:{p}/v1")).unwrap_or_default()
        } else {
            String::new()
        },
        api_key: if loaded { engine.api_key.clone() } else { String::new() },
        pid: if loaded { engine.child.as_ref().map(|c| c.id()) } else { None },
        idle_timeout_sec: engine.idle_timeout_sec,
        idle_remaining_sec: idle_remaining,
        busy: engine.busy,
        last_used_ago_sec: if loaded { idle_elapsed } else { 0 },
        last_unload_reason: engine.last_unload_reason.clone(),
        last_error: engine.last_error.clone(),
        system_total_ram_mb: total_mb,
        system_available_ram_mb: avail_mb,
        measured_ram_mb: measured,
        models: list_models(),
        download: dl,
        context_tokens: engine.model.as_ref().map(|m| m.context_tokens).unwrap_or(DEFAULT_CONTEXT),
    }
}

/* ------------------------------ idle monitor ---------------------------- */

fn ensure_monitor() {
    if MONITOR.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(|| loop {
        std::thread::sleep(Duration::from_secs(5));
        let mut engine = engine().lock().unwrap_or_else(|e| e.into_inner());
        reap_if_exited(&mut engine);
        if !LOADING.load(Ordering::SeqCst)
            && idle_due(engine.child.is_some(), engine.busy, engine.idle_timeout_sec, engine.last_used.elapsed())
        {
            kill_child(&mut engine, "idle-timeout");
        }
    });
}

/* ------------------------------ load / unload --------------------------- */

fn tail_of_log(path: &Path, max: usize) -> String {
    let Ok(text) = fs::read_to_string(path) else { return String::new() };
    let tail: Vec<&str> = text.lines().rev().take(8).collect();
    let joined = tail.into_iter().rev().collect::<Vec<_>>().join(" | ");
    let clipped: String = joined.chars().take(max).collect();
    clipped
}

struct LoadingFlag;
impl Drop for LoadingFlag {
    fn drop(&mut self) {
        LOADING.store(false, Ordering::SeqCst);
    }
}

pub fn load(req: LoadRequest) -> ApiResult<EngineStatus> {
    let file = req.file.trim().to_string();
    if !valid_file_name(&file) {
        return Err(ApiError::new("INVALID", "Choose a GGUF model file from the models folder."));
    }
    let model_path = models_dir().join(&file);
    let meta = fs::metadata(&model_path)
        .map_err(|_| ApiError::new("NOT_FOUND", format!("The model file {file} is not installed in the models folder.")))?;
    if !meta.is_file() || meta.len() < 1024 * 1024 {
        return Err(ApiError::new("INVALID", "That model file is empty or damaged."));
    }
    let exe = runtime_exe().ok_or_else(|| {
        ApiError::new("NO_RUNTIME", "The bundled llama.cpp worker was not found beside the app. Reinstall Refine AI 6.")
    })?;
    let context_tokens = req.context_tokens.unwrap_or(DEFAULT_CONTEXT).clamp(DEFAULT_CTX_MIN, DEFAULT_CTX_MAX);
    let idle = req.idle_timeout_sec.unwrap_or(IDLE_DEFAULT_SEC).min(24 * 3600);
    let threads = resolve_threads(req.threads);
    let model_id = file.trim_end_matches(".gguf").to_string();
    let backend = match req.backend.as_deref().unwrap_or("cpu") {
        "vulkan" => "vulkan".to_string(),
        _ => "cpu".to_string(),
    };
    if backend == "vulkan" {
        return Err(ApiError::new(
            "NOT_AVAILABLE",
            "This build ships the tested CPU runtime only. GPU acceleration is not bundled in this installer.",
        ));
    }
    if LOADING.swap(true, Ordering::SeqCst) {
        return Err(ApiError::new("BUSY", "A local model is already loading. Wait for it to finish."));
    }
    let _loading = LoadingFlag;

    ensure_monitor();
    let log_path = models_dir().join("llama-server.log");
    let (port, api_key, started) = {
        let mut engine = engine().lock().unwrap_or_else(|e| e.into_inner());
        reap_if_exited(&mut engine);
        // Never keep two model processes in memory.
        if engine.child.is_some() {
            kill_child(&mut engine, "switched");
        }
        engine.last_error.clear();

        let port = {
            let listener = TcpListener::bind("127.0.0.1:0")
                .map_err(|e| ApiError::new("NETWORK", format!("Could not reserve a local port for the model: {e}")))?;
            listener.local_addr().map(|a| a.port()).map_err(|e| ApiError::new("NETWORK", e.to_string()))?
        };
        let api_key = format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple());
        let log_file = OpenOptions::new().create(true).append(true).open(&log_path).ok();
        let stdout_target: Stdio = log_file.as_ref().and_then(|f| f.try_clone().ok()).map(Stdio::from).unwrap_or_else(Stdio::null);
        let stderr_target: Stdio = log_file.as_ref().and_then(|f| f.try_clone().ok()).map(Stdio::from).unwrap_or_else(Stdio::null);

        let mut command = Command::new(&exe);
        command
            .arg("-m")
            .arg(&model_path)
            .arg("--host")
            .arg("127.0.0.1")
            .arg("--port")
            .arg(port.to_string())
            .arg("--api-key")
            .arg(&api_key)
            .arg("--alias")
            .arg(&model_id)
            .arg("-c")
            .arg(context_tokens.to_string())
            .arg("-ngl")
            .arg("0")
            .arg("--jinja")
            .arg("--no-webui")
            // 768 thinking tokens are available only when a request enables
            // thinking. Normal chat sends enable_thinking=false per request.
            // 256 cut hard thoughts off mid-sentence; 512 still cut the longest
            // hard maths thoughts off mid-check. At 768 the longest thought
            // ends by itself and the answer still has room.
            .arg("--reasoning-budget")
            .arg("768")
            .stdin(Stdio::null())
            .stdout(stdout_target)
            .stderr(stderr_target);
        if threads > 0 {
            command.arg("-t").arg(threads.to_string());
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }

        let (_, avail_before) = memory_mb();
        let started = Instant::now();
        let child = command
            .spawn()
            .map_err(|e| ApiError::new("SPAWN", format!("The local model process could not start: {e}")))?;
        #[cfg(windows)]
        let job = make_kill_on_close_job().map(|job| {
            let _ = assign_to_job(&job, &child);
            job
        });
        #[cfg(not(windows))]
        let job: Option<JobGuard> = None;

        engine.child = Some(child);
        engine.job = job;
        engine.port = Some(port);
        engine.api_key = api_key.clone();
        engine.started_at = Some(started);
        engine.last_used = Instant::now();
        engine.busy = 0;
        engine.avail_before_mb = avail_before;
        engine.idle_timeout_sec = idle;
        (port, api_key, started)
    };

    // Wait for the worker to report ready, up to 180 seconds (model load on CPU).
    // The lock is released between checks so status, touch and Unload stay responsive.
    let deadline = Instant::now() + Duration::from_secs(180);
    let mut ready = false;
    while Instant::now() < deadline {
        {
            let mut engine = engine().lock().unwrap_or_else(|e| e.into_inner());
            match engine.child.as_mut() {
                Some(child) => match child.try_wait() {
                    Ok(Some(_)) => break,
                    Ok(None) => {}
                    Err(_) => {}
                },
                None => break,
            }
        }
        if http_health(port, &api_key) {
            ready = true;
            break;
        }
        std::thread::sleep(Duration::from_millis(300));
    }

    let mut engine = engine().lock().unwrap_or_else(|e| e.into_inner());
    let ours = engine.port == Some(port) && engine.child.is_some();
    if !ours {
        // Unloaded while the worker was still starting (manual unload or app exit).
        let reason = engine.last_unload_reason.clone();
        if matches!(reason.as_str(), "manual" | "switched" | "app-exit") {
            return Err(ApiError::new("CANCELLED", "The model load was stopped before it finished."));
        }
        let message = if !engine.last_error.is_empty() {
            engine.last_error.clone()
        } else {
            "The local model stopped before it was ready. Check the worker log in the models folder.".to_string()
        };
        return Err(ApiError::new("LOAD_FAILED", message));
    }
    if !ready {
        let tail = tail_of_log(&log_path, 320);
        kill_child(&mut engine, "load-failed");
        let detail = if tail.is_empty() { String::new() } else { format!(" Worker log: {tail}") };
        let message = format!("The local model did not become ready. It may need more RAM than is free right now.{detail}");
        engine.last_error = message.clone();
        return Err(ApiError::new("LOAD_FAILED", message));
    }

    let load_ms = started.elapsed().as_millis() as u64;
    let sidecar = read_sidecar(&model_path);
    let info = LoadedInfo {
        file: file.clone(),
        name: sidecar.label.clone().unwrap_or_else(|| model_id.clone()),
        size_bytes: meta.len(),
        quant: sidecar.quant.clone().or_else(|| quant_from_name(&file)).unwrap_or_default(),
        params: params_from_name(&file),
        source: sidecar.source.clone().unwrap_or_default(),
        licence: sidecar.licence.clone().unwrap_or_default(),
        sha256: sidecar.sha256.clone(),
        context_tokens,
        threads,
        backend,
        loaded_at_ms: now_ms(),
        load_ms,
        pid: engine.child.as_ref().map(|c| c.id()),
    };
    engine.model = Some(info);
    drop(engine);
    Ok(status_snapshot())
}

pub fn unload() -> EngineStatus {
    let mut engine = engine().lock().unwrap_or_else(|e| e.into_inner());
    if engine.child.is_some() {
        kill_child(&mut engine, "manual");
    }
    drop(engine);
    status_snapshot()
}

pub fn touch(req: TouchRequest) -> EngineStatus {
    let mut engine = engine().lock().unwrap_or_else(|e| e.into_inner());
    if req.busy {
        engine.busy = engine.busy.saturating_add(1);
    } else {
        engine.busy = engine.busy.saturating_sub(1);
    }
    engine.last_used = Instant::now();
    drop(engine);
    status_snapshot()
}

/// Stop the worker when the app exits. Safe to call more than once.
pub fn shutdown() {
    let mut engine = engine().lock().unwrap_or_else(|e| e.into_inner());
    if engine.child.is_some() {
        kill_child(&mut engine, "app-exit");
    }
    if let Some(cancel) = download().lock().unwrap_or_else(|e| e.into_inner()).cancel.take() {
        cancel.store(true, Ordering::SeqCst);
    }
}

/* ------------------------------ downloads ------------------------------- */

fn set_download_progress(done: u64) {
    let mut dl = download().lock().unwrap_or_else(|e| e.into_inner());
    dl.status.done_bytes = done;
}

pub fn download_start(req: DownloadRequest) -> ApiResult<DownloadStatus> {
    let file = req.file.trim().to_string();
    if !valid_file_name(&file) {
        return Err(ApiError::new("INVALID", "The model file name is not valid."));
    }
    let url = req.url.trim().to_string();
    let allowed = url.starts_with("https://huggingface.co/") || url.starts_with("https://hf-mirror.com/");
    if !allowed {
        return Err(ApiError::new("URL_BLOCKED", "Models can only be downloaded from the official Hugging Face repositories in the model catalogue."));
    }
    if !valid_sha256(&req.sha256) {
        return Err(ApiError::new("INVALID", "A SHA-256 checksum is required before downloading a model."));
    }
    if req.size_bytes < 1024 * 1024 {
        return Err(ApiError::new("INVALID", "The expected model size is not valid."));
    }
    {
        let dl = download().lock().unwrap_or_else(|e| e.into_inner());
        if dl.status.running {
            return Err(ApiError::new("BUSY", "A model download is already running."));
        }
    }
    let dir = models_dir();
    fs::create_dir_all(&dir).map_err(|e| ApiError::new("IO", format!("Could not create the models folder: {e}")))?;
    let expected_sha = req.sha256.trim().to_ascii_lowercase();
    let cancel = std::sync::Arc::new(AtomicBool::new(false));
    {
        let mut dl = download().lock().unwrap_or_else(|e| e.into_inner());
        dl.status = DownloadStatus {
            running: true,
            file: file.clone(),
            label: if req.label.trim().is_empty() { file.clone() } else { req.label.trim().to_string() },
            total_bytes: req.size_bytes,
            done_bytes: 0,
            error: String::new(),
            message: "Starting download…".into(),
        };
        dl.cancel = Some(cancel.clone());
    }

    let worker_cancel = cancel.clone();
    std::thread::spawn(move || {
        let result = download_worker(&dir, &file, &url, &expected_sha, req, &worker_cancel);
        let mut dl = download().lock().unwrap_or_else(|e| e.into_inner());
        dl.cancel = None;
        dl.status.running = false;
        match result {
            Ok(()) => {
                dl.status.message = "Downloaded and SHA-256 verified.".into();
                dl.status.error.clear();
            }
            Err(message) => {
                dl.status.error = message.clone();
                dl.status.message = String::new();
            }
        }
    });
    Ok(download().lock().unwrap_or_else(|e| e.into_inner()).status.clone())
}

fn download_worker(
    dir: &Path,
    file: &str,
    url: &str,
    expected_sha: &str,
    req: DownloadRequest,
    cancel: &AtomicBool,
) -> Result<(), String> {
    let part = dir.join(format!("{file}.part"));
    let dest = dir.join(file);
    if dest.is_file() {
        if let Ok(meta) = fs::metadata(&dest) {
            if meta.len() == req.size_bytes {
                return Err("This model is already installed.".into());
            }
        }
    }
    let _ = fs::remove_file(&part);
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(None)
        .timeout_connect(Some(Duration::from_secs(20)))
        .http_status_as_error(false)
        .max_redirects(12)
        .user_agent(&format!("CodeCompanion/{}", crate::VERSION))
        .build()
        .into();
    let mut response = agent
        .get(url)
        .header("Accept", "application/octet-stream")
        .call()
        .map_err(|e| format!("Could not reach the model server: {}", short_err(&e.to_string())))?;
    let status = response.status().as_u16();
    if !(200..300).contains(&status) {
        return Err(format!("The model server answered HTTP {status}."));
    }
    let mut out = File::create(&part).map_err(|e| format!("Could not write to the models folder: {e}"))?;
    let mut hasher = Sha256::new();
    let mut done: u64 = 0;
    let mut last_report: u64 = 0;
    let mut buf = vec![0u8; 512 * 1024];
    let mut reader = response.body_mut().with_config().limit(u64::MAX / 2).reader();
    loop {
        if cancel.load(Ordering::SeqCst) {
            drop(out);
            let _ = fs::remove_file(&part);
            return Err("Download cancelled.".into());
        }
        let read = reader.read(&mut buf).map_err(|e| format!("The download was interrupted: {}", short_err(&e.to_string())))?;
        if read == 0 {
            break;
        }
        out.write_all(&buf[..read]).map_err(|e| format!("Could not write the model file: {e}"))?;
        hasher.update(&buf[..read]);
        done += read as u64;
        if done > req.size_bytes + 1024 * 1024 {
            drop(out);
            let _ = fs::remove_file(&part);
            return Err("The server sent more data than the catalogue size. Download stopped.".into());
        }
        if done - last_report >= 1024 * 1024 {
            last_report = done;
            set_download_progress(done);
        }
    }
    drop(out);
    set_download_progress(done);
    if done != req.size_bytes {
        let _ = fs::remove_file(&part);
        return Err(format!("The download was incomplete ({} of {} bytes).", done, req.size_bytes));
    }
    let digest: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if digest != expected_sha {
        let _ = fs::remove_file(&part);
        return Err("The downloaded file failed its SHA-256 integrity check, so it was deleted.".into());
    }
    fs::rename(&part, &dest).map_err(|e| format!("Could not finish saving the model: {e}"))?;
    let sidecar = serde_json::json!({
        "file": file,
        "sha256": expected_sha,
        "source": req.source.trim(),
        "licence": req.licence.trim(),
        "label": req.label.trim(),
        "quant": req.quant.trim(),
        "url": url,
        "sizeBytes": done,
        "downloadedAt": now_ms(),
    });
    let meta_path = dir.join(format!("{file}.json"));
    let _ = fs::write(meta_path, serde_json::to_string_pretty(&sidecar).unwrap_or_default());
    Ok(())
}

fn short_err(text: &str) -> String {
    text.chars().take(160).collect()
}

pub fn download_cancel() -> DownloadStatus {
    let mut dl = download().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(cancel) = dl.cancel.as_ref() {
        cancel.store(true, Ordering::SeqCst);
        dl.status.message = "Cancelling download…".into();
    }
    dl.status.clone()
}

/// Delete an installed model file (its metadata sidecar too). Refuses while the
/// model is loaded, so a running worker never loses its file underneath it.
pub fn remove_model(file: &str) -> ApiResult<EngineStatus> {
    let name = file.trim();
    if !valid_file_name(name) {
        return Err(ApiError::new("INVALID", "That model file name is not valid."));
    }
    {
        let engine_guard = engine().lock().unwrap_or_else(|e| e.into_inner());
        if let Some(model) = engine_guard.model.as_ref() {
            if model.file == name {
                return Err(ApiError::new("BUSY", "Unload the model before removing its file."));
            }
        }
    }
    {
        let dl = download().lock().unwrap_or_else(|e| e.into_inner());
        if dl.status.running && dl.status.file == name {
            return Err(ApiError::new("BUSY", "Cancel the download before removing this file."));
        }
    }
    let path = models_dir().join(name);
    if path.is_file() {
        fs::remove_file(&path).map_err(|e| ApiError::new("IO", format!("Could not remove the model file: {e}")))?;
    }
    let _ = fs::remove_file(models_dir().join(format!("{name}.json")));
    let _ = fs::remove_file(models_dir().join(format!("{name}.part")));
    Ok(status_snapshot())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_names_are_plain_gguf_names() {
        assert!(valid_file_name("Qwen3.5-4B-Q4_K_M.gguf"));
        assert!(!valid_file_name("../evil.gguf"));
        assert!(!valid_file_name("model.bin"));
        assert!(!valid_file_name(""));
        assert!(!valid_file_name("with space.gguf"));
    }

    #[test]
    fn sha_and_quant_helpers() {
        assert!(valid_sha256("217002fa8008ef4fc6d548353a3aebef055a96e6ff8e0e2c0953ef8254a89c14"));
        assert!(!valid_sha256("abc"));
        assert_eq!(quant_from_name("Qwen3.5-4B-Q4_K_M.gguf").as_deref(), Some("Q4_K_M"));
        assert_eq!(params_from_name("Qwen3.5-4B-Q4_K_M.gguf"), "4B");
    }

    #[test]
    fn download_requests_are_restricted_to_official_repositories() {
        let bad = download_start(DownloadRequest {
            file: "evil.gguf".into(),
            url: "https://example.com/model.gguf".into(),
            sha256: "a".repeat(64),
            size_bytes: 50 * 1024 * 1024,
            label: String::new(),
            source: String::new(),
            licence: String::new(),
            quant: String::new(),
        });
        assert_eq!(bad.err().map(|e| e.code), Some("URL_BLOCKED".to_string()));
        let bad_sha = download_start(DownloadRequest {
            file: "ok.gguf".into(),
            url: "https://huggingface.co/ggml-org/x/resolve/main/ok.gguf".into(),
            sha256: "not-a-hash".into(),
            size_bytes: 50 * 1024 * 1024,
            label: String::new(),
            source: String::new(),
            licence: String::new(),
            quant: String::new(),
        });
        assert_eq!(bad_sha.err().map(|e| e.code), Some("INVALID".to_string()));
    }

    #[test]
    fn load_rejects_unknown_or_missing_models() {
        let err = load(LoadRequest {
            file: "../outside.gguf".into(),
            context_tokens: None,
            idle_timeout_sec: None,
            threads: None,
            backend: None,
        });
        assert_eq!(err.err().map(|e| e.code), Some("INVALID".to_string()));
    }

    #[test]
    fn idle_timeout_and_thread_helpers() {
        // A fresh engine is not loaded and reports no model.
        let status = status_snapshot();
        assert!(!status.loaded);
        assert!(status.models.iter().all(|m| m.file.ends_with(".gguf")));

        // Idle expiry only fires for a loaded, idle worker with a positive timeout.
        assert!(!idle_due(false, 0, 600, Duration::from_secs(900)));
        assert!(!idle_due(true, 1, 600, Duration::from_secs(900)));
        assert!(!idle_due(true, 0, 0, Duration::from_secs(900)));
        assert!(!idle_due(true, 0, 600, Duration::from_secs(599)));
        assert!(idle_due(true, 0, 600, Duration::from_secs(600)));

        // Thread count: explicit requests are clamped, 0/None uses the real CPU count.
        assert_eq!(resolve_threads(Some(4)), 4);
        assert_eq!(resolve_threads(Some(999)), 64);
        assert!(resolve_threads(None) >= 1);
        assert!(resolve_threads(Some(0)) >= 1);
    }

    #[cfg(windows)]
    #[test]
    fn job_object_kills_child_on_close() {
        // Spawn a harmless long-running system process, assign it to the job,
        // then drop the job handle: the process must exit.
        let mut child = Command::new("ping").args(["-n", "30", "127.0.0.1"]).stdout(Stdio::null()).stderr(Stdio::null()).spawn().expect("spawn ping");
        let job = make_kill_on_close_job().expect("job");
        assert!(assign_to_job(&job, &child), "assign child to job");
        drop(job);
        let deadline = Instant::now() + Duration::from_secs(5);
        let mut exited = false;
        while Instant::now() < deadline {
            if let Ok(Some(_)) = child.try_wait() {
                exited = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        if !exited {
            let _ = child.kill();
        }
        assert!(exited, "the job object should end the child when its handle closes");
    }

    /// Full round trip through the real manager: load the installed model, check
    /// the status the UI receives, call the worker as the Tauri webview would
    /// (CORS header, API key, chat completion), then unload and confirm the port
    /// is closed. Ignored by default because it needs the 3 GB model and ~10 s.
    #[test]
    #[ignore = "needs the installed model and bundled worker; set REFINE_REAL_ENGINE_TEST=1"]
    fn real_worker_load_chat_unload_roundtrip() {
        if std::env::var("REFINE_REAL_ENGINE_TEST").ok().as_deref() != Some("1") {
            return;
        }
        let file = "Qwen3.5-4B-Q4_K_M.gguf";
        let path = models_dir().join(file);
        assert!(path.is_file(), "the test model must be installed at {}", path.display());
        let _ = unload();
        let status = load(LoadRequest {
            file: file.into(),
            context_tokens: Some(2048),
            idle_timeout_sec: Some(60),
            threads: None,
            backend: None,
        })
        .expect("the manager should load the installed model");
        assert!(status.loaded, "status should report the loaded engine");
        assert!(status.runtime_available);
        assert!(status.endpoint.starts_with("http://127.0.0.1:"), "loopback endpoint: {}", status.endpoint);
        assert!(!status.api_key.is_empty(), "a per-load API key must be set");
        let info = status.model.clone().expect("loaded model info");
        assert_eq!(info.file, file);
        assert_eq!(info.context_tokens, 2048);
        assert_eq!(info.threads, resolve_threads(None));
        assert!(info.backend == "cpu");
        assert!(info.load_ms > 0);
        assert!(info.pid.is_some());
        assert!(status.system_total_ram_mb.unwrap_or(0) > 0, "the status reports the real total RAM");
        assert!(status.models.iter().any(|m| m.file == file), "the installed model is listed in the status");
        let port = status.endpoint.trim_start_matches("http://127.0.0.1:").trim_end_matches("/v1").to_string();
        let base = format!("http://127.0.0.1:{port}");

        let agent: ureq::Agent = ureq::Agent::config_builder()
            .timeout_global(Some(Duration::from_secs(60)))
            .http_status_as_error(false)
            .build()
            .into();

        // The webview sends an Origin header; the worker must echo it for CORS.
        let models = agent
            .get(&format!("{base}/v1/models"))
            .header("Origin", "http://tauri.localhost")
            .header("Authorization", &format!("Bearer {}", status.api_key))
            .call()
            .expect("GET /v1/models should answer");
        assert_eq!(models.status().as_u16(), 200);
        let allow_origin = models
            .headers()
            .get("access-control-allow-origin")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_string();
        assert_eq!(allow_origin, "http://tauri.localhost", "the worker must allow the Tauri webview origin");

        let body = serde_json::json!({
            "model": file.trim_end_matches(".gguf"),
            "messages": [{ "role": "user", "content": "Reply with the single word: ok" }],
            "max_tokens": 8,
            "temperature": 0.0,
            "stream": false,
            "chat_template_kwargs": { "enable_thinking": false }
        })
        .to_string();
        let mut response = agent
            .post(&format!("{base}/v1/chat/completions"))
            .header("Authorization", &format!("Bearer {}", status.api_key))
            .header("Content-Type", "application/json")
            .send(body.as_bytes())
            .expect("chat completion should answer");
        assert_eq!(response.status().as_u16(), 200);
        let mut text = String::new();
        response
            .body_mut()
            .with_config()
            .limit(65536)
            .reader()
            .read_to_string(&mut text)
            .expect("read chat reply");
        let parsed: serde_json::Value = serde_json::from_str(&text).expect("chat reply should be JSON");
        let content = parsed["choices"][0]["message"]["content"]
            .as_str()
            .unwrap_or("")
            .trim()
            .to_string();
        assert!(!content.is_empty(), "the model should return some text, got: {text}");

        // An unauthenticated request must be refused by the worker.
        let unauth = agent
            .get(&format!("{base}/v1/models"))
            .call()
            .expect("unauthenticated request should answer with an error status");
        assert!(unauth.status().as_u16() == 401 || unauth.status().as_u16() == 403, "no key must be refused, got {}", unauth.status());

        let after = unload();
        assert!(!after.loaded, "unload should clear the loaded state");
        assert!(after.model.is_none());
        assert_eq!(after.last_unload_reason, "manual");
        let addr = format!("127.0.0.1:{port}").parse().expect("socket address");
        let closed = std::net::TcpStream::connect_timeout(&addr, Duration::from_millis(600)).is_err();
        assert!(closed, "the worker port should be closed after unload");
    }
}
