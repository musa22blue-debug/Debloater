// Thin Tauri command wrappers. All logic lives on Core so it can be tested without a window.
use crate::admin::{AppInfo, BackupOut, DataSummary};
use crate::audit::AuditEntry;
use crate::auth::{
    AccountAdmin, AccountPublic, AuditListReq, AuditLogReq, AuthStatus, ChangePasswordReq, LoginReq,
    OwnerCreateOut, OwnerCreateReq, OwnerDeleteReq, OwnerResetPasswordReq, OwnerSetRoleReq, RecoverOut,
    RecoverReq, RecoveryOut, RegisterOut, RegisterReq, SessionOut, TokenReq, UpdateAccountReq,
};
use crate::error::{ApiError, ApiResult};
use crate::local_ai::{
    DownloadRequest, DownloadStatus, EngineStatus, LoadRequest, TouchRequest,
};
use crate::refine::{
    HttpOut, HttpReq, ProbeOut, SystemInfo, TrainStartOut, TrainStartReq, TrainStatusOut, TrainStatusReq,
    TrainStopOut, TrainStopReq,
};
use crate::security::SecurityReport;
use crate::updates::{
    DownloadOut, DownloadReq, InstallOut, InstallReq, SetPrefsReq, UpdateCheck, UpdateCheckReq, UpdateState,
    WhatsNewSeenReq,
};
use serde::{Deserialize, Serialize};
use std::sync::Arc;

pub struct AppState {
    pub core: Arc<crate::core::Core>,
    pub app: tauri::AppHandle,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileReq {
    pub file: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenExternalReq {
    #[serde(default)]
    pub token: Option<String>,
    pub url: String,
}

/* ------------------------------ app / auth ------------------------------ */

#[tauri::command]
pub fn app_info(state: tauri::State<'_, AppState>) -> AppInfo {
    state.core.app_info()
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupHashesReq {
    #[serde(default)]
    pub paths: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupFileHash {
    pub path: String,
    pub sha256: String,
    pub bytes: usize,
}

/// True when `path` is a plain relative asset path: no leading slash, no backslash,
/// no drive or scheme colon, no NUL, at most 160 bytes, and no empty, `.` or `..` segment.
pub fn clean_asset_path(path: &str) -> bool {
    !path.is_empty()
        && path.len() <= 160
        && !path.starts_with('/')
        && !path.contains('\\')
        && !path.contains(':')
        && !path.contains('\0')
        && !path.split('/').any(|part| part.is_empty() || part == "." || part == "..")
}

/// SHA-256 of app files taken from the embedded frontend assets, not from the web view.
/// Windows WebView2 re-serialises HTML that a page fetches, so the launch check asks the
/// shell for the raw bytes instead. Unknown or unsafe paths are skipped.
#[tauri::command]
pub fn startup_hashes(app: tauri::AppHandle, req: StartupHashesReq) -> Vec<StartupFileHash> {
    use sha2::{Digest, Sha256};
    let mut out = Vec::new();
    for path in req.paths.into_iter().take(64) {
        if !clean_asset_path(&path) {
            continue;
        }
        if let Some(asset) = app.asset_resolver().get(path.clone()) {
            let digest = Sha256::digest(&asset.bytes[..]);
            out.push(StartupFileHash { path, sha256: hex::encode(digest), bytes: asset.bytes.len() });
        }
    }
    out
}

#[tauri::command]
pub fn auth_status(state: tauri::State<'_, AppState>) -> ApiResult<AuthStatus> {
    state.core.auth_status()
}

#[tauri::command]
pub fn auth_register(state: tauri::State<'_, AppState>, req: RegisterReq) -> ApiResult<RegisterOut> {
    state.core.auth_register(req)
}

#[tauri::command]
pub fn auth_login(state: tauri::State<'_, AppState>, req: LoginReq) -> ApiResult<SessionOut> {
    state.core.auth_login(req)
}

#[tauri::command]
pub fn auth_recover(state: tauri::State<'_, AppState>, req: RecoverReq) -> ApiResult<RecoverOut> {
    state.core.auth_recover(req)
}

#[tauri::command]
pub fn auth_logout(state: tauri::State<'_, AppState>, req: TokenReq) -> ApiResult<()> {
    state.core.auth_logout(&req.token)
}

#[tauri::command]
pub fn session_user(state: tauri::State<'_, AppState>, req: TokenReq) -> ApiResult<AccountPublic> {
    state.core.session_user(&req.token)
}

/* ------------------------------ signed in ------------------------------- */

#[tauri::command]
pub fn account_update(state: tauri::State<'_, AppState>, req: UpdateAccountReq) -> ApiResult<AccountPublic> {
    state.core.account_update(req)
}

#[tauri::command]
pub fn account_change_password(state: tauri::State<'_, AppState>, req: ChangePasswordReq) -> ApiResult<RecoveryOut> {
    state.core.account_change_password(req)
}

#[tauri::command]
pub fn audit_log(state: tauri::State<'_, AppState>, req: AuditLogReq) -> ApiResult<()> {
    state.core.audit_log(req)
}

#[tauri::command]
pub fn open_external(req: OpenExternalReq) -> ApiResult<()> {
    let url = crate::admin::validate_external_url(&req.url)?;
    crate::admin::open_with_system(std::path::Path::new(&url))
}

/* -------------------------------- owner --------------------------------- */

#[tauri::command]
pub fn owner_list_accounts(state: tauri::State<'_, AppState>, req: TokenReq) -> ApiResult<Vec<AccountAdmin>> {
    state.core.owner_list_accounts(&req.token)
}

#[tauri::command]
pub fn owner_create_account(state: tauri::State<'_, AppState>, req: OwnerCreateReq) -> ApiResult<OwnerCreateOut> {
    state.core.owner_create_account(req)
}

#[tauri::command]
pub fn owner_set_role(state: tauri::State<'_, AppState>, req: OwnerSetRoleReq) -> ApiResult<AccountAdmin> {
    state.core.owner_set_role(req)
}

#[tauri::command]
pub fn owner_reset_password(state: tauri::State<'_, AppState>, req: OwnerResetPasswordReq) -> ApiResult<RecoveryOut> {
    state.core.owner_reset_password(req)
}

#[tauri::command]
pub fn owner_delete_account(state: tauri::State<'_, AppState>, req: OwnerDeleteReq) -> ApiResult<()> {
    state.core.owner_delete_account(req)
}

#[tauri::command]
pub fn audit_list(state: tauri::State<'_, AppState>, req: AuditListReq) -> ApiResult<Vec<AuditEntry>> {
    state.core.audit_list(req)
}

#[tauri::command]
pub fn owner_data_summary(state: tauri::State<'_, AppState>, req: TokenReq) -> ApiResult<DataSummary> {
    state.core.owner_data_summary(&req)
}

#[tauri::command]
pub fn owner_backup_create(state: tauri::State<'_, AppState>, req: TokenReq) -> ApiResult<BackupOut> {
    state.core.owner_backup_create(&req)
}

#[tauri::command]
pub fn open_data_dir(state: tauri::State<'_, AppState>, req: TokenReq) -> ApiResult<()> {
    state.core.require_owner(&req.token)?;
    crate::admin::open_with_system(&state.core.data_dir)
}

/* ------------------------------ security lab ---------------------------- */

#[tauri::command]
pub fn security_run(state: tauri::State<'_, AppState>, req: TokenReq) -> ApiResult<SecurityReport> {
    state.core.security_run(&req.token)
}

#[tauri::command]
pub fn security_last(state: tauri::State<'_, AppState>, req: TokenReq) -> ApiResult<Option<SecurityReport>> {
    state.core.security_last(&req.token)
}

/* -------------------------------- updates ------------------------------- */

#[tauri::command]
pub fn update_state(state: tauri::State<'_, AppState>) -> UpdateState {
    state.core.update_state()
}

#[tauri::command]
pub fn update_check(state: tauri::State<'_, AppState>, req: Option<UpdateCheckReq>) -> UpdateCheck {
    state.core.update_check(req.and_then(|r| r.force).unwrap_or(false))
}

#[tauri::command]
pub fn update_set_prefs(state: tauri::State<'_, AppState>, req: SetPrefsReq) -> ApiResult<UpdateState> {
    state.core.update_set_prefs(req)
}

#[tauri::command]
pub fn update_download(state: tauri::State<'_, AppState>, req: DownloadReq) -> ApiResult<DownloadOut> {
    state.core.update_download(req)
}

#[tauri::command]
pub fn update_install(state: tauri::State<'_, AppState>, req: InstallReq) -> ApiResult<InstallOut> {
    let out = state.core.update_install(req)?;
    // Give the reply time to reach the webview, then close so the helper can swap files.
    let app = state.app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(900));
        app.exit(0);
    });
    Ok(out)
}

#[tauri::command]
pub fn whats_new_mark_seen(state: tauri::State<'_, AppState>, req: WhatsNewSeenReq) -> ApiResult<()> {
    state.core.whats_new_mark_seen(req)
}

/* ------------------------------- Refine AI 6 ---------------------------- */

#[tauri::command]
pub fn refine_system_info() -> SystemInfo {
    crate::refine::system_info()
}

#[tauri::command]
pub fn refine_http(req: HttpReq) -> ApiResult<HttpOut> {
    crate::refine::http_request(req)
}

#[tauri::command]
pub fn refine_train_probe() -> ProbeOut {
    crate::refine::probe_python()
}

#[tauri::command]
pub fn refine_train_start(state: tauri::State<'_, AppState>, req: TrainStartReq) -> ApiResult<TrainStartOut> {
    crate::refine::train_start(&state.core.data_dir, req)
}

#[tauri::command]
pub fn refine_train_status(state: tauri::State<'_, AppState>, req: TrainStatusReq) -> ApiResult<TrainStatusOut> {
    crate::refine::train_status(&state.core.data_dir, &req.job_id)
}

#[tauri::command]
pub fn refine_train_stop(state: tauri::State<'_, AppState>, req: TrainStopReq) -> ApiResult<TrainStopOut> {
    crate::refine::train_stop(&state.core.data_dir, &req.job_id)
}

/* ------------------------------ Refine AI 6 local engine ---------------- */

#[tauri::command]
pub fn local_engine_status() -> EngineStatus {
    crate::local_ai::status_snapshot()
}

#[tauri::command]
pub async fn local_engine_load(req: LoadRequest) -> ApiResult<EngineStatus> {
    // Loading a model can take seconds and up to 180 s on failure; run it on a
    // blocking worker so the window and other IPC commands stay responsive.
    tauri::async_runtime::spawn_blocking(move || crate::local_ai::load(req))
        .await
        .map_err(|e| ApiError::new("INTERNAL", format!("The model load task stopped: {e}")))?
}

#[tauri::command]
pub fn local_engine_unload() -> EngineStatus {
    crate::local_ai::unload()
}

#[tauri::command]
pub fn local_engine_touch(req: TouchRequest) -> EngineStatus {
    crate::local_ai::touch(req)
}

#[tauri::command]
pub fn local_engine_download(req: DownloadRequest) -> ApiResult<DownloadStatus> {
    crate::local_ai::download_start(req)
}

#[tauri::command]
pub fn local_engine_download_cancel() -> DownloadStatus {
    crate::local_ai::download_cancel()
}

#[tauri::command]
pub fn local_engine_remove(req: FileReq) -> ApiResult<EngineStatus> {
    crate::local_ai::remove_model(&req.file)
}

#[cfg(test)]
mod tests {
    use super::clean_asset_path;

    #[test]
    fn clean_asset_path_accepts_plain_relative_app_files() {
        for path in [
            "index.html",
            "js/app.js",
            "js/refine6/studio.js",
            "js/cc/build-integrity.js",
        ] {
            assert!(clean_asset_path(path), "expected {path:?} to be accepted");
        }
    }

    #[test]
    fn clean_asset_path_rejects_traversal_absolute_and_empty_segments() {
        let long = format!("{}.js", "a".repeat(197));
        assert_eq!(long.len(), 200);
        for path in [
            "",
            "/index.html",
            "../secret",
            "js/../app.js",
            "js//app.js",
            "js/./app.js",
            "js\\app.js",
            "C:/app.js",
            "js/app.js\0",
            "js/",
            long.as_str(),
        ] {
            assert!(!clean_asset_path(path), "expected {path:?} to be rejected");
        }
    }
}
