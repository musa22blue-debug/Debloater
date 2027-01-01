// Append-only audit log stored as one JSON object per line in audit.jsonl.
use crate::error::{ApiError, ApiResult};
use serde::{Deserialize, Serialize};
use std::fs::OpenOptions;
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AuditEntry {
    pub ts: String,
    pub actor: String,
    pub event: String,
    pub detail: String,
    pub ok: bool,
}

/// Only lowercase event slugs: a-z 0-9 _ . -
pub fn is_valid_event(event: &str) -> bool {
    let len = event.len();
    (1..=40).contains(&len)
        && event
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_' || b == b'.' || b == b'-')
}

/// Audit detail is free text: replace control characters, collapse newlines and cap at 300 chars.
pub fn clean_detail(detail: &str) -> String {
    let cleaned: String = detail
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.chars().count() > 300 {
        let mut out: String = collapsed.chars().take(299).collect();
        out.push('…');
        out
    } else {
        collapsed
    }
}

pub fn append(path: &Path, lock: &Mutex<()>, actor: &str, event: &str, detail: &str, ok: bool) -> ApiResult<AuditEntry> {
    if !is_valid_event(event) {
        return Err(ApiError::new("VALIDATION", "The audit event name is not valid."));
    }
    let entry = AuditEntry {
        ts: crate::now_iso(),
        actor: clean_detail(actor),
        event: event.to_string(),
        detail: clean_detail(detail),
        ok,
    };
    let _guard = lock.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let line = serde_json::to_string(&entry).map_err(|_| ApiError::new("IO", "Could not write the audit log."))?;
    let mut file = OpenOptions::new().create(true).append(true).open(path)?;
    writeln!(file, "{line}")?;
    Ok(entry)
}

pub fn read_all(path: &Path) -> Vec<AuditEntry> {
    let Ok(file) = std::fs::File::open(path) else {
        return Vec::new();
    };
    let reader = BufReader::new(file);
    let mut out = Vec::new();
    for line in reader.lines().map_while(Result::ok) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Ok(entry) = serde_json::from_str::<AuditEntry>(trimmed) {
            out.push(entry);
        }
    }
    out
}

/// Newest first, filtered by a case-insensitive substring on event/actor/detail.
pub fn list(path: &Path, limit: usize, filter: Option<&str>, newest_first: bool) -> Vec<AuditEntry> {
    let needle = filter.map(|f| f.trim().to_lowercase()).filter(|f| !f.is_empty());
    let mut entries = read_all(path);
    if !newest_first {
        // already oldest first on disk
    } else {
        entries.reverse();
    }
    if let Some(needle) = needle {
        entries.retain(|e| {
            e.event.to_lowercase().contains(&needle)
                || e.actor.to_lowercase().contains(&needle)
                || e.detail.to_lowercase().contains(&needle)
        });
    }
    entries.truncate(limit);
    entries
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn event_names_are_strict() {
        assert!(is_valid_event("auth.login"));
        assert!(is_valid_event("security.run"));
        assert!(is_valid_event("a"));
        assert!(!is_valid_event(""));
        assert!(!is_valid_event("Auth Login"));
        assert!(!is_valid_event("auth login"));
        assert!(!is_valid_event("auth/login"));
        assert!(!is_valid_event(&"a".repeat(41)));
        assert!(is_valid_event(&"a".repeat(40)));
    }

    #[test]
    fn detail_is_sanitized_and_capped() {
        assert_eq!(clean_detail("hello\nworld\t!  "), "hello world !");
        assert_eq!(clean_detail("a\0b"), "a b");
        let long = clean_detail(&"x".repeat(500));
        assert_eq!(long.chars().count(), 300);
        assert!(long.ends_with('…'));
    }

    #[test]
    fn append_and_list_round_trip_newest_first() {
        let dir = std::env::temp_dir().join(format!("cc-audit-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("audit.jsonl");
        let lock = Mutex::new(());
        append(&path, &lock, "maya", "auth.login", "ok", true).unwrap();
        append(&path, &lock, "maya", "update.check", "status=up_to_date", true).unwrap();
        append(&path, &lock, "owner", "security.run", "score=100", false).unwrap();
        let all = list(&path, 100, None, true);
        assert_eq!(all.len(), 3);
        assert_eq!(all[0].event, "security.run");
        assert_eq!(all[2].event, "auth.login");
        let filtered = list(&path, 100, Some("UPDATE"), true);
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].actor, "maya");
        let limited = list(&path, 1, None, true);
        assert_eq!(limited.len(), 1);
        assert_eq!(limited[0].event, "security.run");
        // filter on actor and detail too
        assert_eq!(list(&path, 100, Some("owner"), true).len(), 1);
        assert_eq!(list(&path, 100, Some("status="), true).len(), 1);
        assert!(!is_valid_event("Bad Event"));
        assert!(append(&path, &lock, "x", "Bad Event", "", true).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn missing_file_is_an_empty_log() {
        let path = std::env::temp_dir().join(format!("cc-audit-missing-{}.jsonl", uuid::Uuid::new_v4()));
        assert!(read_all(&path).is_empty());
    }
}
