// App-level preferences stored in prefs.json (not secret, no account data).
use crate::error::ApiResult;
use crate::paths::Paths;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct Prefs {
    /// None means "use the bundled default feed".
    pub feed_url: Option<String>,
    pub channel: String,
    pub auto_check: bool,
    pub skipped_version: Option<String>,
    pub last_check: Option<crate::updates::UpdateCheck>,
    pub last_account: Option<String>,
    pub whats_new_seen: Option<String>,
}

impl Default for Prefs {
    fn default() -> Self {
        Self {
            feed_url: None,
            channel: "stable".into(),
            auto_check: true,
            skipped_version: None,
            last_check: None,
            last_account: None,
            whats_new_seen: None,
        }
    }
}

pub fn load(paths: &Paths) -> Prefs {
    let mut prefs: Prefs = std::fs::read_to_string(paths.prefs())
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default();
    if prefs.channel != "stable" && prefs.channel != "beta" {
        prefs.channel = "stable".into();
    }
    prefs
}

pub fn save(paths: &Paths, prefs: &Prefs) -> ApiResult<()> {
    let json = serde_json::to_string_pretty(prefs)
        .map_err(|_| crate::error::ApiError::new("IO", "Could not prepare the preferences file."))?;
    std::fs::create_dir_all(&paths.root)?;
    let tmp = paths.root.join("prefs.json.tmp");
    std::fs::write(&tmp, json)?;
    std::fs::rename(&tmp, paths.prefs())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_are_sane() {
        let p = Prefs::default();
        assert_eq!(p.channel, "stable");
        assert!(p.auto_check);
        assert_eq!(p.feed_url, None);
        assert_eq!(p.skipped_version, None);
    }

    #[test]
    fn missing_or_damaged_prefs_fall_back_to_defaults_and_unknown_channel_is_reset() {
        let dir = std::env::temp_dir().join(format!("cc-prefs-{}", uuid::Uuid::new_v4()));
        let paths = Paths::new(&dir);
        paths.ensure_dirs().unwrap();
        assert_eq!(load(&paths), Prefs::default());
        std::fs::write(paths.prefs(), b"{ broken").unwrap();
        assert_eq!(load(&paths), Prefs::default());
        std::fs::write(paths.prefs(), br#"{"channel":"nightly","autoCheck":false}"#).unwrap();
        let loaded = load(&paths);
        assert_eq!(loaded.channel, "stable");
        assert!(!loaded.auto_check);
        let mut p = loaded;
        p.auto_check = true;
        p.skipped_version = Some("1.1.0".into());
        save(&paths, &p).unwrap();
        assert_eq!(load(&paths).skipped_version.as_deref(), Some("1.1.0"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
