# Code Companion — third-party components and notices (2.7.0)

Inventory of third-party components found in the repository. Licence names are stated
only where the repository or upstream crate metadata gives them; anything not verified
is marked **unverified**. Licence texts are **not currently bundled** in the repository
except where noted, so a `licences/` folder (or an About/Notices screen) should be added
before public distribution.

## JavaScript frontend

- **No npm packages.** `package.json` has no `dependencies` and no `devDependencies`; the
  frontend is plain ES modules and CSS written for this project. No bundler, no
  framework, no icon library (icons are inline SVG symbols in `index.html`).

## Desktop shell (Rust / Tauri)

`src-tauri/Cargo.toml` direct dependencies (versions as declared there; exact versions
in `src-tauri/Cargo.lock`):

| Crate | Declared version | Purpose | Licence |
|---|---|---|---|
| `tauri` | 2.13 | Desktop shell / WebView host | MIT OR Apache-2.0 (upstream; not bundled in repo) |
| `tauri-build` | 2.8 (build) | Build script helpers | MIT OR Apache-2.0 (upstream; not bundled in repo) |
| `serde`, `serde_json` | 1 | Serialisation | MIT OR Apache-2.0 (upstream) |
| `sha2` | 0.11 | SHA-256 hashing | MIT OR Apache-2.0 (upstream) |
| `argon2` | 0.5.3 | Password hashing | MIT OR Apache-2.0 (upstream) |
| `rand` | 0.8 | Random tokens / salts | MIT OR Apache-2.0 (upstream) |
| `hex` | 0.4 | Hex encoding | MIT OR Apache-2.0 (upstream) |
| `semver` | 1 | Version comparison | MIT OR Apache-2.0 (upstream) |
| `chrono` | 0.4 | Timestamps | MIT OR Apache-2.0 (upstream) |
| `dirs` | 7 | OS app-data paths | MIT OR Apache-2.0 (upstream) |
| `ureq` | 3.6 (native-tls) | HTTP client for updates/fetch | MIT OR Apache-2.0 (upstream) |
| `uuid` | 1 | Request ids | MIT OR Apache-2.0 (upstream) |
| `flate2` | 1 | Zip/deflate | MIT OR Apache-2.0 (upstream) |
| `crc32fast` | 1 | Zip checksums | MIT OR Apache-2.0 (upstream) |

`src-tauri/Cargo.lock` contains the full transitive tree (Tauri's Windows/webview
dependencies such as `wry`/`tao`/`webview2-com`/`windows`, `gtk`/`glib` for Linux builds,
crypto crates, etc.). Their licences differ per crate. **Action before publishing:** run
`cargo metadata` / a licence scanner (for example `cargo-license`) and merge the
resulting notices into this file. Do not ship without that step.

## Runtime and fonts

| Component | Where | Version | Licence | Status |
|---|---|---|---|---|
| **Pyodide** (`pyodide.js`, `pyodide.asm.js`, `pyodide.asm.wasm`, `python_stdlib.zip`, `pyodide-lock.json`) | `assets/pyodide/` | 0.26.4 (Python 3.12.1, ABI `2024_0`) | Not recorded in the repo. Upstream Pyodide is published under MPL-2.0; the licence page could not be fetched during this review (HTTP 429). **Unverified online** | Add the Pyodide licence text and third-party notices before distribution |
| **Python standard library** (inside `python_stdlib.zip`) | `assets/pyodide/` | 3.12.1 | Python Software Foundation Licence (PSF-2.0) — not bundled as a text file | Add notice |
| **Inter** (400/500/600/700/800 woff2) | `assets/fonts/` | latin subset | SIL Open Font License 1.1 (stated in `scripts/fetch-fonts.py` and the header of `assets/fonts.css`) | OFL text should be bundled before distribution |
| **Instrument Serif** (400, 400 italic) | `assets/fonts/` | latin subset | SIL Open Font License 1.1 (same source comment) | Same |
| **JetBrains Mono** (400/500/700) | `assets/fonts/` | latin subset | SIL Open Font License 1.1 (same source comment) | Same |

The fonts are bundled locally so the app looks identical offline; no Google Fonts request
is made at runtime.

## Windows runtime

- **Microsoft Edge WebView2 Runtime.** Tauri renders the frontend in WebView2. On
  Windows 10 (from the April 2018 update) and Windows 11 it is part of the OS; older
  systems get it through Tauri's installer setting (default `downloadBootstrapper`
  requires internet; `offlineInstaller` embeds it, ~127 MB, per Tauri docs). WebView2 is
  Microsoft proprietary and is not redistributed by this app beyond what the installer
  option decides. Check `bundle.windows` in `src-tauri/tauri.conf.json` if a fully
  offline installer is needed.

## AI models and training tooling

- **No model weights are bundled** in the repository or installer. Local GGUF models are
  downloaded on user request (`src-tauri/src/local_ai.rs` from `huggingface.co` or
  `hf-mirror.com`). Each model file carries its own licence (Llama, Gemma, Qwen, etc.);
  the app must not be described as redistributing them, and the model's own licence
  applies to the user's download.
- **`tools/refine_lora.py`** is the project's optional local training helper. If it
  imports third-party Python packages (for example PyTorch/peft) when the user runs
  training, those packages are installed in the user's own Python environment and are
  not bundled; verify their licences if training is offered as a product feature.
- Optional remote providers (OpenAI, OpenRouter) and search providers (Brave, Tavily)
  are third-party services governed by their own terms; no SDK or code is bundled for
  them (plain HTTPS calls).

## Project assets

- `assets/brand/` (icon.svg and related), `assets/images/`, NSIS installer artwork
  (`src-tauri/icons/`) and the CSS/JS in `assets/` and `js/` were made for this project
  according to the repository; no third-party attribution is recorded for them. Confirm
  ownership before publishing.

## Summary of gaps to close before public distribution

1. Add a bundled notices file covering Rust crates (generated with `cargo-license`),
   Pyodide (MPL-2.0), Python stdlib (PSF) and the three OFL fonts.
2. Verify the Pyodide licence text from the official source (the fetch failed in this
   review with HTTP 429).
3. Decide the WebView2 install mode for offline installs.
