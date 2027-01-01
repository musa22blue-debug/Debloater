# Refine AI 6 — performance report (Phase 5)

Date: 31 December 2026. Application: Code Companion 2.6.2 "Juniper". All
measurements are from this computer (Windows x64, 12 logical CPUs, 15,677 MB
RAM, CPU-only inference through the bundled llama.cpp worker). No value in this
report is an estimate unless it says "estimated".

## 1. What was measured and how

| Measurement | Method |
|---|---|
| Worker memory and load/unload | `npm run measure:ram` with `REFINE_RAM_OUT` set. Starts the real bundled worker with the app flags (`-c 8192 -ngl 0 --jinja --reasoning-budget 256`, 12 threads), loads `Qwen3.5-4B-Q4_K_M.gguf`, generates 260 tokens, unloads, and reads process memory from Windows plus system available RAM. |
| Inference speed | Timings reported by the worker for that 260-token generation, and per-item timings in the 59-item benchmark. |
| Benchmark latency | `npm run bench:refine6-native`, summary latency (average, p50, p95) and tokens/s. |
| Storage | Folder sizes with `du -sm`. |
| Tests | `npm test`, `npm run test:refine6`, UI and live checks with their own counters. |

The two runs were made at different times on the same machine with the same
model and the same worker flags. **The worker flags and model did not change in
2.6.2**, so any difference in load time or tokens/s below is run-to-run
variance (free RAM and OS file-cache state differed), not a claimed speed-up.

## 2. Memory and model lifecycle

Baseline run: 15:44Z (file time of `/tmp/ram-baseline.json`, before the 2.6.2 code
changes). Final run: 16:07Z (file time of `/tmp/ram-final.json`).

| State | System available (baseline) | System available (final) | Worker working set (baseline) | Worker working set (final) |
|---|---:|---:|---:|---:|
| Before start | 6,703 MB | 7,870 MB | n/a | n/a |
| Model loaded | 1,623 MB | 2,826 MB | 5,033 MB | 5,033 MB |
| During generation (peak) | 1,390 MB | 2,725 MB | 5,090 MB | 5,090 MB |
| After generation | 1,902 MB | 2,778 MB | 4,658 MB | 5,090 MB |
| After unload (worker stopped) | 6,762 MB | 7,851 MB | n/a | n/a |

| Detail | Baseline | Final |
|---|---:|---:|
| Worker load to `/health` OK | 7,249 ms | 2,816 ms |
| First token | 2,639 ms | 699 ms |
| 260 tokens generated in | 73,749 ms | 21,303 ms |
| Generation speed | 3.64 tokens/s | 12.6 tokens/s |
| Prompt tokens | 44 at 19 tokens/s | 44 at 63.45 tokens/s |
| Unload time | 3,090 ms | 1,821 ms |
| Worker running after unload | false | false |
| Available RAM recovered vs loaded | +5,139 MB | +5,025 MB |

**Interpretation.** The worker's steady memory footprint is unchanged:
working set 5,033 MB after load and 5,090 MB at generation peak in both runs;
private bytes 2,499–2,549 MB. Unloading stops the worker and returns about
5.0–5.1 GB to the system in both runs. The load and generation timings were
faster in the final run, but with identical worker flags that is environment
variance (the final run started with 1,167 MB more free RAM and a warmer file
cache after the earlier benchmark). No speed improvement is claimed from the
2.6.2 code.

Idle behaviour (from code and engine status): no worker process runs until the
user sends a message or presses Load. The worker stops on manual unload, after
the idle timeout (600 s default) or when the app closes. The RAM step confirms
this: after unload the worker process no longer exists.

## 3. Benchmark latency (real worker, 59 items)

| Metric | Baseline (`refine6-2`) | Final (`refine6-3`) |
|---|---:|---:|
| Run duration | 309.9 s | 311.1 s |
| Average item latency | 5,225 ms | 5,265 ms |
| Median (p50) | 3,304 ms | 2,341 ms |
| p95 | 11,151 ms | 18,945 ms |
| Average speed | 3.3 tokens/s | 7.49 tokens/s |
| Total tokens | 1,079 | 3,083 |

The final suite enables the model's thinking mode for reasoning items and hard
maths word problems, so those items take about 18–25 s each on this CPU and
raise the p95 (11,151 → 18,945 ms). The median was 2,341 ms in the final run and
3,304 ms in the baseline run; the cause of that difference was not isolated.

## 4. Responsiveness changes in 2.6.2

| Change | Effect |
|---|---|
| Conversation router quick replies | A greeting, thanks, farewell, "help me with this script", "can you calculate this?" or a single ambiguous word is answered without loading or calling the model (0 model tokens, no worker start) in the studio and side panel. |
| No course retrieval for general chat | General questions, single words, maths questions and social messages skip course matching in Study mode; no retrieval work and no irrelevant course block in the prompt. |
| Source-order tool selection | Weekday arithmetic now uses the datetime tool and multi-step money comparisons use the calculator only when the cues are present; ordinary chat still gets no tool schemas. |
| Image previews | Attachments are downscaled to at most 1280 px on the long edge as JPEG (quality 0.82) before preview or sending. Chat storage keeps only the file name, not the image data, so saved chat size stays small. |
| Hardware reading | Still on demand (Models tab refresh or first open); the new GPU hint is a single WebGL renderer read with the context released immediately. No scan is added at startup. |

## 5. Startup, CPU and GPU measurements

| Measurement | Status |
|---|---|
| Desktop cold start / warm start to interactive | **Not measured.** No interactive desktop session can be launched and timed from this shell. The next best reading, the worker's load-to-healthy time, is in section 2. |
| Time until the AI is ready inside the GUI | Not measured separately. |
| CPU usage at idle and during generation | **Not measured.** No reliable per-process CPU sampling was set up; task manager views were not opened. |
| GPU usage and VRAM | **Not available.** The bundled runtime is CPU-only (`-ngl 0`); the app does not detect dedicated VRAM. The new graphics adapter hint shows the WebView renderer name only and is labelled as a hint. |
| Cold and warm worker loads separately | Baseline (7,249 ms) ran after earlier benchmark activity; final (2,816 ms) ran with more free RAM. This is not a controlled warm/cold comparison beyond what section 2 states. |

## 6. Storage

| Item | Size | Notes |
|---|---:|---|
| App files in `dist/` | 19 MB | Rebuilt for 2.6.2 |
| Bundled llama.cpp runtime | 10 MB | `src-tauri/binaries/llama/llama-server.exe` |
| Model file | 2,892 MB | `Qwen3.5-4B-Q4_K_M.gguf` in `%APPDATA%\Code Companion\models`; verified by size and SHA-256 |
| Updates and release files | 22 MB + 52 MB | Preview feed, page, installer copies |

Storage management observed in the code:

- A model download checks that the model is not already installed (Rust
  `download_worker`: "This model is already installed.") and refuses a second
  download while one is running.
- Files are checked against the size and SHA-256 pinned in `MODEL_CATALOG`;
  a mismatched local file is shown as "size differs from catalogue" or not
  verified, and is never deleted automatically.
- No new cache, log or temporary store was added in 2.6.2. Image previews live
  in memory only until sent or removed.
- A duplicate copy of a downloaded model is not created by the app; user-placed
  GGUF files in the models folder are listed as local files (not verified) and
  are left untouched.

## 7. Model fit and hardware assessment

- `modelCompatibility` compares each model's estimated loaded RAM (weights +
  worker overhead + KV cache) with usable RAM (`total − 3 GB reserve`) and with
  currently free RAM, and reports `compatible`, `tight now`, `limited by
  memory` or `RAM unknown`. On this machine (15,677 MB total, 7,870 MB free at
  the final reading) the 4B model needs about 3,900 MB estimated and is
  reported as compatible; the measured working set was about 5,033–5,090 MB,
  so the estimate stays below the real footprint and is described as an
  estimate.
- `assessHardware` turns real RAM and thread readings into one of: limited by
  memory (< 8 GB), lightweight models (8 GB), moderate local models (16 GB),
  larger models with trade-offs (32 GB+), or partly known when RAM is absent.
  GPU memory, CPU model and free disk space are **not detected** in this build
  and the UI says so instead of guessing.
- No speed is promised in the UI. Tests assert that the assessment text
  contains no tokens-per-second claim.

## 8. Limitations

- In-app timing of startup cannot be measured without an interactive desktop
  run; see section 5.
- CPU usage was not measured; only memory and worker timings are reported.
- The after-RAM run had a different starting memory state, so load-time and
  throughput differences are not attributed to the changes.

## 9. 2.7.0 release: static changes and measurement limits

### 9.1 Not re-measured for 2.7.0

Cold startup, warm startup, time to interactive, idle/peak RAM, CPU, GPU, model load
time, first-token latency and tokens/s were **not re-measured** for 2.7.0. The measured
numbers in §1–§8 are from earlier releases (2.6.x) and remain the latest recorded
measurements; they must not be presented as 2.7.0 measurements. Re-running
`npm run measure:ram` and a native model benchmark needs the local worker/model
environment and is left for the release owner.

### 9.2 Static facts measured for 2.7.0

Final build after the audit pass: `node scripts/build-app.mjs` reported 150 files, 19,123 KB
in `dist/` with 14 hashed scripts (the 2.7.0 CSS layers are `cc-shell-27.css` 19,313 bytes,
`cc-general-27.css` 41,103 bytes, `cc-learning-27.css` 35,218 bytes and `cc-admin-27.css`
21,489 bytes, plus the polish layer appended to `refine6.css`).

| Item | Value | Note |
|---|---|---|
| `assets/cc-shell-27.css` | 19,313 bytes | New shell/navigation polish layer |
| `assets/cc-general-27.css` | 41,103 bytes | New home/settings/help/progress/timetable layer |
| `assets/cc-learning-27.css` | 35,218 bytes | New course/lesson/Godot/revision/playground/arcade layer |
| `assets/cc-admin-27.css` | 21,489 bytes | New admin + hidden detection page layer |
| `assets/cc-studio-27.css` | removed before release | The 44-byte placeholder and its `index.html` link were deleted; the studio polish lives in `assets/refine6.css` |
| `assets/refine6.css` | 62,023 bytes (was 38,006 at 2.6.6) | +24,017 bytes studio polish layer |
| `assets/styles.css` | 520,932 bytes (unchanged) | Base design-token stylesheet; 2.7.0 layers overrides after it |
| New uncompressed CSS added | ~141 KB across the 4 real layers + refine6.css addition | Uncompressed source size; `dist/` gzips nothing at build time, files are served locally so there is no network cost |
| JavaScript dependencies added | 0 | `package.json` still has no dependencies and no bundler |
| Pure-JS benchmark latency | avg 1.3 ms, p50 0 ms, p95 7.3 ms (second run: avg 1.2 ms, p95 6.3 ms) | `npm run bench:refine6` (rule engine, not model inference) |
| Offline Python route checks | 2/2 | `npm run test:ui` reports "offline Python practice: 2/2 checks, bundled Pyodide files served locally" |

### 9.3 Mitigations added (not benchmarked)

- New animations use small transform/opacity transitions and are disabled under
  `prefers-reduced-motion` and `html[data-motion="off"]`.
- Timetable re-render restores focus and cleans up its interval/listeners; settings
  scroll-spy and intervals are cleaned up on unmount; topbar scroll state is a single
  passive scroll listener plus a call after each route render.
- No new background service, polling loop, dependency or large bundled asset was added;
  models remain user downloads, not installer content.
- The installer size stays close to the 2.6.6 base (22,605,048 bytes installer) plus the
  small text assets above; the actual 2.7.0 size is recorded with the release build.
