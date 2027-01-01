# Code Companion — Refine AI 6 quality report (2.7.0)

Refine AI 6 is a local-first assistant inside Code Companion. It is not one model: it is
an application layer that (a) classifies the request, (b) chooses what tools and context
the request needs, (c) runs a local llama.cpp worker or an optional remote provider, and
(d) renders and stores the conversation. This report covers the pure-JS decision layer
changed in 2.7.0 and records the tests and benchmark that were actually run.

## 1. What the assistant must get right (and how the code does it)

| User input | Expected behaviour | Where it is decided | 2.7.0 status |
|---|---|---|---|
| "Hey!" | Natural greeting; no web search, no tools | `router.js` `SMALL_TALK`, `needsWebResearch()` false; `tool-policy.js` no tool | Fixed/guarded (casual time-word false triggers removed) |
| "Chicken" | General chat; ask for context; no forced retrieval | `classifyTask()` general, no research/tool match | Verified by rules and tests |
| "Refine AI" | App context; not a web lookup | `identity.js` + app identity block | Verified |
| "What model are you?" | Explain the real active model and runtime | `identity.js`: `isIdentityQuestion()` true, `identityAnswer(status)` built only from live engine status | Hardened (identity route no longer hijacks "what are you doing") |
| "I don't understand" | Explain the previous subject differently; needs context | `context.js` recent turns + `prompt.js` follow-up guidance | Improved in prompt guidance (2.7.0) |
| "Help me with this script" | Ask for the script or review the code already in the thread | `prompt.js`: shared-code review rule; `router.js` code classification | Improved in prompt guidance |
| "How do I write hi in Godot?" | Godot/GDScript explanation, not a live lookup | `classifyTask()` code/general; `needsWebResearch()` false | Verified |
| "What is photosynthesis?" | Direct explanation, no retrieval | `STABLE_QUESTION` + `needsWebResearch()` false | Verified |
| "Calculate this" | Use the calculator only when the message has a real expression; otherwise ask what to calculate | `tool-policy.js`: arithmetic patterns need digits | Verified; multi-step rate/travel/unit-price problems now get the calculator |

The examples above are behavioural targets. The pure-JS tests assert the routing
decisions; they do not replace a live model run (see limits).

## 2. Improvements made in 2.7.0 (pure-JS core)

- **`js/refine6/router.js`**
  - `SMALL_TALK` guard: everyday chat with time words ("How are you today?", "What
    should I cook today?", "I'm tired right now", "What are you doing right now?",
    "Good morning!") no longer triggers web research. "Hey, what's the latest Python
    version?" still does.
  - Price-puzzle guard: maths word problems with numbers and "how much" (bat-and-ball)
    no longer trigger web research; real current price lookups still do.
  - `classifyTask()` no longer treats "What is the source of the Nile?" as research;
    real source requests ("Give me the sources for photosynthesis", "What are your
    sources?", "Find sources about tides") still are.
- **`js/refine6/identity.js`**
  - Removed the over-broad `\bwhat\s+are\s+you\b` pattern that captured "What are you
    doing right now?" / "What are you working on?" / "what are you up to?".
  - Added detection for "What is your name?", "Who made/created/built you?", "Are you
    ChatGPT/Claude/Gemini/…?", "Tell me about yourself" and exact "What are you?".
  - Answers come only from runtime metadata via `identityAnswer(status)`; the app never
    invents a model name. The prompt identity block states app name, active model,
    runtime and local/remote execution from real status.
- **`js/refine6/tool-policy.js`**
  - Multi-step rate, travel and unit-price word problems now earn the calculator ("60
    km/h for 3 hours, how far?", "2 eggs per cake, how many eggs for 7 cakes?", "5 litres
    per 100 km, how much fuel for 300 km?").
  - Reasoning puzzles stay tool-free: worker "at the same rate" puzzles, bat-and-ball and
    sheep-counting have no per-unit amount with a total question. Code asks skip the
    calculator unless the tool is named. Plain "How far is Paris from London?" gets no
    tools. Tools are offered only when enabled by the user and only when the tool is
    named or clearly needed; ordinary chat gets none.
- **`js/refine6/prompt.js`**
  - Follow-up guidance: "why?", "fix it", "and then?" reuse the recent answer/code/plan.
  - Shared code without a question gets a review and corrected version.
  - No filler apologies; no claiming to have run code/tests, read files or opened links
    without a tool result.
- **`js/refine6/research.js`**
  - `buildResearchBlock()` adds a "Sources that could not be loaded" section naming each
    source and reason (e.g. `[1] blocked.example.net (HTTP 403 Forbidden)`), labels
    failed notes "Note (page not read)" and keeps all retrieved text inside the
    untrusted-content fence.

Modules reviewed with no change needed: `tools.js` (calculator, datetime, data_query,
python bridge), `agent.js` (tool loop), `context.js` (context budget),
`research-extract.js` (page extraction). `conversation.js`, `memory.js`, `attachments.js`
belong to the runtime layer and were covered by their existing tests.

## 3. Conversation, context, attachments and model identity

- Conversation and memory: `conversation.js` stores conversations and image attachments
  in IndexedDB/local storage where available; `context.js` builds the context window
  within a token budget and keeps recent turns; `memory.js` stores explicit memories.
- Attachments: `attachments.js` validates type/size and previews; `providers.js` and
  `local_engine` decide what is sent. A text-only model receives the extracted text or a
  note; the prompt says not to claim to have seen an image it was not given. This
  behaviour was not changed in 2.7.0 and is covered by
  `tests/refine6-attachments.test.mjs`.
- Model/runtime identity: `identity.js` reads live engine status (`local` worker loaded
  or not, model id/name, provider id, runtime). The studio pill and chat footer show
  those real values only.

## 4. Tests and benchmark actually run

| Check | Result | Notes |
|---|---|---|
| `node --test tests/refine6-engine.test.mjs tests/refine6-research.test.mjs tests/refine6-tools.test.mjs tests/refine6-tool-policy.test.mjs tests/refine6-conversation.test.mjs tests/refine6-memory.test.mjs tests/refine6-routing-polish.test.mjs` | 128/128 passed (AI-core agent run) | Includes 7 new tests in `tests/refine6-routing-polish.test.mjs` |
| `npm run test:refine6` | 207/207 passed (recorded during 2.7.0 work) | 189 before this release + 7 new routing tests (`tests/refine6-routing-polish.test.mjs`) + 11 new tests added in the AI runtime/benchmark pass |
| `npm run bench:refine6` | Suite `refine6-4`, 59 items, 9 categories, 6 skipped, **100.0% scored accuracy**; latency avg 1.2–1.3 ms, p50 0 ms, p95 6.3–7.3 ms across two runs | Node benchmark of the pure-JS rule engine, not model weights. Skipped items `prog-02`…`prog-07` need a local Python runner |
| `npm run test:lessons` | 179/179 code outputs, 44/44 practice, 103/103 checks | Learning content unchanged; confirms no regression |
| Live model / native worker benchmark (`npm run bench:refine6-native`, `test:refine6-live`) | Not re-run for 2.7.0 | Latest recorded live run: 59/59 on `refine6-4` in 2.6.3 (see `BENCHMARK_REPORT.md` §6) |
| Refine AI UI checks (`npm run test:refine6-ui`) | 114/114 source (agent run; lead re-runs source and `dist/`) | 0 console errors, 0 external requests |

## 5. Honest limits

- The pure-JS benchmark measures the routing/harness layer with the project's built-in
  rule engine; a 100% scored result there is not a claim about any particular model
  weight file.
- The 6 Python benchmark items are skipped locally because no Python check runner is
  configured for the Node benchmark; they are not counted as passes.
- The latest live-model full-suite result (59/59, suite `refine6-4`) is from the 2.6.3
  record. 2.7.0 changed routing, prompts, tool policy and research formatting, so a new
  live-model run is recommended before publishing; it is listed as not verified in
  `RELEASE_CHECKLIST.md`.
- The routing fixes are deterministic rules, not a guarantee for every phrasing. New
  cases should be added to `tests/refine6-routing-polish.test.mjs`.
- Remote providers (OpenAI / OpenRouter) and web research (Brave / Tavily) require the
  user's own keys; no live remote call was made during this audit.
