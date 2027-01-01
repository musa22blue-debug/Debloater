import {
  s, setPlaygroundCode, setPlaygroundInput, saveSnippet, deleteSnippet,
} from "../state.js";
import { runner } from "../runner.js";
import { createEditor } from "../editor.js";
import { createRunSession } from "../run-session.js";
import { openRefine } from "../refine.js";
import { tone } from "../sound.js";
import {
  confirmDialog, copyText, esc, icon, inputDialog, promptDialog, swapIn, toast,
} from "../util.js";
import { analyzeInputCalls, inputFields, inputLines, joinInputLines } from "../playground-input.js";

const STARTER = `# Your playground. Press Run (Ctrl+Enter).
print("Hello, Python!")

for n in range(1, 6):
    print(n, "squared is", n * n)
`;

const EXAMPLES = [
  {
    name: "First steps",
    tag: "Start here",
    icon: "play",
    hint: "Print text, then loop over numbers.",
    code: STARTER,
  },
  {
    name: "FizzBuzz",
    tag: "Loop & flow",
    icon: "refresh",
    hint: "The warm-up every interview uses.",
    code: `for n in range(1, 21):
    if n % 15 == 0:
        print("FizzBuzz")
    elif n % 3 == 0:
        print("Fizz")
    elif n % 5 == 0:
        print("Buzz")
    else:
        print(n)`,
  },
  {
    name: "Word counter",
    tag: "Dictionaries",
    icon: "book",
    hint: "Count words with get().",
    code: `text = "the quick brown fox jumps over the lazy dog the end"
counts = {}

for word in text.split():
    counts[word] = counts.get(word, 0) + 1

for word, count in sorted(counts.items()):
    print(f"{word:>6}: {count}")`,
  },
  {
    name: "A small class",
    tag: "Classes",
    icon: "cube",
    hint: "Objects keep their own state.",
    code: `class Account:
    def __init__(self, owner, balance=0):
        self.owner = owner
        self.balance = balance

    def deposit(self, amount):
        self.balance += amount
        return self

    def __str__(self):
        return f"{self.owner}: £{self.balance:.2f}"

acc = Account("Ada", 10)
acc.deposit(5)
print(acc)`,
  },
  {
    name: "Files & JSON",
    tag: "Files",
    icon: "file",
    hint: "Write, read, then parse. Files last one session.",
    code: `import json

data = {"learner": "Ada", "xp": 120, "streak": 4}

with open("progress.json", "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)

with open("progress.json", encoding="utf-8") as f:
    loaded = json.load(f)

print(loaded["learner"], loaded["xp"])
print("files here live for this session only")`,
  },
  {
    name: "Safe int",
    tag: "Errors",
    icon: "bug",
    hint: "Catch only the error you expect.",
    code: `values = ["12", "oops", "30"]

for raw in values:
    try:
        number = int(raw)
    except ValueError:
        print(f"{raw!r} is not a number")
    else:
        print(f"{number} doubled is {number * 2}")`,
  },
  {
    name: "Squares",
    tag: "Lists",
    icon: "bolt",
    hint: "Build a list in one line.",
    code: `squares = [n * n for n in range(1, 11)]
print(squares)

odds = [n for n in squares if n % 2]
print("odd squares:", odds)
print("sum:", sum(squares))`,
  },
  {
    name: "Countdown",
    tag: "While",
    icon: "timer",
    hint: "A loop that ends on purpose.",
    code: `count = 5

while count > 0:
    print("T-minus", count)
    count -= 1

print("Liftoff!")`,
  },
];

const PLACEHOLDER = "Run your code to see the output here.";
const STATE_ICON = { idle: "clock", running: "timer", stopping: "timer", changed: "refresh", done: "check", error: "alert", stopped: "stop" };

function emptyConsole(message = PLACEHOLDER) {
  return `<div class="console-empty"><span class="ce-ico">${icon("terminal")}</span><b>${esc(message)}</b>${message === PLACEHOLDER ? `<small>Press <kbd>Ctrl</kbd>+<kbd>Enter</kbd> or <b>Run</b>. Printed lines and errors appear here, in order.</small>` : ""}</div>`;
}

export function render(root) {
  const code = s.playground.code ?? STARTER;
  const input = s.playground.input || "";

  root.innerHTML = `
    <div class="cl27 playground27">
    <div class="page-head studio-head">
      <div>
        <div class="eyebrow">Workbench</div>
        <h1>Try it. Break it. Fix it.</h1>
        <p class="page-sub">Real Python 3 runs in your browser, inside a worker, away from your files. Nothing to install. Nothing is uploaded. The files you make here last for this session.</p>
      </div>
      <div class="page-actions">
        <span class="engine-pill" id="enginePill" title="Python runs in a Web Worker inside this app. Nothing is uploaded.">${icon("bolt")}<span>Python 3 · local</span></span>
        <button class="btn secondary sm refine-ask" id="refinePlay" type="button">${icon("sparkle")} Review code</button>
        <button class="btn primary sm" id="saveSnippet" type="button" data-own-sound>${icon("bookmark")} Save snippet</button>
      </div>
    </div>

    <section class="studio" id="studio" data-state="idle">
      <header class="studio-top">
        <div class="studio-id">
          <span class="studio-tab">${icon("file")} main.py</span>
          <span class="studio-tag">Python 3</span>
          <span class="studio-badge">${icon("lock")} Sandboxed</span>
        </div>
        <div class="studio-tools">
          <span class="studio-state" id="runState" data-state="idle">${icon("clock")}<span>Idle</span></span>
          <button class="studio-stop" id="stopRun" type="button" hidden data-own-sound>${icon("stop")} Stop</button>
          <span class="studio-sep" aria-hidden="true"></span>
          <button class="studio-icon" id="copyPlay" type="button" title="Copy the code" aria-label="Copy the code" data-own-sound>${icon("copy")}</button>
          <button class="studio-icon" id="clearPlay" type="button" title="Clear the editor" aria-label="Clear the editor" data-own-sound>${icon("trash")}</button>
          <button class="studio-run" id="runCode" type="button" aria-keyshortcuts="Control+Enter Meta+Enter" data-own-sound>${icon("play")} <span>Run</span> <kbd>Ctrl ↵</kbd></button>
        </div>
      </header>

      <div class="studio-grid">
        <div class="studio-editor">
          <div id="playEditor" class="studio-editor-host"></div>
          <div class="studio-editor-foot">
            <span id="caretInfo" class="mono">Ln 1, Col 1</span>
            <span class="sf-sep" aria-hidden="true"></span>
            <span id="codeStats">1 line</span>
            <span class="spacer"></span>
            <span class="sf-hint">Tab inserts 4 spaces</span>
            <span class="sf-sep" aria-hidden="true"></span>
            <span class="sf-saved">${icon("check")} Saved on this device</span>
          </div>
        </div>

        <aside class="studio-side" aria-label="Output and input">
          <div class="studio-tabs" role="tablist" aria-label="Console panes">
            <button class="studio-tab-btn on" type="button" role="tab" data-pane="out" aria-selected="true" id="tabOut">
              ${icon("terminal")} <span>Output</span> <span class="tab-flag" id="outDot" hidden>new</span>
            </button>
            <button class="studio-tab-btn" type="button" role="tab" data-pane="in" aria-selected="false" id="tabIn">
              ${icon("type")} Input <span class="tab-count" id="inputCount">0</span>
            </button>
            <span class="spacer"></span>
            <button class="studio-icon xs" id="copyOut" type="button" title="Copy the output" aria-label="Copy the output">${icon("copy")}</button>
            <button class="studio-icon xs" id="clearOut" type="button" title="Clear the output" aria-label="Clear the output">${icon("x")}</button>
          </div>

          <div class="studio-pane" id="paneOut" role="tabpanel" aria-labelledby="tabOut">
            <div class="studio-console" id="console" aria-live="polite">${emptyConsole()}</div>
            <div class="console-meta" id="consoleMeta" hidden></div>
          </div>

          <div class="studio-pane" id="paneIn" role="tabpanel" aria-labelledby="tabIn" hidden>
            <div class="studio-in-head">
              <b>${icon("keyboard")} Standard input</b>
              <small>The playground asks when input() needs values.</small>
            </div>
            <textarea id="stdin" spellcheck="false" placeholder="One value per line. The playground asks for missing input() values before a run.">${esc(input)}</textarea>
            <p class="studio-in-note">${icon("info")} The playground asks for input() values before a script runs. You can also type them here, one per line. Nothing leaves this page.</p>
          </div>

          <div class="studio-status">
            <span class="py-ico" id="pyDot" data-state="idle" aria-hidden="true">${icon("code")}</span>
            <span id="pyState">Python has not loaded yet</span>
            <span class="spacer"></span>
            <span class="mono" id="elapsed"></span>
          </div>
        </aside>
      </div>
    </section>

    <div class="studio-below">
      <section class="studio-block card">
        <div class="block-head">
          <div><b>Examples</b><small>Load one, change a line, run it. That is the whole lesson.</small></div>
          <span class="tiny">${EXAMPLES.length} ready</span>
        </div>
        <div class="example-grid">
          ${EXAMPLES.map((example, index) => `
            <button class="example-card" type="button" data-example="${index}">
              <span class="ex-ico">${icon(example.icon)}</span>
              <span class="ex-copy"><b>${esc(example.name)}</b><small>${esc(example.hint)}</small></span>
              <span class="ex-tag">${esc(example.tag)}</span>
            </button>`).join("")}
        </div>
      </section>

      <section class="studio-block card">
        <div class="block-head">
          <div><b>Saved snippets</b><small>Small pieces worth keeping. They live with your progress.</small></div>
          <span class="pill" id="snippetCount">${icon("bookmark")} 0 saved</span>
        </div>
        <div class="snippet-list" id="snippetList"></div>
      </section>
    </div>

    <div class="studio-facts">
      <span>${icon("lock")} Python runs in a Web Worker on this device</span>
      <span>${icon("timer")} A runaway loop stops after 15 seconds</span>
      <span>${icon("file")} Files last for this session only</span>
    </div>
    </div>
  `;

  const consoleEl = root.querySelector("#console");
  const consoleMeta = root.querySelector("#consoleMeta");
  const pyState = root.querySelector("#pyState");
  const pyDot = root.querySelector("#pyDot");
  const elapsed = root.querySelector("#elapsed");
  const runState = root.querySelector("#runState");
  const stopButton = root.querySelector("#stopRun");
  const runButton = root.querySelector("#runCode");
  const stdin = root.querySelector("#stdin");
  const caretInfo = root.querySelector("#caretInfo");
  const codeStats = root.querySelector("#codeStats");
  const outDot = root.querySelector("#outDot");
  const inputCount = root.querySelector("#inputCount");
  const paneOut = root.querySelector("#paneOut");
  const paneIn = root.querySelector("#paneIn");
  const tabOut = root.querySelector("#tabOut");
  const tabIn = root.querySelector("#tabIn");
  let activePane = "out";
  let ticker = null;
  let runToken = 0;
  let inputConfirmedFor = "";
  let hasOutput = false;
  let realOutput = false;

  const editor = createEditor(root.querySelector("#playEditor"), {
    value: code,
    fileName: "main.py",
    label: "Python playground editor",
    bare: true,
    onChange: (value) => setPlaygroundCode(value),
    onRun: run,
    onCaret: ({ line, col, selected, lines }) => {
      if (caretInfo) caretInfo.textContent = selected ? `Ln ${line}, Col ${col} · ${selected} selected` : `Ln ${line}, Col ${col}`;
      if (codeStats) codeStats.textContent = `${lines} ${lines === 1 ? "line" : "lines"}`;
    },
  });
  const session = createRunSession(editor);

  function setRunState(state, label) {
    runState.dataset.state = state;
    runState.innerHTML = `${icon(STATE_ICON[state] || "info")}<span>${esc(label)}</span>`;
    const studioEl = root.querySelector("#studio");
    if (studioEl) studioEl.dataset.state = state;
  }

  function showPane(name) {
    const changed = activePane !== name;
    activePane = name;
    paneOut.hidden = name !== "out";
    paneIn.hidden = name !== "in";
    [[tabOut, "out"], [tabIn, "in"]].forEach(([tab, key]) => {
      tab.classList.toggle("on", key === name);
      tab.setAttribute("aria-selected", String(key === name));
    });
    if (name === "out" && outDot) outDot.hidden = true;
    if (changed) swapIn(name === "out" ? paneOut : paneIn);
  }

  function updateInputCount() {
    const count = inputLines(stdin.value).length;
    if (inputCount) inputCount.textContent = String(count);
    if (tabIn) tabIn.classList.toggle("has-value", count > 0);
  }

  function applyInputText(text) {
    stdin.value = text;
    setPlaygroundInput(text);
    updateInputCount();
  }

  function stopTicker() {
    if (ticker) window.clearInterval(ticker);
    ticker = null;
  }

  function startTicker() {
    stopTicker();
    const from = performance.now();
    if (elapsed) elapsed.textContent = "0 ms";
    ticker = window.setInterval(() => {
      if (elapsed) elapsed.textContent = `${Math.round(performance.now() - from)} ms`;
    }, 100);
  }

  function resetOutput(message = PLACEHOLDER) {
    hasOutput = false;
    realOutput = false;
    consoleEl.innerHTML = emptyConsole(message);
    if (consoleMeta) {
      consoleMeta.hidden = true;
      consoleMeta.innerHTML = "";
    }
    setRunState("idle", "Idle");
    if (elapsed) elapsed.textContent = "";
  }

  function flagOutput() {
    if (activePane !== "out" && outDot) outDot.hidden = false;
  }

  const unsub = runner.onStatus((state, message) => {
    if (state === "loading") {
      pyState.textContent = "Starting the bundled Python engine…";
      pyDot.dataset.state = "busy";
    } else if (state === "running") {
      pyState.textContent = "Running…";
      pyDot.dataset.state = "busy";
    } else if (state === "error") {
      pyState.textContent = message || "Python could not start";
      pyDot.dataset.state = "err";
    } else if (state === "idle" && message) {
      pyState.textContent = message;
      pyDot.dataset.state = "idle";
    } else if (state === "ready") {
      pyState.textContent = "Python ready · Ctrl+Enter runs";
      pyDot.dataset.state = "ready";
    }
    if (state === "running") stopButton.hidden = false;
    else if (state === "ready" || state === "idle" || state === "error") stopButton.hidden = true;
  });

  function printConsole(result) {
    const lines = [];
    let outLines = 0;
    let errLines = 0;
    if (result.stdout) {
      const rows = result.stdout.split("\n");
      if (rows[rows.length - 1] === "") rows.pop();
      outLines = rows.length;
      rows.forEach((line) => lines.push(`<div class="line">${esc(line) || "&nbsp;"}</div>`));
    }
    if (result.stderr) {
      const rows = result.stderr.split("\n").filter(Boolean);
      errLines += rows.length;
      rows.forEach((line) => lines.push(`<div class="line err">${esc(line)}</div>`));
    }
    // Keep the traceback after the output that led to it, the same order the
    // terminal gives. Beginners read the last line of a traceback first.
    if (result.error) {
      const rows = result.error.split("\n").filter(Boolean);
      errLines += rows.length;
      rows.forEach((line) => lines.push(`<div class="line err">${esc(line)}</div>`));
    }
    realOutput = lines.length > 0;
    if (!lines.length) {
      lines.push(`<div class="line muted">(no output — use print() to show a value)</div>`);
    }
    hasOutput = true;
    consoleEl.innerHTML = lines.join("");
    consoleEl.scrollTop = consoleEl.scrollHeight;
    if (consoleMeta) {
      const parts = [`${outLines} ${outLines === 1 ? "line" : "lines"} out`];
      if (errLines) parts.push(`${errLines} ${errLines === 1 ? "line" : "lines"} err`);
      if (result.elapsed) parts.push(`${result.elapsed} ms`);
      parts.push(result.stopped ? "stopped by you" : result.timeout ? "timed out" : result.error ? "error" : "exit");
      consoleMeta.hidden = false;
      consoleMeta.innerHTML = `<span>${icon(result.stopped || result.timeout || result.error ? "x" : "check")} ${parts.join(" · ")}</span>`;
    }
    flagOutput();
  }

  function resetRunControls() {
    stopTicker();
    runButton.disabled = false;
    runButton.innerHTML = `${icon("play")} <span>Run</span> <kbd>Ctrl ↵</kbd>`;
    stopButton.hidden = true;
  }

  function beginRunningUi() {
    setRunState("running", "Running");
    runButton.disabled = true;
    runButton.innerHTML = `${icon("timer")} <span>Running</span>`;
    stopButton.hidden = false;
    hasOutput = false;
    realOutput = false;
    consoleEl.innerHTML = `<div class="console-running" role="status"><span class="cr-bar" aria-hidden="true"></span><span>Running Python…</span></div>`;
    startTicker();
  }

  function inputFieldsDialog(source, currentText, { more = false } = {}) {
    const existing = inputLines(currentText);
    const calls = analyzeInputCalls(source);
    const minimum = more ? existing.length + 1 : calls.count;
    const { fields } = inputFields(source, existing, minimum);
    const intro = more
      ? "The script read all the values so far and asked for one more. Add it and the script runs again."
      : calls.count > 1
        ? `This script calls input() ${calls.count} times. Give one value for each prompt.`
        : "This script calls input(). Give one value for its prompt.";
    return inputDialog({
      title: more ? "More input needed" : "Input needed",
      intro,
      fields,
      confirm: more ? "Run again" : "Run with input",
    });
  }

  async function run() {
    if (session.busy) return;
    const source = editor.getValue();
    if (!source.trim()) {
      toast("Write something first — even one print()", { kind: "warn" });
      editor.focus();
      return;
    }
    let stdinValue = stdin.value;
    const inputPlan = analyzeInputCalls(source);
    const staleInput = inputPlan.count > 0 && inputConfirmedFor !== source;
    if (inputPlan.count > 0 && (staleInput || inputLines(stdinValue).length < inputPlan.count)) {
      const values = await inputFieldsDialog(source, stdinValue);
      if (values === null) {
        toast("Run cancelled. Press Run when you are ready to enter values.", { kind: "warn" });
        editor.focus();
        return;
      }
      stdinValue = joinInputLines(values);
      applyInputText(stdinValue);
      inputConfirmedFor = source;
    }
    const token = (runToken += 1);
    showPane("out");
    if (consoleMeta) consoleMeta.hidden = true;
    tone("run");
    beginRunningUi();
    let outcome = null;
    while (true) {
      outcome = await session.run({ code: source, stdin: stdinValue, timeout: 15000 });
      // A new run, a loaded example or a cleared editor owns the controls now.
      if (token !== runToken) return;
      if (outcome.status === "busy" || outcome.status === "stale") { resetRunControls(); return; }
      if (outcome.status === "changed") {
        resetRunControls();
        resetOutput("Code changed while it was running — press Run for the new version.");
        setRunState("changed", "Changed");
        toast("Code changed during the run — run again for the new version.", { kind: "warn" });
        return;
      }
      if (outcome.status === "error") {
        resetRunControls();
        resetOutput("Python could not start. Try Run again.");
        setRunState("error", "Error");
        return;
      }
      const attempt = outcome.result;
      if (attempt?.error && /EOFError/.test(attempt.error) && /asked for input/i.test(attempt.error)) {
        // A loop or helper may ask for more values than the static count.
        // Ask for one more and rerun instead of showing an EOFError traceback.
        resetRunControls();
        setRunState("idle", "Waiting for input");
        const values = await inputFieldsDialog(source, stdinValue, { more: true });
        if (token !== runToken) return;
        if (values === null) {
          resetOutput("Input cancelled. Press Run again to enter values.");
          setRunState("idle", "Idle");
          toast("Run cancelled. This script needs input.", { kind: "warn" });
          return;
        }
        stdinValue = joinInputLines(values);
        applyInputText(stdinValue);
        inputConfirmedFor = source;
        beginRunningUi();
        continue;
      }
      break;
    }
    resetRunControls();
    const result = outcome.result;
    printConsole(result);
    if (result.stopped) {
      setRunState("stopped", "Stopped");
      if (elapsed) elapsed.textContent = `${result.elapsed || 0} ms`;
      toast("Run stopped. Press Run when you are ready.", { kind: "warn" });
      return;
    }
    const finalState = result.timeout ? "stopped" : result.error ? "error" : "done";
    setRunState(finalState, result.timeout ? "Stopped" : result.error ? "Error" : "Done");
    if (elapsed) elapsed.textContent = result.elapsed ? `${result.elapsed} ms` : "";
    if (result.timeout) {
      toast("Stopped after 15 seconds — check for an endless loop.", { kind: "warn" });
      tone("warn");
    } else if (result.error) {
      tone("warn");
    } else {
      tone("done");
    }
  }

  function loadCode(next, label) {
    runToken += 1;
    session.cancel();
    resetRunControls();
    inputConfirmedFor = "";
    editor.setValue(next);
    setPlaygroundCode(next);
    resetOutput(`${label} loaded. Change one line, then press Run.`);
    showPane("out");
    editor.focus();
    if (label) toast(`${label} loaded`, { kind: "good" });
  }

  root.querySelector("#runCode")?.addEventListener("click", run);
  stopButton?.addEventListener("click", () => {
    if (!session.busy) return;
    tone("stop");
    session.stop();
    setRunState("stopped", "Stopping");
    stopButton.hidden = true;
    stopTicker();
  });

  root.querySelector("#clearPlay")?.addEventListener("click", () => {
    tone("pop");
    runToken += 1;
    session.cancel();
    resetRunControls();
    inputConfirmedFor = "";
    editor.setValue("");
    setPlaygroundCode("");
    resetOutput("Empty editor. Write something, then press Run.");
    editor.focus();
  });

  root.querySelector("#refinePlay")?.addEventListener("click", () => {
    openRefine({ prompt: "Review my code and find the most likely bug." });
  });

  root.querySelector("#copyPlay")?.addEventListener("click", async () => {
    const ok = await copyText(editor.getValue());
    tone(ok ? "copy" : "warn");
    toast(ok ? "Code copied" : "Could not copy", { kind: ok ? "good" : "bad" });
  });

  root.querySelector("#copyOut")?.addEventListener("click", async () => {
    const text = consoleEl.innerText.trim();
    if (!hasOutput || !realOutput || !text) {
      toast("There is no output to copy yet.", { kind: "warn" });
      return;
    }
    const ok = await copyText(text);
    tone(ok ? "copy" : "warn");
    toast(ok ? "Output copied" : "Could not copy", { kind: ok ? "good" : "bad" });
  });

  root.querySelector("#clearOut")?.addEventListener("click", () => {
    tone("pop");
    hasOutput = false;
    realOutput = false;
    consoleEl.innerHTML = emptyConsole();
    if (consoleMeta) { consoleMeta.hidden = true; consoleMeta.innerHTML = ""; }
    if (!session.busy) {
      setRunState("idle", "Idle");
      if (elapsed) elapsed.textContent = "";
    }
    if (activePane !== "out") showPane("out");
  });

  root.querySelectorAll("[data-pane]").forEach((tab) => {
    tab.addEventListener("click", () => showPane(tab.dataset.pane));
  });

  root.querySelectorAll("[data-example]").forEach((button) => {
    button.addEventListener("click", async () => {
      const example = EXAMPLES[Number(button.dataset.example)];
      const current = editor.getValue();
      const ownCode = current.trim() && current.trim() !== STARTER.trim() && current.trim() !== example.code.trim();
      if (ownCode) {
        // Do not throw away code the learner wrote. Ask first and mention snippets.
        const ok = await confirmDialog({
          title: "Load this example?",
          body: `The editor has your own code. Loading “${example.name}” replaces it. Save it as a snippet first if you want to keep it.`,
          confirm: "Load example",
        });
        if (!ok) return;
      }
      loadCode(example.code, example.name);
    });
  });

  root.querySelector("#saveSnippet")?.addEventListener("click", saveCurrentSnippet);

  async function saveCurrentSnippet() {
    const source = editor.getValue();
    if (!source.trim()) {
      toast("Nothing to save yet. Write a few lines first.", { kind: "warn" });
      editor.focus();
      return;
    }
    const fallback = (source.split("\n").find((line) => line.trim()) || "Snippet").replace(/^#\s*/, "").slice(0, 32);
    const name = await promptDialog({ title: "Save this snippet", label: "Name it", value: fallback, confirm: "Save snippet" });
    if (name === null) return;
    saveSnippet(name, source);
    renderSnippets();
    tone("save");
    toast("Snippet saved", { kind: "good" });
  }

  const onStudioKey = (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "s") {
      event.preventDefault();
      saveCurrentSnippet();
    }
  };
  root.addEventListener("keydown", onStudioKey);

  stdin.addEventListener("input", () => {
    applyInputText(stdin.value);
    inputConfirmedFor = editor.getValue();
  });

  function renderSnippets() {
    const list = root.querySelector("#snippetList");
    const snippets = s.playground.snippets || [];
    const count = root.querySelector("#snippetCount");
    if (count) count.innerHTML = `${icon("bookmark")} ${snippets.length} saved`;
    if (!snippets.length) {
      list.innerHTML = `<div class="studio-empty"><span class="se-ico">${icon("bookmark")}</span><b>No snippets yet</b><p>Run something you like, then press Save snippet or Ctrl+S. It appears here.</p></div>`;
      return;
    }
    list.innerHTML = snippets.map((snippet) => {
      const firstLine = snippet.code.split("\n").find((line) => line.trim()) || "(empty)";
      return `
        <div class="snippet-card">
          <button class="snip-open" type="button" data-load="${snippet.id}" aria-label="Load ${esc(snippet.name)}">
            <span class="snip-top"><b>${esc(snippet.name)}</b><small>${new Date(snippet.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · ${snippet.code.split("\n").length} lines</small></span>
            <code class="snip-preview">${esc(firstLine.trim().slice(0, 60))}</code>
          </button>
          <button class="snip-del" type="button" data-del="${snippet.id}" aria-label="Delete ${esc(snippet.name)}">${icon("trash")}</button>
        </div>`;
    }).join("");
    list.querySelectorAll("[data-load]").forEach((button) => {
      button.addEventListener("click", () => {
        const snippet = (s.playground.snippets || []).find((item) => item.id === button.dataset.load);
        if (!snippet) return;
        loadCode(snippet.code, snippet.name);
      });
    });
    list.querySelectorAll("[data-del]").forEach((button) => {
      button.addEventListener("click", () => {
        deleteSnippet(button.dataset.del);
        renderSnippets();
        toast("Snippet deleted", { kind: "warn" });
      });
    });
  }

  updateInputCount();
  renderSnippets();

  return () => {
    stopTicker();
    root.removeEventListener("keydown", onStudioKey);
    if (session.busy) session.stop();
    session.dispose();
    unsub();
    editor.destroy();
  };
}
