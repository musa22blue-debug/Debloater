// Short offline mini-games for every lesson: Fill the gap and Order the lines.
// Questions are generated from the lesson itself (terms, code examples and
// quiz facts), so every lesson gets a fresh hands-on check with no network.
import { celebrate, esc, highlight, icon, md, trap } from "./util.js";
import { openTermMatch } from "./term-match.js";

const STORE_KEY = "python-studio.games.v1";
const CODE_KEYWORDS = [
  "for", "while", "if", "elif", "else", "def", "return", "import", "from", "as",
  "in", "not", "and", "or", "class", "try", "except", "finally", "with", "lambda",
  "True", "False", "None", "break", "continue", "pass", "yield", "global", "raise",
  "func", "var", "const", "extends", "signal", "match", "await", "self", "null", "true", "false",
];
const BUILTINS = [
  "print", "input", "len", "range", "int", "str", "float", "bool", "list", "dict", "set",
  "tuple", "sum", "min", "max", "abs", "round", "sorted", "enumerate", "zip", "open",
  "append", "split", "join", "strip", "lower", "upper", "get", "items", "keys", "values",
  "get_node", "move_and_slide", "queue_free", "create_tween", "instantiate", "add_child",
];

function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

function saveStore(data) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch { /* private mode */ }
}

function recordGame(lessonId, game, score, total) {
  const store = loadStore();
  const row = store[lessonId] && typeof store[lessonId] === "object" ? store[lessonId] : {};
  const prev = row[game] && typeof row[game] === "object" ? row[game] : {};
  const pct = total ? Math.round((score / total) * 100) : 0;
  row[game] = {
    done: true,
    plays: (Number(prev.plays) || 0) + 1,
    best: Math.max(Number(prev.best) || 0, pct),
    last: pct,
    at: new Date().toISOString(),
  };
  store[lessonId] = row;
  saveStore(store);
  return row[game];
}

export function gameRecord(lessonId) {
  const row = loadStore()[lessonId];
  return row && typeof row === "object" ? row : {};
}

function clean(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function plain(value) {
  return clean(String(value || "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1"));
}

function normAnswer(value) {
  return clean(value)
    .toLowerCase()
    .replace(/^[`"'“”‘’]+|[`"'“”‘’.!?;:]+$/g, "")
    .replace(/\s+/g, " ");
}

function escapeRe(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function seedRandom(seed) {
  let state = 0;
  for (const ch of String(seed)) state = (state * 31 + ch.charCodeAt(0)) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(items, seed) {
  const copy = items.slice();
  const random = seedRandom(seed);
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function codeBlocks(lesson) {
  return (lesson.body || []).filter((block) => block.t === "code" && typeof block.source === "string" && block.source.trim());
}

function hintFor(answer) {
  const text = clean(answer);
  if (!text) return "Read the lesson again.";
  const first = text[0];
  const rest = text.slice(1).replace(/[A-Za-z0-9]/g, "·");
  return `Starts with “${first}” · ${text.length} characters · ${first}${rest}`;
}

function termGaps(lesson) {
  const out = [];
  for (const item of lesson.terms || []) {
    if (!item?.term || !item?.def) continue;
    const term = clean(item.term);
    const def = plain(item.def);
    if (!term || !def) continue;
    const re = new RegExp(escapeRe(term), "i");
    if (re.test(def)) {
      const before = def.replace(re, "___");
      out.push({
        prompt: "Fill the missing word",
        before: "",
        after: before,
        answer: term,
        accept: [term],
        hint: hintFor(term),
        why: `${term} — ${def}`,
        source: "Lesson term",
      });
    } else {
      out.push({
        prompt: "Type the term that matches this meaning",
        before: "",
        after: `___ — ${def}`,
        answer: term,
        accept: [term],
        hint: hintFor(term),
        why: `${term} — ${def}`,
        source: "Lesson term",
      });
    }
  }
  return out;
}

function blankTokenFromLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;
  // Prefer a quoted string, then a keyword, then a builtin call, then a number.
  const stringMatch = trimmed.match(/(["'])(?:\\.|(?!\1).){1,28}\1/);
  if (stringMatch && stringMatch[0].length >= 3) {
    const token = stringMatch[0];
    return { token, blanked: trimmed.replace(token, "___"), why: `The code uses ${token} here.` };
  }
  for (const word of CODE_KEYWORDS) {
    const re = new RegExp(`\\b${escapeRe(word)}\\b`);
    if (re.test(trimmed)) {
      return { token: word, blanked: trimmed.replace(re, "___"), why: `\`${word}\` is the keyword this line needs.` };
    }
  }
  for (const word of BUILTINS) {
    const re = new RegExp(`\\b${escapeRe(word)}\\b`);
    if (re.test(trimmed)) {
      return { token: word, blanked: trimmed.replace(re, "___"), why: `\`${word}\` is the function or method used here.` };
    }
  }
  const number = trimmed.match(/\b\d+(?:\.\d+)?\b/);
  if (number) {
    return { token: number[0], blanked: trimmed.replace(number[0], "___"), why: `The value in the code is ${number[0]}.` };
  }
  return null;
}

function codeGaps(lesson) {
  const out = [];
  const seen = new Set();
  for (const block of codeBlocks(lesson)) {
    const lines = block.source.split(/\r?\n/).map((line) => line.replace(/\s+$/, "")).filter((line) => line.trim());
    for (const line of lines) {
      const found = blankTokenFromLine(line);
      if (!found) continue;
      const key = `${found.blanked}|${found.token}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        prompt: "Complete the code",
        before: "",
        after: found.blanked,
        code: true,
        lang: block.lang || (lesson.track === "godot" ? "gdscript" : "python"),
        answer: found.token,
        accept: [found.token],
        hint: hintFor(found.token),
        why: found.why,
        source: block.title ? `Code example · ${block.title}` : "Code example",
      });
      if (out.length >= 4) return out;
    }
  }
  return out;
}

function quizGaps(lesson) {
  const out = [];
  for (const quiz of lesson.quiz || []) {
    if (!quiz?.q || !Array.isArray(quiz.options)) continue;
    const answer = clean(quiz.options[quiz.answer]);
    if (!answer || answer.length > 46) continue;
    out.push({
      prompt: "Fill the missing answer",
      before: "",
      after: `${plain(quiz.q)} → ___`,
      answer,
      accept: [answer],
      hint: hintFor(answer),
      why: plain(quiz.why || `The answer is ${answer}.`),
      source: "Lesson check",
    });
  }
  return out;
}

export function buildFillGaps(lesson) {
  if (!lesson) return [];
  const pool = [...termGaps(lesson), ...codeGaps(lesson), ...quizGaps(lesson)];
  const seen = new Set();
  const unique = [];
  for (const item of pool) {
    const key = `${normAnswer(item.answer)}|${normAnswer(item.after)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  // Keep a balanced set: terms first, then code, then quiz facts.
  const terms = unique.filter((item) => item.source === "Lesson term").slice(0, 3);
  const code = unique.filter((item) => item.source.startsWith("Code")).slice(0, 3);
  const quiz = unique.filter((item) => item.source === "Lesson check").slice(0, 2);
  const picked = [...terms, ...code, ...quiz];
  if (picked.length < 4) {
    for (const item of unique) {
      if (picked.length >= 4) break;
      if (!picked.includes(item)) picked.push(item);
    }
  }
  return picked.slice(0, 6);
}

export function buildOrderPuzzles(lesson) {
  if (!lesson) return [];
  const puzzles = [];
  const blocks = codeBlocks(lesson);
  if (lesson.practice?.starter && typeof lesson.practice.starter === "string") {
    blocks.push({ title: "Practice starter", source: lesson.practice.starter, lang: lesson.track === "godot" ? "gdscript" : "python" });
  }
  for (const block of blocks) {
    const rawLines = block.source.split(/\r?\n/).map((line) => line.replace(/\s+$/, ""));
    const collect = (keepComments) => {
      const seen = new Set();
      const out = [];
      for (const line of rawLines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        // Comments and repeated lines make the order ambiguous, so leave them out
        // unless a lesson about comments has no other usable example.
        if (!keepComments && (trimmed.startsWith("#") || trimmed.startsWith("//"))) continue;
        if (seen.has(trimmed)) continue;
        seen.add(trimmed);
        out.push(line);
      }
      return out;
    };
    let lines = collect(false);
    if (lines.length < 3 && lesson.id === "L04") lines = collect(true);
    if (lines.length < 3) continue;
    // Take a short, meaningful window: the first 5 lines, or the first 6 when
    // the block starts with a def/for/while header that needs its body.
    const size = Math.min(lines.length, lines[0].trim().startsWith("def ") || /^(for|while|if|func)\b/.test(lines[0].trim()) ? 6 : 5);
    const slice = lines.slice(0, Math.max(3, size));
    if (slice.length < 3) continue;
    puzzles.push({
      lines: slice,
      title: block.title || "Code example",
      why: block.caption ? plain(block.caption) : "Read the order: setup first, then the action, then the output.",
      lang: block.lang || (lesson.track === "godot" ? "gdscript" : "python"),
    });
    if (puzzles.length >= 2) break;
  }
  return puzzles;
}

function orderShuffle(lines, seed) {
  let order = shuffled(lines.map((_, index) => index), seed);
  const inOrder = order.every((value, index) => value === index);
  if (inOrder && lines.length > 1) order = [...order.slice(1), order[0]];
  return order;
}

function openGameShell({ lesson, title, subtitle, mark, body, trigger }) {
  const host = document.getElementById("modalRoot");
  if (!host) return { close: () => {}, overlay: null, dialog: null };
  document.querySelectorAll(".tool-overlay").forEach((node) => node.__closeTool?.());
  const prevOverflow = document.body.style.overflow;
  const overlay = document.createElement("div");
  overlay.className = "overlay tool-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "lgTitle");
  overlay.innerHTML = `
    <div class="tool-dialog glass-strong lg-dialog" tabindex="-1">
      <div class="tool-head">
        <div class="tool-head-copy">
          <span class="tool-mark warm">${icon(mark)}</span>
          <div><h2 id="lgTitle">${esc(title)}</h2><p>${esc(lesson.id)} · ${esc(lesson.title)}${subtitle ? ` · ${esc(subtitle)}` : ""}</p></div>
        </div>
        <button class="icon-btn" type="button" data-close aria-label="Close game" title="Close (Esc)">${icon("x")}</button>
      </div>
      <div class="lg-stage">${body}</div>
    </div>`;
  host.appendChild(overlay);
  document.body.style.overflow = "hidden";
  let untrap = null;
  let closed = false;
  const dialog = overlay.querySelector(".lg-dialog");
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey, true);
    if (untrap) { untrap(); untrap = null; }
    overlay.remove();
    document.body.style.overflow = prevOverflow;
    if (trigger && document.contains(trigger)) {
      try { trigger.focus({ preventScroll: true }); } catch { trigger.focus(); }
    }
  };
  const onKey = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key !== "Tab") {
      event.stopPropagation();
    }
  };
  overlay.__closeTool = close;
  overlay.addEventListener("click", (event) => { if (event.target === overlay) close(); });
  overlay.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", close));
  document.addEventListener("keydown", onKey, true);
  untrap = trap(dialog);
  window.setTimeout(() => { if (!closed) dialog.focus({ preventScroll: true }); }, 20);
  return { close, overlay, dialog };
}

export function openFillGap({ lesson, trigger = null } = {}) {
  if (!lesson) return () => {};
  const questions = buildFillGaps(lesson);
  if (!questions.length) return () => {};
  let index = 0;
  let correct = 0;
  let misses = 0;
  let answered = false;
  let finished = false;
  const shell = openGameShell({
    lesson,
    title: "Fill the gap",
    subtitle: `${questions.length} quick blanks`,
    mark: "edit",
    trigger,
    body: `
      <div class="lg-hud">
        <span class="lg-stat"><span>${icon("target")} Question</span><b data-progress>1 / ${questions.length}</b></span>
        <span class="lg-stat"><span>${icon("check")} Correct</span><b data-score>0</b></span>
        <span class="lg-stat"><span>${icon("x")} Misses</span><b data-misses>0</b></span>
        <span class="lg-stat best"><span>${icon("trophy")} Best</span><b data-best>${gameRecord(lesson.id).fill?.best ? `${gameRecord(lesson.id).fill.best}%` : "—"}</b></span>
      </div>
      <div class="lg-body" data-body></div>
      <div class="lg-foot">
        <span class="lg-tip">${icon("bulb")} Type the missing word or code. Case does not matter. A hint costs nothing.</span>
        <span class="sr-only" data-announce role="status" aria-live="assertive"></span>
      </div>`,
  });
  if (!shell.overlay) return () => {};
  const body = shell.overlay.querySelector("[data-body]");
  const progressEl = shell.overlay.querySelector("[data-progress]");
  const scoreEl = shell.overlay.querySelector("[data-score]");
  const missesEl = shell.overlay.querySelector("[data-misses]");
  const bestEl = shell.overlay.querySelector("[data-best]");
  const announce = (text) => {
    const node = shell.overlay.querySelector("[data-announce]");
    if (node) node.textContent = text;
  };

  function paint() {
    if (finished) return;
    const q = questions[index];
    answered = false;
    progressEl.textContent = `${index + 1} / ${questions.length}`;
    scoreEl.textContent = String(correct);
    missesEl.textContent = String(misses);
    const codeHtml = q.code
      ? `<pre class="lg-code"><code>${highlight(q.after, q.lang)}</code></pre>`
      : `<p class="lg-sentence">${q.before ? `${esc(q.before)} ` : ""}<span class="lg-blank">___</span>${q.after ? ` ${md(q.after)}` : ""}</p>`;
    body.innerHTML = `
      <div class="lg-card">
        <div class="lg-card-top"><span class="pill accent">${esc(q.prompt)}</span><span class="tiny">${esc(q.source)}</span></div>
        ${codeHtml}
        <form class="lg-form" data-form novalidate>
          <label class="sr-only" for="lgAnswer">Your answer</label>
          <input class="lg-input" id="lgAnswer" data-answer type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Type the missing part…" />
          <button class="btn primary" type="submit" data-check>${icon("check")} Check</button>
          <button class="btn ghost sm" type="button" data-hint>${icon("bulb")} Hint</button>
        </form>
        <div class="lg-hint" data-hint-box hidden></div>
        <div class="lg-feedback" data-feedback hidden></div>
      </div>`;
    const input = body.querySelector("[data-answer]");
    const form = body.querySelector("[data-form]");
    const hintBox = body.querySelector("[data-hint-box]");
    const feedback = body.querySelector("[data-feedback]");
    body.querySelector("[data-hint]")?.addEventListener("click", () => {
      hintBox.hidden = false;
      hintBox.innerHTML = `${icon("bulb")} <b>Hint:</b> ${esc(q.hint)}`;
      input?.focus();
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (answered) {
        next();
        return;
      }
      const value = normAnswer(input.value);
      if (!value) {
        input.focus();
        return;
      }
      const accepted = [q.answer, ...(q.accept || [])].map(normAnswer);
      const ok = accepted.includes(value);
      answered = true;
      if (ok) correct += 1;
      else misses += 1;
      input.disabled = true;
      form.querySelector("[data-check]").innerHTML = `${icon("arrow")} ${index === questions.length - 1 ? "See score" : "Next"}`;
      form.querySelector("[data-check]").classList.toggle("primary", true);
      feedback.hidden = false;
      feedback.className = `lg-feedback ${ok ? "good" : "bad"}`;
      feedback.innerHTML = `<b>${ok ? "Correct." : `Not quite — the answer is <code>${esc(q.answer)}</code>.`}</b> ${md(q.why)}`;
      scoreEl.textContent = String(correct);
      missesEl.textContent = String(misses);
      announce(ok ? "Correct." : `The answer is ${q.answer}.`);
      if (ok) celebrate(8);
      form.querySelector("[data-check]").focus({ preventScroll: true });
    });
    window.setTimeout(() => input?.focus({ preventScroll: true }), 30);
  }

  function next() {
    if (index < questions.length - 1) {
      index += 1;
      paint();
      return;
    }
    finish();
  }

  function finish() {
    if (finished) return;
    finished = true;
    const record = recordGame(lesson.id, "fill", correct, questions.length);
    bestEl.textContent = `${record.best}%`;
    const pct = Math.round((correct / questions.length) * 100);
    body.innerHTML = `
      <div class="lg-win">
        <div class="lg-win-art">${icon(pct >= 80 ? "trophy" : "sparkle")}</div>
        <div class="eyebrow">Round complete</div>
        <h3>${correct} of ${questions.length} correct</h3>
        <p>${pct === 100 ? "Perfect. The words and code are sticking." : pct >= 60 ? "Solid. Read the misses once, then try again." : "Good start. Skim the lesson terms, then replay — it gets easier."}</p>
        <div class="lg-win-actions">
          <button class="btn primary" type="button" data-again>${icon("refresh")} Play again</button>
          <button class="btn secondary" type="button" data-close>Done</button>
        </div>
      </div>`;
    body.querySelector("[data-again]")?.addEventListener("click", () => {
      index = 0; correct = 0; misses = 0; finished = false; paint();
    });
    body.querySelector("[data-close]")?.addEventListener("click", shell.close);
    body.querySelector("[data-again]")?.focus({ preventScroll: true });
  }

  paint();
  return shell.close;
}

export function openOrderLines({ lesson, trigger = null } = {}) {
  if (!lesson) return () => {};
  const puzzles = buildOrderPuzzles(lesson);
  if (!puzzles.length) return () => {};
  let puzzleIndex = 0;
  let solved = 0;
  let misses = 0;
  let placed = [];
  let pool = [];
  let checked = false;
  let finished = false;
  const shell = openGameShell({
    lesson,
    title: "Order the lines",
    subtitle: `${puzzles.length} code puzzle${puzzles.length === 1 ? "" : "s"}`,
    mark: "list",
    trigger,
    body: `
      <div class="lg-hud">
        <span class="lg-stat"><span>${icon("target")} Puzzle</span><b data-progress>1 / ${puzzles.length}</b></span>
        <span class="lg-stat"><span>${icon("check")} Solved</span><b data-score>0</b></span>
        <span class="lg-stat"><span>${icon("x")} Misses</span><b data-misses>0</b></span>
        <span class="lg-stat best"><span>${icon("trophy")} Best</span><b data-best>${gameRecord(lesson.id).order?.best ? `${gameRecord(lesson.id).order.best}%` : "—"}</b></span>
      </div>
      <div class="lg-body" data-body></div>
      <div class="lg-foot">
        <span class="lg-tip">${icon("bulb")} Tap a line to place it. Tap a placed line to send it back. Build the program from top to bottom.</span>
        <span class="sr-only" data-announce role="status" aria-live="assertive"></span>
      </div>`,
  });
  if (!shell.overlay) return () => {};
  const body = shell.overlay.querySelector("[data-body]");
  const progressEl = shell.overlay.querySelector("[data-progress]");
  const scoreEl = shell.overlay.querySelector("[data-score]");
  const missesEl = shell.overlay.querySelector("[data-misses]");
  const bestEl = shell.overlay.querySelector("[data-best]");
  const announce = (text) => {
    const node = shell.overlay.querySelector("[data-announce]");
    if (node) node.textContent = text;
  };

  function startPuzzle() {
    const puzzle = puzzles[puzzleIndex];
    placed = [];
    pool = orderShuffle(puzzle.lines, `${lesson.id}-${puzzleIndex}-${Date.now()}`);
    checked = false;
    paint();
  }

  function paint() {
    if (finished) return;
    const puzzle = puzzles[puzzleIndex];
    progressEl.textContent = `${puzzleIndex + 1} / ${puzzles.length}`;
    scoreEl.textContent = String(solved);
    missesEl.textContent = String(misses);
    body.innerHTML = `
      <div class="lg-card">
        <div class="lg-card-top"><span class="pill accent">${esc(puzzle.title)}</span><span class="tiny">${placed.length} / ${puzzle.lines.length} placed</span></div>
        <div class="lg-order-grid">
          <div class="lg-order-col">
            <div class="lg-order-head"><span class="eyebrow">Line bank</span><span class="tiny">Tap to place</span></div>
            <div class="lg-lines" data-pool>
              ${pool.map((line, i) => `<button class="lg-line" type="button" data-pool-line="${i}"><span class="lg-line-no">${icon("plus")}</span><code>${highlight(line, puzzle.lang)}</code></button>`).join("") || `<div class="lg-empty">All lines placed. Check your order.</div>`}
            </div>
          </div>
          <div class="lg-order-col">
            <div class="lg-order-head"><span class="eyebrow">Your program</span><span class="tiny">Top runs first</span></div>
            <div class="lg-lines lg-placed" data-placed>
              ${placed.map((line, i) => `<button class="lg-line placed" type="button" data-placed-line="${i}"><span class="lg-line-no">${i + 1}</span><code>${highlight(line, puzzle.lang)}</code></button>`).join("") || `<div class="lg-empty">Tap lines on the left to build the program.</div>`}
            </div>
          </div>
        </div>
        <div class="lg-actions">
          <button class="btn primary" type="button" data-check ${placed.length === puzzle.lines.length ? "" : "disabled"}>${icon("check")} Check order</button>
          <button class="btn ghost sm" type="button" data-reset>${icon("refresh")} Shuffle again</button>
          <button class="btn ghost sm" type="button" data-show>Show answer</button>
        </div>
        <div class="lg-feedback" data-feedback hidden></div>
      </div>`;
    body.querySelectorAll("[data-pool-line]").forEach((button) => {
      button.addEventListener("click", () => {
        if (checked) return;
        const i = Number(button.dataset.poolLine);
        placed.push(pool[i]);
        pool.splice(i, 1);
        paint();
      });
    });
    body.querySelectorAll("[data-placed-line]").forEach((button) => {
      button.addEventListener("click", () => {
        if (checked) return;
        const i = Number(button.dataset.placedLine);
        pool.push(placed[i]);
        placed.splice(i, 1);
        paint();
      });
    });
    body.querySelector("[data-reset]")?.addEventListener("click", () => {
      const puzzleNow = puzzles[puzzleIndex];
      placed = [];
      pool = orderShuffle(puzzleNow.lines, `${lesson.id}-${puzzleIndex}-${Date.now()}-${Math.random()}`);
      checked = false;
      paint();
    });
    body.querySelector("[data-show]")?.addEventListener("click", () => {
      if (checked) return;
      checked = true;
      misses += 1;
      missesEl.textContent = String(misses);
      const feedback = body.querySelector("[data-feedback]");
      feedback.hidden = false;
      feedback.className = "lg-feedback bad";
      feedback.innerHTML = `<b>Correct order:</b><pre class="lg-code"><code>${highlight(puzzle.lines.join("\n"), puzzle.lang)}</code></pre><p>${esc(puzzle.why)}</p>`;
      body.querySelector("[data-check]").innerHTML = `${icon("arrow")} ${puzzleIndex === puzzles.length - 1 ? "See score" : "Next puzzle"}`;
      body.querySelector("[data-check]").disabled = false;
      body.querySelector("[data-check]").dataset.advance = "1";
    });
    const checkBtn = body.querySelector("[data-check]");
    checkBtn.addEventListener("click", () => {
      if (checkBtn.dataset.advance === "1") {
        advance();
        return;
      }
      if (placed.length !== puzzle.lines.length) return;
      const ok = placed.every((line, i) => line === puzzle.lines[i]);
      const feedback = body.querySelector("[data-feedback]");
      if (ok) {
        checked = true;
        solved += 1;
        scoreEl.textContent = String(solved);
        feedback.hidden = false;
        feedback.className = "lg-feedback good";
        feedback.innerHTML = `<b>Correct order.</b> ${esc(puzzle.why)}`;
        announce("Correct order.");
        celebrate(10);
        checkBtn.innerHTML = `${icon("arrow")} ${puzzleIndex === puzzles.length - 1 ? "See score" : "Next puzzle"}`;
        checkBtn.dataset.advance = "1";
        return;
      }
      misses += 1;
      missesEl.textContent = String(misses);
      const firstWrong = placed.findIndex((line, i) => line !== puzzle.lines[i]);
      feedback.hidden = false;
      feedback.className = "lg-feedback bad";
      feedback.innerHTML = `<b>Not yet.</b> Line ${firstWrong + 1} is out of place. Tap placed lines to move them back, then try again.`;
      announce(`Not yet. Line ${firstWrong + 1} is out of place.`);
    });
  }

  function advance() {
    if (puzzleIndex < puzzles.length - 1) {
      puzzleIndex += 1;
      startPuzzle();
      return;
    }
    finish();
  }

  function finish() {
    if (finished) return;
    finished = true;
    const total = puzzles.length;
    const record = recordGame(lesson.id, "order", solved, total);
    bestEl.textContent = `${record.best}%`;
    body.innerHTML = `
      <div class="lg-win">
        <div class="lg-win-art">${icon(solved === total ? "trophy" : "sparkle")}</div>
        <div class="eyebrow">Round complete</div>
        <h3>${solved} of ${total} programs ordered</h3>
        <p>${solved === total ? "Every program ran in the right order. That is real code reading." : "Order matters: setup first, then the action, then the output. Try once more."}</p>
        <div class="lg-win-actions">
          <button class="btn primary" type="button" data-again>${icon("refresh")} Play again</button>
          <button class="btn secondary" type="button" data-close>Done</button>
        </div>
      </div>`;
    body.querySelector("[data-again]")?.addEventListener("click", () => {
      puzzleIndex = 0; solved = 0; misses = 0; finished = false; startPuzzle();
    });
    body.querySelector("[data-close]")?.addEventListener("click", shell.close);
    body.querySelector("[data-again]")?.focus({ preventScroll: true });
  }

  startPuzzle();
  return shell.close;
}

export function openGameHub({ lesson, trigger = null } = {}) {
  if (!lesson) return () => {};
  const fillCount = buildFillGaps(lesson).length;
  const orderCount = buildOrderPuzzles(lesson).length;
  const record = gameRecord(lesson.id);
  const shell = openGameShell({
    lesson,
    title: "Quick games",
    subtitle: "Pick a 60-second check",
    mark: "gamepad",
    trigger,
    body: `
      <div class="lg-hub">
        <button class="lg-hub-card" type="button" data-game="match">
          <span class="lg-hub-ico">${icon("link")}</span>
          <span class="lg-hub-copy"><b>Term match</b><small>Pair each term with its meaning. Best time is saved.</small></span>
          <span class="lg-hub-go">${icon("arrow")}</span>
        </button>
        <button class="lg-hub-card" type="button" data-game="fill" ${fillCount ? "" : "disabled"}>
          <span class="lg-hub-ico">${icon("edit")}</span>
          <span class="lg-hub-copy"><b>Fill the gap</b><small>${fillCount ? `${fillCount} blanks from this lesson's terms and code.` : "No blanks for this lesson."}${record.fill?.best ? ` Best ${record.fill.best}%.` : ""}</small></span>
          <span class="lg-hub-go">${icon("arrow")}</span>
        </button>
        <button class="lg-hub-card" type="button" data-game="order" ${orderCount ? "" : "disabled"}>
          <span class="lg-hub-ico">${icon("list")}</span>
          <span class="lg-hub-copy"><b>Order the lines</b><small>${orderCount ? `${orderCount} code puzzle${orderCount === 1 ? "" : "s"} from this lesson.` : "No code puzzle for this lesson."}${record.order?.best ? ` Best ${record.order.best}%.` : ""}</small></span>
          <span class="lg-hub-go">${icon("arrow")}</span>
        </button>
      </div>
      <div class="lg-foot"><span class="lg-tip">${icon("bulb")} Every game is offline and uses only this lesson. Your best score stays on this device.</span></div>`,
  });
  if (!shell.overlay) return () => {};
  shell.overlay.querySelectorAll("[data-game]").forEach((button) => {
    button.addEventListener("click", () => {
      const game = button.dataset.game;
      shell.close();
      if (game === "match") openTermMatch({ lesson, trigger });
      if (game === "fill") openFillGap({ lesson, trigger });
      if (game === "order") openOrderLines({ lesson, trigger });
    });
  });
  return shell.close;
}
