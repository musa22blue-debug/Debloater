// Static helpers for Godot project work. These do NOT run Godot or GDScript.
// They check real project file structure and run honest text-pattern checks on
// learner code so the workspace can give useful feedback offline. The UI must
// always say clearly that this is a static check, not engine execution.

export const ENGINE_NOTICE = "Static check only: these pattern checks inspect your text. They do not run GDScript or Godot. Press F6 in Godot on your PC to test the real game.";

// Godot 3 constructs that do not parse in Godot 4.
const GODOT3_RULES = [
  { re: /(^|[^\w@])export\s+var\b/m, message: "Old Godot 3 'export var' found. Godot 4 uses @export var." },
  { re: /(^|[^\w@])onready\s+var\b/m, message: "Old Godot 3 'onready var' found. Godot 4 uses @onready var." },
  { re: /\byield\s*\(/, message: "Old Godot 3 'yield()' found. Godot 4 uses await." },
  { re: /\bKinematicBody2D\b/, message: "KinematicBody2D is Godot 3. Godot 4 uses CharacterBody2D." },
  { re: /\bKinematicBody3D\b/, message: "KinematicBody3D is Godot 3. Godot 4 uses CharacterBody3D." },
];

/** Remove comments and string literals so bracket and indent checks ignore them. */
function stripNoise(source) {
  let out = "";
  let i = 0;
  let quote = "";
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (quote) {
      if (ch === "\\") { i += 2; continue; }
      if (ch === quote) { quote = ""; out += " "; i += 1; continue; }
      if (ch === "\n") { out += "\n"; i += 1; continue; }
      i += 1;
      continue;
    }
    if (ch === "#") {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "\"" || ch === "'") { quote = ch; out += " "; i += 1; continue; }
    out += ch;
    i += 1;
  }
  return out;
}

/** Basic GDScript structure problems that do not need the engine. */
export function gdscriptProblems(source) {
  const text = String(source ?? "");
  const problems = [];
  if (!text.trim()) return ["No code yet. Write or paste your GDScript first."];

  if (/\r/.test(text)) problems.push("Windows line endings (CR) found. Use plain newlines so the Godot parser reads indentation cleanly.");
  if (!/^\s*(extends|class_name)\b/m.test(text)) problems.push("Start with 'extends Node' (or another node type) or 'class_name' so Godot knows what this script is.");

  const lines = text.split("\n");
  const spaceIndents = lines.filter((line) => /^ +\S/.test(line) && !/^ +$/.test(line));
  if (spaceIndents.length && !lines.some((line) => /^\t+\S/.test(line))) {
    problems.push("Indentation uses spaces. GDScript projects here use tabs; press Tab for each indent level.");
  } else if (spaceIndents.length) {
    problems.push("Mixed indentation: some lines start with spaces and others with tabs. Use tabs only.");
  }

  for (const rule of GODOT3_RULES) {
    if (rule.re.test(text)) problems.push(rule.message);
  }

  // Bracket balance outside strings and comments.
  const clean = stripNoise(text);
  const pairs = { ")": "(", "]": "[", "}": "{" };
  const stack = [];
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (ch === "(" || ch === "[" || ch === "{") stack.push({ ch, line: clean.slice(0, i).split("\n").length });
    else if (pairs[ch]) {
      const top = stack.pop();
      if (!top || top.ch !== pairs[ch]) {
        problems.push(`Unmatched '${ch}' on line ${clean.slice(0, i).split("\n").length}. Check bracket pairs.`);
        break;
      }
    }
  }
  if (stack.length) problems.push(`Unclosed '${stack[stack.length - 1].ch}' from line ${stack[stack.length - 1].line}. Check bracket pairs.`);
  return problems;
}

function checkRow(check, regex, source) {
  let hit = false;
  if (regex) {
    try { hit = regex.test(source); } catch { hit = false; }
  }
  const ok = check.forbidden !== undefined ? !hit : hit;
  return { id: check.id, label: check.label, ok, hint: check.hint || "" };
}

/**
 * Run project.staticChecks against GDScript text.
 * Each check has either { pattern, flags? } (must appear) or { forbidden, flags? } (must not appear).
 * Returns { ok, passed, problems, engineNotice, passedCount, total }.
 */
export function validateGdscript(source, checks = []) {
  const text = String(source ?? "");
  const problems = gdscriptProblems(text);
  const passed = (Array.isArray(checks) ? checks : []).map((check) => {
    if (check.forbidden !== undefined) {
      const flags = check.flags || "";
      return checkRow(check, new RegExp(check.forbidden, flags), text);
    }
    const flags = check.flags || "";
    let regex = null;
    try { regex = new RegExp(check.pattern, flags); } catch { regex = null; }
    return checkRow(check, regex, text);
  });
  const passedCount = passed.filter((row) => row.ok).length;
  const allChecksPass = passedCount === passed.length;
  return {
    ok: problems.length === 0 && allChecksPass,
    passed,
    problems,
    engineNotice: ENGINE_NOTICE,
    passedCount,
    total: passed.length,
  };
}

/**
 * Light structural check of real Godot project files ({ path, content }).
 * Verifies project.godot basics and that scenes/scripts they point at exist.
 */
export function checkGodotFiles(files = []) {
  const problems = [];
  if (!Array.isArray(files) || !files.length) return { ok: false, problems: ["Project has no files."] };
  const byPath = new Map();
  for (const file of files) {
    if (!file || typeof file.path !== "string" || typeof file.content !== "string") {
      problems.push("Every project file needs a path and text content.");
      continue;
    }
    if (file.path.startsWith("/") || file.path.includes("..") || /^[A-Za-z]:/.test(file.path)) {
      problems.push(`Unsafe project path: ${file.path}`);
    }
    if (byPath.has(file.path)) problems.push(`Duplicate project file: ${file.path}`);
    byPath.set(file.path, file.content);
  }
  const project = byPath.get("project.godot");
  if (!project) {
    problems.push("project.godot is missing.");
  } else {
    if (!/config_version\s*=\s*5\b/.test(project)) problems.push("project.godot must use config_version=5 (Godot 4).");
    if (!/config\/features\s*=\s*PackedStringArray\([^)]*"4\./.test(project)) problems.push("project.godot config/features must name a Godot 4 version.");
    if (!/renderer\/rendering_method\s*=\s*"gl_compatibility"/.test(project)) problems.push("project.godot should set the GL Compatibility renderer for broad hardware support.");
    const main = project.match(/run\/main_scene\s*=\s*"res:\/\/([^"]+)"/);
    if (!main) problems.push("project.godot must set run/main_scene.");
    else if (!byPath.has(main[1])) problems.push(`Main scene res://${main[1]} is not in the project files.`);
  }
  for (const [path, content] of byPath) {
    if (/\.tscn$/.test(path)) {
      if (!/^\[gd_scene\b[^\]]*format=3/m.test(content)) problems.push(`${path} must start with a Godot 4 gd_scene header (format=3).`);
      const refs = [...content.matchAll(/path="res:\/\/([^"]+)"/g)].map((match) => match[1]);
      for (const ref of refs) if (!byPath.has(ref)) problems.push(`${path} points to missing file res://${ref}.`);
    }
    if (/\.gd$/.test(path)) {
      const issues = gdscriptProblems(content);
      for (const issue of issues) problems.push(`${path}: ${issue}`);
    }
  }
  return { ok: problems.length === 0, problems };
}
