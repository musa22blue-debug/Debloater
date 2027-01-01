// Learning 2.0 home: start here, search everything, continue real work, see
// revision and progress that come from stored evidence (never invented).
import { s, isDone, progressPct, levelInfo } from "../state.js";
import { esc, icon, formatMinutes } from "../util.js";
import { ALL_LESSONS, ALL_LESSON_BY_ID, TRACKS } from "../data/tracks.js";
import { LESSONS } from "../data/lessons/index.js";
import { revisionSummary } from "../revision.js";
import { masterySummary } from "../mastery.js";
import {
  searchCatalog, browseCatalog, continueItem, catalogStats,
  SUGGESTIONS, SUBJECTS, LEVELS, DURATIONS,
} from "../learning/catalog.js";

const view = {
  query: "",
  filters: { subject: "all", level: "all", duration: "all", project: false },
};

const RESULT_LIMIT = 20;

function filterActive() {
  return view.filters.subject !== "all" || view.filters.level !== "all" || view.filters.duration !== "all" || view.filters.project;
}

function safeRevision() {
  try {
    const summary = revisionSummary();
    return {
      due: Number(summary?.due) || 0,
      weak: Array.isArray(summary?.weak) ? summary.weak.length : 0,
      sessions: Array.isArray(s?.revision?.sessions) ? s.revision.sessions.length : 0,
    };
  } catch {
    const cards = Object.values(s?.revision?.cards || {});
    return {
      due: cards.filter((card) => card && card.due && String(card.due) <= new Date().toISOString().slice(0, 10)).length,
      weak: 0,
      sessions: Array.isArray(s?.revision?.sessions) ? s.revision.sessions.length : 0,
    };
  }
}

// Tolerant read of the projects store: the Projects area owns that key and may
// be empty or absent. We only report what really exists.
function projectSnapshot() {
  try {
    const raw = JSON.parse(localStorage.getItem("code-companion.projects.v1") || "null");
    if (!raw || typeof raw !== "object") return { completed: 0, active: 0 };
    let map = raw.projects && typeof raw.projects === "object" ? raw.projects : null;
    if (!map && raw.profiles && typeof raw.profiles === "object") {
      for (const profile of Object.values(raw.profiles)) {
        if (profile && typeof profile === "object" && profile.projects && typeof profile.projects === "object") {
          map = profile.projects;
          if (Object.keys(map).length) break;
        }
      }
    }
    if (!map) return { completed: 0, active: 0 };
    const list = Object.values(map).filter((entry) => entry && typeof entry === "object");
    return {
      completed: list.filter((entry) => entry.completed === true || entry.completedAt).length,
      active: list.filter((entry) => !(entry.completed === true || entry.completedAt) && (entry.code || entry.lastEdited)).length,
    };
  } catch {
    return { completed: 0, active: 0 };
  }
}

function resultCardHtml(item, index) {
  const badge = item.track === "godot" ? "Godot" : "Python";
  return `<a class="lh-res" id="lh-res-${index}" href="#/lesson/${esc(item.id)}" data-res-id="${esc(item.id)}">
    <span class="lh-res-num" aria-hidden="true">${esc(String(item.id).replace(/^L0?/, ""))}</span>
    <span class="lh-res-body">
      <span class="lh-res-top">
        <span class="lh-res-track t-${esc(item.track)}">${esc(badge)} · ${esc(item.moduleTitle)}</span>
        ${item.hasVideo ? `<span class="lh-res-flag">${icon("play")} Video</span>` : ""}
      </span>
      <span class="lh-res-title">${esc(item.title)}</span>
      <span class="lh-res-out">${esc(item.outcome || item.blurb)}</span>
      <span class="lh-res-meta">
        <span>${esc(item.numberLabel)}</span>
        <span>${esc(item.difficulty.label)}</span>
        <span>${icon("clock")} ${esc(String(item.minutes))} min</span>
        ${item.reason ? `<span class="lh-res-reason">${icon("sparkle")} ${esc(item.reason)}</span>` : ""}
      </span>
    </span>
    <span class="lh-res-go" aria-hidden="true">${icon("arrow")}</span>
  </a>`;
}

function resultsHtml() {
  const query = view.query.trim();
  if (!query && !filterActive()) {
    return `<div class="lh-res-empty">
      <p class="lh-res-hint">Search ${catalogStats().total} lessons by title, topic, concept or lesson code. Or browse a real topic:</p>
      <div class="lh-suggest">${SUGGESTIONS.map((topic) => `<button class="chip" type="button" data-suggest="${esc(topic)}">${esc(topic)}</button>`).join("")}</div>
    </div>`;
  }
  const data = query ? searchCatalog(query, view.filters) : browseCatalog(view.filters);
  if (!data.total) {
    const trimmed = query.replace(/[<>&"]/g, "");
    return `<div class="lh-res-empty">
      <p class="lh-res-hint"><b>No lesson matches “${esc(trimmed)}”.</b> This app currently teaches Python and Godot with GDScript. Check the spelling, use fewer words, or try a real topic:</p>
      <div class="lh-suggest">${SUGGESTIONS.map((topic) => `<button class="chip" type="button" data-suggest="${esc(topic)}">${esc(topic)}</button>`).join("")}</div>
      <button class="btn secondary sm" type="button" data-clear-search>${icon("refresh")} Clear search and filters</button>
    </div>`;
  }
  const shown = data.results.slice(0, RESULT_LIMIT);
  return `<div class="lh-res-head" id="learnResultLine" aria-live="polite">
      <span><b>${data.total}</b> lesson${data.total === 1 ? "" : "s"} ${query ? `match “${esc(query)}”` : "in this filter"}${data.total > RESULT_LIMIT ? ` · showing the top ${RESULT_LIMIT}` : ""}</span>
      <button class="link-btn" type="button" data-clear-search>${icon("refresh")} Clear</button>
    </div>
    <div class="lh-res-list" id="learnResultList" role="list">
      ${shown.map((item, index) => resultCardHtml(item, index)).join("")}
    </div>
    ${data.total > RESULT_LIMIT ? `<p class="lh-res-more">Type more words to narrow the list.</p>` : ""}`;
}

export function render(root) {
  root.dataset.page = "learn";
  const stats = catalogStats();
  const pyDone = LESSONS.filter((lesson) => isDone(lesson.id)).length;
  const godotTrack = TRACKS.find((track) => track.id === "godot");
  const godotDone = (godotTrack?.lessons || []).filter((lesson) => isDone(lesson.id)).length;
  const doneAll = pyDone + godotDone;
  const pyPct = progressPct(LESSONS);
  const rec = continueItem(s);
  const rev = safeRevision();
  const projects = projectSnapshot();
  const level = levelInfo(s.xp);
  let mastery = { counts: { progress: 0, revise: 0, done: doneAll } };
  try { mastery = masterySummary(ALL_LESSONS); } catch { /* keep the plain counts */ }
  const allDone = doneAll >= ALL_LESSONS.length;
  const goals = Array.isArray(s?.settings?.goals) ? s.settings.goals : [];
  const goalLabel = goals.length
    ? goals.map((goal) => ({ python: "Python path", godot: "Godot games", interview: "Interview prep", explore: "Exploring" }[goal] || goal)).join(" · ")
    : "";
  const lastOpened = typeof s.lastLesson === "string" && ALL_LESSON_BY_ID.has(s.lastLesson) ? ALL_LESSON_BY_ID.get(s.lastLesson) : null;

  root.innerHTML = `
    <div class="lh28">
      <div class="page-head lh-head">
        <div>
          <div class="eyebrow">${icon("graduation")} Learning</div>
          <h1>Learning</h1>
          <p class="page-sub">Choose what to learn, understand it, build something that works, then revise it until it stays.</p>
        </div>
        <div class="page-actions">
          ${goalLabel ? `<span class="pill plain">${icon("target")} Goal: ${esc(goalLabel)}</span>` : ""}
          <a class="btn secondary sm" href="#/progress">${icon("chart")} My progress</a>
          <a class="btn secondary sm" href="#/course">All ${stats.total} lessons ${icon("arrow")}</a>
        </div>
      </div>

      <section class="lh-search-panel" aria-label="Find a lesson">
        <div class="lh-search" role="search">
          <span class="lh-search-ico" aria-hidden="true">${icon("search")}</span>
          <input id="learnSearch" type="search" placeholder="What do you want to learn? Try “variables” or “Godot movement”" value="${esc(view.query)}" autocomplete="off" spellcheck="false" aria-label="Search lessons" aria-controls="learnResults" />
          <button class="lh-search-clear" id="learnClear" type="button" aria-label="Clear search" ${view.query ? "" : "hidden"}>${icon("x")}</button>
        </div>
        <div class="lh-filters">
          <div class="lh-subject-chips" role="group" aria-label="Subject">
            ${SUBJECTS.map((subject) => `<button class="chip ${view.filters.subject === subject.id ? "active" : ""}" type="button" data-subject="${subject.id}" aria-pressed="${view.filters.subject === subject.id}">${esc(subject.label)}</button>`).join("")}
          </div>
          <div class="lh-subject-chips lh-flag-chips" role="group" aria-label="Lesson extras">
            <button class="chip ${view.filters.project ? "active" : ""}" type="button" data-flag="project" aria-pressed="${view.filters.project}">Has project</button>
          </div>
          <div class="lh-selects">
            <label class="lh-select"><span>Level</span>
              <select id="learnLevel" aria-label="Filter by level">
                ${LEVELS.map((level) => `<option value="${level.id}" ${view.filters.level === level.id ? "selected" : ""}>${esc(level.label)}</option>`).join("")}
              </select>
            </label>
            <label class="lh-select"><span>Length</span>
              <select id="learnDuration" aria-label="Filter by lesson length">
                ${DURATIONS.map((duration) => `<option value="${duration.id}" ${view.filters.duration === duration.id ? "selected" : ""}>${esc(duration.label)}</option>`).join("")}
              </select>
            </label>
          </div>
        </div>
        <div class="lh-results" id="learnResults">${resultsHtml()}</div>
      </section>

      <div class="lh-grid">
        <section class="card lh-panel lh-continue" aria-labelledby="lh-continue-title">
          <span class="eyebrow">${rec.isContinue ? "Pick up where you left off" : rec.kind === "review" ? "Keep it strong" : doneAll > 0 ? "Next step" : "Start here"}</span>
          <h2 id="lh-continue-title">${esc(rec.title || "Start learning")}</h2>
          <p class="lh-reason">${esc(rec.reason || "")}</p>
          ${rec.item ? `<div class="lh-meta">
            <span class="pill plain">${icon(rec.item.track === "godot" ? "cube" : "book")} ${esc(rec.item.trackLabel)}</span>
            <span class="pill plain">${esc(rec.item.numberLabel)} · ${esc(rec.item.moduleTitle)}</span>
            <span class="pill plain">${icon("clock")} ${esc(String(rec.item.minutes))} min</span>
            <span class="pill plain">${esc(rec.item.difficulty.label)}</span>
          </div>
          ${rec.nextObjective ? `<p class="lh-objective"><b>Next objective:</b> ${esc(rec.nextObjective)}</p>` : ""}` : ""}
          <div class="lh-actions">
            <a class="btn primary" href="${esc(rec.href || "#/course")}">${rec.isContinue ? "Resume lesson" : rec.kind === "review" ? "Open Revision" : doneAll > 0 ? "Continue lesson" : "Open first lesson"} ${icon("arrow")}</a>
            <a class="btn secondary" href="#/course">Browse all lessons</a>
          </div>
          ${lastOpened && (!rec.lessonId || rec.lessonId !== lastOpened.id) ? `<p class="lh-last">Last opened: <a href="#/lesson/${esc(lastOpened.id)}">${esc(lastOpened.title)}</a></p>` : ""}
          <div class="lh-course-progress">
            <div class="lh-bar-top"><span>Python course</span><span>${pyDone}/${LESSONS.length} · ${pyPct}%</span></div>
            <div class="progress"><i style="width:${pyPct}%"></i></div>
          </div>
        </section>

        <section class="card lh-panel lh-revision" aria-labelledby="lh-rev-title">
          <div class="lh-panel-head">
            <div><span class="eyebrow">${icon("refresh")} Spaced revision</span><h2 id="lh-rev-title">Your revision</h2></div>
            <a class="btn secondary sm" href="#/revision">Open Revision ${icon("arrow")}</a>
          </div>
          <div class="lh-rev-stats">
            <div class="lh-stat"><b>${rev.due}</b><span>flashcard${rev.due === 1 ? "" : "s"} due today</span></div>
            <div class="lh-stat"><b>${rev.sessions}</b><span>revision session${rev.sessions === 1 ? "" : "s"} done</span></div>
            <div class="lh-stat"><b>${rev.weak}</b><span>lesson${rev.weak === 1 ? "" : "s"} to revisit</span></div>
          </div>
          <p class="lh-note">${rev.due > 0 ? "A short review now keeps earlier lessons from fading." : doneAll > 0 ? "Nothing is due today. Your next review appears when it is scheduled." : "Finish a lesson and it will be added to revision automatically."}</p>
          ${rev.weak > 0 ? `<p class="lh-note"><a href="#/revision">See what needs practice</a></p>` : ""}
        </section>

        <section class="card lh-panel lh-explore" aria-labelledby="lh-explore-title">
          <div class="lh-panel-head">
            <div><span class="eyebrow">${icon("layers")} Explore</span><h2 id="lh-explore-title">Subjects and ways to learn</h2></div>
          </div>
          <div class="lh-subjects">
            <a class="lh-subject" href="#/course">
              <span class="lh-subject-ico">${icon("book")}</span>
              <span class="lh-subject-body">
                <b>Python course</b>
                <span>${LESSONS.length} lessons from first steps to a capstone</span>
                <span class="lh-subject-progress"><span class="progress"><i style="width:${pyPct}%"></i></span> ${pyDone}/${LESSONS.length}</span>
              </span>
              ${icon("arrow")}
            </a>
            <a class="lh-subject" href="#/godot">
              <span class="lh-subject-ico">${icon("cube")}</span>
              <span class="lh-subject-body">
                <b>Godot + GDScript</b>
                <span>${godotTrack?.lessons?.length || 0} lessons: install Godot, move a player, build a 2D game</span>
                <span class="lh-subject-progress"><span class="progress"><i style="width:${godotTrack?.lessons?.length ? Math.round((godotDone / godotTrack.lessons.length) * 100) : 0}%"></i></span> ${godotDone}/${godotTrack?.lessons?.length || 0}</span>
              </span>
              ${icon("arrow")}
            </a>
            <a class="lh-subject" href="#/playground">
              <span class="lh-subject-ico">${icon("code")}</span>
              <span class="lh-subject-body"><b>Playground</b><span>Write and run Python right here, offline</span></span>
              ${icon("arrow")}
            </a>
            <a class="lh-subject" href="#/revision">
              <span class="lh-subject-ico">${icon("target")}</span>
              <span class="lh-subject-body"><b>Revision</b><span>Flashcards, practice and mini-projects from lessons you finished</span></span>
              ${icon("arrow")}
            </a>
          </div>
        </section>

        <div class="lh-side">
          <section class="card lh-panel lh-build" aria-labelledby="lh-build-title">
            <div class="lh-panel-head">
              <div><span class="eyebrow">${icon("rocket")} Build</span><h2 id="lh-build-title">Build something real</h2></div>
              <a class="btn secondary sm" href="#/projects">Open projects ${icon("arrow")}</a>
            </div>
            <p class="lh-note">${projects.completed || projects.active
              ? `${projects.completed} project${projects.completed === 1 ? "" : "s"} completed${projects.active ? ` · ${projects.active} in progress` : ""}.`
              : "Guided projects give you code to write, real test cases to pass, and saved work you can show."}</p>
          </section>

          <section class="card lh-panel lh-progress" aria-labelledby="lh-prog-title">
            <div class="lh-panel-head">
              <div><span class="eyebrow">${icon("chart")} Progress</span><h2 id="lh-prog-title">Where you are</h2></div>
              <a class="btn secondary sm" href="#/progress">Details ${icon("arrow")}</a>
            </div>
            <div class="lh-prog-grid">
              <div class="lh-stat"><b>${doneAll}/${ALL_LESSONS.length}</b><span>lessons complete</span></div>
              <div class="lh-stat"><b>${mastery.counts?.progress || 0}</b><span>in progress</span></div>
              <div class="lh-stat"><b>Level ${level.level}</b><span>${esc(level.rank || "Learner")} · ${s.xp} XP</span></div>
            </div>
            <p class="lh-note">${allDone ? "Every lesson is complete. Use revision to keep it fresh." : "Mastery grows from completed practice, checks and revision — not from opening a page."}</p>
          </section>
        </div>
      </div>
    </div>`;

  const input = root.querySelector("#learnSearch");
  const clearBtn = root.querySelector("#learnClear");
  const resultsHost = root.querySelector("#learnResults");

  function paintResults() {
    if (resultsHost) resultsHost.innerHTML = resultsHtml();
    if (clearBtn) clearBtn.hidden = !view.query;
  }

  function syncFilters() {
    root.querySelectorAll("[data-subject]").forEach((chip) => {
      const on = chip.dataset.subject === view.filters.subject;
      chip.classList.toggle("active", on);
      chip.setAttribute("aria-pressed", String(on));
    });
    const levelSel = root.querySelector("#learnLevel");
    const durSel = root.querySelector("#learnDuration");
    if (levelSel) levelSel.value = view.filters.level;
    if (durSel) durSel.value = view.filters.duration;
    root.querySelectorAll("[data-flag]").forEach((chip) => {
      const on = Boolean(view.filters[chip.dataset.flag]);
      chip.classList.toggle("active", on);
      chip.setAttribute("aria-pressed", String(on));
    });
  }

  function resetAll() {
    view.query = "";
    view.filters = { subject: "all", level: "all", duration: "all", project: false };
    if (input) input.value = "";
    syncFilters();
    paintResults();
    input?.focus();
  }

  if (input) {
    input.addEventListener("input", () => {
      view.query = input.value;
      paintResults();
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if (view.query) {
          event.preventDefault();
          resetAll();
        } else {
          input.blur();
        }
      } else if (event.key === "ArrowDown") {
        const first = resultsHost?.querySelector(".lh-res");
        if (first) { event.preventDefault(); first.focus(); }
      } else if (event.key === "Enter") {
        const first = resultsHost?.querySelector(".lh-res");
        if (first) { event.preventDefault(); window.location.hash = first.getAttribute("href"); }
      }
    });
  }

  if (resultsHost) {
    resultsHost.addEventListener("keydown", (event) => {
      const links = Array.from(resultsHost.querySelectorAll(".lh-res"));
      const index = links.indexOf(document.activeElement);
      if (event.key === "ArrowDown" && links.length) {
        event.preventDefault();
        links[Math.min(links.length - 1, index + 1)]?.focus();
      } else if (event.key === "ArrowUp" && links.length) {
        event.preventDefault();
        if (index <= 0) input?.focus(); else links[index - 1]?.focus();
      } else if (event.key === "Home" && links.length) {
        event.preventDefault();
        links[0].focus();
      } else if (event.key === "End" && links.length) {
        event.preventDefault();
        links[links.length - 1].focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        input?.focus();
      }
    });
    resultsHost.addEventListener("click", (event) => {
      const suggest = event.target.closest("[data-suggest]");
      if (suggest) {
        view.query = suggest.dataset.suggest || "";
        if (input) input.value = view.query;
        paintResults();
        input?.focus();
        return;
      }
      const clear = event.target.closest("[data-clear-search]");
      if (clear) resetAll();
    });
  }

  if (clearBtn) clearBtn.addEventListener("click", resetAll);

  root.querySelectorAll("[data-subject]").forEach((chip) => {
    chip.addEventListener("click", () => {
      view.filters.subject = chip.dataset.subject || "all";
      syncFilters();
      paintResults();
    });
  });
  root.querySelector("#learnLevel")?.addEventListener("change", (event) => {
    view.filters.level = event.target.value;
    paintResults();
  });
  root.querySelector("#learnDuration")?.addEventListener("change", (event) => {
    view.filters.duration = event.target.value;
    paintResults();
  });
  root.querySelectorAll("[data-flag]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const key = chip.dataset.flag === "project" ? "project" : "video";
      view.filters[key] = !view.filters[key];
      syncFilters();
      paintResults();
    });
  });

  return () => {
    delete root.dataset.page;
  };
}

export function formatLessonMinutes(lesson) {
  return formatMinutes(Number(lesson?.minutes) || 0);
}
