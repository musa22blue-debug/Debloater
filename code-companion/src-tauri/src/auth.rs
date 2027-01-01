// Local accounts: validators, Argon2id hashing, recovery codes, lockout, sessions and
// owner account management. Every method lives on Core so tests can use a temp folder.
use crate::audit;
use crate::core::Core;
use crate::crypto::{hash_secret, verify_secret};
use crate::error::{ApiError, ApiResult};
use crate::vault::{AccountRecord, Vault};
use serde::{Deserialize, Serialize};

pub const AVATAR_COLORS: [&str; 7] = ["violet", "teal", "amber", "rose", "sky", "lime", "ink"];
pub const MAX_ATTEMPTS: u32 = 5;
pub const BASE_LOCK_MS: i64 = 60_000;
pub const MAX_LOCK_MS: i64 = 15 * 60_000;
const CROCKFORD: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

const COMMON_PASSWORDS: &[&str] = &[
    "password", "password1", "password12", "password123", "password1234", "passw0rd", "p@ssw0rd",
    "p@ssword1", "1234567890", "123456789", "12345678", "12345678910", "qwertyuiop", "qwerty123",
    "qwerty12", "qwertyui", "iloveyou1", "iloveyou", "admin123", "admin1234", "administrator",
    "welcome1", "welcome123", "welcome1234", "letmein123", "abc123456", "abcd1234", "football1",
    "monkey123", "dragon123", "sunshine1", "princess1", "trustno1", "superman1", "changeme1",
    "changeme123", "secret123", "mypassword1", "computer1", "internet1", "freedom1", "whatever1",
    "qazwsx123", "1q2w3e4r5t", "zaq12wsx", "starwars1", "pokemon1", "charlie123", "donald123",
    "master123", "shadow123", "michael1", "jordan23", "liverpool1", "arsenal1", "chelsea1",
    "batman123", "login123", "hello123", "test1234", "demo1234", "code1234", "codecompanion1",
    "letmein1", "sunshine123", "princess123", "monkey1234", "dragon1234", "welcome2026",
];

/* ------------------------------ validators ------------------------------ */

pub fn validate_username(raw: &str) -> ApiResult<String> {
    let value = raw.trim().to_lowercase();
    let bytes = value.as_bytes();
    let ok = (3..=24).contains(&bytes.len())
        && bytes[0].is_ascii_lowercase()
        && bytes[0].is_ascii_alphanumeric()
        && bytes
            .iter()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || *b == b'_' || *b == b'.' || *b == b'-');
    if !ok {
        return Err(ApiError::new(
            "VALIDATION",
            "Usernames are 3 to 24 characters: letters, numbers, dots, dashes and underscores, and start with a letter or number.",
        ));
    }
    Ok(value)
}

/// Display names are plain text: drop angle brackets and control characters, collapse
/// whitespace and trim. Callers still HTML-escape when they render the name.
pub fn sanitize_display_name(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len().min(120));
    for ch in raw.chars() {
        if ch.is_control() {
            if matches!(ch, '\n' | '\r' | '\t') {
                out.push(' ');
            }
            continue;
        }
        if ch == '<' || ch == '>' {
            continue;
        }
        out.push(ch);
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn validate_display_name(raw: &str) -> ApiResult<String> {
    let clean = sanitize_display_name(raw);
    let count = clean.chars().count();
    if count == 0 {
        return Err(ApiError::new("VALIDATION", "Enter a display name."));
    }
    if count > 40 {
        return Err(ApiError::new("VALIDATION", "Display names can have up to 40 characters."));
    }
    Ok(clean)
}

pub fn password_problems(password: &str, username: &str) -> Vec<&'static str> {
    let mut problems = Vec::new();
    let count = password.chars().count();
    if count < 10 {
        problems.push("at least 10 characters");
    } else if count > 128 {
        problems.push("at most 128 characters");
    }
    let has_letter = password.chars().any(|c| c.is_ascii_alphabetic());
    let has_digit = password.chars().any(|c| c.is_ascii_digit());
    if !has_letter || !has_digit {
        problems.push("a letter and a number");
    }
    let lower = password.to_lowercase();
    if COMMON_PASSWORDS.contains(&lower.as_str()) {
        problems.push("something less common");
    }
    let user = username.trim().to_lowercase();
    if user.len() >= 3 && lower.contains(&user) {
        problems.push("a password without your username");
    }
    problems
}

pub fn validate_password(password: &str, username: &str) -> ApiResult<()> {
    let problems = password_problems(password, username);
    if problems.is_empty() {
        return Ok(());
    }
    Err(ApiError::new(
        "WEAK_PASSWORD",
        format!("Passwords need {}. Use a mix like “Tundra-Lantern-42”.", problems.join(", ")),
    ))
}

pub fn validate_avatar_color(color: &str) -> ApiResult<String> {
    let value = color.trim().to_lowercase();
    if AVATAR_COLORS.contains(&value.as_str()) {
        Ok(value)
    } else {
        Err(ApiError::new("VALIDATION", "Pick one of the available avatar colours."))
    }
}

pub fn validate_role(role: &str) -> ApiResult<String> {
    match role.trim().to_lowercase().as_str() {
        "owner" => Ok("owner".into()),
        "learner" => Ok("learner".into()),
        _ => Err(ApiError::new("VALIDATION", "Roles are “owner” or “learner”.")),
    }
}

pub fn default_avatar_color(index: usize) -> String {
    if index == 0 {
        "violet".into()
    } else {
        AVATAR_COLORS[index % AVATAR_COLORS.len()].to_string()
    }
}

/* ---------------------------- recovery codes ---------------------------- */

/// A recovery code: CC-XXXX-XXXX-XXXX with 12 Crockford base32 symbols (~60 bits).
pub fn generate_recovery_code() -> String {
    let bytes = crate::crypto::random_bytes::<12>();
    let mut groups = Vec::with_capacity(3);
    for chunk in bytes.chunks(4) {
        let mut group = String::with_capacity(4);
        for b in chunk {
            group.push(CROCKFORD[(b & 31) as usize] as char);
        }
        groups.push(group);
    }
    format!("CC-{}", groups.join("-"))
}

/// Uppercase, remove spaces/dashes, map Crockford look-alikes (I/L → 1, O → 0).
/// Returns the canonical CC-XXXX-XXXX-XXXX form, or None when the shape is wrong.
pub fn normalize_recovery_code(raw: &str) -> Option<String> {
    let mut symbols = String::new();
    for ch in raw.trim().chars() {
        if ch == '-' || ch.is_whitespace() {
            continue;
        }
        let up = ch.to_ascii_uppercase();
        let mapped = match up {
            'I' | 'L' => '1',
            'O' => '0',
            'U' => 'V',
            other => other,
        };
        if !CROCKFORD.contains(&(mapped as u8)) {
            return None;
        }
        symbols.push(mapped);
    }
    // Codes are printed as CC-XXXX-XXXX-XXXX. Accept them with or without the "CC" tag
    // (and with any dashes or spaces missing), then keep the 12 payload symbols.
    if symbols.len() == 14 && symbols.starts_with("CC") {
        symbols = symbols[2..].to_string();
    }
    if symbols.len() != 12 {
        return None;
    }
    Some(format!("CC-{}-{}-{}", &symbols[0..4], &symbols[4..8], &symbols[8..12]))
}

pub fn recovery_code_is_well_formed(code: &str) -> bool {
    normalize_recovery_code(code).is_some()
}

/* ------------------------------- lockout -------------------------------- */

/// Remaining lock time in milliseconds when the account is locked right now.
pub fn lock_remaining(record: &AccountRecord, now_ms: i64) -> Option<u64> {
    match record.locked_until_ms {
        Some(until) if until > now_ms => Some((until - now_ms) as u64),
        _ => None,
    }
}

/// Count one failed secret attempt. Returns true when this failure starts a lockout.
pub fn register_failure(record: &mut AccountRecord, now_ms: i64) -> bool {
    record.failed_attempts = record.failed_attempts.saturating_add(1);
    if record.failed_attempts >= MAX_ATTEMPTS {
        let shift = record.lock_strikes.min(4) as u32;
        let wait = (BASE_LOCK_MS << shift).min(MAX_LOCK_MS);
        record.lock_strikes = (record.lock_strikes + 1).min(8);
        record.locked_until_ms = Some(now_ms + wait);
        record.failed_attempts = 0;
        true
    } else {
        false
    }
}

pub fn clear_lockout(record: &mut AccountRecord) {
    record.failed_attempts = 0;
    record.lock_strikes = 0;
    record.locked_until_ms = None;
}

/* ------------------------------- shapes --------------------------------- */

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AccountPublic {
    pub id: String,
    pub username: String,
    pub display_name: String,
    pub role: String,
    pub avatar_color: String,
    pub created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lock_remaining_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AccountAdmin {
    #[serde(flatten)]
    pub public: AccountPublic,
    pub last_login_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SessionOut {
    pub token: String,
    pub user: AccountPublic,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AuthStatus {
    pub has_accounts: bool,
    pub accounts: Vec<AccountPublic>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RegisterOut {
    pub token: String,
    pub user: AccountPublic,
    pub recovery_code: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecoverOut {
    pub token: String,
    pub user: AccountPublic,
    pub recovery_code: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryOut {
    pub recovery_code: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OwnerCreateOut {
    pub user: AccountPublic,
    pub recovery_code: String,
}

/* ------------------------------- requests ------------------------------- */

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegisterReq {
    pub username: String,
    pub display_name: String,
    pub password: String,
    #[serde(default)]
    pub avatar_color: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginReq {
    pub username: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoverReq {
    pub username: String,
    pub recovery_code: String,
    pub new_password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenReq {
    pub token: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAccountReq {
    pub token: String,
    #[serde(default)]
    pub display_name: Option<String>,
    #[serde(default)]
    pub avatar_color: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangePasswordReq {
    pub token: String,
    pub current_password: String,
    pub new_password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnerCreateReq {
    pub token: String,
    pub username: String,
    pub display_name: String,
    pub password: String,
    pub role: String,
    #[serde(default)]
    pub avatar_color: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnerSetRoleReq {
    pub token: String,
    pub user_id: String,
    pub role: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnerResetPasswordReq {
    pub token: String,
    pub user_id: String,
    pub new_password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnerDeleteReq {
    pub token: String,
    pub user_id: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditLogReq {
    pub token: String,
    pub event: String,
    pub detail: String,
    pub ok: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditListReq {
    pub token: String,
    #[serde(default)]
    pub limit: Option<usize>,
    #[serde(default)]
    pub filter: Option<String>,
}

/* ------------------------------ helpers --------------------------------- */

pub fn to_public(record: &AccountRecord) -> AccountPublic {
    AccountPublic {
        id: record.id.clone(),
        username: record.username.clone(),
        display_name: record.display_name.clone(),
        role: record.role.clone(),
        avatar_color: record.avatar_color.clone(),
        created_at: record.created_at.clone(),
        lock_remaining_ms: lock_remaining(record, crate::now_ms()),
    }
}

fn to_admin(record: &AccountRecord) -> AccountAdmin {
    AccountAdmin { public: to_public(record), last_login_at: record.last_login_at.clone() }
}

fn find_by_username<'a>(vault: &'a Vault, username: &str) -> Option<&'a AccountRecord> {
    vault.accounts.iter().find(|a| a.username == username)
}

fn find_index(vault: &Vault, id: &str) -> Option<usize> {
    vault.accounts.iter().position(|a| a.id == id)
}

fn owner_count(vault: &Vault) -> usize {
    vault.accounts.iter().filter(|a| a.role == "owner").count()
}

const GENERIC_LOGIN_ERROR: &str = "That username and password do not match.";

/* ------------------------------ auth API -------------------------------- */

impl Core {
    pub fn auth_status(&self) -> ApiResult<AuthStatus> {
        self.read_vault(|vault| {
            let now = crate::now_ms();
            let accounts = vault.accounts.iter().map(|a| to_public_at(a, now)).collect::<Vec<_>>();
            AuthStatus { has_accounts: !accounts.is_empty(), accounts }
        })
    }

    pub fn auth_register(&self, req: RegisterReq) -> ApiResult<RegisterOut> {
        let username = validate_username(&req.username)?;
        let display_name = validate_display_name(&req.display_name)?;
        validate_password(&req.password, &username)?;
        let chosen_color = match req.avatar_color.as_deref().filter(|c| !c.trim().is_empty()) {
            Some(color) => Some(validate_avatar_color(color)?),
            None => None,
        };
        let password_hash = hash_secret(&req.password)?;
        let recovery_code = generate_recovery_code();
        let recovery_hash = hash_secret(&recovery_code)?;
        let id = uuid::Uuid::new_v4().to_string();
        let created_at = crate::now_iso();

        let role = self.with_vault(|vault| {
            if find_by_username(vault, &username).is_some() {
                return Err(ApiError::new("USER_EXISTS", "That username is already taken on this PC."));
            }
            let role = if vault.accounts.is_empty() { "owner" } else { "learner" };
            let avatar_color = chosen_color.clone().unwrap_or_else(|| default_avatar_color(vault.accounts.len()));
            vault.accounts.push(AccountRecord {
                id: id.clone(),
                username: username.clone(),
                display_name: display_name.clone(),
                role: role.to_string(),
                avatar_color,
                created_at: created_at.clone(),
                password_hash: password_hash.clone(),
                recovery_hash: recovery_hash.clone(),
                last_login_at: Some(created_at.clone()),
                failed_attempts: 0,
                lock_strikes: 0,
                locked_until_ms: None,
            });
            Ok(role.to_string())
        })?;

        self.audit(&username, "auth.register", &format!("role={role}"), true);
        let token = self.create_session(&id);
        let user = self.read_vault(|vault| find_index(vault, &id).map(|i| to_public(&vault.accounts[i])))?;
        let user = user.ok_or_else(|| ApiError::new("IO", "The new account could not be read back."))?;
        Ok(RegisterOut { token, user, recovery_code })
    }

    pub fn auth_login(&self, req: LoginReq) -> ApiResult<SessionOut> {
        let raw_username = req.username.trim().to_lowercase();
        let now = crate::now_ms();
        let account = self.read_vault(|vault| find_by_username(vault, &raw_username).cloned())?;
        let Some(account) = account else {
            // Unknown account: do the same Argon2 work as a real check, then fail generically.
            let _ = verify_secret(&req.password, self.dummy_hash());
            return Err(ApiError::new("INVALID_CREDENTIALS", GENERIC_LOGIN_ERROR));
        };
        if let Some(wait) = lock_remaining(&account, now) {
            return Err(ApiError::locked(wait));
        }
        if !verify_secret(&req.password, &account.password_hash) {
            let (locked_now, attempts_left) = self.with_vault(|vault| {
                let idx = find_index(vault, &account.id)
                    .ok_or_else(|| ApiError::new("INVALID_CREDENTIALS", GENERIC_LOGIN_ERROR))?;
                let record = &mut vault.accounts[idx];
                if record.locked_until_ms.is_some_and(|until| until <= now) {
                    record.locked_until_ms = None; // expired; strikes stay for the next block
                }
                let locked = register_failure(record, now);
                // Only a real account reaches this point, so the hint cannot reveal unknown usernames.
                let left = if locked { None } else { Some(MAX_ATTEMPTS.saturating_sub(record.failed_attempts).min(255) as u8) };
                Ok((locked, left))
            })?;
            self.audit(&account.username, "auth.login_failed", &format!("attempts={MAX_ATTEMPTS}"), false);
            if locked_now {
                self.audit(&account.username, "auth.locked", "Sign-in paused after repeated failures.", false);
            }
            return Err(ApiError::invalid_credentials(GENERIC_LOGIN_ERROR, attempts_left));
        }
        let user = self.with_vault(|vault| {
            let idx = find_index(vault, &account.id)
                .ok_or_else(|| ApiError::new("INVALID_CREDENTIALS", GENERIC_LOGIN_ERROR))?;
            let record = &mut vault.accounts[idx];
            clear_lockout(record);
            record.last_login_at = Some(crate::now_iso());
            Ok(to_public(record))
        })?;
        let token = self.create_session(&user.id);
        self.audit(&user.username, "auth.login", "Signed in.", true);
        Ok(SessionOut { token, user })
    }

    pub fn auth_recover(&self, req: RecoverReq) -> ApiResult<RecoverOut> {
        let raw_username = req.username.trim().to_lowercase();
        let now = crate::now_ms();
        let account = self.read_vault(|vault| find_by_username(vault, &raw_username).cloned())?;
        let Some(account) = account else {
            let _ = verify_secret(&req.recovery_code, self.dummy_hash());
            return Err(ApiError::new("BAD_RECOVERY_CODE", "That recovery code is not correct."));
        };
        // A lockout pauses password sign-in, not recovery: the one-time code is the proof.
        // Wrong codes still count as failed attempts (register_failure below), and a right
        // code clears the lockout with the new password.
        let canonical = match normalize_recovery_code(&req.recovery_code) {
            Some(code) => code,
            None => {
                let _ = verify_secret(&req.recovery_code, &account.recovery_hash);
                return Err(ApiError::new("BAD_RECOVERY_CODE", "That recovery code is not correct."));
            }
        };
        if !verify_secret(&canonical, &account.recovery_hash) {
            self.with_vault(|vault| {
                if let Some(idx) = find_index(vault, &account.id) {
                    let record = &mut vault.accounts[idx];
                    if record.locked_until_ms.is_some_and(|until| until <= now) {
                        record.locked_until_ms = None;
                    }
                    register_failure(record, now);
                }
                Ok(())
            })?;
            self.audit(&account.username, "auth.recover", "Recovery code rejected.", false);
            return Err(ApiError::new("BAD_RECOVERY_CODE", "That recovery code is not correct."));
        }
        // The code is right; now the new password must pass the policy.
        validate_password(&req.new_password, &account.username)?;
        let password_hash = hash_secret(&req.new_password)?;
        let new_code = generate_recovery_code();
        let recovery_hash = hash_secret(&new_code)?;
        let user = self.with_vault(|vault| {
            let idx = find_index(vault, &account.id).ok_or_else(|| ApiError::new("NOT_FOUND", "That account does not exist."))?;
            let record = &mut vault.accounts[idx];
            record.password_hash = password_hash.clone();
            record.recovery_hash = recovery_hash.clone();
            clear_lockout(record);
            Ok(to_public(record))
        })?;
        self.kill_user_sessions(&user.id, None);
        let token = self.create_session(&user.id);
        self.audit(&user.username, "auth.recover", "Password reset with the recovery code.", true);
        Ok(RecoverOut { token, user, recovery_code: new_code })
    }

    pub fn auth_logout(&self, token: &str) -> ApiResult<()> {
        let actor = {
            let mut sessions = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
            sessions.remove(token).map(|entry| entry.user_id)
        };
        if let Some(user_id) = actor {
            let username = self.read_vault(|v| v.accounts.iter().find(|a| a.id == user_id).map(|a| a.username.clone())).ok().flatten();
            if let Some(username) = username {
                self.audit(&username, "auth.logout", "Signed out.", true);
            }
        }
        Ok(())
    }

    pub fn session_user(&self, token: &str) -> ApiResult<AccountPublic> {
        let account = self.require_session(token)?;
        Ok(to_public_at(&account, crate::now_ms()))
    }

    /* ---------------------------- signed in ------------------------------- */

    pub fn account_update(&self, req: UpdateAccountReq) -> ApiResult<AccountPublic> {
        let account = self.require_session(&req.token)?;
        let new_display = match req.display_name {
            Some(value) => Some(validate_display_name(&value)?),
            None => None,
        };
        let new_color = match req.avatar_color {
            Some(value) => Some(validate_avatar_color(&value)?),
            None => None,
        };
        let user = self.with_vault(|vault| {
            let idx = find_index(vault, &account.id).ok_or_else(|| ApiError::new("NOT_FOUND", "That account does not exist."))?;
            let record = &mut vault.accounts[idx];
            if let Some(display) = &new_display {
                record.display_name = display.clone();
            }
            if let Some(color) = &new_color {
                record.avatar_color = color.clone();
            }
            Ok(to_public(record))
        })?;
        self.audit(&account.username, "account.update", "Profile updated.", true);
        Ok(user)
    }

    pub fn account_change_password(&self, req: ChangePasswordReq) -> ApiResult<RecoveryOut> {
        let account = self.require_session(&req.token)?;
        validate_password(&req.new_password, &account.username)?;
        if !verify_secret(&req.current_password, &account.password_hash) {
            return Err(ApiError::new("INVALID_CREDENTIALS", "Your current password is not correct."));
        }
        if req.new_password == req.current_password {
            return Err(ApiError::new("VALIDATION", "Choose a password that is different from your current one."));
        }
        let password_hash = hash_secret(&req.new_password)?;
        let new_code = generate_recovery_code();
        let recovery_hash = hash_secret(&new_code)?;
        self.with_vault(|vault| {
            let idx = find_index(vault, &account.id).ok_or_else(|| ApiError::new("NOT_FOUND", "That account does not exist."))?;
            let record = &mut vault.accounts[idx];
            record.password_hash = password_hash.clone();
            record.recovery_hash = recovery_hash.clone();
            clear_lockout(record);
            Ok(())
        })?;
        self.kill_user_sessions(&account.id, Some(&req.token));
        self.audit(&account.username, "account.password_changed", "Password changed; other sessions signed out.", true);
        Ok(RecoveryOut { recovery_code: new_code })
    }

    pub fn audit_log(&self, req: AuditLogReq) -> ApiResult<()> {
        let account = self.require_session(&req.token)?;
        if !audit::is_valid_event(&req.event) {
            return Err(ApiError::new("VALIDATION", "The audit event name is not valid."));
        }
        audit::append(
            &self.paths.audit(),
            &self.audit_lock,
            &account.username,
            &req.event,
            &req.detail,
            req.ok,
        )?;
        Ok(())
    }

    /* ------------------------------ owner --------------------------------- */

    pub fn owner_list_accounts(&self, token: &str) -> ApiResult<Vec<AccountAdmin>> {
        self.require_owner(token)?;
        self.read_vault(|vault| {
            let now = crate::now_ms();
            let mut list: Vec<AccountAdmin> = vault
                .accounts
                .iter()
                .map(|a| AccountAdmin { public: to_public_at(a, now), last_login_at: a.last_login_at.clone() })
                .collect();
            list.sort_by(|a, b| a.public.created_at.cmp(&b.public.created_at).then(a.public.username.cmp(&b.public.username)));
            list
        })
    }

    pub fn owner_create_account(&self, req: OwnerCreateReq) -> ApiResult<OwnerCreateOut> {
        let owner = self.require_owner(&req.token)?;
        let username = validate_username(&req.username)?;
        let display_name = validate_display_name(&req.display_name)?;
        let role = validate_role(&req.role)?;
        validate_password(&req.password, &username)?;
        let chosen_color = match req.avatar_color.as_deref().filter(|c| !c.trim().is_empty()) {
            Some(color) => Some(validate_avatar_color(color)?),
            None => None,
        };
        let password_hash = hash_secret(&req.password)?;
        let recovery_code = generate_recovery_code();
        let recovery_hash = hash_secret(&recovery_code)?;
        let id = uuid::Uuid::new_v4().to_string();
        let user = self.with_vault(|vault| {
            if find_by_username(vault, &username).is_some() {
                return Err(ApiError::new("USER_EXISTS", "That username is already taken on this PC."));
            }
            let avatar_color = chosen_color.clone().unwrap_or_else(|| default_avatar_color(vault.accounts.len()));
            vault.accounts.push(AccountRecord {
                id: id.clone(),
                username: username.clone(),
                display_name: display_name.clone(),
                role: role.clone(),
                avatar_color,
                created_at: crate::now_iso(),
                password_hash: password_hash.clone(),
                recovery_hash: recovery_hash.clone(),
                last_login_at: None,
                failed_attempts: 0,
                lock_strikes: 0,
                locked_until_ms: None,
            });
            let idx = find_index(vault, &id).expect("just pushed");
            Ok(to_public(&vault.accounts[idx]))
        })?;
        self.audit(&owner.username, "owner.create_account", &format!("{username} as {role}"), true);
        Ok(OwnerCreateOut { user, recovery_code })
    }

    pub fn owner_set_role(&self, req: OwnerSetRoleReq) -> ApiResult<AccountAdmin> {
        let caller = self.require_owner(&req.token)?;
        let role = validate_role(&req.role)?;
        let (admin, changed) = self.with_vault(|vault| {
            let idx = find_index(vault, &req.user_id).ok_or_else(|| ApiError::new("NOT_FOUND", "That account does not exist."))?;
            let current_role = vault.accounts[idx].role.clone();
            if current_role == role {
                return Ok((to_admin(&vault.accounts[idx]), None));
            }
            if current_role == "owner" && owner_count(vault) <= 1 {
                return Err(ApiError::new("VALIDATION", "Code Companion needs at least one owner."));
            }
            vault.accounts[idx].role = role.clone();
            let admin = to_admin(&vault.accounts[idx]);
            Ok((admin, Some((vault.accounts[idx].username.clone(), current_role))))
        })?;
        if let Some((username, old)) = changed {
            self.audit(&caller.username, "owner.role_changed", &format!("{username}: {old} -> {role}"), true);
        }
        Ok(admin)
    }

    pub fn owner_reset_password(&self, req: OwnerResetPasswordReq) -> ApiResult<RecoveryOut> {
        let caller = self.require_owner(&req.token)?;
        let target = self
            .read_vault(|vault| vault.accounts.iter().find(|a| a.id == req.user_id).cloned())?
            .ok_or_else(|| ApiError::new("NOT_FOUND", "That account does not exist."))?;
        validate_password(&req.new_password, &target.username)?;
        let password_hash = hash_secret(&req.new_password)?;
        let new_code = generate_recovery_code();
        let recovery_hash = hash_secret(&new_code)?;
        self.with_vault(|vault| {
            let idx = find_index(vault, &target.id).ok_or_else(|| ApiError::new("NOT_FOUND", "That account does not exist."))?;
            let record = &mut vault.accounts[idx];
            record.password_hash = password_hash.clone();
            record.recovery_hash = recovery_hash.clone();
            clear_lockout(record);
            Ok(())
        })?;
        self.kill_user_sessions(&target.id, None);
        self.audit(&caller.username, "owner.password_reset", &format!("Password reset for {}.", target.username), true);
        Ok(RecoveryOut { recovery_code: new_code })
    }

    pub fn owner_delete_account(&self, req: OwnerDeleteReq) -> ApiResult<()> {
        let caller = self.require_owner(&req.token)?;
        if req.user_id == caller.id {
            return Err(ApiError::new("VALIDATION", "You cannot delete your own account."));
        }
        let removed = self.with_vault(|vault| {
            let idx = find_index(vault, &req.user_id).ok_or_else(|| ApiError::new("NOT_FOUND", "That account does not exist."))?;
            if vault.accounts[idx].role == "owner" && owner_count(vault) <= 1 {
                return Err(ApiError::new("VALIDATION", "Code Companion needs at least one owner."));
            }
            let record = vault.accounts.remove(idx);
            Ok(record.username)
        })?;
        self.kill_user_sessions(&req.user_id, None);
        self.audit(&caller.username, "owner.account_deleted", &format!("Deleted {removed}."), true);
        Ok(())
    }

    pub fn audit_list(&self, req: AuditListReq) -> ApiResult<Vec<audit::AuditEntry>> {
        self.require_owner(&req.token)?;
        let limit = req.limit.unwrap_or(100).clamp(1, 500);
        Ok(audit::list(&self.paths.audit(), limit, req.filter.as_deref(), true))
    }
}

fn to_public_at(record: &AccountRecord, now_ms: i64) -> AccountPublic {
    AccountPublic {
        id: record.id.clone(),
        username: record.username.clone(),
        display_name: record.display_name.clone(),
        role: record.role.clone(),
        avatar_color: record.avatar_color.clone(),
        created_at: record.created_at.clone(),
        lock_remaining_ms: lock_remaining(record, now_ms),
    }
}

