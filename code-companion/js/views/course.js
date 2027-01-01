import { LESSONS, MODULES, lessonsFor } from "../data/lessons/index.js";
import { s, isDone, progressPct, moduleStats, nextLesson, currentStreak } from "../state.js";
import { esc, icon, formatMinutes } from "../util.js";
import { masterySummary, lessonSignals } from "../mastery.js";
import { lessonCardHtml, difficultyFor } from "../lesson-card.js";
import { trackSwitchHtml } from "./track-switch.js";

const view = { module: "all", status: "all", query: "" };

/** Lower-case text for one lesson: title, blurb, outcome, goals, terms and module. */
function haystack(lesson, moduleTitle) {
  const terms = (lesson.terms || []).map((term) => `${term.term} ${term.def}`).join(" ");
  return [
    lesson.id, lesson.number, lesson.title, lesson.blurb, lesson.outcome,
    (lesson.objectives || []).join(" "), terms, moduleTitle,
  ].join(" ").toLowerCase();
}

function matchesStatus(lesson, status) {
  if (status === "remaining") return !isDone(lesson.id);
  if (status === "review") return lessonSignals(lesson).needsReview;
  if (status === "done") return isDone(lesson.id);
  if (status === "saved") return (s.bookmarks || []).includes(lesson.id);
  return true;
}

function emptyStateHtml() {
  const query = view.query.trim();
  const detail = query
    ? `No lesson matches “${esc(query)}”. Try a shorter word, or search the glossary from the top bar.`
    : "Try another module or switch back to everything.";
  return `<div class="empty cl-empty">
    <div class="empty-ico">${icon("book")}</div>
    <h3>Nothing in this filter</h3>
    <p>${detail}</p>
    <button class="btn secondary sm" type="button" data-clear-filters>${icon("refresh")} Clear filters</button>
  </div>`;
}

export function render(root, params = {}) {
  if (!params.keep) {
    const requested = Number(params.m);
    view.module = MODULES.some((module) => module.id === requested) ? requested : "all";
    view.status = "all";
    view.query = "";
  }
  // The search box keeps focus between keystrokes, so the view re-renders itself.
  const activeId = document.activeElement && document.activeElement.id === "courseSearch" ? "courseSearch" : "";

  const pct = progressPct(LESSONS);
  const done = LESSONS.filter((lesson) => isDone(lesson.id)).length;
  const next = nextLesson(LESSONS);
  const allMinutes = LESSONS.reduce((sum, lesson) => sum + lesson.minutes, 0);
  const summary = masterySummary(LESSONS);
  const query = view.query.trim().toLowerCase();
  const filtering = Boolean(query) || view.status !== "all" || view.module !== "all";
  const nextModule = MODULES.find((module) => module.id === next.m);
  const nextLevel = difficultyFor(next);
  const nextSignals = lessonSignals(next);

  const sections = MODULES
    .filter((module) => view.module === "all" || module.id === Number(view.module))
    .map((module) => {
      const stats = moduleStats(LESSONS, module.id);
      const items = lessonsFor(module.id).filter((lesson) => {
        if (!matchesStatus(lesson, view.status)) return false;
        if (query && !haystack(lesson, module.title).includes(query)) return false;
        return true;
      });
      return { module, stats, items };
    })
    .filter((section) => section.items.length > 0);
  const shown = sections.reduce((sum, section) => sum + section.items.length, 0);
  const filtered = filtering && shown !== LESSONS.length;

  root.innerHTML = `
    <div class="cl27 course27">
      <div class="page-head">
        <div>
          <div class="eyebrow">The full path</div>
          <h1>${LESSONS.length} lessons, one honest outcome</h1>
          <p class="page-sub">Read a short lesson, run the code, do the practice, answer the check. Repeat. The order is deliberate — each module uses the one before it.</p>
        </div>
        <div class="page-actions">
          <a class="btn secondary" href="#/learn">${icon("graduation")} Learning home</a>
          <a class="btn primary" href="#/lesson/${next.id}">${done >= LESSONS.length ? "Revisit a lesson" : "Continue"} ${icon("arrow")}</a>
        </div>
      </div>

      ${trackSwitchHtml("python")}

      <section class="cl-continue" aria-label="Continue learning">
        <div class="clc-copy">
          <span class="eyebrow">${done >= LESSONS.length ? "Course complete" : done > 0 ? "Pick up where you left off" : "Start here"}</span>
          <h2>${esc(next.title)}</h2>
          <p>${esc(next.blurb)}</p>
          <div class="clc-meta">
            <span class="pill plain">${icon("book")} Module ${next.m} · ${esc(nextModule ? nextModule.title : "")}</span>
            <span class="pill plain">${icon("clock")} ${next.minutes} min</span>
            <span class="lc-level ${nextLevel.key}">${esc(nextLevel.label)}</span>
            ${nextSignals.state !== "new" ? `<span class="pill accent">${nextSignals.pct}% mastery</span>` : `<span class="pill">${icon("sparkle")} Fresh lesson</span>`}
          </div>
          <div class="clc-actions">
            <a class="btn primary" href="#/lesson/${next.id}">${done > 0 ? "Continue lesson" : "Open lesson"} ${icon("arrow")}</a>
            <a class="btn secondary" href="#/progress">${icon("chart")} My progress</a>
          </div>
        </div>
        <div class="clc-ring" aria-hidden="true">
          <span class="cl-ring" style="--pct:${pct}"><b>${pct}%</b><small>${done}/${LESSONS.length}</small></span>
        </div>
      </section>

      <div class="study-loop" aria-label="How each lesson works">
        <span><b>1</b> Read the idea</span>
        <span><b>2</b> Run the code</span>
        <span><b>3</b> Do the practice</span>
        <span><b>4</b> Answer the check</span>
      </div>

      <div class="card pad cl-overview">
        <div class="row cl-ov-top">
          <div>
            <div class="card-title">${done} of ${LESSONS.length} complete · ${pct}%</div>
            <div class="card-sub">${formatMinutes(allMinutes)} of material · ${MODULES.length} modules · ${summary.counts.progress} in progress · ${summary.review} to review · ${currentStreak()} day streak</div>
          </div>
          <div class="row cl-ov-pills">
            <span class="pill">${icon("clock")} ${formatMinutes(allMinutes)} total</span>
            <span class="pill accent">${icon("bolt")} ${s.xp} XP</span>
          </div>
        </div>
        <div class="progress" style="margin-top:12px"><i style="width:${pct}%"></i></div>
      </div>

      <div class="cl-tools">
        <div class="cl-search" role="search">
          <span class="cls-ico" aria-hidden="true">${icon("search")}</span>
          <input id="courseSearch" type="search" placeholder="Find a lesson, term or idea…" value="${esc(view.query)}" autocomplete="off" spellcheck="false" aria-label="Search lessons" />
          <button class="cls-clear" id="courseClear" type="button" aria-label="Clear search" ${view.query ? "" : "hidden"}>${icon("x")}</button>
        </div>
        <div class="filters cl-modules" role="group" aria-label="Course filters">
          <button class="chip ${view.module === "all" ? "active" : ""}" data-module="all" type="button" aria-pressed="${view.module === "all"}">All modules</button>
          ${MODULES.map((module) => `<button class="chip ${view.module === module.id ? "active" : ""}" data-module="${module.id}" type="button" aria-pressed="${view.module === module.id}">${module.id}. ${esc(module.title)}</button>`).join("")}
        </div>
        <div class="filters cl-status" role="group" aria-label="Status filters">
          ${[["all", "Everything"], ["remaining", "Still to do"], ["review", "Needs revision"], ["done", "Completed"], ["saved", "Bookmarked"]].map(([key, label]) => `<button class="chip ${view.status === key ? "active" : ""}" data-status="${key}" type="button" aria-pressed="${view.status === key}">${label}</button>`).join("")}
        </div>
        <div class="cl-result-line" id="courseResultLine" aria-live="polite">
          <span>${filtered ? `Showing <b>${shown}</b> of ${LESSONS.length} lessons` : `All ${LESSONS.length} lessons`}${query ? ` for “${esc(view.query.trim())}”` : ""}</span>
          ${filtered ? `<button class="link-btn" type="button" data-clear-filters>${icon("refresh")} Clear filters</button>` : ""}
        </div>
      </div>

      ${sections.length ? sections.map(({ module, stats, items }) => `<section class="module-block" aria-labelledby="module-${module.id}">
        <div class="module-head">
          <div class="module-index">M${module.id}</div>
          <div class="mh-copy">
            <h2 id="module-${module.id}">${esc(module.title)}</h2>
            <p>${esc(module.blurb)}</p>
          </div>
          <div class="mh-progress">
            <div class="progress"><i style="width:${stats.pct}%"></i></div>
            <span>${stats.done} / ${stats.total} · ${stats.pct}%</span>
          </div>
        </div>
        <div class="lesson-list">
          ${items.map((lesson) => lessonCardHtml(lesson, { isNext: lesson.id === next.id, moduleTitle: module.title })).join("")}
        </div>
        <div class="module-outcome"><i>${icon("target")}</i><span><b>By the end of M${module.id}:</b> ${esc(module.outcome)}</span></div>
      </section>`).join("") : emptyStateHtml()}

      <div class="card pad cl-guarantee">
        <div class="row cl-ov-top">
          <div>
            <div class="card-title">${icon("graduation")} What this course guarantees</div>
            <div class="card-sub">Not “watched ${LESSONS.length} videos”. You can build these things by the end.</div>
          </div>
          <a class="btn secondary sm" href="#/progress">${icon("chart")} See my progress</a>
        </div>
        <div class="outcomes">
          ${MODULES.map((module) => `<div class="outcome"><i>${icon("check")}</i><span><strong>M${module.id}.</strong> ${esc(module.outcome)}</span></div>`).join("")}
        </div>
      </div>
    </div>
  `;

  const search = root.querySelector("#courseSearch");
  const clearButton = root.querySelector("#courseClear");
  if (clearButton) clearButton.hidden = !view.query;
  if (activeId === "courseSearch" && search) {
    search.focus({ preventScroll: true });
    const end = search.value.length;
    try { search.setSelectionRange(end, end); } catch { /* search inputs support this in all targets */ }
  }

  if (search) {
    search.addEventListener("input", () => {
      view.query = search.value;
      render(root, { keep: true });
    });
    search.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        view.query = "";
        render(root, { keep: true });
        root.querySelector("#courseSearch")?.focus();
      } else if (event.key === "Enter") {
        event.preventDefault();
        const first = root.querySelector("[data-lesson-card]");
        if (first) first.click();
      }
    });
    clearButton?.addEventListener("click", () => {
      view.query = "";
      render(root, { keep: true });
      root.querySelector("#courseSearch")?.focus();
    });
  }

  root.querySelectorAll("[data-clear-filters]").forEach((button) => {
    button.addEventListener("click", () => {
      view.module = "all";
      view.status = "all";
      view.query = "";
      window.history.replaceState(null, "", "#/course");
      render(root, { keep: true });
    });
  });

  root.querySelectorAll("[data-module]").forEach((button) => {
    button.addEventListener("click", () => {
      view.module = button.dataset.module === "all" ? "all" : Number(button.dataset.module);
      // The hash is the single owner of the module filter, so a reload matches the screen.
      window.history.replaceState(null, "", view.module === "all" ? "#/course" : `#/course?m=${view.module}`);
      render(root, { keep: true });
    });
  });
  root.querySelectorAll("[data-status]").forEach((button) => {
    button.addEventListener("click", () => {
      view.status = button.dataset.status;
      render(root, { keep: true });
    });
  });
}
