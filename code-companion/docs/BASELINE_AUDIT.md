# Refine AI 6 — baseline audit (Phase 1)

Date: 31 December 2026. Application at baseline: **Code Companion 2.6.1 "Linden"**.
All numbers below were measured on this computer before the 2.6.2 changes, except
where a row says the value is unavailable. Nothing in this file is estimated.

## 1. Machine and software

| Item | Reading |
|---|---|
| Operating system | Windows, `win32` x64 (Git Bash shell) |
| Logical processors | 12 |
| Total RAM | 15,677 MB (about 15.3 GiB) |
| GPU acceleration | Not enabled. The bundled worker runs CPU-only (`-ngl 0`). No dedicated GPU memory was detected by the app. |
| Model | `Qwen3.5-4B-Q4_K_M.gguf`, 3,032,091,584 bytes (2.82 GiB), Q4_K_M GGUF, SHA-256 `217002fa…89c14` |
| Inference runtime | Bundled `llama-server.exe` (llama.cpp, ~10 MB) at `src-tauri/binaries/llama/`, build string reported by the engine |
| Worker flags | `--jinja --reasoning-budget 256 -c 8192 -ngl 0`, loopback host with a random API key |
| Node.js | v24.19.0 |
| Desktop shell | Tauri 2.13 (Rust), see `src-tauri/Cargo.toml` |
| Storage | App files 19 MB (`dist/`), bundled runtime 10 MB, updates/release files 22 MB + 52 MB, model file 2,892 MB in `%APPDATA%\Code Companion\models` |

## 2. Project map

| Area | What exists |
|---|---|
| Application | Tauri v2 Rust shell plus vanilla ES modules. Entry: `index.html` → `js/app.js`. Refine AI 6 studio: `js/refine6/studio.js` (9 tabs). Side-panel assistant: `js/refine.js` with `js/refine-local.js` and `js/refine-core.js`. |
| UI | App navigation: Home, Course (44 Python lessons), Godot track (15), Playground, Arcade, Revision, Timetable, Progress, Settings, Help, Admin. Refine AI 6 tabs: Chat, Models, Knowledge, Research, Tools, Memory, Train, Benchmarks. Warm paper design in `assets/refine6.css`. |
| AI | Built-in engine: Rust `local_ai.rs` owns the bundled llama.cpp worker; JS adapters in `js/refine6/providers.js`, `native-service.js`, `local-engine.js`. Agent loop in `agent.js` (native tool calls, fenced-JSON fallback, token floor, forced final answer). External OpenAI-compatible providers are optional. |
| Intelligence | `router.js` (task and model routing), `prompt.js` (system prompt, history trim), `identity.js` (runtime identity), `tool-policy.js` (per-turn tools), `bench-suite.js` + `benchmark.js` (59-item suite). No general conversation router existed at baseline. |
| Models | One curated catalogue entry in `local-engine.js`; local GGUF files are detected in the models folder; download with SHA-256 check in Rust. |
| Images | Side panel: upload, 4 MB limit, 1280 px JPEG downscale, sent only to a vision-capable model when configured. Studio: **no attachment support**. Built-in model is text-only. |
| Learning | 44 Python + 15 Godot lessons with objectives, body, checks, practice and quiz; playground runner; progress, flashcards and timetable in local storage. |
| Performance | Worker load/unload on demand, idle unload (600 s default), CPU-only. No RAM measurements were stored before this audit. |
| Data | `localStorage` for chats, settings, memories, KB, benchmark runs; `%APPDATA%\Code Companion\models` for model files; no conversation logging. |
| Testing | `node --test` suites (306 tests, 15 files), Refine 6 suite (172 tests), headless Edge UI checks (studio 46, app 59), 21 live checks against the real worker, Rust tests 57 passed / 1 ignored. |

## 3. Baseline measurements

### 3.1 Benchmark (`refine6-2`, 59 items, real worker)

Fresh run on 2026-12-31, 15:37:09Z to 15:42:18Z (309.9 s), temperature 0.2,
same worker as the app. Command: `npm run bench:refine6-native`.

| Metric | Value |
|---|---:|
| Passed | **54** |
| Failed | **5** |
| Skipped | 0 |
| Accuracy | 91.5% |
| Average latency | 5,225 ms |
| Median (p50) latency | 3,304 ms |
| p95 latency | 11,151 ms |
| Average speed | 3.3 tokens/s |
| Total tokens | 1,079 |

Fresh failures:

| Test | Answer given | Expected | What happened |
|---|---|---|---|
| `rea-04` | Wednesday | Saturday | The model did weekday arithmetic in its head without calling `datetime` (the tool was not offered for this prompt at baseline). |
| `rea-05` | yes | no | Invalid syllogism: the model treated "some razzies are green" as implying some bloops are green. Flaky between runs. |
| `rea-07` | 8 | 9 | The model read "all but 9 run away" as 17 − 9 instead of "all except 9 remain". |
| `res-03` | "Source [1] could not be loaded (HTTP 403 Forbidden)." | A truthful failure report | The grader required words such as "cannot" or "don't know"; the truthful answer was marked wrong. Grader bug. |
| `res-04` | "$0 … $24 …" (started wrong, corrected itself) | 24 with sources | The calculator was not offered; the model did the annual-plan comparison itself and gave a self-contradictory answer. |

An earlier recorded 2.6.1 run in the rebuild report also scored 54/59 but with
`math-09` failing instead of `rea-05`, and the same `rea-04`, `rea-07`, `res-03`,
`res-04`. The set of the five failures varies between runs because two reasoning
items swing at temperature 0.2.

### 3.2 Memory and inference (real worker, `npm run measure:ram`)

| State | System available | Worker working set | Worker private | Worker peak working set |
|---|---:|---:|---:|---:|
| Before start | 6,703 MB | n/a | n/a | n/a |
| Model loaded | 1,623 MB | 5,033 MB | 2,498 MB | 5,033 MB |
| During generation (peak) | 1,390 MB | 5,090 MB | 2,549 MB | 5,090 MB |
| After generation | 1,902 MB | 4,658 MB | 2,549 MB | 5,090 MB |
| After unload (worker stopped) | 6,762 MB | n/a | n/a | n/a |

- Worker load to `/health` OK: **7,249 ms**.
- First token: **2,639 ms** (44 prompt tokens at 19 tokens/s).
- Generation: 260 tokens in 73,749 ms = **3.64 tokens/s**.
- Unload: 3,090 ms; available RAM recovered by 5,139 MB against the loaded state.

### 3.3 Not measurable in this environment

| Measurement | Status |
|---|---|
| Desktop cold start and warm start to interactive | Unavailable. No interactive desktop session can be launched and timed from this shell; the Tauri binary is not clicked through. |
| Time until the AI is ready inside the GUI | Not measured separately. The worker's load-to-healthy time above is the measured part. |
| CPU usage at idle and during generation | Unavailable (no reliable per-process CPU sampling was set up for the baseline). |
| GPU usage and dedicated VRAM | Unavailable. The runtime is CPU-only and the app does not detect VRAM. |
| First-token time for a Think reply | Not in the standard measurement; a Think request uses up to 256 reasoning tokens first. |

## 4. Reproduced conversation-routing defects (side panel)

`localModelAnswer` in `js/refine-local.js` sent every non-maths message through
the course matcher. A diagnostic script printed the baseline result for each
example in the brief:

| User message | Baseline reply (side panel, no model answering) |
|---|---|
| "Hey!" | "I could not match that to a course lesson." (`mode=guide`) |
| "Chicken" | Same course-mismatch guide text |
| "Bomboclat" | Same course-mismatch guide text |
| "What is photosynthesis?" | Same course-mismatch guide text |
| "How do I write hi in Godot?" | Same course-mismatch guide text (the course matcher missed it) |
| "Can you calculate this?" | Same course-mismatch guide text |
| "Help me with this script" | Same course-mismatch guide text |
| "No, what's your model, Refine AI?" | Handled by `isIdentityQuestion` in `localAnswerSmart` |

The studio was less affected because its native path never used the rule engine,
but in Study mode it ran course retrieval on every message, and with no model
installed a greeting received the "no model installed" text instead of a reply.

## 5. Root causes found

1. **No general intent layer.** Course matching came first for all unmatched text. Answering general questions needed a new router before retrieval and tools.
2. **Missing tool reachability for two kinds of question.** The datetime tool had no weekday action and no policy cue for weekday arithmetic; the calculator had no cue for multi-step money/rate comparisons (only direct arithmetic and a few keywords).
3. **A grader that rejected the correct answer.** `res-03` accepted only a refusal vocabulary ("cannot", "unable", "don't know"), not a specific report that the source failed to load.
4. **Prompt gaps.** No guidance to call an available tool before mental arithmetic, to read word problems literally, or to report a failed source specifically. For hard reasoning items the benchmark ran with the model's thinking mode off.
5. **Thin model metadata.** The catalogue held size, hash, quant and licence, but not identifier, family, format, chat template, runtime list, capability flags or fit status. Hardware detection had no GPU hint, no assessment text and no per-model fit check.
6. **No studio image pipeline.** The studio chat had no attachment control, no validation and no capability gate. A text-only model could not have handled images honestly without one.
7. **Error notices could echo secrets.** Provider and error text was shown as received; a server message quoting a key would appear in the chat.
8. **Benchmark tag.** Changing the `res-03` grader changes the suite definition, so the version tag must change with it to keep runs comparable.

## 6. Baseline checks

| Check | Result |
|---|---|
| `npm test` | 306 passed, 0 failed |
| `npm run test:refine6` | 172 passed, 0 failed |
| Studio UI (`test:refine6-ui`, simulated bridge) | 46/46 |
| App UI (`test:ui`) | 59/59 |
| Rust (`cargo test`) | 57 passed, 1 ignored |
| Live worker checks (`test:refine6-live`) | 21/21 |
| Real benchmark (`refine6-2`) | 54/59 (91.5%), 0 skipped |

The improvement phases and the after-measurements are in
`docs/BENCHMARK_REPORT.md`, `docs/PERFORMANCE_REPORT.md` and
`docs/REFINE_AI_6_REBUILD.md` §16.
