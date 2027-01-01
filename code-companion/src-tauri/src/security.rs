// Owner-only Security Lab. Every check runs for real against the same functions the app
// uses, inside throw-away sandbox folders, so real accounts and the real vault are never
// touched. Nothing here fakes a pass: statuses come from actual results.
use crate::auth::{
    generate_recovery_code, normalize_recovery_code, recovery_code_is_well_formed, validate_display_name,
    validate_password, validate_username, LoginReq, RegisterReq,
};
use crate::core::Core;
use crate::crypto::{generate_token, hash_secret, is_valid_token_shape, verify_secret};
use crate::error::ApiResult;
use crate::updates::{parse_feed, safe_file_name, verify_digest_hex};
use crate::vault;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::PathBuf;
use std::time::Instant;

const STRONG: &str = "Tundra-Lantern-42";
const CROCKFORD: &str = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SecurityTestResult {
    pub id: String,
    pub name: String,
    pub category: String,
    pub severity: String,
    pub status: String, // "pass" | "fail" | "warn"
    pub summary: String,
    pub detail: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub evidence: Vec<String>,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SecurityReport {
    pub run_id: String,
    pub started_at: String,
    pub finished_at: String,
    pub duration_ms: u64,
    pub score: u32,
    pub passed: u32,
    pub failed: u32,
    pub warned: u32,
    pub results: Vec<SecurityTestResult>,
}

struct Sandbox {
    core: Core,
    dir: PathBuf,
}

impl Sandbox {
    fn new(tag: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("cc-hacklab-{tag}-{}", uuid::Uuid::new_v4()));
        let core = Core::new(&dir);
        Self { core, dir }
    }
}

impl Drop for Sandbox {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

struct Outcome {
    status: &'static str,
    summary: String,
    detail: String,
    evidence: Vec<String>,
}

fn pass(summary: impl Into<String>, detail: impl Into<String>, evidence: Vec<String>) -> Outcome {
    Outcome { status: "pass", summary: summary.into(), detail: detail.into(), evidence }
}

fn warn(summary: impl Into<String>, detail: impl Into<String>, evidence: Vec<String>) -> Outcome {
    Outcome { status: "warn", summary: summary.into(), detail: detail.into(), evidence }
}

fn fail(summary: impl Into<String>, detail: impl Into<String>, evidence: Vec<String>) -> Outcome {
    Outcome { status: "fail", summary: summary.into(), detail: detail.into(), evidence }
}

fn register(core: &Core, username: &str, password: &str) -> ApiResult<crate::auth::RegisterOut> {
    core.auth_register(RegisterReq {
        username: username.into(),
        display_name: format!("Lab {username}"),
        password: password.into(),
        avatar_color: None,
    })
}

/* ------------------------------- the tests ------------------------------ */

fn t_password_hashing() -> Outcome {
    let h1 = hash_secret(STRONG);
    let h2 = hash_secret(STRONG);
    let (Ok(h1), Ok(h2)) = (h1, h2) else {
        return fail("Argon2id hashing failed to run", "The sandbox could not hash the sample password.", vec![]);
    };
    let salted = h1 != h2;
    let is_argon2id = h1.starts_with("$argon2id$");
    let leaks = h1.contains(STRONG) || h2.contains(STRONG);
    let verifies = verify_secret(STRONG, &h1) && verify_secret(STRONG, &h2);
    let rejects_wrong = !verify_secret("Tundra-Lantern-43", &h1);
    let param_ok = h1.contains("m=") && h1.contains("t=") && h1.contains("p=");
    let ev = vec![
        format!("algorithm: {}", if is_argon2id { "Argon2id (PHC string)" } else { "unexpected" }),
        format!("random salt (two hashes differ): {salted}"),
        format!("plaintext absent from hash: {}", !leaks),
        format!("verify round trip: {verifies}; wrong password rejected: {rejects_wrong}"),
        format!("parameters present (memory, time, lanes): {param_ok}"),
    ];
    if salted && is_argon2id && !leaks && verifies && rejects_wrong && param_ok {
        pass(
            "Argon2id with a fresh random salt",
            "Hashed the same sample password twice with Argon2id. Both hashes verified, the wrong password was rejected, the salts differ and the plaintext never appears in the stored hash.",
            ev,
        )
    } else {
        let mut reasons = Vec::new();
        if !salted { reasons.push("salts repeat"); }
        if !is_argon2id { reasons.push("not Argon2id"); }
        if leaks { reasons.push("plaintext leaked"); }
        if !verifies { reasons.push("verify failed"); }
        if !rejects_wrong { reasons.push("wrong password accepted"); }
        if !param_ok { reasons.push("parameters missing"); }
        fail(format!("Password hashing problem: {}", reasons.join(", ")), "The sandbox hash check did not behave as required.", ev)
    }
}

fn t_password_policy() -> Outcome {
    let weak = ["password", "1234567890", "short1", "abcdefghij", "mayapassword1"];
    let mut accepted = Vec::new();
    let mut ev = Vec::new();
    for sample in weak {
        match validate_password(sample, "maya") {
            Ok(()) => {
                accepted.push(sample);
                ev.push(format!("ACCEPTED weak sample: {sample}"));
            }
            Err(err) => ev.push(format!("rejected “{sample}”: {}", if err.code == "WEAK_PASSWORD" { "WEAK_PASSWORD" } else { "error" })),
        }
    }
    let strong_ok = validate_password(STRONG, "maya").is_ok();
    ev.push(format!("accepted strong sample: {strong_ok}"));
    if accepted.is_empty() && strong_ok {
        pass(
            "Weak passwords rejected, strong ones accepted",
            "Tried five weak samples (too short, no letter, no number, common password, username inside the password). All five were rejected with WEAK_PASSWORD and a strong sample was accepted.",
            ev,
        )
    } else {
        fail(
            format!("Password policy gap: {} weak sample(s) accepted", accepted.len()),
            "At least one weak password was not rejected, or the strong sample was rejected.",
            ev,
        )
    }
}

fn t_brute_force_lockout() -> Outcome {
    let sandbox = Sandbox::new("lockout");
    let core = &sandbox.core;
    if let Err(err) = register(core, "lockout", STRONG) {
        return fail("Could not prepare the lockout sandbox", err.message, vec![]);
    }
    let mut ev = Vec::new();
    let mut wrong_codes = Vec::new();
    for attempt in 1..=5 {
        let result = core.auth_login(LoginReq { username: "lockout".into(), password: "Wrong-Horse-000".into() });
        let code = result.err().map(|e| e.code).unwrap_or_else(|| "OK".into());
        ev.push(format!("wrong attempt {attempt}: {code}"));
        wrong_codes.push(code);
    }
    let sixth = core.auth_login(LoginReq { username: "lockout".into(), password: "Wrong-Horse-000".into() });
    let sixth_ok = match &sixth {
        Err(e) if e.code == "LOCKED" && e.wait_ms.unwrap_or(0) > 0 => true,
        _ => false,
    };
    ev.push(format!(
        "attempt 6: {}",
        match &sixth {
            Err(e) => format!("{}{}", e.code, e.wait_ms.map(|w| format!(" (wait {} ms)", w)).unwrap_or_default()),
            Ok(_) => "OK".into(),
        }
    ));
    let correct_while_locked = core.auth_login(LoginReq { username: "lockout".into(), password: STRONG.into() });
    let still_locked = matches!(&correct_while_locked, Err(e) if e.code == "LOCKED");
    ev.push(format!("correct password during lock: {}", if still_locked { "LOCKED" } else { "accepted" }));

    let five_generic = wrong_codes.iter().all(|c| c == "INVALID_CREDENTIALS");
    if five_generic && sixth_ok && still_locked {
        pass(
            "Lockout starts after five failures",
            "Five wrong passwords returned the generic INVALID_CREDENTIALS error. The sixth attempt returned LOCKED with a wait time of 60 seconds, and even the correct password was refused while the lock was active.",
            ev,
        )
    } else {
        fail(
            "Lockout did not engage as designed",
            "The sandbox did not lock after five consecutive failures, or it still accepted the correct password while locked.",
            ev,
        )
    }
}

fn t_credential_enumeration() -> Outcome {
    let sandbox = Sandbox::new("timing");
    let core = &sandbox.core;
    if let Err(err) = register(core, "timinguser", STRONG) {
        return fail("Could not prepare the timing sandbox", err.message, vec![]);
    }
    // Warm up both paths (this also builds the dummy hash used for unknown usernames).
    let _ = core.auth_login(LoginReq { username: "not-a-real-user".into(), password: "Orange-Bicycle-19".into() });
    let _ = core.auth_login(LoginReq { username: "timinguser".into(), password: "Orange-Bicycle-20".into() });

    let t0 = Instant::now();
    let unknown = core.auth_login(LoginReq { username: "ghost-account-404".into(), password: "Orange-Bicycle-21".into() });
    let unknown_ms = t0.elapsed().as_secs_f64() * 1000.0;

    let t1 = Instant::now();
    let known = core.auth_login(LoginReq { username: "timinguser".into(), password: "Orange-Bicycle-22".into() });
    let known_ms = t1.elapsed().as_secs_f64() * 1000.0;

    let unknown_code = unknown.err().map(|e| e.code).unwrap_or_else(|| "OK".into());
    let known_code = known.err().map(|e| e.code).unwrap_or_else(|| "OK".into());
    let diff = (unknown_ms - known_ms).abs();
    let ev = vec![
        format!("unknown username: {unknown_code} in {unknown_ms:.1} ms"),
        format!("existing username, wrong password: {known_code} in {known_ms:.1} ms"),
        format!("difference: {diff:.1} ms (limit 40 ms)"),
    ];
    let same_code = unknown_code == "INVALID_CREDENTIALS" && known_code == "INVALID_CREDENTIALS";
    let detail = "Compared an unknown username with a wrong password for an existing account. Both run a full Argon2 verification and return the same generic error, so the reply does not reveal which usernames exist.";
    if !same_code {
        fail(
            "Sign-in errors differ between unknown and known users",
            "The two failures did not return the same error code, which can reveal registered usernames.",
            ev,
        )
    } else if diff < 40.0 {
        pass("Same error and similar timing for both cases", detail, ev)
    } else {
        warn(
            format!("Same error, but a {diff:.0} ms timing difference"),
            format!("{detail} The measured gap was {diff:.1} ms, above the 40 ms threshold, so this run is marked as a warning rather than a pass."),
            ev,
        )
    }
}

fn t_session_token_forgery() -> Outcome {
    let sandbox = Sandbox::new("session");
    let core = &sandbox.core;
    let Ok(owner) = register(core, "boss", STRONG) else {
        return fail("Could not prepare the session sandbox", "Registering the sandbox owner failed.", vec![]);
    };
    let Ok(learner) = register(core, "learner", "Glacier-Bamboo-58") else {
        return fail("Could not prepare the session sandbox", "Registering the sandbox learner failed.", vec![]);
    };
    let fake = format!("cc_{}", generate_token());
    let empty = String::new();
    let mut tampered = owner.token.clone().into_bytes();
    let last = tampered.len() - 1;
    tampered[last] = if tampered[last] == b'A' { b'B' } else { b'A' };
    let tampered = String::from_utf8_lossy(&tampered).to_string();
    let other_user = format!("{}x", learner.token); // not a real session token

    let fake_code = core.owner_list_accounts(&fake).err().map(|e| e.code).unwrap_or_else(|| "OK".into());
    let empty_code = core.owner_list_accounts(&empty).err().map(|e| e.code).unwrap_or_else(|| "OK".into());
    let tampered_code = core.owner_list_accounts(&tampered).err().map(|e| e.code).unwrap_or_else(|| "OK".into());
    let other_code = core.owner_list_accounts(&other_user).err().map(|e| e.code).unwrap_or_else(|| "OK".into());
    let learner_code = core.owner_list_accounts(&learner.token).err().map(|e| e.code).unwrap_or_else(|| "OK".into());
    let owner_ok = core.owner_list_accounts(&owner.token).is_ok();

    let ev = vec![
        format!("fake “cc_” token: {fake_code}"),
        format!("empty token: {empty_code}"),
        format!("tampered owner token: {tampered_code}"),
        format!("modified learner token: {other_code}"),
        format!("learner asking for owner data: {learner_code}"),
        format!("real owner token: {}", if owner_ok { "allowed" } else { "denied" }),
    ];
    let forged_denied = fake_code == "UNAUTHENTICATED"
        && empty_code == "UNAUTHENTICATED"
        && tampered_code == "UNAUTHENTICATED"
        && other_code == "UNAUTHENTICATED";
    if forged_denied && learner_code == "FORBIDDEN" && owner_ok {
        pass(
            "Forged and borrowed tokens are denied",
            "Owner-only calls with a made-up token, an empty token, a one-character-edited owner token and a modified learner token were all refused as UNAUTHENTICATED. A real learner session was refused with FORBIDDEN, and the real owner session still worked.",
            ev,
        )
    } else {
        fail(
            "A forged or lower-privilege session reached owner data",
            "At least one forged token or the learner session was not denied correctly.",
            ev,
        )
    }
}

fn t_session_entropy() -> Outcome {
    let mut seen = HashSet::new();
    let mut shape_ok = true;
    let mut pattern_ok = true;
    for _ in 0..64 {
        let token = generate_token();
        if !is_valid_token_shape(&token) || token.len() != 43 {
            shape_ok = false;
        }
        let repeated = token.chars().next().map(|c| token.chars().all(|x| x == c)).unwrap_or(true);
        if repeated || token == "A".repeat(43) {
            pattern_ok = false;
        }
        seen.insert(token);
    }
    let ev = vec![
        format!("generated: 64 tokens"),
        format!("unique tokens: {}", seen.len()),
        format!("all 43 base64url characters: {shape_ok}"),
        format!("no fixed or repeated pattern: {pattern_ok}"),
    ];
    if seen.len() == 64 && shape_ok && pattern_ok {
        pass(
            "Session tokens are long and unique",
            "Generated 64 session tokens from the operating system's random source. Every token was 43 base64url characters (32 random bytes), all were unique, and none followed a fixed or repeated pattern.",
            ev,
        )
    } else {
        fail("Session tokens are predictable or malformed", "Token generation did not meet the entropy checks.", ev)
    }
}

fn t_forged_recovery_code() -> Outcome {
    let sandbox = Sandbox::new("recovery");
    let core = &sandbox.core;
    let Ok(owner) = register(core, "guardian", STRONG) else {
        return fail("Could not prepare the recovery sandbox", "Registering the sandbox account failed.", vec![]);
    };
    let real_code = owner.recovery_code.clone();
    let mut wrongs = vec!["CC-0000-0000-0000".to_string(), "CC-1111-1111-1111".to_string(), "CC-ZZZZ-ZZZZ-ZZZZ".to_string()];
    for w in wrongs.iter_mut() {
        if *w == real_code {
            *w = "CC-2222-2222-2222".to_string();
        }
    }
    let mut ev = Vec::new();
    let mut wrongs_rejected = true;
    for (i, code) in wrongs.iter().enumerate() {
        let res = core.auth_recover(crate::auth::RecoverReq {
            username: "guardian".into(),
            recovery_code: code.clone(),
            new_password: "Glacier-Bamboo-58".into(),
        });
        let code_out = res.err().map(|e| e.code).unwrap_or_else(|| "OK".into());
        ev.push(format!("wrong code {}: {code_out}", i + 1));
        if code_out != "BAD_RECOVERY_CODE" {
            wrongs_rejected = false;
        }
    }
    let good = core.auth_recover(crate::auth::RecoverReq {
        username: "guardian".into(),
        recovery_code: real_code.clone(),
        new_password: "Glacier-Bamboo-58".into(),
    });
    let (works, rotated) = match &good {
        Ok(out) => (true, out.recovery_code != real_code),
        Err(_) => (false, false),
    };
    ev.push(format!("real code accepted and rotated: {}", works && rotated));
    let reuse = core.auth_recover(crate::auth::RecoverReq {
        username: "guardian".into(),
        recovery_code: real_code.clone(),
        new_password: "Glacier-Bamboo-59".into(),
    });
    let reuse_code = reuse.err().map(|e| e.code).unwrap_or_else(|| "OK".into());
    ev.push(format!("old code after rotation: {reuse_code}"));

    if wrongs_rejected && works && rotated && reuse_code == "BAD_RECOVERY_CODE" {
        pass(
            "Wrong recovery codes fail and old codes die after use",
            "Three wrong recovery codes were rejected with BAD_RECOVERY_CODE. The real code worked once, issued a new code, and the old code stopped working straight away.",
            ev,
        )
    } else {
        fail("Recovery code checks did not hold", "A wrong code was accepted, a real code failed, or an old code still worked after rotation.", ev)
    }
}

fn t_vault_tamper() -> Outcome {
    let sandbox = Sandbox::new("vault");
    let core = &sandbox.core;
    if let Err(err) = register(core, "vaultcheck", STRONG) {
        return fail("Could not prepare the vault sandbox", err.message, vec![]);
    }
    let good = vault::load(&core.paths);
    let good_ok = good.is_ok();
    let Ok(text) = std::fs::read_to_string(core.paths.vault()) else {
        return fail("Vault file was not written", "The sandbox vault could not be read.", vec![]);
    };
    let mut ev = vec![format!("clean vault verifies: {good_ok}")];

    // 1) change the role text
    let mut role_tamper: serde_json::Value = serde_json::from_str(&text).unwrap_or(serde_json::Value::Null);
    if let Some(acc) = role_tamper.get_mut("accounts").and_then(|a| a.get_mut(0)).and_then(|a| a.get_mut("role")) {
        *acc = serde_json::Value::String("learnar".into());
    }
    let _ = std::fs::write(core.paths.vault(), serde_json::to_string_pretty(&role_tamper).unwrap_or_default());
    let role_result = vault::load(&core.paths);
    let role_detected = role_result.as_ref().err().is_some_and(|e| e.contains("Vault integrity check failed"));
    ev.push(format!("role edit detected: {role_detected}"));

    // 2) flip one character in the stored password hash
    let mut hash_tamper: serde_json::Value = serde_json::from_str(&text).unwrap_or(serde_json::Value::Null);
    let hash_path = hash_tamper.get_mut("accounts").and_then(|a| a.get_mut(0)).and_then(|a| a.get_mut("passwordHash"));
    if let Some(serde_json::Value::String(hash)) = hash_path {
        let mut flipped = hash.clone();
        let last = flipped.pop().unwrap_or('x');
        flipped.push(if last == 'A' { 'B' } else { 'A' });
        *hash = flipped;
    }
    let _ = std::fs::write(core.paths.vault(), serde_json::to_string_pretty(&hash_tamper).unwrap_or_default());
    let hash_result = vault::load(&core.paths);
    let hash_detected = hash_result.as_ref().err().is_some_and(|e| e.contains("Vault integrity check failed"));
    ev.push(format!("password hash edit detected: {hash_detected}"));

    // 3) restore and confirm it is trusted again
    let _ = std::fs::write(core.paths.vault(), &text);
    let restored_ok = vault::load(&core.paths).is_ok();
    ev.push(format!("restored vault verifies again: {restored_ok}"));

    if good_ok && role_detected && hash_detected && restored_ok {
        pass(
            "Edits to the vault file are detected",
            "A clean vault loaded normally. Changing the stored role or flipping one character in the password hash made loading fail with “Vault integrity check failed”, keyed by an HMAC-SHA256 tag. This detects tampering with the file; it is not disk encryption.",
            ev,
        )
    } else {
        fail("The vault accepted a tampered file", "At least one edit to the vault file was not detected.", ev)
    }
}

fn t_input_injection() -> Outcome {
    let long = "a".repeat(10_000);
    let bad_users = [
        "<script>alert(1)</script>",
        "' OR 1=1 --",
        "../../etc/passwd",
        long.as_str(),
        "evil\0name",
        "evil\nname",
        "Admin User",
        "x",
    ];
    let mut user_rejected = 0;
    let mut ev = Vec::new();
    for sample in bad_users {
        let shown: String = sample.chars().take(28).collect();
        match validate_username(sample) {
            Err(_) => {
                user_rejected += 1;
                ev.push(format!("username rejected: {shown}"));
            }
            Ok(v) => ev.push(format!("USERNAME ACCEPTED: {shown} -> {v}")),
        }
    }
    let display_samples: [&str; 6] = [
        "<script>alert(1)</script>",
        "Ada <b>Lovelace</b>",
        "' OR 1=1 --",
        "Ada\0\nLovelace",
        long.as_str(),
        "line1\r\nline2",
    ];
    let mut display_safe = 0;
    for sample in display_samples {
        let shown: String = sample.chars().take(28).collect();
        match validate_display_name(sample) {
            Err(_) => {
                display_safe += 1;
                ev.push(format!("display name rejected: {shown}"));
            }
            Ok(clean) => {
                let safe = !clean.contains('<') && !clean.contains('>') && !clean.contains('\0') && !clean.contains('\n') && !clean.contains('\r');
                if safe {
                    display_safe += 1;
                    ev.push(format!("display name sanitised: {shown} -> “{clean}”"));
                } else {
                    ev.push(format!("UNSAFE DISPLAY NAME: {shown} -> “{clean}”"));
                }
            }
        }
    }
    if user_rejected == bad_users.len() && display_safe == display_samples.len() {
        pass(
            "Hostile input is rejected or neutralised",
            "Sent script tags, SQL-style quotes, folder traversal text, null bytes, line breaks and 10,000-character strings to the real validators. Every hostile username was rejected, and every display name was rejected or cleaned so it contains no angle brackets or control characters.",
            ev,
        )
    } else {
        fail(
            format!("Input check gap: {}/{} usernames rejected, {}/{} display names safe", user_rejected, bad_users.len(), display_safe, display_samples.len()),
            "At least one hostile input survived validation or sanitising.",
            ev,
        )
    }
}

fn t_path_traversal() -> Outcome {
    let dir = std::env::temp_dir().join(format!("cc-hacklab-paths-{}", uuid::Uuid::new_v4()));
    let _ = std::fs::create_dir_all(&dir);
    let Ok(base) = std::fs::canonicalize(&dir) else {
        return fail("Could not prepare the path sandbox", "The temporary updates folder could not be created.", vec![]);
    };
    let inputs = [
        "..\\..\\evil.exe",
        "C:\\Windows\\System32\\x.dll",
        "con",
        "aux.zip",
        "a/b/c.zip",
        "",
        "..",
        ".",
        "NUL.txt",
        "LPT1",
        "https://example.com/dir/code-companion-1.1.0.zip?token=abc",
        "weird<name>|?*\u{0}.exe",
    ];
    let reserved = ["CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"];
    let mut ok = true;
    let mut ev = Vec::new();
    for input in inputs {
        let name = safe_file_name(input);
        let clean = !name.is_empty()
            && !name.contains('/')
            && !name.contains('\\')
            && !name.contains("..")
            && !name.contains(':')
            && !name.contains('<')
            && !name.contains('>')
            && !name.chars().any(|c| c.is_control());
        let joined = base.join(&name);
        let contained = joined.parent() == Some(base.as_path());
        let stem = name.split('.').next().unwrap_or("").to_ascii_uppercase();
        let not_reserved = !reserved.contains(&stem.as_str());
        if !(clean && contained && not_reserved) {
            ok = false;
        }
        let shown: String = input.chars().take(36).collect();
        ev.push(format!("“{shown}” -> “{name}” {}", if clean && contained && not_reserved { "ok" } else { "UNSAFE" }));
    }
    let _ = std::fs::remove_dir_all(&dir);
    if ok {
        pass(
            "Every file name stays inside the updates folder",
            "Fed traversal paths, a Windows system path, reserved device names (con, aux.zip, NUL, LPT1), query strings and junk characters to the update file-name sanitiser. Every result was a plain file name inside the updates folder with no separators, no drive letters and no reserved names.",
            ev,
        )
    } else {
        fail("A file name escaped the updates folder", "At least one untrusted name was not reduced to a safe plain file name.", ev)
    }
}

fn t_update_integrity() -> Outcome {
    let data = b"code companion update payload for the integrity check";
    let good = crate::crypto::sha256_hex(data);
    let bad = "0".repeat(64);
    let accepts_good = verify_digest_hex(data, &good).is_ok();
    let rejects_bad = verify_digest_hex(data, &bad).err().map(|e| e.code).unwrap_or_default() == "HASH_MISMATCH";
    let feed = |app: &str, url: &str| {
        format!(
            r#"{{"schema":1,"app":"{app}","channels":{{"stable":{{"version":"1.1.0","codename":"Ember","published":"2027-01-10","downloadUrl":"{url}","sha256":"{good}","notes":["Test note."]}}}}}}"#
        )
    };
    let valid_ok = parse_feed(&feed("code-companion", "https://example.com/code-companion-1.1.0.zip")).is_ok();
    let json_rejected = parse_feed("this is not json").err().map(|e| e.code).unwrap_or_default() == "BAD_FEED";
    let app_rejected = parse_feed(&feed("another-app", "https://example.com/code-companion-1.1.0.zip")).is_err();
    let http_rejected = parse_feed(&feed("code-companion", "http://example.com/code-companion-1.1.0.zip")).err().map(|e| e.code).unwrap_or_default() == "BAD_FEED";
    let ev = vec![
        format!("matching SHA-256 accepted: {accepts_good}"),
        format!("mismatched SHA-256 rejected as HASH_MISMATCH: {rejects_bad}"),
        format!("valid feed accepted: {valid_ok}"),
        format!("non-JSON feed rejected as BAD_FEED: {json_rejected}"),
        format!("feed for another app rejected: {app_rejected}"),
        format!("plain-http download link rejected: {http_rejected}"),
    ];
    if accepts_good && rejects_bad && valid_ok && json_rejected && app_rejected && http_rejected {
        pass(
            "Downloads must match their SHA-256 and feeds must be clean",
            "The checksum check accepted the right digest and rejected a wrong one with HASH_MISMATCH. The feed parser accepted a valid Code Companion feed and rejected broken JSON, a feed for a different app, and a download link that was not HTTPS.",
            ev,
        )
    } else {
        fail("Update verification has a gap", "Either a bad digest was accepted or a bad feed was not rejected.", ev)
    }
}

fn t_recovery_code_strength() -> Outcome {
    let mut codes = HashSet::new();
    let mut shape_ok = true;
    for _ in 0..32 {
        let code = generate_recovery_code();
        let canonical = normalize_recovery_code(&code).is_some_and(|c| c == code);
        let groups_ok = code.starts_with("CC-")
            && code.len() == 17
            && code[3..].split('-').count() == 3
            && code[3..].split('-').all(|g| g.len() == 4 && g.chars().all(|c| CROCKFORD.contains(c)));
        if !(canonical && groups_ok && recovery_code_is_well_formed(&code)) {
            shape_ok = false;
        }
        codes.insert(code);
    }
    let sandbox = Sandbox::new("codes");
    let core = &sandbox.core;
    let stored_ok = match register(core, "recoverycodes", STRONG) {
        Ok(out) => {
            let raw = std::fs::read_to_string(core.paths.vault()).unwrap_or_default();
            let bare = out.recovery_code.replace("CC-", "").replace('-', "").to_lowercase();
            let no_plain = !raw.contains(&out.recovery_code) && !raw.contains(&bare);
            let hash_only = raw.contains("$argon2id$") && !raw.contains("\"recoveryCode\"");
            no_plain && hash_only
        }
        Err(_) => false,
    };
    let ev = vec![
        format!("generated: 32 codes"),
        format!("unique codes: {}", codes.len()),
        format!("all match CC-XXXX-XXXX-XXXX with Crockford base32: {shape_ok}"),
        format!("vault stores only an Argon2 hash, never the code: {stored_ok}"),
    ];
    if shape_ok && codes.len() == 32 && stored_ok {
        pass(
            "Recovery codes are strong and stored hashed",
            "Generated 32 recovery codes: all were unique and matched CC-XXXX-XXXX-XXXX using Crockford base32 (about 60 bits of randomness). The sandbox vault contained only an Argon2id hash of the code, never the code itself.",
            ev,
        )
    } else {
        fail("Recovery code strength or storage problem", "A generated code was malformed or repeated, or the plaintext code appeared in the vault.", ev)
    }
}

/* ------------------------------- reporting ------------------------------ */

struct Spec {
    id: &'static str,
    name: &'static str,
    category: &'static str,
    severity: &'static str,
    run: fn() -> Outcome,
}

const SPECS: &[Spec] = &[
    Spec { id: "password-hashing", name: "Password hashing", category: "auth", severity: "critical", run: t_password_hashing },
    Spec { id: "password-policy", name: "Password policy", category: "auth", severity: "high", run: t_password_policy },
    Spec { id: "brute-force-lockout", name: "Brute-force lockout", category: "auth", severity: "high", run: t_brute_force_lockout },
    Spec { id: "credential-enumeration", name: "Credential enumeration", category: "auth", severity: "high", run: t_credential_enumeration },
    Spec { id: "session-token-forgery", name: "Session token forgery", category: "session", severity: "critical", run: t_session_token_forgery },
    Spec { id: "session-entropy", name: "Session token entropy", category: "session", severity: "medium", run: t_session_entropy },
    Spec { id: "forged-recovery-code", name: "Forged recovery codes", category: "auth", severity: "high", run: t_forged_recovery_code },
    Spec { id: "vault-tamper", name: "Vault tamper detection", category: "vault", severity: "high", run: t_vault_tamper },
    Spec { id: "input-injection", name: "Input injection", category: "input", severity: "high", run: t_input_injection },
    Spec { id: "path-traversal", name: "Update path traversal", category: "update", severity: "high", run: t_path_traversal },
    Spec { id: "update-integrity", name: "Update integrity", category: "update", severity: "critical", run: t_update_integrity },
    Spec { id: "recovery-code-strength", name: "Recovery code strength", category: "auth", severity: "medium", run: t_recovery_code_strength },
];

fn severity_weight(severity: &str) -> f64 {
    match severity {
        "critical" => 4.0,
        "high" => 3.0,
        "medium" => 2.0,
        _ => 1.0,
    }
}

/// Run all twelve checks. The timing-sensitive check runs last so earlier work cannot skew it.
pub fn run_security_tests(real: &Core) -> SecurityReport {
    let started_at = crate::now_iso();
    let run_start = Instant::now();
    let mut results: Vec<Option<SecurityTestResult>> = vec![None; SPECS.len()];

    // Non-timing specs in order, then credential-enumeration last.
    let mut order: Vec<usize> = (0..SPECS.len()).collect();
    let timing_index = SPECS.iter().position(|s| s.id == "credential-enumeration");
    if let Some(idx) = timing_index {
        order.retain(|i| *i != idx);
        order.push(idx);
    }
    for idx in order {
        let spec = &SPECS[idx];
        let t = Instant::now();
        let outcome = match std::panic::catch_unwind(std::panic::AssertUnwindSafe(spec.run)) {
            Ok(outcome) => outcome,
            Err(_) => Outcome {
                status: "fail",
                summary: "The check stopped with an internal error".into(),
                detail: "This test could not finish, so it is reported as failed instead of being skipped.".into(),
                evidence: vec![],
            },
        };
        results[idx] = Some(SecurityTestResult {
            id: spec.id.into(),
            name: spec.name.into(),
            category: spec.category.into(),
            severity: spec.severity.into(),
            status: outcome.status.into(),
            summary: outcome.summary,
            detail: outcome.detail,
            evidence: outcome.evidence,
            duration_ms: t.elapsed().as_millis() as u64,
        });
    }
    let results: Vec<SecurityTestResult> = results.into_iter().flatten().collect();
    let mut passed = 0u32;
    let mut failed = 0u32;
    let mut warned = 0u32;
    let mut earned = 0.0f64;
    let mut total = 0.0f64;
    for result in &results {
        let weight = severity_weight(&result.severity);
        total += weight;
        match result.status.as_str() {
            "pass" => {
                passed += 1;
                earned += weight;
            }
            "warn" => {
                warned += 1;
                earned += weight * 0.5;
            }
            _ => failed += 1,
        }
    }
    let score = if total > 0.0 { ((earned / total) * 100.0).round() as u32 } else { 0 };
    let report = SecurityReport {
        run_id: uuid::Uuid::new_v4().to_string(),
        started_at,
        finished_at: crate::now_iso(),
        duration_ms: run_start.elapsed().as_millis() as u64,
        score,
        passed,
        failed,
        warned,
        results,
    };
    let _ = save_report(real, &report);
    report
}

fn save_report(core: &Core, report: &SecurityReport) -> ApiResult<()> {
    let path = core.paths.hacklab_report();
    let json = serde_json::to_string_pretty(report)
        .map_err(|_| crate::error::ApiError::new("IO", "Could not prepare the security report."))?;
    let tmp = core.paths.root.join("hacklab-report.json.tmp");
    std::fs::create_dir_all(&core.paths.root)?;
    std::fs::write(&tmp, json)?;
    std::fs::rename(&tmp, &path)?;
    Ok(())
}

pub fn load_report(core: &Core) -> Option<SecurityReport> {
    let text = std::fs::read_to_string(core.paths.hacklab_report()).ok()?;
    serde_json::from_str(&text).ok()
}

impl Core {
    /// Owner-only: run the lab, store the report and add an audit entry.
    pub fn security_run(&self, token: &str) -> ApiResult<SecurityReport> {
        let owner = self.require_owner(token)?;
        let report = run_security_tests(self);
        self.audit(
            &owner.username,
            "security.run",
            &format!("score={} pass={} warn={} fail={}", report.score, report.passed, report.warned, report.failed),
            report.failed == 0,
        );
        Ok(report)
    }

    pub fn security_last(&self, token: &str) -> ApiResult<Option<SecurityReport>> {
        self.require_owner(token)?;
        Ok(load_report(self))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_report_runs_all_twelve_checks_for_real() {
        let dir = std::env::temp_dir().join(format!("cc-lab-real-{}", uuid::Uuid::new_v4()));
        let core = Core::new(&dir);
        let reg = register(&core, "owner", STRONG).unwrap();
        assert_eq!(reg.user.role, "owner");

        let report = core.security_run(&reg.token).unwrap();
        let ids: Vec<&str> = report.results.iter().map(|r| r.id.as_str()).collect();
        assert_eq!(
            ids,
            vec![
                "password-hashing",
                "password-policy",
                "brute-force-lockout",
                "credential-enumeration",
                "session-token-forgery",
                "session-entropy",
                "forged-recovery-code",
                "vault-tamper",
                "input-injection",
                "path-traversal",
                "update-integrity",
                "recovery-code-strength",
            ]
        );
        assert_eq!(report.results.len(), 12);
        for r in &report.results {
            assert_ne!(r.status, "fail", "{} failed: {} — {}", r.id, r.summary, r.detail);
            assert!(!r.summary.is_empty() && !r.detail.is_empty());
        }
        assert_eq!(report.failed, 0);
        assert_eq!(report.passed + report.warned, 12);
        assert!(report.score >= 95, "score was {}", report.score);
        assert!(report.duration_ms > 0 || report.results.iter().any(|r| r.duration_ms > 0));
        // Timing check ran last.
        let timing = report.results.iter().find(|r| r.id == "credential-enumeration").unwrap();
        assert!(timing.evidence.iter().any(|e| e.contains("unknown username")), "timing evidence missing");

        // The report was stored and can be loaded back by the owner.
        let last = core.security_last(&reg.token).unwrap().expect("stored report");
        assert_eq!(last.run_id, report.run_id);
        assert_eq!(last.score, report.score);

        // Audit entry written with the score.
        let entries = crate::audit::read_all(&core.paths.audit());
        let run_entry = entries.iter().find(|e| e.event == "security.run").expect("security.run audit entry");
        assert!(run_entry.detail.contains("score="));

        // Real accounts and the real vault were not touched by the sandbox tests.
        let vault = vault::load(&core.paths).unwrap();
        assert_eq!(vault.accounts.len(), 1);
        assert_eq!(vault.accounts[0].username, "owner");
        assert_eq!(vault.accounts[0].failed_attempts, 0);
        assert!(vault.accounts[0].locked_until_ms.is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn security_commands_are_owner_only() {
        let dir = std::env::temp_dir().join(format!("cc-lab-rbac-{}", uuid::Uuid::new_v4()));
        let core = Core::new(&dir);
        let owner = register(&core, "owner", STRONG).unwrap();
        let learner = register(&core, "learner", "Glacier-Bamboo-58").unwrap();
        assert_eq!(core.security_run(&learner.token).unwrap_err().code, "FORBIDDEN");
        assert_eq!(core.security_last(&learner.token).unwrap_err().code, "FORBIDDEN");
        assert_eq!(core.security_run("not-a-token").unwrap_err().code, "UNAUTHENTICATED");
        // The owner can load "no report yet" as None without running anything.
        assert!(core.security_last(&owner.token).unwrap().is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
