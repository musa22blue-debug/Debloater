// App info and owner tools: data summary, vault backups and opening local folders.
use crate::auth::TokenReq;
use crate::core::Core;
use crate::error::{ApiError, ApiResult};
use crate::updates::dir_size;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub codename: String,
    pub identifier: String,
    pub platform: String,
    pub arch: String,
    pub data_dir: String,
    pub tauri_version: String,
    pub profile: String,
    pub launched_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub name: String,
    pub size_bytes: u64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DataSummary {
    pub accounts: usize,
    pub owners: usize,
    pub learners: usize,
    pub audit_entries: usize,
    pub vault_bytes: u64,
    pub data_dir: String,
    pub backups: Vec<BackupInfo>,
    pub update_cache_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupOut {
    pub path: String,
    pub size_bytes: u64,
    pub created_at: String,
}

const MAX_BACKUPS: usize = 10;

fn iso_from_system_time(time: std::time::SystemTime) -> String {
    let dt: DateTime<Utc> = time.into();
    dt.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn list_backups(dir: &Path) -> Vec<BackupInfo> {
    let mut out = Vec::new();
    let Ok(entries) = std::fs::read_dir(dir) else {
        return out;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.starts_with("vault-") || !name.ends_with(".json") {
            continue;
        }
        let Ok(meta) = entry.metadata() else { continue };
        let created = meta
            .modified()
            .map(iso_from_system_time)
            .unwrap_or_default();
        out.push(BackupInfo { name, size_bytes: meta.len(), created_at: created });
    }
    // Names contain a UTC timestamp, so newest first is reverse name order.
    out.sort_by(|a, b| b.name.cmp(&a.name));
    out
}

/// Validate an external link. Only http(s) without control characters or quotes.
pub fn validate_external_url(raw: &str) -> ApiResult<String> {
    let value = raw.trim();
    if value.is_empty() || value.len() > 2048 || value.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(ApiError::new("VALIDATION", "That link is not valid."));
    }
    let lower = value.to_ascii_lowercase();
    let rest = lower.strip_prefix("https://").or_else(|| lower.strip_prefix("http://"));
    match rest {
        Some(rest) if !rest.is_empty() && !rest.starts_with('/') && !value.contains('"') => Ok(value.to_string()),
        _ => Err(ApiError::new("VALIDATION", "Only http and https links can be opened.")),
    }
}

pub fn open_with_system(target: &Path) -> ApiResult<()> {
    #[cfg(windows)]
    {
        // explorer.exe opens folders and http(s) URLs with the user's default handler and
        // takes the target as one argument, so no shell parses it.
        std::process::Command::new("explorer.exe")
            .arg(target)
            .spawn()
            .map_err(|e| ApiError::new("IO", format!("Could not open it: {e}")))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        std::process::Command::new("xdg-open")
            .arg(target)
            .spawn()
            .map_err(|e| ApiError::new("IO", format!("Could not open it: {e}")))?;
        Ok(())
    }
}

impl Core {
    pub fn app_info(&self) -> AppInfo {
        AppInfo {
            name: crate::APP_NAME.to_string(),
            version: crate::VERSION.to_string(),
            codename: crate::CODENAME.to_string(),
            identifier: crate::IDENTIFIER.to_string(),
            platform: "windows-x64".into(),
            arch: std::env::consts::ARCH.to_string(),
            data_dir: crate::updates::display_path(&self.data_dir),
            tauri_version: tauri::VERSION.to_string(),
            profile: if cfg!(debug_assertions) { "debug".into() } else { "release".into() },
            launched_at: self.started_at.clone(),
        }
    }

    pub fn owner_data_summary(&self, req: &TokenReq) -> ApiResult<DataSummary> {
        self.require_owner(&req.token)?;
        let (accounts, owners, learners) = self.read_vault(|v| {
            let owners = v.accounts.iter().filter(|a| a.role == "owner").count();
            (v.accounts.len(), owners, v.accounts.len().saturating_sub(owners))
        })?;
        Ok(DataSummary {
            accounts,
            owners,
            learners,
            audit_entries: crate::audit::read_all(&self.paths.audit()).len(),
            vault_bytes: std::fs::metadata(self.paths.vault()).map(|m| m.len()).unwrap_or(0),
            data_dir: crate::updates::display_path(&self.data_dir),
            backups: list_backups(&self.paths.backups_dir()),
            update_cache_bytes: dir_size(&self.paths.updates_dir()),
        })
    }

    pub fn owner_backup_create(&self, req: &TokenReq) -> ApiResult<BackupOut> {
        let owner = self.require_owner(&req.token)?;
        let vault_path = self.paths.vault();
        if !vault_path.exists() {
            return Err(ApiError::new("IO", "There is no vault to back up yet."));
        }
        let dir = self.paths.backups_dir();
        std::fs::create_dir_all(&dir)?;
        let stamp = Utc::now().format("%Y%m%d-%H%M%S").to_string();
        let mut name = format!("vault-{stamp}.json");
        let mut target = dir.join(&name);
        // Same-second backup: add a suffix instead of overwriting.
        if target.exists() {
            name = format!("vault-{stamp}-{}.json", uuid::Uuid::new_v4().simple());
            target = dir.join(&name);
        }
        std::fs::copy(&vault_path, &target)?;
        let size_bytes = std::fs::metadata(&target).map(|m| m.len()).unwrap_or(0);
        // Keep the newest ten backups.
        for old in list_backups(&dir).into_iter().skip(MAX_BACKUPS) {
            let _ = std::fs::remove_file(dir.join(&old.name));
        }
        let created_at = crate::now_iso();
        self.audit(&owner.username, "vault.backup", &format!("Created {name} ({size_bytes} bytes)"), true);
        Ok(BackupOut { path: crate::updates::display_path(&target), size_bytes, created_at })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::auth::RegisterReq;

    const STRONG: &str = "Tundra-Lantern-42";

    fn core_with_owner() -> (Core, String, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("cc-admin-{}", uuid::Uuid::new_v4()));
        let core = Core::new(&dir);
        let reg = core
            .auth_register(RegisterReq {
                username: "owner".into(),
                display_name: "Owner".into(),
                password: STRONG.into(),
                avatar_color: None,
            })
            .unwrap();
        (core, reg.token, dir)
    }

    #[test]
    fn app_info_describes_the_build() {
        let (core, _token, dir) = core_with_owner();
        let info = core.app_info();
        assert_eq!(info.name, "Code Companion");
        assert_eq!(info.version, "2.9.0");
        assert_eq!(info.codename, "Jasper");
        assert_eq!(info.identifier, "com.codecompanion.app");
        assert_eq!(info.platform, "windows-x64");
        assert!(!info.tauri_version.is_empty());
        assert!(info.data_dir.contains("cc-admin-"));
        assert!(info.launched_at.ends_with('Z'));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn summary_and_backup_work_and_are_owner_only() {
        let (core, token, dir) = core_with_owner();
        let learner = core
            .auth_register(RegisterReq {
                username: "learner".into(),
                display_name: "Learner".into(),
                password: "Glacier-Bamboo-58".into(),
                avatar_color: None,
            })
            .unwrap();
        let req = TokenReq { token: token.clone() };
        let summary = core.owner_data_summary(&req).unwrap();
        assert_eq!(summary.accounts, 2);
        assert_eq!(summary.owners, 1);
        assert_eq!(summary.learners, 1);
        assert!(summary.vault_bytes > 0);
        assert!(summary.audit_entries >= 2); // register + login events
        assert!(summary.backups.is_empty());

        let backup = core.owner_backup_create(&req).unwrap();
        assert!(backup.size_bytes > 0);
        assert!(backup.path.contains("vault-"));
        assert!(Path::new(&backup.path).exists());
        // Backups are byte-identical copies of the vault.
        assert_eq!(
            std::fs::read(&backup.path).unwrap(),
            std::fs::read(core.paths.vault()).unwrap()
        );
        let again = core.owner_backup_create(&req).unwrap();
        assert_ne!(again.path, backup.path);
        assert_eq!(core.owner_data_summary(&req).unwrap().backups.len(), 2);
        // The backup still verifies when placed next to the key.
        let verify_dir = dir.join("restore-check");
        std::fs::create_dir_all(&verify_dir).unwrap();
        std::fs::copy(&backup.path, verify_dir.join("vault.json")).unwrap();
        std::fs::copy(core.paths.vault_key(), verify_dir.join("vault.key")).unwrap();
        assert!(crate::vault::load(&crate::paths::Paths::new(&verify_dir)).is_ok());

        // Learners cannot read the summary or create backups.
        let learner_req = TokenReq { token: learner.token };
        assert_eq!(core.owner_data_summary(&learner_req).unwrap_err().code, "FORBIDDEN");
        assert_eq!(core.owner_backup_create(&learner_req).unwrap_err().code, "FORBIDDEN");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn backups_are_pruned_to_ten() {
        let (core, token, dir) = core_with_owner();
        let req = TokenReq { token };
        let bdir = core.paths.backups_dir();
        for i in 0..14 {
            std::fs::write(bdir.join(format!("vault-20260101-0000{:02}.json", i)), b"{}").unwrap();
        }
        let _ = core.owner_backup_create(&req).unwrap();
        let left = list_backups(&bdir);
        assert_eq!(left.len(), 10);
        // The newest backup survived.
        assert!(left.iter().any(|b| b.name.starts_with("vault-20") && !b.name.starts_with("vault-20260101")));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn external_links_are_validated() {
        assert!(validate_external_url("https://example.com/docs").is_ok());
        assert!(validate_external_url("http://localhost:8080/x").is_ok());
        assert!(validate_external_url("javascript:alert(1)").is_err());
        assert!(validate_external_url("file:///C:/Windows/win.ini").is_err());
        assert!(validate_external_url("https://example.com/a\" & calc").is_err());
        assert!(validate_external_url("https://example.com/a b").is_err());
        assert!(validate_external_url("").is_err());
        assert!(validate_external_url(&format!("https://example.com/{}", "a".repeat(3000))).is_err());
    }
}
