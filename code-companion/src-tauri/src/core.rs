// Shared application state. Every account, update and security operation lives on Core
// so it can be tested with a temporary data folder and no window.
use crate::error::{ApiError, ApiResult};
use crate::paths::{self, Paths};
use crate::prefs::{self, Prefs};
use crate::vault::{self, AccountRecord, Vault};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

pub const SESSION_IDLE_MS: i64 = 12 * 60 * 60 * 1000;

#[derive(Debug, Clone)]
pub struct SessionEntry {
    pub user_id: String,
    pub created_ms: i64,
    pub last_seen_ms: i64,
}

pub struct Core {
    pub data_dir: PathBuf,
    pub paths: Paths,
    pub started_at: String,
    vault: Mutex<Option<Vault>>,
    vault_error: Mutex<Option<String>>,
    pub(crate) sessions: Mutex<HashMap<String, SessionEntry>>,
    pub(crate) prefs: Mutex<Prefs>,
    pub(crate) audit_lock: Mutex<()>,
    dummy_hash: OnceLock<String>,
}

impl Core {
    /// Create the service for a data folder. Never panics: a damaged vault becomes an
    /// error on every vault-backed call instead of being overwritten.
    pub fn new(data_dir: impl Into<PathBuf>) -> Self {
        let data_dir = data_dir.into();
        let paths = Paths::new(&data_dir);
        let _ = paths.ensure_dirs();
        let (vault_value, vault_error) = match vault::load(&paths) {
            Ok(v) => (Some(v), None),
            Err(e) => (None, Some(e)),
        };
        let prefs = prefs::load(&paths);
        Self {
            data_dir,
            paths,
            started_at: crate::now_iso(),
            vault: Mutex::new(vault_value),
            vault_error: Mutex::new(vault_error),
            sessions: Mutex::new(HashMap::new()),
            prefs: Mutex::new(prefs),
            audit_lock: Mutex::new(()),
            dummy_hash: OnceLock::new(),
        }
    }

    /// The real user data folder.
    pub fn system() -> Self {
        Self::new(paths::default_data_dir())
    }

    pub fn vault_error(&self) -> Option<String> {
        self.vault_error.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    /// Read-only access to the vault.
    pub fn read_vault<R>(&self, f: impl FnOnce(&Vault) -> R) -> ApiResult<R> {
        let guard = self.vault.lock().unwrap_or_else(|e| e.into_inner());
        match guard.as_ref() {
            Some(v) => Ok(f(v)),
            None => Err(self.vault_unavailable()),
        }
    }

    /// Mutate the vault, save it atomically, then keep the change in memory.
    /// If the save fails nothing is kept in memory.
    pub fn with_vault<R>(&self, f: impl FnOnce(&mut Vault) -> ApiResult<R>) -> ApiResult<R> {
        let mut guard = self.vault.lock().unwrap_or_else(|e| e.into_inner());
        let current = match guard.as_ref() {
            Some(v) => v.clone(),
            None => return Err(self.vault_unavailable()),
        };
        let mut working = current;
        let result = f(&mut working)?;
        vault::save(&self.paths, &mut working)?;
        *guard = Some(working);
        Ok(result)
    }

    fn vault_unavailable(&self) -> ApiError {
        let message = self.vault_error().unwrap_or_else(|| vault::INTEGRITY_MESSAGE.to_string());
        ApiError::new("IO", message)
    }

    /* ---------- prefs ---------- */

    pub fn prefs_snapshot(&self) -> Prefs {
        self.prefs.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    pub fn update_prefs<R>(&self, f: impl FnOnce(&mut Prefs) -> R) -> ApiResult<R> {
        let mut guard = self.prefs.lock().unwrap_or_else(|e| e.into_inner());
        let mut working = guard.clone();
        let out = f(&mut working);
        prefs::save(&self.paths, &working)?;
        *guard = working;
        Ok(out)
    }

    /* ---------- audit ---------- */

    pub fn audit(&self, actor: &str, event: &str, detail: &str, ok: bool) {
        let _ = crate::audit::append(&self.paths.audit(), &self.audit_lock, actor, event, detail, ok);
    }

    /* ---------- sessions ---------- */

    pub fn create_session(&self, user_id: &str) -> String {
        let token = crate::crypto::generate_token();
        let now = crate::now_ms();
        let mut sessions = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
        // Drop expired sessions on every new sign-in so the map cannot grow forever.
        sessions.retain(|_, s| now.saturating_sub(s.last_seen_ms) <= SESSION_IDLE_MS);
        sessions.insert(
            token.clone(),
            SessionEntry { user_id: user_id.to_string(), created_ms: now, last_seen_ms: now },
        );
        token
    }

    /// Resolve a session token to the current account record.
    pub fn require_session(&self, token: &str) -> ApiResult<AccountRecord> {
        if token.trim().is_empty() {
            return Err(ApiError::new("UNAUTHENTICATED", "Sign in to continue."));
        }
        let now = crate::now_ms();
        let user_id = {
            let mut sessions = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
            let expired = match sessions.get(token) {
                Some(entry) => now.saturating_sub(entry.last_seen_ms) > SESSION_IDLE_MS,
                None => return Err(ApiError::new("UNAUTHENTICATED", "Sign in to continue.")),
            };
            if expired {
                sessions.remove(token);
                return Err(ApiError::new("UNAUTHENTICATED", "Your session expired. Sign in again."));
            }
            let entry = sessions.get_mut(token).expect("checked above");
            entry.last_seen_ms = now;
            entry.user_id.clone()
        };
        let account = self
            .read_vault(|v| v.accounts.iter().find(|a| a.id == user_id).cloned())?
            .ok_or_else(|| ApiError::new("UNAUTHENTICATED", "Sign in to continue."))?;
        Ok(account)
    }

    /// Session plus owner role check, used by every owner-only command.
    pub fn require_owner(&self, token: &str) -> ApiResult<AccountRecord> {
        let account = self.require_session(token)?;
        if account.role != "owner" {
            return Err(ApiError::new("FORBIDDEN", "Only an owner can do that."));
        }
        Ok(account)
    }

    pub fn kill_user_sessions(&self, user_id: &str, keep: Option<&str>) {
        let mut sessions = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
        sessions.retain(|token, entry| entry.user_id != user_id || Some(token.as_str()) == keep);
    }

    #[cfg(test)]
    pub fn session_count(&self) -> usize {
        self.sessions.lock().unwrap_or_else(|e| e.into_inner()).len()
    }

    #[cfg(test)]
    pub fn set_session_last_seen(&self, token: &str, at_ms: i64) {
        let mut sessions = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(entry) = sessions.get_mut(token) {
            entry.last_seen_ms = at_ms;
        }
    }

    /* ---------- dummy hash for timing-safe unknown-user sign-in ---------- */

    pub fn dummy_hash(&self) -> &str {
        self.dummy_hash.get_or_init(|| {
            crate::crypto::hash_secret("code-companion-dummy-verification-secret")
                .unwrap_or_else(|_| "$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA".into())
        })
    }
}
