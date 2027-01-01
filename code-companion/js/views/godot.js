// Godot Learning 2.0 home (#/godot). One clear path through six stages:
// what Godot is, where the learner is, topic filters, inline search, stage
// cards, real evidence and access to Projects, Revision and Arcade.
import {
  GODOT_DOCS, GODOT_LESSONS, GODOT_LINKS, GODOT_MEDIA, GODOT_MILESTONES, GODOT_MODULES,
  GODOT_TOPICS, GODOT_VERSION, GODOT_VIDEOS,
} from "../data/godot.js";
import { videosForLesson } from "../data/lesson-videos.js";
import { PROJECTS } from "../learning/projects-data.js";
import { revisionOverview } from "../revision.js";
import { s, isDone, nextLesson, progressPct, moduleStats, journeyFor } from "../state.js";
import { esc, formatMinutes, highlight, icon, md } from "../util.js";
import { lessonCardHtml } from "../lesson-card.js";
import { trackSwitchHtml } from "./track-switch.js";

function norm(value) {
  return String(value == null ? "" : value)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function searchTextFor(lesson) {
  const headings = (lesson.body || [])
    .filter((block) => block && block.t === "h")
    .map((block) => block.text || "");
  const terms = (lesson.terms || []).map((term) => `${term.term || ""} ${term.def || ""}`);
  const checks = (lesson.body || [])
    .filter((block) => block && block.t === "check")
    .map((block) => block.q || "");
  return norm([
    lesson.id,
    lesson.title,
    lesson.blurb,
    lesson.outcome,
    ...(lesson.objectives || []),
    ...(lesson.keywords || []),
    ...headings,
    ...terms,
    ...checks,
    lesson.practice?.brief || "",
    lesson.topic || "",
    lesson.stageTitle || "",
  ].join(" "));
}

function videoPreviewFor(nextLessonItem) {
  const picks = videosForLesson(nextLessonItem.id) || [];
  if (picks.length) {
    return {
      video: picks[0],
      forLesson: nextLessonItem,
      focused: true,
    };
  }
  return {
    video: GODOT_VIDEOS[0],
    forLesson: nextLessonItem,
    focused: false,
  };
}

export function render(root) {
  const total = GODOT_LESSONS.length;
  const done = GODOT_LESSONS.filter((lesson) => isDone(lesson.id)).length;
  const pct = progressPct(GODOT_LESSONS);
  const next = nextLesson(GODOT_LESSONS);
  const started = done > 0;
  const allDone = done === total;
  const minutes = GODOT_LESSONS.reduce((sum, lesson) => sum + lesson.minutes, 0);
  const currentStage = GODOT_MODULES.find((stage) => stage.id === next.m) || GODOT_MODULES[0];

  const practiceStarted = GODOT_LESSONS.filter((lesson) => {
    if (journeyFor(lesson.id).practice) return true;
    const marks = s.godotSteps?.[lesson.id];
    return Array.isArray(marks) && marks.some(Boolean);
  }).length;
  const quizPassed = GODOT_LESSONS.filter((lesson) => {
    const record = s.quiz?.[lesson.id];
    return Boolean(record && Number(record.total) > 0 && Number(record.correct) === Number(record.total));
  }).length;
  let revision = null;
  try {
    revision = revisionOverview(s);
  } catch (error) {
    revision = null;
  }
  const revisionDue = revision ? revision.dueCount : 0;
  const revisionScheduled = revision ? revision.scheduled.length : 0;

  const godotProjects = PROJECTS.filter((project) => project.subject === "Godot" || project.kind === "godot" || project.runnable === false).length;
  const nextMilestone = GODOT_MILESTONES[next.m - 1] || currentStage.outcome;
  const preview = videoPreviewFor(next);
  const previewVideo = preview.video;
  const previewVersion = previewVideo.version || "Godot 4";
  const previewNote = previewVideo.matchWhy || previewVideo.note || "A focused video pick for this lesson.";
  const arcade = s.arcade || {};

  root.innerHTML = `
    <div class="cl27 godot27 g29">
      <div class="page-head g29-head">
        <div>
          <div class="eyebrow">${icon("gamepad")} Godot track · Godot ${GODOT_VERSION} · GDScript</div>
          <h1>Learn Godot. Build real games.</h1>
          <p class="page-sub">Godot is a free game engine. You build a game from <b>nodes</b> and <b>scenes</b>, and write <b>GDScript</b> to make them move, react and score. This path takes you from opening the editor to exporting a small 2D game you can share.</p>
        </div>
        <div class="page-actions">
          <a class="btn primary" href="#/lesson/${esc(next.id)}">${allDone ? "Revisit the track" : started ? "Continue the track" : "Start the track"} ${icon("arrow")}</a>
        </div>
      </div>

      ${trackSwitchHtml("godot")}

      <section class="g29-hero card" aria-labelledby="g29HeroTitle">
        <div class="g29-hero-copy">
          <span class="g29-badge">${icon("gamepad")} ${done} of ${total} lessons done · ${pct}%</span>
          <h2 id="g29HeroTitle">From your first scene to your own 2D game.</h2>
          <p>Six stages teach the engine and the language together: first the editor and GDScript, then movement, collisions and signals, then the systems a real game needs. Every lesson ends with a task you do in Godot on your PC.</p>
          <div class="g29-hero-progress">
            <div class="progress" role="progressbar" aria-label="Godot track progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
            <span>${done} / ${total} lessons · ${pct}%</span>
          </div>
          <dl class="g29-facts">
            <div><dt>${total}</dt><dd>lessons in 6 stages</dd></div>
            <div><dt>${formatMinutes(minutes)}</dt><dd>of guided steps</dd></div>
            <div><dt>${currentStage.id}<span>/6</span></dt><dd>your current stage</dd></div>
          </dl>
          <div class="g29-hero-actions">
            <a class="btn primary" href="#/lesson/${esc(next.id)}">${allDone ? "Open G16 again" : started ? "Continue" : "Open the first lesson"}: ${esc(next.id)} ${icon("arrow")}</a>
            <a class="btn secondary" href="#/revision">${icon("refresh")} Practise what you learned</a>
          </div>
        </div>
        <div class="g29-hero-art">
          <figure class="g29-media">
            <img src="${GODOT_MEDIA.hero.src}" alt="${esc(GODOT_MEDIA.hero.alt)}" loading="lazy" width="1000" height="525" />
            <figcaption>Official Godot Engine art · free, no account</figcaption>
          </figure>
        </div>
      </section>

      <section class="g29-position" aria-labelledby="g29PosTitle">
        <div class="g29-here card">
          <span class="eyebrow">${icon("target")} ${allDone ? "Track complete" : "Where you are"}</span>
          <h2 id="g29PosTitle">${allDone ? "You finished all six stages." : `Stage ${currentStage.id} of 6 · ${esc(currentStage.title)}`}</h2>
          ${allDone ? `
            <p>Every lesson is complete. Keep the skills sharp with revision, or go back to any stage and rebuild its project your own way.</p>
            <a class="btn primary sm" href="#/lesson/${esc(next.id)}">${icon("book")} Revisit ${esc(next.id)}</a>
          ` : `
            <p class="g29-here-next"><span class="g29-next-id">${esc(next.id)}</span> <b>${esc(next.title)}</b> <span class="g29-meta-dot">·</span> ${next.minutes} min</p>
            <p class="g29-here-milestone"><b>Next ability:</b> ${esc(nextMilestone)}</p>
            <a class="btn primary sm" href="#/lesson/${esc(next.id)}">${icon("play")} ${started ? "Continue lesson" : "Start lesson"} ${esc(next.id)} ${icon("arrow")}</a>
          `}
          <p class="g29-here-note">Lessons build on each other, but none are locked. Open any lesson at any time.</p>
        </div>

        <div class="g29-evidence card">
          <span class="eyebrow">${icon("chart")} What your work shows so far</span>
          <h2 id="g29EvidenceTitle">Real evidence, not points.</h2>
          <p class="g29-evidence-sub">These numbers come from what you actually did on this device: completed lessons, practice ticks, quiz best scores and scheduled revision.</p>
          <div class="g29-stats">
            <div class="g29-stat"><b>${done}<span>/${total}</span></b><small>Lessons completed</small></div>
            <div class="g29-stat"><b>${practiceStarted}</b><small>Lessons with practice started</small></div>
            <div class="g29-stat"><b>${quizPassed}</b><small>Quiz checks with full marks</small></div>
            <div class="g29-stat"><b>${revisionDue}</b><small>Revision items due now${revisionScheduled ? ` · ${revisionScheduled} lesson${revisionScheduled === 1 ? "" : "s"} scheduled` : ""}</small></div>
          </div>
          <p class="g29-evidence-foot">${icon("info")} A finished lesson is a start, not a certificate. Practice ticks and revision show what you can do without notes.</p>
        </div>
      </section>

      <div class="g29-note">
        ${icon("info")}
        <span><b>An honest limit:</b> this app cannot run GDScript. Godot runs it on your computer. Each lesson gives you the exact clicks, the full script with line-by-line explanations, practice checks you tick when you see it work, and independent exercises. Project packs give you real <code>project.godot</code>, scene and script files to open in Godot.</span>
      </div>

      <section class="g29-controls card" aria-labelledby="g29ExploreTitle">
        <div class="g29-controls-head">
          <div>
            <span class="eyebrow">${icon("search")} Find your next step</span>
            <h2 id="g29ExploreTitle">Explore by topic or search</h2>
          </div>
          <span class="pill plain" id="g29ShowingCount">${total} lessons</span>
        </div>

        <div class="g29-search">
          <label class="g29-search-label" for="g29Search">Search the Godot track</label>
          <div class="g29-search-box">
            <span class="g29-search-ico" aria-hidden="true">${icon("search")}</span>
            <input id="g29Search" type="search" autocomplete="off" spellcheck="false" placeholder="Try “signals”, “CharacterBody2D”, “loops” or “camera”" aria-describedby="g29SearchStatus" />
            <button class="g29-search-clear" id="g29SearchClear" type="button" aria-label="Clear search" hidden>${icon("x")}</button>
          </div>
          <p class="g29-search-status" id="g29SearchStatus" role="status" aria-live="polite">Showing all ${total} lessons in learning order.</p>
        </div>

        <div class="g29-topics" role="group" aria-label="Filter lessons by topic">
          ${GODOT_TOPICS.map((topic) => {
            if (topic.href) {
              return `<a class="chip g29-chip g29-chip-link" href="${topic.href}">${icon(topic.icon)} ${esc(topic.label)} ${icon("arrow")}</a>`;
            }
            const count = topic.topic ? topic.lessonIds.length : total;
            return `<button class="chip g29-chip ${topic.id === "all" ? "active" : ""}" type="button" data-topic="${esc(topic.id)}" aria-pressed="${topic.id === "all" ? "true" : "false"}">${icon(topic.icon)} ${esc(topic.label)}<span class="chip-n">${count}</span></button>`;
          }).join("")}
        </div>
        <div class="g29-active-filter">
          <button class="link-btn g29-clear-all" id="g29ClearAll" type="button" hidden>${icon("x")} Clear topic and search</button>
        </div>
      </section>

      <section class="g29-results card" id="g29Results" aria-labelledby="g29ResultsTitle" hidden>
        <div class="g29-results-head">
          <div>
            <span class="eyebrow">${icon("list")} Filtered lessons</span>
            <h2 id="g29ResultsTitle">Matching lessons</h2>
          </div>
          <span class="pill plain" id="g29ResultsCount" aria-live="polite"></span>
        </div>
        <div class="lesson-list" id="g29ResultsList"></div>
        <div class="cl-empty g29-empty" id="g29Empty" hidden>
          <div class="empty-ico">${icon("search")}</div>
          <h3>No Godot lessons match that search</h3>
          <p id="g29EmptyText">Try a shorter word, like “signal”, “loops” or “camera”. You can also search every lesson in Learning Search.</p>
          <div class="row g29-empty-actions">
            <button class="btn primary sm" id="g29EmptyClear" type="button">${icon("refresh")} Clear filters</button>
            <a class="btn secondary sm" href="#/learn">${icon("search")} Search all learning</a>
          </div>
        </div>
        <p class="g29-results-hint tiny">${icon("info")} Press Enter to open the first matching lesson. Results use lesson titles, objectives, keywords, headings and glossary terms.</p>
      </section>

      <section class="g29-journey" aria-labelledby="g29JourneyTitle">
        <div class="section-head g29-journey-head">
          <div>
            <h2 id="g29JourneyTitle">Your path: 6 stages, 45 lessons</h2>
            <p>Each stage is one real ability. Follow the path, or jump to any stage below.</p>
          </div>
          <a href="#/projects">${icon("rocket")} Build a project</a>
        </div>

        <div class="g29-rail" role="group" aria-label="Six Godot stages">
          ${GODOT_MODULES.map((stage) => {
            const stats = moduleStats(GODOT_LESSONS, stage.id);
            const isCurrent = !allDone && next.m === stage.id;
            const isDone = stats.total > 0 && stats.done === stats.total;
            return `<button class="g29-step ${isDone ? "done" : ""} ${isCurrent ? "current" : ""}" type="button" data-goto-stage="${stage.id}" aria-label="Go to stage ${stage.id}: ${esc(stage.title)}. ${stats.done} of ${stats.total} lessons done.">
              <span class="g29-step-top">
                <span class="g29-step-num">${isDone ? icon("check") : stage.id}</span>
                <span class="g29-step-status">${isDone ? "Done" : isCurrent ? "Now" : `${stats.done}/${stats.total}`}</span>
              </span>
              <b class="g29-step-title">${esc(stage.title)}</b>
              <span class="g29-step-bar" aria-hidden="true"><i style="width:${stats.pct}%"></i></span>
            </button>`;
          }).join("")}
        </div>
        <p class="g29-prereq tiny">${icon("info")} Start at Stage 1 if Godot is new to you. Stages 1–2 give you the editor and GDScript; later stages assume those ideas. Nothing is locked.</p>
      </section>

      <div class="g29-stages" id="g29Stages">
        ${GODOT_MODULES.map((stage) => {
          const stats = moduleStats(GODOT_LESSONS, stage.id);
          const items = GODOT_LESSONS.filter((lesson) => lesson.m === stage.id);
          const isCurrent = !allDone && next.m === stage.id;
          const milestone = GODOT_MILESTONES[stage.id - 1] || stage.outcome;
          return `<section class="g29-stage card" id="g29Stage-${stage.id}" data-stage-section="${stage.id}" tabindex="-1" aria-labelledby="g29StageTitle-${stage.id}">
            <div class="g29-stage-head">
              <div class="g29-stage-index" aria-hidden="true">${stats.total > 0 && stats.done === stats.total ? icon("check") : stage.id}</div>
              <div class="g29-stage-copy">
                <span class="eyebrow">Stage ${stage.id} of 6${isCurrent ? ' <em class="g29-now">You are here</em>' : ""}</span>
                <h2 id="g29StageTitle-${stage.id}">${esc(stage.title)}</h2>
                <p>${esc(stage.blurb)}</p>
              </div>
              <div class="g29-stage-progress">
                <div class="g29-stage-progress-top"><b>${stats.done} / ${stats.total}</b><span>${stats.pct}%</span></div>
                <div class="progress" role="progressbar" aria-label="Stage ${stage.id} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${stats.pct}"><i style="width:${stats.pct}%"></i></div>
                <span class="tiny">${stats.done === stats.total && stats.total > 0 ? "Stage complete" : `${stats.total - stats.done} lesson${stats.total - stats.done === 1 ? "" : "s"} left`}</span>
              </div>
            </div>
            <div class="g29-stage-goals">
              <span class="g29-goal">${icon("target")} <span><b>Milestone:</b> ${esc(milestone)}</span></span>
              <span class="g29-goal">${icon("cube")} <span><b>Build:</b> ${esc(stage.build || stage.outcome)}</span></span>
            </div>
            <div class="lesson-list">
              ${items.map((lesson) => lessonCardHtml(lesson, { isNext: lesson.id === next.id && !allDone, moduleTitle: stage.title })).join("")}
            </div>
            <div class="module-outcome"><i>${icon("check")}</i><span><b>By the end of this stage:</b> ${md(stage.outcome)}</span></div>
            ${stage.id === 6 ? `<p class="g29-stage-tail">Finished the capstone? Go further with the independent project challenge in <a href="#/projects">Projects</a>, then check what stuck in <a href="#/revision">Revision</a>.</p>` : ""}
          </section>`;
        }).join("")}
      </div>

      <section class="g29-links-grid" aria-label="Practice and project areas">
        <article class="g29-linkcard card">
          <span class="g29-linkcard-ico">${icon("rocket")}</span>
          <span class="eyebrow">Projects</span>
          <h2>Build real Godot projects</h2>
          <p>Start with a saved scene and a first script, then move up to a playable game. Each project gives you real project files, milestones and a downloadable project pack.</p>
          <span class="pill plain">${godotProjects ? `${godotProjects} Godot project${godotProjects === 1 ? "" : "s"} in the ladder` : "Guided project ladder"}</span>
          <a class="btn secondary sm" href="#/projects">${icon("rocket")} Open projects ${icon("arrow")}</a>
        </article>
        <article class="g29-linkcard card">
          <span class="g29-linkcard-ico">${icon("refresh")}</span>
          <span class="eyebrow">Revision</span>
          <h2>Keep skills from fading</h2>
          <p>Completed lessons create revision questions and mini-challenges. Reviews come back after 1, 3 and 7 days, then at longer gaps.</p>
          <span class="pill ${revisionDue ? "warn" : "plain"}">${revisionDue ? `${revisionDue} item${revisionDue === 1 ? "" : "s"} due now` : "Nothing due now"}${revisionScheduled ? ` · ${revisionScheduled} lesson${revisionScheduled === 1 ? "" : "s"} planned` : ""}</span>
          <a class="btn secondary sm" href="#/revision">${icon("refresh")} Open revision ${icon("arrow")}</a>
        </article>
        <article class="g29-linkcard card">
          <span class="g29-linkcard-ico">${icon("gamepad")}</span>
          <span class="eyebrow">Arcade</span>
          <h2>Quick Godot challenges</h2>
          <p>Predict GDScript output, spot the bug, match signals to their jobs and name the right node. Every answer explains why.</p>
          <span class="pill plain">${arcade && Number(arcade.plays) > 0 ? `${arcade.plays} game${arcade.plays === 1 ? "" : "s"} played · best ${arcade.best || 0}` : "Quick games, no pressure"}</span>
          <a class="btn secondary sm" href="#/arcade">${icon("gamepad")} Open arcade ${icon("arrow")}</a>
        </article>
      </section>

      <section class="g29-video card" aria-labelledby="g29VideoTitle">
        <div class="g29-video-art" aria-hidden="true">
          <span class="g29-video-play">${icon("play")}</span>
          <span class="g29-video-art-label">Video preview</span>
        </div>
        <div class="g29-video-copy">
          <span class="eyebrow">${preview.focused ? `Primary video for ${esc(preview.forLesson.id)}` : `Full course · ${esc(previewVideo.channel || "YouTube")}`}</span>
          <h2 id="g29VideoTitle">${esc(previewVideo.title || "Godot video")}</h2>
          <p class="g29-video-meta">
            ${previewVideo.channel ? `<span>${icon("video")} ${esc(previewVideo.channel)}</span>` : ""}
            ${previewVideo.duration ? `<span>${icon("clock")} ${esc(previewVideo.duration)}</span>` : previewVideo.meta ? `<span>${icon("clock")} ${esc(previewVideo.meta)}</span>` : ""}
            <span>${icon("cube")} ${esc(previewVersion)}</span>
            ${previewVideo.start ? `<span>${icon("play")} from ${esc(previewVideo.start)}</span>` : ""}
          </p>
          <p>${esc(previewNote)}</p>
          <p class="tiny g29-video-verify">${previewVideo.verifiedAt ? `${icon("check")} Link checked ${esc(previewVideo.verifiedAt)}.` : previewVideo.verified === false ? `${icon("info")} Video link is not yet verified.` : `${icon("info")} One focused video sits at the top of each lesson; written teaching stays the source of truth.`}</p>
          <div class="row g29-video-actions">
            <a class="btn primary sm" href="${esc(previewVideo.url)}" target="_blank" rel="noopener">${icon("external")} Open original video</a>
            <a class="btn ghost sm" href="#/lesson/${esc(preview.forLesson.id)}">Open lesson ${esc(preview.forLesson.id)} and video ${icon("arrow")}</a>
          </div>
          <p class="tiny g29-video-more">Each lesson page shows its primary video pick and lists any extra picks under it.${preview.focused ? ` ${esc(preview.forLesson.id)} has ${videosForLesson(preview.forLesson.id).length} video pick${videosForLesson(preview.forLesson.id).length === 1 ? "" : "s"}.` : ""} Nothing loads from YouTube until you click.</p>
        </div>
      </section>

      <div class="g29-setup-grid">
        <section class="card pad g29-install" aria-labelledby="g29InstallTitle">
          <div class="card-head">
            <div><div class="card-title" id="g29InstallTitle">${icon("download")} Install Godot (5 minutes)</div><div class="card-sub">Free, no account, about 100 MB. This track targets Godot ${GODOT_VERSION}.</div></div>
            <span class="pill good">free</span>
          </div>
          <ol class="steps">
            <li>Download the <b>standard</b> Windows build, not the .NET one.</li>
            <li>Unzip it anywhere. There is no installer.</li>
            <li>Open the editor, click <b>Create</b>, choose a project folder, pick <b>Compatibility</b> as the renderer, then <b>Create &amp; Edit</b>.</li>
          </ol>
          <div class="row g29-install-actions">
            <a class="btn primary sm" href="${GODOT_LINKS.download}" target="_blank" rel="noopener">${icon("download")} Godot ${GODOT_VERSION} for Windows</a>
            <a class="btn ghost sm" href="${GODOT_LINKS.allPlatforms}" target="_blank" rel="noopener">macOS / Linux</a>
          </div>
        </section>

        <section class="card pad g29-compare" aria-labelledby="g29CompareTitle">
          <div class="card-head">
            <div><div class="card-title" id="g29CompareTitle">${icon("code")} What GDScript looks like</div><div class="card-sub">A Godot-specific language. If you know Python, the layout will feel familiar.</div></div>
          </div>
          <div class="g29-code-sample">
            <span>GDScript</span>
            <pre><code>${highlight(`extends Node2D\n\n@export var speed: float = 250.0\nvar score: int = 0\n\nfunc add_points(amount: int) -> void:\n\tscore += amount\n\tprint("Score: ", score)

func _ready() -> void:
\tadd_points(10)`, "gdscript")}</code></pre>
          </div>
          <p class="tiny g29-compare-note">GDScript is not Python. It uses <code>extends</code>, <code>func</code>, typed hints and Godot lifecycle functions such as <code>_ready()</code>. The lessons teach its own syntax and Godot 4 APIs.</p>
        </section>
      </div>

      <section class="g29-finish card" aria-labelledby="g29FinishTitle">
        <img src="${GODOT_MEDIA.finished.src}" alt="${esc(GODOT_MEDIA.finished.alt)}" loading="lazy" width="240" height="370" />
        <div class="g29-finish-copy">
          <span class="eyebrow">${icon("trophy")} The finish line</span>
          <h2 id="g29FinishTitle">One screen. One complete game. Yours to change.</h2>
          <p>You finish with a small 2D game you built from scenes and scripts: movement, collectibles, a score, a timer, sound and an exported build. Then you change the art and rules to make it your own.</p>
          <div class="row g29-finish-actions">
            <a class="btn primary sm" href="#/lesson/G15">Open the capstone lesson ${icon("arrow")}</a>
            <a class="btn secondary sm" href="#/projects">${icon("rocket")} See the project ladder</a>
          </div>
        </div>
      </section>

      <section class="card pad g29-docs" aria-labelledby="g29DocsTitle">
        <div class="card-head">
          <div><div class="card-title" id="g29DocsTitle">${icon("book")} Official links worth bookmarking</div><div class="card-sub">Current Godot documentation, written for Godot 4.</div></div>
          <a class="chip" href="${GODOT_LINKS.docs}" target="_blank" rel="noopener">Docs ${icon("external")}</a>
        </div>
        <div class="docs-list wide">
          ${GODOT_DOCS.map((doc) => `<a class="docs-item" href="${doc.url}" target="_blank" rel="noopener"><b>${esc(doc.title)} ${icon("external")}</b><span>${esc(doc.note)}</span></a>`).join("")}
        </div>
        <p class="tiny g29-docs-note">Avoid tutorials written for Godot 3. If the code uses <code>KinematicBody2D</code>, <code>yield</code>, or a bare <code>export</code> / <code>onready</code> keyword, it will not run in Godot 4. Look for <code>CharacterBody2D</code>, <code>await</code> and <code>@export</code> / <code>@onready</code>.</p>
        <p class="tiny image-credit">${esc(GODOT_MEDIA.credit)} Python logo is a trademark of the Python Software Foundation.</p>
      </section>

      <p class="g29-footnote tiny">${icon("info")} Progress, practice ticks and notes stay on this device in your existing Code Companion profile. Nothing here is uploaded.</p>
    </div>
  `;

  /* ---------------- filtering + search ---------------- */
  const searchInput = root.querySelector("#g29Search");
  const searchClear = root.querySelector("#g29SearchClear");
  const clearAll = root.querySelector("#g29ClearAll");
  const emptyClear = root.querySelector("#g29EmptyClear");
  const statusEl = root.querySelector("#g29SearchStatus");
  const resultsSection = root.querySelector("#g29Results");
  const resultsList = root.querySelector("#g29ResultsList");
  const resultsCount = root.querySelector("#g29ResultsCount");
  const resultsTitle = root.querySelector("#g29ResultsTitle");
  const emptyEl = root.querySelector("#g29Empty");
  const emptyText = root.querySelector("#g29EmptyText");
  const showingCount = root.querySelector("#g29ShowingCount");
  const topicButtons = Array.from(root.querySelectorAll("[data-topic]"));
  const stageSections = Array.from(root.querySelectorAll("[data-stage-section]"));
  const searchHaystack = new Map(GODOT_LESSONS.map((lesson) => [lesson.id, searchTextFor(lesson)]));

  const filter = { topic: "all", query: "" };

  function topicById(id) {
    return GODOT_TOPICS.find((topic) => topic.id === id) || GODOT_TOPICS[0];
  }

  function matchesFilters(lesson, tokens, topicDef) {
    if (topicDef?.topic && lesson.topic !== topicDef.topic) return false;
    if (!tokens.length) return true;
    const hay = searchHaystack.get(lesson.id) || "";
    return tokens.every((token) => hay.includes(token));
  }

  function currentResults() {
    const tokens = norm(filter.query).split(/\s+/).filter(Boolean);
    const topicDef = topicById(filter.topic);
    return GODOT_LESSONS.filter((lesson) => matchesFilters(lesson, tokens, topicDef));
  }

  function paint() {
    const query = filter.query.trim();
    const tokens = norm(query).split(/\s+/).filter(Boolean);
    const topicDef = topicById(filter.topic);
    const active = tokens.length > 0 || filter.topic !== "all";
    const list = currentResults();

    topicButtons.forEach((button) => {
      const on = button.dataset.topic === filter.topic;
      button.classList.toggle("active", on);
      button.setAttribute("aria-pressed", on ? "true" : "false");
    });
    searchClear.hidden = query.length === 0;
    clearAll.hidden = !active;
    resultsSection.hidden = !active;
    stageSections.forEach((section) => { section.hidden = active; });

    if (!active) {
      showingCount.textContent = `${total} lessons`;
      statusEl.textContent = `Showing all ${total} lessons in learning order.`;
      return;
    }

    const bits = [];
    if (tokens.length) bits.push(`matching “${query}”`);
    if (topicDef.topic) bits.push(`in ${topicDef.label}`);
    const description = bits.join(" ") || "with these filters";
    showingCount.textContent = `${list.length} of ${total} lessons`;
    statusEl.textContent = list.length
      ? `Showing ${list.length} of ${total} lessons ${description}. Press Enter to open the first one.`
      : `No lessons ${description}.`;
    resultsTitle.textContent = tokens.length ? `Results for “${query}”` : `${topicDef.label} lessons`;
    resultsCount.textContent = `${list.length} ${list.length === 1 ? "lesson" : "lessons"}`;

    if (list.length) {
      emptyEl.hidden = true;
      resultsList.hidden = false;
      resultsList.innerHTML = list.map((lesson) => lessonCardHtml(lesson, {
        isNext: lesson.id === next.id && !allDone,
        moduleTitle: lesson.stageTitle,
      })).join("");
    } else {
      resultsList.innerHTML = "";
      resultsList.hidden = true;
      emptyEl.hidden = false;
      emptyText.textContent = topicDef.topic
        ? `No lesson in ${topicDef.label} matches “${query}”. Try a shorter word, like “signal”, “loops” or “camera”, or switch back to Overview.`
        : `No Godot lesson matches “${query}”. Try a shorter word, like “signal”, “loops” or “camera”. You can also search every lesson in Learning Search.`;
    }
  }

  function resetFilters({ focus = false } = {}) {
    filter.topic = "all";
    filter.query = "";
    if (searchInput) searchInput.value = "";
    paint();
    if (focus && searchInput) searchInput.focus();
  }

  searchInput?.addEventListener("input", () => {
    filter.query = searchInput.value;
    paint();
  });
  searchInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      const query = searchInput.value.trim();
      if (!query && filter.topic === "all") {
        location.hash = `#/lesson/${next.id}`;
        return;
      }
      const first = currentResults()[0];
      if (first) location.hash = `#/lesson/${first.id}`;
    } else if (event.key === "Escape" && searchInput.value) {
      event.preventDefault();
      searchInput.value = "";
      filter.query = "";
      paint();
    }
  });
  searchClear?.addEventListener("click", () => {
    filter.query = "";
    if (searchInput) {
      searchInput.value = "";
      searchInput.focus();
    }
    paint();
  });
  clearAll?.addEventListener("click", () => resetFilters({ focus: true }));
  emptyClear?.addEventListener("click", () => resetFilters({ focus: true }));

  topicButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.topic;
      filter.topic = filter.topic === id && id !== "all" ? "all" : id;
      paint();
      if (filter.topic !== "all" || filter.query.trim()) {
        resultsSection.scrollIntoView({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "auto" : "smooth", block: "start" });
      }
    });
  });

  /* ---------------- stage jump buttons ---------------- */
  root.querySelectorAll("[data-goto-stage]").forEach((button) => {
    button.addEventListener("click", () => {
      const stageId = button.dataset.gotoStage;
      if (filter.topic !== "all" || filter.query.trim()) resetFilters();
      const target = root.querySelector(`#g29Stage-${stageId}`);
      if (target) {
        target.scrollIntoView({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "auto" : "smooth", block: "start" });
      }
    });
  });

  paint();

  return () => {
    /* No global listeners: element listeners are removed with the view. */
  };
}
