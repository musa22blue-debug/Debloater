// Real Python in the browser, isolated in a Web Worker so a runaway loop can be stopped.
import { clamp } from "./util.js";

// Pyodide 0.26.4 ships inside the app under assets/pyodide/, so Python starts
// offline and never waits for a CDN. The trailing slash is required by loadPyodide.
const INDEX_URL = new URL("../assets/pyodide/", import.meta.url).href;
const OUTPUT_LIMIT = 20000;

const PRELUDE = `
import io, sys, json, traceback, builtins

OUTPUT_LIMIT = ${OUTPUT_LIMIT}

class _CappedIO(io.StringIO):
    """Keep a runaway print loop from filling the page with output."""
    def __init__(self):
        super().__init__()
        self.truncated = False

    def write(self, text):
        if not isinstance(text, str):
            text = str(text)
        if self.truncated:
            return len(text)
        remaining = OUTPUT_LIMIT - self.tell()
        if remaining <= 0:
            self.truncated = True
            return len(text)
        if len(text) > remaining:
            super().write(text[:remaining])
            self.truncated = True
        else:
            super().write(text)
        return len(text)

def _run_student(source, stdin_text, checks_json):
    ns = {"__name__": "__main__"}
    out = _CappedIO()
    err = _CappedIO()
    lines = stdin_text.splitlines()
    cursor = [0]

    def fake_input(prompt=""):
        out.write(str(prompt))
        if cursor[0] >= len(lines):
            raise EOFError("This program asked for input. Put one value per line in the Input box, then run again.")
        value = lines[cursor[0]]
        cursor[0] += 1
        out.write(value)
        out.write("\\n")
        return value

    real_input, real_out, real_err = builtins.input, sys.stdout, sys.stderr
    builtins.input = fake_input
    sys.stdout, sys.stderr = out, err
    error = ""
    try:
        exec(compile(source, "<your code>", "exec"), ns)
    except BaseException:
        error = traceback.format_exc()
    finally:
        builtins.input, sys.stdout, sys.stderr = real_input, real_out, real_err

    stdout = out.getvalue()
    stderr = err.getvalue()
    if out.truncated:
        stdout = stdout.rstrip("\\n") + f"\\n[Output truncated at {OUTPUT_LIMIT:,} characters]"
    if err.truncated:
        stderr = stderr.rstrip("\\n") + f"\\n[Error output truncated at {OUTPUT_LIMIT:,} characters]"
    results = []
    for check in json.loads(checks_json):
        ns["OUT"] = stdout
        ns["SOURCE"] = source
        try:
            exec(compile(check.get("test", ""), "<check>", "exec"), ns)
            results.append({"name": check.get("name", "Check"), "passed": True, "message": ""})
        except BaseException as exc:
            results.append({"name": check.get("name", "Check"), "passed": False, "message": str(exc)})

    return json.dumps({"stdout": stdout, "stderr": stderr, "error": error, "checks": results})
`;

const WORKER_SOURCE = `
let pyodide = null;
let ready = false;

self.onmessage = async function (event) {
  var msg = event.data || {};
  if (msg.type === "load") {
    try {
      importScripts(msg.url);
      pyodide = await loadPyodide({ indexURL: msg.indexURL });
      await pyodide.runPythonAsync(${JSON.stringify(PRELUDE)});
      ready = true;
      self.postMessage({ type: "ready" });
    } catch (err) {
      self.postMessage({ type: "load-error", message: String((err && err.message) || err) });
    }
    return;
  }
  if (msg.type === "run") {
    if (!ready) {
      self.postMessage({ type: "result", id: msg.id, elapsed: 0, payload: { stdout: "", stderr: "", error: "Python is not ready yet.", checks: [] } });
      return;
    }
    try {
      var call = "_run_student(" + JSON.stringify(msg.code) + "," + JSON.stringify(msg.stdin || "") + "," + JSON.stringify(JSON.stringify(msg.checks || [])) + ")";
      var raw = await pyodide.runPythonAsync(call);
      var payload = JSON.parse(raw);
      self.postMessage({ type: "result", id: msg.id, elapsed: Date.now() - msg.startedAt, payload: payload });
    } catch (err) {
      self.postMessage({ type: "result", id: msg.id, elapsed: Date.now() - msg.startedAt, payload: { stdout: "", stderr: "", error: "Python crashed: " + String((err && err.message) || err), checks: [] } });
    }
  }
};
`;

class PythonRunner {
  constructor() {
    this.worker = null;
    this.ready = false;
    this.loading = null;
    this.loadAbort = null;
    this.active = null;
    this.queue = [];
    this.starting = false;
    this.seq = 0;
    this.state = "idle";
    this.listeners = new Set();
    this.lastError = "";
  }

  onStatus(fn) {
    this.listeners.add(fn);
    fn(this.state, this.lastError);
    return () => this.listeners.delete(fn);
  }

  emit(state, message = "") {
    this.state = state;
    this.lastError = state === "error" ? message : "";
    for (const fn of this.listeners) {
      try { fn(state, message); } catch (err) { /* a listener must not break the runner */ }
    }
  }

  ensure() {
    if (this.ready && this.worker) return Promise.resolve();
    if (this.loading) return this.loading;
    this.emit("loading", "Waking up Python…");
    let worker;
    let workerUrl = "";
    try {
      workerUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
      worker = new Worker(workerUrl);
    } catch (err) {
      if (workerUrl) URL.revokeObjectURL(workerUrl);
      const error = new Error(`Python could not start in this browser: ${err.message || err}`);
      this.emit("error", error.message);
      return Promise.reject(error);
    }
    this.worker = worker;
    this.workerUrl = workerUrl;
    let abortLoad = () => {};
    const loading = new Promise((resolve, reject) => {
      let settled = false;
      const settle = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.loading === loading) this.loading = null;
        if (this.loadAbort === abortLoad) this.loadAbort = null;
        fn(value);
      };
      // stop() can cancel the load itself, so a Stop during the first download
      // settles the waiting task at once instead of freezing the Run button.
      abortLoad = () => {
        const error = new Error("Python stopped while starting.");
        error.aborted = true;
        settle(reject, error);
      };
      const timer = setTimeout(() => {
        this.fail(new Error("The bundled Python engine took too long to start. Reload the app and try again."));
        settle(reject, new Error("Python load timed out"));
      }, 120000);

      worker.onmessage = (event) => {
        if (this.worker !== worker) return;
        const msg = event.data || {};
        if (msg.type === "ready") {
          this.ready = true;
          this.emit("ready", "Python ready");
          settle(resolve);
          return;
        }
        if (msg.type === "load-error") {
          const error = new Error(`The bundled Python engine could not start${msg.message ? `: ${msg.message}` : ""}`);
          this.fail(error);
          settle(reject, error);
          return;
        }
        if (msg.type === "result") this.receive(msg);
      };
      worker.onerror = (event) => {
        const message = event.message || "The Python worker failed";
        const error = new Error(message);
        if (!settled) {
          this.fail(error);
          settle(reject, error);
          return;
        }
        if (this.worker !== worker) return;
        const active = this.active;
        this.fail(error);
        if (!active) return;
        clearTimeout(active.timer);
        this.active = null;
        active.resolve(this.failure(`Python stopped: ${message}`, active.checks));
        this.drainQueue("A previous Python run failed. Run again.");
      };
      worker.postMessage({ type: "load", indexURL: INDEX_URL, url: `${INDEX_URL}pyodide.js` });
    });
    this.loading = loading;
    this.loadAbort = abortLoad;
    return loading;
  }

  fail(error) {
    this.ready = false;
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
    this.emit("error", error.message);
  }

  receive(msg) {
    const active = this.active;
    if (!active || active.id !== msg.id) return;
    clearTimeout(active.timer);
    this.active = null;
    active.resolve({ ...(msg.payload || {}), elapsed: msg.elapsed || 0, timeout: false });
    if (this.queue.length) this.pump();
    else this.emit("ready", "Python ready");
  }

  run({ code, stdin = "", checks = [], timeout = 15000 }) {
    return new Promise((resolve) => {
      this.queue.push({ code, stdin, checks, timeout, resolve });
      this.pump();
    });
  }

  async pump() {
    if (this.active || this.starting || !this.queue.length) return;
    this.starting = true;
    const task = this.queue.shift();
    try {
      await this.ensure();
    } catch (err) {
      this.starting = false;
      if (err && err.aborted) {
        task.resolve({
          ...this.failure("Run stopped by you. Press Run to try again.", task.checks),
          stopped: true,
        });
      } else {
        task.resolve(this.failure(err.message, task.checks));
      }
      this.pump();
      return;
    }
    this.starting = false;
    if (!this.ready || !this.worker) {
      task.resolve(this.failure("Python is not available right now.", task.checks));
      this.pump();
      return;
    }
    this.start(task);
  }

  start(task) {
    const id = (this.seq += 1);
    const started = Date.now();
    const limit = clamp(task.timeout, 3000, 30000);
    this.emit("running", "Running…");
    this.active = { ...task, id, started };
    this.active.timer = setTimeout(() => {
      const current = this.active;
      if (!current || current.id !== id) return;
      this.hardReset();
      current.resolve(this.failure(
        `Stopped after ${Math.round(limit / 1000)} seconds. That usually means an infinite loop — check that something inside while changes.`,
        task.checks, Date.now() - started, true,
      ));
      // Only the hung run failed. A run queued while it was stuck belongs to
      // the user's next attempt, so let it start on the fresh worker.
      if (this.queue.length) this.pump();
      else this.emit("idle", "Python was restarted after the timeout. The next run reloads it.");
    }, limit);
    try {
      this.worker.postMessage({ type: "run", id, code: task.code, stdin: task.stdin, checks: task.checks, startedAt: started });
    } catch (err) {
      clearTimeout(this.active.timer);
      this.active = null;
      task.resolve(this.failure(err.message || "Could not start Python.", task.checks));
      this.hardReset();
      this.pump();
    }
  }

  /** Stop the run the user is watching. The next run starts a fresh worker. */
  stop() {
    const active = this.active;
    this.hardReset();
    this.drainQueue("Run stopped. Press Run to try again.");
    if (active) {
      active.resolve({ ...this.failure("Run stopped by you. Press Run to try again.", active.checks, Date.now() - active.started), stopped: true });
    }
    this.emit("idle", "Python stopped. The next run reloads it.");
  }

  failure(message, checks = [], elapsed = 0, timeout = false) {
    return {
      stdout: "",
      stderr: "",
      error: message,
      checks: (checks || []).map((check) => ({ name: check.name, passed: false, message: `Not checked: ${message}` })),
      elapsed,
      timeout,
    };
  }

  drainQueue(message) {
    const waiting = this.queue.splice(0);
    for (const task of waiting) task.resolve(this.failure(message, task.checks));
  }

  hardReset() {
    if (this.active?.timer) clearTimeout(this.active.timer);
    this.active = null;
    const abortLoad = this.loadAbort;
    this.loadAbort = null;
    if (this.worker) this.worker.terminate();
    this.worker = null;
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
    this.ready = false;
    this.loading = null;
    if (abortLoad) abortLoad();
  }
}

export const runner = new PythonRunner();
