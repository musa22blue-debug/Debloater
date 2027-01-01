// Filesystem locations for Code Companion's local data.
use std::path::{Path, PathBuf};

pub const APP_FOLDER: &str = "Code Companion";

/// Root data folder: %APPDATA%\Code Companion on Windows, ~/.local/share/... elsewhere.
pub fn default_data_dir() -> PathBuf {
    match dirs::data_dir() {
        Some(base) => base.join(APP_FOLDER),
        None => std::env::temp_dir().join(APP_FOLDER),
    }
}

#[derive(Debug, Clone)]
pub struct Paths {
    pub root: PathBuf,
}

impl Paths {
    pub fn new(root: impl AsRef<Path>) -> Self {
        Self { root: root.as_ref().to_path_buf() }
    }

    pub fn vault(&self) -> PathBuf {
        self.root.join("vault.json")
    }

    pub fn vault_tmp(&self) -> PathBuf {
        self.root.join("vault.json.tmp")
    }

    pub fn vault_key(&self) -> PathBuf {
        self.root.join("vault.key")
    }

    pub fn prefs(&self) -> PathBuf {
        self.root.join("prefs.json")
    }

    pub fn audit(&self) -> PathBuf {
        self.root.join("audit.jsonl")
    }

    pub fn hacklab_report(&self) -> PathBuf {
        self.root.join("hacklab-report.json")
    }

    pub fn backups_dir(&self) -> PathBuf {
        self.root.join("backups")
    }

    pub fn updates_dir(&self) -> PathBuf {
        self.root.join("updates")
    }

    pub fn ensure_dirs(&self) -> std::io::Result<()> {
        std::fs::create_dir_all(&self.root)?;
        std::fs::create_dir_all(self.backups_dir())?;
        std::fs::create_dir_all(self.updates_dir())?;
        Ok(())
    }
}
