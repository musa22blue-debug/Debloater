// Local vault: account records plus an HMAC-SHA256 integrity tag.
//
// The tag (vault.mac) covers the canonical JSON of { schema, accounts } and is keyed
// with a random 32-byte key kept in vault.key beside the vault. It detects edits to
// the vault file; it is tamper-evident, not disk encryption.
use crate::crypto::{constant_time_eq, hmac_sha256, random_bytes};
use crate::error::{ApiError, ApiResult};
use crate::paths::Paths;
use serde::{Deserialize, Serialize};
use std::path::Path;

pub const VAULT_SCHEMA: u32 = 1;
pub const INTEGRITY_MESSAGE: &str = "Vault integrity check failed. The local account file was changed outside Code Companion or is damaged.";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AccountRecord {
    pub id: String,
    pub username: String,
    pub display_name: String,
    pub role: String, // "owner" | "learner"
    pub avatar_color: String,
    pub created_at: String,
    pub password_hash: String,
    pub recovery_hash: String,
    pub last_login_at: Option<String>,
    pub failed_attempts: u32,
    pub lock_strikes: u32,
    pub locked_until_ms: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Vault {
    pub schema: u32,
    pub accounts: Vec<AccountRecord>,
    #[serde(default)]
    pub mac: String,
}

#[derive(Serialize)]
struct VaultPayload<'a> {
    schema: u32,
    accounts: &'a [AccountRecord],
}

impl Vault {
    pub fn new() -> Self {
        Self { schema: VAULT_SCHEMA, accounts: Vec::new(), mac: String::new() }
    }
}

fn payload_bytes(schema: u32, accounts: &[AccountRecord]) -> Vec<u8> {
    serde_json::to_vec(&VaultPayload { schema, accounts }).unwrap_or_default()
}

pub fn compute_mac(key: &[u8], schema: u32, accounts: &[AccountRecord]) -> String {
    hex::encode(hmac_sha256(key, &payload_bytes(schema, accounts)))
}

fn read_key(path: &Path) -> Result<[u8; 32], String> {
    let text = std::fs::read_to_string(path).map_err(|_| INTEGRITY_MESSAGE.to_string())?;
    let raw = hex::decode(text.trim()).map_err(|_| INTEGRITY_MESSAGE.to_string())?;
    if raw.len() != 32 {
        return Err(INTEGRITY_MESSAGE.to_string());
    }
    let mut key = [0u8; 32];
    key.copy_from_slice(&raw);
    Ok(key)
}

fn write_key(path: &Path) -> Result<[u8; 32], String> {
    let key = random_bytes::<32>();
    std::fs::write(path, hex::encode(key)).map_err(|e| format!("Could not create the vault key: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(key)
}

fn load_or_create_key(paths: &Paths) -> Result<[u8; 32], String> {
    let key_path = paths.vault_key();
    if key_path.exists() {
        read_key(&key_path)
    } else {
        write_key(&key_path)
    }
}

/// Load and verify the vault. Creates an empty vault on first run.
pub fn load(paths: &Paths) -> Result<Vault, String> {
    let vault_path = paths.vault();
    if !vault_path.exists() {
        let key = load_or_create_key(paths)?;
        let mut vault = Vault::new();
        vault.mac = compute_mac(&key, vault.schema, &vault.accounts);
        save_with_key(paths, &vault, &key).map_err(|e| e.message)?;
        return Ok(vault);
    }
    // An existing vault without its key cannot be trusted.
    let key_path = paths.vault_key();
    if !key_path.exists() {
        return Err(INTEGRITY_MESSAGE.to_string());
    }
    let key = read_key(&key_path)?;
    let text = std::fs::read_to_string(&vault_path)
        .map_err(|_| "Vault integrity check failed. The local account file could not be read.".to_string())?;
    let vault: Vault = serde_json::from_str(&text).map_err(|_| {
        "Vault integrity check failed. The local account file is not valid JSON.".to_string()
    })?;
    let expected = compute_mac(&key, vault.schema, &vault.accounts);
    if !constant_time_eq(expected.as_bytes(), vault.mac.as_bytes()) {
        return Err(INTEGRITY_MESSAGE.to_string());
    }
    if vault.schema != VAULT_SCHEMA {
        return Err(format!(
            "Vault integrity check failed. This vault uses schema {} but this app reads schema {}.",
            vault.schema, VAULT_SCHEMA
        ));
    }
    Ok(vault)
}

fn save_with_key(paths: &Paths, vault: &Vault, key: &[u8; 32]) -> ApiResult<()> {
    let mut copy = vault.clone();
    copy.mac = compute_mac(key, copy.schema, &copy.accounts);
    let json = serde_json::to_string_pretty(&copy)
        .map_err(|_| ApiError::new("IO", "Could not prepare the vault file."))?;
    let tmp = paths.vault_tmp();
    std::fs::create_dir_all(&paths.root)?;
    std::fs::write(&tmp, json.as_bytes())?;
    std::fs::rename(&tmp, paths.vault())?;
    Ok(())
}

/// Sign, write atomically (temp file + rename) and update the in-memory MAC.
pub fn save(paths: &Paths, vault: &mut Vault) -> ApiResult<()> {
    let key = if paths.vault_key().exists() {
        read_key(&paths.vault_key()).map_err(ApiError::new_io)?
    } else {
        load_or_create_key(paths).map_err(ApiError::new_io)?
    };
    vault.mac = compute_mac(&key, vault.schema, &vault.accounts);
    let json = serde_json::to_string_pretty(vault)
        .map_err(|_| ApiError::new("IO", "Could not prepare the vault file."))?;
    let tmp = paths.vault_tmp();
    std::fs::create_dir_all(&paths.root)?;
    std::fs::write(&tmp, json.as_bytes())?;
    std::fs::rename(&tmp, paths.vault())?;
    Ok(())
}

impl ApiError {
    fn new_io(message: String) -> Self {
        ApiError::new("IO", message)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_paths() -> Paths {
        let dir = std::env::temp_dir().join(format!("cc-vault-{}", uuid::Uuid::new_v4()));
        let paths = Paths::new(dir);
        paths.ensure_dirs().unwrap();
        paths
    }

    fn sample_record() -> AccountRecord {
        AccountRecord {
            id: uuid::Uuid::new_v4().to_string(),
            username: "maya".into(),
            display_name: "Maya".into(),
            role: "owner".into(),
            avatar_color: "violet".into(),
            created_at: crate::now_iso(),
            password_hash: "$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA".into(),
            recovery_hash: "$argon2id$v=19$m=19456,t=2,p=1$c2FsdA=b3RoZXI".into(),
            last_login_at: None,
            failed_attempts: 0,
            lock_strikes: 0,
            locked_until_ms: None,
        }
    }

    #[test]
    fn first_run_creates_vault_and_key() {
        let paths = temp_paths();
        let vault = load(&paths).unwrap();
        assert!(vault.accounts.is_empty());
        assert!(paths.vault().exists());
        assert!(paths.vault_key().exists());
        let reloaded = load(&paths).unwrap();
        assert!(reloaded.accounts.is_empty());
        let _ = std::fs::remove_dir_all(&paths.root);
    }

    #[test]
    fn save_and_reload_keeps_accounts() {
        let paths = temp_paths();
        let mut vault = load(&paths).unwrap();
        vault.accounts.push(sample_record());
        save(&paths, &mut vault).unwrap();
        let reloaded = load(&paths).unwrap();
        assert_eq!(reloaded.accounts.len(), 1);
        assert_eq!(reloaded.accounts[0].username, "maya");
        let _ = std::fs::remove_dir_all(&paths.root);
    }

    #[test]
    fn tampering_with_hash_or_role_is_detected() {
        let paths = temp_paths();
        let mut vault = load(&paths).unwrap();
        vault.accounts.push(sample_record());
        save(&paths, &mut vault).unwrap();
        let original = std::fs::read_to_string(paths.vault()).unwrap();

        // Flip a character in the password hash.
        let mut value: serde_json::Value = serde_json::from_str(&original).unwrap();
        let hash = value["accounts"][0]["passwordHash"].as_str().unwrap().to_string();
        let mut flipped = hash.clone();
        let last = flipped.pop().unwrap();
        flipped.push(if last == 'A' { 'B' } else { 'A' });
        value["accounts"][0]["passwordHash"] = serde_json::Value::String(flipped);
        std::fs::write(paths.vault(), serde_json::to_string_pretty(&value).unwrap()).unwrap();
        let err = load(&paths).unwrap_err();
        assert!(err.contains("Vault integrity check failed"), "{err}");

        // Restore, then change the role.
        std::fs::write(paths.vault(), &original).unwrap();
        let mut value: serde_json::Value = serde_json::from_str(&original).unwrap();
        value["accounts"][0]["role"] = serde_json::Value::String("learner".into());
        std::fs::write(paths.vault(), serde_json::to_string_pretty(&value).unwrap()).unwrap();
        let err = load(&paths).unwrap_err();
        assert!(err.contains("Vault integrity check failed"), "{err}");

        // A clean copy still verifies.
        std::fs::write(paths.vault(), &original).unwrap();
        assert!(load(&paths).is_ok());
        let _ = std::fs::remove_dir_all(&paths.root);
    }

    #[test]
    fn missing_key_or_damaged_json_is_detected() {
        let paths = temp_paths();
        let mut vault = load(&paths).unwrap();
        vault.accounts.push(sample_record());
        save(&paths, &mut vault).unwrap();

        let key_backup = std::fs::read(paths.vault_key()).unwrap();
        std::fs::remove_file(paths.vault_key()).unwrap();
        assert!(load(&paths).unwrap_err().contains("Vault integrity check failed"));
        std::fs::write(paths.vault_key(), key_backup).unwrap();
        assert!(load(&paths).is_ok());

        std::fs::write(paths.vault(), b"{ not json").unwrap();
        assert!(load(&paths).unwrap_err().contains("Vault integrity check failed"));
        let _ = std::fs::remove_dir_all(&paths.root);
    }
}
