# AI Tutor Report — Refine AI 6 Learning 2.0

Date: 2027-01-01. The tutor runs inside the existing Refine AI side panel (`js/refine.js`); pure helpers live in `js/learning/tutor-prompts.js` and shared context in `js/learning/tutor-context.js`. Styles: `assets/cc-ai-tutor-28.css`.

## 1. Lesson context

`js/views/lesson.js` writes limited context with `setTutorContext()` on render, section change, quick check, quiz answer and practice run:

`{ lessonId, title, module, track, outcome, objectives, section, question, lastAnswer, lastCorrect, wrongCount, mistakes }`

`mistakes` is capped at 5 short labels. On leaving the lesson the view clears only its own lesson context. `trimTutorContext()` in `tutor-prompts.js` drops empty fields and clips long strings, so the learner's whole history and state are never sent. `refine.js` merges this context with its page context only when the route is a lesson and the ids match (`activeTutorContext()`), and ignores stale context from another lesson.

## 2. What the learner sees

- **Tutor chip** in the panel header: "Tutor · <lesson title> · <section>" with a tooltip that it sees the lesson, section and last answer. Shown only while a lesson context exists.
- **Tutor help bar** with eight quick actions (`quickTutorActions(context)`): Explain simply, Another example, Give me a hint, Why is this wrong?, Break into steps, Difficult words, Similar practice question, Challenge me. "Why is this wrong?" is hidden unless `lastCorrect === false`; actions are available only when lesson context exists.
- **Explanation level**: Simple / Standard / Detailed buttons in the tutor bar and a selector in Refine settings, saved in `code-companion.tutor.v1`. This is an explanation preference, not a label for the learner.
- Existing quick chips and composer are unchanged; all previously tested hooks remain.

## 3. Teaching rules (system prompt)

`buildTutorSystemPrompt(context, level)` instructs the model to:

- Use only the supplied lesson outcome, objectives, section and question; never invent lesson requirements, progress or mastery.
- Give a hint or guiding question before the full answer when the learner has not attempted the exercise; after a genuine attempt, explain fully.
- When there is a wrong answer (`lastCorrect === false`): say what is right, what is wrong, why, the concept involved, and how to try again — not just "Incorrect".
- Adapt depth to the level (simple = short and concrete; standard = normal; detailed = step-by-step with the underlying rule).
- Be patient, clear, encouraging and concise; explain technical words.
- Prefer deterministic checks for code and maths rather than guessing.

`buildTutorRequest(actionId, level)` combines an action's instruction with the context block into one prompt for the existing pipeline. `tests/learning-tutor.test.mjs` checks grounding, level wording, wrong-answer fields only after a wrong answer, action gating and trimming.

## 4. Model paths and offline behaviour

- The tutor context is included in the course/system prompt, the connected-model prompt and the local LLM prompt built by `refine.js`. No separate tutor network call was added.
- If no model answers (offline or local engine not loaded), `buildLocalTutorResponse(actionId, context, lesson)` builds a short reply from real lesson data: objectives, glossary terms, check/practice hints. Quiz answers are never revealed. The reply carries an honest source chip ("Built from this lesson's objectives, terms and practice hints").
- **Not tested in this environment:** replies from a real connected model or local LLM using the new tutor prompt. Only the offline path and a mocked browser path were verified in the sub-agent's headless run; live model output was not available. No speedup or token claim is made.

## 5. Response controls and pipeline

- **Stop**: a new `#refineStop` button appears only while a request is busy. It aborts a waiting request, a local wait or `nativeChat`, and marks the output "Stopped by you." Timeouts are reported separately. The prior "stop" behaviour for the local engine is kept.
- **Pause**: there is no fake generation pause. The backend cannot pause inference, so no Pause control is shown. `refine6/studio.js` keeps its real Stop; the read-aloud Pause controls real speech synthesis.
- **Pipeline changes**: context building now trims lesson context to the useful subset, uses one shared block per request, and removes the duplicate course/tutor context build. These are structural reductions only; no latency measurement was run for this report.

## 6. Limits

- Connected/local model answers were not exercised live; behaviour of real models depends on the configured provider.
- The tutor can only see context written by the lesson view; it does not read Projects workspace code or Revision answers yet (project help uses the typed question and page context).
- Keyword-based rubric feedback is in Revision; the tutor does not grade answers deterministically.
