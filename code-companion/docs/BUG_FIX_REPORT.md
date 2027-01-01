# Code Companion — bug fix report (2.7.0)

Defects found during the 2.7.0 audit and repaired in the code. Each item names the cause,
the fix and the evidence. Items that were reviewed and left alone are listed at the end.

## Learning

1. **Lesson "Ran an example" was ticked from lesson completion.**
   - Cause: the finish checklist read the lesson-complete flag, so marking a lesson
     complete (or opening it after completion) showed "Ran an example" as done.
   - Fix: `js/views/lesson.js` now keeps an independent `ranExample` flag that is set
     only when the Run button is pressed; the checklist reads `ranExample || practiceDone`.
   - Evidence: code review of `lesson.js` (flag at the Run handler, used in `paintFinish`);
     `npm run test:lessons` 44/44 practice, 103/103 checks.
2. **Timetable day toggles wrapped onto two rows, and ticking a lesson left the summary
   stale.**
   - Cause: day buttons were flex items without a fixed grid; ticking only updated the
     checkbox state, not week chips, plan percentage, finish date or stats.
   - Fix: 7-column day row in `cc-general-27.css`; `timetable.js` re-renders on tick so
     all derived values update, and restores focus to the same day button.
   - Evidence: screenshots before/after; UI overflow checks at 1280 px and 390 px.
3. **Playground example click could overwrite edited code silently.**
   - Cause: example handler replaced the editor value without checking for unsaved edits.
   - Fix: `js/views/playground.js` asks for confirmation when the editor has unsaved
     changes that differ from the example code.
   - Evidence: code reading; offline Python UI checks 2/2 still pass.
4. **Settings could set `aria-checked="undefined"` on the eye-schedule switch, and
   scroll-spy timers/listeners were not cleaned up.**
   - Cause: switch attribute read from an optional setting without a boolean fallback;
     unmount returned without clearing the interval and scroll listener.
   - Fix: fallback boolean and a cleanup return that clears interval, scroll-spy and
     update listener.
   - Evidence: code reading of `js/views/settings.js`; settings UI interactions pass.

## Refine AI core (all covered by `tests/refine6-routing-polish.test.mjs`)

5. **Casual messages that contain a time word started web research.**
   - Examples: "How are you today?", "What should I cook today?", "I am tired right
     now", "What are you doing right now?", "Good morning!".
   - Cause: `needsWebResearch()` in `router.js` treated "today"/"right now" as a request
     for current facts.
   - Fix: `SMALL_TALK` guard in `needsWebResearch()`; a greeting that asks a real fresh
     question ("Hey, what's the latest Python version?") still triggers research.
6. **Price and maths word puzzles triggered web research.**
   - Example: the bat-and-ball puzzle ("cost 1.10 in total … how much does the ball
     cost in cents?").
   - Cause: "how much … cost" matched the price lookup rule.
   - Fix: `PRICE_PUZZLE` guard (numbers + total/altogether/more than/cents/discount, no
     freshness word, no 202x year). "How much does an RTX 5090 cost?" still triggers
     research.
7. **"What is the source of the Nile?" was classified as a research task.**
   - Cause: `RESEARCH_WORDS` matched the bare word "source(s)".
   - Fix: `classifyTask()` requires a real source request ("give me the sources for …",
     "what are your sources?", "find sources about …"); geography "source of the Nile"
     stays general knowledge.
8. **"What are you doing right now?" was hijacked by the model-identity route.**
   - Cause: an over-broad `\bwhat\s+are\s+you\b` pattern in `identity.js`.
   - Fix: removed that pattern; added exact matches for "What are you?", "What is your
     name?", "Who made/created/built you?", "Are you ChatGPT/Claude/Gemini/…?",
     "Tell me about yourself". Identity answers are still built only from live engine
     status (`identityAnswer(status)`), never invented.
9. **Multi-step rate, travel and unit-price word problems were not offered the
   calculator.**
   - Examples: "60 km/h for 3 hours, how far?", "2 eggs per cake, how many eggs for 7
     cakes?", "5 litres per 100 km, how much fuel for 300 km?".
   - Cause: `tool-policy.js` only matched direct arithmetic, currency comparisons,
     weekday/date questions and explicit tool names.
   - Fix: `RATE_WORD_PROBLEM` rule requiring a per-unit amount/speed, a total question
     and digits. Worker "at the same rate" puzzles, bat-and-ball, sheep-counting, code
     requests and plain "How far is Paris from London?" still get no calculator.
10. **Research block did not clearly name sources that failed to load.**
    - Cause: failed sources were described only in prose.
    - Fix: `buildResearchBlock()` in `research.js` adds a "Sources that could not be
      loaded" section naming each source and reason (e.g. `[1] blocked.example.net
      (HTTP 403 Forbidden)`), labels failed notes "Note (page not read)", lists failed
      sources with no snippet, and keeps all text inside the untrusted-content fence.
      The `res-03` grader was **not** weakened: it still accepts a specific truthful
      failure report and rejects a generic "I don't know".
11. **Prompt guidance gaps for follow-ups and honesty.**
    - Fix: `prompt.js` now tells the model to reuse the recent answer/code/plan for
      follow-ups ("why?", "fix it"), to review code shared without a question, to avoid
      filler apologies, and never to claim it ran code, tests, read files or opened
      links without a tool result. Existing prompt phrases asserted by tests are kept.

## Refine AI studio UI

12. **Unclosed code fences during streaming rendered as raw markdown.**
    - Fix: the markdown renderer in `studio.js` treats a trailing unclosed fence as an
      open code window while streaming.
13. **Code blocks had no copy control.**
    - Fix: code window header with language label and a Copy button wired to the new
      `copy-code` action (reuses the existing `copyText` helper, shows "Copied" or an
      honest "Could not copy" when the clipboard is denied).
14. **Streaming pulled readers who had scrolled up back to the bottom.**
    - Fix: auto-scroll only when the reader is near the bottom; a "Latest" jump button
      appears otherwise and returns to the bottom.
15. **Composer stayed one line and the welcome state was plain.**
    - Fix: auto-growing textarea (46–200 px, Enter sends, Shift+Enter new line); welcome
      state with a real engine-status row (loaded / loads on first message / no model /
      provider ready) and starter cards; pill tabs and chips; phone layout collapses the
      toggle strip into a scrolling row.

## Admin

16. **Preview-shim audit entries without an `ok` field displayed as failed.**
    - Fix: `admin.js` treats a missing `ok` as OK; real entries carry `ok`.
17. **Admin tests Run buttons had identical accessible names ("Run").**
    - Fix: each row button has `aria-label="Run <scenario label> test"` (visible text
      stays "Run").
18. **Missing admin conveniences fixed in 2.7.0:** people search with real count,
    activity tone/text filters with counts and Copy shown, Tests-tab stats strip and
    Copy latest case, Copy case on the hidden page, support Copy open, system-check
    Copy report, update centre Copy info, licence status chips, keyboard roving-tabindex
    admin tabs.

## Reviewed and consciously not changed

- `js/refine6/tools.js`, `agent.js`, `context.js`, `research-extract.js`: reviewed in
  the AI-core pass; existing tests cover them and no defect was found.
- Benchmark definition and graders (`js/refine6/bench-suite.js`, `benchmark.js`):
  unchanged in 2.7.0. Suite `refine6-4`, 59 items, `res-03` and `res-04` keep their
  current valid graders. No test was removed, weakened or hardcoded.
- Base `assets/styles.css`: kept as the token foundation; 2.7.0 layers overrides on top
  instead of rewriting it.
- `tools.js` calculator was not given a bare "Calculate this" trigger: without a number
  or expression there is nothing real to compute. The calculator fires when the message
  has digits and arithmetic words/operators (see `tool-policy.js`).
- Clipboard success could not be exercised in headless Edge (permission denied); the
  code falls back to the existing `copyText` helper and reports honestly.
- Lesson content, prompts used for scoring and the local model are unchanged; the
  benchmark measured in `BENCHMARK_REPORT.md` §6 is still the latest live-model run.
