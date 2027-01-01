// Code Companion — shell, router, search, launch gate and global preferences.
import { LESSONS, MODULE_BY_ID } from "./data/lessons/index.js";
import { GODOT_LESSONS } from "./data/godot.js";
import { ALL_LESSON_BY_ID } from "./data/tracks.js";
import { HOMEWORK } from "./data/homework.js";
import * as learning from "./views/learning.js";
import * as projects from "./views/projects.js";
import * as home from "./views/home.js";
import * as course from "./views/course.js";
import * as godot from "./views/godot.js";
import * as lesson from "./views/lesson.js";
import * as playground from "./views/playground.js";
import * as arcade from "./views/arcade.js";
import * as homework from "./views/homework.js";
import * as timetable from "./views/timetable.js";
import * as progress from "./views/progress.js";
import * as settings from "./views/settings.js";
import * as licence from "./views/licence.js";
import * as help from "./views/help.js";
import * as admin from "./views/admin.js";
import * as detected from "./views/detected.js";
import {
  initAuth, getSession, isOwner, lockApp, openAccountModal, closeAccountModal, refreshAccountChrome, onAuthChange,
} from "./cc/auth.js";
import { initUpdater, checkNow as checkUpdates, openUpdateDialog, openWhatsNew } from "./cc/updater.js";
import { isTauri, win, invoke } from "./cc/bridge.js";
import { runStartupChecks } from "./cc/startup.js";
import { avatarColorFor, greetName, initials, presetById } from "./cc/gate-core.js";
import {
  s, save, saveSettings, ensurePlan, levelInfo, currentStreak, weeklyActivity,
  homeworkRecord, nextLesson, useAccountStore, flushSave,
} from "./state.js";
import { focusState, subscribeFocus } from "./focus.js";
import { openRefine, closeRefine } from "./refine.js";
import {
  $, $$, applyAppearance, esc, icon, isEyeActive, scrollTop, toast, trap,
} from "./util.js";
import { installUiSounds, tone } from "./sound.js";

const ROUTES = {
  learn: { render: learning.render, nav: "learn", label: "Learning", title: "Learning" },
  projects: { render: projects.render, nav: "projects", label: "Projects", title: "Projects" },
  home: { render: home.render, nav: "home", label: "Home", title: "Home" },
  course: { render: course.render, nav: "course", label: "Course", title: "Course" },
  godot: { render: godot.render, nav: "godot", label: "Godot track", title: "Godot track" },
  lesson: { render: lesson.render, nav: "course", label: "Lesson", title: "Lesson" },
  playground: { render: playground.render, nav: "playground", label: "Playground", title: "Playground" },
  arcade: { render: arcade.render, nav: "arcade", label: "Arcade", title: "Byte Arcade" },
  revision: { render: homework.render, nav: "revision", label: "Revision", title: "Revision" },
  homework: { render: homework.render, nav: "revision", label: "Revision", title: "Revision" },
  admin: { render: admin.render, nav: "admin", label: "Private", title: "Private area" },
  // Hidden route: not in any menu. Opened only by a caught piracy test case.
  detected: { render: detected.render, nav: "", label: "Home", title: "Detected" },
  timetable: { render: timetable.render, nav: "timetable", label: "Timetable", title: "Timetable" },
  progress: { render: progress.render, nav: "progress", label: "Progress", title: "Progress" },
  settings: { render: settings.render, nav: "settings", label: "Settings", title: "Settings" },
  licence: { render: licence.render, nav: "settings", label: "Refine AI licence", title: "Refine AI licence" },
  help: { render: help.render, nav: "help", label: "Help & glossary", title: "Help & glossary" },
};

const view = $("#view");
document.querySelector(".skip-link")?.addEventListener("click", (event) => {
  // #view is also handled by the hash router, which would read it as an
  // unknown route and navigate Home. Move focus without changing the route.
  event.preventDefault();
  view.focus({ preventScroll: true });
  view.scrollIntoView({ block: "start" });
});
let cleanup = null;
let searchIndex = null;
let searchActive = 0;
let searchResults = [];
let searchTrap = null;
let searchReturnFocus = null;
let helpTrap = null;
let helpReturnFocus = null;

/* ---------- chrome ---------- */
function syncTopbarState() {
  const bar = document.querySelector(".topbar");
  if (bar) bar.classList.toggle("is-scrolled", (window.scrollY || 0) > 6);
}

function refreshChrome() {
  const lvl = levelInfo();
  const streak = currentStreak();
  const sideLevel = $("#sideLevel");
  if (sideLevel) {
    sideLevel.textContent = `Level ${lvl.level}`;
    $("#sideRank").textContent = lvl.rank;
    $("#sideXpBar").style.width = `${lvl.pct}%`;
    $("#sideXpNote").textContent = `${s.xp} XP · ${lvl.toNext} XP to level ${lvl.level + 1}`;
    $("#sideStreak").innerHTML = `${icon("flame")}<b>${streak}</b>`;
    $("#topStreak").innerHTML = `${icon("flame")}<b>${streak}</b>`;
    const sessionUser = getSession()?.user || null;
    const displayName = sessionUser?.displayName || s.profile.name || "Guest";
    const avatarBtn = $("#avatarBtn");
    $("#avatarInitial").textContent = sessionUser ? initials(displayName) : (displayName.trim().charAt(0).toUpperCase() || "G");
    $("#avatarName").textContent = displayName;
    if (avatarBtn) {
      const meta = avatarBtn.querySelector(".avatar-meta small");
      if (meta) meta.textContent = sessionUser ? (sessionUser.role === "owner" ? "Owner · Admin" : "Signed in") : "Member";
      avatarBtn.dataset.avatar = sessionUser ? avatarColorFor(sessionUser) : "violet";
      avatarBtn.setAttribute("aria-label", sessionUser ? `Account: ${displayName} (${sessionUser.role === "owner" ? "owner" : "learner"})` : "Open account");
      avatarBtn.title = sessionUser ? `@${sessionUser.username} · ${sessionUser.role === "owner" ? "Owner" : "Learner"}` : "Account";
    }
    const adminLink = $("#navAdmin");
    if (adminLink) adminLink.hidden = !isOwner();
    $("#navCourseCount").textContent = String(LESSONS.length);
    const weekHost = $("#sideWeek");
    if (weekHost) {
      const week = weeklyActivity(7);
      const max = Math.max(1, ...week.map((day) => day.xp));
      weekHost.innerHTML = week.map((day) => `<i class="${day.xp ? "on" : ""}" style="--h:${day.xp ? Math.max(28, Math.round((day.xp / max) * 100)) : 0}%" title="${day.date}: ${day.xp} XP"></i>`).join("");
    }
    const inProgress = HOMEWORK.filter((item) => homeworkRecord(item.id).status === "progress").length;
    const badge = $("#navHwBadge");
    badge.hidden = inProgress === 0;
    badge.textContent = String(inProgress);
  }
  applyAppearance(s.settings);
}

function setCrumbs(routeName, params) {
  const crumbs = $("#crumbs");
  let html = `<span>${ROUTES[routeName]?.label || "Home"}</span>`;
  if (routeName === "lesson") {
    const lesson = ALL_LESSON_BY_ID.get(params.id);
    if (lesson?.track === "godot") {
      html = `<a href="#/godot">Godot track</a><span class="sep">/</span><strong>${`Lesson ${lesson.number}`}</strong>`;
    } else {
      html = `<a href="#/course">Course</a><span class="sep">/</span><strong>${lesson ? `Lesson ${lesson.number}` : "Lesson"}</strong>`;
    }
  } else if ((routeName === "homework" || routeName === "revision") && params.id) {
    const item = HOMEWORK.find((entry) => entry.id === params.id);
    html = `<a href="#/revision">Revision</a><span class="sep">/</span><strong>${item ? `H${item.number}` : "Assignment"}</strong>`;
  } else if (routeName === "course" && params.m) {
    const module = MODULE_BY_ID.get(Number(params.m));
    html = `<a href="#/course">Course</a><span class="sep">/</span><strong>${module ? module.title : "Module"}</strong>`;
  }
  crumbs.innerHTML = html;
}

function setTitle(routeName, params) {
  let title = ROUTES[routeName]?.title || "Code Companion";
  if (routeName === "lesson") {
    const item = ALL_LESSON_BY_ID.get(params.id);
    if (item) title = item.title;
  }
  if ((routeName === "homework" || routeName === "revision") && params.id) {
    const item = HOMEWORK.find((entry) => entry.id === params.id);
    if (item) title = item.title;
  }
  document.title = `${title} — Code Companion`;
}

/* ---------- router ---------- */
function parseHash() {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  const parts = path.split("/").filter(Boolean);
  const name = parts[0] && ROUTES[parts[0]] ? parts[0] : "home";
  const params = {};
  if (parts[1]) params.id = decodeURIComponent(parts[1]);
  new URLSearchParams(query).forEach((value, key) => { params[key] = value; });
  return { name, params };
}

function fatal(error) {
  // A render crash must show a useful screen, never an empty app shell.
  const message = error?.message || String(error || "Unknown error");
  console.error("Code Companion could not render this page:", error);
  view.innerHTML = `
    <div class="fatal-state" role="alert">
      <div class="empty-ico">${icon("bug")}</div>
      <div class="eyebrow">Something broke</div>
      <h1>The page did not load.</h1>
      <p>Your progress is still saved on this PC. Reload the app, or go back to Home.</p>
      <pre class="fatal-detail">${esc(message)}</pre>
      <div class="row" style="justify-content:center;margin-top:16px">
        <button class="btn primary" type="button" data-fatal-reload>${icon("refresh")} Reload the app</button>
        <a class="btn secondary" href="#/home">Open Home</a>
      </div>
    </div>`;
  view.querySelector("[data-fatal-reload]")?.addEventListener("click", () => window.location.reload());
  const boot = $("#boot");
  if (boot) boot.classList.add("gone");
}

// The loading screen stays until the app is ready AND the launch system check has
// painted its result (with a short minimum so the rows never flash by unseen).
let bootRequested = false;
let bootChecksReady = false;

function finishBoot() {
  bootRequested = true;
  maybeFinishBoot();
}

function maybeFinishBoot() {
  if (!bootRequested || !bootChecksReady) return;
  const boot = $("#boot");
  if (!boot) return;
  boot.classList.add("gone");
  window.setTimeout(() => { if (boot.isConnected) boot.remove(); }, 500);
}

/* ---------- launch gate: onboarding / sign-in (js/cc/auth.js) ---------- */
let appUnlocked = false;
let updaterStarted = false;

function applyPersonalization(personalization) {
  if (!personalization) return;
  const preset = presetById(personalization.preset);
  s.settings.theme = preset.theme;
  s.settings.accent = preset.accent;
  s.settings.background = preset.background;
  s.settings.fontStyle = preset.fontStyle;
  s.settings.vibe = preset.id;
  s.settings.goals = Array.isArray(personalization.goals) ? personalization.goals : [];
  const minutes = Number(personalization.dailyGoal) || 20;
  s.settings.dailyGoal = Math.min(100, Math.max(5, minutes));
  s.timetable.minutes = Math.min(120, Math.max(10, minutes + 15));
  s.timetable.track = s.settings.goals.includes("godot") && !s.settings.goals.includes("python") ? "godot" : "python";
  s.settings.onboardingDone = true;
  applyAppearance(s.settings);
  save(true);
}

function handleUnlock(session, opts = {}) {
  const user = session?.user;
  if (!user) return;
  const firstOpen = !appUnlocked;
  appUnlocked = true;
  installUiSounds();
  const { migrated } = useAccountStore(user);
  if (opts.isNewAccount && opts.personalization) applyPersonalization(opts.personalization);
  document.body.classList.remove("cc-locked");
  document.documentElement.dataset.authed = "1";
  refreshChrome();
  refreshAccountChrome();
  if (firstOpen) {
    // A new account made from the gate must not land on the previous owner's admin page.
    if (opts.isNewAccount && window.location.hash.startsWith("#/admin")) window.history.replaceState(null, "", "#/home");
    renderRoute();
    ensurePlan(s.timetable.track === "godot" ? GODOT_LESSONS : LESSONS, s.timetable.track);
    refreshChrome();
    finishBoot();
    if (!updaterStarted) {
      updaterStarted = true;
      initUpdater().catch((error) => console.warn("Update check skipped:", error));
    }
    window.setTimeout(() => {
      if (opts.isNewAccount) toast(`${greetName(user.displayName)}, your study desk is ready.`, { kind: "good", title: "Welcome to Code Companion" });
      else if (migrated) toast("Your earlier progress was moved into this account.", { kind: "good", title: "Progress imported" });
    }, 650);
  } else {
    renderRoute();
    finishBoot();
  }
  if (location.hash.startsWith("#/admin")) renderRoute();
}

function handleLock() {
  appUnlocked = false;
  flushSave();
  try { closeRefine(); } catch { /* refine may not be open */ }
  // The studio and the licence gate live outside #view: close them so a locked
  // app never leaves the AI section (or a key prompt) usable on top of the gate.
  import("./refine6/studio.js").then((mod) => { try { mod.closeStudio?.(); } catch { /* studio may not be open */ } }).catch(() => {});
  import("./licence.js").then((mod) => { try { mod.closeLicenceGate?.(); } catch { /* gate may not be open */ } }).catch(() => {});
  if (typeof cleanup === "function") {
    try { cleanup(); } catch { /* a view must not block locking */ }
    cleanup = null;
  }
  view.innerHTML = "";
  delete document.documentElement.dataset.authed;
  tone("lock");
}

function initTitlebar() {
  const bar = $("#ccTitlebar");
  if (!bar) return;
  const desktop = isTauri();
  document.body.classList.toggle("is-desktop", desktop);
  bar.hidden = !desktop;
  if (!desktop) return;
  bar.querySelector('[data-win="min"]')?.addEventListener("click", () => win.minimize());
  bar.querySelector('[data-win="max"]')?.addEventListener("click", () => win.toggleMaximize());
  bar.querySelector('[data-win="close"]')?.addEventListener("click", () => win.close());
  bar.querySelector(".cc-tb-drag")?.addEventListener("dblclick", () => win.toggleMaximize());
  const syncMax = async () => {
    const maximized = await win.isMaximized();
    bar.classList.toggle("is-max", maximized);
    const button = bar.querySelector('[data-win="max"]');
    if (button) {
      button.setAttribute("aria-label", maximized ? "Restore window" : "Maximize window");
      button.title = maximized ? "Restore" : "Maximize";
    }
  };
  win.onResized(syncMax);
  syncMax();
}

async function bootToGate() {
  try {
    await initAuth({ onUnlock: handleUnlock, onLock: handleLock });
  } catch (error) {
    console.error("Code Companion could not open the account gate:", error);
  } finally {
    finishBoot();
  }
}

async function openUpdatesFromGate() {
  try {
    const check = await checkUpdates({ force: true });
    openUpdateDialog({ check });
  } catch (error) {
    toast(error?.message || "Could not check for updates right now.", { kind: "warn" });
  }
}
window.__ccCheckUpdates = openUpdatesFromGate;
window.__ccOpenWhatsNew = () => openWhatsNew();
window.__ccOpenUpdateDialog = (options) => openUpdateDialog(options || {});
window.__ccAppInfo = () => invoke("app_info");

function renderRoute() {
  if (!appUnlocked) return;
  closeRefine();
  const { name, params } = parseHash();
  const route = ROUTES[name] || ROUTES.home;
  if (typeof cleanup === "function") {
    try { cleanup(); } catch (err) { /* a view must not block navigation */ }
  }
  cleanup = null;
  closeSearch(false);
  closeHelp(false);
  closeSidebar();
  setCrumbs(name, params);
  setTitle(name, params);
  const navKey = name === "lesson" && ALL_LESSON_BY_ID.get(params.id)?.track === "godot" ? "godot" : route.nav;
  $$("[data-nav]").forEach((link) => {
    const active = link.dataset.nav === navKey;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  view.classList.remove("page-enter");
  view.innerHTML = "";
  void view.offsetWidth;
  view.classList.add("page-enter");
  let result;
  try {
    result = route.render(view, params);
  } catch (error) {
    fatal(error);
    return;
  }
  cleanup = typeof result === "function" ? result : null;
  scrollTop();
  syncTopbarState();
  window.setTimeout(() => view.focus({ preventScroll: true }), 0);
  refreshChrome();
  finishBoot();
}

/* ---------- mobile sidebar ---------- */
function openSidebar() {
  $("#sidebar").classList.add("open");
  $("#scrim").hidden = false;
  $("#menuBtn").setAttribute("aria-expanded", "true");
}
function closeSidebar() {
  $("#sidebar").classList.remove("open");
  $("#scrim").hidden = true;
  $("#menuBtn").setAttribute("aria-expanded", "false");
}

/* ---------- help ---------- */
function isVisibleFocus(el) {
  return Boolean(el && el.isConnected && el.getClientRects().length);
}

function focusOrFallback(el, fallback) {
  if (isVisibleFocus(el)) {
    el.focus();
    return;
  }
  if (isVisibleFocus(fallback)) fallback.focus();
}

function openHelp() {
  if ($("#modalRoot .overlay")) return;
  if (!$("#searchOverlay").hidden) closeSearch(false);
  const overlay = $("#helpOverlay");
  if (overlay.hidden) {
    const active = document.activeElement;
    helpReturnFocus = isVisibleFocus(active) && active !== document.body ? active : $("#helpBtn");
  }
  $("#helpModalBody").innerHTML = `
    <p><strong>Code Companion</strong> has two tracks. The <strong>Python course</strong> runs inside the app: ${LESSONS.length} lessons, a real playground, ${HOMEWORK.length} graded assignments and a timetable. The <strong>Godot track</strong> has ${GODOT_LESSONS.length} lessons that take you from installing Godot to a playable 2D game. <strong>Byte Arcade</strong> has nine small games for a quick break.</p>
    <h3>The ten-minute loop</h3>
    <ul>
      <li><strong>Read</strong> the lesson once, without typing.</li>
      <li><strong>Run</strong> every Python code block. Change one value and run it again. In Godot, copy the GDScript into the editor and press <strong>F6</strong>.</li>
      <li><strong>Practise</strong> — Python checks run real Python and tell you exactly what failed. Godot checks are proof that you saw it work in the running game.</li>
      <li><strong>Stretch</strong> — tick the three small tasks under the practice. They are self-checked and worth a little XP.</li>
      <li><strong>Answer</strong> the check question, then write one sentence in your notes.</li>
      <li><strong>Play</strong> the quick check: Term match, Fill the gap or Order the lines. Each takes under a minute and stays offline.</li>
      <li><strong>Complete</strong> the lesson. Then open <strong>Revision</strong> to review due flashcards and the module's assignment.</li>
    </ul>
    <h3>Revision &amp; learning curve</h3>
    <p><strong>Revision</strong> replaces the old Homework tab. It shows your learning curve, weak lessons, due flashcards and assignments. After every quiz or Daily 3 set, Refine AI 6 checks your answers, finds the lessons that need work and builds a short flashcard plan. Flashcards use spaced repetition, so cards you find hard come back sooner.</p>
    <h3>Daily 3</h3>
    <p>Home has a three-question review set. It takes about three minutes, uses lessons you have finished, and pays XP once a day. It is the easiest way to keep the streak alive on a busy day.</p>
    <h3>Byte Arcade</h3>
    <p>Pick a topic, then a game: Output Hunt, Bug Hunt and Term Rush are quick questions. Word Pop times you as bubbles rise. Match Up pairs words with meanings. Code Breaker wants one typed word. Order It asks you to sort the lines of a program. Every answer comes with an explanation, and the first round each day pays up to 10 XP.</p>
    <h3>Refine AI</h3>
    <p>The <strong>Refine AI</strong> button opens a study copilot on any page once you enter your licence key. It reads the page and the code in the active editor. Try <strong>Explain</strong>, <strong>Review code</strong>, <strong>Write a script</strong>, <strong>Search this site</strong>, <strong>Quiz</strong> or <strong>Plan</strong>; open the wand for all skills. <strong>Think</strong> adds a short plan. The <strong>usage fixer</strong> is always on: page text and code go only when the question needs them, only recent turns are sent, and replies stay short. The <strong>Python</strong> and <strong>Godot</strong> tabs keep separate chats, memory and spend. A repeated question in the same tab reuses the saved answer for six hours with no new request or cost. The AI section needs a licence key for your account: open <strong>Refine AI</strong>, read the safety agreement on the licence page and press <strong>Agree</strong> to get your key (it is always in <strong>Settings → API</strong>), then enter it to unlock. A new key can be made after a one-week cooldown, or you can send a support message with evidence in the app. Offline use costs $0. It traces short Python snippets, solves step-by-step maths, sequences and logic, builds plans, explains Python and Godot errors, asks for missing details and checks its own answers. It keeps a visible long-term memory for preferences, facts and project notes that you can forget item by item. Connect an OpenAI-compatible model in its settings for broader questions and image reading. Each answer shows its real tokens and cost, including cached input, and a usage card shows the chat total. The key stays on this PC.</p>
    <p class="tiny">Good to know: Refine AI 6 offline mode answers from this course first; optional Web look-up can add a labelled dictionary or Wikipedia fact when the course has no match. It is not a large language model. It can write small scripts; press <strong>Use this code</strong> to open one in the playground, which asks for input() values before it runs. Vague script asks get one focused question instead of an empty skeleton, and a rejected answer can be retried. Harmful, illegal, explicit and private-data requests are refused.</p>
    <h3>Accounts &amp; security</h3>
    <p>The app opens on its sign-in screen. The first account you create is the <strong>owner</strong> of this PC; you can add more accounts for other people in <strong>Admin → People</strong>. Each account has its own recovery code, shown once when the account is created. Keep it safe: it is the only way to reset the password. Passwords are hashed with Argon2id and never stored as text. Five wrong tries lock sign-in for a short time, and the lock doubles if it keeps happening. Sign out or lock the app with <strong>Ctrl+L</strong>; closing the app always signs you out.</p>
    <h3>Updates</h3>
    <p>Code Companion checks its update feed on every launch. When a newer version exists, a Software Update window shows what is new. Update files must match their SHA-256 checksum before anything is installed. Only the owner can download and install updates. You can check again, skip a version, or read this version's notes from <strong>Settings → Updates</strong> or <strong>Admin → Updates</strong>.</p>
    <h3>Security Lab (owner only)</h3>
    <p>Open <strong>Admin → Security Lab</strong> to run 12 real checks against the app's own security code: password hashing, the password rules, lockout, forged session tokens, a tampered vault file, hostile form input, unsafe update paths, update checksums and more. The checks run in a sandbox and never touch real accounts. The report is saved for you and can be copied or exported.</p>
    <h3>A few things worth knowing</h3>
    <ul>
      <li><strong>Godot runs on your computer.</strong> This page cannot run GDScript, so the Godot track gives exact editor steps, copy-ready code and a tick list.</li>
      <li><strong>Watch &amp; learn</strong> opens a split pane: the Videos tab starts with videos chosen for this lesson, then full courses; Walkthrough steps through this lesson's code offline (with a button to try each runnable step in the playground); Docs opens official references for this lesson. The Godot track includes the Brackeys beginner tutorial, the Brackeys GDScript tutorial and the Net Ninja crash course.</li>
      <li><strong>Every lesson has a visual model.</strong> A diagram near the top shows the main idea (how a loop repeats, what a dictionary maps, how a signal connects nodes). Each code example has Run, Copy and Try it buttons, and each practice task checks your code.</li>
      <li><strong>Whiteboard.</strong> Every lesson has a sketch board. Draw with a mouse, pen or finger. Change colour or size, erase, undo, clear, and save a PNG. Sketches stay in this browser for that lesson.</li>
      <li><strong>Quick game.</strong> Play Term match inside any lesson. Tap a term, then tap its meaning. Your best time is saved. The Arcade has more games, and each answer explains itself.</li>
      <li><strong>Everything is local.</strong> Progress, notes and snippets live on this PC, in your own account. Export a backup from Progress or Settings if it matters to you.</li>
      <li><strong>Your account is a local account.</strong> It protects this app on this PC. It is not a cloud login and it does not encrypt the disk. The owner can back up the account vault from Admin → Backups.</li>
      <li><strong>Strict mode is optional.</strong> Turn it on in Settings if you want the check question answered before a lesson can be marked complete.</li>
      <li><strong>Compact sidebar.</strong> Click the arrow on the sidebar edge, or press <kbd>Ctrl</kbd>+<kbd>B</kbd>, to shrink the sidebar to icons only. Click it again to show the labels. The app remembers your choice.</li>
      <li><strong>Images and video.</strong> Godot art comes from the official Godot press kit and docs (CC BY 3.0 / 4.0). Video thumbnails load from YouTube. Python is a trademark of the Python Software Foundation. No video in this app is AI-generated.</li>
    </ul>
    <h3>Search</h3>
    <p>Press <kbd>/</kbd> or <kbd>Ctrl</kbd>+<kbd>K</kbd> on any page. Search covers Python lessons, Godot steps, revision assignments, the glossary and every page. Use the filter chips to narrow the results, matching words are highlighted, and <kbd>↑</kbd> <kbd>↓</kbd> with <kbd>Enter</kbd> opens a result. Search runs on this PC only.</p>
    <h3>Shortcuts</h3>
    <p><kbd>/</kbd> or <kbd>Ctrl</kbd>+<kbd>K</kbd> search · <kbd>Ctrl</kbd>+<kbd>B</kbd> compact sidebar · <kbd>←</kbd> <kbd>→</kbd> switch tabs on a tab strip · <kbd>Alt</kbd>+<kbd>R</kbd> Refine AI · <kbd>Ctrl</kbd>+<kbd>Enter</kbd> run · <kbd>Tab</kbd> indent · <kbd>Esc</kbd> then <kbd>Tab</kbd> leave an editor · <kbd>?</kbd> help · <kbd>Space</kbd> play the walkthrough · <kbd>1</kbd>–<kbd>4</kbd> answer in the arcade · <kbd>Esc</kbd> leaves a round</p>
    <div class="modal-actions">
      <button class="btn ghost" type="button" data-close-overlay>Close</button>
      <a class="btn primary" href="#/course" data-close-overlay>Open the course ${icon("arrow")}</a>
    </div>`;
  overlay.hidden = false;
  document.body.style.overflow = "hidden";
  if (!s.seenGuide) { s.seenGuide = true; save(); }
  if (helpTrap) helpTrap();
  helpTrap = trap($("#helpModal"));
  overlay.querySelector("[data-close-overlay]")?.focus();
}
function closeHelp(restoreFocus = true) {
  const overlay = $("#helpOverlay");
  if (overlay.hidden) return;
  if (helpTrap) { helpTrap(); helpTrap = null; }
  overlay.hidden = true;
  document.body.style.overflow = "";
  if (restoreFocus) focusOrFallback(helpReturnFocus, $("#helpBtn"));
  helpReturnFocus = null;
}

/* ---------- search ---------- */
const SEARCH_FILTERS = ["All", "Lessons", "Godot track", "Revision", "Glossary", "Pages"];
const SEARCH_ICON = { All: "search", Lessons: "book", "Godot track": "gamepad", Revision: "clipboard", Glossary: "message", Pages: "grid" };
const SEARCH_SUGGESTIONS = ["list", "function", "loop", "file", "godot", "dictionary", "error"];
let searchFilter = "All";
let searchQuery = "";

function buildSearchIndex() {
  if (searchIndex) return searchIndex;
  const entries = [];
  LESSONS.forEach((lesson) => {
    entries.push({
      group: "Lessons",
      kicker: `Lesson ${String(lesson.number).padStart(2, "0")}`,
      title: lesson.title,
      sub: `Module ${lesson.m} · ${lesson.minutes} min · ${lesson.blurb}`,
      href: `#/lesson/${lesson.id}`,
      icon: "book",
      text: `lesson ${lesson.number} l${lesson.number} ${lesson.title} ${lesson.blurb} ${lesson.outcome} ${lesson.objectives.join(" ")} ${lesson.terms.map((term) => `${term.term} ${term.def}`).join(" ")}`.toLowerCase(),
    });
  });
  GODOT_LESSONS.forEach((item) => {
    entries.push({
      group: "Godot track",
      kicker: `Godot ${String(item.number).padStart(2, "0")}`,
      title: item.title,
      sub: `Module ${item.m} · ${item.minutes} min · ${item.blurb}`,
      href: `#/lesson/${item.id}`,
      icon: "gamepad",
      text: `godot g${item.number} lesson ${item.number} ${item.title} ${item.blurb} ${item.outcome} ${item.objectives.join(" ")} ${item.terms.map((term) => `${term.term} ${term.def}`).join(" ")}`.toLowerCase(),
    });
  });
  HOMEWORK.forEach((item) => {
    entries.push({
      group: "Revision",
      kicker: `Assignment H${item.number}`,
      title: item.title,
      sub: `${item.difficulty} · ${item.minutes} min · ${item.brief}`,
      href: `#/revision/${item.id}`,
      icon: "clipboard",
      text: `h${item.number} assignment ${item.number} ${item.title} ${item.brief} ${item.requirements.join(" ")}`.toLowerCase(),
    });
  });
  const seen = new Set();
  const addTerms = (track) => {
    track.forEach((lesson) => {
      const godot = !LESSONS.includes(lesson);
      lesson.terms.forEach((term) => {
        if (seen.has(term.term.toLowerCase())) return;
        seen.add(term.term.toLowerCase());
        entries.push({
          group: "Glossary",
          kicker: `Glossary · ${godot ? "Godot" : "Lesson"} ${String(lesson.number).padStart(2, "0")}`,
          title: term.term,
          sub: term.def,
          href: `#/lesson/${lesson.id}`,
          icon: "message",
          text: `${term.term} ${term.def}`.toLowerCase(),
        });
      });
    });
  };
  addTerms(LESSONS);
  addTerms(GODOT_LESSONS);
  [
    ["Learning", "Search lessons, continue learning, revision due and projects", "#/learn", "graduation"],
    ["Projects", "Build real Python projects with milestones and real checks", "#/projects", "rocket"],
    ["Godot track", "Make a game in Godot 4 and GDScript", "#/godot", "gamepad"],
    ["Playground", "Run any Python, save snippets", "#/playground", "terminal"],
    ["Byte Arcade", "Nine quick games with an explanation after every answer", "#/arcade", "gamepad"],
    ["Revision", "Learning curve, flashcards, weak lessons and assignments", "#/revision", "clipboard"],
    ["Timetable", "Plan your week and focus sessions", "#/timetable", "calendar"],
    ["Progress", "Skills, badges, reviews and backups", "#/progress", "chart"],
    ["Settings", "Glass, eye saver, sizing and data", "#/settings", "settings"],
    ["Help & glossary", "How to use the app and what errors mean", "#/help", "help"],
  ].forEach(([title, sub, href, name]) => {
    entries.push({ group: "Pages", kicker: "Page", title, sub, href, icon: name, text: `${title} ${sub}`.toLowerCase() });
  });
  searchIndex = entries;
  return entries;
}

function searchWords(query) {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function highlightSearch(value, words) {
  const raw = String(value ?? "");
  if (!raw) return "";
  // Single letters would mark almost every character (noisy and hard to read).
  const parts = [...new Set(words.map((word) => String(word ?? "").trim()).filter((word) => word.length >= 2))].sort((a, b) => b.length - a.length);
  if (!parts.length) return esc(raw);
  const pattern = new RegExp(parts.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
  let out = "";
  let last = 0;
  let match;
  // Escape the gaps separately so a match can never split an HTML entity.
  while ((match = pattern.exec(raw))) {
    if (!match[0]) { pattern.lastIndex += 1; continue; }
    out += `${esc(raw.slice(last, match.index))}<mark>${esc(match[0])}</mark>`;
    last = match.index + match[0].length;
  }
  return out + esc(raw.slice(last));
}

function scoreSearchEntry(entry, q, words) {
  const title = entry.title.toLowerCase();
  const kicker = (entry.kicker || "").toLowerCase();
  let score = 0;
  if (title === q) score += 40;
  else if (title.startsWith(q)) score += 22;
  else if (title.includes(q)) score += 10;
  if (kicker.includes(q)) score += 7;
  if (words.length > 1 && words.every((word) => title.includes(word))) score += 9;
  if (words.every((word) => entry.text.includes(word))) score += 5;
  // Lessons and Godot steps win ties, but only when the entry really matches.
  if (score > 0 && (entry.group === "Lessons" || entry.group === "Godot track")) score += 1;
  return score;
}

function searchMatches(query, filter = "All") {
  const entries = buildSearchIndex();
  const q = query.trim().toLowerCase();
  if (!q) {
    const next = nextLesson(LESSONS);
    const suggestions = [
      {
        group: "Jump back in",
        kicker: "Continue",
        title: next ? next.title : "Course complete",
        sub: next ? `Lesson ${next.number} · ${next.minutes} min · pick up where you stopped` : "Revisit any lesson",
        href: next ? `#/lesson/${next.id}` : "#/course",
        icon: "play",
      },
      ...entries.filter((entry) => entry.group === "Pages" && entry.href !== "#/help" && entry.href !== "#/settings"),
    ];
    return suggestions.slice(0, 5);
  }
  const words = searchWords(q);
  const matches = entries
    .map((entry) => ({ entry, score: scoreSearchEntry(entry, q, words) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.title.length - b.entry.title.length || a.entry.title.localeCompare(b.entry.title))
    .map((row) => row.entry);
  return filter === "All" ? matches : matches.filter((entry) => entry.group === filter);
}

function drawSearch(query = searchQuery) {
  searchQuery = query;
  const raw = query.trim();
  const words = searchWords(raw);
  const clear = $("#searchClear");
  const filters = $("#searchFilters");
  const summary = $("#searchSummary");
  const root = $("#searchResults");
  if (clear) clear.hidden = !raw;
  if (!raw) searchFilter = "All";

  const all = searchMatches(raw, "All");
  const counts = { All: all.length };
  SEARCH_FILTERS.slice(1).forEach((name) => { counts[name] = 0; });
  all.forEach((entry) => { if (entry.group in counts) counts[entry.group] += 1; });
  filters.hidden = !raw;
  if (raw) {
    filters.innerHTML = SEARCH_FILTERS.map((name) => `<button class="sf-chip${searchFilter === name ? " is-on" : ""}" type="button" data-filter="${name}" aria-pressed="${searchFilter === name}">${icon(SEARCH_ICON[name] || "search")}<span>${esc(name)}</span><em>${counts[name] || 0}</em></button>`).join("");
  }

  const matched = raw && searchFilter !== "All" ? all.filter((entry) => entry.group === searchFilter) : all;
  // Keep each section together (first appearance sets the order) and relevance order inside it.
  const sectionOrder = [];
  const bySection = new Map();
  for (const entry of matched) {
    if (!bySection.has(entry.group)) { bySection.set(entry.group, []); sectionOrder.push(entry.group); }
    bySection.get(entry.group).push(entry);
  }
  const results = sectionOrder.flatMap((group) => bySection.get(group));
  searchResults = results.slice(0, 40);
  searchActive = 0;

  if (!raw) {
    summary.innerHTML = `<span class="ss-main">Quick links</span><span class="ss-note">Type to search ${LESSONS.length} Python lessons, ${GODOT_LESSONS.length} Godot steps, revision and the glossary.</span>`;
  } else {
    const total = results.length;
    summary.innerHTML = `<span class="ss-main"><b>${total}</b> ${total === 1 ? "result" : "results"} for “${esc(raw)}”${searchFilter === "All" ? "" : ` in ${esc(searchFilter)}`}</span>${total > searchResults.length ? `<span class="ss-note">Showing the top ${searchResults.length} — type more to narrow it down.</span>` : ""}`;
  }

  if (!searchResults.length) {
    root.innerHTML = `<div class="search-empty">
      <span class="se-ico">${icon("search")}</span>
      <b>No match for “${esc(raw)}”${searchFilter === "All" ? "" : ` in ${esc(searchFilter)}`}</b>
      <p>Check the spelling or try a shorter word.${searchFilter === "All" ? "" : " Your filter hides the other sections."}</p>
      <div class="se-chips">${SEARCH_SUGGESTIONS.map((word) => `<button class="se-chip" type="button" data-suggest="${word}">${esc(word)}</button>`).join("")}</div>
      ${searchFilter === "All" ? "" : `<button class="se-all" type="button" data-filter="All">${icon("refresh")} Search all sections</button>`}
    </div>`;
    return;
  }

  let lastGroup = "";
  let html = searchResults.map((result, index) => {
    const heading = result.group !== lastGroup
      ? `<div class="sr-group"><span>${esc(result.group)}</span><i>${result.group === "Jump back in" || result.group === "Pages" ? "" : counts[result.group] || ""}</i></div>`
      : "";
    lastGroup = result.group;
    const kicker = raw ? (result.kicker || result.group) : (result.group === "Jump back in" ? "Continue" : "");
    return `${heading}<a class="sr-item ${index === 0 ? "active" : ""}" href="${result.href}" data-result="${index}">
      <span class="sr-ico">${icon(result.icon)}</span>
      <span class="sr-copy">${kicker ? `<small>${highlightSearch(kicker, words)}</small>` : ""}<b>${highlightSearch(result.title, words)}</b><em>${highlightSearch(result.sub || "", words)}</em></span>
      <span class="sr-go">Open ${icon("arrow")}</span>
    </a>`;
  }).join("");
  if (!raw) {
    html += `<div class="sr-try"><span>Try a search</span><div>${SEARCH_SUGGESTIONS.map((word) => `<button type="button" data-suggest="${word}">${esc(word)}</button>`).join("")}</div></div>`;
  }
  root.innerHTML = html;
  root.querySelectorAll("[data-result]").forEach((link) => {
    link.addEventListener("click", () => closeSearch(false));
    link.addEventListener("mouseenter", () => setSearchActive(Number(link.dataset.result)));
  });
}

function setSearchActive(index) {
  if (!searchResults.length) return;
  searchActive = (index + searchResults.length) % searchResults.length;
  $$("#searchResults [data-result]").forEach((link) => {
    const active = Number(link.dataset.result) === searchActive;
    link.classList.toggle("active", active);
    if (active) link.scrollIntoView({ block: "nearest" });
  });
}

function openSearch(prefill = "") {
  // Never stack search under another modal; a confirm dialog owns the screen until answered.
  if ($("#modalRoot .overlay")) return;
  if (!$("#helpOverlay").hidden) closeHelp(false);
  if (document.body.classList.contains("refine-open")) {
    try { closeRefine(); } catch { /* refine panel already closed */ }
  }
  const overlay = $("#searchOverlay");
  // Pressing the shortcut again should focus the existing search, not wipe what is typed.
  if (!overlay.hidden) {
    window.setTimeout(() => $("#searchInput").focus(), 0);
    return;
  }
  const active = document.activeElement;
  searchReturnFocus = isVisibleFocus(active) && active !== document.body ? active : $("#searchBtn");
  overlay.hidden = false;
  document.body.style.overflow = "hidden";
  if (searchTrap) searchTrap();
  searchTrap = trap(overlay);
  const input = $("#searchInput");
  input.value = prefill;
  searchFilter = "All";
  drawSearch(prefill);
  window.setTimeout(() => input.focus(), 30);
}

function closeSearch(restoreFocus = true) {
  const overlay = $("#searchOverlay");
  if (overlay.hidden) return;
  if (searchTrap) { searchTrap(); searchTrap = null; }
  overlay.hidden = true;
  document.body.style.overflow = "";
  if (restoreFocus) focusOrFallback(searchReturnFocus, $("#searchBtn"));
  searchReturnFocus = null;
}

/* ---------- sidebar collapse ---------- */
const SB_KEY = "code-companion.sidebarCompact";
const NARROW_MQ = "(max-width: 1024px)";

function sidebarCompact() {
  return Boolean($("#app")?.classList.contains("sb-compact"));
}

function applySidebar(compact, { persist = true } = {}) {
  const app = $("#app");
  const btn = $("#sidebarToggle");
  if (!app) return;
  app.classList.toggle("sb-compact", compact);
  hideSidebarTip();
  if (btn) {
    const label = compact ? "Expand sidebar" : "Collapse sidebar";
    btn.setAttribute("aria-expanded", String(!compact));
    btn.setAttribute("aria-label", label);
    btn.title = `${label} (Ctrl+B)`;
  }
  $$("#sidebar .nav-link").forEach((link) => {
    if (compact) {
      const text = link.querySelector("span:not(.nav-ico)")?.textContent?.trim() || "";
      if (text) link.dataset.tip = text;
      link.setAttribute("aria-label", text);
      link.removeAttribute("title");
    } else {
      link.removeAttribute("aria-label");
    }
  });
  const refine = $("#refineSideBtn");
  if (refine) {
    if (compact) refine.dataset.tip = "Refine AI 6 — local-first AI studio";
    else refine.dataset.tip = "Refine AI";
    refine.removeAttribute("title");
  }
  const levelCard = $(".level-card");
  if (levelCard) {
    if (compact) {
      const lvl = levelInfo();
      levelCard.dataset.tip = `Level ${lvl.level} · ${lvl.rank} · ${currentStreak()} day streak`;
    } else {
      levelCard.dataset.tip = "Level and streak";
    }
    levelCard.removeAttribute("title");
  }
  const avatar = $("#avatarBtn");
  if (avatar) {
    avatar.dataset.tip = compact ? (avatar.getAttribute("aria-label") || "Account") : "Account";
    avatar.removeAttribute("title");
  }
  if (persist) {
    try { localStorage.setItem(SB_KEY, compact ? "1" : "0"); } catch { /* storage can be blocked */ }
  }
}

function toggleSidebar(compact = !sidebarCompact()) {
  applySidebar(compact);
  tone(compact ? "close" : "open");
}

/* ---------- sidebar tooltips (collapsed rail) ---------- */
let sbTipEl = null;
let sbTipTarget = null;
function hideSidebarTip() {
  if (sbTipTarget) sbTipTarget.removeAttribute("aria-describedby");
  sbTipTarget = null;
  if (sbTipEl) sbTipEl.classList.remove("on");
}
function initSidebarTips() {
  const side = $("#sidebar");
  if (!side) return;
  const wide = window.matchMedia("(min-width: 1025px)");
  const hide = hideSidebarTip;
  const show = (target) => {
    const label = target?.dataset?.tip;
    if (!label || !sidebarCompact() || !wide.matches) { hide(); return; }
    if (!sbTipEl) {
      sbTipEl = document.createElement("div");
      sbTipEl.id = "sbTip";
      sbTipEl.className = "sb-tip";
      sbTipEl.setAttribute("role", "tooltip");
      document.body.appendChild(sbTipEl);
    }
    const tip = sbTipEl;
    if (sbTipTarget !== target) {
      if (sbTipTarget) sbTipTarget.removeAttribute("aria-describedby");
      sbTipTarget = target;
      sbTipTarget.setAttribute("aria-describedby", "sbTip");
      tip.textContent = label;
    }
    const rect = target.getBoundingClientRect();
    tip.classList.add("on");
    const width = tip.offsetWidth;
    const top = Math.min(window.innerHeight - 16, Math.max(16, rect.top + rect.height / 2));
    const left = Math.min(window.innerWidth - width - 10, rect.right + 12);
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  };
  side.addEventListener("pointerover", (event) => {
    const target = event.target.closest?.("[data-tip]");
    if (target && side.contains(target)) show(target);
  });
  side.addEventListener("pointerout", (event) => {
    const target = event.target.closest?.("[data-tip]");
    if (target && !target.contains(event.relatedTarget)) hide();
  });
  side.addEventListener("focusin", (event) => {
    const target = event.target.closest?.("[data-tip]");
    if (target) show(target);
  });
  side.addEventListener("focusout", hide);
  window.addEventListener("scroll", hide, true);
  window.addEventListener("resize", hide);
}

/* ---------- wire up ---------- */
/* ---------- tab strips: sliding indicator, arrow keys, soft pop ---------- */
const TAB_STRIP_SELECTOR = ".refine-tabs, .vtabs, .admin-tabs, .studio-tabs";
const TAB_MOTION_MS = 300;
const tabLastPos = new Map();
const tabSized = new Map(); // strip -> elements watched for size changes
let tabResizeObserver = null;
let tabSyncQueued = false;
let tabSyncing = false;

function watchTabSizes(list) {
  if (typeof ResizeObserver !== "function") return;
  if (!tabResizeObserver) tabResizeObserver = new ResizeObserver(queueTabSync);
  let kept = tabSized.get(list);
  if (!kept) { kept = new Set([list]); tabSized.set(list, kept); tabResizeObserver.observe(list); }
  const wanted = new Set(list.querySelectorAll('[role="tab"]'));
  // Strips that re-render (lesson watch modes) replace their buttons: stop watching removed ones.
  for (const el of kept) {
    if (el === list || wanted.has(el)) continue;
    tabResizeObserver.unobserve(el);
    kept.delete(el);
  }
  for (const el of wanted) {
    if (kept.has(el)) continue;
    tabResizeObserver.observe(el);
    kept.add(el);
  }
}

function pruneTabSizes() {
  for (const [strip, kept] of tabSized) {
    if (strip.isConnected) continue;
    kept.forEach((el) => tabResizeObserver.unobserve(el));
    tabSized.delete(strip);
  }
}

function tabStripKey(list) {
  if (list.classList.contains("refine-tabs")) return "refine";
  if (list.classList.contains("vtabs")) return "vtabs";
  if (list.classList.contains("admin-tabs")) return "admin";
  return "studio";
}

function syncTabStrips() {
  if (tabSyncing) return;
  tabSyncing = true;
  if (tabResizeObserver) pruneTabSizes();
  const reduce = document.documentElement.dataset.motion === "off"
    || (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  $$(TAB_STRIP_SELECTOR).forEach((list) => {
    watchTabSizes(list);
    const active = list.querySelector('[role="tab"][aria-selected="true"]');
    let ind = Array.from(list.children).find((el) => el.classList?.contains("tab-indicator"));
    if (!ind) {
      ind = document.createElement("span");
      ind.className = "tab-indicator";
      ind.setAttribute("aria-hidden", "true");
      if (list.classList.contains("admin-tabs")) list.insertBefore(ind, list.querySelector('[role="tab"]'));
      else list.insertBefore(ind, list.firstChild);
    }
    if (!active || list.offsetParent === null) { ind.style.opacity = "0"; return; }
    const x = active.offsetLeft, y = active.offsetTop, w = active.offsetWidth, h = active.offsetHeight;
    if (!w) { ind.style.opacity = "0"; return; }
    const key = tabStripKey(list);
    const prev = tabLastPos.get(key);
    const fresh = !ind.dataset.ready;
    ind.dataset.ready = "1";
    ind.style.opacity = "1";
    ind.style.width = `${w}px`;
    ind.style.height = `${h}px`;
    ind.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    if (!reduce && fresh && prev && (prev.x !== x || prev.y !== y || prev.w !== w || prev.h !== h) && typeof ind.animate === "function") {
      try {
        ind.animate(
          [
            { transform: `translate3d(${prev.x}px, ${prev.y}px, 0)`, width: `${prev.w}px`, height: `${prev.h}px` },
            { transform: `translate3d(${x}px, ${y}px, 0)`, width: `${w}px`, height: `${h}px` },
          ],
          { duration: TAB_MOTION_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        );
      } catch { /* older engines just place it */ }
    }
    tabLastPos.set(key, { x, y, w, h });
  });
  tabSyncing = false;
}

function queueTabSync() {
  if (tabSyncQueued) return;
  tabSyncQueued = true;
  window.requestAnimationFrame(() => { tabSyncQueued = false; syncTabStrips(); });
}

function installTabStrips() {
  if (installTabStrips.done) return;
  installTabStrips.done = true;
  const inStrip = (node) => node?.nodeType === 1
    && (node.matches?.(TAB_STRIP_SELECTOR) || !!node.closest?.(TAB_STRIP_SELECTOR));
  const hasStrip = (node) => node?.nodeType === 1
    && (node.matches?.(TAB_STRIP_SELECTOR) || !!node.querySelector?.(TAB_STRIP_SELECTOR));
  new MutationObserver((records) => {
    if (tabSyncing) return;
    for (const record of records) {
      if (record.type === "attributes") {
        if (record.target.closest?.(TAB_STRIP_SELECTOR) && !record.target.classList?.contains("tab-indicator")) { queueTabSync(); return; }
        continue;
      }
      for (const node of [...record.addedNodes, ...record.removedNodes]) {
        if (node.nodeType !== 1 || node.classList?.contains("tab-indicator")) continue;
        if (inStrip(node) || hasStrip(node)) { queueTabSync(); return; }
      }
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "aria-selected"] });
  window.addEventListener("resize", queueTabSync, { passive: true });
  document.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    const list = event.target?.closest?.(TAB_STRIP_SELECTOR);
    if (!list || list.classList.contains("refine-tabs")) return; // refine.js switches its own tabs
    const buttons = Array.from(list.querySelectorAll('[role="tab"]')).filter((b) => !b.disabled && b.getAttribute("aria-disabled") !== "true");
    const here = event.target.closest('[role="tab"]');
    const index = buttons.indexOf(here);
    if (index < 0 || buttons.length < 2) return;
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % buttons.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + buttons.length) % buttons.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = buttons.length - 1;
    event.preventDefault();
    const target = buttons[next];
    if (target === here) return;
    tone("tab");
    const marker = target.dataset.mode ? `[data-mode="${target.dataset.mode}"]`
      : target.dataset.adminTab ? `[data-admin-tab="${target.dataset.adminTab}"]`
        : target.dataset.pane ? `[data-pane="${target.dataset.pane}"]` : "";
    target.click();
    // Some strips re-render on switch (lesson watch modes). Keep focus on the matching new tab.
    window.requestAnimationFrame(() => {
      const again = marker
        ? $(TAB_STRIP_SELECTOR.split(", ").map((sel) => `${sel} ${marker}`).join(", "))
        : target;
      if (again && again.isConnected) {
        again.focus({ preventScroll: true });
        if (typeof again.scrollIntoView === "function") again.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      queueTabSync();
    });
  });
  document.addEventListener("click", (event) => {
    if (event.target?.closest?.(TAB_STRIP_SELECTOR)) queueTabSync();
  }, true);
  queueTabSync();
}

function init() {
  installTabStrips();
  ensurePlan(s.timetable.track === "godot" ? GODOT_LESSONS : LESSONS, s.timetable.track);
  applyAppearance(s.settings);
  refreshChrome();

  // Launch system check: runs while the loading screen is visible, before the app opens.
  const startup = runStartupChecks().catch((error) => { console.warn("Startup check skipped:", error); return null; });
  const minShow = new Promise((done) => window.setTimeout(done, 480));
  Promise.all([startup, minShow]).finally(() => { bootChecksReady = true; maybeFinishBoot(); });
  // A slow check must never keep the reload screen trapped.
  window.setTimeout(() => { bootChecksReady = true; maybeFinishBoot(); }, 5000);

  const clock = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  subscribeFocus(() => {
    const chip = $("#focusChip");
    if (!chip) return;
    const now = focusState();
    const active = now.running || (now.remaining > 0 && now.remaining < now.total);
    chip.hidden = !active;
    chip.classList.toggle("paused", !now.running);
    $("#focusChipTime").textContent = clock(now.remaining);
    chip.setAttribute("aria-label", `Focus session ${now.running ? "running" : "paused"} — ${clock(now.remaining)} left. Open the timetable.`);
  });

  const openRefinePanel = (options = {}) => {
    closeSearch(false);
    closeHelp(false);
    closeSidebar();
    openRefine(options);
  };
  $("#refineBtn").addEventListener("click", () => openRefinePanel());
  $("#refineSideBtn").addEventListener("click", () => openRefinePanel());

  const overlay = $("#searchOverlay");
  $("#searchBtn").addEventListener("click", () => openSearch());
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) { closeSearch(); return; }
    const filterBtn = event.target.closest("[data-filter]");
    if (filterBtn) {
      searchFilter = filterBtn.dataset.filter;
      drawSearch(searchQuery);
      $("#searchInput").focus();
      return;
    }
    const suggest = event.target.closest("[data-suggest]");
    if (suggest) {
      const box = $("#searchInput");
      box.value = suggest.dataset.suggest;
      searchFilter = "All";
      drawSearch(box.value);
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    }
  });
  $("#searchClear").addEventListener("click", () => {
    const box = $("#searchInput");
    box.value = "";
    searchFilter = "All";
    drawSearch("");
    box.focus();
  });
  $("#searchInput").addEventListener("input", (event) => {
    if (event.target.value !== searchQuery) searchFilter = "All";
    drawSearch(event.target.value);
  });
  $("#searchInput").addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.preventDefault(); closeSearch(); return; }
    if (event.key === "ArrowDown") { event.preventDefault(); setSearchActive(searchActive + 1); }
    if (event.key === "ArrowUp") { event.preventDefault(); setSearchActive(searchActive - 1); }
    if (event.key === "Enter") {
      event.preventDefault();
      const result = searchResults[searchActive];
      if (result) {
        closeSearch(false);
        window.location.hash = result.href.replace(/^#/, "");
      }
    }
  });

  $("#helpBtn").addEventListener("click", openHelp);
  $("#helpOverlay").addEventListener("click", (event) => {
    if (event.target === $("#helpOverlay")) closeHelp();
    if (event.target.closest("[data-close-overlay]")) closeHelp();
  });
  $("#helpModal").addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeHelp();
  });

  $("#eyeBtn").addEventListener("click", () => {
    const active = isEyeActive(s.settings);
    if (active) {
      s.settings.eyeSaver = false;
      if (s.settings.eyeSchedule?.enabled) {
        s.settings.eyeSchedule.enabled = false;
        toast("Eye saver and its schedule turned off", { kind: "warn" });
      } else {
        toast("Eye saver off", { kind: "" });
      }
    } else {
      s.settings.eyeSaver = true;
      toast("Eye saver on — adjust warmth in Settings", { kind: "good" });
    }
    saveSettings();
    refreshChrome();
  });

  $("#menuBtn").addEventListener("click", () => {
    if ($("#sidebar").classList.contains("open")) closeSidebar();
    else openSidebar();
  });
  $("#scrim").addEventListener("click", closeSidebar);
  $("#avatarBtn").addEventListener("click", () => openAccountModal());

  let savedCompact = false;
  try { savedCompact = localStorage.getItem(SB_KEY) === "1"; } catch { /* storage can be blocked */ }
  applySidebar(savedCompact, { persist: false });
  initSidebarTips();
  $("#sidebarToggle").addEventListener("click", () => toggleSidebar());

  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openSearch();
      return;
    }
    if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "b" && appUnlocked) {
      event.preventDefault();
      if (!window.matchMedia(NARROW_MQ).matches) toggleSidebar();
      return;
    }
    const tag = document.activeElement?.tagName;
    const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement?.isContentEditable;
    if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      openSearch();
    }
    if (event.altKey && event.key.toLowerCase() === "r" && !typing) {
      event.preventDefault();
      openRefinePanel();
    }
    if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "l" && !typing && appUnlocked) {
      event.preventDefault();
      lockApp("locked");
      return;
    }
    // Owner shortcut: Fn+5 sends F5 on most laptops. Only intercept it for the owner.
    if (isOwner() && ((event.key === "F5" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey)
      || (event.ctrlKey && event.shiftKey && !event.altKey && event.key.toLowerCase() === "a")
      || (event.altKey && event.shiftKey && (event.code === "Digit5" || event.key === "5" || event.key === "%")))) {
      event.preventDefault();
      if (window.location.hash !== "#/admin") window.location.hash = "#/admin";
      return;
    }
    if (event.key === "Escape") {
      closeSearch();
      closeHelp();
      closeSidebar();
    }
    if (event.key === "?" && !typing) {
      event.preventDefault();
      openHelp();
    }
  });

  document.addEventListener("state:saved", refreshChrome);
  document.addEventListener("state:error", () => toast("Could not save to this browser — storage may be full.", { kind: "bad" }));

  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (s.settings.theme === "system") applyAppearance(s.settings);
  });

  window.setInterval(() => {
    if (s.settings.eyeSchedule?.enabled) applyAppearance(s.settings);
  }, 30000);

  window.addEventListener("scroll", syncTopbarState, { passive: true });
  syncTopbarState();
  window.addEventListener("hashchange", renderRoute);
  onAuthChange(() => {
    if (!appUnlocked) return;
    // The account display name is the one name the app uses; keep the saved profile in step.
    const accountName = getSession()?.user?.displayName;
    if (accountName && s.profile.name !== accountName) { s.profile.name = accountName; save(); }
    refreshAccountChrome();
    if (window.location.hash.startsWith("#/admin")) renderRoute();
    else refreshChrome();
  });
  if (!window.location.hash) window.history.replaceState(null, "", "#/home");
  initTitlebar();
  bootToGate();
}

// Catch boot failures that happen before a route owns the screen.
window.addEventListener("error", (event) => {
  if (!event?.error) return;
  console.error("Code Companion runtime error:", event.error);
});
window.addEventListener("unhandledrejection", (event) => {
  console.error("Code Companion promise error:", event.reason);
  if (document.getElementById("view")?.innerHTML.trim()) {
    toast("Something unexpected happened. Your saved progress is safe.", { kind: "warn" });
  }
});

try {
  init();
} catch (error) {
  fatal(error);
}

