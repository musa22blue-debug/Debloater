// Code Companion — Rust backend library.
pub mod admin;
pub mod audit;
pub mod auth;
pub mod commands;
pub mod core;
pub mod crypto;
pub mod error;
pub mod local_ai;
pub mod paths;
pub mod prefs;
pub mod refine;
pub mod security;
pub mod updates;
pub mod vault;
pub mod zipx;

use chrono::Utc;
use std::sync::Arc;
use tauri::Manager;

pub const APP_NAME: &str = "Code Companion";
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
pub const CODENAME: &str = "Jasper";
pub const PUBLISHED: &str = "2027-01-01";
pub const IDENTIFIER: &str = "com.codecompanion.app";

/// Release notes for the running version, shown in the what's-new window.
pub const CURRENT_NOTES: &[&str] = &[
    "Godot Learning 2.0: 45 Godot lessons in six stages (30 new), 190 exercises including a write-code task in every new lesson, accurate concept diagrams and extra video picks under each primary video.",
    "Godot projects, practice and tutor: 10 Godot projects in a ladder with real files, milestones and static checks; practice checks update lesson journey progress and the finish checklist; the tutor sees saved project code, pasted Godot errors and static-check reports.",
    "Learning workspace: 89 lessons across Python and Godot with live lesson search, filters and next-step recommendations; 8 Python projects and 10 Godot projects with portfolio, Revision 2.0, skills, real Arcade best scores and quick games.",
    "Tutoring and layout: lesson-aware AI tutor with quick help and a real Stop button, honest video fallback, Arcade search, real skill map and cautious mastery labels, rebuilt Settings, scrollable sidebar arrows and Sharp, Balanced and Rounded shape settings.",
    "Code Companion version 2.9.0 Jasper."
];

/// Current time as an ISO-8601 UTC string with milliseconds, e.g. 2026-12-26T21:30:00.123Z.
pub fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

/// Current time as milliseconds since the Unix epoch.
pub fn now_ms() -> i64 {
    Utc::now().timestamp_millis()
}

/// Build and run the desktop app.
pub fn run() {
    let core = Arc::new(core::Core::system());
    core.audit(
        "system",
        "app.launch",
        &format!(
            "v{} “{}” profile={}",
            VERSION,
            CODENAME,
            if cfg!(debug_assertions) { "debug" } else { "release" }
        ),
        true,
    );
    tauri::Builder::default()
        .setup(move |app| {
            app.manage(commands::AppState { core: core.clone(), app: app.handle().clone() });
            local_ai::set_models_dir(core.data_dir.join("models"));
            if let Ok(resource_dir) = app.path().resource_dir() {
                local_ai::set_resource_dir(resource_dir);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::startup_hashes,
            commands::auth_status,
            commands::auth_register,
            commands::auth_login,
            commands::auth_recover,
            commands::auth_logout,
            commands::session_user,
            commands::account_update,
            commands::account_change_password,
            commands::audit_log,
            commands::open_external,
            commands::owner_list_accounts,
            commands::owner_create_account,
            commands::owner_set_role,
            commands::owner_reset_password,
            commands::owner_delete_account,
            commands::audit_list,
            commands::owner_data_summary,
            commands::owner_backup_create,
            commands::open_data_dir,
            commands::security_run,
            commands::security_last,
            commands::update_state,
            commands::update_check,
            commands::update_set_prefs,
            commands::update_download,
            commands::update_install,
            commands::whats_new_mark_seen,
            commands::refine_system_info,
            commands::refine_http,
            commands::refine_train_probe,
            commands::refine_train_start,
            commands::refine_train_status,
            commands::refine_train_stop,
            commands::local_engine_status,
            commands::local_engine_load,
            commands::local_engine_unload,
            commands::local_engine_touch,
            commands::local_engine_download,
            commands::local_engine_download_cancel,
            commands::local_engine_remove,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Code Companion")
        .run(|_app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                local_ai::shutdown();
            }
        });
}
