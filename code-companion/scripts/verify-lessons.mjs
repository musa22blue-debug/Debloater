// Verify the curriculum by running it:
//   1. every lesson code example that shows an output must print that output;
//   2. every Python practice solution must run and pass all practice checks.
// Usage: npm run test:lessons (needs Python 3 on PATH, or set PYTHON=/path/to/python).
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LESSONS } from "../js/data/lessons/index.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dir = mkdtempSync(join(tmpdir(), "cc-lessons-"));
let status = 1;

try {
  const blocks = [];
  for (const lesson of LESSONS) {
    (lesson.body || []).forEach((block, index) => {
      if (block.t === "code" && block.run !== false && block.lang !== "gdscript" && block.output) {
        blocks.push({ id: `${lesson.id}:${index}`, title: block.title || "", source: block.source, output: block.output });
      }
    });
  }
  const practices = LESSONS.map((lesson) => ({
    id: lesson.id,
    solution: lesson.practice.solution,
    checks: lesson.practice.checks,
  }));
  writeFileSync(join(dir, "codeblocks.json"), JSON.stringify(blocks));
  writeFileSync(join(dir, "practices.json"), JSON.stringify(practices));

  const requested = process.env.PYTHON;
  const candidates = requested ? [requested] : (process.platform === "win32" ? ["python", "py"] : ["python3", "python"]);
  let result = null;
  let used = "";
  for (const python of candidates) {
    const attempt = spawnSync(python, ["--version"], { stdio: "ignore" });
    if (!attempt.error && attempt.status === 0) {
      used = python;
      result = spawnSync(python, [join(ROOT, "scripts", "verify-lessons.py"), join(dir, "codeblocks.json"), join(dir, "practices.json")], { stdio: "inherit" });
      break;
    }
  }
  if (!result) {
    console.error(`Python 3 was not found (${candidates.join(", ")}). Install Python 3 or set PYTHON.`);
  } else if (result.error) {
    console.error(`Could not start ${used}: ${result.error.message}`);
  } else {
    status = result.status ?? 1;
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(status);
