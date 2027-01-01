// One owner for editor runs: busy state, sequence, stale results and cleanup.
import { runner } from "./runner.js";

export function createRunSession(editor, engine = runner) {
  let seq = 0;
  let alive = true;
  let busy = false;

  return {
    get busy() {
      return busy;
    },
    async run({ code, stdin = "", checks = [], timeout = 15000 }) {
      if (busy) return { status: "busy" };
      busy = true;
      const id = (seq += 1);
      editor.setBusy(true);
      let result;
      try {
        result = await engine.run({ code, stdin, checks, timeout });
      } catch (err) {
        if (alive && id === seq) {
          busy = false;
          editor.setBusy(false);
        }
        return { status: "error", error: err };
      }
      if (!alive || id !== seq) return { status: "stale", result };
      busy = false;
      editor.setBusy(false);
      if (editor.getValue() !== code) return { status: "changed", result };
      return { status: "done", result };
    },
    /** Stop the work itself, not only the result. */
    stop() {
      if (!busy) return;
      busy = false;
      editor.setBusy(false);
      engine.stop();
    },
    /** Abandon the current run and stop its worker, if one is busy. */
    cancel() {
      seq += 1;
      const wasBusy = busy;
      busy = false;
      editor.setBusy(false);
      if (wasBusy) engine.stop();
    },
    dispose() {
      alive = false;
      seq += 1;
      const wasBusy = busy;
      busy = false;
      if (wasBusy) engine.stop();
    },
  };
}
