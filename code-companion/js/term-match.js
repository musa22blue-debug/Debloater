// Quick term match game for every lesson: pair each term with its meaning.
import { celebrate, esc, icon, md, trap } from "./util.js";

const STORE_KEY = "python-studio.match.v1";
const ROUND_TERMS = 4;

function loadBest() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

function saveBest(lessonId, seconds) {
  try {
    const data = loadBest();
    const previous = Number(data[lessonId]);
    if (!Number.isFinite(previous) || seconds < previous) {
      data[lessonId] = seconds;
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function bestFor(lessonId) {
  const value = Number(loadBest()[lessonId]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function shuffle(items) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickTerms(lesson) {
  const all = (lesson.terms || [])
    .filter((item) => item && item.term && item.def)
    .map((item, index) => ({ key: String(index), term: item.term, def: item.def }));
  if (all.length <= ROUND_TERMS) return all;
  return shuffle(all).slice(0, ROUND_TERMS);
}

function meaningOrder(pairs, termOrder) {
  let order = shuffle(pairs);
  let tries = 0;
  while (pairs.length > 1 && order.every((item, index) => item.key === termOrder[index]?.key) && tries < 8) {
    order = shuffle(pairs);
    tries += 1;
  }
  if (pairs.length > 1 && order.every((item, index) => item.key === termOrder[index]?.key)) {
    order = [...order.slice(1), order[0]];
  }
  return order;
}

const timeText = (ms) => `${(Math.max(0, ms) / 1000).toFixed(1)}s`;

export function openTermMatch({ lesson, trigger = null } = {}) {
  if (!lesson) return () => {};
  const host = document.getElementById("modalRoot");
  if (!host) return () => {};
  const initialTerms = pickTerms(lesson);
  if (initialTerms.length < 2) return () => {};
  document.querySelectorAll(".tool-overlay").forEach((node) => node.__closeTool?.());

  let terms = initialTerms;
  let termOrder = [];
  let defOrder = [];
  let matched = new Set();
  let selected = null;
  let misses = 0;
  let startedAt = 0;
  let timerId = 0;
  let finished = false;
  let best = bestFor(lesson.id);
  let closedOnce = false;
  let wrongTimer = 0;
  const prevOverflow = document.body.style.overflow;

  const overlay = document.createElement("div");
  overlay.className = "overlay tool-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "matchTitle");
  overlay.innerHTML = `
    <div class="tool-dialog glass-strong ltm-dialog" tabindex="-1">
      <div class="tool-head">
        <div class="tool-head-copy">
          <span class="tool-mark warm">${icon("gamepad")}</span>
          <div><h2 id="matchTitle">Term match</h2><p>${esc(lesson.id)} · ${esc(lesson.title)}</p></div>
        </div>
        <button class="icon-btn" type="button" data-close aria-label="Close game" title="Close (Esc)">${icon("x")}</button>
      </div>
      <div class="ltm-hud">
        <span class="ltm-stat"><span>${icon("timer")} Time</span><b data-time>0.0s</b></span>
        <span class="ltm-stat"><span>${icon("target")} Matched</span><b data-matched>0 / ${terms.length}</b></span>
        <span class="ltm-stat"><span>${icon("x")} Misses</span><b data-misses>0</b></span>
        <span class="ltm-stat best"><span>${icon("trophy")} Best</span><b data-best>—</b></span>
      </div>
      <div class="ltm-stage">
        <div class="ltm-board" data-board>
          <div class="ltm-col">
            <div class="ltm-col-head"><span class="eyebrow">Term</span><span class="tiny">Tap a term</span></div>
            <div class="ltm-options" data-terms></div>
          </div>
          <div class="ltm-col">
            <div class="ltm-col-head"><span class="eyebrow">Meaning</span><span class="tiny">Then tap its meaning</span></div>
            <div class="ltm-options" data-defs></div>
          </div>
        </div>
        <div class="ltm-win" data-win hidden>
          <div class="ltm-win-art">${icon("trophy")}</div>
          <div class="eyebrow">Round complete</div>
          <h3 data-win-title>All matched!</h3>
          <p data-win-line></p>
          <div class="ltm-win-actions">
            <button class="btn primary" type="button" data-again>${icon("refresh")} Play again</button>
            <button class="btn secondary" type="button" data-close>Done</button>
          </div>
        </div>
      </div>
      <div class="ltm-foot">
        <span class="ltm-tip">${icon("bulb")} Match every term to its meaning. A miss only costs a little time. Read the meaning again and retry.</span>
        <span class="sr-only" data-announce role="status" aria-live="assertive"></span>
      </div>
    </div>`;
  host.appendChild(overlay);
  overlay.__closeTool = () => close();
  document.body.style.overflow = "hidden";

  const dialog = overlay.querySelector(".ltm-dialog");
  const board = overlay.querySelector("[data-board]");
  const termsEl = overlay.querySelector("[data-terms]");
  const defsEl = overlay.querySelector("[data-defs]");
  const timeEl = overlay.querySelector("[data-time]");
  const matchedEl = overlay.querySelector("[data-matched]");
  const missesEl = overlay.querySelector("[data-misses]");
  const bestEl = overlay.querySelector("[data-best]");
  const winEl = overlay.querySelector("[data-win]");
  const winTitle = overlay.querySelector("[data-win-title]");
  const winLine = overlay.querySelector("[data-win-line]");
  const againBtn = overlay.querySelector("[data-again]");
  const announceEl = overlay.querySelector("[data-announce]");

  const untrap = trap(overlay);
  const announce = (text) => { announceEl.textContent = text; };
  const tileFor = (side, key) => [...board.querySelectorAll(".ltm-tile")].find((tile) => tile.dataset.side === side && tile.dataset.key === key) || null;

  function paintBest() {
    bestEl.textContent = best === null ? "—" : `${best.toFixed(1)}s`;
  }

  function stopTimer() {
    if (timerId) window.clearInterval(timerId);
    timerId = 0;
  }

  function startTimer() {
    if (timerId || finished) return;
    startedAt = performance.now();
    timerId = window.setInterval(() => {
      if (!finished) timeEl.textContent = timeText(performance.now() - startedAt);
    }, 100);
  }

  function paintSelection() {
    board.querySelectorAll(".ltm-tile:not(.matched)").forEach((tile) => {
      const on = Boolean(selected) && tile.dataset.side === selected.side && tile.dataset.key === selected.key;
      tile.classList.toggle("selected", on);
      tile.setAttribute("aria-pressed", String(on));
    });
  }

  function renderBoard() {
    termOrder = shuffle(terms);
    defOrder = meaningOrder(terms, termOrder);
    termsEl.innerHTML = termOrder.map((item) => `<button class="ltm-tile term" type="button" data-side="term" data-key="${esc(item.key)}" aria-pressed="false">
      <span>${esc(item.term)}</span><i class="ltm-check">${icon("check")}</i>
    </button>`).join("");
    defsEl.innerHTML = defOrder.map((item) => `<button class="ltm-tile def" type="button" data-side="def" data-key="${esc(item.key)}" aria-pressed="false">
      <span>${md(item.def)}</span><i class="ltm-check">${icon("check")}</i>
    </button>`).join("");
    matchedEl.textContent = `0 / ${terms.length}`;
    missesEl.textContent = "0";
    timeEl.textContent = "0.0s";
  }

  function resetRound() {
    stopTimer();
    if (wrongTimer) window.clearTimeout(wrongTimer);
    wrongTimer = 0;
    terms = pickTerms(lesson);
    matched = new Set();
    selected = null;
    misses = 0;
    startedAt = 0;
    finished = false;
    winEl.hidden = true;
    board.hidden = false;
    renderBoard();
    paintBest();
    paintSelection();
    announce("New round. Match each term to its meaning.");
  }

  function clearWrong() {
    if (wrongTimer) {
      window.clearTimeout(wrongTimer);
      wrongTimer = 0;
    }
    board.querySelectorAll(".ltm-tile.wrong").forEach((tile) => tile.classList.remove("wrong"));
  }

  function markWrong(a, b) {
    if (!a || !b) return;
    clearWrong();
    a.classList.add("wrong");
    b.classList.add("wrong");
    const pair = [a, b];
    wrongTimer = window.setTimeout(() => {
      pair.forEach((tile) => tile.classList.remove("wrong"));
      if (!board.querySelector(".ltm-tile.wrong")) wrongTimer = 0;
    }, 480);
  }

  function focusNextTile() {
    const active = document.activeElement;
    if (active && active !== document.body && !active.disabled && overlay.contains(active)) return;
    const next = board.querySelector(".ltm-tile.term:not(:disabled)") || board.querySelector(".ltm-tile.def:not(:disabled)");
    if (next) {
      try { next.focus({ preventScroll: true }); } catch { next.focus(); }
    }
  }

  function finishRound() {
    finished = true;
    stopTimer();
    const finalMs = startedAt ? performance.now() - startedAt : 0;
    const finalSeconds = Math.max(0.1, Math.round((finalMs / 1000) * 10) / 10);
    timeEl.textContent = `${finalSeconds.toFixed(1)}s`;
    const isBest = best === null || finalSeconds < best;
    if (isBest) {
      best = finalSeconds;
      saveBest(lesson.id, finalSeconds);
    }
    paintBest();
    winTitle.textContent = isBest ? "New best time!" : "All matched!";
    winLine.textContent = `You matched all ${terms.length} terms in ${finalSeconds.toFixed(1)} seconds${misses ? ` with ${misses} ${misses === 1 ? "miss" : "misses"}` : " with no misses"}.`;
    board.hidden = true;
    winEl.hidden = false;
    celebrate(isBest ? 22 : 12);
    announce(`Round complete in ${finalSeconds.toFixed(1)} seconds${isBest ? ". New best time." : "."}`);
    window.setTimeout(() => {
      if (!closedOnce) againBtn.focus({ preventScroll: true });
    }, 50);
  }

  function chooseTile(tile) {
    if (!tile || finished || tile.classList.contains("matched")) return;
    startTimer();
    const side = tile.dataset.side;
    const key = tile.dataset.key;
    if (!selected) {
      selected = { side, key };
      paintSelection();
      const term = terms.find((item) => item.key === key);
      announce(side === "term" ? `${term?.term || "Term"} selected.` : `Meaning selected. Now pick its term.`);
      return;
    }
    if (selected.side === side) {
      selected = { side, key };
      paintSelection();
      return;
    }
    if (selected.key === key) {
      clearWrong();
      const first = tileFor(selected.side, selected.key);
      const term = terms.find((item) => item.key === key);
      matched.add(key);
      selected = null;
      for (const pairTile of [first, tile]) {
        if (!pairTile) continue;
        pairTile.classList.add("matched", "pop");
        pairTile.classList.remove("selected");
        pairTile.disabled = true;
        pairTile.setAttribute("aria-pressed", "false");
      }
      matchedEl.textContent = `${matched.size} / ${terms.length}`;
      paintSelection();
      announce(`Match. ${term?.term || "Term"} — ${term?.def || ""}`);
      if (matched.size === terms.length) finishRound();
      else focusNextTile();
      return;
    }
    misses += 1;
    missesEl.textContent = String(misses);
    const first = tileFor(selected.side, selected.key);
    selected = null;
    markWrong(first, tile);
    paintSelection();
    announce("Not a match. Try again.");
  }

  board.addEventListener("click", (event) => {
    const tile = event.target.closest?.(".ltm-tile");
    if (tile) chooseTile(tile);
  });
  overlay.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => close()));
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  againBtn.addEventListener("click", () => {
    resetRound();
    window.setTimeout(() => board.querySelector(".ltm-tile")?.focus({ preventScroll: true }), 30);
  });

  function onKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "Tab") event.stopPropagation();
  }
  document.addEventListener("keydown", onKey, true);

  function close() {
    if (closedOnce) return;
    closedOnce = true;
    stopTimer();
    if (wrongTimer) window.clearTimeout(wrongTimer);
    document.removeEventListener("keydown", onKey, true);
    untrap();
    overlay.remove();
    document.body.style.overflow = prevOverflow;
    if (trigger && document.contains(trigger)) {
      try { trigger.focus({ preventScroll: true }); } catch { trigger.focus(); }
    }
  }

  resetRound();
  overlay.querySelector("[data-close]")?.focus({ preventScroll: true });
  window.setTimeout(() => {
    if (!closedOnce) dialog.focus({ preventScroll: true });
  }, 30);

  return close;
}
