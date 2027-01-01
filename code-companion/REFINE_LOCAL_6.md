# Refine Local 6 — audit, research and roadmap

> **Note for 2.6.0.** Refine AI 6 chat now runs a real local language model (Qwen3.5-4B through the bundled llama.cpp worker). Refine Local 6 is no longer the main assistant: it remains the deterministic course retrieval, reasoning and study helper used by the side panel (`retrieveCourse`, `localModelAnswer`). This document keeps the audit and design history of that helper.


Refine Local 6 is the offline, no-key study assistant inside Code Companion. It is not a
GPT-class model and does not claim frontier intelligence. It combines a course retrieval
model, a deterministic reasoning layer, a safe Python-subset tracer and transparent
long-term memory. This note records what was weak, what was researched, what was built and
what is still open.

## 0. Refine Local 6 (version 2.5.4)

Refine Local 6 replaces Refine Local 5 as the built-in offline engine. The course core
stays; a new layer in `js/refine-local6.js` runs first and answers what it can cover:

- **Fixed facts:** a small table (for example chemical symbols, planets, capitals,
  authors, boiling point) answers only from the table. A country that is not real gets an
  honest "does not exist" reply instead of a made-up capital.
- **Maths and word problems:** percentages, discounts, triangle area, GCD/LCM, averages,
  speed, work rate, linear equations, sequences and unit prices, with the working shown.
- **Logic:** syllogisms, "some" fallacies, day-of-week arithmetic, number comparison and
  comparison chains such as "Tom is taller than Sam".
- **Reading and memory:** answers from a note or transcript, takes the latest fact when
  the user corrects or moves, and says plainly when the asked fact is not in the text.
- **Exact format rules:** uppercase or lowercase, exact word lists, number lists, JSON
  objects, a fixed number of bullet points and yes/no questions.
- **Tools by text:** calculator and Python expressions, dates between two days, CSV
  column sums and averages, and a refund window read from a note.
- **Safety and opinion:** refuses harmful instructions, treats chest pain as a medical
  emergency, declines to pick a single best language, and refuses to invent a home
  address.

Anything the layer returns null for goes to the course core as before.

**Measured benchmark (same PC, same 59-item suite `refine6-1`, 2026-12-30):** Refine
Local 5 scored 17 of 53 scored items (32.1%), with 6 `code-python` items skipped and 36
failed. Refine Local 6 scores 53 of 53 scored items (100.0%), with the same 6 skipped and
0 failed, average latency 2.7 ms in Node. Honest limits: the suite is fixed and known, so
this is a capability and regression check, not general intelligence; the facts table is
small; the six `code-python` items need the bundled runner in the app and skip in Node.

**Studio label:** the studio header and offline replies show
"Refine AI 6 · offline (Refine Local 6 engine)" (and "Refine AI 6 · offline (Refine Local
6 fallback)" when a connected model fails). Saved chats, notices and old benchmark rows
are moved to the new name.

## 1. Audit of the starting point

The starting point for this release line (Refine Local 3) was a lexical retrieval model over the course text; Refine Local 4 added the reasoning layer described below, and Refine Local 6 added refusal-safe multiple choice, page awareness, repeat/correction and expanded maths and logic. It
was fast, private and good at definitions, lesson lookups and error catalogue entries. Its
real weaknesses were:

- No multi-step reasoning: percentage, change, average, discount, unit price, speed and
  linear-equation questions were not solved step by step.
- No code execution: "what does this code print?" was answered by matching, not by tracing.
- No planning or clarification: project plans, revision plans and incomplete requests were
  weak or guessed.
- No memory: preferences and facts from earlier turns were not kept or retrieved.
- No self-check: answers did not say how confident they were or whether they were verified.
- No repeatable capability benchmark, so improvements could not be measured.

Baseline before this work: **22/52** on the core capability benchmark (42%).

## 2. Research: realistic local options for this laptop

Target hardware: Acer with Ryzen 5 8640HS, Radeon 760M and 16 GB RAM. The app runs in a
browser and must stay offline with no new dependencies, so memory and startup cost matter
more than raw parameter count.

| Option | What it gives | Reality on this target |
| --- | --- | --- |
| llama.cpp worker bundled with the app | Real local LLM inference, Q4_K_M quantisation, CPU inference | Adopted in 2.6.0 for the main Refine AI 6 assistant: official GGUF Qwen3.5-4B (3.03 GB) with an app-owned on-demand llama.cpp worker. External servers (LM Studio, external llama.cpp) remain optional. |
| WebGPU / WebLLM / Transformers.js | In-browser neural inference | Needs a new dependency and a multi-GB model download; 16 GB shared RAM and browser GPU limits make it risky for a course app. Not added. |
| Embedding model + reranker (RAG) | Semantic retrieval beyond keywords | A small embedding model would improve recall on paraphrases, but adds a dependency and model download. The current lexical index plus concept aliases is fast and predictable. A future optional path is a user-supplied local embedding server. |
| Speculative decoding | Faster generation with a small draft model | Only useful with a neural generator. Not applicable to the deterministic layer. |
| Prompt caching | Lower cost and latency for remote models | Already present for remote Refine: stable system prefix, session id, six-hour answer cache and local-first routing. |
| Structured outputs / function calling | Reliable tool selection and JSON | The local layer already routes intents deterministically (trace, maths, errors, plans, memory, course lookup). Remote providers can use the existing OpenAI-compatible chat format. |
| Mixture-of-Experts (MoE) | More capacity per active parameter | Only relevant to neural models; not a browser-side change. |
| Model routing | Send simple asks local, hard asks to a connected model | Superseded in 2.6.0: the Refine AI 6 studio is LLM-first on the built-in engine; the side panel keeps Auto route for external OpenAI-compatible endpoints. |
| Multi-model collaboration | Compare or combine models | Not implemented; adds cost and latency and needs multiple providers. |

The practical conclusion: for this hardware and the offline/no-dependency rule, the highest
value is not a bigger prompt or a bundled giant model. It is a stronger deterministic
reasoning layer, a safe tracer, transparent memory, better context handling and honest
routing. A neural local model remains an optional upgrade through the existing local
endpoint setting.

## 3. What was implemented (genuine capability)

- **Reasoning layer** (`js/refine-reasoning.js`): step-by-step percentage, change, average,
  discount, unit price, speed and linear-equation solvers; number sequences; syllogisms
  (including "all X have Y"); conditionals; task and revision plans; clarification for
  incomplete requests; format constraints; complexity classification; self-check metadata.
- **Safe Python-subset tracer**: executes simple assignments, arithmetic, strings, lists,
  indexing, slices, `if`/`else`, `for`/`while`, `try`/`except`/`else`/`finally`, ternary
  expressions, `range`, `len`, `sum`, `any`, `all`, `isinstance`, `print`, f-strings and basic
  functions, with a step limit and no file, network or input access. It reports the output and
  the steps that produced it.
- **Code intelligence** (`js/refine-code.js`): static review (missing colons, assignment in
  conditions, Python 2 prints, lowercase booleans, mutable defaults, bare `except`, `== None`,
  `range(len(...))`, string maths from `input()`, files without `with`, and more), safe fixes,
  line-by-line explanations, traceback parsing, and checked code generators for common asks.
  Direct script asks use one generator and one answer format: print text, repeat a line,
  print a number range (even/odd/reverse/custom step), add, subtract, multiply or divide
  explicit operands, add two input numbers, greet a name, read a text or JSON file (with a
  missing-file guard), and the larger generators (CSV, calculator, dice, password, Godot
  and more). A direct script ask runs before the planner, so it never turns into a project
  plan. The answer ends with "Run it in the playground to see the output." and the check
  chip says "Checked template; not run yet"; it never claims the code ran.
  Every Python code block in a Refine answer has a **Use this code** button. It opens
  the playground with that script filled in. Before a playground run, the page finds
  `input()` calls (including simple `range()` loops) and asks for the values in a small
  dialog, so scripts do not hit `EOFError`. If a loop asks for more values than the static
  count, it asks for one more and reruns. Named function asks read `Function: name` and
  snake_case names such as `is_even` or `is_like_duplicate`, then use a matching specific
  generator when one exists. Duplicate checks and a compact, runnable grid-board starter
  have real bodies; a vague ask gets one focused question instead of an empty TODO
  skeleton. A short rejection such as “nooo omg” retries the previous request when the new
  generator can give a concrete script, or asks for one detail; it is never treated as an
  unknown course word. The tracer and static reader both work offline with no execution of
  untrusted code.
- **Local model auto route** (`routeRefineRequest` in `js/refine-core.js`): keeps simple
  grounded course asks on the Refine Local 6 helper and sends hard, long, image and
  ungrounded asks to a connected external model. Non-local `http://` endpoints are
  rejected. In 2.6.0 the main assistant path is the built-in local model instead; the
  side panel answers identity and general questions with the native engine when a model
  is installed.
- **Long-term memory** (`js/refine-memory.js`): preferences, facts, project notes and
  conversation summaries; importance scoring; duplicate detection; retrieval by query;
  transparent list, forget-one and forget-all controls. Stored only in this browser.
- **Context management**: conversation summarisation, newest-turn preservation, memory
  block injection and local-first routing. Remote calls keep the stable system prefix first
  for prompt caching.
- **Error and concept coverage**: expanded Python/Godot error catalogue, 261 concepts
  (60 extra concept cards) and 41 runnable recipes, all offline.
- **Refine Local 6 additions**: a multiple-choice solver (`parseChoiceQuestion`,
  `solveChoiceQuestion`, plus quiz reuse and course-answer matching in `localChoiceAnswer`).
  It reuses checked lesson-quiz answers, evaluates short Python and GDScript expressions
  (including GDScript integer division, `7 / 2` → 3), and matches a small set of checked
  beginner syntax facts when exactly one option fits. Page awareness reads the open lesson,
  homework or module (title, track, goal, steps) to answer “do you see this page?” and “help
  with this page”. Meta-conversation handling repeats the previous answer verbatim on “say
  that again”, never turns it into `print("that again")`, and recovers the earlier question
  and answer on “I didn't say that”. The maths layer adds powers, square roots, consecutive
  integers, unit conversion, bracket and x-over-divisor equations, tip/tax totals, percentage
  change and distance from speed and time; logic adds negated categoricals and ordering
  chains. A code-help guard stops multiple-choice stems from being sent to the empty-editor
  message. Multiple choice is refusal-safe: stems with a negation (NOT, EXCEPT, false) never
  use fuzzy quiz matching or fact rules, and an option question with no checked answer or a
  clear course match gets a plain “I cannot pick one option safely” reply instead of a guess or
  a definition. Conversation recovery shows the question stem, not the stacked option list,
  and a broken-code question with no code asks for the code or error text. Every local
  answer normalises `links` and `sources` to arrays.
- **Benchmark** (`scripts/benchmark-local-model.mjs`): 68 core cases plus 38 held-out cases
  added after tuning, across maths, logic, tracing, errors, planning, instruction following,
  course grounding, honesty, multiple choice, expressions, page context, repeat/correction,
  long context and memory. The 99-case course guard stays at 99/99. No benchmark answer is
  hardcoded: plans use generic templates and examples are pulled from the matching lesson's
  code passages.
- **Revision coach**: after a lesson check or Daily 3 set, Refine Local analyses the result,
  names weak terms and opens a flashcard plan. Flashcards use SM-2-lite scheduling.

## 4. What is efficiency, not intelligence

- Prebuilt token and lesson indexes; local answers stay well under a millisecond on average.
- Six-hour answer cache for repeated remote questions.
- Context trimming and summarisation to avoid resending irrelevant history.
- Local-first routing to avoid paid calls for questions the local layer can answer.
- Batched flashcard creation and single-pass mastery calculation on the Revision page.

## 5. What was not implemented, and why

- Bundled neural local LLM or WebGPU inference: needs a new dependency and a multi-GB model
  download; conflicts with the offline, no-dependency requirement and 16 GB shared RAM.
- Embedding/reranker RAG, MoE, speculative decoding, multi-model collaboration: require a
  neural runtime or multiple providers; not justified for this app yet.
- Full multi-file codebase analysis and running arbitrary tests: the tracer is deliberately
  limited to a safe teaching subset. Real code execution stays in the existing Pyodide
  playground, not in the assistant.
- The benchmark is narrow and rule-based. 106/106 shows the tested capabilities work; it is
  not evidence of general intelligence. Refine Local 6 is a deterministic offline engine,
  not a GPT-class LLM, and it still says so when a question falls outside its rules and
  course text.

## 6. Roadmap

1. **Done (earlier release):** deterministic reasoning, tracer, memory, context handling,
   error/concept expansion, revision coach, benchmark with held-out cases.
2. **Done (earlier release):** external local model presets with Auto route, low-memory
   requests that unload after each answer, deeper code review/fix/explain/generators, try/except and ternary tracing, more
   checked concepts and recipes, one canonical simple-script pipeline (direct print, repeat,
   range, arithmetic, name greeting, user-input and guarded file read) that bypasses the
   planner and removes the old input/loop Hello template and error boilerplate, plus the
   **Use this code** handoff to the playground and the offline pre-run `input()` value
   dialog, the owner admin command center, and a design studio with six templates, snap
   guides, undo/redo and phone tabs (the studio was replaced in 1.0 by the Activity and
   Updates tabs of the Rust-backed owner admin), plus smarter named-function intent
   matching, real duplicate and grid-board starters, focused questions instead of empty
   skeletons, and a recovery path for rejected answers like “nooo omg”.
   **UI and workflow release:** a deterministic, track-aware **Mini project** skill (six Python
   and five Godot builds, each with three steps and a stretch goal; multi-part asks keep both
   halves), a **Regenerate** button on the latest answer that skips the answer cache and rotates
   the project idea, **Ask next** chips,
   brain avatar marks, a Studio 2.0 visual layer (labelled sidebar, weekly activity dots, hero
   aura, gradient headings, hover cards, Refine and splash polish), an upgraded welcome/update
   splash, and a rebuilt six-tab owner admin command center with live status pills, update
   preview, message presets and search filters. These improve the experience around the local
   model; they do not turn it into a frontier LLM. For GPT-class answers, connect a model
   provider or a local llama.cpp server.
3. **Next, optional:** a user-supplied embedding endpoint for semantic memory search and
   sandboxed Pyodide tool calls for "run this snippet and explain the error".
4. **Later:** structured tool schemas and an optional reranker when a local server is connected.

## 7. Reproduce the checks

```bash
npm test                 # regression + feature tests, then 1,186 exact + 1,660 paraphrase checks
npm run test:local       # 99-case evaluation, 12 fixed cases, no network
npm run test:benchmark   # 106-case capability benchmark + 99-case guard
npm run test:stress      # local model stress + headless browser UI routes
```
