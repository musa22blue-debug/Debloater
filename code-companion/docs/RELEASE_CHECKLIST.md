# Code Companion — release checklist (2.9.0 Jasper)

Status values: **Verified** = checked by a run or code reading recorded here;
**Not verified** = not done yet (owner: lead); **Limitation** = known, disclosed;
**N/A** = not applicable, with reason.

Version/codename for this release: `2.9.0`, codename **Jasper** (in
`js/cc/gate-core.js`, `package.json`, `src-tauri/tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `index.html`
and `src-tauri/src/lib.rs`).

Godot Learning 2.0 checks and evidence for 2.9.0 are in `docs/GODOT_CURRICULUM.md` and
the 2.9.0 section of `docs/LEARNING_TEST_REPORT.md`. Packaging, installer and preview
deploy for 2.9.0 were completed on 2027-01-01:

- `npm run app:installer` exit 0: `Code Companion_2.9.0_x64-setup.exe` 22,941,358 bytes
  (21.88 MiB) and release exe 20,465,152 bytes; installer is **unsigned**.
- `python scripts/release-feed.py --package exe` exit 0: setup copied to `releases/` and
  `updates-site/public/updates/`; zip 12,230,884 bytes; feed `latest.json` 1,605 bytes
  SHA-256 `04bd990ab35e229b8507987414b53cfe568327a4170d2b5c729a2852a06b8d20`; release page
  5,516 bytes SHA-256 `acaa0598f16034cd6ee0be3f6efc8526bd374c175e6afabb737560683f12b28b`.
- Installer SHA-256 `f8529bbb20055bf1ae8f73589662ff96bd80e6f5be06c3a47de25b9910035d45`
  (matches the local setup, zip member, feed and HTTPS download).
- Preview deploy `2d4afa19-c71d-4527-9b37-f403e8908a68` (requestId
  `1b156f6a-26c9-4aae-8880-726112e8e112`, 2027-01-01 20:43:03–20:43:05 UTC); site
  `3c9a6f2e-7d41-4b8e-a2c5-91f0e6b7d243` preview `published: true`; HTTPS feed, page and
  installer return 200 and feed/installer hashes match local files.
- **Not done / limits:** installer was not installed or launched on a clean profile;
  production environment stays unpublished; prior 2.8.0 package link now returns 404.
  The 2.8.0 Ivy release facts remain below as history.

The 2.9.0 audit-follow-up pass adds 39 headless UI checks: `npm run test:ui` now passes
**275/275** on source and on dist (Edge, headless, 0 console errors, 0 external
requests), including a Godot G20 lesson flow (exercises incl. create, practice ticks +
finish checklist/journey persistence, offline video fallback, alternate picks) and a
Godot project workspace flow (real files, static checks fail/pass, labelled static-check
failure report, completion gating, code-change invalidation, local ZIP pack, optional
pasted-error box and tutor context incl. clearing stale error/code). Final full-suite counts are recorded in
`docs/LEARNING_TEST_REPORT.md`. Headless review covers these flows; no person viewed
them in a new screenshot pass.

> Note: the tables below are the 2.7.0 Hazel evidence set, kept as history. The 2.8.0 Ivy
> Learning 2.0 checks and release facts are recorded in `docs/LEARNING_TEST_REPORT.md` and
> `docs/REFINE_AI_6_REBUILD.md` §22.

## Entire application

| Check | Status | Evidence / notes |
|---|---|---|
| Every existing screen inspected | Verified | `SCREEN_INVENTORY.md`, `APP_AUDIT.md`; 15 hash routes, 8 admin tabs, 8 Refine tabs, gates and overlays |
| Every existing feature audited | Verified | `FEATURE_INVENTORY.md` |
| Major workflows tested | Partly verified | Unit + benchmark + lessons + UI checks recorded below; installed-app flow is not verified |
| Navigation works | Verified | Route render checks in `scripts/verify-ui.mjs` (236 checks, agent run; lead re-runs source + `dist/`) |
| Sidebar works expanded and collapsed | Verified | UI checks + screenshots (expanded/collapsed rail) |
| Buttons and controls have real behaviour | Verified by code reading | `INTERACTION_AUDIT.md`; not every button was clicked in an automated test |
| Settings persist | Verified | `js/state.js` local storage + settings UI checks; not re-verified in installed app this round |
| User data preserved | Verified by reading | 2.7.0 changed no storage keys, no migration, no Rust data code |
| Loading / empty / error states | Verified | Startup screen, studio engine-status row, progress/course empty states, error notices |
| No major layout defects | Verified (headless) | Route renders and overflow audit at 1280 px and 390 px; screenshots reviewed by agents |
| Consistent look throughout | Verified | New token-based CSS layers for shell, general, learning, admin, studio; light/dark support |

## UI and UX

| Check | Status | Evidence / notes |
|---|---|---|
| Typography, spacing, icons, cards, buttons consistent | Verified | 2.7.0 layers use existing design tokens and existing SVG sprite |
| Dialogs polished | Verified | Search overlay, quick guide, Refine panel, welcome state |
| Themes work (light / dark / accents) | Verified (spot checks) | Tokens used; screenshots in light; dark-theme rules added; full dark screenshot matrix not taken |
| Animations smooth; reduced motion respected | Verified | `prefers-reduced-motion` and `html[data-motion="off"]` fallbacks in new CSS |
| Window resizing / narrow widths | Verified (390 px overflow audit) | Not tested at every intermediate width or DPI scaling |
| Keyboard interactions | Partly verified | Admin roving tabs, search arrows, studio shortcuts in code; not click-tested end to end |
| WCAG conformance claimed | **Not claimed** | WCAG 2.2 used as reference only; no formal audit |

## AI

| Check | Status | Evidence / notes |
|---|---|---|
| General conversation works | Verified (rules/tests) | `AI_QUALITY_REPORT.md` §1–2 |
| Intent routing reliable | Verified (pure-JS tests) | 7 new tests in `tests/refine6-routing-polish.test.mjs`; `npm run test:refine6` 207/207 |
| Follow-up questions use context | Improved / partly verified | Prompt follow-up guidance + existing conversation/context tests |
| Model identity accurate | Verified by design/tests | `identity.js` uses live engine status; no hardcoded model names |
| Runtime identity accurate (local vs provider) | Verified by design | `identityAnswer(status)` / studio pill; not re-run with a live worker in 2.7.0 |
| Tool selection appropriate | Verified (unit tests) | Calculator for arithmetic and multi-step rate problems; reasoning puzzles tool-free |
| Reasoning preserved (bat-and-ball, sheep) | Verified | Tool-policy/engine tests pass (207/207) |
| Image/attachments honest | Existing tests only | Not changed in 2.7.0; `tests/refine6-attachments.test.mjs` part of 207/207 |
| Errors handled honestly | Verified by reading | Redaction helper, research failed-source section, provider errors in studio |

## Benchmarks

| Check | Status | Evidence / notes |
|---|---|---|
| All five `refine6-2` failures investigated | Verified (historical) | `BENCHMARK_REPORT.md` §2: fixed in 2.6.2/2.6.3; suite now `refine6-4` |
| `res-03` truthful failure report works | Verified (historical + unchanged) | Grader accepts specific failure report, rejects generic refusal; no grader changed in 2.7.0 |
| `res-04` calculator reached for multi-step money problem | Verified (historical + policy) | Grader unchanged; tool-policy extended for rate/travel word problems with new tests |
| Bat-and-ball and sheep reasoning preserved | Verified | `tool-policy` tests pass |
| Full valid suite run | Verified (pure-JS engine) | `npm run bench:refine6`: `refine6-4`, 59 items, 6 Python items skipped locally, 100.0% scored accuracy |
| Live model / native worker full suite | **Not verified for 2.7.0** | Latest recorded live run: 59/59 on `refine6-4` in 2.6.3; recommended before publishing |
| No tests weakened | Verified | No item, grader or expected answer changed in 2.7.0 |

## Performance

| Check | Status | Evidence / notes |
|---|---|---|
| Startup, RAM, CPU, GPU, model load re-measured | **Not verified for 2.7.0** | Historical numbers in `PERFORMANCE_REPORT.md` §1–8; 2.7.0 section lists only measurable static facts |
| UI responsiveness checked | Verified by design | New CSS animations transform/opacity; topbar scroll handler; timetable/settings cleanup added |
| Unnecessary background tasks removed | N/A | No new background service added in 2.7.0 |
| Duplicate model downloads prevented | Existing behaviour | `local_ai.rs` download state; not changed |
| Storage use understood | Verified | Installer ~22 MB (2.6.6 base); 2.7.0 adds ~117 KB uncompressed CSS layers; models are user downloads |

## Security and data

| Check | Status | Evidence / notes |
|---|---|---|
| No credentials in source | Verified | Secret scan in `SECURITY_AND_PRIVACY_REVIEW.md` §1: no secrets found |
| User data stored appropriately | Verified by reading | App data dir + documented local storage keys; nothing in install dir |
| External data flows understood | Verified | `SECURITY_AND_PRIVACY_REVIEW.md` §4 (updates, model download, optional providers/research) |
| Tool actions validated | Verified by reading/tests | Deterministic tool policy, token-checked Rust commands |
| File handling checked | Verified by reading | Attachments type/size checks; backup zip; original files preserved |
| Third-party licences reviewed | Partly verified | `THIRD_PARTY_NOTICES.md`: inventory done; **licence texts not yet bundled** (Rust crates, Pyodide, fonts) |
| Existing user data preserved | Verified | No storage format change in 2.7.0 |
| Privacy info matches behaviour | Verified | Local-first with disclosed network features; not claimed "never online" |

## Publishing

| Check | Status | Evidence / notes |
|---|---|---|
| Application metadata correct | Verified | product `Code Companion`, id `com.codecompanion.app`, version 2.7.0, codename Hazel, NSIS currentUser install, 4 icons, English |
| Release configuration correct | Verified | `Cargo.toml` release `opt-level = "s"`, `strip = true`; NSIS target; Tauri build script |
| Release build succeeds | **Verified (lead)** | `npm run app:installer` built `Code Companion_2.7.0_x64-setup.exe` (22,706,413 bytes); `node scripts/cargo.mjs test` 59 passed, 1 ignored |
| Required files included | **Verified (lead)** | `node scripts/build-app.mjs`: 14 hashed scripts, 150 files, 19,123 KB in `dist/`; the four new CSS layers are linked in `index.html` and included |
| Packaging tested | **Verified (lead)** | `scripts/release-feed.py --package exe`; preview deploy `e5b445a0-8553-4714-8190-d54925b76c85`; HTTPS feed/page/installer hashes match local files; old 2.6.6 link returns 404 |
| Installation tested independently | **Not verified** | No clean Windows profile/VM install test was done; probe/headless checks are not a full install test |
| First launch works | Verified in headless source + `dist/` checks; installed app not re-checked for 2.7.0 | `npm run test:ui` 236/236 and `test:refine6-ui` 114/114 on source and `dist/`; startup 5 checks, gates, all routes |
| Model setup understandable | Verified by reading | Models tab engine-status row, download/load states; model not bundled |
| User data persists after restart | Verified by design/historical tests | Local storage + app data; not re-run in installed app this round |
| Uninstallation behaviour checked | **Not verified** | NSIS per-user uninstall; data folder separation by design; not tested |
| Published app runs without dev tools | Partly verified | 2.7.0 release exe and NSIS setup built; release build not launched from a clean profile or installed for 2.7.0 |
| Remaining release risks documented | Verified | Below |

## Known limitations and release risks

1. **Not code-signed.** SmartScreen will show a warning on first download until a
   certificate is used. Do not instruct users to bypass it.
2. **Update feed is the preview domain** (`code-companion-updates-57erjf-preview.freebuff.site`)
   and the updater is the app's own SHA-256 feed updater, not the signed Tauri updater
   plugin.
3. **Installed-app end-to-end testing is incomplete**: clean-profile install,
   uninstall/reinstall and the Tests tab click-through inside the installed Tauri window
   were not run in this environment. Verified instead by headless UI checks, unit tests,
   Rust tests and the release build.
4. **No live full-model benchmark for 2.7.0** and no live remote-provider or web-research
   call (no user keys used). Historical 2.6.3 live run was 59/59.
5. **Some interactions remain code- or screenshot-verified only.** After the audit pass,
   13 new headless checks cover course search, revision status filters, Help Expand all /
   Collapse all and glossary count, Admin Activity tone/text filters, People search and the
   Tests copy-button state (`npm run test:ui` is now 236 checks). Still not clicked in a
   browser: playground overwrite dialog, timetable tick re-render, quiz dialog flows and
   arcade rounds, studio auto-grow and scroll jump. Headless clipboard permission is
   denied, so "Copied" success was not observed; the failure path reports honestly.
6. **Performance not re-measured** for 2.7.0 (startup, RAM, GPU, tokens/s).
7. **Third-party licence texts not bundled** yet (Rust crates, Pyodide, fonts); see
   `THIRD_PARTY_NOTICES.md`.
8. **Preview-only publish.** Production environment publishing of the updates site was
   not done.
9. Codename consistency: this document set uses the codename found in the code at
   writing time ("Hazel"); the lead should keep all release notes and docs identical.

## Release readiness recommendation

**READY WITH DOCUMENTED LIMITATIONS.** Final checks ran and passed after all edits:
`npm test` 383/383 (22 files), `npm run test:refine6` 207/207, `bench:refine6` 100.0%
scored (59 items, 6 Python items skipped locally), `test:lessons` 179/179 + 44/44 + 103/103,
Rust `cargo test` 59 passed and 1 ignored, UI 236/236 and Studio UI 114/114 on source and
`dist/` with 0 console errors and 0 external requests, `dist/` rebuilt with 14 hashed
scripts, installer built (22,706,413 bytes), feed packaged and the preview environment
deployed and checked over HTTPS. No P0 functional defect was found. The remaining items are
disclosed distribution and verification limits: code signing, clean-profile
install/uninstall, a live full-model benchmark for 2.7.0, new performance measurements,
licence notice files, and the preview feed domain.
