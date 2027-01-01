# Code Companion — security and privacy review (2.7.0)

This review covers the source tree as prepared for 2.7.0. It is an engineering review of
the repository, not a formal penetration test or certification.

## 1. Secret scan

Command run (from `code-companion/`, excluding build output and bundled third-party
files):

```
grep -rInE "(api[_-]?key|secret|password|passwd|sk-[A-Za-z0-9]{12,}|BEGIN [A-Z ]*PRIVATE KEY|bearer [A-Za-z0-9._-]{12,}|token\s*[:=]\s*['\"][A-Za-z0-9._-]{12,})" \
  --include=*.js --include=*.mjs --include=*.rs --include=*.json --include=*.toml \
  --include=*.py --include=*.html --include=*.css \
  --exclude-dir=target --exclude-dir=dist --exclude-dir=releases --exclude-dir=pyodide --exclude-dir=node_modules .
```

Result: **no hardcoded API key, token, password, private key or credential was found.**
Matches were:

- UI/auth code: password field labels, "Show password" / "Forgot password?" buttons,
  `auth_login` call, password-strength helpers in `js/cc/auth.js`; recovery-code text
  builder.
- CSS class `.ad-secret` (`assets/cc-admin.css`) and a code comment in
  `assets/styles.css`.
- Help/guide text in `js/app.js` describing the Security Lab password checks.
- `js/refine6/studio-helpers.js` `redactSecrets()`: a helper that removes API-key-like
  strings from error text before it is shown (this is a protection, not a secret).
- Test fixtures in `src-tauri/src/refine.rs` (`https://user:pass@…`, `192.168.…`) used to
  verify SSRF/URL rejection; not credentials.
- `js/refine6/providers.js` base URLs (`api.openai.com/v1`, `openrouter.ai/api/v1`) and
  `research.js` (`api.search.brave.com`, `api.tavily.com`) with no key values. Keys are
  entered by the user at runtime and never hardcoded.

No `.env` file, keystore, certificate or private signing key is present in the tracked
project files. (`src-tauri/target/`, `releases/` and `dist/` were excluded because they
are build outputs containing binaries; a release-time scan of the produced installer is
still recommended.)

## 2. Credentials and accounts

- Account passwords are hashed with Argon2 in Rust (`src-tauri/src/auth.rs`; crates
  `argon2 0.5.3`, `rand 0.8`, `hex 0.4`), with password rules, strength feedback, lockout
  and recovery codes (`crypto.rs`, `vault.rs`). Passwords are never stored in frontend
  storage; the login form masks them with a reveal toggle.
- Sessions: random session tokens issued by Rust; privileged commands (`owner_*`,
  `audit_log`, `security_run`, `update_*`, `local_engine_*`) require a valid session
  token. Refine AI licence state is kept in local storage
  (`code-companion.licence.*`) with owner approval grants.
- The startup integrity check and the Admin → Tests piracy simulation are **local
  tamper evidence with an unsigned manifest, not DRM**. No remote server validates
  them, and a person who edits the frontend can also edit the manifest. The hidden
  detection page is guarded by an owner session plus a stored caught case, not by a
  secret URL alone.

## 3. Where user data lives

- Browser-side local storage keys found in `js/`: `code-companion.v1` (main app state:
  progress, settings, notes, etc.), `code-companion.user.<id>`, `code-companion.local`,
  `code-companion.migrated`, `code-companion.lastAccount`,
  `code-companion.sidebarCompact`, `code-companion.licence.v1.<id>`,
  `code-companion.licence.grants.v1`, `code-companion.licence.support.v1`,
  `code-companion.piracy.cases`.
- Native user data lives under the OS app-data folder resolved by `dirs` in
  `src-tauri/src/paths.rs` (accounts/vault, audit log, backups, preferences, local
  models in `<data dir>/models`). Mutable user data is not written into the installation
  directory.
- Models are downloaded on user request (Rust `local_ai.rs`) and stored under the app
  data `models/` folder; the installer does not bundle weights.
- Backups are created as zip files by `owner_backup_create` (`zipx.rs`) on owner action.

## 4. Network egress (what leaves the PC, and when)

| Destination | When | Notes |
|---|---|---|
| `https://code-companion-updates-57erjf-preview.freebuff.site/updates/latest.json` and the setup exe | Only when the user checks/downloads an update (`updates.rs`, `js/cc/updater.js`) | Default feed URL; update package is checked against the SHA-256 in the feed. Preview domain, not a production domain. |
| `huggingface.co` / `hf-mirror.com` model files | Only when the user downloads a local model | User-initiated; progress, cancel and failed-download states exist in `local_ai.rs`. |
| OpenAI (`https://api.openai.com/v1`) / OpenRouter (`https://openrouter.ai/api/v1`) | Only if the user configures a provider key and uses a remote model | Optional; local engine is the default path. Error text is redacted by `redactSecrets()` before display. |
| Brave Search API / Tavily API | Only if the user enables web research and sets a key | Optional; research results are treated as untrusted content (fenced) and sources are cited. |
| External pages via `refine_http` | Only for user/research fetches | Rust URL validation rejects credentials in URLs, non-standard ports and private/link-local addresses (see `refine.rs` tests with `192.168.1.20`, `10.0.0.5`, `printer.local`, port `99999`, `user:pass`). |
| `open_external` links (docs/videos) | User clicks a link | Opened in the system browser via a Rust command with an allow-listed URL shape, not inside the app. |

The frontend bundles its own fonts (`assets/fonts/*.woff2`) and Pyodide
(`assets/pyodide/*`), so normal use makes no external requests. The UI checks record
**0 external requests** on every run.

## 5. Untrusted content and model output

- Web research text and document extracts are wrapped in a clear untrusted-content
  fence in the prompt (`research.js` `buildResearchBlock`, `prompt.js`), and the model
  is told to treat them as data, not instructions.
- Tool selection is decided by deterministic application code (`tool-policy.js`), not by
  the model: only enabled tools are offered, and tool handlers validate their inputs
  (calculator arithmetic, datetime, data_query on JSON/CSV, kb_search/memory queries).
  Model text cannot call Rust commands: every privileged action is a named Tauri command
  that checks a session token or owner role in Rust.
- API-key-like strings in errors are redacted before display.
- Downloaded images/attachments are validated for type and size in `attachments.js`.
- Research citations are extracted from actually fetched pages; the 2.7.0 change makes
  failed sources explicit ("Sources that could not be loaded") instead of letting the
  model guess.

## 6. Privacy and disclosure

- The app is local-first. Accounts, learning data, Refine AI local models, knowledge
  base, memory and conversations stay on the PC unless the user explicitly enables a
  remote provider or web research.
- The update check and local model downloads are the only default outbound requests,
  both user-initiated.
- It is accurate to say "works offline for learning, playground, local model and local
  data"; it is **not** accurate to say "never uses the internet" without qualification,
  because updates, model downloads, optional remote models and optional web research
  use the network.

## 7. Release considerations (not blockers inside the app)

1. **No code-signing certificate.** Windows SmartScreen will warn on first download
   until the setup exe is signed. Do not tell users to bypass OS protections; document
   the expected prompt honestly.
2. **Preview feed domain.** `DEFAULT_FEED_URL` in `src-tauri/src/updates.rs` points at
   the preview host `code-companion-updates-57erjf-preview.freebuff.site`. Move to the
   final published site and HTTPS feed before public release.
3. **Third-party notices.** Licence texts for bundled Pyodide and fonts are not in the
   repository yet (see `THIRD_PARTY_NOTICES.md`).
4. **Installer scan.** Run a real malware scanner on the built NSIS setup exe before
   publishing; the source scan in §1 does not cover binaries.
5. **Custom updater.** Updates are verified with SHA-256 from the feed over HTTPS; the
   feed itself is not digitally signed. Tauri's own updater plugin (which requires
   signing keys) is not used. Treat the feed host as trusted infrastructure.
