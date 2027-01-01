import {
  ARCADE_MODES, ARCADE_MODE_BY_ID, ARCADE_TOPICS, poolFor, poolSize, topicLabel,
} from "../data/arcade.js";
import { arcadeRecord, recordArcade } from "../state.js";
import {
  celebrate, dayKey, esc, highlight, icon, md, toast,
} from "../util.js";
import {
  DIFFICULTIES, activityInfo, searchActivities, scoreAttempt, paceLabel,
  normalizeRecords, recordAttempt, progressSummary, suggestPractice,
} from "../learning/arcade-helpers.js";

const TOPIC_KEY = "python-studio.arcade.topic";
const RECORDS_KEY = "code-companion.arcade.v1";

function profileId() {
  try {
    const raw = localStorage.getItem("code-companion.lastAccount") || "";
    const clean = raw.replace(/[^a-zA-Z0-9_.-]/g, "");
    return clean || "local";
  } catch (err) {
    return "local";
  }
}

function readRecordsStore() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECORDS_KEY) || "null");
    if (!raw || typeof raw !== "object" || !raw.profiles || typeof raw.profiles !== "object") return {};
    const mine = raw.profiles[profileId()];
    return normalizeRecords(mine && mine.records);
  } catch (err) {
    return {};
  }
}

function writeRecords(records) {
  try {
    let store = { version: 1, profiles: {} };
    const raw = JSON.parse(localStorage.getItem(RECORDS_KEY) || "null");
    if (raw && typeof raw === "object" && raw.profiles && typeof raw.profiles === "object") {
      store = { version: 1, profiles: { ...raw.profiles } };
    }
    store.profiles[profileId()] = { records };
    localStorage.setItem(RECORDS_KEY, JSON.stringify(store));
  } catch (err) {
    /* storage off: records still work for this session */
  }
}
const POP_SECONDS = 90;
const POP_LIVES = 3;

const MIXED_MODE = {
  id: "mixed",
  title: "Mixed round",
  kind: "choice",
  how: "Read the code, then choose. Enter moves on.",
};

function modeFor(id) {
  if (id === "mixed") return MIXED_MODE;
  return ARCADE_MODE_BY_ID.get(id);
}

let chosenTopic = readSaved(TOPIC_KEY) || "all";
let cleanupKeys = null;

function calmMode() {
  if (document.documentElement.dataset.motion === "off") return true;
  return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function readSaved(key) {
  try { return localStorage.getItem(key) || ""; } catch (err) { return ""; }
}
function save(key, value) {
  try { localStorage.setItem(key, value); } catch (err) { /* private mode is fine */ }
}

function shuffled(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Shuffle a choice question's options so the right one is not always first. */
export function shuffleChoices(item) {
  if (typeof item.mode !== "string" || !Array.isArray(item.options) || typeof item.answer !== "number") return item;
  const order = shuffled(item.options.map((_, index) => index));
  return { ...item, options: order.map((index) => item.options[index]), answer: order.indexOf(item.answer) };
}

/** Keep the 1–4 key badges in step with the bubbles still in play. */
export function renumberPopKeys(bubbles) {
  let n = 0;
  Array.from(bubbles).forEach((bubble) => {
    if (bubble.disabled) {
      delete bubble.dataset.key;
      return;
    }
    n += 1;
    bubble.dataset.key = String(n);
  });
}

function clockText(seconds) {
  const safe = Math.max(0, Math.round(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

function missesLabel(count) {
  return `${count} ${count === 1 ? "miss" : "misses"}`;
}

function unitFor(modeId, count = 0) {
  const one = count === 1;
  if (modeId === "match" || modeId === "memory") return one ? "pair" : "pairs";
  if (modeId === "spot") return one ? "bug" : "bugs";
  if (modeId === "type") return one ? "code" : "codes";
  if (modeId === "order") return one ? "sequence" : "sequences";
  if (modeId === "pop") return one ? "bubble" : "bubbles";
  return one ? "question" : "questions";
}

function roundSize(modeId) {
  if (modeId === "pop") return 8;
  if (modeId === "match") return 6;
  if (modeId === "memory") return 3;
  if (modeId === "order") return 4;
  if (modeId === "mixed") return 8;
  return 6;
}

function isReady(modeId, topic) {
  if (modeId === "mixed") return ["output", "bug", "term"].some((id) => poolSize(id, topic) > 0);
  return poolSize(modeId, topic) > 0;
}

export function buildRound(modeId, topic) {
  let picks;
  if (modeId === "mixed") {
    const pools = ["output", "bug", "term"].map((id) => shuffled(poolFor(id, topic)));
    picks = [];
    // Two from each game first, then fill up to the round size.
    pools.forEach((pool) => pool.slice(0, 2).forEach((item) => picks.push(item)));
    const rest = shuffled(pools.flat()).filter((item) => !picks.includes(item));
    picks = shuffled(picks.concat(rest).slice(0, roundSize("mixed")));
  } else {
    picks = shuffled(poolFor(modeId, topic)).slice(0, roundSize(modeId));
  }
  return picks.map(shuffleChoices);
}

export function render(root) {
  root.dataset.page = "arcade";
  let query = "";
  let difficulty = "all";
  let records = readRecordsStore();
  let round = null;
  let points = 0;
  let total = 1;
  let streak = 0;
  let bestStreak = 0;
  let misses = [];
  let answered = false;
  let clock = null;
  let clockStart = 0;
  let countdownClock = false;
  let ticker = null;
  let version = 0;
  let finished = false;
  let disposed = false;

  root.innerHTML = `
    <div class="cl27 arena27 arc28">
    <div class="page-head arena-head">
      <div>
        <div class="eyebrow">Play &amp; learn</div>
        <h1>Byte <em>Arcade</em></h1>
        <p class="page-sub">Nine quick games for Python and GDScript. Search by skill or topic, then play — every answer explains itself.</p>
      </div>
      <div class="page-actions">
        <span class="pill accent" id="arcadeXpPill">${xpPillMarkup()}</span>
        <button class="btn primary sm" id="surprise" type="button">${icon("play")} Surprise me</button>
      </div>
    </div>

    <section class="arena-bar" id="arenaBar">${barMarkup()}</section>
    <div id="arcadeStage" class="arena-stage"></div>
    </div>
  `;

  const stage = root.querySelector("#arcadeStage");

  function statsMarkup() {
    const record = arcadeRecord();
    const summary = progressSummary(records);
    const best = Math.max(record.best || 0, summary.bestScore);
    const rounds = Math.max(record.plays || 0, summary.rounds);
    const rewarded = record.lastRewardDay === dayKey();
    return `
      <span class="ab-cell"><span class="ab-label">${icon("trophy")} Best</span><b>${best}<small>%</small></b></span>
      <span class="ab-cell"><span class="ab-label">${icon("gamepad")} Rounds</span><b>${rounds}</b></span>
      <span class="ab-cell"><span class="ab-label">${icon("bolt")} Today</span><b class="ab-text">${rewarded ? "Practice" : "10 XP ready"}</b></span>`;
  }

  function barMarkup() {
    return `${statsMarkup()}
      <span class="ab-quote">${icon("sparkle")} Every answer explains itself. No score is final.</span>`;
  }

  function xpPillMarkup() {
    const rewarded = arcadeRecord().lastRewardDay === dayKey();
    return `${icon("bolt")} ${rewarded ? "Practice mode · no XP left today" : "Up to 10 XP today"}`;
  }

  function clearRound() {
    version += 1;
    if (ticker) {
      window.clearInterval(ticker);
      ticker = null;
    }
  }

  function clearKeys() {
    if (cleanupKeys) cleanupKeys();
    cleanupKeys = null;
  }

  /* ------------------------------------------------------------ lobby */

  function difficultyLabel(id) {
    return DIFFICULTIES.find((item) => item.id === id)?.label || "Any level";
  }

  function cardMarkup(mode, index) {
    const size = poolSize(mode.id, chosenTopic);
    const ready = size > 0;
    const count = Math.min(size, roundSize(mode.id));
    const info = activityInfo(mode.id);
    const rec = records[mode.id];
    const best = rec && rec.plays > 0 ? rec.best : null;
    const level = info.difficulty.charAt(0).toUpperCase() + info.difficulty.slice(1);
    const label = ready
      ? `Play ${mode.title}. ${level}, about ${info.minutes} minutes. ${best == null ? "No score yet." : `Personal best ${best}%.`}`
      : `${mode.title} is not ready for this topic.`;
    return `
        <button class="mode-card ${ready ? "" : "is-off"}" type="button" data-start="${mode.id}" data-difficulty="${info.difficulty}"
          style="--tone:${mode.tone};--tone-soft:${mode.soft};--i:${index}" ${ready ? "" : "disabled"} aria-label="${esc(label)}">
          <span class="mc-top">
            <span class="mc-ico">${icon(mode.icon)}</span>
            <span class="mc-tag">${esc(mode.tag)}</span>
          </span>
          <span class="mc-title">${esc(mode.title)}</span>
          <span class="mc-desc">${esc(mode.desc)}</span>
          <span class="mc-info">
            <span class="mc-diff is-${info.difficulty}">${esc(level)}</span>
            <span class="mc-type">${esc(info.type)}</span>
            <span class="mc-time">${icon("clock")} ${info.minutes} min</span>
          </span>
          <span class="mc-skills">${info.skills.map((skill) => `<span>${esc(skill)}</span>`).join("")}</span>
          <span class="mc-best ${best == null ? "" : "has"}">${best == null ? "No score yet" : `${icon("trophy")} Best ${best}%`}</span>
          <span class="mc-foot">
            <span class="mc-count">${ready ? `${count} ${unitFor(mode.id, count)}` : "Not enough sets"}</span>
            <span class="mc-play">${ready ? "Play" : "Try another"} ${icon("arrow")}</span>
          </span>
        </button>`;
  }

  function recordsMarkup() {
    const summary = progressSummary(records);
    if (summary.rounds === 0) {
      return `
      <section class="arc-records is-empty" aria-label="Your arcade record">
        <span class="arc-rec-title">${icon("trophy")} Your arcade record</span>
        <span class="arc-rec-numbers">No rounds yet. Finish one game to set your first personal best.</span>
      </section>`;
    }
    const suggestion = suggestPractice(records);
    const earned = summary.milestones.filter((item) => item.earned);
    const next = summary.milestones.find((item) => !item.earned);
    const topics = summary.topics.slice(0, 5).map((topic) => (
      `<span class="arc-topic"><b>${esc(topic.label)}</b> ${topic.plays} ${topic.plays === 1 ? "round" : "rounds"} · best ${topic.best}%</span>`
    )).join("");
    return `
      <section class="arc-records" aria-label="Your arcade record">
        <div class="arc-rec-head">
          <span class="arc-rec-title">${icon("trophy")} Your arcade record</span>
          <span class="arc-rec-numbers">${summary.rounds > 0
            ? `<b>${summary.gamesPlayed}</b> of ${ARCADE_MODES.length} games tried · <b>${summary.rounds}</b> ${summary.rounds === 1 ? "round" : "rounds"} · best <b>${summary.bestScore}%</b>`
            : "No rounds yet. Finish one game to set your first personal best."}</span>
        </div>
        ${topics ? `<div class="arc-topic-row">${topics}</div>` : ""}
        ${earned.length || next ? `<div class="arc-milestones">
          ${earned.map((item) => `<span class="arc-ms earned" title="${esc(item.detail)}">${icon("check")} ${esc(item.label)}</span>`).join("")}
          ${next ? `<span class="arc-ms next">${icon("target")} Next milestone: ${esc(next.label)} — ${esc(next.detail)}</span>` : ""}
        </div>` : ""}
        ${suggestion ? `<div class="arc-suggest">
          <span>${icon("bulb")} <b>Suggested next: ${esc(suggestion.title)}</b> — ${esc(suggestion.reason)}</span>
          <button class="btn sm ghost" type="button" data-suggest="${suggestion.gameId}">Start ${icon("arrow")}</button>
        </div>` : ""}
      </section>`;
  }

  function syncFilterControls() {
    const input = stage.querySelector("#arcadeSearch");
    if (input && input.value !== query) input.value = query;
    const clear = stage.querySelector("#arcadeClear");
    if (clear) clear.hidden = !query;
    stage.querySelectorAll(".arc-diff-chip").forEach((button) => {
      const on = button.dataset.difficulty === difficulty;
      button.classList.toggle("on", on);
      button.setAttribute("aria-pressed", String(on));
    });
  }

  function renderGames() {
    const grid = stage.querySelector("#arcadeGames");
    if (!grid) return;
    const filtered = searchActivities(ARCADE_MODES, query, { difficulty });
    const line = stage.querySelector("#arcadeResultLine");
    if (line) {
      const term = query.trim();
      const active = Boolean(term) || difficulty !== "all";
      line.textContent = active
        ? `${filtered.length} of ${ARCADE_MODES.length} games match${term ? ` “${term}”` : ""}${difficulty !== "all" ? ` · ${difficultyLabel(difficulty)}` : ""}.`
        : `${ARCADE_MODES.length} games ready. Search by skill, topic or name.`;
    }
    if (!filtered.length) {
      grid.innerHTML = `
        <div class="arena-empty" role="status">
          <span class="ae-ico">${icon("search")}</span>
          <b>No games match that search.</b>
          <p>Try a game name like “Bug Hunt”, a skill like “debugging”, or clear the search and filters.</p>
          <button class="btn secondary sm" type="button" data-clear-search>${icon("refresh")} Clear search and filters</button>
        </div>`;
      grid.querySelector("[data-clear-search]")?.addEventListener("click", () => clearFilters(true));
      return;
    }
    grid.innerHTML = filtered.map((mode, index) => cardMarkup(mode, index)).join("");
    grid.querySelectorAll("[data-start]").forEach((button) => {
      button.addEventListener("click", () => start(button.dataset.start));
    });
  }

  function clearFilters(focusSearch = false) {
    query = "";
    difficulty = "all";
    syncFilterControls();
    renderGames();
    if (focusSearch) stage.querySelector("#arcadeSearch")?.focus({ preventScroll: true });
  }

  function lobby() {
    clearRound();
    clearKeys();
    round = null;
    root.classList.remove("arcade-playing");
    showSurprise(true);
    const gamesReady = ARCADE_MODES.filter((mode) => isReady(mode.id, chosenTopic)).length;
    const topicName = chosenTopic === "all" ? "every topic" : topicLabel(chosenTopic);
    const mixedReady = isReady("mixed", chosenTopic);
    stage.innerHTML = `
      <section class="arena-topics">
        <div class="arena-label">
          <span class="al-step">1</span>
          <div><b>Pick a topic</b><small>${chosenTopic === "all" ? "Everything below is open." : `Only ${esc(topicLabel(chosenTopic))} games are open.`}</small></div>
        </div>
        <div class="topic-row" role="group" aria-label="Choose a topic">
          ${ARCADE_TOPICS.map((topic) => `
            <button class="topic-chip ${topic.id === chosenTopic ? "on" : ""}" type="button" data-topic="${topic.id}" aria-pressed="${topic.id === chosenTopic}">
              ${icon(topic.icon)} ${esc(topic.label)}
            </button>`).join("")}
        </div>
      </section>

      <section class="arena-topics arc-tools" aria-label="Find a game">
        <div class="arc-search-row">
          <label class="arc-search">
            <span class="sr-only">Search arcade games</span>
            ${icon("search")}
            <input id="arcadeSearch" type="search" autocomplete="off" placeholder="Search games, skills or topics…" value="${esc(query)}" />
          </label>
          <button class="btn ghost sm" id="arcadeClear" type="button" ${query ? "" : "hidden"}>${icon("x")} Clear</button>
        </div>
        <div class="arc-filter-row">
          <div class="arc-diff-row" role="group" aria-label="Filter by difficulty">
            ${DIFFICULTIES.map((item) => `
              <button class="arc-diff-chip ${item.id === difficulty ? "on" : ""}" type="button" data-difficulty="${item.id}" aria-pressed="${item.id === difficulty}">${esc(item.label)}</button>`).join("")}
          </div>
          <span class="arc-result-line" id="arcadeResultLine" aria-live="polite"></span>
        </div>
      </section>

      ${recordsMarkup()}

      <div class="arena-sub">
        <span class="al-step">2</span>
        <div><b>Pick a game</b><small>${gamesReady} of ${ARCADE_MODES.length} games ready for ${esc(topicName)}.</small></div>
        <button class="arena-mix ${mixedReady ? "" : "is-off"}" type="button" data-start="mixed" ${mixedReady ? "" : "disabled"}>
          <span class="amx-ico">${icon("wand")}</span>
          <span><b>Mixed round</b><small>Two from each question game</small></span>
          ${icon("arrow")}
        </button>
      </div>

      <div class="mode-grid" id="arcadeGames"></div>
      <p class="arena-note">${icon("keyboard")} 1–9 picks answers, cards and code lines. In choice rounds, Enter moves on. Esc leaves any round. A round gives XP once a day; replays are always free.</p>
    `;
    stage.querySelectorAll("[data-topic]").forEach((button) => {
      button.addEventListener("click", () => {
        chosenTopic = button.dataset.topic;
        save(TOPIC_KEY, chosenTopic);
        lobby();
      });
    });
    const input = stage.querySelector("#arcadeSearch");
    input?.addEventListener("input", () => {
      query = input.value;
      const clear = stage.querySelector("#arcadeClear");
      if (clear) clear.hidden = !query;
      renderGames();
    });
    input?.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && input.value) {
        event.preventDefault();
        clearFilters(true);
      }
    });
    stage.querySelector("#arcadeClear")?.addEventListener("click", () => clearFilters(true));
    stage.querySelectorAll(".arc-diff-chip").forEach((button) => {
      button.addEventListener("click", () => {
        difficulty = button.dataset.difficulty;
        syncFilterControls();
        renderGames();
      });
    });
    stage.querySelector("[data-suggest]")?.addEventListener("click", (event) => {
      const id = event.currentTarget.dataset.suggest;
      if (!isReady(id, chosenTopic)) {
        chosenTopic = "all";
        save(TOPIC_KEY, chosenTopic);
      }
      start(id);
    });
    stage.querySelector(".arena-mix")?.addEventListener("click", () => start("mixed"));
    syncFilterControls();
    renderGames();
  }

  /* ------------------------------------------------------------ round shell */

  function hudMarkup() {
    return `
      <span class="game-chip" title="Round timer">${icon("clock")} <b id="gameClock">0:00</b></span>
      <span class="game-chip score" title="Points">${icon("bolt")} <b id="gameScore">${points}</b></span>
      <span class="game-chip combo ${streak >= 2 ? "is-hot" : ""}" id="gameCombo" title="Correct in a row">${icon("flame")} <b>${streak}</b></span>`;
  }

  function segments(count, done, current) {
    return `<div class="game-dots" aria-hidden="true">${Array.from({ length: count }, (_, i) => (
      `<i class="${i < done ? "done" : i === current ? "now" : ""}"></i>`
    )).join("")}</div>`;
  }

  function shell({ mode, body, foot = "", progress = "", bodyClass = "" }) {
    return `
      <div class="game-shell" data-kind="${mode.kind}">
        <div class="game-top">
          <button class="game-quit" type="button" data-lobby>${icon("arrow-left")} Arcade</button>
          <div class="game-where">
            <b>${esc(mode.title)}</b>
            <span>·</span>
            <em>${esc(chosenTopic === "all" ? "All topics" : topicLabel(chosenTopic))}</em>
          </div>
          <div class="game-hud">${hudMarkup()}</div>
        </div>
        ${progress || ""}
        <div class="game-body ${bodyClass}" id="gameBody" tabindex="-1">${body}</div>
        ${foot ? `<div class="game-foot">${foot}</div>` : ""}
      </div>`;
  }

  function beginClock(countdown = 0) {
    if (ticker) window.clearInterval(ticker);
    clockStart = Date.now();
    countdownClock = Boolean(countdown);
    clock = countdown;
    updateClock();
    ticker = window.setInterval(() => {
      const elapsed = (Date.now() - clockStart) / 1000;
      if (countdown) {
        clock = Math.max(0, countdown - elapsed);
        updateClock();
        if (clock <= 0) finish("time");
      } else {
        clock = elapsed;
        updateClock();
      }
    }, 250);
  }

  function updateClock() {
    const host = stage.querySelector("#gameClock");
    if (!host) return;
    host.textContent = clockText(clock);
    const low = countdownClock && clock <= 10;
    host.closest(".game-chip")?.classList.toggle("is-low", low);
  }

  function bumpHud() {
    const score = stage.querySelector("#gameScore");
    if (score) score.textContent = String(points);
    const combo = stage.querySelector("#gameCombo");
    if (combo) {
      combo.classList.toggle("is-hot", streak >= 2);
      const b = combo.querySelector("b");
      if (b) b.textContent = String(streak);
    }
  }

  function showPointsFloat(text) {
    const body = stage.querySelector("#gameBody");
    if (!body) return;
    const bit = document.createElement("span");
    bit.className = "points-float";
    bit.textContent = text;
    body.appendChild(bit);
    window.setTimeout(() => bit.remove(), 900);
  }

  function noteMiss(prompt, why) {
    if (misses.length < 6) misses.push({ prompt, why });
  }

  /** Fill the shared feedback box used by every game. */
  function setFeedback(kind, mark, html, extra = "") {
    const feedback = stage.querySelector("#feedback");
    if (!feedback) return;
    feedback.hidden = false;
    feedback.className = ["game-feedback", extra, kind].filter(Boolean).join(" ");
    feedback.innerHTML = `<span class="gf-mark">${icon(mark)}</span><div>${html}</div>`;
  }

  /** Show the foot button that moves on, and focus it. Adds a button when the game has none. */
  function revealNext(label, onNext) {
    let nextButton = stage.querySelector("[data-next]");
    if (!nextButton) {
      nextButton = document.createElement("button");
      nextButton.className = "btn primary sm";
      nextButton.type = "button";
      nextButton.dataset.next = "";
      stage.querySelector(".foot-actions")?.appendChild(nextButton);
    }
    if (onNext) nextButton.addEventListener("click", onNext, { once: true });
    nextButton.hidden = false;
    nextButton.innerHTML = `${label} ${icon("arrow")}`;
    nextButton.focus({ preventScroll: true });
  }

  function showSurprise(show) {
    const surprise = root.querySelector("#surprise");
    if (surprise) surprise.hidden = !show;
  }

  /* ------------------------------------------------------------ start */

  function start(modeId) {
    if (disposed) return;
    const mode = modeFor(modeId);
    if (!mode) return;
    if (!isReady(modeId === "mixed" ? "mixed" : modeId, chosenTopic)) {
      toast("No set is ready for this topic yet. Pick Everything.", { kind: "warn" });
      return;
    }
    clearRound();
    clearKeys();
    finished = false;
    root.classList.add("arcade-playing");
    showSurprise(false);
    const items = buildRound(modeId, chosenTopic);
    if (!items.length) return;
    const actual = mode;
    const paired = actual.kind === "match" || actual.kind === "memory" ? items.map((pair) => ({ ...pair, solved: false })) : items;
    const deck = actual.kind === "memory"
      ? shuffled(paired.flatMap((pair, pairIndex) => [
        { pair: pairIndex, side: "term", text: pair.term, open: false, done: false },
        { pair: pairIndex, side: "def", text: pair.def, open: false, done: false },
      ]))
      : [];
    round = {
      mode: actual,
      items: paired,
      index: 0,
      kind: actual.kind,
      topic: chosenTopic,
      lives: POP_LIVES,
      misses: 0,
      solved: 0,
      picked: null,
      attempts: 0,
      placed: [],
      checked: false,
      orderIndex: 0,
      orderTotal: paired.reduce((sum, set) => sum + (set.lines ? set.lines.length : 0), 0),
      terms: actual.kind === "match" ? shuffled(paired) : [],
      defs: actual.kind === "match" ? shuffled(paired) : [],
      bank: actual.kind === "order" ? shuffled(paired[0].lines) : [],
      deck,
      open: [],
      moves: 0,
      locked: false,
      finishing: false,
      spotAttempts: 0,
      spotMissed: false,
      correctUnits: 0,
      wrong: 0,
      assists: 0,
    };
    points = 0;
    streak = 0;
    bestStreak = 0;
    misses = [];
    answered = false;
    total = actual.kind === "match" || actual.kind === "memory"
      ? paired.length * 10
      : actual.kind === "order" ? round.orderTotal
        : actual.kind === "spot" ? paired.length * 2
          : paired.length;
    paint();
    cleanupKeys = listenKeys();
    if (actual.kind === "pop") {
      beginClock(POP_SECONDS);
      spawnPop();
    } else {
      beginClock(0);
    }
  }

  function paint() {
    if (!round) return;
    if (round.kind === "choice") paintChoice();
    else if (round.kind === "pop") paintPopQuestion();
    else if (round.kind === "match") paintMatch();
    else if (round.kind === "type") paintType();
    else if (round.kind === "order") paintOrder();
    else if (round.kind === "memory") paintMemory();
    else if (round.kind === "spot") paintSpot();
  }

  /* ------------------------------------------------------------ keyboard */

  function listenKeys() {
    const onKey = (event) => {
      if (!round || event.ctrlKey || event.metaKey || event.altKey) return;
      const tag = event.target?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (event.key === "Escape") {
        event.preventDefault();
        lobby();
        return;
      }
      if (typing) return;
      const control = tag === "BUTTON" || tag === "A" || tag === "SUMMARY" || event.target?.isContentEditable === true;
      if (round.kind === "choice") {
        if (!answered && /^[1-9]$/.test(event.key)) {
          const choice = Number(event.key) - 1;
          const question = round.items[round.index];
          if (choice < question.options.length) {
            event.preventDefault();
            choose(choice);
          }
        } else if (answered && !control && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          next();
        }
      } else if (round.kind === "order" && event.key === "Enter" && !control) {
        event.preventDefault();
        if (round.checked) nextOrder();
        else checkOrder();
      } else if (round.kind === "pop" && /^[1-9]$/.test(event.key)) {
        const field = stage.querySelector("#popField");
        const bubble = stage.querySelector(`.pop-bubble[data-key="${event.key}"]`);
        if (field && !field.classList.contains("locked") && bubble && !bubble.disabled) {
          event.preventDefault();
          bubble.click();
        }
      } else if (round.kind === "memory" && /^[1-6]$/.test(event.key)) {
        const card = stage.querySelector(`[data-card="${Number(event.key) - 1}"]`);
        if (card && !card.disabled) {
          event.preventDefault();
          card.click();
        }
      } else if (round.kind === "spot" && /^[1-9]$/.test(event.key)) {
        const line = stage.querySelector(`[data-line="${event.key}"]`);
        if (line && !line.disabled) {
          event.preventDefault();
          line.click();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }

  /* ------------------------------------------------------------ choice */

  function paintChoice() {
    const question = round.items[round.index];
    answered = false;
    const last = round.index === round.items.length - 1;
    stage.innerHTML = shell({
      mode: round.mode,
      progress: segments(round.items.length, round.index, round.index),
      body: `
        <article class="q-card">
          <div class="q-meta"><span class="eyebrow">${esc(topicLabel(question.topic))}</span><span class="q-count">${round.index + 1} / ${round.items.length}</span></div>
          <h2 class="q-prompt">${md(question.prompt)}</h2>
          ${question.code ? `<pre class="game-code"><code>${highlight(question.code, question.lang || "python")}</code></pre>` : ""}
          <div class="game-choices" role="group" aria-label="Answer choices">
            ${question.options.map((option, i) => `
              <button class="game-choice" type="button" data-choice="${i}">
                <span class="gc-key">${i + 1}</span>
                <span class="gc-text">${md(option)}</span>
              </button>`).join("")}
          </div>
          <div class="game-feedback" id="feedback" aria-live="polite" hidden></div>
        </article>`,
      foot: `<span class="foot-hint">${icon("keyboard")} ${esc(round.mode.how || "Read the code, then choose.")}</span>
        <button class="btn primary sm" type="button" data-next hidden>${last ? "See my score" : "Next question"} ${icon("arrow")}</button>`,
    });
    bindCommon();
    stage.querySelectorAll("[data-choice]").forEach((button) => {
      button.addEventListener("click", () => choose(Number(button.dataset.choice)));
    });
    stage.querySelector("[data-next]")?.addEventListener("click", next);
  }

  function choose(choice) {
    if (!round || round.kind !== "choice" || answered) return;
    const question = round.items[round.index];
    if (choice < 0 || choice >= question.options.length) return;
    answered = true;
    const correct = choice === question.answer;
    if (correct) {
      points += 1;
      round.correctUnits += 1;
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
      showPointsFloat(streak >= 3 ? `+1 · ${streak} in a row` : "+1");
    } else {
      streak = 0;
      round.wrong += 1;
      noteMiss(question.prompt, question.why);
    }
    stage.querySelectorAll("[data-choice]").forEach((button) => {
      const i = Number(button.dataset.choice);
      button.disabled = true;
      if (i === question.answer) button.classList.add("correct");
      else if (i === choice) button.classList.add("wrong");
    });
    setFeedback(correct ? "good" : "bad", correct ? "check" : "x",
      `<b>${correct ? "Correct." : "Not quite."}</b> ${md(question.why)}`);
    revealNext(round.index === round.items.length - 1 ? "See my score" : "Next question");
    bumpHud();
  }

  function next() {
    if (!round || !answered) return;
    if (round.index < round.items.length - 1) {
      round.index += 1;
      paint();
      return;
    }
    finish();
  }

  /* ------------------------------------------------------------ word pop */

  function paintPopQuestion() {
    const question = round.items[round.index];
    stage.innerHTML = shell({
      mode: round.mode,
      progress: segments(round.items.length, round.index, round.index),
      bodyClass: "is-pop",
      body: `
        <div class="pop-head">
          <div class="pop-lives" aria-label="${round.lives} lives left">${Array.from({ length: POP_LIVES }, (_, i) => `<i class="${i < round.lives ? "on" : ""}">${icon("flame")}</i>`).join("")}</div>
          <span class="pop-count">Bubble ${round.index + 1} of ${round.items.length}</span>
        </div>
        <h2 class="pop-question">${md(question.prompt)}</h2>
        <div class="pop-field" id="popField" aria-live="polite"></div>
        <div class="game-feedback pop-feedback" id="feedback" hidden></div>`,
      foot: `<span class="foot-hint">${icon("target")} ${calmMode() ? "Pick the right tile. Keys 1–4 work too. A wrong pick costs a life. 90 seconds on the clock." : "Pop the right bubble. Keys 1–4 work too. A wrong pop costs a life. 90 seconds on the clock."}</span>`,
    });
    bindCommon();
  }

  function renumberPop() {
    renumberPopKeys(stage.querySelectorAll(".pop-bubble"));
  }

  function spawnPop() {
    if (!round || round.kind !== "pop") return;
    if (round.lives <= 0) {
      finish("lives");
      return;
    }
    const question = round.items[round.index];
    paintPopQuestion();
    const field = stage.querySelector("#popField");
    if (!field) return;
    const options = shuffled(question.options.map((text, index) => ({ text, correct: index === question.answer })));
    const calm = calmMode();
    field.classList.toggle("is-static", calm);
    const width = field.clientWidth || 520;
    const height = field.clientHeight || 300;
    const lanes = options.length;
    const laneWidth = width / lanes;
    options.forEach((option, i) => {
      const bubble = document.createElement("button");
      bubble.type = "button";
      bubble.className = "pop-bubble";
      bubble.dataset.correct = option.correct ? "1" : "0";
      bubble.innerHTML = `<span>${esc(option.text)}</span>`;
      const runVersion = version;
      let fall = null;
      if (calm) {
        // Reduced motion: the answers sit still as a grid of tiles.
        // The clock still runs, and a wrong pick still costs a life.
        bubble.classList.add("is-static");
      } else {
        const duration = 9.4 + Math.random() * 2.6;
        const size = Math.max(72, Math.min(laneWidth - 14, 156));
        const left = laneWidth * i + (laneWidth - size) / 2 + (Math.random() * 14 - 7);
        bubble.style.width = `${size}px`;
        bubble.style.minHeight = `${Math.max(58, Math.min(86, size * 0.52))}px`;
        bubble.style.left = `${Math.max(4, Math.min(width - size - 4, left))}px`;
        bubble.style.bottom = "6px";
        bubble.style.setProperty("--rise", `${height + 70}px`);
        bubble.style.animationDuration = `${duration}s`;
        fall = window.setTimeout(() => {
          if (runVersion !== version || !bubble.isConnected) return;
          bubble.remove();
          if (option.correct) {
            round.lives -= 1;
            round.wrong += 1;
            streak = 0;
            noteMiss(question.prompt, question.why);
            escapePop(question);
          } else {
            renumberPop();
          }
        }, (duration + 0.5) * 1000);
      }
      field.appendChild(bubble);
      bubble.addEventListener("click", () => {
        if (fall) window.clearTimeout(fall);
        if (!bubble.isConnected) return;
        if (option.correct) {
          bubble.classList.add("pop");
          field.classList.add("locked");
          points += 1;
          round.correctUnits += 1;
          streak += 1;
          bestStreak = Math.max(bestStreak, streak);
          showPointsFloat(streak >= 3 ? `+1 · combo ${streak}` : "+1");
          bumpHud();
          pacePop(true, question);
        } else {
          round.lives -= 1;
          round.wrong += 1;
          streak = 0;
          bubble.classList.add("bad");
          bubble.disabled = true;
          renumberPop();
          window.setTimeout(() => bubble.remove(), 320);
          bumpHud();
          paintLives();
          if (round.lives <= 0) finish("lives");
          else {
            setFeedback("bad", "x", `<b>One life gone.</b> Keep going — ${calm ? "pick" : "pop"} one of the others.`, "pop-feedback");
          }
        }
      });
    });
    renumberPop();
  }

  function paintLives() {
    const lives = stage.querySelector(".pop-lives");
    if (!lives) return;
    lives.innerHTML = Array.from({ length: POP_LIVES }, (_, i) => `<i class="${i < round.lives ? "on" : ""}">${icon("flame")}</i>`).join("");
    lives.setAttribute("aria-label", `${round.lives} lives left`);
  }

  function escapePop(question) {
    setFeedback("bad", "x", `<b>It got away.</b> ${md(question.why)}`, "pop-feedback");
    paintLives();
    const runVersion = version;
    if (round.lives <= 0) {
      window.setTimeout(() => {
        if (runVersion === version && round && !disposed) finish("lives");
      }, 800);
      return;
    }
    // Clear escaped bubbles and offer the same question again, so the point lands.
    window.setTimeout(() => {
      if (runVersion !== version || !round) return;
      spawnPop();
    }, 900);
  }

  function pacePop(correct, question) {
    setFeedback(correct ? "good" : "bad", "check", `<b>Popped.</b> ${md(question.why)}`, "pop-feedback");
    const runVersion = version;
    window.setTimeout(() => {
      if (runVersion !== version || !round) return;
      round.index += 1;
      if (round.index >= round.items.length) finish();
      else spawnPop();
    }, 850);
  }

  /* ------------------------------------------------------------ match up */

  function paintMatch() {
    const pairs = round.items;
    const used = pairs.filter((pair) => pair.solved).length;
    const terms = round.terms;
    const defs = round.defs;
    stage.innerHTML = shell({
      mode: round.mode,
      progress: `<div class="game-bar" aria-hidden="true"><i style="width:${(used / pairs.length) * 100}%"></i></div>`,
      bodyClass: "is-match",
      body: `
        <div class="match-head">
          <div>
            <h2 class="match-title">Pair each word with its job.</h2>
            <p class="match-sub">Click a word on the left, then its meaning on the right. ${used} of ${pairs.length} paired.</p>
          </div>
          <span class="match-misses">${icon("x")} <b id="matchMisses">${missesLabel(round.misses || 0)}</b></span>
        </div>
        <div class="match-board">
          <div class="match-col" role="group" aria-label="Words">
            ${terms.map((pair, i) => `
              <button class="match-tile ${pair.solved ? "solved" : ""}" type="button" data-term="${i}" ${pair.solved ? "disabled" : ""}>
                <span class="mt-text">${esc(pair.term)}</span>
                ${pair.solved ? `<span class="mt-mark">${icon("check")}</span>` : ""}
              </button>`).join("")}
          </div>
          <div class="match-col" role="group" aria-label="Meanings">
            ${defs.map((pair, i) => `
              <button class="match-tile ${pair.solved ? "solved" : ""}" type="button" data-def="${i}" ${pair.solved ? "disabled" : ""}>
                <span class="mt-text">${esc(pair.def)}</span>
                ${pair.solved ? `<span class="mt-mark">${icon("check")}</span>` : ""}
              </button>`).join("")}
          </div>
        </div>
        <div class="game-feedback" id="feedback" aria-live="polite" hidden></div>`,
      foot: `<span class="foot-hint">${icon("link")} A miss costs 3 points. Read the shape of the word first.</span>
        <button class="btn ghost sm" type="button" data-shuffle>${icon("refresh")} Shuffle board</button>`,
    });
    bindCommon();
    stage.querySelectorAll("[data-term]").forEach((button) => {
      button.addEventListener("click", () => pickTerm(Number(button.dataset.term)));
    });
    stage.querySelectorAll("[data-def]").forEach((button) => {
      button.addEventListener("click", () => pickDef(Number(button.dataset.def)));
    });
    stage.querySelector("[data-shuffle]")?.addEventListener("click", () => {
      round.terms = shuffled(round.terms);
      round.defs = shuffled(round.defs);
      round.picked = null;
      paintMatch();
    });
  }

  function pickTerm(index) {
    if (!round || round.kind !== "match") return;
    round.picked = index;
    stage.querySelectorAll("[data-term]").forEach((button) => {
      button.classList.toggle("picked", Number(button.dataset.term) === index);
      button.setAttribute("aria-pressed", String(Number(button.dataset.term) === index));
    });
    setFeedback("", "link", `Now pick the meaning of <b>${esc(round.terms[index].term)}</b>.`);
    stage.querySelector("[data-def]")?.focus({ preventScroll: true });
  }

  function pickDef(index) {
    if (!round || round.kind !== "match") return;
    if (round.picked === null) {
      setFeedback("bad", "info", "Pick a word on the left first.");
      stage.querySelector("[data-term]")?.focus({ preventScroll: true });
      return;
    }
    const term = round.terms[round.picked];
    const def = round.defs[index];
    const termButton = stage.querySelector(`[data-term="${round.picked}"]`);
    const defButton = stage.querySelector(`[data-def="${index}"]`);
    if (term.term === def.term) {
      term.solved = true;
      def.solved = true;
      round.solved += 1;
      round.correctUnits += 1;
      points += 10;
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
      termButton?.classList.add("solved");
      defButton?.classList.add("solved");
      if (termButton) { termButton.disabled = true; termButton.classList.remove("picked"); }
      if (defButton) defButton.disabled = true;
      round.picked = null;
      bumpHud();
      showPointsFloat("+10");
      setFeedback("good", "check", `<b>${esc(term.term)}</b> — ${esc(term.def)}.`);
      const paired = round.solved;
      const sub = stage.querySelector(".match-sub");
      if (sub) sub.textContent = `Click a word on the left, then its meaning on the right. ${paired} of ${round.items.length} paired.`;
      const bar = stage.querySelector(".game-bar i");
      if (bar) bar.style.width = `${(paired / round.items.length) * 100}%`;
      if (paired === round.items.length) {
        setFeedback("good", "trophy", `<b>Board clear.</b> ${missesLabel(round.misses || 0)}. Every pair learned.`);
        const runVersion = version;
        window.setTimeout(() => {
          if (runVersion === version && round && !disposed) finish();
        }, 800);
      }
      return;
    }
    round.misses = (round.misses || 0) + 1;
    round.wrong += 1;
    streak = 0;
    points = Math.max(0, points - 3);
    noteMiss(`Match ${term.term}`, `${term.term} means: ${term.def}.`);
    [termButton, defButton].forEach((button) => {
      if (!button) return;
      button.classList.add("miss");
      window.setTimeout(() => button.classList.remove("miss"), 500);
    });
    round.picked = null;
    const missesHost = stage.querySelector("#matchMisses");
    if (missesHost) missesHost.textContent = missesLabel(round.misses);
    bumpHud();
    setFeedback("bad", "x", `Not that one. Try another meaning for <b>${esc(term.term)}</b>.`);
  }

  /* ------------------------------------------------------------ code breaker */

  function paintType() {
    const question = round.items[round.index];
    round.attempts = 0;
    round.checked = false;
    answered = false;
    stage.innerHTML = shell({
      mode: round.mode,
      progress: segments(round.items.length, round.index, round.index),
      bodyClass: "is-type",
      body: `
        <article class="type-card">
          <div class="q-meta"><span class="eyebrow">${esc(topicLabel(question.topic))}</span><span class="q-count">${round.index + 1} / ${round.items.length}</span></div>
          <h2 class="q-prompt">${md(question.prompt)}</h2>
          <pre class="game-code breaker-code"><code>${highlight(question.code, question.lang || "python").replace(/____/g, '<span class="type-blank" id="typeBlank">?</span>')}</code></pre>
          <form class="type-form" id="typeForm">
            <label class="sr-only" for="typeInput">The missing word</label>
            <input class="input type-input" id="typeInput" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Type the missing word" />
            <button class="btn primary sm" type="submit">${icon("key")} Check</button>
          </form>
          <p class="type-hint" id="typeHint">${icon("bulb")} One word fills the blank. Press Enter to check.</p>
          <div class="game-feedback" id="feedback" aria-live="polite" hidden></div>
        </article>`,
      foot: `<span class="foot-hint">${icon("key")} Spelling matters, but case does not. Extra brackets are forgiven.</span>
        <button class="btn primary sm" type="button" data-next hidden>Next code ${icon("arrow")}</button>`,
    });
    bindCommon();
    const input = stage.querySelector("#typeInput");
    const form = stage.querySelector("#typeForm");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (round.checked) {
        nextType();
        return;
      }
      checkType();
    });
    stage.querySelector("[data-next]")?.addEventListener("click", nextType);
    input.focus({ preventScroll: true });
  }

  function normalizeAnswer(value) {
    return String(value || "").trim().toLowerCase().replace(/\s+/g, " ").replace(/\(\s*\)$/, "");
  }

  function checkType() {
    if (!round || round.kind !== "type") return;
    const question = round.items[round.index];
    const input = stage.querySelector("#typeInput");
    const value = normalizeAnswer(input?.value);
    if (!value) {
      toast("Type the missing word first.", { kind: "warn" });
      input?.focus();
      return;
    }
    const accepted = [question.answer, ...(question.accept || [])].map(normalizeAnswer);
    const correct = accepted.includes(value);
    const blank = stage.querySelector("#typeBlank");
    if (correct) {
      round.checked = true;
      points += 1;
      round.correctUnits += 1;
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
      if (input) input.disabled = true;
      if (blank) {
        blank.textContent = question.answer;
        blank.classList.add("filled");
      }
      setFeedback("good", "check", `<b>Unlocked.</b> ${md(question.why)}`);
      revealNext(round.index === round.items.length - 1 ? "See my score" : "Next code");
      bumpHud();
      showPointsFloat("+1");
      return;
    }
    round.attempts += 1;
    round.wrong += 1;
    streak = 0;
    if (input) {
      input.classList.add("shake");
      window.setTimeout(() => input.classList.remove("shake"), 420);
      input.select();
    }
    if (round.attempts >= 2) {
      round.checked = true;
      noteMiss(question.prompt, question.why);
      if (input) input.disabled = true;
      if (blank) {
        blank.textContent = question.answer;
        blank.classList.add("filled");
      }
      setFeedback("bad", "x", `<b>It was <code>${esc(question.answer)}</code>.</b> ${md(question.why)}`);
      revealNext(round.index === round.items.length - 1 ? "See my score" : "Next code");
      return;
    }
    const hint = stage.querySelector("#typeHint");
    if (hint) {
      hint.innerHTML = `${icon("bulb")} It starts with <b>${esc(question.answer.slice(0, 1))}</b> and has ${question.answer.length} ${question.answer.length === 1 ? "character" : "characters"}. One more try.`;
    }
    setFeedback("bad", "x", "<b>Not yet.</b> Read the line again and watch the indentation.");
  }

  function nextType() {
    if (!round || !round.checked) return;
    if (round.index < round.items.length - 1) {
      round.index += 1;
      paint();
      return;
    }
    finish();
  }

  /* ------------------------------------------------------------ order it */

  function paintOrder() {
    const set = round.items[round.orderIndex];
    round.placed = [];
    round.checked = false;
    const bank = round.bank;
    stage.innerHTML = shell({
      mode: round.mode,
      progress: segments(round.items.length, round.orderIndex, round.orderIndex),
      bodyClass: "is-order",
      body: `
        <article class="order-card">
          <div class="q-meta"><span class="eyebrow">${esc(topicLabel(set.topic))}</span><span class="q-count">Sequence ${round.orderIndex + 1} / ${round.items.length}</span></div>
          <h2 class="q-prompt">${md(set.prompt)}</h2>
          <div class="order-grid">
            <div class="order-bank">
              <span class="ob-label">Lines</span>
              <div id="orderBank">
                ${bank.map((line, i) => `<button class="order-line" type="button" data-line="${i}"><span class="ol-ico">${icon("plus")}</span><code>${esc(line)}</code></button>`).join("")}
              </div>
            </div>
            <div class="order-slots">
              <span class="ob-label">Order</span>
              <div id="orderSlots" class="order-slot-list">
                <p class="order-empty">${icon("arrow-left")} Tap a line to place it here. Tap a placed line to take it back.</p>
              </div>
            </div>
          </div>
          <div class="game-feedback" id="feedback" aria-live="polite" hidden></div>
        </article>`,
      foot: `<span class="foot-hint">${icon("list")} Indentation is a clue, not the answer.</span>
        <div class="foot-actions">
          <button class="btn ghost sm" type="button" data-undo disabled>${icon("arrow-left")} Undo</button>
          <button class="btn primary sm" type="button" data-check disabled>Check order</button>
        </div>`,
    });
    bindCommon();
    stage.querySelectorAll("[data-line]").forEach((button) => {
      button.addEventListener("click", () => placeLine(Number(button.dataset.line)));
    });
    stage.querySelector("[data-undo]")?.addEventListener("click", undoLine);
    stage.querySelector("[data-check]")?.addEventListener("click", checkOrder);
    paintSlots();
  }

  function paintSlots() {
    const host = stage.querySelector("#orderSlots");
    if (!host) return;
    const set = round.items[round.orderIndex];
    if (!round.placed.length) {
      host.innerHTML = `<p class="order-empty">${icon("arrow-left")} Tap a line to place it here. Tap a placed line to take it back.</p>`;
    } else {
      host.innerHTML = round.placed.map((lineIndex, slot) => {
        const line = round.bank[lineIndex];
        const right = round.checked && set.lines[slot] === line;
        return `
        <button class="order-slot ${round.checked ? (right ? "ok" : "no") : ""}" type="button" data-slot="${slot}">
          <span class="os-num">${slot + 1}</span>
          <code>${esc(line)}</code>
          ${round.checked ? `<span class="os-mark">${icon(right ? "check" : "x")}</span>` : ""}
        </button>`;
      }).join("");
      host.querySelectorAll("[data-slot]").forEach((button) => {
        button.addEventListener("click", () => {
          if (round.checked) return;
          round.placed.splice(Number(button.dataset.slot), 1);
          paintSlots();
        });
      });
    }
    stage.querySelectorAll("[data-line]").forEach((button) => {
      const used = round.placed.includes(Number(button.dataset.line));
      button.disabled = used || round.checked;
      button.classList.toggle("used", used);
    });
    const check = stage.querySelector("[data-check]");
    if (check) {
      check.disabled = round.placed.length !== set.lines.length || round.checked;
      check.hidden = round.checked;
    }
    const undo = stage.querySelector("[data-undo]");
    if (undo) undo.disabled = !round.placed.length || round.checked;
    const nextButton = stage.querySelector("[data-next]");
    if (nextButton) nextButton.hidden = !round.checked;
  }

  function placeLine(lineIndex) {
    if (!round || round.kind !== "order" || round.checked) return;
    const set = round.items[round.orderIndex];
    if (round.placed.includes(lineIndex) || round.placed.length >= set.lines.length) return;
    round.placed.push(lineIndex);
    paintSlots();
  }

  function undoLine() {
    if (!round || round.checked) return;
    round.placed.pop();
    paintSlots();
  }

  function checkOrder() {
    if (!round || round.kind !== "order" || round.checked) return;
    const set = round.items[round.orderIndex];
    if (round.placed.length !== set.lines.length) return;
    round.checked = true;
    const correct = round.placed.filter((lineIndex, slot) => round.bank[lineIndex] === set.lines[slot]).length;
    points += correct;
    round.correctUnits += correct;
    round.wrong += set.lines.length - correct;
    if (correct === set.lines.length) {
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
      showPointsFloat(`+${correct}`);
    } else {
      streak = 0;
      noteMiss(set.prompt, set.why);
    }
    bumpHud();
    const allPlaced = correct === set.lines.length;
    setFeedback(allPlaced ? "good" : "bad", allPlaced ? "check" : "x",
      `<b>${correct} of ${set.lines.length} lines in the right place.</b> ${md(set.why)}`);
    paintSlots();
    const last = round.orderIndex === round.items.length - 1;
    revealNext(last ? "See my score" : "Next sequence", nextOrder);
  }

  function nextOrder() {
    if (!round || !round.checked) return;
    if (round.orderIndex < round.items.length - 1) {
      round.orderIndex += 1;
      round.bank = shuffled(round.items[round.orderIndex].lines);
      paint();
      return;
    }
    finish();
  }

  /* ------------------------------------------------------------ memory flip */

  function focusMemoryCard(index) {
    const target = stage.querySelector(`[data-card="${index}"]:not(:disabled)`) || stage.querySelector(".memory-card:not(:disabled)");
    target?.focus({ preventScroll: true });
  }

  function paintMemory() {
    const pairs = round.items;
    const found = Math.floor(round.deck.filter((card) => card.done).length / 2);
    const boardLocked = round.locked || round.finishing || round.deck.every((card) => card.done);
    stage.innerHTML = shell({
      mode: round.mode,
      progress: `<div class="game-bar" aria-hidden="true"><i style="width:${(found / pairs.length) * 100}%"></i></div>`,
      bodyClass: "is-memory",
      body: `
        <div class="match-head">
          <div>
            <h2 class="match-title">Find each pair.</h2>
            <p class="match-sub">Flip a word or a meaning, remember its place, then find its partner. ${found} of ${pairs.length} pairs found.</p>
          </div>
          <span class="match-misses">${icon("refresh")} <b>${round.moves} ${round.moves === 1 ? "move" : "moves"}</b></span>
        </div>
        <div class="memory-board" role="group" aria-label="Memory cards">
          ${round.deck.map((card, index) => `
            <button class="memory-card ${card.open || card.done ? "is-open" : ""} ${card.done ? "is-done" : ""}" type="button" data-card="${index}" ${card.done ? "disabled" : ""} aria-label="${card.open || card.done ? `Card ${index + 1}: ${esc(card.text)}` : `Card ${index + 1}, face down`}">
              <span class="mc-face mc-back">${icon("sparkle")}</span>
              <span class="mc-face mc-front ${card.side === "def" ? "is-def" : ""}">${esc(card.text)}</span>
            </button>`).join("")}
        </div>
        <div class="game-feedback" id="feedback" aria-live="polite" hidden></div>`,
      foot: `<span class="foot-hint">${icon("key")} Flip two cards. A match stays open; a miss turns back. Keys 1–6 work too.</span>
        <button class="btn ghost sm" type="button" data-memory-reset ${boardLocked ? "disabled" : ""}>${icon("refresh")} Shuffle board</button>`,
    });
    bindCommon();
    stage.querySelectorAll("[data-card]").forEach((button) => {
      button.addEventListener("click", () => flipMemory(Number(button.dataset.card)));
    });
    stage.querySelector("[data-memory-reset]")?.addEventListener("click", () => {
      if (round.locked || round.finishing || round.deck.every((card) => card.done)) return;
      round.deck = shuffled(round.deck.map((card) => ({ ...card, open: false, done: false })));
      round.open = [];
      round.moves = 0;
      round.misses = 0;
      round.solved = 0;
      round.correctUnits = 0;
      round.wrong = 0;
      points = 0;
      streak = 0;
      bumpHud();
      paintMemory();
    });
  }

  function flipMemory(index) {
    if (!round || round.kind !== "memory" || round.locked) return;
    const card = round.deck[index];
    if (!card || card.done || card.open) return;
    round.open.push(index);
    card.open = true;
    paintMemory();
    focusMemoryCard(index);
    if (round.open.length === 1) {
      setFeedback("", "info", "Now flip another card to find its partner.");
      return;
    }
    round.moves += 1;
    const [firstIndex, secondIndex] = round.open;
    const first = round.deck[firstIndex];
    const second = round.deck[secondIndex];
    if (first.pair === second.pair) {
      first.done = true;
      second.done = true;
      round.open = [];
      round.solved += 1;
      round.correctUnits += 1;
      points += 10;
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
      showPointsFloat("+10");
      bumpHud();
      const allDone = round.deck.every((item) => item.done);
      if (allDone) round.finishing = true;
      paintMemory();
      focusMemoryCard(firstIndex);
      const pair = round.items[first.pair];
      setFeedback("good", "check", `<b>${esc(pair.term)}</b> — ${esc(pair.def)}`);
      if (allDone) {
        const runVersion = version;
        window.setTimeout(() => {
          if (runVersion === version && round && !disposed) finish();
        }, 750);
      }
      return;
    }
    round.locked = true;
    round.misses = (round.misses || 0) + 1;
    round.wrong += 1;
    streak = 0;
    noteMiss(`Match ${round.items[first.pair].term}`, `${round.items[first.pair].term} means: ${round.items[first.pair].def}.`);
    bumpHud();
    paintMemory();
    focusMemoryCard(firstIndex);
    setFeedback("bad", "x", "<b>Not a pair.</b> Remember where each card is.");
    const runVersion = version;
    window.setTimeout(() => {
      if (runVersion !== version || !round || round.kind !== "memory") return;
      round.deck[firstIndex].open = false;
      round.deck[secondIndex].open = false;
      round.open = [];
      round.locked = false;
      paintMemory();
      focusMemoryCard(firstIndex);
      setFeedback("", "info", "Pick two more cards. Say the meaning out loud as you flip.");
    }, 750);
  }

  /* ------------------------------------------------------------ bug spotter */

  function paintSpot() {
    const question = round.items[round.index];
    round.spotAttempts = 0;
    round.spotMissed = false;
    round.checked = false;
    stage.innerHTML = shell({
      mode: round.mode,
      progress: segments(round.items.length, round.index, round.index),
      bodyClass: "is-spot",
      body: `
        <article class="type-card spot-card">
          <div class="q-meta"><span class="eyebrow">${esc(topicLabel(question.topic))}</span><span class="q-count">${round.index + 1} / ${round.items.length}</span></div>
          <h2 class="q-prompt">${md(question.prompt)}</h2>
          <div class="spot-lines" id="spotLines" role="group" aria-label="Code lines">
            ${question.code.map((line, i) => `<button class="spot-line" type="button" data-line="${i + 1}"><span class="sl-num">${i + 1}</span><code>${highlight(line, question.lang || "python")}</code></button>`).join("")}
          </div>
          <p class="type-hint" id="spotHint">${icon("target")} Tap the line that breaks the program. Keys 1–9 work too.</p>
          <div class="game-feedback" id="feedback" aria-live="polite" hidden></div>
        </article>`,
      foot: `<span class="foot-hint">${icon("bug")} Read each line from top to bottom, like the engine does.</span>
        <button class="btn primary sm" type="button" data-next hidden>Next bug ${icon("arrow")}</button>`,
    });
    bindCommon();
    stage.querySelectorAll("[data-line]").forEach((button) => {
      button.addEventListener("click", () => pickSpot(Number(button.dataset.line)));
    });
    stage.querySelector("[data-next]")?.addEventListener("click", nextSpot);
  }

  function pickSpot(lineNumber) {
    if (!round || round.kind !== "spot" || round.checked) return;
    const question = round.items[round.index];
    const button = stage.querySelector(`[data-line="${lineNumber}"]`);
    if (!button || button.disabled) return;
    if (lineNumber === question.bugLine) {
      round.checked = true;
      round.spotAttempts += 1;
      round.correctUnits += 1;
      const firstTry = round.spotAttempts === 1;
      points += firstTry ? 2 : 1;
      if (firstTry) {
        streak += 1;
        bestStreak = Math.max(bestStreak, streak);
      } else {
        streak = 0;
      }
      stage.querySelectorAll("[data-line]").forEach((line) => { line.disabled = true; });
      button.classList.add("ok");
      const mark = document.createElement("span");
      mark.className = "sl-mark";
      mark.innerHTML = icon("check");
      button.appendChild(mark);
      showPointsFloat(firstTry ? "+2" : "+1");
      bumpHud();
      setFeedback("good", "check", `<b>Line ${question.bugLine}.</b> ${md(question.why)}${question.fix ? `<br><b>Fix:</b> ${md(question.fix)}` : ""}`);
      revealNext(round.index === round.items.length - 1 ? "See my score" : "Next bug");
      return;
    }
    round.spotAttempts += 1;
    round.wrong += 1;
    streak = 0;
    if (!round.spotMissed) {
      round.spotMissed = true;
      noteMiss(question.prompt, question.why);
    }
    button.classList.add("bad");
    button.disabled = true;
    const hint = stage.querySelector("#spotHint");
    if (hint) hint.innerHTML = `${icon("bulb")} Line ${lineNumber} is valid. Read the lines above and below it, and check types, spelling and brackets.`;
    setFeedback("bad", "x", `<b>Line ${lineNumber} is not the bug.</b> Trace the values on the lines before it.`);
  }

  function nextSpot() {
    if (!round || !round.checked) return;
    if (round.index < round.items.length - 1) {
      round.index += 1;
      paint();
      return;
    }
    finish();
  }

  /* ------------------------------------------------------------ result */

  function finish(reason = "") {
    if (!round || finished || disposed) return;
    finished = true;
    const done = round;
    clearRound();
    clearKeys();
    round = null;
    const info = activityInfo(done.mode.id);
    const totalUnits = Math.max(1, done.mode.kind === "order" ? done.orderTotal : done.items.length);
    const timeMs = clockStart ? Math.max(0, Date.now() - clockStart) : 0;
    const scored = scoreAttempt({
      correct: done.correctUnits || 0,
      total: totalUnits,
      wrong: done.wrong || 0,
      assists: done.assists || 0,
      timeMs,
      difficulty: info.difficulty,
    });
    records = recordAttempt(records, done.mode.id, scored.score, { at: new Date().toISOString(), topic: done.topic });
    writeRecords(records);
    const pct = scored.score;
    // Keep the existing daily XP rule; the saved records carry the scored best.
    const result = recordArcade(Math.min(points, total), total);
    const gameBest = records[done.mode.id]?.best ?? pct;
    const host = root.querySelector("#arenaBar");
    if (host) host.innerHTML = barMarkup();
    showSurprise(true);
    const pill = root.querySelector("#arcadeXpPill");
    if (pill) pill.innerHTML = xpPillMarkup();
    const perfect = scored.perfect;
    const rank = perfect ? "Flawless" : pct >= 80 ? "Sharp" : pct >= 55 ? "Steady" : "Warming up";
    const line = perfect
      ? "Every answer landed. Take the win, then pick a harder topic."
      : reason === "lives"
        ? "Three lives gone, but you saw the ideas. Try the same topic again — you will be faster."
        : reason === "time"
          ? "Time ran out. Speed comes from reps, not luck. Play the same run again."
          : pct >= 55
            ? "Good round. Read the explanations below, then take the same topic again."
            : "Every miss is a clue. The review below is the shortest path to a better round.";
    const wrongWord = scored.wrong === 1 ? "mistake" : "mistakes";
    const levelWord = info.difficulty.charAt(0).toUpperCase() + info.difficulty.slice(1);
    stage.innerHTML = `
      <div class="game-result">
        <div class="gr-top">
          <span class="gr-badge ${perfect ? "perfect" : ""}">${icon(perfect ? "trophy" : "gamepad")}</span>
          <div class="gr-eyebrow">${esc(done.mode.title)} · ${esc(done.topic === "all" ? "All topics" : topicLabel(done.topic))}</div>
          <h2 class="gr-rank">${rank}</h2>
          <div class="gr-score"><b>${pct}</b><small>%</small></div>
          <p class="gr-line">${line}</p>
          <p class="gr-how">${icon("info")} Score from ${scored.correct} of ${scored.total} correct and ${scored.wrong} ${wrongWord} · ${esc(levelWord)} round · ${esc(paceLabel(timeMs, scored.total))}. Wrong tries cost half a question; speed is never scored.</p>
        </div>
        <div class="gr-stats">
          <span><b>${scored.correct}/${scored.total}</b><small>correct</small></span>
          <span><b>${scored.wrong}</b><small>${wrongWord}</small></span>
          <span><b>${bestStreak}</b><small>best streak</small></span>
          <span><b>${gameBest}%</b><small>personal best</small></span>
          <span><b>${result.gained ? `+${result.gained} XP` : "—"}</b><small>${result.gained ? "earned now" : "practice round"}</small></span>
        </div>
        ${misses.length ? `
          <div class="gr-review">
            <div class="gr-review-head">${icon("book")} Take these back to the course</div>
            ${misses.slice(0, 4).map((miss) => `<div class="gr-miss"><b>${md(miss.prompt)}</b><span>${md(miss.why)}</span></div>`).join("")}
          </div>` : `<p class="gr-clean">${icon("check")} Nothing to review. Clean sweep.</p>`}
        <div class="gr-actions">
          <button class="btn primary" type="button" data-again>${icon("refresh")} Play again</button>
          <button class="btn secondary" type="button" data-lobby>Pick another game</button>
          <a class="btn ghost" href="#/course">Back to lessons ${icon("arrow")}</a>
        </div>
        <p class="tiny">${result.gained ? "XP is awarded once per day. Replays are always free." : "You already earned arcade XP today. Play for the score and the reps."}</p>
      </div>`;
    stage.querySelector("[data-again]")?.addEventListener("click", () => start(done.mode.id));
    stage.querySelector("[data-lobby]")?.addEventListener("click", lobby);
    if (perfect) {
      celebrate(22);
      toast("Perfect round", { kind: "good", title: "Flawless." });
    } else if (result.gained) {
      toast(`Arcade round complete · +${result.gained} XP`, { kind: "good" });
    }
    window.setTimeout(() => stage.querySelector(".game-result")?.classList.add("in"), 40);
  }

  function bindCommon() {
    stage.querySelector("[data-lobby]")?.addEventListener("click", lobby);
  }

  /* ------------------------------------------------------------ wire */

  root.querySelector("#surprise")?.addEventListener("click", () => start(isReady("mixed", chosenTopic) ? "mixed" : "output"));
  lobby();

  return () => {
    disposed = true;
    clearRound();
    clearKeys();
    round = null;
    root.classList.remove("arcade-playing");
    delete root.dataset.page;
  };
}
