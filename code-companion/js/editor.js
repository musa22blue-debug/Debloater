// A dependency-free Python editor: line numbers, syntax highlighting, Tab
// indent, Ctrl+Enter to run, undo/redo, current-line and error-line marks,
// copy and a small status line. Built for beginners and keyboard users.
import { copyText, esc, highlight, icon } from "./util.js";

let editorCount = 0;
const INDENT = "    ";
const HISTORY_LIMIT = 100;

function lineStart(value, index) {
  return value.lastIndexOf("\n", Math.max(0, index - 1)) + 1;
}

function lineEnd(value, index) {
  const end = value.indexOf("\n", index);
  return end === -1 ? value.length : end;
}

// The lines touched by a selection. A selection that ends exactly at the start
// of a line does not include that line, which is what editors normally do.
function selectedBlock(value, start, end) {
  let lastProbe = end;
  if (end > start && value[end - 1] === "\n") lastProbe = end - 1;
  const blockStart = lineStart(value, start);
  const blockEnd = lineEnd(value, lastProbe);
  return { blockStart, blockEnd };
}

export function createEditor(host, options = {}) {
  const id = `editor-${(editorCount += 1)}`;
  const value = options.value || "";
  const runLabel = `${icon("play")} Run <span class="run-hint">Ctrl ↵</span>`;
  const bar = options.bare ? "" : `
      <div class="editor-bar">
        <span class="file">${esc(options.fileName || "main.py")}</span>
        <span class="ed-status" data-status role="status" aria-live="polite"></span>
        <div class="editor-actions">
          <button class="code-btn ed-btn" type="button" data-undo title="Undo (Ctrl+Z)" aria-label="Undo" aria-keyshortcuts="Control+Z Meta+Z" disabled>${icon("undo")}</button>
          <button class="code-btn ed-btn" type="button" data-redo title="Redo (Ctrl+Y or Ctrl+Shift+Z)" aria-label="Redo" aria-keyshortcuts="Control+Y Control+Shift+Z Meta+Shift+Z" disabled>${icon("undo")}</button>
          <button class="code-btn ed-btn" type="button" data-copy title="Copy all the code" aria-label="Copy all the code">${icon("copy")}</button>
          ${options.extraButton || ""}
          <button class="run-btn" type="button" data-run title="Run the code (Ctrl+Enter)" aria-keyshortcuts="Control+Enter Meta+Enter">${runLabel}</button>
        </div>
      </div>`;
  host.innerHTML = `
    <div class="editor-shell ${options.bare ? "bare" : ""}">
      ${bar}
      <div class="code-editor">
        <div class="gutter" data-gutter aria-hidden="true"></div>
        <div class="editor-wrap">
          <div class="cl-line" data-line aria-hidden="true"></div>
          <div class="cl-errline" data-errline aria-hidden="true"></div>
          <pre class="editor-hl" data-highlight aria-hidden="true"></pre>
          <textarea class="code-input" id="${id}" data-input wrap="off" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" aria-label="${esc(options.label || "Python code editor")}" aria-keyshortcuts="Control+Enter Meta+Enter Control+Z Control+Y" placeholder="${esc(options.placeholder || "Write Python here…")}" title="Tab indents. Press Esc then Tab to leave the editor. Ctrl+Enter runs."></textarea>
        </div>
      </div>
      ${options.resizable ? `<div class="ed-resizer" data-resizer role="separator" aria-orientation="horizontal" aria-label="Resize the code editor. Drag, or use the arrow keys." tabindex="0" title="Drag to resize, or use the arrow keys"><i aria-hidden="true"></i></div>` : ""}
    </div>`;

  const shell = host.querySelector(".editor-shell");
  const textarea = host.querySelector("[data-input]");
  const pre = host.querySelector("[data-highlight]");
  const gutter = host.querySelector("[data-gutter]");
  const wrap = host.querySelector(".editor-wrap");
  const lineEl = host.querySelector("[data-line]");
  const errLineEl = host.querySelector("[data-errline]");
  const runButton = host.querySelector("[data-run]");
  const undoButton = host.querySelector("[data-undo]");
  const redoButton = host.querySelector("[data-redo]");
  const copyButton = host.querySelector("[data-copy]");
  const statusEl = host.querySelector("[data-status]");
  const caretListeners = [];
  const atLineStart = options.atLineStart || 14;
  const basePrePadding = Number.parseFloat(getComputedStyle(pre).paddingBottom) || 14;
  const baseGutterPadding = Number.parseFloat(getComputedStyle(gutter).paddingBottom) || 14;

  textarea.value = value;
  let busy = false;
  let leaveArmed = false;
  let inputVersion = 0;
  let currentLine = 1;
  let errLine = 0;
  let history = [value];
  let histIndex = 0;
  let commitTimer = null;
  let statusTimer = null;
  let copyTimer = null;

  // Optional drag handle under the editor. Pointer drag and the arrow keys
  // both resize the editor, and the chosen height is kept for this browser.
  const resizer = host.querySelector("[data-resizer]");
  if (resizer && shell) {
    const HEIGHT_KEY = "python-studio.editorHeight";
    const minH = 120;
    const maxH = () => Math.max(260, Math.min(640, window.innerHeight - 180));
    const currentH = () => shell.getBoundingClientRect().height || 230;
    const applyHeight = (height, save = true) => {
      const next = Math.round(Math.max(minH, Math.min(maxH(), height)));
      shell.style.height = `${next}px`;
      resizer.setAttribute("aria-valuenow", String(next));
      resizer.setAttribute("aria-valuemin", String(minH));
      resizer.setAttribute("aria-valuemax", String(maxH()));
      if (save) { try { localStorage.setItem(HEIGHT_KEY, String(next)); } catch { /* storage can be blocked */ } }
      // The textarea ResizeObserver re-syncs overlays; no full re-highlight here.
    };
    try {
      const saved = Number(localStorage.getItem(HEIGHT_KEY));
      if (saved >= minH) shell.style.height = `${Math.min(saved, maxH())}px`;
    } catch { /* storage can be blocked */ }
    resizer.setAttribute("aria-valuemin", String(minH));
    resizer.setAttribute("aria-valuemax", String(maxH()));
    resizer.setAttribute("aria-valuenow", String(Math.round(currentH())));
    let dragStartY = 0;
    let dragStartH = 0;
    let dragging = false;
    resizer.addEventListener("pointerdown", (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      dragging = true;
      dragStartY = event.clientY;
      dragStartH = currentH();
      resizer.classList.add("dragging");
      try { resizer.setPointerCapture(event.pointerId); } catch { /* capture is optional */ }
      event.preventDefault();
    });
    resizer.addEventListener("pointermove", (event) => {
      if (!dragging) return;
      applyHeight(dragStartH + (event.clientY - dragStartY), false);
    });
    const endDrag = (event) => {
      if (!dragging) return;
      dragging = false;
      resizer.classList.remove("dragging");
      try { resizer.releasePointerCapture(event.pointerId); } catch { /* capture is optional */ }
      applyHeight(currentH(), true);
    };
    resizer.addEventListener("pointerup", endDrag);
    resizer.addEventListener("pointercancel", endDrag);
    resizer.addEventListener("keydown", (event) => {
      const step = { ArrowUp: -20, ArrowDown: 20, PageUp: -70, PageDown: 70 }[event.key];
      if (step) { event.preventDefault(); applyHeight(currentH() + step); }
      else if (event.key === "Home") { event.preventDefault(); applyHeight(minH); }
      else if (event.key === "End") { event.preventDefault(); applyHeight(maxH()); }
    });
    resizer.addEventListener("dblclick", () => applyHeight(230));
  }

  function lineBoxPos(line) {
    const cs = getComputedStyle(pre);
    const lineHeight = Number.parseFloat(cs.lineHeight) || (Number.parseFloat(cs.fontSize) || 12.5) * 1.7;
    const padTop = Number.parseFloat(cs.paddingTop) || atLineStart;
    return { top: padTop + (line - 1) * lineHeight - textarea.scrollTop, lineHeight };
  }

  function positionOverlays() {
    const focused = document.activeElement === textarea;
    if (currentLine > 0) {
      const pos = lineBoxPos(currentLine);
      lineEl.style.transform = `translateY(${pos.top}px)`;
      lineEl.style.height = `${pos.lineHeight}px`;
      lineEl.classList.toggle("show", focused);
    } else {
      lineEl.classList.remove("show");
    }
    if (errLine > 0) {
      const pos = lineBoxPos(errLine);
      errLineEl.style.transform = `translateY(${pos.top}px)`;
      errLineEl.style.height = `${pos.lineHeight}px`;
      errLineEl.classList.add("show");
    } else {
      errLineEl.classList.remove("show");
    }
  }

  function paintLineMarks() {
    Array.from(gutter.children).forEach((node, index) => {
      node.classList.toggle("cur", index === currentLine - 1);
      node.classList.toggle("err", errLine > 0 && index === errLine - 1);
    });
    positionOverlays();
  }

  function paint() {
    const text = textarea.value;
    const marked = highlight(text);
    // A trailing newline normally produces no final line box in <pre>, but the
    // textarea still has a caret line there. Add the missing line box so text
    // typed on the last line is visible and both scroll areas stay aligned.
    pre.innerHTML = marked ? (text.endsWith("\n") ? `${marked}\n` : marked) : " ";
    const lines = text.split("\n").length;
    if (gutter.childElementCount !== lines) {
      gutter.innerHTML = Array.from({ length: lines }, (_, i) => `<div data-line="${i + 1}">${i + 1}</div>`).join("");
    }
    syncMetrics();
    syncScroll();
    paintLineMarks();
  }

  function syncMetrics() {
    // A horizontal scrollbar shortens the textarea but not the overlay. Add
    // its height to the overlay and gutter padding so their scroll ranges and
    // line positions still match at the bottom of long, wide code.
    const height = textarea.getBoundingClientRect().height;
    const extra = Math.max(0, height - textarea.clientHeight);
    const extraValue = extra > 0.5 ? `${extra}px` : "";
    pre.style.paddingBottom = extraValue ? `${basePrePadding + extra}px` : "";
    gutter.style.paddingBottom = extraValue ? `${baseGutterPadding + extra}px` : "";
  }

  function syncScroll() {
    pre.scrollTop = textarea.scrollTop;
    pre.scrollLeft = textarea.scrollLeft;
    gutter.scrollTop = textarea.scrollTop;
    positionOverlays();
  }

  /* ---------- history (undo / redo) ---------- */

  function paintHistory() {
    if (undoButton) undoButton.disabled = histIndex <= 0;
    if (redoButton) redoButton.disabled = histIndex >= history.length - 1;
  }

  function commitHistory(next) {
    if (commitTimer) { clearTimeout(commitTimer); commitTimer = null; }
    if (history[histIndex] === next) { paintHistory(); return; }
    history = history.slice(0, histIndex + 1);
    history.push(next);
    if (history.length > HISTORY_LIMIT) history.shift();
    histIndex = history.length - 1;
    paintHistory();
  }

  function scheduleCommit() {
    if (commitTimer) clearTimeout(commitTimer);
    commitTimer = setTimeout(() => {
      commitTimer = null;
      commitHistory(textarea.value);
    }, 420);
  }

  function applyHistory(next) {
    clearErrorLine();
    textarea.value = next;
    const end = next.length;
    textarea.setSelectionRange(end, end);
    paint();
    reportCaret();
    if (options.onChange) options.onChange(textarea.value);
  }

  function undo() {
    if (commitTimer) commitHistory(textarea.value);
    if (histIndex <= 0) return;
    histIndex -= 1;
    applyHistory(history[histIndex]);
    paintHistory();
  }

  function redo() {
    if (commitTimer) commitHistory(textarea.value);
    if (histIndex >= history.length - 1) return;
    histIndex += 1;
    applyHistory(history[histIndex]);
    paintHistory();
  }

  /* ---------- status + copy ---------- */

  function flashStatus(text) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.classList.add("show");
    if (statusTimer) clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      statusEl.classList.remove("show");
      statusTimer = null;
    }, 1500);
  }

  /* ---------- error line ---------- */

  function clearErrorLine() {
    if (!errLine) return;
    errLine = 0;
    paintLineMarks();
  }

  function setErrorLine(line) {
    const number = Number(line);
    const total = textarea.value.split("\n").length;
    if (!Number.isFinite(number) || number < 1 || number > total) {
      clearErrorLine();
      return;
    }
    errLine = Math.round(number);
    // Bring the failing line into view if it sits outside the visible code.
    const box = lineBoxPos(errLine);
    const height = textarea.clientHeight || 1;
    if (box.top < 0) textarea.scrollTop = Math.max(0, (errLine - 2) * box.lineHeight);
    else if (box.top > height - box.lineHeight * 1.5) textarea.scrollTop += box.top - height + box.lineHeight * 3;
    syncScroll();
    paintLineMarks();
  }

  /* ---------- caret + edits ---------- */

  function changed() {
    clearErrorLine();
    paint();
    reportCaret();
    scheduleCommit();
    if (options.onChange) options.onChange(textarea.value);
  }

  function reportCaret() {
    const start = textarea.selectionStart;
    const before = textarea.value.slice(0, start);
    const line = before.split("\n").length;
    const col = start - before.lastIndexOf("\n");
    const selected = Math.max(0, textarea.selectionEnd - start);
    currentLine = line;
    paintLineMarks();
    if (!options.onCaret) return;
    options.onCaret({ line, col, selected, lines: textarea.value.split("\n").length });
  }

  function replaceRange(start, end, text, nextStart, nextEnd) {
    const version = inputVersion;
    textarea.setSelectionRange(start, end);
    let replaced = false;
    try { replaced = document.execCommand("insertText", false, text); } catch (err) { replaced = false; }
    if (!replaced) {
      textarea.setRangeText(text, start, end, "end");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    }
    const length = textarea.value.length;
    textarea.setSelectionRange(Math.min(nextStart, length), Math.min(nextEnd, length));
    // execCommand dispatches input in Chromium; only paint manually when the
    // browser did not emit one, so onChange is never fired twice for one edit.
    if (inputVersion === version) changed();
  }

  function indentSelection() {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    if (start === end || !textarea.value.slice(start, end).includes("\n")) {
      replaceRange(start, end, INDENT, start + INDENT.length, start + INDENT.length);
      return;
    }
    const { blockStart, blockEnd } = selectedBlock(textarea.value, start, end);
    const block = textarea.value.slice(blockStart, blockEnd);
    const next = block.split("\n").map((line) => INDENT + line).join("\n");
    replaceRange(blockStart, blockEnd, next, blockStart, blockStart + next.length);
  }

  function outdentSelection() {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    if (start === end) {
      const from = lineStart(textarea.value, start);
      const to = lineEnd(textarea.value, start);
      const line = textarea.value.slice(from, to);
      const removed = line.startsWith(INDENT) ? INDENT.length
        : line.startsWith("\t") ? 1
          : (line.match(/^ {1,3}/) || [""])[0].length;
      if (!removed) return;
      const caret = Math.max(from, start - removed);
      replaceRange(from, from + removed, "", caret, caret);
      return;
    }
    const { blockStart, blockEnd } = selectedBlock(textarea.value, start, end);
    const block = textarea.value.slice(blockStart, blockEnd);
    let removedAny = false;
    const next = block.split("\n").map((line) => {
      if (line.startsWith(INDENT)) { removedAny = true; return line.slice(INDENT.length); }
      if (line.startsWith("\t")) { removedAny = true; return line.slice(1); }
      const spaces = (line.match(/^ {1,3}/) || [""])[0];
      if (spaces) { removedAny = true; return line.slice(spaces.length); }
      return line;
    }).join("\n");
    if (!removedAny) return;
    replaceRange(blockStart, blockEnd, next, blockStart, blockStart + next.length);
  }

  function autoIndent() {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    if (start !== end) return false;
    const from = lineStart(textarea.value, start);
    const before = textarea.value.slice(from, start);
    const indent = (before.match(/^[ \t]*/) || [""])[0];
    const withoutComment = before.replace(/\s+#.*$/, "").trimEnd();
    const extra = /:\s*$/.test(withoutComment) && !withoutComment.trimStart().startsWith("#") ? INDENT : "";
    const addition = `\n${indent}${extra}`;
    replaceRange(start, end, addition, start + addition.length, start + addition.length);
    return true;
  }

  function run() {
    if (busy) return;
    if (options.onRun) options.onRun(textarea.value);
  }

  textarea.addEventListener("input", () => {
    inputVersion += 1;
    changed();
  });
  let resizeObserver = null;
  if (typeof ResizeObserver === "function") {
    resizeObserver = new ResizeObserver(() => { syncMetrics(); syncScroll(); });
    resizeObserver.observe(textarea);
  }
  textarea.addEventListener("scroll", syncScroll);
  textarea.addEventListener("focus", () => { paintLineMarks(); });
  textarea.addEventListener("blur", () => { leaveArmed = false; paintLineMarks(); });
  ["click", "keyup", "select"].forEach((type) => {
    const listener = () => reportCaret();
    textarea.addEventListener(type, listener);
    caretListeners.push([type, listener]);
  });
  const focusListener = () => reportCaret();
  textarea.addEventListener("focus", focusListener);
  caretListeners.push(["focus", focusListener]);

  textarea.addEventListener("keydown", (event) => {
    if (event.isComposing) return;

    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (key === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (key === "enter") {
        event.preventDefault();
        run();
        return;
      }
    }

    if (event.key === "Escape" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      leaveArmed = true;
      return;
    }

    if (event.key === "Tab") {
      // Escape then Tab is the documented way out: a code editor still needs
      // Tab for indentation, but keyboard users must not be trapped in it.
      if (leaveArmed) {
        leaveArmed = false;
        return;
      }
      event.preventDefault();
      if (event.shiftKey) outdentSelection();
      else indentSelection();
      return;
    }

    leaveArmed = false;

    if (event.key === "Enter" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      if (autoIndent()) event.preventDefault();
    }
  });

  runButton?.addEventListener("click", run);
  undoButton?.addEventListener("click", () => { undo(); textarea.focus(); });
  redoButton?.addEventListener("click", () => { redo(); textarea.focus(); });
  copyButton?.addEventListener("click", async () => {
    const ok = await copyText(textarea.value);
    flashStatus(ok ? "Copied" : "Copy failed");
  });

  paint();
  paintHistory();
  reportCaret();

  return {
    getValue: () => textarea.value,
    run,
    undo,
    redo,
    flashStatus,
    setErrorLine,
    clearErrorLine,
    setValue(next) {
      if (commitTimer) commitHistory(textarea.value);
      clearErrorLine();
      textarea.value = next;
      textarea.scrollTop = 0;
      textarea.scrollLeft = 0;
      commitHistory(next);
      paint();
      reportCaret();
    },
    focus: () => textarea.focus(),
    setBusy(next) {
      busy = Boolean(next);
      if (!runButton) return;
      runButton.disabled = busy;
      runButton.setAttribute("aria-busy", String(busy));
      runButton.innerHTML = busy ? `${icon("timer")} Running…` : runLabel;
    },
    destroy() {
      if (resizeObserver) resizeObserver.disconnect();
      if (commitTimer) clearTimeout(commitTimer);
      if (statusTimer) clearTimeout(statusTimer);
      if (copyTimer) clearTimeout(copyTimer);
      caretListeners.forEach(([type, listener]) => textarea.removeEventListener(type, listener));
      host.innerHTML = "";
    },
  };
}
