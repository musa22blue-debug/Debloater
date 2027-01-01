// Contextual learning assistant for lessons: an annotated walkthrough of the
// real page, a code-and-diagram viewer, a written explanation, worked examples,
// curated videos and progressive hints. It highlights real elements rather than
// using screenshots, and every mode stays optional and keyboard accessible.
import { diagramFor } from "./diagrams.js";
import { guideFor } from "./data/lesson-guides.js";
import { videosForLesson } from "./data/lesson-videos.js";
import { copyText, esc, highlight, icon, md, toast, trap } from "./util.js";

const STORE_BASE = "python-studio.help.v1";

// Help prefs follow the signed-in local account so two people on one PC do not
// share unlocked hints or a chosen help mode.
function storeKey() {
  try {
    const who = (localStorage.getItem("code-companion.lastAccount") || "").replace(/[^a-zA-Z0-9_.-]/g, "");
    return who ? `${STORE_BASE}.${who}` : STORE_BASE;
  } catch {
    return STORE_BASE;
  }
}

export const HELP_MODES = [
  { id: "guide", label: "Guide", icon: "play" },
  { id: "diagram", label: "Diagrams", icon: "layers" },
  { id: "explain", label: "Explain", icon: "book" },
  { id: "examples", label: "Examples", icon: "code" },
  { id: "videos", label: "Videos", icon: "video" },
  { id: "hints", label: "Hints", icon: "bulb" },
];

const TRUE_MODES = new Set(HELP_MODES.map((mode) => mode.id));

/** Worked solution for the lesson practice, or null when none is written. */
export function workedSolution(lesson) {
  const practice = lesson && lesson.practice ? lesson.practice : {};
  const isGodot = lesson?.track === "godot" || practice.mode === "godot";
  let code = String(isGodot ? (practice.code || "") : (practice.solution || ""));
  // Setup lessons with no script fall back to their worked GDScript example.
  if (isGodot && !code.trim()) {
    const worked = (lesson.body || []).find((block) => block.t === "code" && /^Worked example:/.test(block.title || ""));
    if (worked) code = worked.source || "";
  }
  if (!code.trim()) return null;
  return {
    code,
    lang: isGodot ? "gdscript" : "python",
    label: isGodot ? "Reference GDScript for this lesson" : "Worked Python solution for this practice",
    isGodot,
  };
}

/* ---------- small text helpers ---------- */

export function stripMd(value) {
  return String(value == null ? "" : value)
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/* ---------- Python error explanations ---------- */

const ERROR_GUIDE = {
  NameError: {
    what: "Python does not recognise a name you used.",
    fix: "Check the spelling and capital letters. Text needs quotes; a variable must be created before it is read.",
    tip: "print(hello) looks for a variable named hello. print(\"hello\") prints the word.",
  },
  UnboundLocalError: {
    what: "A variable inside a function was used before a value was given to it.",
    fix: "Assign the variable in the function before you read it, or pass it in as a parameter.",
    tip: "If a function assigns to a name anywhere, Python treats that name as local for the whole function.",
  },
  SyntaxError: {
    what: "Python could not read the line as valid code.",
    fix: "Look just before the reported spot: a missing bracket, quote or colon, or a keyword spelled wrongly.",
    tip: "Print or type the line again slowly. Count the opening and closing brackets.",
  },
  IndentationError: {
    what: "The indentation does not line up with a block above it.",
    fix: "Lines inside if, for, def and similar blocks need the same indent. Use 4 spaces per level, never mix tabs and spaces.",
    tip: "Every line after a colon that ends a block header must be indented.",
  },
  TabError: {
    what: "Tabs and spaces are mixed in the same block.",
    fix: "Replace tabs with 4 spaces in the indented lines.",
    tip: "The editor indents with spaces when you press Tab.",
  },
  TypeError: {
    what: "An operation received a value of the wrong type.",
    fix: "Check the types on that line. Text and numbers cannot be added with +; convert one with int(), float() or str().",
    tip: "input() returns text. Convert it before maths.",
  },
  ValueError: {
    what: "The value has the right type but the wrong content.",
    fix: "Check what was passed in. int(\"abc\") and float(\"1.2.3\") cannot be converted.",
    tip: "Print the value just before the line to see what it holds.",
  },
  ZeroDivisionError: {
    what: "A number was divided by zero.",
    fix: "Check the divisor before dividing. If it can be zero, test it with an if or try/except.",
    tip: "Modulo % by zero gives the same error.",
  },
  IndexError: {
    what: "A list or string index is outside its range.",
    fix: "Indexes start at 0 and end at length - 1. Print len(items) and check the index.",
    tip: "The last item is items[-1] or items[len(items) - 1].",
  },
  KeyError: {
    what: "A dictionary does not contain that key.",
    fix: "Check the spelling of the key. Use d.get(key, default) when the key may not exist.",
    tip: "Print list(d.keys()) to see what the dictionary really holds.",
  },
  AttributeError: {
    what: "That value has no such method or property.",
    fix: "Check the value type. None and strings do not have list methods such as append.",
    tip: "Lists have append; strings have split, strip, lower and upper.",
  },
  FileNotFoundError: {
    what: "Python could not find a file at that path.",
    fix: "Check the file name and folder. In the browser playground, files exist only for the current run.",
    tip: "Print the path and compare every character with the real file.",
  },
  ModuleNotFoundError: {
    what: "Python could not find that module.",
    fix: "Check the spelling. In the browser playground only modules bundled with Python are available.",
    tip: "Install extra packages on your own computer, not in the playground.",
  },
  AssertionError: {
    what: "An assert check failed.",
    fix: "Read the message next to the assertion. The value did not match what the check expects.",
    tip: "Print the value just before the assert to compare it with the expected value.",
  },
  RecursionError: {
    what: "A function called itself too many times without stopping.",
    fix: "Add a base case that returns before the recursive call, and check the argument moves toward it.",
    tip: "Every recursive function needs a path that does not call itself.",
  },
  EOFError: {
    what: "The program asked for input, but there was no input left to read.",
    fix: "Add one line of input for every input() call in the practice Input, or remove the extra input() call.",
    tip: "Count the input() calls in the code.",
  },
  OverflowError: {
    what: "A number became too large to calculate.",
    fix: "Check the loop or calculation that grows the number; it probably never stops.",
    tip: "Look for powers or multiplications inside a loop without an end.",
  },
};

export function explainPythonError(text) {
  const raw = String(text || "");
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return null;
  const last = lines[lines.length - 1];
  const match = last.match(/^([A-Za-z_][A-Za-z0-9_.]*(?:Error|Exception|Interrupt|Exit))\s*:?\s*(.*)$/);
  if (!match) return null;
  const type = match[1].split(".").pop();
  const message = match[2] || "";
  const lineMatch = raw.match(/<your code>", line (\d+)/) || raw.match(/line (\d+)/);
  const line = lineMatch ? Number(lineMatch[1]) : null;
  const entry = ERROR_GUIDE[type] || {
    what: "Python stopped with this error.",
    fix: "Read the message, find the reported line, and check the values used on that line.",
    tip: "Change one thing, then run again.",
  };
  return { type, message, line, what: entry.what, fix: entry.fix, tip: entry.tip, raw: last };
}

/* ---------- code parsing for annotations and walkthrough tokens ---------- */

const KEYWORD_DETAIL = {
  def: "def starts a function definition. Python records the name and the body now; the body runs only when the function is called.",
  func: "func starts a function definition in GDScript. The body runs when another function calls it.",
  return: "return sends a value back to the caller and stops the function at once.",
  for: "for repeats the indented body once for each item in the sequence.",
  while: "while repeats the body for as long as the condition stays true.",
  if: "if runs the indented body only when the condition is true.",
  elif: "elif checks another condition when the earlier ones were false.",
  else: "else runs when none of the conditions above was true.",
  import: "import loads a module so the program can use its tools.",
  from: "from chooses names from a module so they can be used directly.",
  class: "class defines a new type with its own data and methods.",
  try: "try marks code that may raise an error.",
  except: "except catches a named error so the program can recover.",
  finally: "finally runs whether or not an error happened.",
  with: "with opens a resource and closes it when the block ends.",
  var: "var declares a variable in GDScript.",
  const: "const declares a value that cannot change.",
  extends: "extends names the built-in node type this script is attached to.",
  signal: "signal declares an event that other nodes can connect to.",
  await: "await pauses this function until the signal or timer finishes.",
  and: "and is true only when both sides are true.",
  or: "or is true when at least one side is true.",
  not: "not turns True into False and False into True.",
  in: "in checks membership in a sequence or dictionary.",
  pass: "pass does nothing; it is a placeholder where Python needs a line.",
  break: "break leaves the loop immediately.",
  continue: "continue skips to the next turn of the loop.",
  None: "None is Python's value for 'nothing here'.",
  True: "True is a boolean value.",
  False: "False is a boolean value.",
  as: "as gives an imported name a local nickname.",
  raise: "raise reports an error on purpose.",
  lambda: "lambda makes a small unnamed function in one expression.",
  is: "is checks whether two names point at the very same object.",
  yield: "yield produces the next value of a generator.",
  global: "global lets a function change a module-level name.",
  match: "match compares one value against several patterns.",
};

const CALL_DETAIL = {
  print: "print() shows values as text. The values inside the brackets are its arguments.",
  input: "input() asks the user for a line of text. It always returns a string, so convert it before maths.",
  len: "len() counts the items in a sequence such as a string, list or dictionary.",
  range: "range() builds a sequence of numbers for a loop. range(5) gives 0, 1, 2, 3, 4.",
  int: "int() converts a value to a whole number.",
  str: "str() converts a value to text.",
  float: "float() converts a value to a decimal number.",
  sum: "sum() adds every number in a sequence.",
  sorted: "sorted() returns a new sorted list and leaves the original alone.",
  enumerate: "enumerate() gives both the position and the value in a loop.",
  zip: "zip() pairs items from two sequences until the shorter one ends.",
  min: "min() returns the smallest item.",
  max: "max() returns the largest item.",
  abs: "abs() returns the distance from zero.",
  round: "round() rounds a number to the nearest whole number or chosen decimal place.",
  type: "type() tells you the type of a value.",
  list: "list() makes a list from a sequence.",
  dict: "dict() makes a dictionary from key and value pairs.",
  open: "open() opens a file so the program can read or write it.",
  append: "append() adds one item to the end of a list.",
  split: "split() breaks a string into a list of parts.",
  join: "join() connects a list of strings into one string.",
  get: "get() reads a dictionary key and returns a default when the key is missing.",
  items: "items() gives the key and value pairs of a dictionary.",
  move_and_slide: "move_and_slide() moves the body with its current velocity and stops at solid objects.",
  queue_free: "queue_free() removes the node safely at the end of the frame.",
  create_tween: "create_tween() makes a tween that animates properties over time.",
  instantiate: "instantiate() makes a new copy of a scene.",
  add_child: "add_child() puts a node into the scene tree.",
};

function scanLine(line) {
  const spans = [];
  let commentAt = -1;
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (ch === "#") { commentAt = i; break; }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === "\\") { j += 2; continue; }
        if (line[j] === quote) { j += 1; break; }
        j += 1;
      }
      spans.push({ start: i, end: Math.min(j, line.length), kind: "string" });
      i = j;
      continue;
    }
    i += 1;
  }
  if (commentAt >= 0) spans.push({ start: commentAt, end: line.length, kind: "comment" });
  return spans;
}

/**
 * Annotated parts of a short code example: keywords, function names,
 * parameters, calls, variables, strings, numbers and comments. Each part has
 * a plain-language explanation. Deterministic, no DOM needed.
 */
export function codeParts(source, lang = "python") {
  const text = String(source || "");
  const parts = [];
  const overlaps = (start, end) => parts.some((part) => start < part.end && end > part.start);
  const add = (start, end, kind, label, detail) => {
    if (end <= start || overlaps(start, end)) return;
    parts.push({ start, end, text: text.slice(start, end), kind, label, detail });
  };

  // Strings and comments first, line by line.
  let lineStartAt = 0;
  let triple = null;
  while (lineStartAt <= text.length) {
    const nextBreak = text.indexOf("\n", lineStartAt);
    const lineEndAt = nextBreak === -1 ? text.length : nextBreak;
    const line = text.slice(lineStartAt, lineEndAt);
    const trimmed = line.trimStart();
    if (triple) {
      const close = line.indexOf(triple);
      if (close >= 0) {
        add(lineStartAt, lineStartAt + close + 3, "string", "Docstring", "A triple-quoted string at the top of a file or function documents what it does. Python keeps it as a string and ignores it at run time.");
        triple = null;
      } else if (line.trim()) {
        add(lineStartAt + (line.length - trimmed.length), lineEndAt, "string", "Docstring text", "This line is part of a triple-quoted docstring. It explains the code to people.");
      }
      if (nextBreak === -1) break;
      lineStartAt = nextBreak + 1;
      continue;
    }
    if (trimmed.startsWith('"""') || trimmed.startsWith("'''")) {
      const delim = trimmed.startsWith('"""') ? '"""' : "'''";
      const rest = trimmed.slice(3);
      if (rest.includes(delim)) {
        add(lineStartAt + (line.length - trimmed.length), lineStartAt + (line.length - trimmed.length) + 3 + rest.indexOf(delim) + 3, "string", "Docstring", "A triple-quoted string documents what the code does.");
      } else {
        add(lineStartAt + (line.length - trimmed.length), lineEndAt, "string", "Docstring", "A triple-quoted string documents what the code does.");
        triple = delim;
      }
      if (nextBreak === -1) break;
      lineStartAt = nextBreak + 1;
      continue;
    }
    for (const span of scanLine(line)) {
      const start = lineStartAt + span.start;
      const end = lineStartAt + span.end;
      if (span.kind === "string") {
        add(start, end, "string", "Text string", "Text inside quotes is a string. Python keeps the characters exactly as written; it does not run them as code.");
      } else {
        add(start, end, "comment", "Comment", "A comment starts with #. Python ignores it; it explains the code to people reading it.");
      }
    }
    if (nextBreak === -1) break;
    lineStartAt = nextBreak + 1;
  }

  // Build a masked copy (strings and comments blanked) for the code scans.
  const chars = text.split("");
  for (const part of parts) {
    for (let i = part.start; i < part.end; i += 1) if (chars[i] !== "\n") chars[i] = " ";
  }
  const masked = chars.join("");

  // Function definitions: keyword, name and parameters.
  const defRe = /\b(def|func)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/g;
  let m;
  while ((m = defRe.exec(masked))) {
    const kw = m[1];
    const kwStart = m.index;
    add(kwStart, kwStart + kw.length, "keyword", `${kw} keyword`, KEYWORD_DETAIL[kw]);
    const nameStart = masked.indexOf(m[2], kwStart + kw.length);
    add(nameStart, nameStart + m[2].length, "name", "Function name", `"${m[2]}" is the function name. It is defined once here and called later by this name.`);
    const params = m[3];
    if (params.trim()) {
      const paramsStart = masked.indexOf(params, nameStart + m[2].length);
      add(paramsStart, paramsStart + params.length, "params", "Parameters", `Parameters are the names in the brackets: ${params.trim()}. They receive the values (called arguments) that are passed in when the function is called.`);
    }
  }

  // GDScript variable declarations.
  const gdVarRe = /\b(?:var|const)\s+([A-Za-z_]\w*)/g;
  while ((m = gdVarRe.exec(masked))) {
    const name = m[1];
    const nameStart = m.index + m[0].lastIndexOf(name);
    add(nameStart, nameStart + name.length, "variable", "Variable", `"${name}" is a variable name. The value on the right is stored under this name.`);
  }

  // Python assignments.
  const assignRe = /^([ \t]*)([A-Za-z_]\w*)\s*(?::\s*[^=\n]+)?=(?!=)/gm;
  while ((m = assignRe.exec(masked))) {
    const name = m[2];
    const nameStart = m.index + m[1].length;
    add(nameStart, nameStart + name.length, "variable", "Variable", `"${name}" is a variable name. The value on the right of = is stored under this name.`);
  }

  // Keywords.
  const kwRe = /\b(def|func|class|return|if|elif|else|for|while|in|import|from|as|try|except|finally|with|lambda|yield|global|assert|del|async|await|match|pass|break|continue|and|or|not|is|None|True|False|var|const|extends|signal|static|enum|when|null|true|false|self)\b/g;
  while ((m = kwRe.exec(masked))) {
    const kw = m[1];
    const start = m.index;
    if (kw === "def" || kw === "func") continue; // already added with the definition
    const detail = KEYWORD_DETAIL[kw] || (kw === "assert" ? "assert checks a condition and stops the program when it is false." : `"${kw}" is a keyword: Python gives it a fixed meaning, so do not use it as a variable name.`);
    add(start, start + kw.length, "keyword", `Keyword: ${kw}`, detail);
  }

  // Function calls (built in or user defined).
  const callRe = /\b([A-Za-z_]\w*)\s*\(/g;
  while ((m = callRe.exec(masked))) {
    const name = m[1];
    if (["if", "elif", "while", "for", "return", "def", "func", "and", "or", "not", "in", "is", "print"].includes(name) && parts.some((part) => part.start === m.index && part.kind === "keyword")) continue;
    if (parts.some((part) => part.start <= m.index && part.end >= m.index + name.length)) continue;
    const detail = CALL_DETAIL[name] || `${name}() calls a function. Anything inside the brackets is passed to it as arguments.`;
    add(m.index, m.index + name.length, "call", `Function call: ${name}()`, detail);
  }

  // Numbers.
  const numRe = /\b\d+(?:\.\d+)?\b/g;
  while ((m = numRe.exec(masked))) {
    add(m.index, m.index + m[0].length, "number", "Number", `The number ${m[0]} is a value the code can calculate with.`);
  }

  // 'print' is handled as a normal call; the special-case above only blocks
  // keyword spans from being read as calls, so make sure print is not skipped.
  const printRe = /\bprint\s*\(/g;
  while ((m = printRe.exec(masked))) {
    if (!parts.some((part) => part.start === m.index && part.kind === "call")) {
      add(m.index, m.index + 5, "call", "Function call: print()", CALL_DETAIL.print);
    }
  }

  return parts.sort((a, b) => a.start - b.start);
}

const CODE_CATEGORIES = [
  { kind: "keyword", label: "Keywords", hint: "Words with a fixed job, such as def, for, if and return." },
  { kind: "name", label: "Function name", hint: "The name a function is defined with." },
  { kind: "params", label: "Parameters", hint: "The inputs a function receives in its brackets." },
  { kind: "call", label: "Function calls", hint: "A function being used, with its arguments in brackets." },
  { kind: "variable", label: "Variables", hint: "Names that store a value." },
  { kind: "string", label: "Text strings", hint: "Text values inside quotes." },
  { kind: "number", label: "Numbers", hint: "Values the code can calculate with." },
  { kind: "comment", label: "Comments", hint: "Notes for people; Python skips them." },
];

export function buildCodeMap(source, lang = "python") {
  const parts = codeParts(source, lang);
  const categories = CODE_CATEGORIES.map((category) => {
    const matches = parts.filter((part) => part.kind === category.kind);
    if (!matches.length) return null;
    return {
      ...category,
      detail: matches[0].detail,
      examples: Array.from(new Set(matches.map((part) => part.text))).slice(0, 3),
      count: matches.length,
    };
  }).filter(Boolean);
  return { source: String(source || ""), lang, parts, categories };
}

function annotatedCodeHtml(source, parts) {
  let out = "";
  let cursor = 0;
  const safeParts = parts.filter((part) => part.end > cursor || part.start >= cursor ? true : true).sort((a, b) => a.start - b.start);
  for (const part of safeParts) {
    if (part.start < cursor) continue;
    out += esc(source.slice(cursor, part.start));
    out += `<mark class="lh-tok k-${part.kind}" data-kind="${part.kind}" tabindex="0" title="${esc(`${part.label}: ${part.detail}`)}">${esc(part.text)}</mark>`;
    cursor = part.end;
  }
  out += esc(source.slice(cursor));
  return out;
}

/* ---------- lesson guide steps ---------- */

function codeBlocksOf(lesson) {
  const blocks = [];
  (lesson.body || []).forEach((block, index) => {
    if (block.t === "code") blocks.push({ block, index, lang: block.lang === "gdscript" ? "gdscript" : "python" });
  });
  return blocks;
}

function stripNumbered(lines) {
  return lines.map((line, index) => ({ n: index + 1, text: line }));
}

/**
 * Ordered walkthrough steps for a lesson. Each step targets a real element on
 * the page; the view keeps only steps whose target exists.
 */
export function buildGuideSteps(lesson, { isGodot = false } = {}) {
  if (!lesson) return [];
  const guide = guideFor(lesson.id);
  const steps = [];
  const visual = diagramFor(lesson.id);
  const practice = lesson.practice || {};
  const blocks = codeBlocksOf(lesson);

  steps.push({
    id: "outcome",
    title: "What you will learn",
    text: `By the end of this lesson: ${lesson.outcome}${guide ? ` ${guide.why}` : ""}`,
    target: ".lesson-outcome",
    ask: `What is one thing you want to be able to do after this lesson?`,
    reveal: (lesson.objectives || []).map((item) => `- ${item}`).join("\n"),
  });

  steps.push({
    id: "visual",
    title: visual ? `Visual model: ${visual.title}` : "The big idea",
    text: visual ? visual.caption : `Read the big idea card first. It gives the whole lesson in about twenty seconds.`,
    target: visual ? ".lesson-figure" : ".big-idea",
  });

  if (guide) {
    steps.push({
      id: "why",
      title: "Why it matters",
      text: `${guide.why} ${guide.realWorld}`,
      target: ".bi-why",
      ask: "Where could you use this idea in a real program?",
      reveal: `${guide.realWorld} Remember: ${guide.remember}`,
    });
  }

  if (blocks.length) {
    const first = blocks.find((item) => item.block.run !== false) || blocks[0];
    const lang = first.lang;
    const blockTarget = `.code-block[data-block="${first.index}"]`;
    steps.push({
      id: "example",
      title: first.block.title ? `Worked example: ${first.block.title}` : "Worked example",
      text: `${first.block.caption || "Read the code from top to bottom, one line at a time."} ${isGodot ? "Copy it into the Godot editor when you reach the practice." : "Press Run to see the real output."}`,
      target: blockTarget,
    });
    const parts = codeParts(first.block.source, lang);
    const wanted = [];
    const takeKind = (kind, count = 1, filter = null) => {
      let added = 0;
      for (const part of parts) {
        if (part.kind !== kind) continue;
        if (filter && !filter(part)) continue;
        if (wanted.some((item) => item.start === part.start || item.text === part.text)) continue;
        wanted.push(part);
        added += 1;
        if (added >= count) break;
      }
    };
    takeKind("name", 1);
    takeKind("params", 1);
    takeKind("keyword", 2, (part) => /def|func|if|else|for|while|return|class|with|try/.test(part.text));
    takeKind("call", 2, (part) => Boolean(CALL_DETAIL[part.text]));
    takeKind("variable", 2);
    // A quoted argument is worth one step of its own: print() prints its argument.
    takeKind("string", 1);
    const maxTokens = isGodot ? 2 : 3;
    for (const part of wanted.slice(0, maxTokens)) {
      steps.push({
        id: `token-${part.start}`,
        title: part.label.toLowerCase().includes(part.text.toLowerCase())
          ? part.label
          : `${part.label}: ${part.text.length > 28 ? `${part.text.slice(0, 26)}…` : part.text}`,
        text: part.detail,
        target: blockTarget,
        token: { start: part.start, end: part.end },
      });
    }
    if (!isGodot && first.block.run !== false) {
      steps.push({
        id: "run",
        title: "Run it and compare",
        text: "Press Run. Read the output and compare it with what you expected. If it differs, find the line that explains the difference.",
        target: `${blockTarget} [data-run-code]`,
      });
    }
  }

  if (isGodot) {
    steps.push({
      id: "practice",
      title: practice.title || "Build it in Godot",
      text: `${stripMd(practice.brief || "")} Follow the steps, paste the code into Godot, and press F6. Tick each check only after you see it work.`,
      target: ".gd-practice",
      ask: practice.outcome ? "What should you see when it works?" : "Which check will you try first?",
      reveal: practice.outcome || (practice.checks || []).map((check, i) => `${i + 1}. ${stripMd(check)}`).join("\n"),
    });
  } else {
    steps.push({
      id: "practice",
      title: practice.title ? `Practice: ${practice.title}` : "Your turn to practise",
      text: `${stripMd(practice.brief || "")} Write the code in the editor and press Run. Every check runs real Python and tells you exactly what failed.`,
      target: ".practice",
      ask: "What do the checks test?",
      reveal: (practice.checks || []).map((check, i) => `${i + 1}. ${check.name}`).join("\n"),
    });
  }

  steps.push({
    id: "quiz",
    title: "Check yourself",
    text: "Answer the check question. Read the explanation even when you are right; a wrong answer shows why and opens your revision plan.",
    target: ".quiz",
  });

  steps.push({
    id: "teach",
    title: "Teach it back",
    text: "Explain the idea in your own words, in two sentences. If you can say it simply, you understand it.",
    target: ".teach-back",
  });

  steps.push({
    id: "finish",
    title: "Remember and finish",
    text: "Write one sentence in your notes about what changed in your understanding. Then mark the lesson complete.",
    target: ".notes-box",
    ask: "What is the one thing you will remember from this lesson?",
    reveal: guide ? guide.remember : lesson.outcome,
  });

  return steps;
}

/* ---------- progressive hints ---------- */

export function buildProgressiveHints(lesson) {
  const guide = guideFor(lesson.id);
  const practice = lesson.practice || {};
  const hints = (practice.hints || []).slice(0, 3);
  const isGodot = practice.mode === "godot";
  const checks = practice.checks || [];
  const out = [];

  out.push({
    title: "Nudge: connect it to the lesson",
    body: `This practice tests one idea: ${stripMd(lesson.outcome)}${guide ? ` Start from this: ${guide.remember}` : ""} Run the starter once before you change it, so you can see what it does now.`,
    points: [],
  });

  out.push({
    title: "Approach: the first move",
    body: hints[0] ? stripMd(hints[0]) : "Change one line, then press Run. Read the first failed check before changing anything else.",
    points: [],
  });

  const points3 = [];
  if (isGodot) {
    const steps = practice.steps || [];
    points3.push(...steps.slice(0, Math.ceil(steps.length / 2)).map((step) => stripMd(step)));
    if (hints[1]) points3.unshift(stripMd(hints[1]));
  } else {
    if (hints[1]) points3.push(stripMd(hints[1]));
    const starter = practice.starter || "";
    const todos = starter.split("\n").filter((line) => /#\s*(TODO|add|write|change|fix)/i.test(line)).map((line) => line.trim());
    if (todos.length) points3.push(`Lines in the starter that ask for work: ${todos.join(" | ")}`);
    points3.push(`The checks to satisfy: ${checks.map((check) => check.name).join("; ")}.`);
  }
  out.push({
    title: "Guided practice: the shape of the answer",
    body: isGodot ? "Do these steps in Godot first, then check the rest." : "These are the pieces you need. Build them one at a time and run after each change.",
    points: points3,
  });

  const points4 = [];
  if (isGodot) {
    points4.push(...stripNumbered((practice.steps || []).map((step) => stripMd(step))).map((step) => `${step.n}. ${step.text}`));
    if (practice.outcome) points4.push(`Result you should see: ${stripMd(practice.outcome)}`);
    if (checks.length) points4.push(`Self-checks: ${checks.map((check) => stripMd(check)).join(" | ")}`);
  } else {
    points4.push("1. Open the practice editor and read the starter line by line.");
    points4.push("2. Make the smallest change that addresses the first check, then press Run.");
    points4.push(`3. Read the check result carefully: ${checks.map((check, i) => `(${i + 1}) ${check.name}`).join(" ")}. A failed check names what is still missing.`);
    points4.push("4. If the output shows an error, use the error card under the output; it names the line and the fix.");
    points4.push("5. When every check passes, compare your code with the starter. Say out loud why your version works.");
    if (hints[2]) points4.push(`Extra note: ${stripMd(hints[2])}`);
  }
  out.push({
    title: "Full walkthrough: step by step",
    body: isGodot ? "Follow these steps in order. Stop as soon as the scene behaves as expected." : "No finished answer is printed here. Follow the plan; it teaches you to finish it yourself.",
    points: points4,
  });

  return out;
}

/* ---------- local preferences for the assistant ---------- */

function loadPrefs() {
  try {
    const raw = localStorage.getItem(storeKey());
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

function savePrefs(prefs) {
  try { localStorage.setItem(storeKey(), JSON.stringify(prefs)); } catch { /* storage can be blocked */ }
}

/* ---------- speech (optional) ---------- */

function canSpeak() {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
}

let activeSpeech = null;
let speechPaused = false;

function stopSpeech(onIdle) {
  try {
    if (canSpeak() && activeSpeech) window.speechSynthesis.cancel();
  } catch { /* speech can be unavailable */ }
  activeSpeech = null;
  speechPaused = false;
  if (typeof onIdle === "function") onIdle();
}

function speakText(text, onEnd) {
  if (!canSpeak()) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = 0.98;
    utterance.onend = () => { if (activeSpeech === utterance) activeSpeech = null; if (onEnd) onEnd(); };
    utterance.onerror = () => { if (activeSpeech === utterance) activeSpeech = null; if (onEnd) onEnd(); };
    activeSpeech = utterance;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    activeSpeech = null;
    return false;
  }
}

/* ---------- assistant dialog ---------- */

let activeHelp = null;

export function closeLessonHelp(restoreFocus = true) {
  if (activeHelp) activeHelp.close(restoreFocus);
}

export function openLessonHelp(options = {}) {
  const {
    lesson, root = document, trigger = null, sources = null, editor = null,
    mode: forcedMode = null, error: errorContext = null,
    onOpenVideo = null, onTryCode = null,
  } = options;
  if (!lesson) return null;
  closeLessonHelp(false);

  const isGodot = lesson.track === "godot" || (lesson.practice && lesson.practice.mode === "godot");
  const prefs = loadPrefs();
  const hintMap = prefs.hints && typeof prefs.hints === "object" ? prefs.hints : {};
  let mode = TRUE_MODES.has(forcedMode) ? forcedMode : (TRUE_MODES.has(prefs.mode) ? prefs.mode : "guide");
  if (forcedMode && !TRUE_MODES.has(forcedMode)) mode = "guide";

  const visual = diagramFor(lesson.id);
  const guide = guideFor(lesson.id);
  const blocks = codeBlocksOf(lesson);
  const steps = buildGuideSteps(lesson, { isGodot });
  const hintLevels = buildProgressiveHints(lesson);
  let guideSteps = [];
  let stepIndex = 0;
  let autoTimer = null;
  let autoOn = false;
  let trackUntil = 0;
  let trackFrame = 0;
  let closed = false;
  let trapOff = null;
  let speaking = false;
  let currentSpeech = "";
  let solutionOpen = false;

  const host = document.createElement("div");
  host.className = "lh-root";
  host.innerHTML = `
    <div class="lh-annot" data-lh-annot aria-hidden="true">
      <svg class="lh-annot-link" data-lh-link hidden aria-hidden="true" focusable="false">
        <defs><marker id="lh-annot-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"></path></marker></defs>
        <path class="lh-annot-path" marker-end="url(#lh-annot-arrow)" d=""></path>
      </svg>
      <div class="lh-annot-box"></div>
      <div class="lh-annot-token"></div>
      <div class="lh-annot-underline" data-lh-underline hidden></div>
      <div class="lh-annot-marker"></div>
      <div class="lh-annot-label" data-lh-label hidden></div>
    </div>
    <div class="overlay lh-overlay" data-lh-overlay>
      <div class="lh-dialog glass-strong" role="dialog" aria-label="Learning assistant for ${esc(lesson.title)}" tabindex="-1" data-lh-dialog>
        <div class="tool-head lh-head">
          <div class="tool-head-copy">
            <span class="tool-mark">${icon("help")}</span>
            <div>
              <h2>Learning assistant</h2>
              <p>${esc(lesson.title)} · Lesson ${String(lesson.number).padStart(2, "0")}</p>
            </div>
          </div>
          <button class="icon-btn" type="button" data-lh-close aria-label="Close the learning assistant">${icon("x")}</button>
        </div>
        <div class="lh-tabs" role="tablist" aria-label="Ways to learn this lesson">
          ${HELP_MODES.map((item) => `<button class="lh-tab" type="button" role="tab" id="lh-tab-${item.id}" aria-controls="lh-body" data-lh-mode="${item.id}" aria-selected="false" tabindex="-1">${icon(item.icon)}<span>${item.label}</span></button>`).join("")}
        </div>
        <div class="lh-body" id="lh-body" role="tabpanel" aria-labelledby="lh-tab-guide" tabindex="0" data-lh-body></div>
      </div>
    </div>`;
  document.body.appendChild(host);

  const overlay = host.querySelector("[data-lh-overlay]");
  const dialog = host.querySelector("[data-lh-dialog]");
  const body = host.querySelector("[data-lh-body]");
  const annot = host.querySelector("[data-lh-annot]");
  const annBox = host.querySelector(".lh-annot-box");
  const annToken = host.querySelector(".lh-annot-token");
  const annMarker = host.querySelector(".lh-annot-marker");
  const annLink = host.querySelector("[data-lh-link]");
  const annPath = host.querySelector(".lh-annot-path");
  const annLabel = host.querySelector("[data-lh-label]");
  const annUnderline = host.querySelector("[data-lh-underline]");
  const tabs = Array.from(host.querySelectorAll("[data-lh-mode]"));

  function scrollBehavior() {
    return document.documentElement.dataset.motion === "off" ? "auto" : "smooth";
  }

  function persist() {
    const next = { ...loadPrefs(), mode };
    if (!next.hints || typeof next.hints !== "object") next.hints = {};
    next.hints[lesson.id] = Math.max(1, Number(hintMap[lesson.id]) || 1);
    savePrefs(next);
  }

  /* ----- annotation layer ----- */

  function rangeForToken(targetEl, token) {
    const codeEl = targetEl.classList.contains("code-block") ? targetEl.querySelector("pre code") : targetEl;
    if (!codeEl || !token) return null;
    const walker = document.createTreeWalker(codeEl, NodeFilter.SHOW_TEXT);
    let pos = 0;
    let startNode = null;
    let startOffset = 0;
    let endNode = null;
    let endOffset = 0;
    let node;
    while ((node = walker.nextNode())) {
      const len = node.nodeValue.length;
      if (!startNode && token.start >= pos && token.start <= pos + len) {
        startNode = node;
        startOffset = token.start - pos;
      }
      if (!endNode && token.end >= pos && token.end <= pos + len) {
        endNode = node;
        endOffset = token.end - pos;
      }
      pos += len;
    }
    if (!startNode || !endNode) return null;
    try {
      const range = document.createRange();
      range.setStart(startNode, startOffset);
      range.setEnd(endNode, endOffset);
      return range;
    } catch {
      return null;
    }
  }

  function activeGuideStep() {
    return guideSteps[stepIndex] || null;
  }

  function placeAnnotations() {
    if (closed || mode !== "guide") return;
    const step = activeGuideStep();
    if (!step) { annot.classList.remove("on"); return; }
    const target = root.querySelector(step.target);
    if (!target) { annot.classList.remove("on"); return; }
    const targetRect = target.getBoundingClientRect();
    const pad = 6;
    const box = {
      x: targetRect.left - pad,
      y: targetRect.top - pad,
      w: targetRect.width + pad * 2,
      h: targetRect.height + pad * 2,
    };
    const visible = targetRect.width > 0 && targetRect.height > 0 &&
      box.y + box.h > 0 && box.y < window.innerHeight + 400 &&
      box.x + box.w > 0 && box.x < window.innerWidth + 400;
    if (!visible) { annot.classList.remove("on"); return; }
    annot.classList.add("on");
    annBox.style.transform = `translate(${Math.round(box.x)}px, ${Math.round(box.y)}px)`;
    annBox.style.width = `${Math.round(box.w)}px`;
    annBox.style.height = `${Math.round(box.h)}px`;
    let tokenBox = null;
    if (step.token) {
      const range = rangeForToken(target, step.token);
      if (range) {
        const r = range.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          const tp = 3;
          tokenBox = { x: r.left - tp, y: r.top - tp, w: r.width + tp * 2, h: r.height + tp * 2 };
        }
      }
    }
    if (tokenBox) {
      annToken.hidden = false;
      annToken.style.transform = `translate(${Math.round(tokenBox.x)}px, ${Math.round(tokenBox.y)}px)`;
      annToken.style.width = `${Math.round(tokenBox.w)}px`;
      annToken.style.height = `${Math.round(tokenBox.h)}px`;
      annBox.classList.add("has-token");
      annUnderline.hidden = false;
      annUnderline.style.transform = `translate(${Math.round(tokenBox.x)}px, ${Math.round(tokenBox.y + tokenBox.h)}px)`;
      annUnderline.style.width = `${Math.round(tokenBox.w)}px`;
    } else {
      annToken.hidden = true;
      annUnderline.hidden = true;
      annBox.classList.remove("has-token");
    }
    annMarker.textContent = String(stepIndex + 1);
    const markerX = Math.max(8, box.x - 11);
    const markerY = Math.max(8, box.y - 11);
    annMarker.style.transform = `translate(${Math.round(markerX)}px, ${Math.round(markerY)}px)`;
    // Label callout above the target (or below when there is no room above).
    const stepTitle = stripMd(step.title || `Step ${stepIndex + 1}`);
    annLabel.hidden = false;
    annLabel.textContent = `${stepIndex + 1}. ${stepTitle.length > 44 ? `${stepTitle.slice(0, 42)}…` : stepTitle}`;
    const labelW = annLabel.offsetWidth || 220;
    const labelH = annLabel.offsetHeight || 28;
    const labelX = Math.max(8, Math.min(box.x, window.innerWidth - labelW - 8));
    const labelY = box.y > labelH + 18
      ? box.y - labelH - 8
      : Math.min(window.innerHeight - labelH - 8, box.y + box.h + 8);
    annLabel.style.transform = `translate(${Math.round(labelX)}px, ${Math.round(labelY)}px)`;
    // Dashed arrow from the coach dialog to the outlined target.
    const dlg = dialog.getBoundingClientRect();
    const targetBottom = box.y + box.h;
    const sx = Math.max(dlg.left + 26, Math.min(dlg.right - 26, box.x + box.w / 2));
    const sy = dlg.top;
    const ex = Math.max(box.x + 14, Math.min(box.x + box.w - 14, sx));
    if (dlg.width > 0 && dlg.height > 0 && targetBottom > 0 && ex > 0 && targetBottom < sy - 24) {
      const ey = targetBottom + 2;
      const bend = Math.min(46, Math.max(14, (sy - ey) * 0.35));
      annPath.setAttribute("d", `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${sx.toFixed(1)} ${(sy - bend).toFixed(1)}, ${ex.toFixed(1)} ${(ey + bend).toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`);
      annLink.hidden = false;
    } else {
      annPath.setAttribute("d", "");
      annLink.hidden = true;
    }
  }

  function trackFor(ms) {
    trackUntil = Date.now() + ms;
    if (trackFrame) return;
    const tick = () => {
      trackFrame = 0;
      placeAnnotations();
      if (Date.now() < trackUntil && !closed && mode === "guide") trackFrame = window.requestAnimationFrame(tick);
    };
    trackFrame = window.requestAnimationFrame(tick);
  }

  const onViewportChange = () => placeAnnotations();
  window.addEventListener("scroll", onViewportChange, true);
  window.addEventListener("resize", onViewportChange);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", onViewportChange);
  // The page stays live in Guide mode (quiz answers, details hints, error cards
  // and practice output can change its height), so watch layout changes too.
  let layoutFrame = 0;
  const scheduleRelayout = () => {
    if (closed || mode !== "guide" || layoutFrame) return;
    layoutFrame = window.requestAnimationFrame(() => { layoutFrame = 0; placeAnnotations(); });
  };
  let layoutObserver = null;
  if (typeof ResizeObserver === "function") {
    layoutObserver = new ResizeObserver(scheduleRelayout);
    layoutObserver.observe(document.body);
    if (root && root.nodeType === 1) layoutObserver.observe(root);
  }
  let domObserver = null;
  if (typeof MutationObserver === "function" && root && root.nodeType === 1) {
    domObserver = new MutationObserver(scheduleRelayout);
    domObserver.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "open", "style"] });
  }

  /* ----- speech controls ----- */

  function refreshSpeakButtons() {
    host.querySelectorAll("[data-lh-speak]").forEach((button) => {
      const supported = canSpeak();
      button.disabled = !supported;
      const mine = speaking && button.dataset.lhSpeak === currentSpeech;
      button.classList.toggle("speaking", mine);
      button.setAttribute("aria-pressed", String(mine));
      if (!supported) {
        button.title = "Read aloud is not supported in this browser. The full text is on screen.";
        button.innerHTML = `${icon("volume")} <span>Read aloud unavailable</span>`;
      } else {
        button.title = mine ? "Stop reading aloud" : "Read this aloud";
        button.innerHTML = `${icon(mine ? "stop" : "volume")} <span>${mine ? "Stop reading" : "Read aloud"}</span>`;
      }
    });
    const supported = canSpeak();
    host.querySelectorAll("[data-lh-pause]").forEach((button) => {
      const mine = supported && speaking && button.dataset.lhPause === currentSpeech;
      button.hidden = !mine;
      if (!mine) return;
      button.innerHTML = `${icon(speechPaused ? "play" : "pause")} <span>${speechPaused ? "Resume" : "Pause"}</span>`;
      button.title = speechPaused ? "Continue reading aloud" : "Pause reading aloud";
      button.setAttribute("aria-pressed", String(speechPaused));
    });
    host.querySelectorAll("[data-lh-replay]").forEach((button) => {
      button.hidden = !(supported && speaking && button.dataset.lhReplay === currentSpeech);
    });
  }

  function stopSpeaking() {
    stopSpeech(() => {
      speaking = false;
      currentSpeech = "";
      refreshSpeakButtons();
    });
  }

  function toggleSpeak(text, key) {
    if (!canSpeak()) {
      toast("Read aloud is not supported in this browser. The full text is on screen.", { kind: "warn" });
      return;
    }
    if (speaking && currentSpeech === key) { stopSpeaking(); return; }
    stopSpeech();
    speechPaused = false;
    speaking = true;
    currentSpeech = key;
    refreshSpeakButtons();
    const started = speakText(text, () => {
      if (currentSpeech !== key) return;
      speaking = false;
      currentSpeech = "";
      speechPaused = false;
      refreshSpeakButtons();
    });
    if (!started) {
      speaking = false;
      currentSpeech = "";
      refreshSpeakButtons();
      toast("Read aloud could not start in this browser.", { kind: "warn" });
    }
  }

  function pauseSpeaking() {
    if (!canSpeak() || !speaking || !activeSpeech) return;
    try {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
        speechPaused = false;
      } else {
        window.speechSynthesis.pause();
        speechPaused = true;
      }
    } catch { return; }
    refreshSpeakButtons();
  }

  function replaySpeech(key) {
    if (!canSpeak()) return;
    const text = key === "guide"
      ? (activeGuideStep() ? stepSpeech(activeGuideStep()) : "")
      : key === "explain" ? explainTranscript() : "";
    if (!text) return;
    stopSpeaking();
    toggleSpeak(text, key);
  }

  /* ----- auto advance ----- */

  function stopAuto() {
    if (autoTimer) window.clearInterval(autoTimer);
    autoTimer = null;
    autoOn = false;
    const button = host.querySelector("[data-lh-auto]");
    if (button) {
      button.setAttribute("aria-pressed", "false");
      button.innerHTML = `${icon("play")} <span>Auto-play</span>`;
    }
  }

  function startAuto() {
    if (guideSteps.length < 2) return;
    if (autoTimer) window.clearInterval(autoTimer);
    autoOn = true;
    const button = host.querySelector("[data-lh-auto]");
    if (button) {
      button.setAttribute("aria-pressed", "true");
      button.innerHTML = `${icon("pause")} <span>Pause</span>`;
    }
    autoTimer = window.setInterval(() => {
      if (closed || mode !== "guide") { stopAuto(); return; }
      if (stepIndex >= guideSteps.length - 1) { stopAuto(); return; }
      showStep(stepIndex + 1);
    }, 12000);
  }

  /* ----- guide mode ----- */

  function guideTargetExists(step) {
    try { return Boolean(root.querySelector(step.target)); } catch { return false; }
  }

  function stepSpeech(step) {
    return `${step.title}. ${stripMd(step.text)}${step.ask ? ` Question: ${stripMd(step.ask)}` : ""}`;
  }

  function paintStep() {
    const step = activeGuideStep();
    if (!step) return;
    const total = guideSteps.length;
    const count = body.querySelector("[data-lh-count]");
    if (count) count.textContent = `Step ${stepIndex + 1} of ${total}`;
    const bar = body.querySelector("[data-lh-progress]");
    if (bar) {
      bar.setAttribute("aria-valuenow", String(stepIndex + 1));
      bar.setAttribute("aria-valuemax", String(total));
      const fill = bar.querySelector("i");
      if (fill) fill.style.width = `${Math.round(((stepIndex + 1) / total) * 100)}%`;
    }
    const title = body.querySelector("[data-lh-title]");
    if (title) title.innerHTML = md(step.title);
    const text = body.querySelector("[data-lh-text]");
    if (text) text.innerHTML = md(step.text);
    const ask = body.querySelector("[data-lh-ask]");
    if (ask) {
      if (step.ask) {
        ask.hidden = false;
        const q = ask.querySelector("[data-lh-ask-text]");
        if (q) q.innerHTML = md(step.ask);
        const reveal = ask.querySelector("[data-lh-reveal-body]");
        if (reveal) { reveal.hidden = true; reveal.innerHTML = md(step.reveal || ""); }
        const revealBtn = ask.querySelector("[data-lh-reveal]");
        if (revealBtn) { revealBtn.textContent = "Show answer"; revealBtn.setAttribute("aria-expanded", "false"); }
      } else {
        ask.hidden = true;
      }
    }
    const prev = body.querySelector("[data-lh-prev]");
    if (prev) prev.disabled = stepIndex === 0;
    const next = body.querySelector("[data-lh-next]");
    if (next) next.innerHTML = stepIndex >= total - 1 ? `Done ${icon("check")}` : `Next ${icon("arrow")}`;
    refreshSpeakButtons();
    if (autoOn) startAuto();
  }

  function showStep(nextIndex, { scroll = true } = {}) {
    if (!guideSteps.length) return;
    const clamped = Math.max(0, Math.min(guideSteps.length - 1, nextIndex));
    const changed = clamped !== stepIndex;
    stepIndex = clamped;
    if (changed) stopSpeaking();
    paintStep();
    const step = activeGuideStep();
    if (step && scroll) {
      const target = root.querySelector(step.target);
      if (target) {
        // Centre the target in the free page area above the coach panel, so the
        // panel never hides the element the step is explaining.
        const rect = target.getBoundingClientRect();
        const coachTop = mode === "guide" ? dialog.getBoundingClientRect().top : window.innerHeight;
        const freeTop = 12;
        const freeHeight = Math.max(180, coachTop - freeTop);
        const delta = rect.height > freeHeight - 24
          ? rect.top - freeTop - 24
          : rect.top + rect.height / 2 - (freeTop + freeHeight / 2);
        if (Math.abs(delta) > 4) {
          try { window.scrollBy({ top: delta, left: 0, behavior: scrollBehavior() }); } catch { window.scrollBy(0, delta); }
        }
      }
    }
    trackFor(750);
    placeAnnotations();
  }

  function renderGuide() {
    autoTimer && stopAuto();
    if (!guideSteps.length) {
      body.innerHTML = `<div class="lh-empty">
        <div class="lh-empty-ico">${icon("help")}</div>
        <h3>No guided steps for this lesson yet</h3>
        <p>Use the written explanation or the diagrams instead. Both are built from this lesson's own material.</p>
        <div class="row" style="justify-content:center;gap:8px;margin-top:12px">
          <button class="btn primary sm" type="button" data-lh-jump="explain">${icon("book")} Open the explanation</button>
          <button class="btn secondary sm" type="button" data-lh-jump="diagram">${icon("layers")} Open the diagrams</button>
        </div>
      </div>`;
      body.querySelectorAll("[data-lh-jump]").forEach((button) => button.addEventListener("click", () => setMode(button.dataset.lhJump)));
      annot.classList.remove("on");
      return;
    }
    body.innerHTML = `
      <div class="lh-guide">
        <div class="lh-guide-top">
          <span class="lh-eyebrow">${icon("wand")} Guided walkthrough</span>
          <span class="lh-count" data-lh-count>Step 1 of ${guideSteps.length}</span>
        </div>
        <div class="lh-progress" data-lh-progress role="progressbar" aria-label="Walkthrough progress" aria-valuemin="1" aria-valuemax="${guideSteps.length}" aria-valuenow="1"><i></i></div>
        <h3 data-lh-title></h3>
        <p class="lh-text" data-lh-text></p>
        <div class="lh-ask" data-lh-ask hidden>
          <div class="lh-ask-head">${icon("bulb")} Check your thinking</div>
          <p data-lh-ask-text></p>
          <button class="link-btn" type="button" data-lh-reveal aria-expanded="false">Show answer</button>
          <div class="lh-reveal" data-lh-reveal-body hidden></div>
        </div>
        <div class="lh-controls">
          <button class="btn secondary sm" type="button" data-lh-prev>${icon("arrow-left")} Previous</button>
          <button class="btn primary sm" type="button" data-lh-next>Next ${icon("arrow")}</button>
          <span class="lh-spacer"></span>
          <button class="lh-tool" type="button" data-lh-auto aria-pressed="false" title="Advance to the next step every 12 seconds">${icon("play")} <span>Auto-play</span></button>
          <button class="lh-tool" type="button" data-lh-speak="guide" aria-pressed="false">${icon("volume")} <span>Read aloud</span></button>
          <button class="lh-tool" type="button" data-lh-pause="guide" aria-pressed="false" hidden>${icon("pause")} <span>Pause</span></button>
          <button class="lh-tool" type="button" data-lh-replay="guide" title="Read this step again from the start" hidden>${icon("refresh")} <span>Replay</span></button>
          <button class="lh-tool" type="button" data-lh-restart title="Start again from step 1">${icon("refresh")} <span>Restart</span></button>
        </div>
        <p class="lh-note">The highlighted outline sits on the real page element. ${canSpeak() ? "Narration is optional; the text above is the transcript." : "Read aloud is not available in this browser; the text above is the full explanation."}</p>
      </div>`;
    body.querySelector("[data-lh-prev]").addEventListener("click", () => showStep(stepIndex - 1));
    body.querySelector("[data-lh-next]").addEventListener("click", () => {
      if (stepIndex >= guideSteps.length - 1) { close(); return; }
      showStep(stepIndex + 1);
    });
    body.querySelector("[data-lh-restart]").addEventListener("click", () => { stopAuto(); showStep(0); });
    body.querySelector("[data-lh-auto]").addEventListener("click", () => { if (autoOn) stopAuto(); else startAuto(); });
    body.querySelector("[data-lh-speak='guide']").addEventListener("click", () => {
      const step = activeGuideStep();
      if (step) toggleSpeak(stepSpeech(step), "guide");
    });
    body.querySelector("[data-lh-reveal]").addEventListener("click", () => {
      const reveal = body.querySelector("[data-lh-reveal-body]");
      const button = body.querySelector("[data-lh-reveal]");
      const nextHidden = !reveal.hidden;
      reveal.hidden = nextHidden;
      button.textContent = nextHidden ? "Show answer" : "Hide answer";
      button.setAttribute("aria-expanded", String(!nextHidden));
    });
    stepIndex = Math.max(0, Math.min(stepIndex, guideSteps.length - 1));
    paintStep();
    showStep(stepIndex);
    refreshSpeakButtons();
  }

  /* ----- diagrams mode ----- */

  // Readable text for the live step detail: labels, code and notes with clear
  // separators instead of glued-together table cells.
  function diagramCardText(card) {
    const chunks = [];
    const push = (value) => {
      const text = String(value || "").replace(/\s+/g, " ").trim();
      if (text && chunks[chunks.length - 1] !== text) chunks.push(text);
    };
    card.querySelectorAll(".dgm-label, .dgm-code, .dgm-note, .dgm-cell, td, th").forEach((el) => {
      if (el.querySelector(".dgm-label, .dgm-code, .dgm-note, .dgm-cell, td, th")) return;
      push(el.innerText || el.textContent || "");
    });
    if (!chunks.length) push(card.innerText || card.textContent || "");
    return chunks.join(" · ");
  }

  function renderDiagram() {
    const first = blocks.find((item) => item.block.run !== false) || blocks[0];
    const map = first ? buildCodeMap(first.block.source, first.lang) : null;
    const intro = "Pick a part above. The matching pieces of code light up here.";
    body.innerHTML = `
      <div class="lh-pane">
        <section class="lh-section">
          <div class="lh-sec-head"><span class="lh-eyebrow">${icon("layers")} Visual model</span><h3>${esc(visual ? visual.title : "Concept diagram")}</h3></div>
          ${visual ? `<figure class="lh-diagram"><div class="diagram-wrap">${visual.html}</div><figcaption><b>How to read it:</b> ${esc(visual.caption)}</figcaption></figure>` : `<div class="lh-empty"><div class="lh-empty-ico">${icon("layers")}</div><h3>No diagram for this lesson</h3><p>The written explanation covers this idea instead.</p></div>`}
        </section>
        ${map && map.parts.length ? `<section class="lh-section">
          <div class="lh-sec-head"><span class="lh-eyebrow">${icon("code")} Code map</span><h3>What each part of the code does</h3></div>
          <p class="lh-sub">${esc(first.block.title || "First example")}. Select a part to highlight it in the code.</p>
          <div class="lh-legend" role="group" aria-label="Code parts">${map.categories.map((category) => `<button class="lh-legend-btn" type="button" data-lh-kind="${category.kind}" aria-pressed="false"><i class="lh-dot k-${category.kind}"></i>${esc(category.label)} <span>${category.count}</span></button>`).join("")}</div>
          <pre class="lh-map-code" tabindex="0" aria-label="Annotated code example"><code>${annotatedCodeHtml(map.source, map.parts)}</code></pre>
          <div class="lh-map-detail" data-lh-map-detail aria-live="polite">${esc(intro)}</div>
        </section>` : ""}
      </div>`;
    const figure = body.querySelector(".lh-diagram");
    const cards = figure ? Array.from(figure.querySelectorAll(".diagram-wrap .dgm-card")) : [];
    if (figure && cards.length >= 2) {
      const stepper = document.createElement("div");
      stepper.className = "lh-dgm-steps";
      stepper.innerHTML = `<div class="lh-dgm-bar" role="group" aria-label="Step through the diagram parts">
          <button class="lh-tool" type="button" data-lh-dgm-prev aria-label="Previous diagram part">${icon("arrow-left")} <span>Previous</span></button>
          <span class="lh-dgm-count" data-lh-dgm-count aria-live="polite">All ${cards.length} parts</span>
          <button class="lh-tool" type="button" data-lh-dgm-next aria-label="Next diagram part"><span>Next</span> ${icon("arrow")}</button>
          <button class="link-btn" type="button" data-lh-dgm-all hidden>Show all parts</button>
        </div>
        <p class="lh-dgm-detail" data-lh-dgm-detail aria-live="polite">Step through the diagram one part at a time, or select a part in the picture.</p>`;
      figure.parentNode.insertBefore(stepper, figure.nextSibling);
      const countEl = stepper.querySelector("[data-lh-dgm-count]");
      const detailEl = stepper.querySelector("[data-lh-dgm-detail]");
      const prevBtn = stepper.querySelector("[data-lh-dgm-prev]");
      const nextBtn = stepper.querySelector("[data-lh-dgm-next]");
      const allBtn = stepper.querySelector("[data-lh-dgm-all]");
      const intro = "Step through the diagram one part at a time, or select a part in the picture.";
      let dgmIndex = -1;
      const setDgm = (next) => {
        dgmIndex = next < 0 || next >= cards.length ? -1 : next;
        cards.forEach((card, i) => {
          const on = dgmIndex === i;
          card.classList.toggle("lh-dgm-focus", on);
          card.classList.toggle("lh-dgm-dim", dgmIndex >= 0 && !on);
          card.setAttribute("aria-pressed", String(on));
        });
        const cardText = dgmIndex >= 0 ? diagramCardText(cards[dgmIndex]) : "";
        countEl.textContent = dgmIndex < 0 ? `All ${cards.length} parts` : `Part ${dgmIndex + 1} of ${cards.length}`;
        detailEl.textContent = dgmIndex < 0 ? intro : (cardText.length > 280 ? `${cardText.slice(0, 278)}…` : cardText);
        prevBtn.disabled = dgmIndex <= 0;
        nextBtn.disabled = dgmIndex >= cards.length - 1;
        allBtn.hidden = dgmIndex < 0;
      };
      cards.forEach((card) => {
        card.setAttribute("role", "button");
        card.setAttribute("tabindex", "0");
        card.setAttribute("aria-pressed", "false");
      });
      prevBtn.addEventListener("click", () => setDgm(Math.max(0, dgmIndex - 1)));
      nextBtn.addEventListener("click", () => setDgm(dgmIndex + 1));
      allBtn.addEventListener("click", () => setDgm(-1));
      figure.addEventListener("click", (event) => {
        const card = event.target.closest?.(".dgm-card");
        const i = card ? cards.indexOf(card) : -1;
        if (i >= 0) setDgm(dgmIndex === i ? -1 : i);
      });
      figure.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const card = event.target.closest?.(".dgm-card");
        if (!card || event.target !== card) return;
        event.preventDefault();
        const i = cards.indexOf(card);
        if (i >= 0) setDgm(dgmIndex === i ? -1 : i);
      });
      setDgm(-1);
    }
    if (map && map.parts.length) {
      const preview = body.querySelector(".lh-map-code");
      const detail = body.querySelector("[data-lh-map-detail]");
      const buttons = Array.from(body.querySelectorAll("[data-lh-kind]"));
      const setActive = (kind) => {
        buttons.forEach((button) => {
          const on = button.dataset.lhKind === kind;
          button.classList.toggle("on", on);
          button.setAttribute("aria-pressed", String(on));
        });
        preview.querySelectorAll(".lh-tok").forEach((mark) => {
          const on = mark.dataset.kind === kind;
          mark.classList.toggle("on", on);
          mark.classList.toggle("dim", Boolean(kind) && !on);
        });
        const category = map.categories.find((item) => item.kind === kind);
        if (!category) { detail.textContent = intro; return; }
        detail.innerHTML = `<b>${esc(category.label)}.</b> ${esc(category.hint)} ${esc(category.detail)} <span class="lh-examples">In this example: ${category.examples.map((example) => `<code>${esc(example)}</code>`).join(" ")}</span>`;
      };
      buttons.forEach((button) => button.addEventListener("click", () => {
        const kind = button.dataset.lhKind;
        if (button.classList.contains("on")) setActive("");
        else setActive(kind);
      }));
      preview.querySelectorAll(".lh-tok").forEach((mark) => {
        mark.addEventListener("focus", () => setActive(mark.dataset.kind));
      });
    }
  }

  /* ----- explain mode ----- */

  function firstParagraph() {
    const block = (lesson.body || []).find((item) => item.t === "p");
    return block ? block.text : (lesson.blurb || "");
  }

  function warnings() {
    return (lesson.body || []).filter((item) => item.t === "callout" && item.kind === "warn");
  }

  function explainTranscript() {
    const g = guideFor(lesson.id);
    return `${lesson.title}. ${stripMd(lesson.outcome)}${g ? ` Why it matters: ${g.why} In real work: ${g.realWorld}` : ""} In simple terms: ${stripMd(firstParagraph())}${g ? ` Remember: ${g.remember}` : ""}`;
  }

  function errorCardHtml() {
    if (!errorContext) return "";
    return `<div class="lh-error" role="status">
      <div class="lh-error-head">${icon("bug")} <b>${esc(errorContext.type || "Error")}</b>${errorContext.line ? `<span class="pill warn">line ${errorContext.line}</span>` : ""}</div>
      ${errorContext.message ? `<pre class="lh-error-msg">${esc(errorContext.message)}</pre>` : ""}
      <p><b>What it means:</b> ${esc(errorContext.what)}</p>
      <p><b>How to fix it:</b> ${esc(errorContext.fix)}</p>
      ${errorContext.tip ? `<p class="tiny">${esc(errorContext.tip)}</p>` : ""}
    </div>`;
  }

  function renderExplain() {
    const warnBlocks = warnings();
    const terms = lesson.terms || [];
    body.innerHTML = `
      <div class="lh-pane">
        ${errorCardHtml()}
        <div class="lh-explain-top">
          <p class="lh-sub">Read it at your own pace, or let the browser read the summary aloud.</p>
          <div class="lh-speak-group" role="group" aria-label="Read the explanation aloud">
            <button class="lh-tool" type="button" data-lh-speak="explain" aria-pressed="false">${icon("volume")} <span>Read aloud</span></button>
            <button class="lh-tool" type="button" data-lh-pause="explain" aria-pressed="false" hidden>${icon("pause")} <span>Pause</span></button>
            <button class="lh-tool" type="button" data-lh-replay="explain" title="Read the explanation again from the start" hidden>${icon("refresh")} <span>Replay</span></button>
          </div>
        </div>
        <div class="lh-explain-grid">
          <section class="lh-card">
            <div class="lh-card-head"><span class="lh-card-ico">${icon("target")}</span><h3>What you will be able to do</h3></div>
            <p>${md(lesson.outcome)}</p>
            <ul class="lh-check-list">${(lesson.objectives || []).map((item) => `<li>${icon("check")} <span>${md(item)}</span></li>`).join("")}</ul>
          </section>
          <section class="lh-card accent">
            <div class="lh-card-head"><span class="lh-card-ico">${icon("bulb")}</span><h3>Why it matters</h3></div>
            <p>${md(guide ? guide.why : lesson.blurb)}</p>
            ${guide ? `<p class="lh-real"><b>In real work:</b> ${md(guide.realWorld)}</p>` : ""}
          </section>
          <section class="lh-card wide">
            <div class="lh-card-head"><span class="lh-card-ico">${icon("book")}</span><h3>In simple terms</h3></div>
            <p>${md(firstParagraph())}</p>
            ${guide ? `<div class="lh-remember">${icon("sparkle")} <span><b>Remember:</b> ${md(guide.remember)}</span></div>` : ""}
          </section>
          ${warnBlocks.length ? `<section class="lh-card">
            <div class="lh-card-head"><span class="lh-card-ico warm">${icon("alert")}</span><h3>Common mistakes</h3></div>
            <ul class="lh-warn-list">${warnBlocks.map((item) => `<li><b>${esc(item.title || "Watch out")}:</b> ${md(item.text)}</li>`).join("")}</ul>
          </section>` : ""}
          <section class="lh-card">
            <div class="lh-card-head"><span class="lh-card-ico">${icon("message")}</span><h3>Words to use</h3></div>
            <dl class="lh-terms">${terms.map((term) => `<div><dt>${esc(term.term)}</dt><dd>${md(term.def)}</dd></div>`).join("")}</dl>
            <button class="link-btn lh-go" type="button" data-lh-go="#teachBackInput">${icon("edit")} Explain it back in your own words</button>
          </section>
        </div>
        <p class="lh-note">${icon("book")} This explanation comes from the lesson, its terms and its warnings. Nothing is generated at random.</p>
      </div>`;
    const speakButton = body.querySelector("[data-lh-speak='explain']");
    if (speakButton) speakButton.addEventListener("click", () => toggleSpeak(explainTranscript(), "explain"));
    wireGoButtons();
    refreshSpeakButtons();

    // Adaptive teaching: one small question from this lesson, with immediate
    // feedback and a way into the guided walkthrough when the answer is wrong.
    const miniCheck = (lesson.body || []).find((block) => block.t === "check" && Array.isArray(block.options) && block.options.length >= 2);
    if (miniCheck) {
      const answer = Number.isInteger(miniCheck.answer) ? miniCheck.answer : 0;
      const grid = body.querySelector(".lh-explain-grid");
      const section = document.createElement("section");
      section.className = "lh-card wide lh-mini-check";
      section.setAttribute("aria-labelledby", "lhMiniTitle");
      section.innerHTML = `
        <div class="lh-card-head"><span class="lh-card-ico">${icon("target")}</span><h3 id="lhMiniTitle">Quick check: do you get it?</h3></div>
        <p class="lh-mini-q">${md(miniCheck.q)}</p>
        <div class="lh-mini-opts" role="group" aria-label="Answer choices">
          ${miniCheck.options.map((option, index) => `<button class="lh-mini-opt" type="button" data-lh-mini-opt="${index}" aria-pressed="false">${md(option)}</button>`).join("")}
        </div>
        <div class="lh-mini-feedback" data-lh-mini-feedback role="status" hidden></div>`;
      if (grid) grid.appendChild(section);
      section.querySelectorAll("[data-lh-mini-opt]").forEach((button) => {
        button.addEventListener("click", () => {
          const picked = Number(button.dataset.lhMiniOpt);
          const ok = picked === answer;
          section.querySelectorAll("[data-lh-mini-opt]").forEach((option) => {
            const index = Number(option.dataset.lhMiniOpt);
            option.disabled = true;
            option.classList.toggle("correct", index === answer);
            option.classList.toggle("wrong", index === picked && !ok);
            option.setAttribute("aria-pressed", String(index === picked));
          });
          const feedback = section.querySelector("[data-lh-mini-feedback]");
          if (!feedback) return;
          feedback.hidden = false;
          feedback.className = `lh-mini-feedback ${ok ? "good" : "warn"}`;
          feedback.innerHTML = `<b>${ok ? "Correct." : "Not quite."}</b> ${md(miniCheck.why || "")} <button class="link-btn" type="button" data-lh-jump="guide">Walk through it</button>`;
          feedback.querySelector("[data-lh-jump]")?.addEventListener("click", () => setMode("guide"));
        });
      });
    }
  }

  /* ----- examples mode ----- */

  function renderExamples() {
    if (!blocks.length) {
      body.innerHTML = `<div class="lh-empty"><div class="lh-empty-ico">${icon("code")}</div><h3>No code examples in this lesson</h3><p>Use the diagram and the written explanation. Both cover the idea without code.</p><button class="btn primary sm" type="button" data-lh-jump="explain" style="margin-top:12px">${icon("book")} Open the explanation</button></div>`;
      body.querySelector("[data-lh-jump]")?.addEventListener("click", () => setMode("explain"));
      return;
    }
    body.innerHTML = `
      <div class="lh-pane">
        <p class="lh-sub">Complete examples from this lesson, with the key parts explained. ${isGodot ? "GDScript runs in the Godot editor; the lesson practice gives the exact steps." : "Open any example in the Playground to change it and run it."}</p>
        ${blocks.map(({ block, index, lang }, number) => {
          const parts = codeParts(block.source, lang);
          const keyParts = parts.filter((part) => ["name", "params", "call", "keyword", "variable"].includes(part.kind)).slice(0, 4);
          return `<section class="lh-example">
            <div class="lh-example-head">
              <div><span class="lh-example-num">Example ${number + 1}</span><h3>${esc(block.title || `Example ${number + 1}`)}</h3></div>
              <span class="pill plain">${lang === "gdscript" ? "GDScript" : "Python"}</span>
            </div>
            <pre class="lh-code" tabindex="0" aria-label="Example ${number + 1} code"><code>${highlight(block.source, lang)}</code></pre>
            ${block.caption ? `<p class="lh-caption">${md(block.caption)}</p>` : ""}
            ${keyParts.length ? `<ul class="lh-parts">${keyParts.map((part) => `<li><code>${esc(part.text.length > 26 ? `${part.text.slice(0, 24)}…` : part.text)}</code><span>${esc(part.detail)}</span></li>`).join("")}</ul>` : ""}
            <div class="lh-example-foot">
              ${!isGodot && block.run !== false && typeof onTryCode === "function" ? `<button class="btn primary sm" type="button" data-lh-try="${index}">${icon("terminal")} Open in the Playground</button>` : ""}
              <button class="btn secondary sm" type="button" data-lh-go=".practice">${icon("edit")} Try the practice</button>
            </div>
          </section>`;
        }).join("")}
      </div>`;
    body.querySelectorAll("[data-lh-try]").forEach((button) => button.addEventListener("click", () => {
      const item = blocks.find((entry) => String(entry.index) === button.dataset.lhTry);
      if (!item) return;
      const code = item.block.source;
      close(false);
      if (typeof onTryCode === "function") onTryCode(code);
    }));
    wireGoButtons();
  }

  /* ----- videos mode ----- */

  function renderVideos() {
    const videos = videosForLesson(lesson.id) || [];
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(lesson.video?.query || `${lesson.title} ${isGodot ? "godot 4" : "python"}`)}`;
    if (!videos.length) {
      body.innerHTML = `<div class="lh-empty"><div class="lh-empty-ico">${icon("video")}</div><h3>No curated video for this lesson yet</h3><p>Videos are added only when a suitable one has been checked. Use the written explanation or the guided walkthrough for this lesson.</p>
        <div class="row" style="justify-content:center;gap:8px;margin-top:12px">
          <button class="btn primary sm" type="button" data-lh-jump="explain">${icon("book")} Open the explanation</button>
          <a class="btn secondary sm" href="${searchUrl}" target="_blank" rel="noopener">${icon("external")} Search YouTube</a>
        </div></div>`;
      body.querySelector("[data-lh-jump]")?.addEventListener("click", () => setMode("explain"));
      return;
    }
    body.innerHTML = `
      <div class="lh-pane">
        <div class="lh-video-top">
          <p class="lh-sub">${videos.length} video${videos.length === 1 ? "" : "s"} chosen for this lesson. They open on YouTube in your browser; the lesson's Watch pane can play them beside your work.</p>
          ${typeof onOpenVideo === "function" ? `<button class="btn primary sm" type="button" data-lh-open-video>${icon("play")} Play beside the lesson</button>` : ""}
        </div>
        <div class="lh-videos">
          ${videos.map((video) => `<a class="lh-video" href="${esc(video.url)}" target="_blank" rel="noopener">
            <span class="lh-video-thumb" aria-hidden="true"><i>${icon("play")}</i></span>
            <span class="lh-video-copy"><b>${esc(video.title)}</b><small>${esc(video.channel)} · ${esc(video.duration)}</small><span>Watch on YouTube ${icon("external")}</span></span>
          </a>`).join("")}
        </div>
        <p class="lh-note">${icon("info")} Captions are set by the video creator on YouTube. The Explain tab is the full written version of this lesson and works offline.</p>
        <p class="lh-note">${icon("video")} This lesson also has an offline code walkthrough built from its own examples. <button class="link-btn" type="button" data-lh-jump="guide">Open the guided walkthrough</button></p>
      </div>`;
    body.querySelector("[data-lh-jump]")?.addEventListener("click", () => setMode("guide"));
    body.querySelector("[data-lh-open-video]")?.addEventListener("click", () => {
      close(false);
      if (typeof onOpenVideo === "function") onOpenVideo("video");
    });
  }

  /* ----- hints mode ----- */

  function renderHints() {
    const unlocked = Math.max(1, Math.min(hintLevels.length, Number(hintMap[lesson.id]) || 1));
    const solution = workedSolution(lesson);
    const hintsDone = unlocked >= hintLevels.length;
    body.innerHTML = `
      <div class="lh-pane">
        <div class="lh-hints-head">
          <div>
            <span class="lh-eyebrow">${icon("bulb")} Progressive hints</span>
            <p class="lh-sub">Hints get more specific as you go. Try the practice once, then unlock the next hint only when you are stuck.</p>
          </div>
          <span class="pill">${unlocked} of ${hintLevels.length} shown</span>
        </div>
        <div class="lh-hints">
          ${hintLevels.map((hint, index) => {
            const open = index < unlocked;
            const isNext = !open && index === unlocked;
            return `<section class="lh-hint ${open ? "open" : "locked"}">
              <div class="lh-hint-head">
                <span class="lh-hint-num">${index + 1}</span>
                <h3>${open ? esc(hint.title) : isNext ? `Hint ${index + 1} is next` : `Hint ${index + 1} is locked`}</h3>
                ${open ? `<span class="pill plain">Hint ${index + 1} of ${hintLevels.length}</span>` : isNext ? `<button class="btn secondary sm" type="button" data-lh-unlock="${index}">${icon("bulb")} Show hint ${index + 1}</button>` : `<span class="pill plain">Locked</span>`}
              </div>
              ${open ? `<p>${md(hint.body)}</p>${hint.points && hint.points.length ? `<ul>${hint.points.map((point) => `<li>${md(point)}</li>`).join("")}</ul>` : ""}` : `<p class="lh-hint-locked">${isNext ? "Unlock this hint when the earlier ones are not enough. Nothing is revealed until you ask." : "Unlock the earlier hint first. Hints open in order, one at a time."}</p>`}
            </section>`;
          }).join("")}
        </div>
        ${solution ? `<section class="lh-solution ${hintsDone ? "open" : "locked"}" aria-labelledby="lhSolutionTitle">
          <div class="lh-solution-head">
            <span class="lh-solution-ico">${icon(hintsDone ? "check" : "lock")}</span>
            <div>
              <h3 id="lhSolutionTitle">Worked solution</h3>
              <p class="lh-sub">${hintsDone ? "Read the hints first, then compare your code with this solution line by line." : `Open all ${hintLevels.length} hints to unlock the worked solution.`}</p>
            </div>
            ${hintsDone ? `<button class="btn secondary sm" type="button" data-lh-solution aria-expanded="${solutionOpen}">${icon(solutionOpen ? "eye" : "lock")} <span>${solutionOpen ? "Hide solution" : "Reveal worked solution"}</span></button>` : `<span class="pill plain">Locked</span>`}
          </div>
          ${hintsDone && solutionOpen ? `<div class="lh-solution-body">
            <p class="lh-sub">${esc(solution.label)}. Compare it with your attempt and say why each line works.</p>
            <pre class="lh-solution-code" tabindex="0" aria-label="Worked solution code"><code>${highlight(solution.code, solution.lang)}</code></pre>
            <div class="lh-solution-actions">
              ${!solution.isGodot ? `<button class="btn primary sm" type="button" data-lh-fill>${icon("edit")} Put it in the editor</button>` : `<button class="btn primary sm" type="button" data-lh-go=".practice">${icon("edit")} Open the practice</button>`}
              <button class="btn secondary sm" type="button" data-lh-copy-solution>${icon("copy")} Copy the code</button>
            </div>
          </div>` : ""}
        </section>` : ""}
        <div class="lh-hints-foot">
          <button class="btn primary sm" type="button" data-lh-go=".practice">${icon("edit")} Back to the practice</button>
          <button class="link-btn" type="button" data-lh-jump="explain">${icon("book")} Read the explanation instead</button>
        </div>
      </div>`;
    body.querySelectorAll("[data-lh-unlock]").forEach((button) => button.addEventListener("click", () => {
      if (Number(button.dataset.lhUnlock) !== unlocked) return;
      const next = Math.min(hintLevels.length, unlocked + 1);
      hintMap[lesson.id] = next;
      persist();
      renderHints();
      const target = body.querySelectorAll(".lh-hint")[Number(button.dataset.lhUnlock)];
      target?.scrollIntoView({ block: "nearest" });
      const heading = target?.querySelector("h3");
      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      }
    }));
    body.querySelector("[data-lh-solution]")?.addEventListener("click", () => {
      solutionOpen = !solutionOpen;
      renderHints();
      body.querySelector(".lh-solution")?.scrollIntoView({ block: "nearest" });
      body.querySelector("[data-lh-solution]")?.focus({ preventScroll: true });
    });
    body.querySelector("[data-lh-copy-solution]")?.addEventListener("click", async () => {
      if (!solution) return;
      const ok = await copyText(solution.code);
      toast(ok ? "Worked solution copied" : "Copy failed. Select the code and copy it.", { kind: ok ? "" : "warn" });
    });
    body.querySelector("[data-lh-fill]")?.addEventListener("click", () => {
      if (!solution || solution.isGodot) return;
      close(false);
      root.dispatchEvent(new CustomEvent("cc:practice-fill", { detail: { code: solution.code } }));
    });
    body.querySelector("[data-lh-jump]")?.addEventListener("click", () => setMode("explain"));
    wireGoButtons();
  }

  function wireGoButtons() {
    body.querySelectorAll("[data-lh-go]").forEach((button) => button.addEventListener("click", () => {
      const selector = button.dataset.lhGo;
      close(false);
      const el = root.querySelector(selector);
      if (!el) return;
      el.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
      const focusable = el.matches("textarea, input, button, a") ? el : el.querySelector("textarea, input, button");
      if (focusable) focusable.focus({ preventScroll: true });
    }));
  }

  /* ----- modes + lifecycle ----- */

  function setMode(next) {
    if (!TRUE_MODES.has(next)) return;
    if (mode !== next) {
      stopAuto();
      stopSpeaking();
      mode = next;
      prefs.mode = mode;
      persist();
    }
    tabs.forEach((tab) => {
      const on = tab.dataset.lhMode === mode;
      tab.classList.toggle("active", on);
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
    });
    body.setAttribute("aria-labelledby", `lh-tab-${mode}`);
    const guideMode = mode === "guide";
    overlay.classList.toggle("is-coach", guideMode);
    dialog.classList.toggle("lh-coach", guideMode);
    dialog.classList.toggle("lh-panel", !guideMode);
    dialog.setAttribute("aria-modal", String(!guideMode));
    // The guide highlights the live page, so the page stays usable. Only the
    // full-screen modes hold keyboard focus inside the dialog.
    if (guideMode) {
      if (trapOff) { trapOff(); trapOff = null; }
      annot.hidden = false;
      annot.classList.add("on");
    } else {
      if (!trapOff) trapOff = trap(dialog);
      annot.classList.remove("on");
    }
    document.body.style.overflow = guideMode ? "" : "hidden";
    body.scrollTop = 0;
    if (mode === "guide") renderGuide();
    else if (mode === "diagram") renderDiagram();
    else if (mode === "explain") renderExplain();
    else if (mode === "examples") renderExamples();
    else if (mode === "videos") renderVideos();
    else renderHints();
    refreshSpeakButtons();
    if (guideMode) trackFor(800);
  }

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => setMode(tab.dataset.lhMode));
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const current = tabs.indexOf(tab);
      let next = current;
      if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
      if (event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
      if (event.key === "Home") next = 0;
      if (event.key === "End") next = tabs.length - 1;
      tabs[next].focus();
      setMode(tabs[next].dataset.lhMode);
    });
  });

  host.querySelector("[data-lh-close]").addEventListener("click", () => close());
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay && mode !== "guide") close();
  });
  host.addEventListener("click", (event) => {
    const pauseBtn = event.target.closest?.("[data-lh-pause]");
    if (pauseBtn) { pauseSpeaking(); return; }
    const replayBtn = event.target.closest?.("[data-lh-replay]");
    if (replayBtn) replaySpeech(replayBtn.dataset.lhReplay);
  });
  // Guide mode leaves the page usable, so keys are handled at the document
  // level: Escape closes from anywhere and the arrow keys step the walkthrough
  // unless the learner is typing in a field.
  function onDocKey(event) {
    if (closed) return;
    if (event.key === "Escape") {
      if (event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (mode === "guide" && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const tag = event.target?.tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || event.target?.isContentEditable) return;
      event.preventDefault();
      if (event.key === "ArrowLeft") showStep(stepIndex - 1);
      else showStep(stepIndex + 1);
    }
  }
  document.addEventListener("keydown", onDocKey, true);

  // Keep only guide steps whose target exists on the current page.
  guideSteps = steps.filter(guideTargetExists);
  if (mode === "guide" && !guideSteps.length) {
    // Fall back to the explanation when a page has no matching targets.
    mode = "explain";
  }
  setMode(mode);
  window.requestAnimationFrame(() => { if (!closed) dialog.focus({ preventScroll: true }); });

  // Hoisted so every handler below (close button, Escape, backdrop, "Open in
  // the Playground", "Try the practice") closes through the same API.
  function close(restoreFocus = true) {
    api.close(restoreFocus);
  }

  const api = {
    close(restoreFocus = true) {
      if (closed) return;
      closed = true;
      stopAuto();
      stopSpeaking();
      if (trackFrame) window.cancelAnimationFrame(trackFrame);
      if (layoutFrame) window.cancelAnimationFrame(layoutFrame);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
      if (window.visualViewport) window.visualViewport.removeEventListener("resize", onViewportChange);
      document.removeEventListener("keydown", onDocKey, true);
      if (layoutObserver) { layoutObserver.disconnect(); layoutObserver = null; }
      if (domObserver) { domObserver.disconnect(); domObserver = null; }
      if (trapOff) { trapOff(); trapOff = null; }
      document.body.style.overflow = "";
      host.remove();
      if (activeHelp === api) activeHelp = null;
      if (restoreFocus) {
        const fallback = document.getElementById("lessonHelpBtn");
        const back = trigger && trigger.isConnected ? trigger : fallback;
        if (back && typeof back.focus === "function") back.focus({ preventScroll: true });
      }
    },
    setMode,
  };
  activeHelp = api;
  return api;
}
