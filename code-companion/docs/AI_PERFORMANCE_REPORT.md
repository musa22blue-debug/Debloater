# AI Performance Report — Godot Learning 2.0

Date of measurement: 2027-01-01
Scope: Refine AI tutor pipeline for the Godot track (45 lessons, 6 stages), model routing in the app, and what remains unmeasured.

## 1. What was measured, and how

Command (from `code-companion/`):

```bash
node scripts/measure-ai-pipeline.mjs
```

The script is pure Node, uses no network and loads no language model. It measures the deterministic parts that run on every tutor request in the app:

- context building (`buildTutorContext` → `trimTutorContext` → `tutorContextBlock`);
- prompt building (quick actions, system prompt, hint request, error request);
- 4-level progressive hints (`Nudge → Approach → Next step → Full explanation`);
- offline replies for 10 tutor actions across all 45 Godot lessons;
- quick-help answers (10 Godot topics) and the error analyzer (9 error samples);
- the same prompt + hint path for one Python lesson for comparison.

Method: 5 warm-up rounds and 40 measured rounds per stage. "ms per round" is the time to process all 45 Godot lessons once. Payload bytes are UTF-8 bytes of the produced prompt/context/reply text. Per-lesson figures are the round median divided by 45 and are given only to show scale.

Machine: AMD Ryzen 5 8640HS w/ Radeon 760M Graphics, 12 logical CPUs, 15.3 GB RAM, Node v24.19.0, Windows (win32 x64). Full JSON output is produced by the script on each run; numbers below are from the run at 2027-01-01T18:33:43.156Z.

## 2. Measured results (Godot tutor)

| Stage (all 45 lessons per round) | Median ms | p95 ms | Median payload bytes |
|---|---:|---:|---:|
| Context build + trim + block | 1.1534 | 1.5049 | 1,226 |
| Prompt + quick actions + system | 4.0187 | 4.7483 | 5,036 |
| 4-level progressive hints | 0.7201 | 0.9143 | 2,375 |
| Offline replies (10 actions) | 6.1381 | 6.6376 | 6,838 |
| Quick help (10 topics) | 0.0168 | 0.0424 | 9,837 (all 10 answers) |
| Error analyzer (9 samples) | 0.0450 | 0.0597 | 11,796 (all 9 answers) |
| General Python prompt + hint (one lesson) | 0.0211 | 0.0330 | 2,379 |
| One whole turn (context + prompt + hint + reply, all 45 lessons) | 3.2060 | 3.4080 | 239,600 |

Per-lesson median equivalent time:

| Part | Median ms per lesson |
|---|---:|
| Context build + block | 0.0256 |
| Prompt + quick actions + system | 0.0893 |
| Progressive hints | 0.0160 |
| Offline reply | 0.1364 |

Process cost over 10 mixed rounds (45 lessons × 10, repeated prompt/hint/reply work):

| Measure | Value |
|---|---:|
| Wall time | 34.5 ms |
| Node user CPU | 31.0 ms |
| Node system CPU | 16.0 ms |
| Heap used before | 10.6 MB |
| Heap used after | 10.4 MB |
| Heap delta | −0.2 MB |
| Process RSS after | 55.3 MB |

These are Node process measurements only. They are not language-model RAM, CPU or GPU use.

## 3. What these numbers mean

- The deterministic Godot tutor path is fast: one complete offline turn for one lesson is about 0.27 ms of JavaScript work on this machine (context + prompt + hint + offline reply), and all 45 lessons in one round take about 3.2 ms median.
- Payloads stay small. A lesson context block is about 1.2 KB median even with stage, topic, revision focus, learner code and last error, because the builder keeps only an allowlist of fields and clips code to 700 characters and errors to 320 characters.
- Quick-help and error analysis are effectively instant (under 0.1 ms per round on 10 topics or 9 samples).
- These figures do not include model inference, network time or browser rendering. They show the overhead the app adds around a model, not model speed.

## 4. What was NOT measured (limitations)

No live local or remote language model was loaded for this report, and the measurement script made no network call. Therefore the following are **not measured** and no numbers are claimed for them:

- first-token latency of any model;
- tokens per second or total generation time;
- live streaming speed;
- RAM, CPU or GPU footprint of a loaded model;
- quality or speed of live model answers for Godot lessons;
- behaviour of a specific llama.cpp, LM Studio, OpenAI or OpenRouter endpoint.

The report only covers deterministic, local code that can be measured without a model. A live-model benchmark needs a model file or endpoint on the target machine and was not run here.

## 5. Model selection and routing — current facts

### 5.1 Side-panel routing (used by the Godot tutor)

The side panel (`js/refine.js`) uses `routeRefineRequest` from `js/refine-core.js`:

- No endpoint/model/key (for a cloud endpoint) → `Refine Local 6` deterministic local answer.
- An image attachment → connected model.
- Local endpoint (llama.cpp, LM Studio, localhost) with `autoRoute` on (default): grounded simple questions stay on Refine Local 6; “hard” questions go to the connected/local model. Hard means: prompt over 420 characters, more than 24 code lines, certain hard keywords, or thinking mode with a prompt over 160 characters.
- Cloud endpoint with `localFirst` on (default): grounded simple course questions stay local and skip an API call; other questions go to the cloud model.
- Settings stored in `localStorage` under `python-studio.refine.v1`: `endpoint`, `model`, `key`, `thinking` (default off), `web` (default on), `localFirst` (default on), `autoRoute` (default on).

For Godot tutor quick actions: a connected or built-in language model answers with the enriched Godot tutor context and system rules; when no model answers, the offline tutor replies from the lesson data and Godot 4.5 guidance (hints, error analyzer, quick topics). Offline replies are labelled as deterministic and never claim to have run Godot.

### 5.2 Built-in local engine

- `js/refine6/local-engine.js` defines a curated catalogue of license-verified GGUF models. The listed recommended entry is Qwen3.5-4B Q4_K_M (3.03 GB file), 8192 recommended context, 600 s idle unload.
- `pickNativeModel` picks the preferred installed model, else the recommended installed model; it does not download models.
- The Rust bridge (`src-tauri/src/local_ai.rs`) loads a model on demand and unloads it on request, after the idle timeout, or on app exit. Nothing reports a model as loaded unless the bridge says so.
- No local model was loaded or benchmarked for this report.

### 5.3 Task-aware model scoring (Refine AI 6 Studio)

`js/refine6/router.js` is a deterministic classifier and scorer:

- `classifyTask` assigns tasks: `general`, `quick`, `code`, `math`, `reasoning`, `research`, `summarise`, `document`, with complexity and tool/web hints.
- `scoreModel` uses capability flags (completion, tools, vision, thinking), context length, RAM fit via `fitCheck`/`usableRamMb` (3 GB reserve), estimated model memory (an estimate, not a measurement) and optional measured pass rates. It does not guess tokens per second.
- `selectModel`: manual selection wins; in auto mode the highest-scoring model is chosen (`task-fit` or `best-available`).
- `recommendModels` returns size classes 1B–2B through 13B–14B with honest memory estimates and trade-offs.
- Where used: Studio routing preview (`js/refine6/studio.js` → `pickChatModel`), not the side-panel `routeRefineRequest` above. The Godot side-panel tutor therefore does not use this scorer directly.

## 6. Streaming, Stop, Pause and Resume

| Feature | Status | Evidence |
|---|---|---|
| Provider-layer streaming | Implemented in Refine AI 6 provider/engine code | `js/refine6/providers.js` (`openAiChat` with `shouldStream`/`onToken`, SSE reader), `js/refine6/native-service.js` (`onToken`), `js/refine6/providers.js` metadata `streaming: true` |
| Side-panel token streaming | Not implemented | `js/refine.js` `postModel` uses `response.json()` and `remoteAnswer` renders the finished reply; the panel shows a typing state rather than fake token progress. `nativeChat` in `nativeSideAnswer` is called without `onToken`. |
| Stop | Implemented | `#refineStop` button, `AbortController`; stops connected requests, local/native answers and abortable waits; shows “Stopped by you.” |
| Pause / Resume | Not implemented, not faked | No Pause control exists in the panel. There is no claim that inference paused while still generating. |
| Caching of repeated asks | Implemented | `answerCacheKey` / `findCachedAnswer` with 6-hour TTL and size cap (repeated identical asks avoid a new model request). |

## 7. Godot tutor context changes (why payloads stay small)

- `tutor-context.js` adds `buildTutorContext(lesson, extra)`, an allowlist builder that copies lesson id/title/stage/stageTitle/topic/objectives/revision objectives plus only supplied learner code, last error, project, section and answer state. Lesson body, quiz answers, practice solution, history, profile and saved progress are dropped.
- `tutor-prompts.js` keeps the existing legacy `code` field dropped and uses `learnerCode` and `lastError` instead; clips code to 700 characters, errors to 320 characters, context block to 1,400 characters when the new fields are present (800 otherwise).
- `buildGodotProjectTutorContext(project, lesson, live)` in `tutor-context.js` supplies Godot project workspace context: the saved edited GDScript copy as `learnerCode`, an optional pasted Godot error as `lastError`, and static-check failure reports explicitly prefixed "Static check report (not Godot output)". Untouched starter code is not sent as learner code. The context is labelled "Godot project workspace" and Python project context is unchanged.
- The Godot lesson practice view has no code editor, so code or error text there is pasted into the tutor chat; automatic capture happens in the Godot project workspace.
- Quick actions add `hint-2`, `hint-3`, `hint-full` and `godot-error` for Godot lessons only. The offline replies, error analyzer and 10 quick-help topics are deterministic and tested in `tests/learning-tutor.test.mjs` (22 tests).

## 8. Recommended next measurements (not done here)

1. Run a live benchmark on a machine with a loaded local model and record first-token latency and tokens/second for Godot prompts.
2. Measure model RAM/CPU/GPU use during a real lesson session with the native engine.
3. If token streaming is added to the side panel, measure time-to-first-token as seen in the UI, not just server latency.
