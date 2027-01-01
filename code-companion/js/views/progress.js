import { LESSONS, MODULES } from "../data/lessons/index.js";
import { GODOT_LESSONS } from "../data/godot.js";
import { ALL_LESSON_BY_ID } from "../data/tracks.js";
import { HOMEWORK } from "../data/homework.js";
import { PROJECTS } from "../learning/projects-data.js";
import { computeSkillMastery, learningTrend, summariseProjectStore, SKILL_GROUPS } from "../learning/skills.js";
import {
  s, levelInfo, currentStreak, progressPct, heatmapWeeks, dueReviews, completeReview,
  isDone, moduleStats, homeworkRecord, exportState, importState,
} from "../state.js";
import { revisionSummary, revisionOverview, sparkline, openFlashcards } from "../revision.js";
import {
  celebrate, confirmDialog, dayKey, download, esc, formatDateShort, icon, toast,
} from "../util.js";

function badges(earnedContext) {
  const { done, anyDone, xp, best, homeworkPassed, notes, godotDone } = earnedContext;
  const modulesDone = MODULES.filter((module) => moduleStats(LESSONS, module.id).pct === 100).length;
  return [
    { id: "first", title: "First step", desc: "Complete one lesson in either track", icon: "bolt", earned: anyDone >= 1, progress: `${Math.min(anyDone, 1)} / 1` },
    { id: "ten", title: "Ten down", desc: "Complete ten lessons in either track", icon: "book", earned: anyDone >= 10, progress: `${Math.min(anyDone, 10)} / 10` },
    { id: "module", title: "Module clear", desc: "Finish any module", icon: "target", earned: modulesDone >= 1, progress: `${Math.min(modulesDone, 1)} / 1` },
    { id: "half", title: "Halfway", desc: "Complete 22 lessons", icon: "chart", earned: done >= 22, progress: `${Math.min(done, 22)} / 22` },
    { id: "all", title: "Course complete", desc: `Finish all ${LESSONS.length} lessons`, icon: "graduation", earned: done >= LESSONS.length, progress: `${done} / ${LESSONS.length}` },
    { id: "hw1", title: "First assignment", desc: "Pass one homework", icon: "clipboard", earned: homeworkPassed >= 1, progress: `${Math.min(homeworkPassed, 1)} / 1` },
    { id: "hw5", title: "Problem solver", desc: "Pass five homework", icon: "code", earned: homeworkPassed >= 5, progress: `${Math.min(homeworkPassed, 5)} / 5` },
    { id: "streak", title: "Week streak", desc: "Study seven days in a row", icon: "flame", earned: best >= 7, progress: `${Math.min(best, 7)} / 7 days` },
    { id: "xp", title: "Thousand club", desc: "Earn 1,000 XP", icon: "sparkle", earned: xp >= 1000, progress: `${Math.min(xp, 1000)} / 1,000 XP` },
    { id: "notes", title: "Own words", desc: "Write notes on five lessons", icon: "note", earned: notes >= 5, progress: `${Math.min(notes, 5)} / 5` },
    { id: "godot", title: "Game starter", desc: "Complete three Godot lessons", icon: "gamepad", earned: godotDone >= 3, progress: `${Math.min(godotDone, 3)} / 3` },
  ];
}

export function render(root) {
  const done = LESSONS.filter((lesson) => isDone(lesson.id)).length;
  const pct = progressPct(LESSONS);
  const lvl = levelInfo();
  const streak = currentStreak();
  const homeworkPassed = HOMEWORK.filter((item) => homeworkRecord(item.id).status === "passed").length;
  const notesCount = Object.keys(s.notes || {}).length;
  const godotDone = GODOT_LESSONS.filter((lesson) => isDone(lesson.id)).length;
  const godotPct = GODOT_LESSONS.length ? Math.round((godotDone / GODOT_LESSONS.length) * 100) : 0;
  const anyDone = done + godotDone;
  const heat = heatmapWeeks(12);
  const reviews = dueReviews();
  const revision = revisionSummary();
  const bookmarks = (s.bookmarks || []).map((id) => ALL_LESSON_BY_ID.get(id)).filter(Boolean);
  const trend = learningTrend(s);
  const revisionO = revisionOverview(s);
  const projectSummary = (() => {
    try {
      return summariseProjectStore(localStorage.getItem("code-companion.projects.v1") || "null", localStorage.getItem("code-companion.lastAccount") || "local");
    } catch {
      return { completed: 0, ids: [] };
    }
  })();
  // Project evidence comes from the real projects store: only completed records.
  const skillData = computeSkillMastery(s, { projectIds: projectSummary.ids });
  const projectTitles = projectSummary.ids.map((id) => PROJECTS.find((project) => project.id === id)?.title || id);
  const records = [
    { label: "Lessons completed", value: `${anyDone}`, note: `${done}/${LESSONS.length} Python · ${godotDone}/${GODOT_LESSONS.length} Godot`, icon: "book" },
    { label: "Revision sessions", value: `${revisionO.sessionCount}`, note: "spaced reviews finished", icon: "refresh" },
    { label: "Projects built", value: `${projectSummary.completed}`, note: projectTitles.length ? projectTitles.slice(0, 2).join(", ") : "validated in Projects", icon: "rocket" },
    { label: "Mini-projects", value: `${revisionO.miniDone}`, note: "revision practice, self-checked", icon: "target" },
    { label: "Skills demonstrated", value: `${skillData.summary["Demonstrated"] || 0}`, note: `of ${skillData.total} skills in the map`, icon: "chart" },
  ];

  // Godot skills are shown in their five progress areas, each with cautious
  // labels, real evidence and one example of what the learner can now do.
  const skillRowHtml = (skill) => {
    const doneTitles = skill.lessons
      .filter((id) => isDone(id))
      .map((id) => ALL_LESSON_BY_ID.get(id)?.title)
      .filter(Boolean);
    const doneText = doneTitles.length
      ? `Finished: ${doneTitles.slice(0, 2).map(esc).join(", ")}${doneTitles.length > 2 ? ` +${doneTitles.length - 2} more` : ""}`
      : "No lesson completed yet";
    const projectText = skill.projectIds.length
      ? ` · Projects built: ${skill.evidence.completedProjects}`
      : "";
    const prereq = skill.prereqStatuses.length
      ? ` · builds on ${skill.prereqStatuses.map((entry) => `${esc(entry.label)} (${esc(entry.status)})`).join(", ")}`
      : "";
    return `<div class="skillmap-row" data-mastery="${esc(skill.status)}" data-skill="${esc(skill.id)}">
      <div class="sm-main">
        <div class="sm-head"><b>${esc(skill.label)}</b><span class="pill r2-mastery" data-level="${esc(skill.status)}">${esc(skill.status)}</span></div>
        <small>${esc(skill.detail)} · ${skill.completed}/${skill.total} lessons complete${esc(prereq)}</small>
        <span class="sm-evidence tiny">${esc(doneText)} · Practice checks: ${skill.evidence.practiceDone}/${skill.total} · Quiz best avg: ${skill.evidence.quizBestPct === null ? "none yet" : `${skill.evidence.quizBestPct}%`} · Reviews demonstrated: ${skill.evidence.demonstratedItems} · Wrong items now: ${skill.evidence.wrongNow}${esc(projectText)}</span>
        ${skill.canDo ? `<span class="sm-evidence tiny"><b>What you can do:</b> ${esc(skill.canDo)}</span>` : ""}
      </div>
    </div>`;
  };

  const skillMapHtml = (track) => {
    const groups = SKILL_GROUPS.filter((entry) => entry.track === track);
    return groups.map(({ group }) => {
      const rows = skillData.skills.filter((skill) => skill.track === track && skill.group === group);
      if (!rows.length) return "";
      return `<div class="skillmap-group" data-skill-group="${esc(group)}">
        <div class="skillmap-title">${esc(group)}</div>
        ${rows.map(skillRowHtml).join("")}
      </div>`;
    }).join("");
  };

  const isNew = anyDone === 0 && s.xp === 0 && homeworkPassed === 0;

  root.dataset.page = "progress";
  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Progress</div>
        <h1>Your work, in one place</h1>
        <p class="page-sub">Lessons you marked complete, checks you answered, revision assignments you passed, and the days you studied — all in one honest record.</p>
      </div>
      <div class="page-actions">
        <button class="btn secondary sm" id="exportBtn" type="button">${icon("download")} Export</button>
        <button class="btn primary sm" id="importBtn" type="button">${icon("upload")} Import</button>
        <input type="file" id="importFile" accept="application/json,.json" hidden />
      </div>
    </div>

    ${isNew ? `<div class="gv-start" role="note" aria-label="Getting started">
      <span class="gv-start-ico">${icon("rocket")}</span>
      <div class="gv-start-copy"><b>Your record starts with one lesson</b><small>Nothing is logged yet. Finish lesson 1, answer its check, and this page fills in on its own — skill map, study heatmap, badges and review dates.</small></div>
      <a class="btn primary sm" href="#/lesson/${LESSONS[0].id}">Start lesson 1 ${icon("arrow")}</a>
      <a class="btn secondary sm" href="#/timetable">${icon("calendar")} Plan a week</a>
    </div>` : ""}

    <div class="level-hero card" style="margin-top:16px">
      <div class="level-orb"><div style="text-align:center"><b>${lvl.level}</b><span>level</span></div></div>
      <div>
        <h2>${esc(lvl.rank)}</h2>
        <p>${s.xp} XP earned · ${lvl.toNext} XP to level ${lvl.level + 1} · best streak ${s.streak.best || 0} ${(s.streak.best || 0) === 1 ? "day" : "days"}</p>
        <div class="level-big-progress">
          <div class="progress"><i style="width:${lvl.pct}%"></i></div>
          <div class="tiny">${lvl.floor} XP → ${lvl.next} XP</div>
        </div>
      </div>
      <div class="row" style="justify-content:flex-end">
        <span class="pill accent">${icon("flame")} ${streak} day streak</span>
        <span class="pill">${icon("check")} ${homeworkPassed}/${HOMEWORK.length} assignments</span>
      </div>
    </div>

    <div class="stats" style="margin-top:16px">
      <div class="stat card"><div class="stat-label">${icon("book")} Course</div><div class="stat-value">${pct}%</div><div class="stat-note">${done} of ${LESSONS.length} lessons</div></div>
      <div class="stat card"><div class="stat-label">${icon("cube")} Godot</div><div class="stat-value">${godotDone}<small> / ${GODOT_LESSONS.length}</small></div><div class="stat-note">${godotPct}% of the game track</div></div>
      <div class="stat card"><div class="stat-label">${icon("bolt")} XP</div><div class="stat-value">${s.xp}</div><div class="stat-note">${lvl.toNext} to next level</div></div>
      <div class="stat card"><div class="stat-label">${icon("flame")} Best streak</div><div class="stat-value">${s.streak.best || 0}</div><div class="stat-note">current ${streak} ${streak === 1 ? "day" : "days"}</div></div>
    </div>

    <div class="section-head"><div><h2>Learning records</h2><p>Separate records for separate achievements. Passing a project never marks a lesson complete, and revision never rewrites a quiz score.</p></div></div>
    <div class="r2-records">
      ${records.map((record) => `<div class="card r2-record"><span class="r2-record-label">${icon(record.icon)} ${esc(record.label)}</span><b class="r2-record-value">${esc(record.value)}</b><small class="tiny">${esc(record.note)}</small></div>`).join("")}
    </div>

    <div class="section-head"><div><h2>Skill map</h2><p>Cautious labels from real evidence: completed lessons, practice checks, quiz results, spaced revision reviews and finished projects. Opening a lesson is never counted as mastery.</p></div><a href="#/projects">${icon("rocket")} Build a project</a></div>
    <div class="card pad skillmap-card">
      ${skillMapHtml("python")}
      <div class="skillmap-track-head"><b>${icon("gamepad")} Godot track · ${GODOT_LESSONS.length} lessons in 6 stages</b><span class="tiny"> ${godotDone} completed · 5 progress areas</span></div>
      ${skillMapHtml("godot")}
      <p class="tiny sm-legend">Labels: Not started · Learning (read, started or only a project record) · Practising (practice checks, quiz or review evidence) · Demonstrated (80%+ quiz average and spaced review success on the required lessons, or a finished project with the related lesson work) · Needs revision (a wrong review item or a weak quiz). Mastery is not permanent: it can drop back to Needs revision.</p>
    </div>

    <div class="grid cols-2" style="margin-top:16px">
      <div class="card pad">
        <div class="card-head"><div><div class="card-title">Progress over time</div><div class="card-sub">Revision accuracy and quiz results by day, from real timestamps only.</div></div><span class="pill ${trend.hasEnough ? "accent" : "plain"}">${trend.days.length} active day${trend.days.length === 1 ? "" : "s"}</span></div>
        ${trend.hasEnough ? trendChart(trend) : `<div class="empty" style="padding:22px"><div class="empty-ico">${icon("chart")}</div><h3>Not enough evidence yet</h3><p>${trend.days.length ? "One day is recorded. Review a few items on another day and this chart appears." : "Review two scheduled items on different days and this chart appears. No data is invented."}</p></div>`}
      </div>
      <div class="card pad">
        <div class="card-head"><div><div class="card-title">Study activity</div><div class="card-sub">The last twelve weeks. Consistency beats intensity.</div></div><span class="pill">${heat.filter((cell) => cell.xp > 0).length} active ${heat.filter((cell) => cell.xp > 0).length === 1 ? "day" : "days"}</span></div>
        <div class="heatmap" role="img" aria-label="Activity heatmap for the last twelve weeks">
          ${heat.map((cell) => `<i class="hm" data-level="${cell.level}" title="${cell.date}: ${cell.xp} XP${cell.future ? " (upcoming)" : ""}"></i>`).join("")}
        </div>
        <div class="heat-legend"><span>less</span><i class="hm" data-level="0"></i><i class="hm" data-level="1"></i><i class="hm" data-level="2"></i><i class="hm" data-level="3"></i><i class="hm" data-level="4"></i><span>more</span></div>
        <div class="hr"></div>
        <div class="meter-row"><span>Python lessons</span><b>${done} / ${LESSONS.length}</b></div>
        <div class="progress good"><i style="width:${pct}%"></i></div>
        <div class="meter-row" style="margin-top:10px"><span>Godot lessons</span><b>${godotDone} / ${GODOT_LESSONS.length}</b></div>
        <div class="progress"><i style="width:${godotPct}%"></i></div>
        <div class="meter-row" style="margin-top:10px"><span>Revision assignments passed</span><b>${homeworkPassed} / ${HOMEWORK.length}</b></div>
        <div class="progress warm"><i style="width:${(homeworkPassed / HOMEWORK.length) * 100}%"></i></div>
      </div>
    </div>

    <div class="section-head"><div><h2>Module mastery estimate</h2><p>An estimate built from check scores, flashcard strength and lesson progress. It is a guide, not a grade, and it is kept separate from the cautious skill labels above.</p></div><a href="#/revision">${icon("refresh")} Open Revision</a></div>
    <div class="card pad rev-progress-card">
      <div class="rev-progress-head">
        <div><div class="card-title">${icon("sparkle")} Refine AI 6 analysis</div><div class="card-sub">${esc(revision.next.why)}</div></div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <span class="pill accent">${revision.mastery}% mastery</span>
          <span class="pill">${revisionO.dueCount} review item${revisionO.dueCount === 1 ? "" : "s"} due</span>
          <a class="btn secondary sm" href="#/revision">${icon("refresh")} Open Revision</a>
        </div>
      </div>
      <div class="rev-progress-chart">${sparkline(revision.curve, { width: 520, height: 84 })}</div>
      <div class="rev-module-bars">
        ${revision.curve.map((value, index) => `<div class="rev-mod-row"><span>M${index + 1}</span><div class="progress slim"><i style="width:${value}%"></i></div><b>${value}%</b></div>`).join("")}
      </div>
    </div>

    <div class="section-head"><div><h2>Review queue</h2><p>Short revisits scheduled three, seven, twenty-one and forty-five days after you finish a lesson.</p></div><a href="#/course">${icon("book")} Open course</a></div>
    <div class="card pad">
      <div id="reviewList">
      ${reviews.length
        ? reviews.map((review) => {
            const lesson = ALL_LESSON_BY_ID.get(review.id);
            if (!lesson) return "";
            return `<div class="review-row" data-review-row="${review.id}">
              <span class="pill ${review.due < dayKey() ? "warn" : "accent"}">${review.due < dayKey() ? "overdue" : "due"}</span>
              <a href="#/lesson/${review.id}">${esc(lesson.title)}</a>
              <span class="due">${formatDateShort(review.due)}</span>
              <button class="btn ghost sm" type="button" data-review="${review.id}">Mark reviewed</button>
            </div>`;
          }).join("")
        : `<div class="empty" style="padding:20px"><div class="empty-ico">${icon("refresh")}</div><h3>Nothing due</h3><p>Finish a lesson and it will appear here three days later for a quick revisit.</p></div>`}
      </div>
    </div>

    <div class="section-head"><div><h2>Badges</h2><p>Small proof of consistency. None of them are bought.</p></div></div>
    <div class="badges">
      ${badges({ done, anyDone, xp: s.xp, best: s.streak.best || 0, homeworkPassed, notes: notesCount, godotDone }).map((badge) => `<div class="badge-card ${badge.earned ? "earned" : "locked"}">
        <span class="badge-ico">${icon(badge.earned ? badge.icon : "lock")}</span>
        <b>${esc(badge.title)}</b>
        <small>${esc(badge.desc)}</small>
        <span class="badge-progress">${badge.earned ? `${icon("check")} Earned` : esc(badge.progress)}</span>
      </div>`).join("")}
    </div>

    <div class="grid cols-2" style="margin-top:16px">
      <div class="card pad">
        <div class="card-head"><div><div class="card-title">Bookmarked lessons</div><div class="card-sub">${bookmarks.length} saved for another pass.</div></div><span class="pill">${icon("bookmark")} ${bookmarks.length}</span></div>
        ${bookmarks.length ? `<div class="mini-list">${bookmarks.map((lesson) => `<a class="mini-item" href="#/lesson/${lesson.id}"><span class="mi-num">${String(lesson.number).padStart(2, "0")}</span><span class="mi-title">${esc(lesson.title)}</span>${isDone(lesson.id) ? icon("check") : ""}</a>`).join("")}</div>` : `<div class="empty" style="padding:18px"><div class="empty-ico">${icon("bookmark")}</div><h3>No bookmarks yet</h3><p>Press Bookmark on any lesson to keep it here.</p></div>`}
      </div>
      <div class="card pad">
        <div class="card-head"><div><div class="card-title">Your notes</div><div class="card-sub">${notesCount} lessons with a note.</div></div><span class="pill">${icon("note")} ${notesCount}</span></div>
        ${notesCount ? `<div class="mini-list">${Object.entries(s.notes).slice(0, 6).map(([id, text]) => {
          const lesson = ALL_LESSON_BY_ID.get(id);
          if (!lesson || typeof text !== "string") return "";
          const label = lesson.track === "godot" ? lesson.id : String(lesson.number).padStart(2, "0");
          return `<a class="mini-item" href="#/lesson/${id}"><span class="mi-num">${label}</span><span class="mi-title">${esc(lesson.title)} — ${esc(text.slice(0, 60))}${text.length > 60 ? "…" : ""}</span></a>`;
        }).join("")}</div>` : `<div class="empty" style="padding:18px"><div class="empty-ico">${icon("note")}</div><h3>No notes yet</h3><p>Each lesson has a notes box. Explain the idea to yourself — it is the fastest way to find the gap.</p></div>`}
      </div>
    </div>

  `;

  root.querySelectorAll("[data-review]").forEach((button) => {
    button.addEventListener("click", () => {
      completeReview(button.dataset.review);
      const row = button.closest("[data-review-row]");
      if (row) row.remove();
      const list = root.querySelector("#reviewList");
      if (list && !list.querySelector("[data-review-row]")) {
        list.innerHTML = `<div class="empty" style="padding:20px"><div class="empty-ico">${icon("refresh")}</div><h3>Nothing due</h3><p>All caught up. The next revisit is scheduled from the lesson you just reviewed.</p></div>`;
      }
      toast("Review logged · +4 XP", { kind: "good" });
      celebrate(8);
    });
  });

  root.querySelector("#exportBtn").addEventListener("click", () => {
    const name = `code-companion-progress-${dayKey()}.json`;
    if (download(name, exportState())) toast(`${name} saved to your Downloads folder`, { kind: "good" });
    else toast("The progress file could not be saved. Try again.", { kind: "bad" });
  });
  const fileInput = root.querySelector("#importFile");
  const triggerImport = () => fileInput.click();
  root.querySelector("#importBtn").addEventListener("click", triggerImport);
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const text = await file.text();
    const ok = await confirmDialog({ title: "Import this progress?", body: `The file will replace your current progress. This cannot be undone.`, confirm: "Import", danger: true });
    if (!ok) { fileInput.value = ""; return; }
    if (importState(text)) {
      toast("Progress imported. Reloading…", { kind: "good" });
      window.setTimeout(() => window.location.reload(), 700);
    } else {
      toast("That file is not a Code Companion export", { kind: "bad" });
      fileInput.value = "";
    }
  });

  return () => {
    delete root.dataset.page;
  };
}

function trendChart(trend) {
  const days = trend.days;
  const width = 560;
  const height = 168;
  const padX = 34;
  const padTop = 16;
  const padBottom = 30;
  const x = (index) => padX + (days.length > 1 ? (index * (width - padX * 2)) / (days.length - 1) : (width - padX * 2) / 2);
  const y = (value) => height - padBottom - (Math.max(0, Math.min(100, value)) / 100) * (height - padTop - padBottom);
  const series = (key) => days.map((day, index) => (day[key] === null || day[key] === undefined ? null : { x: x(index), y: y(day[key]), day })).filter(Boolean);
  const revision = series("revisionPct");
  const quiz = series("quizPct");
  const line = (points) => points.map((point) => `${Math.round(point.x * 10) / 10},${Math.round(point.y * 10) / 10}`).join(" ");
  const dots = (points, cls, label, key) => points.map((point) => `<circle cx="${Math.round(point.x * 10) / 10}" cy="${Math.round(point.y * 10) / 10}" r="3.4" class="${cls}"><title>${esc(point.day.date)}: ${label} ${point.day[key]}%</title></circle>`).join("");
  const first = days[0]?.date || "";
  const last = days[days.length - 1]?.date || "";
  return `<div class="r2-trend">
    <svg class="r2-trend-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Revision accuracy and quiz results over time">
      <line x1="${padX}" y1="${y(100)}" x2="${width - padX}" y2="${y(100)}" class="r2-grid-line"></line>
      <line x1="${padX}" y1="${y(50)}" x2="${width - padX}" y2="${y(50)}" class="r2-grid-line"></line>
      <line x1="${padX}" y1="${y(0)}" x2="${width - padX}" y2="${y(0)}" class="r2-grid-line"></line>
      <text x="${padX - 6}" y="${y(100) + 3}" text-anchor="end" class="r2-axis">100%</text>
      <text x="${padX - 6}" y="${y(50) + 3}" text-anchor="end" class="r2-axis">50%</text>
      <text x="${padX - 6}" y="${y(0) + 3}" text-anchor="end" class="r2-axis">0%</text>
      ${revision.length ? `<polyline points="${line(revision)}" class="r2-line r2-line-rev"></polyline>${dots(revision, "r2-line-rev", "revision accuracy", "revisionPct")}` : ""}
      ${quiz.length ? `<polyline points="${line(quiz)}" class="r2-line r2-line-quiz"></polyline>${dots(quiz, "r2-line-quiz", "quiz result", "quizPct")}` : ""}
      <text x="${padX}" y="${height - 8}" class="r2-axis">${esc(formatDateShort(first))}</text>
      <text x="${width - padX}" y="${height - 8}" text-anchor="end" class="r2-axis">${esc(formatDateShort(last))}</text>
    </svg>
    <div class="r2-trend-legend tiny">
      <span><i class="r2-key r2-line-rev"></i> Revision accuracy by day</span>
      <span><i class="r2-key r2-line-quiz"></i> Quiz result by day</span>
      <span>Only days with real answers are plotted.</span>
    </div>
  </div>`;
}
