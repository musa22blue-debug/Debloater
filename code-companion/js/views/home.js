import { LESSONS, MODULES } from "../data/lessons/index.js";
import { GODOT_LESSONS, GODOT_MODULES, GODOT_VERSION } from "../data/godot.js";
import { challengeForToday } from "../data/challenges.js";
import {
  s, levelInfo, currentStreak, nextLesson, progressPct, weeklyActivity, activityFor,
  todaySessions, nextSession, isDone, completeChallenge, challengeRecord, arcadeRecord, setPlaygroundCode, moduleStats, ensurePlan, sessionDone, dueReviews, drillRecord,
} from "../state.js";
import { mountDrill } from "../drill.js";
import { revisionSummary, sparkline, openFlashcards } from "../revision.js";
import {
  addDays, dayKey, daysBetween, esc, formatDateShort, formatMinutes, greeting, icon, md, parseDate, toast, celebrate,
} from "../util.js";

const RING = 2 * Math.PI * 72;

function missionItems(missions) {
  return missions.map((mission) => {
    const inner = `<span class="mission-ico">${icon(mission.done ? "check" : mission.icon)}</span>
      <span class="mission-copy"><b>${esc(mission.label)}</b><small>${esc(mission.hint)}</small></span>
      <span class="mission-check">${icon(mission.done ? "check" : "arrow")}</span>`;
    if (mission.href) {
      return `<a class="mission ${mission.done ? "done" : ""}" href="${mission.href}" ${mission.done ? `aria-label="Done: ${esc(mission.label)}"` : ""}>${inner}</a>`;
    }
    return `<button class="mission ${mission.done ? "done" : ""}" type="button" data-mission="${mission.action}" ${mission.done ? "disabled" : ""}>${inner}</button>`;
  }).join("");
}

export function render(root) {
  const track = s.timetable.track === "godot" ? "godot" : "python";
  const trackLessons = track === "godot" ? GODOT_LESSONS : LESSONS;
  const trackModules = track === "godot" ? GODOT_MODULES : MODULES;
  const pythonDone = LESSONS.filter((lesson) => isDone(lesson.id)).length;
  const pythonPct = progressPct(LESSONS);
  const pythonNext = nextLesson(LESSONS);
  ensurePlan(trackLessons, track);
  const done = trackLessons.filter((lesson) => isDone(lesson.id)).length;
  const pct = progressPct(trackLessons);
  const lvl = levelInfo();
  const streak = currentStreak();
  const remaining = trackLessons.filter((lesson) => !isDone(lesson.id));
  const minutesLeft = remaining.reduce((sum, lesson) => sum + lesson.minutes, 0);
  const next = nextLesson(trackLessons);
  const nextModule = trackModules.find((module) => module.id === next?.m);
  const trackName = track === "godot" ? "Godot" : "Python";
  const trackNoun = track === "godot" ? "track" : "course";
  const goal = s.timetable.goal || addDays(dayKey(), 56);
  const daysToGoal = Math.max(0, daysBetween(dayKey(), goal));
  const challenge = challengeForToday();
  const challengeDone = challengeRecord(challenge.id);
  const godotDone = GODOT_LESSONS.filter((lesson) => isDone(lesson.id)).length;
  const godotPct = progressPct(GODOT_LESSONS);
  const godotNext = nextLesson(GODOT_LESSONS);
  const arcade = arcadeRecord();
  const sessionsToday = todaySessions();
  const upcoming = nextSession();
  const week = weeklyActivity(7);
  const weekMax = Math.max(1, ...week.map((day) => day.xp));
  const name = esc((s.profile.name || "Guest").trim().split(/\s+/)[0] || "Guest");
  const todayXp = activityFor().xp;
  const dailyGoal = Math.max(5, Number(s.settings.dailyGoal) || 20);
  const goalPct = Math.min(100, Math.round((todayXp / dailyGoal) * 100));
  const reviewsDue = dueReviews().length;
  const revision = revisionSummary();
  function missionData() {
    const today = activityFor();
    const latestArcade = arcadeRecord();
    const arcadeToday = Boolean(latestArcade.lastPlayed) && dayKey(new Date(latestArcade.lastPlayed)) === dayKey();
    return [
      { id: "lesson", label: "Finish one lesson", hint: `Next: ${next.title}`, done: today.lessons.length > 0, href: `#/lesson/${next.id}`, icon: "book" },
      { id: "drill", label: "Complete Daily 3", hint: "Three quick questions", done: Boolean(drillRecord()), action: "drill", icon: "refresh" },
      { id: "challenge", label: "Solve the daily challenge", hint: "+15 XP bonus", done: Boolean(challengeRecord(challenge.id)), action: "challenge", icon: "target" },
      { id: "arcade", label: "Play one arcade round", hint: "Nine quick games", done: arcadeToday, href: "#/arcade", icon: "gamepad" },
    ];
  }
  const missions = missionData();
  const missionsDone = missions.filter((mission) => mission.done).length;
  root.dataset.page = "home";
  if (s.settings.focusHome) root.dataset.focusHome = "true";
  else delete root.dataset.focusHome;

  const heroLine = done === 0
    ? `You have completed <strong>0 of ${trackLessons.length} ${track === "godot" ? "Godot " : ""}lessons</strong>. Next up: <strong>${esc(next.title)}</strong>. ${track === "godot" ? "Open the editor, press F6, and see it run." : "Write code, run it, and see what happens — that is how this sticks."}`
    : done >= trackLessons.length
      ? `You have finished <strong>all ${trackLessons.length} ${track === "godot" ? "Godot " : ""}lessons</strong>. ${track === "godot" ? "Export the build and send it to one friend." : "Keep the streak alive in the playground, then try the revision assignments without hints."}`
      : `You have completed <strong>${done} of ${trackLessons.length} ${track === "godot" ? "Godot " : ""}lessons</strong>. Next up: <strong>${esc(next.title)}</strong> in ${esc(nextModule?.title || `the ${trackNoun}`)}.`;

  root.innerHTML = `
    <section class="hero">
      <div class="hero-copy">
        <span class="hero-badge">${icon("sparkle")} ${track === "godot" ? "Godot track" : "Python course"} · Level ${lvl.level} · ${streak} day streak</span>
        <h1>${greeting()}, <em>${name}</em>.<br>One small lesson today.</h1>
        <p>${heroLine}</p>
        <div class="hero-actions">
          <a class="btn primary lg" href="#/lesson/${next.id}">${done >= trackLessons.length ? "Revisit a lesson" : track === "godot" ? "Continue Godot" : "Continue learning"} ${icon("arrow")}</a>
          <a class="btn secondary lg" href="#/playground">${icon("terminal")} Open playground</a>
        </div>
        <p class="hero-support">You do not have to finish the ${trackNoun} today. One lesson is enough.</p>
        <div class="hero-goal" aria-label="Today's XP goal">
          <div class="hero-goal-top"><span>${icon("target")} Today's goal</span><b>${todayXp} / ${dailyGoal} XP</b></div>
          <div class="progress slim" role="progressbar" aria-label="Today's XP goal" aria-valuemin="0" aria-valuemax="${dailyGoal}" aria-valuenow="${Math.min(todayXp, dailyGoal)}"><i style="width:${goalPct}%"></i></div>
        </div>
        <div class="hero-meta">
          <span>${icon("clock")} ${formatMinutes(minutesLeft)} of ${track === "godot" ? "steps" : "reading"} left</span>
          <span>${icon("target")} target ${formatDateShort(goal)} · ${Math.max(0, daysToGoal)} ${Math.max(0, daysToGoal) === 1 ? "day" : "days"}</span>
          <span>${icon("lock")} saved on this PC, in your account</span>
        </div>
      </div>
      <div class="hero-art">
        <div class="ring">
          <svg viewBox="0 0 168 168" role="img" aria-label="${pct}% of the ${trackNoun} complete">
            <defs>
              <linearGradient id="ringGradient" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="var(--accent)"/>
                <stop offset="1" stop-color="var(--accent-2)"/>
              </linearGradient>
            </defs>
            <circle class="ring-track" cx="84" cy="84" r="72" fill="none" stroke-width="11"/>
            <circle class="ring-fill" cx="84" cy="84" r="72" fill="none" stroke-width="11"
              stroke-dasharray="${RING.toFixed(1)}" stroke-dashoffset="${(RING - (RING * pct) / 100).toFixed(1)}"/>
          </svg>
          <div class="ring-label"><b>${pct}%</b><span>${track === "godot" ? "track" : "course"} complete</span></div>
        </div>
        <div class="ring-caption"><b>${done}</b> ${done === 1 ? "lesson" : "lessons"} complete · <b>${remaining.length}</b> left</div>
      </div>
    </section>

    <div class="stats" style="margin-top:16px">
      <div class="stat card">
        <div class="stat-label">${icon(track === "godot" ? "cube" : "book")} ${trackName} lessons</div>
        <div class="stat-value">${done}<small> / ${trackLessons.length}</small></div>
        <div class="stat-note">${done === 0 ? "Start with lesson 1" : done >= trackLessons.length ? `${trackName} complete` : `${Math.round((done / trackLessons.length) * 100)}% of the path`}</div>
      </div>
      <div class="stat card">
        <div class="stat-label">${icon("bolt")} Experience</div>
        <div class="stat-value">${s.xp}<small> XP</small></div>
        <div class="stat-note ${lvl.toNext < 40 ? "warn" : ""}">${lvl.toNext} XP to level ${lvl.level + 1}</div>
      </div>
      <div class="stat card">
        <div class="stat-label">${icon("flame")} Streak</div>
        <div class="stat-value">${streak}<small> ${streak === 1 ? "day" : "days"}</small></div>
        <div class="stat-note">best ${Math.max(s.streak.best || 0, streak)} · ${streak ? "keep it alive" : "one lesson starts it"}</div>
      </div>
      <div class="stat card">
        <div class="stat-label">${icon("clock")} Time left</div>
        <div class="stat-value">${Math.floor(minutesLeft / 60)}<small>h ${minutesLeft % 60}m</small></div>
        <div class="stat-note">${formatMinutes(s.timetable.minutes || 35)} per study day</div>
      </div>
    </div>

    <div class="grid cols-2 home-today" style="margin-top:16px">
      <div class="card pad">
        <div class="card-head">
          <div><div class="card-title">Today's plan</div><div class="card-sub">${sessionsToday.length ? (sessionDone(sessionsToday[0]) ? "Today's session is complete" : "A session is waiting") : upcoming ? (upcoming.date < dayKey() ? `Catch up from ${formatDateShort(upcoming.date)}` : `Next session ${formatDateShort(upcoming.date)}`) : "No sessions scheduled"}${reviewsDue ? ` · <b>${reviewsDue}</b> review${reviewsDue === 1 ? "" : "s"} due` : ""}</div></div>
          <div class="row" style="gap:6px">
            ${reviewsDue ? `<a class="chip warm" href="#/progress">${icon("refresh")} ${reviewsDue} due</a>` : ""}
            <a class="chip" href="#/timetable">${icon("calendar")} Timetable</a>
          </div>
        </div>
        ${(sessionsToday[0] || upcoming)
          ? `<div class="mini-list">            ${(sessionsToday[0] || upcoming).ids.slice(0, 4).map((id) => {
              const lesson = LESSONS.find((item) => item.id === id) || GODOT_LESSONS.find((item) => item.id === id);
              if (!lesson) return "";
              const label = lesson.track === "godot" ? `G${String(lesson.number).padStart(2, "0")}` : String(lesson.number).padStart(2, "0");
              return `<a class="mini-item" href="#/lesson/${id}"><span class="mi-num">${label}</span><span class="mi-title">${esc(lesson.title)}</span><span class="mi-time">${lesson.minutes} min</span>${isDone(id) ? icon("check") : ""}</a>`;
            }).join("")}</div>`
          : `<div class="empty" style="padding:22px 10px"><div class="empty-ico">${icon("calendar")}</div><h3>Make a plan that fits your week</h3><p>Choose the days you can study and the app builds a schedule that finishes the course.</p><div style="margin-top:12px"><a class="btn secondary sm" href="#/timetable">Build my timetable</a></div></div>`}
      </div>
      <div class="stack" style="gap:12px">
        <section class="card pad daily-drill" id="dailyDrill" aria-label="Daily 3 review"></section>
        <div class="card pad">
          <div class="card-head">
            <div><div class="card-title">This week</div><div class="card-sub">${week.reduce((n, d) => n + d.xp, 0)} XP across ${week.filter((d) => d.xp > 0).length} active ${week.filter((d) => d.xp > 0).length === 1 ? "day" : "days"}</div></div>
            <a class="chip" href="#/progress">${icon("chart")} Progress</a>
          </div>
          <div class="weekbars">
            ${week.map((day) => `<div class="weekbar" title="${day.date}: ${day.xp} XP, ${day.lessons.length} lessons"><div class="wb-track"><div class="wb-fill" style="height:${day.xp ? Math.max(8, (day.xp / weekMax) * 100) : 0}%"></div></div><span class="wb-day">${parseDate(day.date).toLocaleDateString(undefined, { weekday: "narrow" })}</span><span class="wb-xp">${day.xp || ""}</span></div>`).join("")}
          </div>
        </div>
      </div>
    </div>

    <div class="section-head"><div><h2>Your learning curve</h2><p>Refine AI 6 turns your checks, flashcards and lesson progress into one honest mastery score.</p></div><a href="#/revision">${icon("refresh")} Open Revision</a></div>
    <div class="card pad home-curve">
      <div class="home-curve-copy">
        <div class="row" style="gap:10px;align-items:baseline"><b class="home-curve-num">${revision.mastery}%</b><span class="pill accent">${icon("sparkle")} mastery</span></div>
        <p>${esc(revision.next.why)}</p>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn primary sm" type="button" data-home-cards>${icon("refresh")} ${revision.due ? `Review ${revision.due} due card${revision.due === 1 ? "" : "s"}` : "Open flashcards"}</button>
          <a class="btn secondary sm" href="${revision.next.href}">${esc(revision.next.title)} ${icon("arrow")}</a>
        </div>
      </div>
      <div class="home-curve-chart">
        ${sparkline(revision.curve, { width: 260, height: 64 })}
        <div class="home-curve-labels"><span>M1</span><span>M4</span><span>M8</span></div>
      </div>
    </div>

    <section class="missions card focus-hide" id="missionsCard" aria-label="Today's missions">
      <div class="missions-head">
        <div><div class="eyebrow">Today's missions</div><h2>Lock in the day.</h2></div>
        <span class="pill ${missionsDone === missions.length ? "good" : "accent"}" id="missionCount">${icon("check")} ${missionsDone} / ${missions.length} done</span>
      </div>
      <div class="mission-list" id="missionList">${missionItems(missions)}</div>
      <div class="progress slim"><i id="missionBar" style="width:${(missionsDone / missions.length) * 100}%"></i></div>
    </section>

    <div class="section-head"><div><h2>Two tracks, one goal</h2><p>Start with Python. Move to Godot when you want to see a game. Both save progress here.</p></div></div>
    <div class="track-picker">
      <a class="track-card card ${pythonDone < LESSONS.length ? "is-next" : ""}" href="#/lesson/${pythonNext.id}">
        <div class="tc-top">
          <span class="tc-icon python"><img src="./assets/images/python-icon.png" alt="" width="30" height="24" /></span>
          <span class="pill ${pythonPct === 100 ? "good" : "accent"}">${pythonPct}%</span>
        </div>
        <b>Python course</b>
        <p>${pythonDone === 0 ? "The language, from the first print to a tested project." : `${pythonDone} of ${LESSONS.length} lessons done. ${pythonDone >= LESSONS.length ? "You finished the whole path." : "Keep the thread."}`}</p>
        <div class="progress"><i style="width:${pythonPct}%"></i></div>
        <div class="tc-foot">
          <span>${pythonDone >= LESSONS.length ? "Revisit a lesson" : `Next: ${esc(pythonNext.title)}`}</span>
          <span class="tc-cta">${pythonDone >= LESSONS.length ? "Open" : "Continue"} ${icon("arrow")}</span>
        </div>
      </a>
      <a class="track-card card godot" href="#/lesson/${godotNext.id}">
        <div class="tc-top">
          <span class="tc-icon godot"><img src="./assets/images/godot-icon.png" alt="" width="30" height="28" /></span>
          <span class="pill ${godotPct === 100 ? "good" : "plain"}">${godotPct}%</span>
        </div>
        <b>Godot track <em>${GODOT_VERSION}</em></b>
        <p>${godotDone === 0 ? `${GODOT_LESSONS.length} short lessons. Build and export a game you can play.` : `${godotDone} of ${GODOT_LESSONS.length} lessons done. ${godotDone >= GODOT_LESSONS.length ? "Your game is ready to export." : "The game is taking shape."}`}</p>
        <div class="progress"><i style="width:${godotPct}%"></i></div>
        <div class="tc-foot">
          <span>${godotDone >= GODOT_LESSONS.length ? "Finish the build" : `Next: ${esc(godotNext.title)}`}</span>
          <span class="tc-cta">${godotDone >= GODOT_LESSONS.length ? "Open" : "Continue"} ${icon("arrow")}</span>
        </div>
      </a>
    </div>

    <div class="section-head focus-hide" ${track === "godot" ? "hidden" : ""}><div><h2>What you will be able to do</h2><p>The outcome is not “know the syntax”. It is “build the thing”.</p></div></div>
    <div class="card pad focus-hide" ${track === "godot" ? "hidden" : ""}>
      <div class="outcomes">
        ${[
          "Write and debug real Python programs without copying blindly",
          "Choose lists, dictionaries and sets for the job at hand",
          "Break a problem into small, testable functions",
          "Read a traceback and fix the cause, not the symptom",
          "Save and load real data with JSON, CSV and files",
          "Ship a tested project you can show someone",
        ].map((line) => `<div class="outcome"><i>${icon("check")}</i><span>${line}</span></div>`).join("")}
      </div>
    </div>

    <div class="section-head focus-hide" ${track === "godot" ? "hidden" : ""}><div><h2>Your course map</h2><p>${MODULES.length} modules, ${LESSONS.length} lessons, roughly ${Math.round(LESSONS.reduce((n, l) => n + l.minutes, 0) / 60)} hours of focused work.</p></div><a href="#/course">Open course ${icon("arrow")}</a></div>
    <div class="module-strip focus-hide" ${track === "godot" ? "hidden" : ""}>
      ${MODULES.map((module) => {
        const stats = moduleStats(LESSONS, module.id);
        return `<a class="module-mini card" href="#/course?m=${module.id}">
          <div class="mm-top"><span class="mm-num">MODULE ${module.id}</span><span class="mm-count">${stats.done}/${stats.total}</span></div>
          <h4>${esc(module.title)}</h4>
          <div class="progress"><i style="width:${stats.pct}%"></i></div>
          <div class="mm-foot">${stats.pct === 100 ? "Complete" : stats.done ? `${stats.pct}% complete` : "Not started"}</div>
        </a>`;
      }).join("")}
    </div>

    <div class="grid cols-2" style="margin-top:16px" ${track === "godot" ? "hidden" : ""}>
      <div class="challenge" ${s.settings.showChallenge === false ? "hidden" : ""}>
        <div class="eyebrow">Daily challenge · +15 XP</div>
        <h3>${esc(challenge.title)}</h3>
        <p>${md(challenge.brief)}</p>
        <div class="challenge-foot">
          ${challengeDone
            ? `<span class="pill good">${icon("check")} solved today</span>`
            : `<button class="btn primary sm" data-try-challenge>Open in playground ${icon("arrow")}</button><button class="btn ghost sm" data-done-challenge>I solved it</button>`}
          <span class="tiny">A new one every day. Small reps beat long sessions.</span>
        </div>
      </div>
      <div class="grid" style="gap:12px">
        <div class="tip-card card">
          <span class="t-ico">${icon("video")}</span>
          <div><b>Watch while you read</b><p>Every lesson has a split video pane. Open it, dock it beside the lesson, and code along.</p></div>
        </div>
        <div class="tip-card card">
          <span class="t-ico">${icon("message")}</span>
          <div><b>Use the notes box</b><p>Write the idea in your own words after each lesson. It is saved here and shown in Progress.</p></div>
        </div>
        <div class="tip-card card">
          <span class="t-ico">${icon("clipboard")}</span>
          <div><b>Do the revision assignments</b><p>Ten graded projects with automatic checks. They are where the learning actually sticks.</p></div>
        </div>
      </div>
    </div>

    <div class="quick-tools" aria-label="Quick tools">
      <a class="quick-tool card" href="#/playground"><span class="qt-ico">${icon("terminal")}</span><span><b>Playground</b><small>Run real Python, save snippets</small></span>${icon("arrow")}</a>
      <button class="quick-tool card" type="button" data-home-refine><span class="qt-ico">${icon("sparkle")}</span><span><b>Ask Refine AI</b><small>Explain, review, trace, plan</small></span>${icon("arrow")}</button>
      <a class="quick-tool card" href="#/revision"><span class="qt-ico">${icon("refresh")}</span><span><b>Revision</b><small>${reviewsDue ? `${reviewsDue} card${reviewsDue === 1 ? "" : "s"} due today` : "Flashcards and assignments"}</small></span>${icon("arrow")}</a>
      <a class="quick-tool card" href="#/settings"><span class="qt-ico">${icon("palette")}</span><span><b>Make it yours</b><small>Vibes, sounds, backgrounds</small></span>${icon("arrow")}</a>
    </div>

    <a class="arcade-teaser card focus-hide" href="#/arcade">
      <span class="at-ico">${icon("gamepad")}</span>
      <span class="at-copy">
        <span class="eyebrow">Byte Arcade · nine quick games</span>
        <b>Take a two-minute break and play a round.</b>
        <small>Output Hunt, Bug Spotter, Word Pop, Memory Flip, Code Breaker and more. Every answer explains itself, and the first round each day pays XP.</small>
      </span>
      <span class="at-score"><b>${arcade.best}%</b><small>best score</small></span>
      <span class="btn primary sm">Play now ${icon("arrow")}</span>
    </a>
    <p class="focus-note" ${s.settings.focusHome ? "" : "hidden"}>Focus home is on. <a href="#/settings">Show the full dashboard</a>.</p>
  `;

  function bindMissions() {
    root.querySelectorAll("[data-mission]").forEach((button) => {
      button.addEventListener("click", () => {
        if (button.dataset.mission === "drill") {
          const start = root.querySelector("#dailyDrill [data-dd-start]");
          if (start) start.click();
        } else if (button.dataset.mission === "challenge") {
          document.querySelector(".challenge")?.scrollIntoView({ behavior: document.documentElement.dataset.motion === "off" ? "auto" : "smooth", block: "center" });
          root.querySelector("[data-try-challenge]")?.click();
        }
      });
    });
  }

  function refreshMissions() {
    const list = missionData();
    const finished = list.filter((mission) => mission.done).length;
    const host = root.querySelector("#missionList");
    if (host) host.innerHTML = missionItems(list);
    const count = root.querySelector("#missionCount");
    if (count) {
      count.className = `pill ${finished === list.length ? "good" : "accent"}`;
      count.innerHTML = `${icon("check")} ${finished} / ${list.length} done`;
    }
    const bar = root.querySelector("#missionBar");
    if (bar) bar.style.width = `${(finished / list.length) * 100}%`;
    bindMissions();
  }

  root.querySelector("[data-home-cards]")?.addEventListener("click", (event) => {
    openFlashcards({ trigger: event.currentTarget, title: revision.due ? "Due flashcards" : "Flashcards" });
  });
  root.querySelector("[data-home-refine]")?.addEventListener("click", () => {
    import("../refine.js").then((mod) => mod.openRefine({})).catch(() => {});
  });

  mountDrill(root.querySelector("#dailyDrill"), refreshMissions);
  bindMissions();

  const tryButton = root.querySelector("[data-try-challenge]");
  if (tryButton) {
    tryButton.addEventListener("click", () => {
      setPlaygroundCode(challenge.starter);
      window.location.hash = "#/playground";
      toast("Challenge loaded into the playground", { kind: "good" });
    });
  }
  const doneButton = root.querySelector("[data-done-challenge]");
  if (doneButton) {
    doneButton.addEventListener("click", () => {
      const gained = completeChallenge(challenge.id);
      doneButton.closest(".challenge-foot").innerHTML = `<span class="pill good">${icon("check")} solved today · +${gained} XP</span><span class="tiny">A new one every day. Small reps beat long sessions.</span>`;
      refreshMissions();
      toast(`Challenge complete · +${gained} XP`, { kind: "good", title: "Nice." });
      celebrate(12);
    });
  }

  return () => {
    delete root.dataset.page;
  };
}
