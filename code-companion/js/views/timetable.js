import { LESSONS } from "../data/lessons/index.js";
import { GODOT_LESSONS } from "../data/godot.js";
import { ALL_LESSON_BY_ID } from "../data/tracks.js";
import {
  s, generatePlan, planSummary, todaySessions, nextSession, sessionDone,
  isDone, completeLesson, uncompleteLesson, save,
} from "../state.js";
import { focusState, resetFocus, setFocusMinutes, subscribeFocus, toggleFocus } from "../focus.js";
import {
  addDays, celebrate, dayKey, esc, formatDateLong, formatDateShort, formatMinutes,
  icon, parseDate, toast,
} from "../util.js";

const DAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];
const FULL_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
let focusUnsubscribe = null;

export function render(root) {
  // Rebuild calls render in place. Dispose the previous focus subscription or
  // every rebuild leaves a listener holding detached timer elements.
  if (focusUnsubscribe) {
    focusUnsubscribe();
    focusUnsubscribe = null;
  }
  const track = s.timetable.track === "godot" ? "godot" : "python";
  const trackLessons = track === "godot" ? GODOT_LESSONS : LESSONS;
  if (!s.timetable.sessions?.length) generatePlan(trackLessons, track);
  const focus = focusState();

  const summary = planSummary(trackLessons);
  const todays = todaySessions();
  const upcoming = nextSession();
  const nextId = upcoming ? (upcoming.ids.find((id) => !isDone(id)) || upcoming.ids[0]) : trackLessons[0].id;
  const days = Array.from({ length: 7 }, (_, i) => addDays(dayKey(), i));
  const goal = s.timetable.goal || addDays(dayKey(), 56);
  const late = summary.end && summary.end > goal;

  root.dataset.page = "timetable";
  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Timetable</div>
        <h1>${track === "godot" ? "A week that finishes your game" : "A week that finishes the course"}</h1>
        <p class="page-sub">Pick the days you can study and how long each session lasts. The plan spreads the remaining ${track === "godot" ? "Godot lessons" : "Python lessons"} across those days — no guilt about the days you rest.</p>
      </div>
      <div class="page-actions">
        <button class="btn secondary sm" id="rebuild" type="button">${icon("refresh")} Rebuild plan</button>
        <a class="btn primary sm" href="#/lesson/${nextId}">${icon("play")} ${upcoming ? "Study next" : "Start learning"}</a>
      </div>
    </div>

    <div class="tt-track" role="group" aria-label="Timetable track">
      <span class="tt-track-label">Plan for</span>
      <button class="tt-track-btn ${track === "python" ? "active" : ""}" type="button" data-tt-track="python" aria-pressed="${track === "python"}">${icon("book")} Python</button>
      <button class="tt-track-btn ${track === "godot" ? "active" : ""}" type="button" data-tt-track="godot" aria-pressed="${track === "godot"}">${icon("cube")} Godot</button>
      <span class="tt-track-note">Switching builds a new plan for that track.</span>
    </div>

    <div class="tt-layout">
      <div class="stack">
        <div class="tt-today">
          <div class="eyebrow">${formatDateLong(dayKey())}${s.timetable.reminderTime ? ` · reminder ${s.timetable.reminderTime}` : ""}</div>
          <h2>${todays.length ? "Today's session" : "A rest day"}</h2>
          <p>${todays.length
            ? `${todays[0].ids.length} lesson${todays[0].ids.length === 1 ? "" : "s"} · about ${formatMinutes(todays[0].minutes)}. Tick them off as you finish.`
            : upcoming
              ? (upcoming.date < dayKey()
                ? `You have an overdue session from ${formatDateShort(upcoming.date)}. Pick it up below, or rebuild the plan to reschedule.`
                : `Nothing scheduled today. The next session is ${formatDateShort(upcoming.date)} — or study ahead if you have the energy.`)
              : "Everything planned is complete. Rebuild the plan for the next pass, or enjoy the win."}</p>
          ${!todays.length && upcoming ? `<div class="eyebrow" style="margin-top:14px">Next session · ${formatDateShort(upcoming.date)}</div>` : ""}
          <div style="margin-top:12px">
            ${(todays[0] || upcoming)
              ? (todays[0] || upcoming).ids.map((id) => {
                  const lesson = ALL_LESSON_BY_ID.get(id);
                  if (!lesson) return "";
                  const done = isDone(id);
                  const label = lesson.track === "godot" ? `G${String(lesson.number).padStart(2, "0")}` : String(lesson.number).padStart(2, "0");
                  return `<div class="tt-session ${done ? "done" : ""}" data-session-row="${id}">
                    <button class="ck" type="button" data-toggle-lesson="${id}" aria-label="${done ? "Mark not complete" : "Mark complete"}: ${esc(lesson.title)}" aria-pressed="${done}">${icon("check")}</button>
                    <a href="#/lesson/${id}"><span class="tt-code">${label}</span>${esc(lesson.title)}</a>
                    <span class="mins">${lesson.minutes} min</span>
                  </div>`;
                }).join("")
              : `<div class="empty" style="padding:16px 0"><div class="empty-ico">${icon("trophy")}</div><h3>No sessions left</h3><p>Every lesson in the plan is complete.</p></div>`}
          </div>
        </div>

        <div class="card pad">
          <div class="card-head">
            <div><div class="card-title">Next seven days</div><div class="card-sub">Built from your study days and session length.</div></div>
            <span class="pill ${late ? "warn" : "good"}">${late ? "ends after goal" : "on schedule"}</span>
          </div>
          <div class="tt-week">
            ${days.map((date) => {
              const session = (s.timetable.sessions || []).find((entry) => entry.date === date);
              const done = session ? sessionDone(session) : false;
              return `<div class="tt-day ${date === dayKey() ? "today" : ""}">
                <div class="dow">${parseDate(date).toLocaleDateString(undefined, { weekday: "short" })}</div>
                <div class="dom">${parseDate(date).getDate()}</div>
                ${session
                  ? session.ids.slice(0, 3).map((id) => {
                      const lesson = ALL_LESSON_BY_ID.get(id);
                      if (!lesson) return "";
                      const label = lesson.track === "godot" ? `G${String(lesson.number).padStart(2, "0")}` : String(lesson.number).padStart(2, "0");
                      return `<span class="mini-chip ${isDone(id) ? "done" : ""}" title="${esc(lesson.title)}" aria-label="${esc(lesson.title)}">${label}</span>`;
                    }).join("") + (session.ids.length > 3 ? `<span class="mini-chip">+${session.ids.length - 3} more</span>` : "")
                  : `<div class="rest">Rest</div>`}
                ${session && done ? `<div class="rest" style="color:var(--good)">complete</div>` : ""}
              </div>`;
            }).join("")}
          </div>
        </div>

        <div class="card pad">
          <div class="card-head">
            <div><div class="card-title">Plan overview</div><div class="card-sub">${summary.sessions} sessions · ${formatMinutes(summary.minutes)} of material</div></div>
            <span class="pill accent">${summary.pct}% of plan done</span>
          </div>
          <div class="meter-row"><span>Lessons placed</span><b>${summary.planned}</b></div>
          <div class="progress"><i style="width:${summary.pct}%"></i></div>
          <div class="grid cols-3" style="margin-top:14px">
            <div class="stat tt-stat">
              <div class="stat-label">Finish date</div>
              <div class="stat-value">${summary.end ? formatDateShort(summary.end) : "—"}</div>
              <div class="stat-note">goal ${formatDateShort(goal)}</div>
            </div>
            <div class="stat tt-stat">
              <div class="stat-label">Still to do</div>
              <div class="stat-value">${summary.remaining}</div>
              <div class="stat-note">lessons remain</div>
            </div>
            <div class="stat tt-stat">
              <div class="stat-label">Pace</div>
              <div class="stat-value">${(s.timetable.days || []).length}×</div>
              <div class="stat-note">per week · ${s.timetable.minutes || 35} min</div>
            </div>
          </div>
          ${late ? `<div class="callout warn" style="margin-top:12px"><span class="co-ico">${icon("info")}</span><div><b>The plan ends after your goal date</b>Add a study day, lengthen a session, or move the goal. A plan you can keep beats a plan that looks fast.</div></div>` : ""}
        </div>
      </div>

      <div class="stack">
        <div class="card pad">
          <div class="card-title">${icon("calendar")} Your study rhythm</div>
          <div class="card-sub">Changes apply when you rebuild the plan.</div>
          <div style="margin:14px 0 6px">
            <div class="pl-label" style="font-size:12.5px;font-weight:600">Days</div>
            <div class="day-toggles" style="margin-top:7px">
              ${DAY_LABELS.map((label, index) => `<button class="day-tog ${(s.timetable.days || []).includes(index) ? "active" : ""}" type="button" data-day="${index}" aria-label="${FULL_DAYS[index]}" aria-pressed="${(s.timetable.days || []).includes(index)}">${label}</button>`).join("")}
            </div>
          </div>
          <div class="planner-row">
            <div><div class="pl-label">Session length</div><div class="pl-sub">How long you can focus at once</div></div>
            <select class="select" id="minutes">
              ${[...new Set([15, 25, 30, 35, 45, 50, 60, 75, 90, Number(s.timetable.minutes) || 35])].sort((a, b) => a - b).map((value) => `<option value="${value}" ${Number(s.timetable.minutes) === value ? "selected" : ""}>${value} min</option>`).join("")}
            </select>
          </div>
          <div class="planner-row">
            <div><div class="pl-label">Start date</div><div class="pl-sub">Usually today</div></div>
            <input class="input" type="date" id="startDate" value="${s.timetable.start || dayKey()}" />
          </div>
          <div class="planner-row">
            <div><div class="pl-label">Goal date</div><div class="pl-sub">A target, not a threat</div></div>
            <input class="input" type="date" id="goalDate" value="${goal}" />
          </div>
          <div class="planner-row">
            <div><div class="pl-label">Reminder</div><div class="pl-sub">Shown in the app, never a notification</div></div>
            <input class="input" type="time" id="reminder" value="${s.timetable.reminderTime || "18:30"}" />
          </div>
          <button class="btn primary block" id="applyPlan" style="margin-top:14px">${icon("refresh")} Save and rebuild plan</button>
          <p class="tiny" style="margin-top:8px">${s.timetable.generatedAt ? `Last built ${new Date(s.timetable.generatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "No plan built yet"}</p>
        </div>

        <div class="card pad">
          <div class="card-title">${icon("timer")} Focus session</div>
          <div class="card-sub">${s.settings.studyTimer || 25} minutes of code, then a real break.</div>
          <div class="timer" style="margin-top:14px">
            <div class="timer-face" id="timerFace" style="--timer-progress:0%">
              <div><b id="timerText">${formatFocus(focus.remaining)}</b><span>focus</span></div>
            </div>
            <div class="timer-meta">
              <span class="tm-label" id="timerLabel">${focus.running ? "In progress" : "Ready when you are"}</span>
              <span class="tm-sub">Close the extra tabs, open one lesson, and write something. The timer is a boundary, not a score.</span>
              <div class="row" style="gap:6px">
                <button class="btn secondary sm" id="timerToggle" type="button">${icon(focus.running ? "pause" : "play")} ${focus.running ? "Pause" : "Start"}</button>
                <button class="btn ghost sm" id="timerReset" type="button">Reset</button>
              </div>
            </div>
          </div>
          <div class="hr"></div>
          <div class="row" style="justify-content:space-between">
            <span class="tiny">Default length</span>
            <select class="select" id="focusLength" aria-label="Default focus length">
              ${[15, 25, 35, 50].map((value) => `<option value="${value}" ${Number(s.settings.studyTimer) === value ? "selected" : ""}>${value} min</option>`).join("")}
            </select>
          </div>
        </div>

      </div>
    </div>
  `;

  root.querySelectorAll("[data-day]").forEach((button) => {
    button.addEventListener("click", () => {
      const day = Number(button.dataset.day);
      const set = new Set(s.timetable.days || []);
      if (set.has(day)) set.delete(day); else set.add(day);
      s.timetable.days = Array.from(set).sort((a, b) => a - b);
      button.classList.toggle("active");
      button.setAttribute("aria-pressed", String(button.classList.contains("active")));
      save();
      toast("Study days updated. Rebuild to apply.", { kind: "warn" });
    });
  });

  root.querySelector("#minutes").addEventListener("change", (event) => {
    s.timetable.minutes = Number(event.target.value);
    save();
  });
  root.querySelector("#startDate").addEventListener("change", (event) => {
    let value = event.target.value || dayKey();
    if (value < dayKey()) {
      value = dayKey();
      toast("A plan cannot start in the past — the start date is now today", { kind: "warn" });
    }
    event.target.value = value;
    s.timetable.start = value;
    save();
  });
  root.querySelector("#goalDate").addEventListener("change", (event) => {
    s.timetable.goal = event.target.value || addDays(dayKey(), 56);
    save();
  });
  root.querySelector("#reminder").addEventListener("change", (event) => {
    s.timetable.reminderTime = event.target.value;
    save();
  });

  function rebuild() {
    if (!(s.timetable.days || []).length) {
      toast("Pick at least one study day first", { kind: "warn" });
      return;
    }
    generatePlan(trackLessons, track);
    toast(`Plan rebuilt for ${track === "godot" ? "Godot" : "Python"}`, { kind: "good" });
    render(root);
  }
  root.querySelector("#rebuild").addEventListener("click", rebuild);
  root.querySelector("#applyPlan").addEventListener("click", rebuild);

  root.querySelectorAll("[data-tt-track]").forEach((button) => {
    button.addEventListener("click", () => {
      const nextTrack = button.dataset.ttTrack === "godot" ? "godot" : "python";
      if (nextTrack === track) return;
      s.timetable.track = nextTrack;
      s.timetable.sessions = [];
      save();
      generatePlan(nextTrack === "godot" ? GODOT_LESSONS : LESSONS, nextTrack);
      toast(`Timetable switched to ${nextTrack === "godot" ? "Godot" : "Python"}`, { kind: "good" });
      render(root);
    });
  });

  root.querySelectorAll("[data-toggle-lesson]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.toggleLesson;
      if (isDone(id)) {
        uncompleteLesson(id);
        toast("Marked as not complete", { kind: "warn" });
      } else {
        const result = completeLesson(id);
        toast(`+${result.gained} XP · lesson complete`, { kind: "good" });
        celebrate(10);
      }
      // Re-render so the week chips, plan progress and finish date stay in step.
      render(root);
      root.querySelector(`[data-toggle-lesson="${id}"]`)?.focus({ preventScroll: true });
    });
  });

  /* the countdown itself lives in js/focus.js, so navigating away does not stop it */
  const face = root.querySelector("#timerFace");
  const text = root.querySelector("#timerText");
  const label = root.querySelector("#timerLabel");
  const toggle = root.querySelector("#timerToggle");
  const reset = root.querySelector("#timerReset");

  function paintFocus() {
    if (!face) return;
    const now = focusState();
    text.textContent = formatFocus(now.remaining);
    face.style.setProperty("--timer-progress", `${((now.total - now.remaining) / Math.max(1, now.total)) * 100}%`);
    face.classList.toggle("running", now.running);
    toggle.innerHTML = `${icon(now.running ? "pause" : "play")} ${now.running ? "Pause" : "Start"}`;
    label.textContent = now.running ? "In progress" : now.remaining === 0 ? "Session complete" : "Ready when you are";
  }

  focusUnsubscribe = subscribeFocus(paintFocus);

  toggle.addEventListener("click", () => toggleFocus());

  reset.addEventListener("click", () => {
    resetFocus();
    toast("Focus timer reset", { kind: "" });
  });

  root.querySelector("#focusLength").addEventListener("change", (event) => {
    const value = setFocusMinutes(Number(event.target.value));
    toast(`Focus sessions set to ${value} minutes`, { kind: "good" });
  });

  return () => {
    if (focusUnsubscribe) {
      focusUnsubscribe();
      focusUnsubscribe = null;
    }
    delete root.dataset.page;
  };
}

function formatFocus(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
