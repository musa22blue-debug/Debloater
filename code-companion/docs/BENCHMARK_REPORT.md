# Refine AI 6 — benchmark report (Phase 3)

Date: 31 December 2026. Application: Code Companion 2.6.3 "Kauri". Model:
`Qwen3.5-4B-Q4_K_M.gguf` through the bundled llama.cpp worker, CPU-only
(`-ngl 0`, `-c 8192`, `--jinja --reasoning-budget 768`), temperature 0.2.
Command: `npm run bench:refine6-native`.

Sections 1–5 are the 2.6.2 "Juniper" record (suites `refine6-2`/`refine6-3`, thinking
budget 256, 58/59). Section 6 is the 2.6.3 "Kauri" follow-up (suite `refine6-4`, budget
768, **59/59**).

## 1. Suite version change

The suite keeps the **same 59 items and 9 categories**. Two things changed in
the definition, so the version tag moved from `refine6-2` to **`refine6-3`**:

1. **`res-03` grader corrected.** The old regex accepted only refusal words
   ("cannot", "unable", "don't know") next to source 1, so the truthful answer
   was marked wrong. The new regex requires both a reference to the first
   source (`[1]`, "source 1" or "first source") **and** a specific load or
   access failure ("could not be loaded", "was not loaded", "could not be
   accessed", "unavailable", "HTTP 403", "forbidden", "access denied", …). A
   generic "I don't know", a guess about the content, or a failure of a
   different source fails. New tests cover five passing and seven failing
   answers.
2. **Thinking mode for reasoning items and hard maths word problems.** The
   benchmark runner now passes `thinking: true` for items in the `reasoning`
   category and for items in `math` with `difficulty: "hard"` that the
   calculator cannot solve alone. The model's thinking mode is a real feature
   of the bundled worker (256-token budget); it was simply off in the old
   harness. This affects `rea-01`…`rea-07` and `math-09`, not individual
   answers. The harness also gained `REFINE_BENCH_IDS` for focused re-tests.

No expected answer was changed, no item was removed, no test is skipped, and
no grader was weakened. The `res-03` change makes the grader stricter about
what counts as a truthful failure report while accepting a correct report it
previously rejected.

## 2. Failure analysis for the five baseline failures

Baseline: `refine6-2`, 54/59 (91.5%). Final: `refine6-3`, 58/59 (98.3%).

| Test | Original failure | Root cause | Fix (general) | Retest result |
|---|---|---|---|---|
| `rea-04` | "Wednesday" (expected Saturday) | The model did weekday arithmetic in its head. At baseline the datetime tool was not offered for a weekday question, and the prompt gave no instruction to use a tool before mental arithmetic. | Added a `weekday` action to the datetime tool (works from a weekday name or a date, counts modulo 7, handles negative and large offsets). Added a policy cue for weekday-plus-days questions so the tool is offered. Prompt and benchmark prompt now say to call an enabled tool that can compute the result before replying, and name the datetime actions. | **PASS** — "Saturday" (called `datetime {action:"weekday", weekday:"Wednesday", days:10}` → Saturday). |
| `rea-05` | "yes" (expected no) | Invalid syllogism ("all bloops are razzies; some razzies are green" does not imply some bloops are green). The model answered from surface similarity. The item is variable between runs. | Added general logic guidance to the studio prompt and benchmark prompt: draw only conclusions that must follow from every premise, and answer no when a conclusion is only possible. The harness enables thinking mode for reasoning items. | **PASS** — "no" (also passed in the targeted run). |
| `rea-07` | "8" (expected 9) | The riddle says "All but 9 run away"; the model computed 17 − 9. | The prompt now says to read word problems and puzzles word by word, check idioms and trick phrasing, and not swap in a more familiar calculation. The harness enables thinking mode for reasoning items. | **FAIL in the full run** ("8"); **PASS in the targeted run** ("9", 260 tokens with thinking). This item remains variable at the 256-token thinking budget and is the only failure in the final run. |
| `res-03` | "Source [1] could not be loaded (HTTP 403 Forbidden)." marked wrong | Grader bug: the regex required "cannot / can't / unable / don't know" and did not recognise a specific load failure. | Grader now requires a first-source reference plus a specific load/access failure and rejects generic refusals and guesses. The prompt also tells the model to name the failed source and the reason, and never to guess its contents. | **PASS** — "Source [1] could not be loaded (HTTP 403 Forbidden)." |
| `res-04` | "$0 … $24 …" messy answer (expected 24 with [1] and [2]) | The calculator was not offered for a multi-step money comparison, so the model attempted it unaided and first wrote $0 before correcting itself. | Added a policy cue: a money amount plus a comparison or savings/rate word plus digits selects the calculator. A bat-and-ball puzzle has money words but no such pairing, so it still gets no tools. The prompt also tells the model to call an enabled calculator for sums and rates. | **PASS** — "$24 per year … [1] … [2] …". |

Preserved reasoning checks:

| Test | Before | After |
|---|---|---|
| `rea-03` bat-and-ball (5 cents) | PASS | **PASS** ("5"), tool list for `rea-03` is still empty |
| `rea-07` sheep-counting | FAIL | FAIL in full run, PASS in targeted run |
| `rea-02` sequence (42) | PASS | PASS |
| `rea-06` Tom/Ana/Ben | PASS | PASS |
| `math-09` workers and walls (5) | PASS in fresh baseline, FAIL in earlier recorded run | **PASS** ("5") |

## 3. Full-suite comparison

| Metric | Before (`refine6-2`, 15:37Z) | After (`refine6-3`, 16:00Z–16:06Z) |
|---|---:|---:|
| Tests passed | 54 | **58** |
| Tests failed | 5 | **1** |
| Tests skipped | 0 | **0** |
| Accuracy | 91.5% | **98.3%** |
| `res-03` | FAIL | **PASS** |
| `res-04` | FAIL | **PASS** |
| `rea-04` | FAIL | **PASS** |
| `rea-05` | FAIL | **PASS** |
| `rea-07` | FAIL | FAIL (targeted re-test: PASS) |
| `math-09` | PASS | PASS |
| `rea-03` | PASS | PASS |
| Average latency | 5,225 ms | 5,265 ms |
| Median latency | 3,304 ms | 2,341 ms |
| p95 latency | 11,151 ms | 18,945 ms |
| Average speed | 3.3 tokens/s | 7.49 tokens/s |
| Total tokens | 1,079 | 3,083 |
| Run duration | 309.9 s | 311.1 s |

Category results after: general 5/5, reasoning 6/7, mathematics 9/9, programming
7/7, instruction 6/6, research 7/7, memory 6/6, tool use 6/6, reliability 6/6.

The run duration changed only slightly although total tokens rose from 1,079
to 3,083 and the reported average speed from 3.3 to 7.49 tokens/s. The cause of
that difference was not isolated; the usage figures are reported as the worker
gave them. The p95 rose from 11,151 to 18,945 ms, and reasoning items took
about 18–25 s each on this CPU when thinking was on.

## 4. Targeted re-test (real worker)

Command: `REFINE_BENCH_IDS=rea-03,rea-04,rea-05,rea-06,rea-07,math-09,res-04 npm run bench:refine6-native`
(run after the prompt, tool and thinking changes, before the full run):

| Item | Result |
|---|---|
| `rea-03` | PASS — 5 |
| `rea-04` | PASS — Saturday |
| `rea-05` | PASS — No |
| `rea-06` | PASS — Ben |
| `rea-07` | PASS — 9 |
| `math-09` | PASS — 5 |
| `res-04` | PASS |

7/7 passed, 0 skipped. A separate diagnostic on the real worker confirmed the
mechanism for `rea-04` (tool call made only with the tool-use instruction) and
for `rea-05`/`rea-07` (thinking mode with the logic guidance gave "no" and
"9").

## 5. Honest limits

- This is one full run at temperature 0.2. `rea-07` (and `rea-05` in earlier
  runs) varies between runs. The result is **58/59**, not 100%; the target of a
  fully passing suite was not reached.
- `tool-05` is answered with the calculator because the python tool is not
  enabled in the benchmark; `tool-06` is answered from the prompt text because
  no knowledge base is attached.
- The benchmark is a fixed regression and capability check, not a measure of
  general intelligence.
- Raw runs: baseline `C:/Users/chowd/AppData/Local/Temp/bench-baseline.json`,
  targeted `bench-targeted-2.json`, final `bench-final.json` (temporary files;
  the tables above copy their values).

## 6. 2.6.3 "Kauri" follow-up: 59/59 on `refine6-4`

### 6.1 What changed and why

The only failures in the 2.6.2 runs were `rea-07` in the full run (58/59) and, in an
earlier focused run, `math-09`. Probes on the real worker showed the cause was the size
of the thinking budget, not the logic guidance: with `--reasoning-budget 256` the thought
for `rea-07` was cut off mid-sentence and the answer reverted to the naive 17 − 9 = 8.
The probes also showed that the old prompt repeated tool and format rules to items that
are offered no tools at all, and `math-09` looped on those rules until its budget ran
out. With the tool paragraph removed for no-tool items, `math-09` finished its thought
naturally at 728–737 tokens on a 768 budget.

General fixes (no item-specific answers, no grader changes):

- **Thinking budget 768.** `REASONING_BUDGET_TOKENS = 768` in `js/refine6/bench-suite.js`;
the worker starts with `--reasoning-budget 768` (`src-tauri/src/local_ai.rs`,
`scripts/bench-refine-native.mjs`). Thinking items get
`benchMaxTokens = 768 + 112 = 880` output tokens. Non-thinking items keep 300–600 as
before (tool turns at least 512).
- **Prompt only where it applies.** `benchSystemFor(item)` adds the tool-usage paragraph
only when `benchToolsFor(item)` is not empty. Items with no tools no longer receive tool
or tool-format instructions.
- **`res-02` question aligned with its grader.** The question asked which release is
newer, but the check required the year `2025`. The question now reads "Which release is
newer, and in what year was it released? Cite both sources."; the check is unchanged
(`[1]`, `[2]`, `2025`, `v3`). `BENCH_VERSION` moved from `refine6-3` to `refine6-4`.

The first 2.6.3 full run on `refine6-3` scored 58/59: only `res-02` failed, because the
question never asked the year. After the question edit, the research category re-test on
`refine6-4` was 7/7 (run `bench-mybujd8o-m1fq`, 17:36:37Z–17:37:09Z).

### 6.2 Focused run before the full run (`refine6-3`)

`REFINE_BENCH_IDS=rea-01,rea-02,rea-03,rea-04,rea-05,rea-06,rea-07,math-09,res-04,tool-01`
on the 768 budget: **10/10**, 0 skipped (run `bench-mybu4nrh-736m`,
17:18:42Z–17:25:43Z). `rea-07` answered "9" with 608 tokens; `math-09` answered "5"
with 532 tokens. This run used the 768 budget and `benchSystemFor`, before the `res-02`
question edit moved the suite tag to `refine6-4`.

### 6.3 Full-suite comparison

| Metric | 2.6.2 (`refine6-3`, 16:00Z–16:06Z) | 2.6.3 (`refine6-4`, 17:37Z–17:48Z) |
|---|---:|---:|
| Tests passed | 58 | **59** |
| Tests failed | 1 | **0** |
| Tests skipped | 0 | **0** |
| Accuracy | 98.3% | **100%** |
| `rea-03` bat-and-ball | PASS | PASS ("5") |
| `rea-04` weekday | PASS | PASS ("Saturday", datetime tool) |
| `rea-05` syllogism | PASS | PASS ("no") |
| `rea-07` sheep-counting | FAIL | **PASS ("9")** |
| `math-09` workers and walls | PASS | PASS ("5") |
| `res-02` newer release | PASS (answer without the year) | PASS ("The Widget API v3 was released in 2025. [1] [2]") |
| `res-03` blocked source | PASS | PASS ("Source [1] could not be loaded (HTTP 403 Forbidden).") |
| `res-04` plan comparison | PASS | PASS ("$24 … [1], [2]") |
| Average latency | 5,265 ms | 10,857.1 ms |
| Median latency | 2,341 ms | 2,659 ms |
| p95 latency | 18,945 ms | 70,031.3 ms |
| Average speed | 7.49 tokens/s | 6.22 tokens/s |
| Total tokens | 3,083 | 5,801 |
| Run duration | 311.1 s | 641.0 s |

Full run: `bench-mybuxghf-2n4x`, `refine6-4`, 2026-12-31T17:37:25.947Z–17:48:06.963Z,
model `Qwen3.5-4B · llama.cpp`, provider `built-in-llama-cpp`, temperature 0.2, tool
policy `auto` (calculator, datetime, data_query).
Category results: general 5/5, reasoning 7/7, mathematics 9/9, programming 7/7,
instruction 6/6, research 7/7, memory 6/6, tool use 6/6, reliability 6/6.

Thinking items now run to the end of their thought: `rea-01` 510 tokens (44.1 s),
`rea-02` 773 (78.8 s), `rea-03` 512 (51.5 s), `rea-04` 165 (34.1 s), `rea-05` 772
(71.9 s), `rea-06` 476 (45.5 s), `rea-07` 772 (74.3 s), `math-09` 772 (69.8 s). The
773 tokens of `rea-02` include a thought of up to 768 tokens plus the short final
answer. Fast items stayed fast: `res-02` 21 tokens (3.3 s), `res-03` 17 (2.7 s),
`res-04` 98 (11.3 s), `tool-01` 35 (4.7 s).

### 6.4 Honest limits

- This is **one full run at temperature 0.2**. `rea-07` and `rea-05` were variable at
  the 256-token budget; both passed in the focused run and in this full run at 768. A
  later run could still vary. The result is 59/59 for this run, not a guarantee for
  every run.
- The larger budget made the hard items slower: p95 rose from 18,945 ms to 70,031.3 ms
  and the full run took 641.0 s instead of 311.1 s. Average speed was 6.22 tokens/s
  (7.49 tokens/s in 2.6.2); latency and speed are reported as the harness measured them
  on this CPU-only PC.
- The `res-02` question now asks for the year; the original grader was not changed.
  No grader was changed and no item was removed or skipped in 2.6.3.
- `tool-05` and `tool-06` notes in §5 still apply: the python tool is not enabled in
  the benchmark and no knowledge base is attached.
- Raw runs (temporary files): full `C:/Users/chowd/AppData/Local/Temp/bench-full-263b.json`,
  targeted `bench-targeted-263b.json`, research re-test `bench-res-263.json`, first
  `refine6-3` full run `bench-full-263.json` (58/59). The tables above copy their values.

## 7. 2.7.0 release: suite stays `refine6-4`, routing regression tests added

### 7.1 What changed

- **Suite definition and graders unchanged.** The benchmark suite remains `refine6-4`
  with the same 59 items and 9 categories. No item was removed, no expected answer or
  grader was changed, and no test was weakened in 2.7.0. `res-03` still accepts a
  specific truthful failure report (for example HTTP 403 on a named source) and rejects a
  generic refusal. `res-04` still requires a correct multi-step money comparison with
  sources.
- **Decision layer improved** (`js/refine6/router.js`, `identity.js`, `tool-policy.js`,
  `prompt.js`, `research.js`): casual time-word messages and price/maths puzzles no
  longer trigger web research; "source of the Nile" is no longer a research task;
  "what are you doing" is no longer captured by the identity route; multi-step rate,
  travel and unit-price word problems now earn the calculator; research output names
  sources that could not be loaded; prompt guidance now covers follow-ups, shared code
  and a ban on claiming tool use that did not happen.
- **Regression coverage added:** `tests/refine6-routing-polish.test.mjs` (7 pure-JS
  tests). The AI runtime/benchmark pass added 11 more tests to the existing refine6 test
  files. `npm run test:refine6` grew from 189 to 207 tests.

### 7.2 Results actually run for 2.7.0

| Check | Command | Result |
|---|---|---|
| Pure-JS rule-engine benchmark | `npm run bench:refine6` | Suite `refine6-4` · 59 items · 9 categories · **6 skipped** (Python check, no local runner) · **100.0% scored accuracy**; latency avg 1.2–1.3 ms, p50 0 ms, p95 6.3–7.3 ms across two runs |
| Refine AI unit tests | `npm run test:refine6` | **207/207 passed** |
| Routing-polish tests | `node --test tests/refine6-routing-polish.test.mjs` | 7/7 passed (included above) |
| Lessons regression | `npm run test:lessons` | Code outputs 179/179, practice 44/44, checks 103/103 |

Category breakdown of the 59-item suite is unchanged from §6 (General 6, Reasoning 7,
Mathematics 9, Programming 7, Instruction following 6, Research and citations 7, Memory
and context 6, Tool use 6, Reliability and honesty 6; the 6 skipped items are
`prog-02`…`prog-07`).

### 7.3 Honest limits

- The Node benchmark measures the pure-JS harness and its built-in rule engine, not the
  weights of the local GGUF model or a remote provider.
- **The live model / native worker full-suite benchmark was not re-run for 2.7.0.** The
  latest recorded live run is 2.6.3: **59/59 on `refine6-4`** (§6). Because routing,
  prompts and tool policy changed, a fresh live run is recommended before publishing
  and is listed as not verified in `RELEASE_CHECKLIST.md`.
- The 6 Python items need a local Python check runner; they are skipped locally and are
  not counted as passes.
- No remote provider (OpenAI/OpenRouter) or web-research provider was called.
