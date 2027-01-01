# Refine AI 6 — architecture and guide (version 2.8.0)

Refine AI 6 is the local-first AI studio inside Code Companion. From 2.6.0 the assistant
is a **real local language model** (Qwen3.5-4B) running through a **llama.cpp worker that
the app bundles and owns**. Conversation is LLM-first; course material is optional
supporting context in Study mode only. The rebuild report with measurements, the 14
conversation checks and the benchmark comparison is in
[REFINE_AI_6_REBUILD.md](REFINE_AI_6_REBUILD.md).

## Built-in engine

| Part | Detail |
| --- | --- |
| Model | `Qwen3.5-4B-Q4_K_M.gguf` from `ggml-org/Qwen3.5-4B-GGUF` (official GGUF of `Qwen/Qwen3.5-4B`), Apache-2.0, 4B parameters, 3,032,091,584 bytes |
| Checksum | SHA-256 `217002fa8008ef4fc6d548353a3aebef055a96e6ff8e0e2c0953ef8254a89c14` pinned in `js/refine6/local-engine.js` and checked again in Rust after download |
| Runtime | llama.cpp win-cpu-x64 build **b13815**, bundled subset in `src-tauri/binaries/llama/` (27 files, 53 MB) and installed as the Tauri resource folder `llama/` |
| Worker | `llama-server.exe` started on demand by `src-tauri/src/local_ai.rs`; never at app startup |
| Network | Worker listens on `127.0.0.1` with a random free port and a random per-session API key; `--no-webui --jinja --reasoning-budget 768 -ngl 0`. The 768-token budget is used only when a request enables thinking; normal chat sends `chat_template_kwargs: { enable_thinking: false }` |
| Lifecycle | Load on first message or the Load button; unload on request, after the idle timeout (default 600 s, polled every 5 s), or when the app exits (`RunEvent::Exit → local_ai::shutdown()`); a Windows Job Object with `KILL_ON_JOB_CLOSE` guarantees the worker dies with the app |
| Storage | `%APPDATA%\Code Companion\models` (override with `REFINE_MODELS_DIR`); model catalogue lives in `js/refine6/local-engine.js` |
| Download | `local_engine_download` streams from `huggingface.co` / `hf-mirror.com` only, writes `.part` then renames after a SHA-256 match, and stores a `.gguf.json` sidecar with source, licence and hash; progress is visible and cancellable |
| RAM | The Models tab shows `systemAvailableRamMb` before/after load (measured change) and an estimate (weights × 1.06 + 380 MB worker + KV cache for the context size) |

The browser frontend never talks to the worker directly to start it. Rust returns the
endpoint and session key in the engine status; the native provider kind then sends
OpenAI-compatible `/v1/chat/completions` requests to that loopback address.

## Frontend modules (`js/refine6/`)

| Module | Role |
| --- | --- |
| `providers.js` | One OpenAI-compatible adapter for the internal `native` kind plus external `llamacpp`, `lmstudio`, `openai`, `openrouter`, `custom`. SSE streaming, tool calls, embeddings (external only), health, model discovery. Native requests default to `chat_template_kwargs: { enable_thinking: false }` unless a caller enables thinking. Honest error codes: `invalid`, `network`, `http`, `cancelled`, `not-supported`. |
| `local-engine.js` | Model catalogue (one pinned entry), `mergeModels` (installed/verified/size checks), `pickNativeModel`, RAM estimate, status normalisation, and bridge calls `local_engine_*` through `cc/bridge.js`. |
| `native-service.js` | `ensureNativeModel` (load on demand, honest `NO_MODEL` / `LOAD_FAILED` errors), `nativeProvider`, `nativeInstalled`, `nativeChat` (busy mark on/off around the agent loop). |
| `identity.js` | Detects identity questions, builds the identity from runtime status, writes `identityAnswer`, `runtimeLabel` and `identityPromptBlock`. No identity fact comes from the model's memory or the web. |
| `prompt.js` | `buildSystemPrompt` (General default, Study optional, identity block, research/KB/course/memory blocks, tools rule, untrusted-data rule, confusion follow-up rule, strict no-narration and exact-format rules) and `trimConversation`. |
| `tool-policy.js` | `selectTools(prompt, enabledTools, { hasDocuments })` chooses the tools offered for one message: an explicit tool request, arithmetic, date questions, CSV/TSV/JSON data, the user's documents, saved memory, Python code or web cues. Ordinary chat gets no tool schemas. |
| `studio.js` | The eight-tab studio: LLM-first chat, model manager, knowledge base, research, tools, memory, training and benchmarks. |
| `agent.js` | Agent loop: native tool calls with a plain-text fallback, at least 512 tokens for tool turns, duplicate-call protection, a forced plain final answer with tools removed on the last step or after a repeated call, and per-request `thinking` for the built-in engine. |
| `conversation.js` | Deterministic intent router shared by the studio and side panel: greetings, thanks, farewell, single words, model identity, confusion, maths questions, general questions, "help me with this script", "can you calculate this?" and specialised course/tool requests. General intents never run course retrieval, and quick replies do not load the model. |
| `attachments.js` | Studio image pipeline: file validation (JPEG, PNG, WebP, GIF, up to 4 MB), 1280 px JPEG preview, OpenAI-style image content parts, and the capability gate that refuses text-only or unverified models. |
| `router.js`, `hardware.js`, `kb.js`, `kb-parse.js`, `research.js`, `tools.js`, `memory.js`, `context.js`, `training.js`, `benchmark.js`, `bench-suite.js`, `settings.js`, `studio-helpers.js` | Task routing hints, hardware readings and assessment, knowledge base, web research, checked tools, memory, context packing, LoRA/QLoRA helpers, benchmark suite (`refine6-4`) and storage, settings normalisation, secret redaction and UI helpers. |

## Tabs and behaviour

### Chat

- **General** is the default assistant mode. Course retrieval is off. Greetings, slang,
  single words, general knowledge, code help, writing and follow-ups go to the model.
- **Study** adds up to three relevant course passages from `retrieveCourse` in
  `js/refine-local.js` as optional context. The prompt tells the model to ignore
  unrelated passages and answer normally.
- **Identity questions** ("What model are you?", "No, what's your model? Refine AI?",
  "refine ai", "who are you") are answered deterministically from the runtime status:
  app name, loaded model, parameters, quantisation, source, licence, context size and
  the llama.cpp build. With no model loaded the answer says so. The same identity block
  is injected into the system prompt so the model repeats the truth if asked in its own
  words.
- **No model installed:** chat shows an honest message naming the recommended model and
  where to download it. There is no rule-engine substitute and no course-gate refusal.
- **Context:** `buildContext` packs system, memory, knowledge, research and trimmed
  history inside the context token budget (`contextTokens`, default 8192). The model is
  loaded with the same context size.
- **Tools:** the tools enabled in the Tools tab (calculator, datetime, kb_search,
  memory_search, web_search, web_fetch, data_query, python) are offered per message
  through `selectTools`. Ordinary questions get no tool schemas, so the model answers
  directly in a few seconds. A tool is offered when the message names it ("use the
  calculator tool") or clearly needs it (arithmetic, dates, CSV/TSV/JSON data, the user's
  documents, saved memory, Python code, web cues). Tool results are treated as untrusted
  data. A repeated call or the last allowed step forces a plain final answer.
- **Think:** when the Think box is ticked, the request sets
  `chat_template_kwargs.enable_thinking = true` and the worker may spend up to 768 tokens
  reasoning before it answers. The reasoning text is not shown. With Think off, the same
  worker answers directly. On this CPU a Think reply takes about 40–90 seconds; short
  questions without Think answer in about 1–5 seconds.
- **Stop** aborts the request; a cancelled stream reports "Stopped." and leaves the
  worker healthy.
- **Header** shows `Refine AI 6 · no model installed`, `Refine AI 6 · no model loaded`
  or `Qwen3.5-4B (Q4_K_M) · llama.cpp b13815` from the live engine status. The chat bar
  has the General/Study switch and an engine chip that opens Models.

### Models

- Built-in engine card: runtime name/build, bundled state, models folder, live system
  memory, default engine switch (Built-in engine / External provider), Refresh.
- Loaded model card: file, details, source, context, backend, threads, load time, PID,
  estimated and measured RAM, idle countdown, endpoint, Unload and free RAM.
- Catalogue card: recommended model with source, licence, SHA-256 prefix, RAM estimate,
  install state (`not installed` / `installed` / `installed · verified`), Download with
  progress bar and Cancel, Load, Use for chat, Remove.
- Engine settings: context window (1024–32768, default 8192) and idle unload timeout
  (0–86400 s, default 600). A new context size applies at the next load.
- This computer: OS, arch, CPU threads, total and available RAM from the Rust backend.
- External provider (optional): llama.cpp server, LM Studio, OpenAI, OpenRouter or a
  custom OpenAI-compatible API, routing preview, connection test and model discovery.
  External endpoints never include the built-in engine; embeddings are only offered by
  external providers.

### Knowledge, Research, Tools, Memory, Train, Bench

- **Knowledge:** import text, Markdown, code, HTML, DOCX and best-effort PDF; BM25 or
  hybrid search with citations. The built-in engine has no embedding route, so the
  knowledge tab reports keyword search unless an external embedding provider is chosen.
- **Research:** Brave, Tavily, SearXNG or a custom JSON endpoint with `robots.txt`
  checks, SSRF blocking and untrusted-content handling. Without a key the tab shows the
  real missing-provider error; no sources are invented.
- **Tools:** eight schema-checked tools with timeouts and permissions; the agent loop
  supports native tool calls and plain-text tool-call recovery.
- **Memory:** add, edit, forget, export and import long-term memories.
- **Train:** dataset validation/splitting and real LoRA/QLoRA jobs through PEFT when
  Python and the packages are installed; otherwise the probe explains what is missing.
- **Bench:** 59-item, 9-category suite (`refine6-4`) with deterministic graders, saved
  runs, comparison and text/JSON export. The default answering engine is the built-in
  local model; an external provider can be chosen if configured. Tools are offered per
  item only when the item asks for one or clearly needs it, and tool guidance is added
  only to items that are offered a tool. Thinking items get up to 768 thought tokens
  (worker `--reasoning-budget 768`); every item gets at least 300 answer tokens, and
  thinking items get 880. The bundled Python runner scores the code items. Measured on
  2026-12-31: **59/59 (100%)** on `refine6-4` (same 59 items), up from 58/59 on
  `refine6-3` (2.6.2); 0 skipped, every category full. The full run took 641 s because
  hard items now finish their thought. `res-02` now asks for the release year its
  grader already required. Details are in [BENCHMARK_REPORT.md](BENCHMARK_REPORT.md).

## Old side panel

`js/refine.js` keeps the study panel for course answers, quizzes, work plans and code
review. Since 2.6.2 `localAnswerSmart` first runs `classifyConversation`: greetings,
thanks, farewells, "help me with this script" and "can you calculate this?" get a direct
reply, single words and general questions skip the course matcher and go to the model
when it is installed, and only specialised requests keep the course helper. Identity
questions stay deterministic from runtime metadata.

## Checks

```bash
npm test                      # 323 unit tests + local model training check
npm run test:refine6          # studio/engine/native/prompt/identity/conversation/attachments tests (12 files, 189 tests)
npm run test:refine6-ui       # headless Edge studio check (engine bridge simulated, no external requests)
npm run test:refine6-live     # real model: 14 conversation inputs, tools, streaming/cancel, course, live web_fetch
npm run bench:refine6-native  # real 59-item benchmark on the built-in engine
npm run measure:ram           # real worker memory lifecycle: loaded, generating, after, unloaded
npm run test:rust             # cargo test (includes the engine manager and Job Object test)
# full Rust manager round trip against the installed model:
# REFINE_REAL_ENGINE_TEST=1 node scripts/cargo.mjs test real_worker_load_chat_unload_roundtrip -- --ignored
npm run app:installer         # release exe + setup installer with the bundled llama.cpp resources
```

`test:refine6-live` starts the bundled worker with the installed model, or uses a running
worker when `REFINE_LIVE_ENDPOINT`, `REFINE_LIVE_API_KEY` and `REFINE_LIVE_MODEL` are set.
`bench:refine6-native` takes the same variables and `REFINE_BENCH_OUT` to save the raw run.

## Limits

- **CPU only.** The bundled runtime is the CPU build with `-ngl 0`; GPU acceleration is
  not bundled or tested.
- **Worker, not in-process libllama.** Inference runs in an app-owned `llama-server`
  child process controlled by the Rust manager. The model still loads only on demand and
  stops with the app.
- **Speed on CPU.** Generation measured around 6–12 tokens per second on this PC; long
  answers and tool loops take tens of seconds. Prompt processing adds latency.
- **4B model knowledge and reasoning.** A 4B model can be imprecise on niche facts and
  slang nuance. `rea-03` (bat-and-ball) passed in both the baseline and the final run;
  the datetime weekday tool fixed weekday arithmetic (`rea-04`). `rea-07` failed at the
  256-token budget and passed with 768 in both the focused run and the 59/59 full run;
  one run is not a guarantee that it never varies. Think helps reasoning but is slow on
  a CPU: 40–80 s for the hard items. Web research needs a search provider key.
- **Web search key.** Live web research through a search provider needs a Brave, Tavily,
  SearXNG or custom endpoint; keyless live page reading works through the web_fetch tool.
- **Vision.** The built-in model is text-only and refuses images honestly. Studio image
  attachments are sent only to an external provider whose discovered model reports
  vision support; no vision-capable model was available on this PC for an end-to-end
  test.
- **Training.** LoRA/QLoRA helpers are unchanged; a fine-tuned adapter is not loaded
  into the built-in worker automatically.
- **Model scope.** Only the pinned Qwen3.5-4B entry is in the catalogue; other files the
  user places in the models folder are detected and listed as unverified local files.
