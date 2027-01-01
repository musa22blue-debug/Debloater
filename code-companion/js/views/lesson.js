import { ALL_LESSON_BY_ID, moduleOf, neighboursInTrack, positionInTrack, trackOf } from "../data/tracks.js";
import {
  s, isDone, completeLesson, uncompleteLesson, toggleBookmark, setNote,
  recordQuiz, setPracticeCode, practiceCode, setSetting, setPlaygroundCode,
  stretchMarks, toggleStretch, resetStretch, journeyFor, markJourney,
} from "../state.js";
import { startFocus, focusState, toggleFocus } from "../focus.js";
import { runner } from "../runner.js";
import { createEditor } from "../editor.js";
import { createRunSession } from "../run-session.js";
import { Walkthrough } from "../video.js";
import { diagramFor } from "../diagrams.js";
import { hasSketch, openWhiteboard } from "../whiteboard.js";
import { openTermMatch } from "../term-match.js";
import { openGameHub, openFillGap, openOrderLines } from "../lesson-games.js";
import { openRevisionCoach, checkExplanation, saveExplanation, explanationFor, missedItems } from "../revision.js";
import * as revisionApi from "../revision.js";
import { setTutorContext, clearTutorContext, getTutorContext } from "../learning/tutor-context.js";
import { difficultyFor } from "../lesson-card.js";
import { openRefine } from "../refine.js";
import { openLessonHelp, closeLessonHelp, explainPythonError } from "../lesson-help.js";
import { guideFor } from "../data/lesson-guides.js";
import { godotPracticeHtml, wireGodotPractice } from "./godot-practice.js";
import { godotVideoPanelHtml, wireGodotVideoPanel } from "../godot-video-panel.js";
import { projectsForLesson } from "../learning/projects-data.js";
import {
  celebrate, confirmDialog, copyText, debounce, esc, highlight, icon, md, resultOutput, toast,
} from "../util.js";

const calloutIcon = { tip: "check", warn: "info", note: "info", danger: "x" };

// Rotate the display order from the question text, so the correct answer is not always A.
function quizOrder(question) {
  let hash = 0;
  for (let i = 0; i < question.q.length; i += 1) hash = (hash * 31 + question.q.charCodeAt(i)) % 100003;
  const offset = hash % question.options.length;
  const order = question.options.map((_, index) => (index + offset) % question.options.length);
  return { order, correct: order.indexOf(question.answer) };
}

// State stores the best score, so every surface must say "best", never "last attempt".
function quizMetaFor(record) {
  return {
    cls: `pill ${record.correct === record.total ? "good" : "warn"}`,
    html: `${icon("check")} Best ${record.correct}/${record.total}`,
  };
}

const JOURNEY_STEPS = [["read", "Read"], ["practice", "Practice"], ["check", "Check"], ["notes", "Notes"]];
const READ_DWELL_MS = 3000;
const LESSON_POS_KEY = "code-companion.lessonpos.v1";

function readLessonPositions() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LESSON_POS_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveLessonPosition(lessonId, patch) {
  try {
    const all = { ...readLessonPositions(), [lessonId]: patch };
    const trimmed = {};
    Object.keys(all).slice(-80).forEach((key) => { trimmed[key] = all[key]; });
    localStorage.setItem(LESSON_POS_KEY, JSON.stringify(trimmed));
  } catch {
    /* storage is optional: the lesson still works without it */
  }
}

function plainLabel(value, max = 56) {
  const text = String(value || "").replace(/`([^`]+)`/g, "$1").replace(/[*_#>]/g, "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trim()}…` : text;
}

function codeBlockHtml(block, index, number) {
  return `<div class="code-block" data-block="${index}">
    <div class="code-head">
      <span class="code-mark" aria-hidden="true">${icon("code")}</span>
      <span class="code-title">${esc(block.title || `example ${number}`)}</span>
      <div class="code-actions">
        ${block.lang === "gdscript"
          ? `<span class="code-btn lang-chip" title="GDScript runs in the Godot editor, not in this browser">GDScript</span>`
          : block.run === false
            ? `<span class="code-btn" title="This example needs input or is intentionally broken">read only</span>`
            : `<button class="code-btn" type="button" data-run-code>${icon("play")} Run</button>`}
        <button class="code-btn" type="button" data-copy-code>${icon("copy")} Copy</button>
        ${block.lang === "gdscript" ? "" : `<button class="code-btn" type="button" data-open-playground title="Open this example in the playground">${icon("terminal")} Try it</button>`}
      </div>
    </div>
    <pre class="code-body"><code>${highlight(block.source, block.lang)}</code></pre>
    ${block.output ? `<div class="code-output"><div class="out-label">Output</div><pre>${esc(block.output)}</pre></div>` : ""}
    <div class="run-out" hidden></div>
    ${block.caption ? `<div class="code-caption">${md(block.caption)}</div>` : ""}
  </div>`;
}

function blocksHtml(blocks, sources, headingIds = null) {
  let codeNumber = 0;
  return blocks.map((block, index) => {
    switch (block.t) {
      case "p": return `<p>${md(block.text)}</p>`;
      case "h": { const headingId = headingIds?.get(index); return `<h3${headingId ? ` id="${headingId}"` : ""}>${md(block.text)}</h3>`; }
      case "ul": return `<ul>${block.items.map((item) => `<li>${md(item)}</li>`).join("")}</ul>`;
      case "ol": return `<ol>${block.items.map((item) => `<li>${md(item)}</li>`).join("")}</ol>`;
      case "callout": return `<div class="callout ${block.kind}"><span class="co-ico">${icon(calloutIcon[block.kind] || "info")}</span><div><b>${esc(block.title)}</b>${md(block.text)}</div></div>`;
      case "terms": return `<dl class="term-grid">${block.items.map((item) => `<div class="term"><dt>${esc(item.term)}</dt><dd>${md(item.def)}</dd></div>`).join("")}</dl>`;
      case "table": return `<div class="table-wrap"><table class="data"><thead><tr>${block.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${block.rows.map((row) => `<tr>${row.map((cell) => `<td>${md(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
      case "steps": return `<ol class="steps">${block.items.map((item) => `<li>${md(item)}</li>`).join("")}</ol>`;
      case "check": return `<div class="lcheck" data-lcheck="${index}">
        <div class="lcheck-head"><span class="lcheck-tag">${icon("check")} Quick check</span><span class="lcheck-q">${md(block.q)}</span></div>
        <div class="lcheck-opts" role="group" aria-label="Quick check: choose one answer">${(block.options || []).map((option, i) => `<button class="lcheck-opt" type="button" data-lcheck-opt="${i}" data-lcheck-answer="${block.answer}"><span class="lcheck-letter">${String.fromCharCode(65 + i)}</span><span>${md(option)}</span></button>`).join("")}</div>
        <div class="lcheck-why" role="status" tabindex="-1" hidden>${md(block.why || "")}</div>
      </div>`;
      case "code": {
        codeNumber += 1;
        sources.set(String(index), block.source);
        return codeBlockHtml(block, index, codeNumber);
      }
      default: return "";
    }
  }).join("");
}

function stretchTasks(lesson, isGodot) {
  const codeTitle = lesson.body.find((block) => block.t === "code" && block.title)?.title || "the first example";
  const term = lesson.terms?.[0]?.term || "the main idea";
  if (isGodot) {
    return [
      { title: "Run it", text: "Open Godot and run the scene. Make one visible change: a colour, a speed or a position." },
      { title: "Explain it", text: `Explain “${term}” in one sentence, without looking at the lesson. Put it in your notes.` },
      { title: "Break it", text: "Break one line on purpose. Read the editor error, then fix it." },
    ];
  }
  return [
    { title: "Predict", text: `Before you run “${codeTitle}”, write down what it prints. Run it. If you were wrong, say why in one sentence.` },
    { title: "Explain", text: `Explain “${term}” in one sentence, without looking. Add it to your notes.` },
    { title: "Change", text: "Change one value in the practice. Predict the new output, run it, and make every check pass again." },
  ];
}

function stretchHtml(lesson, isGodot) {
  const tasks = stretchTasks(lesson, isGodot);
  const marks = stretchMarks(lesson.id);
  const done = marks.filter(Boolean).length;
  return `<section class="stretch card pad" aria-labelledby="stretchTitle">
    <div class="stretch-head">
      <div>
        <div class="eyebrow">Go one step further</div>
        <h3 id="stretchTitle">Stretch tasks</h3>
        <p>Self-checked. Do them in the editor or your notes. They are not graded.</p>
      </div>
      <span class="pill ${done === 3 ? "good" : ""}" data-stretch-count>${done} / 3</span>
    </div>
    <div class="stretch-list">
      ${tasks.map((task, index) => `<label class="stretch-item ${marks[index] ? "on" : ""}">
        <input type="checkbox" data-stretch="${index}" ${marks[index] ? "checked" : ""} />
        <span class="stretch-check">${icon(marks[index] ? "check" : "clock")}</span>
        <span><b>${esc(task.title)}</b>${md(task.text)}</span>
      </label>`).join("")}
    </div>
    <div class="stretch-foot"><span class="tiny">All three: +3 XP, once per lesson.</span><button class="link-btn" type="button" data-stretch-reset>Reset ticks</button></div>
  </section>`;
}

function finishCheckHtml(lesson) {
  const complete = isDone(lesson.id);
  const quizDone = Boolean(s.quiz[lesson.id]);
  const rows = [
    ["read", "Read the idea", journeyFor(lesson.id).read],
    ["run", "Ran an example", complete],
    ["practice", "Finished the practice", journeyFor(lesson.id).practice],
    ["quiz", "Answered the check", quizDone],
  ];
  return `<div class="finish-check card">
    <div class="fc-head"><b>Before you mark it done</b><span class="tiny">${s.settings.strictMode ? "Strict mode is on: the check question is required." : "A quick self-check."}</span></div>
    <div class="fc-list">
      ${rows.map(([key, label, ok]) => `<div class="fc-row ${ok ? "done" : ""}" data-fc="${key}"><i>${icon(ok ? "check" : "clock")}</i><span>${label}</span></div>`).join("")}
    </div>
  </div>`;
}

function journeySnapshot(lesson, noteText = "") {
  const flags = journeyFor(lesson.id);
  return {
    read: flags.read,
    practice: flags.practice,
    check: Boolean(s.quiz[lesson.id]),
    notes: Boolean(String(noteText || "").trim()),
  };
}

function practiceHtml(lesson) {
  return `<section class="practice" id="lessonPractice" aria-labelledby="practiceTitle">
    <div class="practice-head">
      <div class="practice-head-top">
        <div class="eyebrow">Practice · do it now</div>
        <div class="practice-head-tools">
          <span class="pill plain practice-saved" id="practiceSaved" hidden>${icon("check")} Draft saved</span>
          <button class="btn secondary sm practice-help" type="button" data-open-help="hints" title="Progressive hints and help for this practice" aria-haspopup="dialog">${icon("help")} Help with this practice</button>
        </div>
      </div>
      <h3 id="practiceTitle">${esc(lesson.practice.title || "Your turn")}</h3>
      <p>${md(lesson.practice.brief)}</p>
    </div>
    <div class="practice-body">
      <div id="practiceEditor"></div>
      <div class="output-label">Output</div>
      <pre class="run-out" id="practiceOut" hidden></pre>
      <div class="practice-error" id="practiceError" hidden></div>
      <div class="practice-history" id="practiceHistory" hidden></div>
      <div class="check-list" id="checkList">
        ${lesson.practice.checks.map((check) => `<div class="check-row" data-check><i>${icon("clock")}</i><span>${esc(check.name)}</span><span class="check-msg">not run yet</span></div>`).join("")}
      </div>
      ${lesson.practice.hints?.length ? `<div class="hint-list" style="margin-top:12px">${lesson.practice.hints.map((hint, i) => `<details class="hint-item"><summary>${icon("chevron")} Hint ${i + 1}</summary><p>${md(hint)}</p></details>`).join("")}</div>` : ""}
      <p class="practice-tip">A failed check is information, not a verdict. Change one thing and run again.</p>
      <div class="row" style="margin-top:8px">
        <span class="tiny" id="pyStatus">Python loads on the first run, then it is instant.</span>
      </div>
    </div>
  </section>`;
}

function predictHtml(block) {
  if (!block) return "";
  const lang = block.lang === "gdscript" ? "gdscript" : "python";
  return `<section class="predict card" aria-labelledby="predictTitle">
    <div class="predict-head">
      <div>
        <div class="eyebrow">${icon("bulb")} Predict &amp; check</div>
        <h3 id="predictTitle">What will this code print?</h3>
        <p>Write your guess first, then run the real Python. A guess makes the output stick.</p>
      </div>
      <span class="pill plain">${esc(block.title || "Example")}</span>
    </div>
    <pre class="predict-code" tabindex="0" aria-label="Code to predict"><code>${highlight(block.source, lang)}</code></pre>
    <label class="predict-label" for="predictInput">Your predicted output</label>
    <textarea id="predictInput" class="predict-input" rows="3" placeholder="Type what you expect to see…" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
    <div class="predict-actions">
      <button class="btn primary sm" type="button" id="predictRun">${icon("play")} Run and compare</button>
      <button class="btn secondary sm" type="button" id="predictReveal">${icon("eye")} Just run it</button>
      <span class="tiny" id="predictNote">Runs in the same Python engine as the practice.</span>
    </div>
    <div class="predict-result" id="predictResult" hidden>
      <div class="predict-verdict" id="predictVerdict" role="status"></div>
      <div class="predict-compare">
        <div><span class="eyebrow">Your guess</span><pre id="predictGuess"></pre></div>
        <div><span class="eyebrow">Real output</span><pre id="predictActual"></pre></div>
      </div>
    </div>
  </section>`;
}

export function render(root, params = {}) {
  const lesson = ALL_LESSON_BY_ID.get(params.id);
  if (!lesson) {
    root.innerHTML = `<div class="empty" style="padding:80px 20px"><div class="empty-ico">${icon("book")}</div><h3>That lesson does not exist</h3><p>The link may be out of date. The full course is always on the Course page.</p><div style="margin-top:14px"><a class="btn primary" href="#/course">Back to the course</a></div></div>`;
    return;
  }

  const track = trackOf(lesson);
  const isGodot = track.id === "godot";
  const godotProjects = isGodot ? projectsForLesson(lesson.id) : [];
  const module = moduleOf(lesson);
  const done = isDone(lesson.id);
  const saved = (s.bookmarks || []).includes(lesson.id);
  const { previous, next } = neighboursInTrack(lesson);
  const position = positionInTrack(lesson) + 1;
  const storedQuiz = s.quiz[lesson.id];
  const quizMeta = storedQuiz ? quizMetaFor(storedQuiz) : null;
  const journeyOrder = JOURNEY_STEPS;
  const journeyDone = journeySnapshot(lesson, s.notes[lesson.id] || "");
  const firstJourneyOpen = journeyOrder.find(([key]) => !journeyDone[key])?.[0] || "";
  const starterCode = isGodot ? "" : practiceCode(lesson.id, lesson.practice.starter);
  const videoOpen = Boolean(s.settings.videoOpen);
  const sources = new Map();
  const visual = diagramFor(lesson.id);
  const firstParagraph = lesson.body.find((block) => block.t === "p")?.text || lesson.blurb || "";
  const savedExplanation = explanationFor(lesson.id);
  const guide = guideFor(lesson.id);
  const level = difficultyFor(lesson);
  const predictBlock = isGodot ? null : lesson.body.find((block) => block.t === "code" && block.run !== false && block.lang !== "gdscript");
  const trackIcon = isGodot ? "./assets/images/godot-icon.png" : "./assets/images/python-icon.png";
  const headingIds = new Map();
  const headingSections = [];
  lesson.body.forEach((block, index) => {
    if (block.t !== "h") return;
    const id = `sec-${headingSections.length + 1}`;
    headingIds.set(index, id);
    headingSections.push({ id, title: plainLabel(block.text) || `Section ${headingSections.length + 1}` });
  });
  const sectionItems = [
    { id: "overview", title: "Overview", target: "#lessonProse" },
    ...headingSections.map((section) => ({ id: section.id, title: section.title, target: `#${section.id}` })),
    { id: "practice", title: "Practice", target: "#lessonPractice, .gd-practice" },
    { id: "check", title: "Check yourself", target: ".quiz" },
    { id: "notes", title: "Notes", target: ".notes-box" },
    { id: "recap", title: "Recap", target: "#lessonRecap" },
  ];
  const sectionNavHtml = `<nav class="lsec-nav" id="lessonSections" aria-label="Lesson sections">
    <div class="lsec-head"><span class="eyebrow">In this lesson</span><span class="lsec-now" id="lsecNow" aria-live="polite">Overview</span></div>
    <div class="lsec-row">
      <div class="lsec-strip">${sectionItems.map((item, index) => `<button type="button" class="lsec-chip" data-sec="${item.id}"${index === 0 ? ' aria-current="true"' : ""}>${esc(item.title)}</button>`).join("")}</div>
      <div class="lsec-steps">
        <button type="button" class="lsec-step" id="lsecPrev" aria-label="Previous section" title="Previous section">${icon("arrow-left")}</button>
        <button type="button" class="lsec-step" id="lsecNext" aria-label="Next section" title="Next section">${icon("arrow")}</button>
      </div>
    </div>
  </nav>`;
  const lessonRecapHtml = `<section class="lesson-recap card pad" id="lessonRecap" aria-labelledby="recapTitle">
    <div class="lr-head">
      <span class="eyebrow">${icon("check")} Recap</span>
      <h3 id="recapTitle">Could you do these without notes?</h3>
      <p>Use this list as a self-check. If one feels shaky, go back to that part or redo the practice.</p>
    </div>
    <ul class="lr-goals">${lesson.objectives.map((objective) => `<li><span class="lr-tick" aria-hidden="true">${icon("check")}</span><span>${md(objective)}</span></li>`).join("")}</ul>
    ${isGodot && lesson.revisionObjectives?.length ? `<div class="lr-revision">
      <b>${icon("refresh")} Revision focus</b>
      <p class="tiny">These ideas come back in Revision after you finish the lesson.</p>
      <ul>${lesson.revisionObjectives.map((item) => `<li>${md(item)}</li>`).join("")}</ul>
    </div>` : ""}
    <div class="lr-next">
      <div class="lr-next-copy"><b>Next step</b><span>${next ? `Continue with “${esc(next.title)}” (${next.minutes} min).` : "You reached the end of this track. Keep it sharp with revision and a project."}</span></div>
      <div class="lr-actions">
        ${next ? `<a class="btn primary sm" href="#/lesson/${next.id}">Next lesson ${icon("arrow")}</a>` : `<a class="btn primary sm" href="${track.href}">Back to ${isGodot ? "Godot track" : "course"} ${icon("arrow")}</a>`}
        <a class="btn secondary sm" href="#/projects">${icon("rocket")} Build a project</a>
        <a class="btn secondary sm" href="#/revision">${icon("refresh")} Revision</a>
      </div>
    </div>
    <p class="lr-build"><b>Turn it into something real:</b> ${isGodot ? "Projects holds a guided Godot build. Godot runs on your PC, so the workspace gives you the steps and scripts to try in the editor." : "Projects holds guided Python builds that run and check your code for real. Start with a small one and grow it."} <a href="#/projects">Open Projects</a>.</p>
  </section>`;
  const recap = `<aside class="quiz-recap" aria-label="Lesson recap">
    <div class="qr-top"><img src="${trackIcon}" alt="" width="26" height="26" /><span class="eyebrow">${esc(module.title)}</span></div>
    <p>${md(lesson.outcome)}</p>
    <ul>${lesson.objectives.map((objective) => `<li>${icon("check")} <span>${md(objective)}</span></li>`).join("")}</ul>
  </aside>`;

  root.innerHTML = `
    <div class="cl27 lesson27">
    <div class="lp-bar" aria-hidden="true"><i id="readBar"></i></div>
    <div class="lesson-top">
      <div class="lesson-kicker">
        <a href="${track.href}">${isGodot ? "Godot track" : "Course"}</a><span>·</span>
        <a href="${isGodot ? "#/godot" : `#/course?m=${module.id}`}">Module ${module.id} — ${esc(module.title)}</a><span>·</span>
        <span>Lesson ${position} of ${track.lessons.length}</span>
      </div>
      <h1 class="lesson-title">${esc(lesson.title)}</h1>
      <p class="lesson-outcome"><strong>By the end:</strong> ${md(lesson.outcome)}</p>
      <div class="lesson-rail">
        <div class="progress slim" aria-hidden="true"><i style="width:${Math.round((position / track.lessons.length) * 100)}%"></i></div>
        <span>${lesson.minutes} min</span>
        <span class="lc-level ${level.key}" title="Difficulty: ${esc(level.label)}">${esc(level.label)}</span>
      </div>
      <nav class="lesson-journey" aria-label="Lesson journey">
        ${journeyOrder.map(([key, label], index) => `<button type="button" class="lj-step ${journeyDone[key] ? "done" : ""} ${!journeyDone[key] && firstJourneyOpen === key ? "active" : ""}" data-journey="${key}" ${!journeyDone[key] && firstJourneyOpen === key ? 'aria-current="step"' : ""} aria-label="${label}: ${journeyDone[key] ? "done" : "not done"}"><b>${journeyDone[key] ? icon("check") : index + 1}</b> ${label}</button>`).join("")}
      </nav>
    </div>

    <div class="row lesson-toolbar" style="margin-bottom:18px">
      <button class="btn secondary sm" id="watchBtn" type="button" aria-pressed="${videoOpen}">${icon("video")} ${videoOpen ? "Hide video" : "Watch & learn"}</button>
      <button class="btn secondary sm tool-btn" id="whiteboardBtn" type="button" title="Open a whiteboard for this lesson">${icon("board")} Whiteboard <span class="tool-flag" id="whiteboardDot" hidden title="Saved whiteboard">${icon("check")}</span></button>
      <button class="btn secondary sm tool-btn warm" id="matchBtn" type="button" title="Open the quick games for this lesson">${icon("gamepad")} Quick games</button>
      <button class="btn secondary sm help-btn" id="lessonHelpBtn" type="button" aria-haspopup="dialog" title="Open the learning assistant: guided walkthrough, diagrams, explanation, videos and hints">${icon("help")} Help me</button>
      <button class="btn secondary sm" id="bookmarkBtn" type="button" aria-pressed="${saved}">${icon("bookmark")} ${saved ? "Saved" : "Bookmark"}</button>
      <button class="btn secondary sm" id="focusBtn" type="button" title="Start a 10-minute focus session. Click again to pause.">${icon("timer")} Focus 10 min</button>
      <button class="btn secondary sm refine-ask" id="refineLessonBtn" type="button" title="Ask Refine AI about this lesson">${icon("sparkle")} Ask Refine AI</button>
      <span id="quizPill" class="${quizMeta ? quizMeta.cls : "pill"}" ${quizMeta ? "" : "hidden"}>${quizMeta ? quizMeta.html : ""}</span>
      <span class="spacer"></span>
      ${done ? `<span class="pill good">${icon("check")} completed</span>` : ""}
    </div>

    <div class="big-idea card">
      <div class="bi-copy">
        <span class="eyebrow">${icon("bulb")} Big idea in 20 seconds</span>
        <p>${md(firstParagraph)}</p>
      </div>
      <div class="bi-goals">
        <span class="eyebrow">You'll be able to</span>
        <ul>${lesson.objectives.map((objective) => `<li><i>${icon("check")}</i><span>${md(objective)}</span></li>`).join("")}</ul>
      </div>
      ${guide ? `<div class="bi-why">
        <div class="bi-why-row"><i>${icon("bulb")}</i><span><b>Why it matters:</b> ${md(guide.why)}</span></div>
        <div class="bi-why-row"><i>${icon("globe")}</i><span><b>In real work:</b> ${md(guide.realWorld)}</span></div>
      </div>` : ""}
    </div>

    <div class="lesson-grid ${videoOpen ? "video-open" : ""}" id="lessonGrid">
      <div class="lesson-main">
        ${sectionNavHtml}
        ${isGodot ? godotVideoPanelHtml(lesson) : ""}
        ${visual ? `<figure class="lesson-figure" aria-labelledby="diagramTitle">
          <div class="lf-head"><div><span class="eyebrow">Visual model</span><h3 id="diagramTitle">${esc(visual.title)}</h3></div><button class="chip lf-sketch" type="button" data-open-board title="Open a whiteboard for this lesson">${icon("palette")} Sketch it</button></div>
          <div class="diagram-wrap">${visual.html}</div>
          <figcaption><b>How to read it:</b> ${esc(visual.caption)}</figcaption>
        </figure>` : ""}
        <article class="prose" id="lessonProse">${blocksHtml(lesson.body, sources, headingIds)}</article>

        ${predictHtml(predictBlock)}

        <section class="teach-back card" aria-labelledby="teachBackTitle">
          <div class="tb-head">
            <div><span class="eyebrow">${icon("sparkle")} Teach it back</span><h3 id="teachBackTitle">Explain “${esc(lesson.title)}” in your own words</h3></div>
            <span class="pill" id="tbScore" ${savedExplanation ? "" : "hidden"}>${savedExplanation ? `Saved · ${savedExplanation.score}%` : ""}</span>
          </div>
          <p class="tb-sub">Two sentences are enough. Refine AI 6 checks that you used the real ideas — no marking by vibes.</p>
          <textarea class="tb-input" id="teachBackInput" rows="3" placeholder="Say what it is, why it matters, and one example…">${esc(savedExplanation?.text || "")}</textarea>
          <div class="tb-actions">
            <button class="btn primary sm" type="button" id="teachBackCheck">${icon("check")} Check my explanation</button>
            <span class="tiny">Saved on this device with your notes.</span>
          </div>
          <div class="tb-feedback" id="teachBackFeedback" hidden></div>
        </section>

        <section class="study-help" aria-labelledby="studyHelpTitle">
          <div class="sh-ico">${icon("help")}</div>
          <div class="sh-copy">
            <h3 id="studyHelpTitle">Stuck? That is part of learning.</h3>
            <p>Read the error one line at a time. Open one hint. Change one thing, then run again. If it still feels unclear, watch the walkthrough — it uses this lesson's code.</p>
            <div class="sh-actions">
              <button class="link-btn" type="button" data-help-watch>${icon("play")} Watch the walkthrough</button>
              <button class="link-btn" type="button" data-help-board>${icon("palette")} Sketch it on the whiteboard</button>
              <button class="link-btn" type="button" data-help-refine>${icon("sparkle")} Ask Refine AI for a hint</button>
              <button class="link-btn" type="button" data-help-note>${icon("note")} Write what you know so far</button>
            </div>
          </div>
        </section>

        ${isGodot ? godotPracticeHtml(lesson) : practiceHtml(lesson)}

        ${isGodot && godotProjects.length ? `<section class="gd-project-link card pad" aria-labelledby="gdProjectTitle">
          <div class="gd-project-copy">
            <span class="eyebrow">${icon("rocket")} Build it in a project</span>
            <h3 id="gdProjectTitle">Use this skill in a real Godot project</h3>
            <p>These projects ask you to build in the real Godot editor. Open the workspace for the brief, steps, files and checks.</p>
          </div>
          <ul class="gd-project-list">${godotProjects.map((project) => `<li><a href="#/projects">${esc(project.title)} ${icon("arrow")}</a><span class="tiny">${esc(project.level || "Beginner")} · ${Number(project.minutes) || 0} min</span></li>`).join("")}</ul>
          <a class="btn secondary sm" href="#/projects">${icon("rocket")} Open projects</a>
        </section>` : ""}

        ${stretchHtml(lesson, isGodot)}

        <section class="quiz" aria-labelledby="quizTitle">
          <div class="card pad quiz-card">
            <div class="quiz-head">
              <div>
                <div class="eyebrow" id="quizTitle">Check yourself</div>
                <div class="card-sub">Choose one. A wrong answer is useful — the explanation shows the fix.</div>
              </div>
              <div class="quiz-head-actions">
                <span class="pill plain quiz-progress" id="quizProgress" aria-live="polite">0 of ${lesson.quiz.length} answered</span>
                <button class="btn secondary sm" id="quizWatch" type="button">${icon("video")} Watch video beside quiz</button>
              </div>
            </div>
            <div class="quiz-layout has-recap">
              ${recap}
              <div class="quiz-body">
                ${lesson.quiz.map((question, qIndex) => {
                  const { order } = quizOrder(question);
                  return `
                  <div data-question="${qIndex}" class="quiz-group">
                    <div class="quiz-q">${md(question.q)}</div>
                    <div class="quiz-options">
                      ${order.map((original, oIndex) => `<button class="quiz-opt" type="button" data-option="${oIndex}" data-q="${qIndex}"><span class="letter">${String.fromCharCode(65 + oIndex)}</span><span>${md(question.options[original])}</span></button>`).join("")}
                    </div>
                    <div class="quiz-explain" data-explain="${qIndex}" hidden></div>
                  </div>`;
                }).join("")}
              </div>
            </div>
            <div class="quiz-review" id="quizReview" hidden></div>
            <div class="quiz-foot"><span class="tiny" id="quizNote">${storedQuiz ? `Best check: ${storedQuiz.correct} / ${storedQuiz.total}` : "Answer each question once. Read the explanation, even when you are right."}</span><button class="btn secondary sm" id="quizRetry" type="button" ${storedQuiz ? "" : "hidden"}>${icon("refresh")} Try again</button></div>
          </div>
        </section>

        <div class="notes-box">
          <div class="row" style="justify-content:space-between;margin-bottom:7px">
            <span class="eyebrow">Your notes</span>
            <span class="saved-flag" id="noteSaved">${icon("check")} saved</span>
          </div>
          <textarea id="noteArea" placeholder="${isGodot ? "One sentence: what will you try in Godot now?" : "One sentence: what changed in your understanding?"}">${esc(s.notes[lesson.id] || "")}</textarea>
          <div class="notes-meta"><span>Saved on this device with the rest of your progress.</span><span id="noteCount">${(s.notes[lesson.id] || "").length} chars</span></div>
        </div>

        ${finishCheckHtml(lesson)}

        ${lessonRecapHtml}

        <div class="lesson-footer">
          <div class="ld-main">
            <button class="btn primary mark-done ${done ? "done" : ""}" id="doneBtn" type="button">${done ? `${icon("check")} Completed — undo` : `${icon("check")} Mark lesson complete`}</button>
            <span class="tiny lesson-done-note">Your call — the practice and the check above show what stuck.</span>
          </div>
          <div class="lesson-nav">
            ${previous ? `<a href="#/lesson/${previous.id}" title="${esc(previous.title)}">${icon("arrow-left")} <span>${esc(previous.title)}</span></a>` : ""}
            ${next ? `<a href="#/lesson/${next.id}" title="${esc(next.title)}"><span>${esc(next.title)}</span> ${icon("arrow")}</a>` : ""}
          </div>
        </div>

        <div class="next-up card" id="nextUp" hidden></div>

        <div class="card pad" style="margin-top:18px">
          <div class="row" style="justify-content:space-between">
            <div><div class="card-title">Terms from this lesson</div><div class="card-sub">The words to use when you talk about the code.</div></div>
            <div class="row term-actions">
              <button class="chip chip-game" type="button" data-open-match>${icon("link")} Term match</button>
              <button class="chip chip-game" type="button" data-open-fill>${icon("edit")} Fill the gap</button>
              <button class="chip chip-game" type="button" data-open-order>${icon("list")} Order lines</button>
              <a class="chip" href="#/help">${icon("book")} Glossary</a>
            </div>
          </div>
          <dl class="term-grid" style="margin-top:12px">${lesson.terms.map((term) => `<div class="term"><dt>${esc(term.term)}</dt><dd>${md(term.def)}</dd></div>`).join("")}</dl>
        </div>
      </div>

      <aside class="lesson-aside" aria-label="Video and walkthrough">
        <div class="lesson-aside-inner" id="videoHost"></div>
      </aside>
    </div>
    </div>
  `;

  const readBar = root.querySelector("#readBar");
  const updateReadBar = () => {
    if (!readBar) return;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const value = Math.min(1, Math.max(0, window.scrollY / max));
    readBar.style.transform = `scaleX(${value.toFixed(3)})`;
  };
  window.addEventListener("scroll", updateReadBar, { passive: true });
  window.addEventListener("resize", updateReadBar, { passive: true });
  updateReadBar();

  /* ---------- section navigator, tutor context, resume ---------- */
  const baseTutor = {
    lessonId: lesson.id,
    title: lesson.title,
    module: `${module.id} — ${module.title}`,
    track: track.id,
    outcome: lesson.outcome,
    objectives: lesson.objectives.slice(),
  };
  const tutorState = { wrongCount: 0, mistakes: [] };
  clearTutorContext();
  setTutorContext({ ...baseTutor, section: "Overview", question: null, lastAnswer: null, lastCorrect: null, wrongCount: 0, mistakes: [] });
  const noteTutorMistake = (question, answer) => {
    tutorState.wrongCount += 1;
    tutorState.mistakes.push({ question: plainLabel(question, 90), answer: plainLabel(answer, 90) });
    if (tutorState.mistakes.length > 5) tutorState.mistakes.shift();
  };

  const secNav = root.querySelector("#lessonSections");
  const secNow = root.querySelector("#lsecNow");
  const secChips = Array.from(root.querySelectorAll("[data-sec]"));
  const secPrev = root.querySelector("#lsecPrev");
  const secNext = root.querySelector("#lsecNext");
  const resolveSection = (item) => item.target.split(",").map((sel) => root.querySelector(sel.trim())).find(Boolean) || null;
  const navHeight = () => (secNav ? secNav.getBoundingClientRect().height : 0) || 52;
  const stickyOffset = () => {
    if (window.innerWidth < 1025) return 14;
    const tb = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tb-h")) || 38;
    return tb + navHeight() + 88;
  };
  let currentSectionId = "overview";
  let restoringPos = true;
  let spyRaf = 0;
  let saveTimer = 0;
  const paintSectionNav = (item) => {
    currentSectionId = item.id;
    if (secNow) secNow.textContent = item.title;
    secChips.forEach((chip) => {
      const on = chip.dataset.sec === item.id;
      chip.classList.toggle("active", on);
      if (on) chip.setAttribute("aria-current", "true");
      else chip.removeAttribute("aria-current");
    });
    const idx = sectionItems.findIndex((entry) => entry.id === item.id);
    if (secPrev) secPrev.disabled = idx <= 0;
    if (secNext) secNext.disabled = idx >= sectionItems.length - 1;
  };
  const spySection = () => {
    let active = sectionItems[0];
    const scanLine = window.innerWidth >= 1025 ? stickyOffset() + 60 : 190;
    for (const item of sectionItems) {
      const el = resolveSection(item);
      if (!el) continue;
      if (el.getBoundingClientRect().top <= scanLine) active = item;
    }
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8) active = sectionItems[sectionItems.length - 1];
    return active;
  };
  const saveCurrentPosition = () => {
    if (restoringPos) return;
    saveLessonPosition(lesson.id, { section: currentSectionId, scrollY: Math.round(window.scrollY), updatedAt: Date.now() });
  };
  const queueSavePosition = () => {
    if (restoringPos || saveTimer) return;
    saveTimer = window.setTimeout(() => { saveTimer = 0; saveCurrentPosition(); }, 500);
  };
  const goToSection = (item) => {
    const target = resolveSection(item);
    if (!target) return;
    restoringPos = false;
    const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - stickyOffset());
    window.scrollTo({ top, behavior: s.settings.motion === false ? "auto" : "smooth" });
    paintSectionNav(item);
    setTutorContext({ section: item.title });
    if (item.id === "notes") root.querySelector("#noteArea")?.focus({ preventScroll: true });
    queueSavePosition();
  };
  secChips.forEach((chip) => chip.addEventListener("click", () => {
    const item = sectionItems.find((entry) => entry.id === chip.dataset.sec);
    if (item) goToSection(item);
  }));
  const stepSection = (direction) => {
    const idx = sectionItems.findIndex((entry) => entry.id === currentSectionId);
    const nextItem = sectionItems[Math.max(0, Math.min(sectionItems.length - 1, idx + direction))];
    if (nextItem && nextItem.id !== currentSectionId) goToSection(nextItem);
  };
  secPrev?.addEventListener("click", () => stepSection(-1));
  secNext?.addEventListener("click", () => stepSection(1));
  let contextSection = "";
  const onSectionScroll = () => {
    if (spyRaf) return;
    spyRaf = window.requestAnimationFrame(() => {
      spyRaf = 0;
      const active = spySection();
      if (active && active.id !== currentSectionId) {
        paintSectionNav(active);
        if (active.title !== contextSection) {
          contextSection = active.title;
          setTutorContext({ section: active.title });
        }
      }
      queueSavePosition();
    });
  };
  window.addEventListener("scroll", onSectionScroll, { passive: true });
  window.addEventListener("pagehide", saveCurrentPosition);
  const endRestoreFlag = () => { restoringPos = false; };
  window.addEventListener("wheel", endRestoreFlag, { passive: true });
  window.addEventListener("touchstart", endRestoreFlag, { passive: true });
  window.addEventListener("keydown", endRestoreFlag);
  const restoreTimers = [];
  {
    const savedPos = readLessonPositions()[lesson.id];
    const targetItem = savedPos && sectionItems.find((entry) => entry.id === savedPos.section);
    if (targetItem) {
      paintSectionNav(targetItem);
      const hadMoved = targetItem.id !== "overview" || Number(savedPos.scrollY || 0) > 160;
      if (hadMoved) {
        const applyRestore = () => {
          if (!root.isConnected || !root.querySelector("#lessonSections")) return;
          const target = resolveSection(targetItem);
          if (target) window.scrollTo({ top: Math.max(0, target.getBoundingClientRect().top + window.scrollY - stickyOffset()), behavior: "auto" });
        };
        // The router resets scroll to the top right after render; restore just after it.
        restoreTimers.push(window.setTimeout(applyRestore, 40), window.setTimeout(applyRestore, 160));
      }
    } else {
      paintSectionNav(sectionItems[0]);
    }
    contextSection = sectionItems.find((entry) => entry.id === currentSectionId)?.title || "Overview";
    window.setTimeout(() => { restoringPos = false; }, 700);
  }

  root.querySelectorAll("[data-journey]").forEach((button) => {
    button.addEventListener("click", () => {
      const target = {
        read: root.querySelector("#lessonProse"),
        practice: root.querySelector(".practice, .gd-practice"),
        check: root.querySelector(".quiz"),
        notes: root.querySelector("#noteArea"),
      }[button.dataset.journey];
      if (!target) return;
      target.scrollIntoView({ behavior: s.settings.motion === false ? "auto" : "smooth", block: "start" });
      if (button.dataset.journey === "notes") target.focus({ preventScroll: true });
    });
  });

  /* ---------- code examples ---------- */
  let ranExample = false;
  let practicePassed = journeyDone.practice;
  root.querySelectorAll("[data-run-code]").forEach((button) => {
    button.addEventListener("click", () => { ranExample = true; paintFinish(); });
    button.addEventListener("click", async () => {
      const block = button.closest(".code-block");
      const source = sources.get(block.dataset.block);
      const output = block.querySelector(".run-out");
      const original = button.innerHTML;
      button.disabled = true;
      button.innerHTML = `${icon("timer")} Running`;
      output.hidden = false;
      output.className = "run-out loading";
      output.textContent = "Running Python…";
      const result = await runner.run({ code: source, timeout: 10000 });
      button.disabled = false;
      button.innerHTML = original;
      output.className = result.error ? "run-out err" : "run-out";
      output.textContent = resultOutput(result, "(no output — add a print() to see something)");
    });
  });

  root.querySelectorAll("[data-lcheck]").forEach((box) => {
    const buttons = Array.from(box.querySelectorAll("[data-lcheck-opt]"));
    const why = box.querySelector(".lcheck-why");
    buttons.forEach((button) => button.addEventListener("click", () => {
      if (box.dataset.answered) return;
      box.dataset.answered = "1";
      const right = Number(button.dataset.lcheckAnswer);
      const picked = Number(button.dataset.lcheckOpt);
      const correct = picked === right;
      const checkQuestion = box.querySelector(".lcheck-q")?.innerText || "Quick check";
      if (!correct) noteTutorMistake(checkQuestion, button.innerText || "Quick check answer");
      setTutorContext({
        section: "Quick check",
        question: plainLabel(checkQuestion, 160),
        lastAnswer: plainLabel(button.innerText || "", 120),
        lastCorrect: correct,
        wrongCount: tutorState.wrongCount,
        mistakes: tutorState.mistakes.slice(-4),
      });
      buttons.forEach((item, index) => {
        item.disabled = true;
        if (index === right) item.classList.add("right");
        if (index === picked && !correct) item.classList.add("wrong");
      });
      box.classList.add(correct ? "is-right" : "is-wrong");
      if (why) {
        why.hidden = false;
        why.insertAdjacentHTML("afterbegin", `<b>${correct ? "Correct." : "Not quite."}</b> `);
        // Disabled options cannot keep focus, so move it to the explanation.
        why.focus({ preventScroll: true });
      }
    }));
  });

  root.querySelectorAll("[data-copy-code]").forEach((button) => {
    button.addEventListener("click", async () => {
      const block = button.closest(".code-block");
      const ok = await copyText(sources.get(block.dataset.block));
      toast(ok ? "Code copied" : "Could not copy", { kind: ok ? "good" : "bad" });
    });
  });

  const loadInPlayground = (code, message) => {
    setPlaygroundCode(code);
    window.location.hash = "#/playground";
    toast(message, { kind: "good" });
  };
  root.querySelectorAll("[data-open-playground]").forEach((button) => {
    button.addEventListener("click", () => {
      const block = button.closest(".code-block");
      loadInPlayground(sources.get(block.dataset.block), "Example loaded in the playground");
    });
  });

  /* ---------- practice ---------- */
  let editor = null;
  let session = null;
  let unsub = () => {};
  let detachFill = () => {};
  if (isGodot) {
    wireGodotPractice(root, lesson);
    wireGodotVideoPanel(root);
    // Practice ticks (and Reset) change the journey flag inside
    // wireGodotPractice. Repaint the finish checklist and journey buttons
    // straight away so they never show stale state.
    root.addEventListener("gd-practice-sync", () => {
      paintFinish();
      paintJourney();
    });
  } else {
  const practiceOut = root.querySelector("#practiceOut");
  const practiceError = root.querySelector("#practiceError");
  const practiceHistory = root.querySelector("#practiceHistory");
  const practiceSaved = root.querySelector("#practiceSaved");
  const checkRows = Array.from(root.querySelectorAll("[data-check]"));
  const pyStatus = root.querySelector("#pyStatus");
  const runHistory = [];
  let runCount = 0;
  let savedTimer = null;

  function paintSaved() {
    if (!practiceSaved) return;
    practiceSaved.hidden = false;
    if (savedTimer) window.clearTimeout(savedTimer);
    savedTimer = window.setTimeout(() => { practiceSaved.hidden = true; }, 1400);
  }

  function paintHistory() {
    if (!practiceHistory) return;
    if (!runHistory.length) { practiceHistory.hidden = true; practiceHistory.innerHTML = ""; return; }
    practiceHistory.hidden = false;
    practiceHistory.innerHTML = `<span class="ph-label">Recent runs</span>${runHistory.map((run, index) => `<button class="ph-chip ${run.error ? "err" : run.passed ? "ok" : ""}" type="button" data-history="${index}" title="Load the code from this run">Run ${run.label} · ${run.error ? "error" : `${run.passed}/${run.total} checks`}</button>`).join("")}`;
  }
  practiceHistory?.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-history]");
    if (!button) return;
    const run = runHistory[Number(button.dataset.history)];
    if (!run) return;
    if (run.code !== editor.getValue()) {
      editor.setValue(run.code);
      setPracticeCode(lesson.id, run.code);
      paintSaved();
      toast(`Run ${run.label} loaded back into the editor`, { kind: "" });
    }
  });

  function clearPracticeError() {
    if (practiceError) { practiceError.hidden = true; practiceError.innerHTML = ""; }
    if (editor) editor.clearErrorLine();
  }

  function showPracticeError(info) {
    if (!practiceError || !info) return;
    practiceError.hidden = false;
    practiceError.innerHTML = `<div class="pe-head">${icon("bug")} <b>${esc(info.type)}</b>${info.line ? `<span class="pill warn">line ${info.line}</span>` : ""}<span class="pe-msg">${esc(info.message)}</span></div>
      <p><b>What it means:</b> ${esc(info.what)}</p>
      <p><b>How to fix it:</b> ${esc(info.fix)}</p>
      <div class="pe-foot">${info.tip ? `<span class="tiny">${esc(info.tip)}</span>` : "<span></span>"}<button class="link-btn" type="button" data-error-help>${icon("help")} Open the error in the assistant</button></div>`;
    practiceError.querySelector("[data-error-help]")?.addEventListener("click", (event) => openHelp("explain", { trigger: event.currentTarget, error: info }));
  }

  editor = createEditor(root.querySelector("#practiceEditor"), {
    value: starterCode,
    fileName: `${lesson.id.toLowerCase()}_practice.py`,
    label: `Practice editor for ${lesson.title}`,
    extraButton: `<button class="code-btn" type="button" data-open-help="hints" title="Open hints and help for this practice" aria-haspopup="dialog">${icon("help")} Help</button><button class="code-btn" type="button" data-reset-practice>${icon("refresh")} Reset</button>`,
    resizable: true,
    onChange: (code) => {
      setPracticeCode(lesson.id, code);
      paintSaved();
      // A changed draft makes the previous error card and line mark stale.
      if (practiceError && !practiceError.hidden) clearPracticeError();
    },
    onRun: runPractice,
  });
  session = createRunSession(editor);
  const onFillPractice = (event) => {
    const code = event.detail && event.detail.code;
    if (!editor || typeof code !== "string" || !code.trim()) return;
    if (code === editor.getValue()) {
      toast("That solution is already in the editor.", { kind: "" });
      editor.focus();
      return;
    }
    editor.setValue(code);
    setPracticeCode(lesson.id, code);
    clearPracticeError();
    paintSaved();
    root.querySelector(".practice")?.scrollIntoView({
      behavior: document.documentElement.dataset.motion === "off" ? "auto" : "smooth",
      block: "start",
    });
    window.setTimeout(() => { if (editor) editor.focus(); }, 250);
    toast("Worked solution loaded. Read each line, then run it to check your work.", { kind: "" });
  };
  root.addEventListener("cc:practice-fill", onFillPractice);
  detachFill = () => root.removeEventListener("cc:practice-fill", onFillPractice);

  root.querySelector("[data-reset-practice]")?.addEventListener("click", async () => {
    const ok = await confirmDialog({
      title: "Reset the practice editor?",
      body: "Your current code will be replaced with the starter. Notes, progress and the rest of the lesson stay.",
      confirm: "Reset code",
      danger: true,
    });
    if (!ok) return;
    session.cancel();
    clearPracticeError();
    editor.setValue(lesson.practice.starter);
    setPracticeCode(lesson.id, lesson.practice.starter);
    practiceOut.hidden = true;
    practiceOut.className = "run-out";
    practiceOut.textContent = "";
    checkRows.forEach((row) => {
      row.className = "check-row";
      row.querySelector("i").innerHTML = icon("clock");
      row.querySelector(".check-msg").textContent = "not run yet";
    });
    toast("Practice reset to the starter", { kind: "" });
  });

  unsub = runner.onStatus((state, message) => {
    if (!pyStatus) return;
    if (state === "loading") pyStatus.textContent = "Starting the bundled Python engine…";
    else if (state === "running") pyStatus.textContent = "Running…";
    else if (state === "error") pyStatus.textContent = `Python could not start: ${message}`;
    else if (state === "idle" && message) pyStatus.textContent = message;
    else if (state === "ready") pyStatus.textContent = "Python ready · Ctrl+Enter runs";
  });

  async function runPractice() {
    if (session.busy) return;
    const code = editor.getValue();
    clearPracticeError();
    practiceOut.hidden = false;
    practiceOut.className = "run-out loading";
    practiceOut.textContent = "Running Python…";
    checkRows.forEach((row) => {
      row.className = "check-row";
      row.querySelector("i").innerHTML = icon("clock");
      row.querySelector(".check-msg").textContent = "running…";
    });
    const outcome = await session.run({ code, checks: lesson.practice.checks, timeout: 12000 });
    if (outcome.status === "busy" || outcome.status === "stale") return;
    if (outcome.status === "error") {
      practiceOut.className = "run-out err";
      practiceOut.textContent = "Python could not start. Try Run again.";
      return;
    }
    if (outcome.status === "changed") {
      practiceOut.hidden = true;
      practiceOut.className = "run-out";
      practiceOut.textContent = "";
      checkRows.forEach((row) => {
        row.className = "check-row";
        row.querySelector("i").innerHTML = icon("clock");
        row.querySelector(".check-msg").textContent = "not run yet";
      });
      toast("Code changed during the run — run again to check the new version.", { kind: "warn" });
      return;
    }
    const result = outcome.result;
    const checks = result.checks || [];
    practiceOut.className = result.error ? "run-out err" : "run-out";
    practiceOut.textContent = resultOutput(result, "(no output — print something so you can see the result)");
    if (result.error) {
      const info = explainPythonError(result.error);
      if (info) {
        showPracticeError(info);
        if (info.line) editor.setErrorLine(info.line);
      }
    }
    runCount += 1;
    runHistory.unshift({
      code,
      label: runCount,
      passed: checks.filter((check) => check.passed).length,
      total: checks.length,
      error: Boolean(result.error),
    });
    if (runHistory.length > 4) runHistory.length = 4;
    paintHistory();
    checks.forEach((check, index) => {
      const row = checkRows[index];
      if (!row) return;
      row.className = `check-row ${check.passed ? "pass" : "fail"}`;
      row.querySelector("i").innerHTML = icon(check.passed ? "check" : "x");
      row.querySelector(".check-msg").textContent = check.passed ? "passed" : (check.message || "failed").split("\n").pop();
    });
    if (!result.error && checks.length && checks.every((check) => check.passed)) {
      practicePassed = true;
      markJourney(lesson.id, "practice");
      paintFinish();
      paintJourney();
      toast("All checks passed. That is the idea.", { kind: "good", title: "Practice done." });
      celebrate(12);
    }
    const failedChecks = checks.filter((check) => !check.passed);
    if (result.error || failedChecks.length) {
      const failNote = result.error ? "The practice stopped with a Python error." : `Practice check failed: ${failedChecks[0]?.name || "output"}`;
      noteTutorMistake(lesson.practice.brief || lesson.practice.title || "Practice", failNote);
      setTutorContext({
        section: "Practice",
        question: plainLabel(lesson.practice.brief || lesson.practice.title || "Practice", 160),
        lastAnswer: failNote,
        lastCorrect: false,
        wrongCount: tutorState.wrongCount,
        mistakes: tutorState.mistakes.slice(-4),
      });
    } else if (checks.length) {
      setTutorContext({
        section: "Practice",
        question: plainLabel(lesson.practice.brief || lesson.practice.title || "Practice", 160),
        lastAnswer: "All practice checks passed.",
        lastCorrect: true,
        wrongCount: tutorState.wrongCount,
        mistakes: tutorState.mistakes.slice(-4),
      });
    }
  }
  }

  /* ---------- predict & check ---------- */
  if (predictBlock) {
    const predictInput = root.querySelector("#predictInput");
    const predictRunBtn = root.querySelector("#predictRun");
    const predictRevealBtn = root.querySelector("#predictReveal");
    const predictNote = root.querySelector("#predictNote");
    const predictResult = root.querySelector("#predictResult");
    const predictVerdict = root.querySelector("#predictVerdict");
    const predictGuess = root.querySelector("#predictGuess");
    const predictActual = root.querySelector("#predictActual");
    const normalizeOut = (text) => String(text || "").replace(/\r/g, "").split("\n").map((line) => line.replace(/\s+$/g, "")).join("\n").trim();
    let predictBusy = false;
    const runPredict = async (compare) => {
      if (predictBusy) return;
      predictBusy = true;
      predictRunBtn.disabled = true;
      predictRevealBtn.disabled = true;
      predictNote.textContent = "Running Python…";
      const result = await runner.run({ code: predictBlock.source, timeout: 12000 });
      predictBusy = false;
      predictRunBtn.disabled = false;
      predictRevealBtn.disabled = false;
      predictNote.textContent = "Runs in the same Python engine as the practice.";
      const actualText = result.error ? resultOutput(result, "(no output)") : (result.stdout || "").replace(/\n+$/, "");
      const guess = predictInput.value;
      predictResult.hidden = false;
      predictGuess.textContent = guess.trim() ? guess.replace(/\s+$/, "") : "(no guess written)";
      predictActual.textContent = actualText || "(no output)";
      if (result.error) {
        predictVerdict.className = "predict-verdict warn";
        predictVerdict.innerHTML = `${icon("info")} The real code stopped with an error. Read the error type and line number; the code needs a fix before it can print anything.`;
      } else if (compare && normalizeOut(guess) && normalizeOut(guess) === normalizeOut(actualText)) {
        predictVerdict.className = "predict-verdict good";
        predictVerdict.innerHTML = `${icon("check")} Your prediction matched the real output. You traced the code correctly.`;
        celebrate(8);
      } else if (compare) {
        predictVerdict.className = "predict-verdict warn";
        predictVerdict.innerHTML = `${icon("bulb")} Not the same yet. Compare your guess with the real output line by line, then say why they differ.`;
      } else {
        predictVerdict.className = "predict-verdict";
        predictVerdict.innerHTML = `${icon("eye")} Here is the real output. Write your guess in the box, then press Run and compare to see how close you were.`;
      }
    };
    predictRunBtn?.addEventListener("click", () => runPredict(true));
    predictRevealBtn?.addEventListener("click", () => runPredict(false));
    predictInput?.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        runPredict(true);
      }
    });
  }

  /* ---------- quiz ---------- */
  const answered = new Map();
  const quizPill = root.querySelector("#quizPill");
  const quizNote = root.querySelector("#quizNote");
  const quizRetry = root.querySelector("#quizRetry");
  const quizReview = root.querySelector("#quizReview");

  // Show the questions missed in the latest check, with the correct answer and
  // the reason, so a learner can review them before retrying.
  function paintQuizReview() {
    if (!quizReview) return;
    const missed = missedItems(lesson.id);
    if (!missed.length) {
      quizReview.hidden = true;
      quizReview.innerHTML = "";
      return;
    }
    quizReview.hidden = false;
    quizReview.innerHTML = `<div class="qr-head"><b>${icon("target")} Review your last mistakes</b><span class="tiny">${missed.length} question${missed.length === 1 ? "" : "s"} to look at again</span></div>
      <div class="qr-list">${missed.map((item) => `<div class="qr-item"><span class="qr-num">Q${item.index + 1}</span><div><b>${esc(item.q)}</b><span>Correct answer: <code>${esc(item.answer)}</code></span><small>${esc(item.why)}</small></div></div>`).join("")}</div>`;
  }
  paintQuizReview();

  function paintFinish() {
    const savedPractice = journeyFor(lesson.id).practice;
    const practiceDone = isGodot ? Boolean(savedPractice) : practicePassed;
    const states = {
      read: journeyFor(lesson.id).read,
      run: ranExample || practiceDone,
      practice: practiceDone,
      quiz: Boolean(s.quiz[lesson.id]) || answered.size === lesson.quiz.length,
    };
    root.querySelectorAll("[data-fc]").forEach((row) => {
      const ok = Boolean(states[row.dataset.fc]);
      row.classList.toggle("done", ok);
      row.querySelector("i").innerHTML = icon(ok ? "check" : "clock");
    });
  }

  function paintStretch() {
    const boxes = Array.from(root.querySelectorAll("[data-stretch]"));
    const done = boxes.filter((box) => box.checked).length;
    const count = root.querySelector("[data-stretch-count]");
    if (count) {
      count.textContent = `${done} / ${boxes.length}`;
      count.classList.toggle("good", done === boxes.length);
    }
  }

  function paintJourney() {
    const noteText = root.querySelector("#noteArea")?.value ?? s.notes[lesson.id] ?? "";
    const states = journeySnapshot(lesson, noteText);
    const firstOpen = journeyOrder.find(([key]) => !states[key])?.[0] || "";
    root.querySelectorAll("[data-journey]").forEach((button) => {
      const key = button.dataset.journey;
      const complete = Boolean(states[key]);
      button.classList.toggle("done", complete);
      button.classList.toggle("active", !complete && key === firstOpen);
      if (!complete && key === firstOpen) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
      const badge = button.querySelector("b");
      if (badge) badge.innerHTML = complete ? icon("check") : String(journeyOrder.findIndex(([item]) => item === key) + 1);
      button.setAttribute("aria-label", `${journeyOrder.find(([item]) => item === key)?.[1] || key}: ${complete ? "done" : "not done"}`);
    });
  }

  root.querySelectorAll("[data-stretch]").forEach((box) => {
    box.addEventListener("change", () => {
      const result = toggleStretch(lesson.id, Number(box.dataset.stretch));
      box.closest(".stretch-item")?.classList.toggle("on", box.checked);
      const check = box.closest(".stretch-item")?.querySelector(".stretch-check");
      if (check) check.innerHTML = icon(box.checked ? "check" : "clock");
      paintStretch();
      if (result.gained) {
        toast("All three stretch tasks done · +3 XP", { kind: "good", title: "Extra reps." });
        celebrate(10);
      }
    });
  });
  root.querySelector("[data-stretch-reset]")?.addEventListener("click", () => {
    resetStretch(lesson.id);
    root.querySelectorAll("[data-stretch]").forEach((box) => {
      box.checked = false;
      box.closest(".stretch-item")?.classList.remove("on");
      const check = box.closest(".stretch-item")?.querySelector(".stretch-check");
      if (check) check.innerHTML = icon("clock");
    });
    paintStretch();
    toast("Stretch ticks reset. The XP already earned stays.", { kind: "" });
  });

  function paintQuizMeta() {
    const record = s.quiz[lesson.id];
    if (!record) return;
    const meta = quizMetaFor(record);
    quizPill.hidden = false;
    quizPill.className = meta.cls;
    quizPill.innerHTML = meta.html;
    quizNote.textContent = `Best check: ${record.correct} / ${record.total}`;
    quizRetry.hidden = false;
  }

  const quizProgress = root.querySelector("#quizProgress");
  quizRetry.addEventListener("click", () => {
    answered.clear();
    if (quizProgress) quizProgress.textContent = `0 of ${lesson.quiz.length} answered`;
    root.querySelectorAll("[data-question]").forEach((group) => {
      group.querySelectorAll(".quiz-opt").forEach((option) => {
        option.disabled = false;
        option.classList.remove("correct", "wrong");
      });
      const explain = group.querySelector("[data-explain]");
      explain.hidden = true;
      explain.innerHTML = "";
    });
    quizRetry.hidden = true;
    quizNote.textContent = "Try again. Read every explanation before choosing.";
    const firstOption = root.querySelector(".quiz-opt");
    firstOption?.focus({ preventScroll: true });
    firstOption?.closest("[data-question]")?.scrollIntoView({ block: "center" });
  });

  root.querySelectorAll("[data-option]").forEach((button) => {
    button.addEventListener("click", () => {
      const qIndex = Number(button.dataset.q);
      if (answered.has(qIndex)) return;
      const optionIndex = Number(button.dataset.option);
      const question = lesson.quiz[qIndex];
      const { order, correct } = quizOrder(question);
      const ok = optionIndex === correct;
      const pickedText = question.options[order[optionIndex]];
      answered.set(qIndex, ok);
      if (!ok) noteTutorMistake(question.q, pickedText);
      setTutorContext({
        section: "Check yourself",
        question: plainLabel(question.q, 160),
        lastAnswer: plainLabel(pickedText, 120),
        lastCorrect: ok,
        wrongCount: tutorState.wrongCount,
        mistakes: tutorState.mistakes.slice(-4),
      });
      if (quizProgress) quizProgress.textContent = `${answered.size} of ${lesson.quiz.length} answered`;
      const group = button.closest("[data-question]");
      group.querySelectorAll(".quiz-opt").forEach((option) => {
        option.disabled = true;
        const index = Number(option.dataset.option);
        if (index === correct) option.classList.add("correct");
        else if (index === optionIndex) option.classList.add("wrong");
      });
      const explain = group.querySelector("[data-explain]");
      explain.hidden = false;
      explain.innerHTML = `<b>${optionIndex === correct ? "Correct." : "Not quite."}</b> ${md(question.why)}`;
      if (answered.size === lesson.quiz.length) {
        const correct = Array.from(answered.values()).filter(Boolean).length;
        const wrong = Array.from(answered.entries()).filter(([, ok]) => !ok).map(([index]) => index);
        const result = recordQuiz(lesson.id, correct, lesson.quiz.length);
        try {
          revisionApi.scheduleLessonRevision?.(lesson.id, { lesson, result: { correct, total: lesson.quiz.length, wrong } });
        } catch {
          /* revision scheduling is optional here */
        }
        paintQuizMeta();
        paintFinish();
        paintJourney();
        if (correct === lesson.quiz.length) {
          toast(result.gained ? `Check answered correctly · +${result.gained} XP` : "Check answered correctly · no new XP on a retry", { kind: "good" });
        } else {
          toast("Check recorded. Refine AI 6 is opening your revision plan.", { kind: "warn" });
        }
        window.setTimeout(() => {
          openRevisionCoach({ lessonId: lesson.id, correct, total: lesson.quiz.length, wrong, source: "lesson" });
          paintQuizReview();
        }, 420);
      }
    });
  });

  /* ---------- notes ---------- */
  const noteArea = root.querySelector("#noteArea");
  const noteSaved = root.querySelector("#noteSaved");
  const noteCount = root.querySelector("#noteCount");
  const commitNote = debounce(() => {
    setNote(lesson.id, noteArea.value);
    noteSaved.classList.add("show");
    window.setTimeout(() => noteSaved.classList.remove("show"), 1400);
  }, 500);
  // The router flushes notes when navigating, but a reload or a closed tab
  // never runs the route cleanup. Flush the pending debounce on page hide.
  const flushNote = () => commitNote.flush();
  const flushHiddenNote = () => { if (document.hidden) flushNote(); };
  window.addEventListener("pagehide", flushNote);
  document.addEventListener("visibilitychange", flushHiddenNote);
  noteArea.addEventListener("input", () => {
    noteCount.textContent = `${noteArea.value.length} chars`;
    commitNote();
    paintJourney();
  });

  /* ---------- bookmark + complete ---------- */
  const bookmarkButton = root.querySelector("#bookmarkBtn");
  bookmarkButton.addEventListener("click", () => {
    const nowSaved = toggleBookmark(lesson.id);
    bookmarkButton.setAttribute("aria-pressed", String(nowSaved));
    bookmarkButton.innerHTML = `${icon("bookmark")} ${nowSaved ? "Saved" : "Bookmark"}`;
    toast(nowSaved ? "Bookmarked — find it on Progress" : "Bookmark removed", { kind: nowSaved ? "good" : "" });
  });

  const doneButton = root.querySelector("#doneBtn");
  const nextUp = root.querySelector("#nextUp");
  const focusButton = root.querySelector("#focusBtn");

  focusButton?.addEventListener("click", () => {
    const current = focusState();
    if (current.running) {
      toggleFocus();
      toast("Focus paused. The timer is in the top bar.", { kind: "" });
      return;
    }
    startFocus(10);
    toast("10-minute focus started. Start with the practice.", { kind: "good", title: "One thing at a time." });
    root.querySelector(".practice")?.scrollIntoView({ behavior: s.settings.motion === false ? "auto" : "smooth", block: "start" });
  });

  function paintNextUp() {
    if (!isDone(lesson.id)) {
      nextUp.hidden = true;
      nextUp.innerHTML = "";
      return;
    }
    if (next) {
      nextUp.innerHTML = `<div><div class="eyebrow">Lesson complete</div><b>Next: ${esc(next.title)}</b><div class="nu-sub">Lesson ${next.number} · ${next.minutes} min · ${esc(module.title)}</div></div><a class="btn primary sm" href="#/lesson/${next.id}">Continue ${icon("arrow")}</a>`;
    } else {
      const remaining = track.lessons.filter((item) => !isDone(item.id)).length;
      const trackName = isGodot ? "Godot track" : "course";
      nextUp.innerHTML = remaining === 0
        ? `<div><div class="eyebrow">${isGodot ? "Track complete" : "Course complete"}</div><b>You finished every lesson.</b><div class="nu-sub">${isGodot ? "Now build the small game you planned. One screen. Finish it." : "Keep the streak going with homework and the playground."}</div></div><a class="btn primary sm" href="#/progress">See progress ${icon("arrow")}</a>`
        : `<div><div class="eyebrow">Last lesson complete</div><b>You finished the final lesson.</b><div class="nu-sub">${remaining} lesson${remaining === 1 ? "" : "s"} still open in the ${trackName}.</div></div><a class="btn primary sm" href="${track.href}">Back to the ${trackName} ${icon("arrow")}</a>`;
    }
    nextUp.hidden = false;
  }

  paintNextUp();

  doneButton.addEventListener("click", () => {
    if (!isDone(lesson.id) && s.settings.strictMode && !s.quiz[lesson.id]) {
      toast("Strict mode is on. Answer the check question first.", { kind: "warn", title: "One step left." });
      root.querySelector(".quiz")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (isDone(lesson.id)) {
      uncompleteLesson(lesson.id);
      doneButton.classList.remove("done");
      doneButton.innerHTML = `${icon("check")} Mark lesson complete`;
      toast("Marked as not complete. Your notes and code are still here.", { kind: "warn" });
    } else {
      const result = completeLesson(lesson.id, { quiz: s.quiz[lesson.id] });
      try {
        revisionApi.scheduleLessonRevision?.(lesson.id, { lesson, result: { completed: true, quiz: s.quiz[lesson.id] || null } });
      } catch {
        /* revision scheduling is optional here */
      }
      doneButton.classList.add("done");
      doneButton.innerHTML = `${icon("check")} Completed — undo`;
      toast(`+${result.gained} XP · lesson complete`, { kind: "good", title: "Progress saved." });
      celebrate(16);
    }
    paintNextUp();
    paintFinish();
    paintJourney();
  });

  /* ---------- video pane ---------- */
  const grid = root.querySelector("#lessonGrid");
  const watchButton = root.querySelector("#watchBtn");
  const videoHost = root.querySelector("#videoHost");
  let walkthrough = null;

  function ensureVideo() {
    if (walkthrough) return;
    walkthrough = new Walkthrough(videoHost, lesson, {
      track: track.id,
      mode: ["video", "docs", "walkthrough"].includes(s.settings.videoTab) ? s.settings.videoTab : "video",
      onOpenPlayground: (code) => loadInPlayground(code, "Step loaded in the playground"),
      onSetting: (kind, value) => {
        if (kind === "tab") setSetting("videoTab", value);
        if (kind === "close") closeVideo();
      },
    });
  }
  function openVideo() {
    grid.classList.add("video-open");
    watchButton.setAttribute("aria-pressed", "true");
    watchButton.innerHTML = `${icon("video")} Hide video`;
    setSetting("videoOpen", true);
    ensureVideo();
  }
  function closeVideo() {
    grid.classList.remove("video-open");
    watchButton.setAttribute("aria-pressed", "false");
    watchButton.innerHTML = `${icon("video")} Watch & learn`;
    setSetting("videoOpen", false);
  }
  watchButton.addEventListener("click", () => {
    if (grid.classList.contains("video-open")) closeVideo();
    else openVideo();
  });
  root.querySelector("#quizWatch")?.addEventListener("click", () => {
    openVideo();
    walkthrough?.setMode("video");
    root.querySelector(".quiz")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  root.querySelector("#refineLessonBtn")?.addEventListener("click", () => {
    openRefine({ prompt: "Explain this lesson in simple words." });
  });
  root.querySelectorAll("[data-help-refine]").forEach((button) => {
    button.addEventListener("click", () => {
      openRefine({ prompt: "Give me one hint for the practice. Do not give the full answer yet." });
    });
  });
  root.querySelectorAll("[data-help-watch]").forEach((button) => {
    button.addEventListener("click", () => {
      openVideo();
      walkthrough?.setMode("walkthrough");
      videoHost.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  });
  root.querySelectorAll("[data-help-note]").forEach((button) => {
    button.addEventListener("click", () => {
      const area = root.querySelector("#noteArea");
      if (!area) return;
      area.scrollIntoView({ behavior: "smooth", block: "center" });
      area.focus({ preventScroll: true });
    });
  });

  /* ---------- learning assistant ---------- */
  let helpApi = null;
  function openHelp(mode, opts = {}) {
    if (helpApi) { helpApi.close(false); helpApi = null; }
    const trigger = opts.trigger || root.querySelector("#lessonHelpBtn");
    helpApi = openLessonHelp({
      lesson,
      root,
      trigger,
      sources,
      editor,
      mode: mode || "guide",
      error: opts.error || null,
      onOpenVideo: (videoMode) => {
        openVideo();
        walkthrough?.setMode(videoMode || "video");
        videoHost.scrollIntoView({ behavior: "smooth", block: "nearest" });
      },
      onTryCode: (code) => loadInPlayground(code, "Example loaded in the playground"),
    });
  }
  root.querySelector("#lessonHelpBtn")?.addEventListener("click", (event) => openHelp("guide", { trigger: event.currentTarget }));
  root.querySelector(".practice")?.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-open-help]");
    if (!button) return;
    openHelp(button.dataset.openHelp || "hints", { trigger: button });
  });

  /* ---------- lesson tools: whiteboard + quick games ---------- */
  const whiteboardBtn = root.querySelector("#whiteboardBtn");
  const boardDot = root.querySelector("#whiteboardDot");
  let closeBoard = () => {};
  let closeGame = () => {};
  const paintBoardDot = (has) => {
    if (boardDot) boardDot.hidden = !has;
  };
  paintBoardDot(hasSketch(lesson.id));
  const launchBoard = (trigger) => {
    closeGame();
    closeGame = () => {};
    closeBoard = openWhiteboard({ lesson, trigger, onChange: paintBoardDot });
  };
  const launchGame = (opener, trigger) => {
    closeBoard();
    closeBoard = () => {};
    closeGame();
    closeGame = opener({ lesson, trigger });
  };
  whiteboardBtn?.addEventListener("click", () => launchBoard(whiteboardBtn));
  root.querySelector("#matchBtn")?.addEventListener("click", (event) => launchGame(openGameHub, event.currentTarget));
  root.querySelectorAll("[data-open-board], [data-help-board]").forEach((button) => {
    button.addEventListener("click", () => launchBoard(button));
  });
  root.querySelectorAll("[data-open-match]").forEach((button) => {
    button.addEventListener("click", () => launchGame(openTermMatch, button));
  });
  root.querySelectorAll("[data-open-fill]").forEach((button) => {
    button.addEventListener("click", () => launchGame(openFillGap, button));
  });
  root.querySelectorAll("[data-open-order]").forEach((button) => {
    button.addEventListener("click", () => launchGame(openOrderLines, button));
  });

  /* ---------- teach it back ---------- */
  const teachInput = root.querySelector("#teachBackInput");
  const teachFeedback = root.querySelector("#teachBackFeedback");
  const teachScore = root.querySelector("#tbScore");
  root.querySelector("#teachBackCheck")?.addEventListener("click", () => {
    const result = checkExplanation(lesson, teachInput?.value || "");
    if (teachInput?.value.trim()) saveExplanation(lesson.id, teachInput.value, result.score);
    if (teachScore) {
      teachScore.hidden = false;
      teachScore.textContent = `Saved · ${result.score}%`;
      teachScore.className = `pill ${result.ok ? "good" : "warn"}`;
    }
    if (teachFeedback) {
      teachFeedback.hidden = false;
      teachFeedback.className = `tb-feedback ${result.ok ? "good" : "warn"}`;
      teachFeedback.innerHTML = `<b>${result.score}%</b> ${esc(result.feedback)}${result.missing.length ? ` <span class="tiny">Try adding: ${result.missing.map((term) => `<code>${esc(term)}</code>`).join(", ")}.</span>` : ""}${result.ok ? "" : `<br><button class="btn secondary sm" type="button" data-teach-explain>${icon("book")} Read the simple explanation</button>`}`;
      const explainBtn = teachFeedback.querySelector("[data-teach-explain]");
      explainBtn?.addEventListener("click", () => {
        openLessonHelp({ lesson, root, trigger: explainBtn, mode: "explain" });
      });
    }
    if (result.ok) {
      celebrate(8);
      toast("Explanation saved. That is real recall.", { kind: "good" });
    }
  });
  if (videoOpen) ensureVideo();
  paintStretch();
  paintFinish();
  paintJourney();

  // Read counts when the prose has been reached, not when a fixed timer ends.
  // A short visible dwell stops an instant jump to the bottom from counting.
  // A short lesson that fits on one screen is reached without a scroll.
  let readTimer = null;
  const proseHost = root.querySelector("#lessonProse");
  const proseEndReached = () => !proseHost || proseHost.getBoundingClientRect().bottom <= window.innerHeight * 0.92;
  // The Desktop preview reports "hidden" while it is focused. Focus counts as
  // readable, so Read can still complete there.
  const readableNow = () => document.visibilityState === "visible" || document.hasFocus();
  let readSince = readableNow() ? Date.now() : 0;
  const onReadCheck = () => markRead();
  const stopReadWatch = () => {
    if (readTimer) window.clearInterval(readTimer);
    readTimer = null;
    window.removeEventListener("scroll", onReadCheck);
    window.removeEventListener("focus", onReadCheck);
    document.removeEventListener("visibilitychange", onReadCheck);
  };
  const markRead = () => {
    if (journeyFor(lesson.id).read) { stopReadWatch(); return; }
    if (!readableNow()) { readSince = 0; return; }
    if (!readSince) readSince = Date.now();
    if (Date.now() - readSince < READ_DWELL_MS || !proseEndReached()) return;
    markJourney(lesson.id, "read");
    paintJourney();
    paintFinish();
    stopReadWatch();
  };
  if (!journeyFor(lesson.id).read) {
    readTimer = window.setInterval(markRead, 500);
    window.addEventListener("scroll", onReadCheck, { passive: true });
    window.addEventListener("focus", onReadCheck);
    document.addEventListener("visibilitychange", onReadCheck);
  }

  return () => {
    detachFill();
    stopReadWatch();
    window.removeEventListener("scroll", updateReadBar);
    window.removeEventListener("resize", updateReadBar);
    window.removeEventListener("scroll", onSectionScroll);
    window.removeEventListener("pagehide", saveCurrentPosition);
    window.removeEventListener("wheel", endRestoreFlag);
    window.removeEventListener("touchstart", endRestoreFlag);
    window.removeEventListener("keydown", endRestoreFlag);
    if (spyRaf) window.cancelAnimationFrame(spyRaf);
    if (saveTimer) window.clearTimeout(saveTimer);
    restoreTimers.forEach((timer) => window.clearTimeout(timer));
    if (!restoringPos) saveCurrentPosition();
    if (getTutorContext().lessonId === lesson.id) clearTutorContext();
    closeBoard();
    closeGame();
    if (helpApi) { helpApi.close(false); helpApi = null; } else closeLessonHelp(false);
    if (savedTimer) window.clearTimeout(savedTimer);
    if (session) session.dispose();
    commitNote.flush();
    window.removeEventListener("pagehide", flushNote);
    document.removeEventListener("visibilitychange", flushHiddenNote);
    unsub();
    if (editor) editor.destroy();
    if (walkthrough) walkthrough.destroy();
  };
}
