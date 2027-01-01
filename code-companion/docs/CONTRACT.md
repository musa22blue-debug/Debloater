# Code Companion — backend ⇄ frontend contract (v2.9.0 "Jasper")

This file is the frozen contract between the Rust shell (`src-tauri/`) and the UI (`js/`, `assets/`).
Both sides must follow it exactly. If a change is needed, update this file and tell the others.

## Product

- Name: **Code Companion** — a local-first desktop learning studio (Python + Godot), playground,
  arcade, revision, Refine AI, with local accounts, onboarding, an auto-updater and an owner-only
  Security Lab. Nothing about chess exists in the product.
- Version: `2.9.0`, codename `Jasper`, channel `stable`, platform `windows-x64`.
- Stack: Rust + Tauri 2 (global Tauri API enabled, `withGlobalTauri: true`, plain ES modules in the
  webview, no bundler, no npm packages).

## Build environment (important)

- Toolchain: `stable-x86_64-pc-windows-gnu`. Cargo works only when mingw binutils are on PATH:
  `export PATH="/c/Users/chowd/.mingw64/mingw64/bin:$PATH"`.
- Build: `PATH="/c/Users/chowd/.mingw64/mingw64/bin:$PATH" cargo build --release --manifest-path src-tauri/Cargo.toml`
- Tauri loads `frontendDist: "../dist"`. `scripts/build-app.mjs` (repo root) copies `index.html`,
  `assets/`, `js/` into `dist/`.
- Icons live in `src-tauri/icons/` (`icon.ico`, `32x32.png`, `128x128.png`, `128x128@2x.png`);
  `tauri-build` needs `icons/icon.ico` to exist for the Windows resource.

## Tauri configuration

- `productName`: `Code Companion`, `identifier`: `com.codecompanion.app`, `version`: `2.9.0`.
- Window label `main`: title `Code Companion`, `width: 1380`, `height: 900`, `minWidth: 1040`,
  `minHeight: 700`, `center: true`, `decorations: false`, `resizable: true`, `visible: true`.
- `app.withGlobalTauri: true`, `app.security.csp` = the CSP string in §7.
- `bundle.active: true`, targets `nsis`, `bundle.icon`: the four icon files above.
- Capabilities (`src-tauri/capabilities/default.json`, windows `["main"]`):
  `core:default`, `core:window:allow-start-dragging`, `core:window:allow-minimize`,
  `core:window:allow-toggle-maximize`, `core:window:allow-maximize`, `core:window:allow-unmaximize`,
  `core:window:allow-close`, `core:window:allow-is-maximized`, `core:window:allow-set-title`,
  `core:event:default`. (Custom `#[tauri::command]`s do not need ACL entries.)

## Calling convention (frontend ⇄ Rust)

- Frontend: raw Tauri call is `invoke("command_name", { req: { ... } })`. Through `js/cc/bridge.js`
  call `invoke("command_name", { ... })` (or `invoke("command_name")` for commands without `req`);
  the bridge adds the `req` wrapper. Never pass `{ req: ... }` to the bridge — that double-wraps it.
- **Every command takes at most one argument named `req`.** Request and response structs use
  `#[serde(rename_all = "camelCase")]`, so JSON keys are camelCase on both sides.
- Every command returns `Result<T, ApiError>`; success → `T`; failure → promise rejection with
  `{ code: string, message: string, waitMs?: number }`.
- Error codes (use these exact strings): `VALIDATION`, `INVALID_CREDENTIALS`, `LOCKED` (+ `waitMs`),
  `USER_EXISTS`, `NOT_FOUND`, `FORBIDDEN`, `UNAUTHENTICATED`, `WEAK_PASSWORD`, `BAD_RECOVERY_CODE`,
  `NETWORK`, `BAD_FEED`, `HASH_MISMATCH`, `TOO_LARGE`, `UNSAFE_PATH`, `IO`, `NO_DESKTOP`.
- Sessions live in memory only. Restarting the app signs everyone out. Session tokens are 32 random
  bytes, base64url (no padding). Sessions expire after 12 hours idle.

## Accounts (local, on this PC)

Data folder: `dirs::data_dir()/Code Companion` (Windows: `%APPDATA%\Code Companion`).
Files: `vault.json` (accounts, password/recovery hashes, lockout state, integrity MAC), `prefs.json`
(app-level prefs: update feed URL, channel, auto-check, skipped version, last check, last account),
`audit.jsonl` (one JSON object per line), `hacklab-report.json` (last security report),
`backups/`, `updates/`.

Password hashing: **Argon2id** (crate `argon2`, default params or stronger, 16-byte random salt,
PHC string stored). Never store or log plaintext passwords.

Validators:
- username: 3–24 chars, `^[a-z0-9][a-z0-9_.-]{2,23}$` (stored lowercase).
- display name: trimmed, 1–40 chars, control chars removed; UI always escapes.
- password: 10–128 chars; must contain a letter and a number; must not be in a built-in list of
  ~40 very common passwords (password, password1, 1234567890, qwertyuiop, iloveyou, admin123, …)
  and must not contain the username (case-insensitive).
- role: `"owner"` | `"learner"`. First registered account is `owner`. At least one owner always
  exists; the last owner cannot be demoted or deleted. Owners cannot delete themselves.
- Avatar colour: one of `"violet"|"teal"|"amber"|"rose"|"sky"|"lime"|"ink"` (default by account
  order or `"violet"` for the owner).

Lockout (per account, in memory + persisted `lockedUntil`): after 5 consecutive failed sign-ins,
lock for 60 s; each further failure after a lock doubles the wait up to 15 min. A successful
sign-in clears `failedAttempts`. Unknown usernames always fail with `INVALID_CREDENTIALS` and run a
dummy Argon2 verify so timing stays similar. Generic message: "That username and password do not
match."

Recovery code: `CC-XXXX-XXXX-XXXX` using Crockford base32 (alphabet `0123456789ABCDEFGHJKMNPQRSTVWXYZ`,
no `I L O U`), 12 random symbols (~60 bits). Stored only as an Argon2id hash. Shown once. Redeeming
it with `auth_recover` sets a new password, issues a **new** recovery code and clears the lockout.
Recovery works even while a lockout is active (the code is the proof); a wrong recovery code
still counts as a failed attempt and returns `BAD_RECOVERY_CODE`.

### Public account shape

```ts
AccountPublic = {
  id: string;             // uuid v4
  username: string;
  displayName: string;
  role: "owner" | "learner";
  avatarColor: string;
  createdAt: string;      // ISO-8601 UTC
  lockRemainingMs?: number; // only present when currently locked out
}
AccountAdmin = AccountPublic & { lastLoginAt: string | null }
Session = { token: string; user: AccountPublic }
```

### Commands — no session needed

| Command | `req` | Returns |
|---|---|---|
| `app_info` | — | `{ name, version, codename, identifier, platform: "windows-x64", arch, dataDir, tauriVersion, profile: "debug" \| "release", launchedAt: ISO }` |
| `auth_status` | — | `{ hasAccounts: boolean, accounts: AccountPublic[] }` (never includes hashes) |
| `auth_register` | `{ username, displayName, password, avatarColor? }` | `Session & { recoveryCode: string, user: AccountPublic }` |
| `auth_login` | `{ username, password }` | `Session` |
| `auth_recover` | `{ username, recoveryCode, newPassword }` | `Session & { recoveryCode: string }` |
| `auth_logout` | `{ token }` | `{}` (always succeeds, even for unknown tokens) |
| `session_user` | `{ token }` | `AccountPublic` |

### Commands — signed in (`req.token`)

| Command | `req` | Returns |
|---|---|---|
| `account_update` | `{ token, displayName?, avatarColor? }` | `AccountPublic` |
| `account_change_password` | `{ token, currentPassword, newPassword }` | `{ recoveryCode: string }` — rotates the recovery code and kills every other session of that account |
| `audit_log` | `{ token, event, detail, ok }` | `{}` — `event` must match `^[a-z0-9_.-]{1,40}$`, `detail` ≤ 300 chars (truncate), appended to `audit.jsonl` |
| `open_external` | `{ url }` | `{}` — only `http:`/`https:`; opens the default browser (`cmd /C start "" "<url>"`, no shell interpolation of the URL) |

### Commands — owner only (`req.token`, role must be `owner`; otherwise `FORBIDDEN`)

| Command | `req` | Returns |
|---|---|---|
| `owner_list_accounts` | `{ token }` | `AccountAdmin[]` |
| `owner_create_account` | `{ token, username, displayName, password, role, avatarColor? }` | `{ user: AccountPublic, recoveryCode: string }` |
| `owner_set_role` | `{ token, userId, role }` | `AccountAdmin` (refuse demoting the last owner → `VALIDATION`) |
| `owner_reset_password` | `{ token, userId, newPassword }` | `{ recoveryCode: string }` (kills that account's sessions, clears lockout) |
| `owner_delete_account` | `{ token, userId }` | `{}` (never self, never last owner) |
| `audit_list` | `{ token, limit?, filter? }` | `AuditEntry[]`, newest first — `{ ts: ISO, actor: string, event: string, detail: string, ok: boolean }`; `limit` default 100, max 500; `filter` optional case-insensitive substring on event/actor/detail |
| `owner_data_summary` | `{ token }` | `{ accounts, owners, learners, auditEntries, vaultBytes, dataDir, backups: [{ name, sizeBytes, createdAt }], updateCacheBytes }` |
| `owner_backup_create` | `{ token }` | `{ path, sizeBytes, createdAt }` (copies `vault.json` to `backups/vault-YYYYMMDD-HHMMSS.json`, keeps newest 10) |
| `open_data_dir` | `{ token }` | `{}` (opens the data folder in Explorer) |

Audit events to record automatically: `auth.register`, `auth.login`, `auth.login_failed`,
`auth.locked`, `auth.logout`, `auth.recover`, `account.update`, `account.password_changed`,
`owner.create_account`, `owner.role_changed`, `owner.password_reset`, `owner.account_deleted`,
`vault.backup`, `update.check`, `update.prefs`, `update.download`, `update.install`,
`security.run`, `app.launch`. The frontend also logs Refine AI licence events through
`audit_log`: `licence.agree`, `licence.unlock`, `licence.renew`, `licence.support`. Their
detail names the account (display name, handle, role) and at most the last four
characters of a key; a full key is never written. Never log passwords, tokens or
recovery codes.

Refine AI licence data is frontend-owned and stored on this PC per account:
`code-companion.licence.v1.<accountId>` (key record), `code-companion.licence.grants.v1`
(one-time owner approval to skip the cooldown) and `code-companion.licence.support.v1`
(support inbox shown in Admin → Support). "Erase all data" removes every
`code-companion.licence.` key, and deleting an account removes its licence record,
approval and support messages. The storage key names and the grant validator
(`normalizeGrant`, `normalizeGrants`) live in `js/cc/licence-core.js`.

## Startup system check (frontend-owned, local only)

- `scripts/build-integrity.mjs` (called by `scripts/build-app.mjs` before it copies to
  `dist/`) writes `js/cc/build-integrity.js`, a manifest of SHA-256 hashes for 14 core
  frontend scripts: `js/app.js`, `js/refine.js`, `js/refine6/studio.js`,
  `js/licence.js`, `js/views/licence.js`, `js/views/system-check.js`, `js/views/admin.js`,
  `js/views/admin-tests.js`, `js/views/detected.js`, `js/cc/gate-core.js`,
  `js/cc/licence-core.js`, `js/cc/startup.js`, `js/cc/startup-core.js` and
  `js/cc/piracy-core.js`.
- On every launch `js/cc/startup.js` runs five checks and paints them on the loading
  screen: app files, desktop shell (`app_info`: name, identifier, version and codename
  must match; a preview debug hook inside the real shell fails through
  `evaluateShellContext`), licence data (`auditLicenceStore` over the three storage
  keys), local vault (`auth_status`) and this PC (platform, architecture, logical cores,
  memory from `navigator`). No network call is made.
- **App-script hashes come from the shell in the desktop app.** Inside Tauri on Windows,
  `index.html` is embedded in a parsed, re-serialised form (and WebView2 returns the
  same normalised document when a page fetches it), so its bytes can never equal the
  file on disk. `index.html` is therefore not in the manifest. The desktop frontend
  calls `startup_hashes` — `req: { paths: string[] }` (at most 64 paths) → `[{ path,
  sha256, bytes }]` — which hashes the embedded frontend assets with
  `app.asset_resolver().get(path)` in Rust. `clean_asset_path` accepts only plain
  relative paths (1–160 chars, no leading `/`, no `\`, `:` or NUL, and no empty, `.` or
  `..` segment); unknown or unsafe paths are skipped. It returns a plain array, not
  `Result`. In a browser tab or the marked preview the check reads files with `fetch`
  and WebCrypto SHA-256 instead. If the shell command fails, the scripts fall back to
  `fetch`, and any HTML file listed in a manifest is reported unreadable inside the
  shell (a warning), never as a false mismatch. `collectActualHashes(files, { inShell,
  fromShell, fetchHash, canHash })` in `js/cc/startup-core.js` applies this rule per
  file and is unit-tested; `expectedShell()` in the same file returns the shell identity
  (name, identifier `com.codecompanion.app`, version, codename) used by the startup check
  and by the piracy tests.
- A missing or empty manifest, a readable file with a different hash, or a mismatched
  shell fails the check; unreadable files or missing WebCrypto only warn. The failure
  detail names up to two mismatched files, e.g. "1 of 14 app files differ from the build
  manifest (js/app.js)" or "3 of 14 app files differ from the build manifest (a, b and 1
  more)". `startupTamperReason()` (used by `js/licence.js`) then keeps Refine AI locked
  and the key window shows the reason. `startupReport()` / `window.__ccStartupReport`
  keep the last report for Settings → System check (`js/views/system-check.js`), which
  can run it again.
- This is local tamper evidence with an unsigned manifest. It is not DRM and not proof
  against reverse engineering: a person who edits the frontend can also edit the manifest.

## Admin → Tests and hidden detection page (local simulation only)

- `js/cc/piracy-core.js` holds seven simulated piracy tests (`PIRACY_SCENARIOS`):
  `cracked-file`, `wiped-manifest`, `forged-shell`, `preview-hook`, `swapped-key`,
  `forged-approval`, `unlock-bypass`. `runPiracyScenario(id)` feeds in-memory fakes to
  the app's own pure detectors (`evaluateIntegrity`, `evaluateShell`,
  `evaluateShellContext`, `auditLicenceStore`, `tamperReason`) and returns whether the
  detector caught the fake. No test touches real files, licence data, accounts or
  storage.
- Admin tab **Tests** (`js/views/admin-tests.js`, owner only, `#/admin/tests`) runs one
  test or all. A caught test builds a case record with `createPiracyCase` (person,
  account, device, detector, evidence, case id `CC-XXXXXX`) and saves it in local
  storage under `code-companion.piracy.cases` (newest first, at most 25). It then calls
  `audit_log` with `event: "piracy.detected"`, `ok: true`, and a detail such as
  `case=CC-XXXXXX test=cracked-file name="…" (@user) detector=App files - …`, and opens
  the hidden page. The case record has `auditLogged: false` at first; the Tests tab sets
  it to `true` and saves again only after `audit_log` resolves (browser preview: the
  shim counts as a resolve). The hidden page uses that flag to say either "logged on this
  PC … and in the audit log as `piracy.detected`" or "saved on this PC … the audit log
  entry is written by the desktop app". Each Tests row Run button has an aria-label
  "Run <scenario label> test".
- Hidden page: `#/detected?case=CC-XXXXXX` (`js/views/detected.js`, route `detected`
  with `nav: ""`, not in any menu). It renders "You have been detected." with the
  person's name, username, account id, role, case id, time, PC facts, detector evidence
  and a note that this is a simulation logged on this PC only. Guard: without a
  signed-in owner session and a stored case with `caught === true` for that id, the
  route sends the window to `#/home`.
- The audit log (Admin → Activity) shows `piracy.detected` with a shield icon and an
  alert tone. Everything stays on this PC; nothing is sent over the internet. This is a
  simulation and local tamper evidence, not DRM or remote enforcement.

## Security Lab (owner only, real tests)

- `security_run` — `req: { token }` → `SecurityReport` below. Runs every test for real against the
  app's real security functions, using an **isolated in-memory sandbox** (never touches real
  accounts or the real vault). Timing test goes last.
- `security_last` — `req: { token }` → `SecurityReport | null` (loads `hacklab-report.json`).

```ts
SecurityTestResult = {
  id: string;             // stable slug
  name: string;           // short title
  category: "auth" | "vault" | "input" | "update" | "session";
  severity: "critical" | "high" | "medium" | "low";
  status: "pass" | "fail" | "warn";
  summary: string;        // one-line result
  detail: string;         // what was tested and what happened (2–4 sentences, honest)
  evidence?: string[];    // optional short log lines, no secrets
  durationMs: number;
}
SecurityReport = {
  runId: string; startedAt: string; finishedAt: string; durationMs: number;
  score: number;          // 0–100: pass=full, warn=half, fail=0, weighted by severity
  passed: number; failed: number; warned: number;
  results: SecurityTestResult[];
}
```

Required tests (ids fixed):

1. `password-hashing` (auth/critical): hash the same sample password twice in the sandbox →
   hashes differ (random salt), neither contains the password, both verify, wrong password fails.
2. `password-policy` (auth/high): weak samples rejected (`password`, `1234567890`, `short1`,
   `abcdefghij`, username inside password) and a strong sample accepted.
3. `brute-force-lockout` (auth/high): sandbox account; 5 wrong sign-ins fail with
   `INVALID_CREDENTIALS`; the 6th returns `LOCKED` with `waitMs > 0`; correct password is also
   rejected while locked. (Do this against a sandbox copy that uses the real lockout functions.)
4. `credential-enumeration` (auth/high): unknown username and wrong password for a real sandbox
   account both return the same code `INVALID_CREDENTIALS`, and their measured times differ by
   less than 40 ms (measure one run of each, warm up first). If the difference is ≥ 40 ms →
   `warn` with the measured numbers.
5. `session-token-forgery` (session/critical): with a fake token (`"cc_" + 43 random chars`), an
   empty token and a token of another sandbox user, `owner_list_accounts`-style authorization
   checks are denied (`UNAUTHENTICATED`/`FORBIDDEN`); a learner session is denied owner actions.
6. `session-entropy` (session/medium): generate 64 tokens; all unique, all 43 chars base64url,
   and none equals a fixed pattern.
7. `forged-recovery-code` (auth/high): wrong recovery codes for a sandbox account are rejected
   with `BAD_RECOVERY_CODE`; a real code works once and the old code fails after it is rotated.
   (Limit to 3 wrong tries so the sandbox lockout does not interact.)
8. `vault-tamper` (vault/high): the vault carries an integrity MAC (HMAC-SHA256 over the
   canonical account payload, key stored in `vault.key` beside it, created with restrictive
   attributes). Test: a good vault verifies; flipping one character in the stored hash or role
   is detected (`Vault integrity check failed`). Be honest in `detail`: this detects edits to
   the file, it is not disk encryption.
9. `input-injection` (input/high): hostile usernames/display names (`<script>alert(1)</script>`,
   `' OR 1=1 --`, `../../etc/passwd`, a 10,000-char string, strings with `\0` or `\n`) are
   rejected or sanitized by the real validators/sanitizers; nothing sanitized may contain `<`,
   `>`, `\0` or newlines.
10. `path-traversal` (update/high): the update file-name sanitizer turns `..\\..\\evil.exe`,
    `C:\\Windows\\System32\\x.dll`, `con`, `aux.zip`, `a/b/c.zip`, empty names into plain file
    names inside the updates folder (assert the joined, canonical parent is the updates dir).
11. `update-integrity` (update/critical): SHA-256 verification accepts a matching digest and
    rejects a mismatched digest (`HASH_MISMATCH`); feed parsing rejects a non-JSON body, a feed
    for another app, and a feed whose `download_url` is not https.
12. `recovery-code-strength` (auth/medium): 32 generated codes all match
    `^CC(-[0-9A-HJKMNP-TV-Z]{4}){3}$`, are unique, and the vault stores only an Argon2 hash
    (never the code itself).

A failing test must never be hidden: statuses come from real results. `security_run` appends
`security.run` to the audit log with the score.

## Updates (auto-check on every launch)

Bundled defaults: feed URL `https://code-companion-updates-57erjf-preview.freebuff.site/updates/latest.json`,
channel `stable`, auto-check on. Feed URL override is validated: `https://…` or `http://127.0.0.1…`
/ `http://localhost…` only; max 256 KiB response; 8 s connect/total timeout.

Feed JSON (schema 1):

```json
{
  "schema": 1,
  "app": "code-companion",
  "channels": {
    "stable": {
      "version": "1.1.0",
      "codename": "Ember",
      "published": "2027-01-10",
      "sizeBytes": 12345678,
      "downloadUrl": "https://…/code-companion-1.1.0-windows-x64.zip",
      "sha256": "64 hex chars",
      "minVersion": "1.0.0",
      "notes": ["Sentence one.", "Sentence two."],
      "url": "https://…/releases"        // optional "full notes" link
    },
    "beta": { … }
  }
}
```

```ts
ReleaseInfo = {
  version: string; codename: string; published: string; sizeBytes?: number;
  notes: string[]; downloadUrl?: string; sha256?: string; minVersion?: string; url?: string;
}
UpdateState = {
  current: { version: "1.0.0", codename: "Quill", published: "2026-12-26", notes: string[] },
  channel: "stable" | "beta", feedUrl: string, defaultFeedUrl: string, autoCheck: boolean,
  skippedVersion: string | null, lastCheck: UpdateCheck | null
}
UpdateCheck = {
  status: "available" | "up_to_date" | "error",
  checkedAt: string, currentVersion: string, channel: string,
  latest: ReleaseInfo | null,
  error: string | null,          // human message for status "error"
  errorCode?: "NETWORK" | "BAD_FEED" | null,
  skipped?: boolean              // true when latest == skippedVersion and force was false
}
```

| Command | `req` | Returns |
|---|---|---|
| `update_state` | — | `UpdateState` |
| `update_check` | `{ force?: boolean }` | `UpdateCheck` — uses saved prefs; persists `lastCheck`; logs `update.check`; if latest ≤ current → `up_to_date`; if latest == skippedVersion and not force → `up_to_date` with `skipped: true`; network/JSON errors → `status: "error"` (never throws) |
| `update_set_prefs` | `{ token, feedUrl?, channel?, autoCheck?, skippedVersion? }` (owner) | `UpdateState` — clears `lastCheck` when feed/channel changes; logs `update.prefs` |
| `update_download` | `{ token, url, sha256, sizeBytes? }` (owner) | `{ path, sizeBytes, sha256, fileName, staged: StagedUpdate \| null, isInstaller: boolean }` |
| `update_install` | `{ token, path }` (owner) | `{ ok: true, message: string }` — starts the update and exits the app shortly after the reply |
| `whats_new_mark_seen` | `{ token, version }` | `{}` — remembers the last version whose notes the user has seen (stored in `prefs.json`) |

- `update_download`: https (or localhost http) only; safe file name (sanitizer from test 10);
  streams to `updates/<safe-name>.part`, max 512 MB (`TOO_LARGE`), computes SHA-256, mismatch →
  delete + `HASH_MISMATCH`; `staged` = when the file is a `.zip`, extract into
  `updates/staging-<version-or-name>/` and return `StagedUpdate { dir, exeName, files, version }`
  where `exeName` = first file matching `Code Companion.exe` (case-insensitive) at any depth of the
  zip root folder; reject zip entries with `..` or absolute paths. Archives without the exe →
  `BAD_FEED` ("The update package does not contain Code Companion.exe."). `isInstaller` = true for
  `.exe` / `.msi` downloads (treated as an installer to launch).
- `update_install`: `path` must be inside the updates dir (`UNSAFE_PATH` otherwise). Installer →
  spawn it detached and return. Staged zip → write `apply-update.cmd` inside the staging dir:
  waits ~3 s, backs up the current exe to `<exe>.old`, copies every staged file into the app dir
  with `xcopy /E /I /Y /Q`, restores the `.old` exe if copy fails, relaunches
  `Code Companion.exe`, then deletes itself (`start /b "" cmd /c del "%~f0"`). Spawn the script
  detached, then exit the app (`app.exit(0)`) after a short delay. The swap function itself must
  be unit-tested against a temp directory.
- Skipping/dismissing: the UI calls `update_set_prefs` with `skippedVersion` when the owner skips.

## 7. Content Security Policy

The Pyodide 0.26.4 runtime is bundled with the app under `assets/pyodide/`
(`pyodide.js`, `pyodide.asm.js`, `pyodide.asm.wasm`, `python_stdlib.zip`,
`pyodide-lock.json`). The Python worker is a blob worker that inherits this policy and loads
those files from the app's own origin with `importScripts` and `fetch`, so Python starts
offline and no CDN host is allowed or needed in `script-src` or `connect-src`. A build fails
if any of the bundled Python files is missing from `dist/`.
The policy has no `'unsafe-inline'` for scripts: `index.html` must not contain inline scripts or inline
event handlers (boot helpers live in `assets/boot-restore.js` and `assets/boot-fallback.js`).

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self' ipc: http://ipc.localhost https://pypi.org https://files.pythonhosted.org https://openrouter.ai https://api.openai.com https://api.anthropic.com https://generativelanguage.googleapis.com https://en.wikipedia.org https://api.dictionaryapi.dev http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*; frame-src https://www.youtube-nocookie.com https://www.youtube.com
```

## UI wiring (frontend)

- `js/cc/bridge.js` (frozen; owned by the integrator): `isDesktop()`, `invoke(cmd, req?)`,
  `listen(name, fn)`, `win` (minimize/toggleMaximize/close/isMaximized), `openExternal(url)`,
  `ApiError` shape. In a plain browser without Tauri it throws `{ code: "NO_DESKTOP" }`.
- `js/cc/auth.js` (auth/onboarding agent): gate UI (onboarding wizard when `hasAccounts` is false,
  sign-in lock screen otherwise, recovery flow), session state in memory, account menu/modal.
  Exports: `initAuth({ onUnlock, onLock })`, `getSession()`, `isOwner()`, `lockApp(reason?)`,
  `signOut()`, `openAccountModal()`, `closeAccountModal()`, `refreshAccountChrome()`.
  `onUnlock(session, { isNewAccount, personalization })` is called after sign-in or onboarding;
  `personalization` is `null` for a normal sign-in or
  `{ preset, dailyGoal, goals: string[] }` after onboarding.
- `js/cc/updater.js` (auth/onboarding agent): `initUpdater()` (launch check, shows the dialog when
  `status === "available"`), `checkNow({ force })`, `openUpdateDialog({ check?, mode? })`,
  `openWhatsNew()` (release notes of the current version in the same dialog style),
  `getUpdateState()`, `onUpdateChange(fn)`. Dialog markup lives in `#updateRoot`.
- `js/views/hacklab.js` (hacklab agent): `export function mountHackLab(host)` — owner-only UI that
  runs `security_run` and renders the report (see §Security Lab).
- `js/views/updatecenter.js` (hacklab agent): `export function mountUpdateCenter(host)` — the
  Updates tab of the admin page (state, channel, feed URL, auto-check, Check now, View release
  notes, download/install with progress, preview dialog).
