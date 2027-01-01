// Refine Local 6 — code intelligence layer. Pure functions, no DOM, no network.
// It reads Python code the learner pastes or has open in the editor, finds
// likely bugs with line numbers, explains what the code does, applies safe
// mechanical fixes, and writes small runnable programs for common requests.
// It never claims to run the learner's code on their machine.
import { traceCode } from "./refine-reasoning.js";

const HEADER = /^(if|elif|else|for|while|def|class|try|except|finally|with)\b/;
const PY2_PRINT = /^print\s+(?![(])(.+)$/;
const COMMON_TYPOS = [
  [/\bpritn\s*\(/g, "print("],
  [/\bpirnt\s*\(/g, "print("],
  [/\bimoprt\b/g, "import"],
  [/\bretrun\b/g, "return"],
  [/\bflase\b/g, "False"],
  [/\bture\b/g, "True"],
  [/\bnone\b/g, "None"],
  [/\.appendd\s*\(/g, ".append("],
  [/\.apend\s*\(/g, ".append("],
  [/\.lenght\s*\(/g, ".len("],
  [/\blenght\s*\(/g, "len("],
  [/\bdefualt\b/g, "default"],
  [/\bdictonary\b/g, "dictionary"],
];

/** Split a line into code and non-code (strings/comments) parts. */
function mapCode(line, fn) {
  let out = "";
  let i = 0;
  let code = "";
  const flush = () => { if (code) { out += fn(code); code = ""; } };
  while (i < line.length) {
    const ch = line[i];
    if (ch === "#") { flush(); out += line.slice(i); return out; }
    if (ch === "'" || ch === '"') {
      flush();
      const triple = line.slice(i, i + 3) === ch.repeat(3);
      const close = triple ? ch.repeat(3) : ch;
      let j = i + close.length;
      while (j < line.length) {
        if (line[j] === "\\") { j += 2; continue; }
        if (line.slice(j, j + close.length) === close) { j += close.length; break; }
        j += 1;
      }
      out += line.slice(i, j);
      i = j;
      continue;
    }
    code += ch;
    i += 1;
  }
  flush();
  return out;
}

function stripCode(line) {
  // Remove strings and comments for pattern checks.
  return String(line || "")
    .replace(/"""[\s\S]*?"""/g, '""')
    .replace(/'''[\s\S]*?'''/g, "''")
    .replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""')
    .replace(/#.*$/, "");
}

function indentOf(line) {
  return (String(line).match(/^[ \t]*/) || [""])[0].length;
}

function lineList(code) {
  return String(code || "").replace(/\r\n?/g, "\n").split("\n");
}

function bracketProblem(code) {
  const clean = String(code || "")
    .replace(/"""[\s\S]*?"""/g, '""')
    .replace(/'''[\s\S]*?'''/g, "''")
    .replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""')
    .replace(/#.*$/gm, "");
  const stack = [];
  const pairs = { ")": "(", "]": "[", "}": "{" };
  for (const ch of clean) {
    if ("([{".includes(ch)) stack.push(ch);
    else if (pairs[ch]) {
      if (stack.pop() !== pairs[ch]) return "A closing bracket does not match its opening bracket.";
    }
  }
  return stack.length ? "A bracket is still open at the end of the code." : "";
}

/** Decide what the learner wants done with a block of code. */
export function classifyCodeIntent(prompt) {
  const raw = String(prompt || "").toLowerCase();
  if (!raw) return "";
  if (/\b(?:what does (?:this|the|my) (?:code|script|program|function) (?:do|print|output|return)|what is the output|predict (?:the )?output|trace (?:this|the|my)|dry run|run this)\b/.test(raw)) return "trace";
  if (/\b(?:explain|walk me through|describe|how does (?:this|the|my) (?:code|script|program|function) work|what is (?:this|the|my) (?:code|script|program) doing)\b/.test(raw)) return "explain";
  if (/\b(?:fix|debug|repair|why (?:does|is|doesn't|isn't)|what(?:'s| is) wrong|error|bug|traceback|fails?|crash(?:es)?)\b/.test(raw)) return "fix";
  if (/\b(?:review|check|spot|find (?:the )?(?:bug|mistake|problem)|look at)\b/.test(raw)) return "review";
  if (/\b(?:improve|refactor|clean up|optimi[sz]e|speed up|make .* (?:faster|safer|cleaner|readable|better)|readability|performance)\b/.test(raw)) return "improve";
  return "";
}

/** A deeper static review than the small editor checker. */
export function reviewPython(code) {
  const source = String(code || "").replace(/\r\n?/g, "\n");
  const lines = lineList(source);
  const findings = [];
  const add = (line, severity, title, detail, fix) => {
    if (!findings.some((item) => item.line === line && item.title === title)) {
      findings.push({ line, severity, title, detail, fix });
    }
  };
  if (!source.trim()) return { findings: [], summary: summarizePython(source), lines: 0 };

  const tabLines = lines.filter((line) => /^\t+/.test(line)).length;
  const spaceLines = lines.filter((line) => /^ {2,}/.test(line)).length;
  if (tabLines && spaceLines) {
    add(0, "bug", "Mixed tabs and spaces", "Python can raise TabError or IndentationError when one block mixes tabs and spaces.", "Use four spaces for every indent level.");
  }

  const inputVars = new Set();
  const hasTryZero = /except\s+(?:\([^)]*)?ZeroDivisionError/.test(source);
  const hasOpenWith = /with\s+open\s*\(/.test(source);
  const hasClose = /\.close\s*\(/.test(source);
  let inFunction = false;
  let functionIndent = 0;
  let loopDepth = 0;
  let loopIndent = 0;
  let hasBreak = /\bbreak\b/.test(source);

  lines.forEach((raw, index) => {
    const lineNumber = index + 1;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const code = stripCode(raw).trim();
    if (!code) return;
    const indent = indentOf(raw);
    if (inFunction && indent <= functionIndent && !/^\s*(?:#|$)/.test(raw)) inFunction = false;
    if (loopDepth && indent <= loopIndent && !/^\s*(?:#|$)/.test(raw)) loopDepth = 0;

    if (HEADER.test(code) && !/:\s*$/.test(code)) {
      add(lineNumber, "bug", "Missing colon", `“${trimmed.slice(0, 48)}” is a block header, so Python needs a colon at the end.`, "Add `:` at the end of the line, then indent the body.");
    }
    if (/^(?:if|elif|while)\b/.test(code) && /(?<![=!<>])=(?!=)/.test(code)) {
      add(lineNumber, "bug", "Assignment inside a condition", "`=` stores a value; `==` compares two values.", "Change `=` to `==` in the condition.");
    }
    if (PY2_PRINT.test(code)) {
      add(lineNumber, "bug", "Python 2 print syntax", "`print` is a function in Python 3.", "Wrap the value in parentheses: `print(...)`.");
    }
    if (/\b(?:true|false|none)\b/.test(code)) {
      add(lineNumber, "bug", "Lowercase boolean or None", "Python uses `True`, `False` and `None` with a capital first letter.", "Write `True`, `False` or `None`.");
    }
    if (/\b(?:if|elif|while)\b/.test(code) && /\band\s+[<>]=?|\bor\s+[<>]=?/.test(code)) {
      add(lineNumber, "bug", "Incomplete comparison", "A comparison after `and` or `or` needs a value on its left.", "Use a chained comparison such as `5 < score < 10`.");
    }
    if (/^return\b/.test(code) && !inFunction && indent === 0) {
      add(lineNumber, "bug", "return outside a function", "`return` only works inside a function.", "Move the line into a `def` block, or remove `return`.");
    }
    if (/^def\s+\w+\s*\(([^)]*)\)/.test(code)) {
      const params = code.match(/^def\s+\w+\s*\(([^)]*)\)/)[1].split(",").map((part) => part.trim().split(/[=:]/)[0].trim()).filter(Boolean);
      const duplicate = params.find((name, i) => params.indexOf(name) !== i);
      if (duplicate) add(lineNumber, "bug", "Duplicate parameter", `The parameter \`${duplicate}\` appears twice.`, "Rename or remove the duplicate parameter.");
      if (/=\s*(?:\[\]|\{\}|set\(\))/.test(code)) {
        add(lineNumber, "bug", "Mutable default argument", "A list, dictionary or set default is shared by every call.", "Use `None` as the default and create a new value inside the function.");
      }
      inFunction = true;
      functionIndent = indent;
    }
    if (/^class\s+\w+/.test(code)) { inFunction = false; }
    if (/^(?:for|while)\b/.test(code)) { loopDepth = 1; loopIndent = indent; }
    if (/^while\s+True\s*:/.test(code) && !hasBreak) {
      add(lineNumber, "bug", "Loop with no exit", "`while True:` repeats forever unless the body has a `break`.", "Add a `break` when the job is done, or use a condition in the `while`.");
    }
    if (/^except\s*:\s*$/.test(code)) {
      add(lineNumber, "warn", "Bare except", "A bare `except:` also catches `KeyboardInterrupt` and hides real bugs.", "Name the error you expect, such as `except ValueError:`.");
    }
    if (/(?:^|[^=!<>])(?:==|!=)\s*None\b/.test(code)) {
      add(lineNumber, "warn", "Comparing with None using ==", "`is None` and `is not None` are the Python style for `None`.", "Use `is None` or `is not None`.");
    }
    if (/\bis\s+(?!not\b)(?:["']|-?\d)/.test(code)) {
      add(lineNumber, "warn", "Using is to compare a value", "`is` checks identity, not equality.", "Use `==` for numbers and strings.");
    }
    if (/\brange\s*\(\s*len\s*\(/.test(code)) {
      add(lineNumber, "warn", "range(len(...))", "Indexing with `range(len(items))` is easy to get wrong.", "Use `for item in items:` or `for i, item in enumerate(items):`.");
    }
    if (/=\s*[A-Za-z_]\w*\.append\s*\(/.test(code)) {
      add(lineNumber, "bug", "append returns None", "`list.append()` changes the list in place and returns `None`.", "Call `items.append(value)` on its own line, without assigning the result.");
    }
    if (/(?:^|[^.\w])open\s*\(/.test(code) && !/^\s*with\b/.test(code) && !hasOpenWith && !hasClose) {
      add(lineNumber, "warn", "File opened without with", "A file opened with `open()` should be closed, even if an error happens.", "Use `with open(path, encoding=\"utf-8\") as handle:` so Python closes it.");
    }
    if (/\bopen\s*\(/.test(code) && !/encoding\s*=/.test(code) && /["'](?:[a-z]:)?[^"']*\.(?:txt|csv|json|py|md)["']/i.test(code)) {
      add(lineNumber, "warn", "No text encoding", "The default encoding differs between computers.", "Add `encoding=\"utf-8\"` to `open()`.");
    }
    const inputMatch = code.match(/^([A-Za-z_]\w*)\s*=\s*(?:int\s*\(\s*)?input\s*\(/);
    if (inputMatch && !/^([A-Za-z_]\w*)\s*=\s*(?:int|float)\s*\(\s*input/.test(code)) inputVars.add(inputMatch[1]);
    if (inputVars.size) {
      for (const name of inputVars) {
        const arithmetic = new RegExp(`\\b${name}\\s*[+\\-*/%]|[+\\-*/%]\\s*${name}\\b|\\b${name}\\s*[<>]=?\\s*\\d|\\b${name}\\s*==\\s*\\d`);
        if (arithmetic.test(code) && !new RegExp(`^${name}\\s*=`).test(code)) {
          add(lineNumber, "bug", "input() returns text", `\`${name}\` came from \`input()\`, so it is a string. Maths or number comparisons fail until you convert it.`, `Wrap it at the input line: \`${name} = int(input(...))\` or \`float(...)\`.`);
        }
      }
    }
    if (/\binput\s*\(\s*\)/.test(code)) {
      add(lineNumber, "warn", "input() with no prompt", "A prompt makes the program easier to use and test.", "Add a short prompt, for example `input(\"Age: \")`.");
    }
    const divide = code.match(/([A-Za-z_]\w*|\d+)\s*\/\s*([A-Za-z_]\w*)/);
    if (divide && !/^[A-Za-z_]\w*$/.test(divide[2]) === false && !hasTryZero) {
      const divisor = divide[2];
      const guarded = new RegExp(`(?:if|while)\\s+[^\\n]*\\b${divisor}\\b|\\b${divisor}\\s*(?:==|!=|<=|>)\\s*0|\\b${divisor}\\s*=\\s*0`).test(source);
      if (!guarded) add(lineNumber, "warn", "Possible division by zero", `\`${divisor}\` could be zero at runtime.`, `Check \`if ${divisor} == 0:\` before the division, or catch \`ZeroDivisionError\`.`);
    }
    if (/\b(?:==|!=)\s*(?:True|False)\b/.test(code)) {
      add(lineNumber, "tip", "Comparing with True or False", "`if flag:` and `if not flag:` are clearer.", "Use the value directly in the condition.");
    }
    if (/\bprint\s*\(\s*[^)]*\)\s*,\s*print\s*\(/.test(code)) {
      add(lineNumber, "tip", "Two prints on one line", "A semicolon or comma between prints is hard to read.", "Put each `print()` on its own line.");
    }
  });

  const bracket = bracketProblem(source);
  if (bracket) add(0, "bug", "Bracket problem", bracket, "Count the opening and closing brackets, or paste the code into the playground to see the line.");

  const rank = { bug: 0, warn: 1, tip: 2 };
  findings.sort((a, b) => (rank[a.severity] - rank[b.severity]) || (a.line - b.line));
  return { findings: findings.slice(0, 10), summary: summarizePython(source), lines: lines.length };
}

function summarizePython(code) {
  const lines = lineList(code);
  const imports = [];
  const functions = [];
  const classes = [];
  let loops = 0;
  let branches = 0;
  let prints = 0;
  let returns = 0;
  let inputs = 0;
  for (const raw of lines) {
    const codeLine = stripCode(raw).trim();
    if (!codeLine) continue;
    const imp = codeLine.match(/^(?:import|from)\s+([\w.]+)/);
    if (imp) imports.push(imp[1]);
    const fn = codeLine.match(/^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/);
    if (fn) functions.push({ name: fn[1], params: fn[2].trim() });
    const cls = codeLine.match(/^class\s+([A-Za-z_]\w*)/);
    if (cls) classes.push(cls[1]);
    if (/^(?:for|while)\b/.test(codeLine)) loops += 1;
    if (/^(?:if|elif)\b/.test(codeLine)) branches += 1;
    if (/\bprint\s*\(/.test(codeLine)) prints += 1;
    if (/^return\b/.test(codeLine)) returns += 1;
    if (/\binput\s*\(/.test(codeLine)) inputs += 1;
  }
  return { lines: lines.filter((line) => line.trim()).length, imports, functions, classes, loops, branches, prints, returns, inputs };
}

function addMissingColon(line) {
  const trimmed = line.replace(/\s+$/, "");
  let quote = "";
  let commentAt = -1;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (quote) {
      if (ch === "\\") { i += 1; continue; }
      if (quote.length === 3) {
        if (trimmed.slice(i, i + 3) === quote) { i += 2; quote = ""; }
      } else if (ch === quote) quote = "";
    } else if (ch === "'" || ch === '"') {
      const triple = trimmed.slice(i, i + 3) === ch.repeat(3);
      quote = triple ? ch.repeat(3) : ch;
      if (triple) i += 2;
    } else if (ch === "#") {
      commentAt = i;
      break;
    }
  }
  if (commentAt >= 0) {
    const before = trimmed.slice(0, commentAt).replace(/\s+$/, "");
    return `${before}: ${trimmed.slice(commentAt)}`;
  }
  return `${trimmed}:`;
}

/** Apply only safe, mechanical fixes. Logic bugs are explained, not guessed. */
export function fixPython(code) {
  const lines = lineList(code);
  const changes = [];
  const out = lines.map((raw, index) => {
    const original = raw;
    let next = raw;
    const code = stripCode(raw).trim();
    if (!code) return raw;
    if (HEADER.test(code) && !/:\s*$/.test(code)) {
      next = addMissingColon(next);
      changes.push({ line: index + 1, from: original.trim(), to: next.trim(), note: "Added the missing colon." });
    }
    if (/^(?:if|elif|while)\b/.test(code) && /(?<![=!<>])=(?!=)/.test(code)) {
      next = mapCode(next, (part) => part.replace(/(?<![=!<>])=(?!=)/g, "=="));
      changes.push({ line: index + 1, from: original.trim(), to: next.trim(), note: "Changed = to == in the condition." });
    }
    if (PY2_PRINT.test(code)) {
      const match = next.match(/^(\s*)print\s+(.+)$/);
      if (match) {
        next = `${match[1]}print(${match[2].trim()})`;
        changes.push({ line: index + 1, from: original.trim(), to: next.trim(), note: "Wrapped the value in print(...)." });
      }
    }
    let mapped = mapCode(next, (part) => {
      let value = part;
      value = value.replace(/\btrue\b/g, "True").replace(/\bfalse\b/g, "False").replace(/\bnone\b/g, "None");
      for (const [pattern, replacement] of COMMON_TYPOS) value = value.replace(pattern, replacement);
      value = value.replace(/([^=!<>])==\s*None\b/g, "$1is None").replace(/([^=!<>])!=\s*None\b/g, "$1is not None");
      return value;
    });
    if (mapped !== next) {
      changes.push({ line: index + 1, from: next.trim(), to: mapped.trim(), note: "Fixed spelling or Python style." });
      next = mapped;
    }
    return next;
  });
  return { code: out.join("\n"), changes };
}

function describeLine(code) {
  if (/^(?:import|from)\b/.test(code)) {
    const mod = code.match(/^(?:import|from)\s+([\w.]+)/)?.[1] || "a module";
    return `Loads the \`${mod}\` module.`;
  }
  const fn = code.match(/^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/);
  if (fn) return `Defines the function \`${fn[1]}(${fn[2].trim()})\`.`;
  const cls = code.match(/^class\s+([A-Za-z_]\w*)/);
  if (cls) return `Defines the class \`${cls[1]}\`.`;
  const forLoop = code.match(/^for\s+(.+?)\s+in\s+(.+?):/);
  if (forLoop) return `Repeats the indented block for each \`${forLoop[1].trim()}\` in \`${forLoop[2].trim()}\`.`;
  const whileLoop = code.match(/^while\s+(.+?):/);
  if (whileLoop) return `Repeats the indented block while \`${whileLoop[1].trim()}\` is true.`;
  const ifLine = code.match(/^(if|elif)\s+(.+?):/);
  if (ifLine) return `${ifLine[1] === "if" ? "Checks" : "Otherwise checks"} whether \`${ifLine[2].trim()}\`.`;
  if (/^else\s*:/.test(code)) return "Runs when the checks above were false.";
  if (/^try\s*:/.test(code)) return "Starts a block that may raise an error.";
  const exceptLine = code.match(/^except\s*(.*?):/);
  if (exceptLine) return `Handles ${exceptLine[1].trim() ? `\`${exceptLine[1].trim()}\`` : "any error"} in that block.`;
  if (/^return\b/.test(code)) {
    const value = code.replace(/^return\b/, "").trim();
    return value ? `Sends \`${value}\` back to the caller.` : "Ends the function and returns `None`.";
  }
  if (/^print\s*\(/.test(code)) return `Shows \`${code.replace(/^print\s*\(/, "").replace(/\)\s*$/, "")}\` in the output.`;
  if (/^with\s+/.test(code)) return "Opens a resource and closes it safely when the block ends.";
  if (/^break\b/.test(code)) return "Leaves the loop early.";
  if (/^continue\b/.test(code)) return "Skips to the next loop turn.";
  if (/^pass\b/.test(code)) return "Does nothing; it is a placeholder.";
  const assign = code.match(/^([A-Za-z_][\w.[\]]*)\s*(\+=|-=|\*=|\/=|=)\s*(.+)$/);
  if (assign) {
    const op = assign[2] === "=" ? "Stores" : `Updates \`${assign[1]}\` with \`${assign[2]}\` and`;
    return `${op} \`${assign[3].trim()}\` in \`${assign[1]}\`.`;
  }
  if (/^[A-Za-z_][\w.]*\s*\(/.test(code)) return `Calls \`${code.replace(/:\s*$/, "")}\`.`;
  return `Runs \`${code.slice(0, 70)}\`.`;
}

function overviewSentence(summary) {
  const bits = [];
  if (summary.imports.length) bits.push(`loads ${summary.imports.slice(0, 3).map((name) => `\`${name}\``).join(", ")}`);
  if (summary.classes.length) bits.push(`defines class${summary.classes.length === 1 ? "" : "es"} ${summary.classes.slice(0, 3).map((name) => `\`${name}\``).join(", ")}`);
  if (summary.functions.length) bits.push(`defines function${summary.functions.length === 1 ? "" : "s"} ${summary.functions.slice(0, 4).map((fn) => `\`${fn.name}(${fn.params})\``).join(", ")}`);
  if (summary.loops) bits.push(`uses ${summary.loops} loop${summary.loops === 1 ? "" : "s"}`);
  if (summary.branches) bits.push(`makes ${summary.branches} decision${summary.branches === 1 ? "" : "s"}`);
  if (summary.inputs) bits.push(`reads input ${summary.inputs} time${summary.inputs === 1 ? "" : "s"}`);
  if (summary.prints) bits.push(`prints ${summary.prints} time${summary.prints === 1 ? "" : "s"}`);
  if (!bits.length) return "This code runs a few simple statements in order.";
  return `This code ${bits.join(", ")}.`;
}

/** Explain what a block of Python does, line by line, without running it. */
export function explainPython(code) {
  const source = String(code || "").replace(/\r\n?/g, "\n");
  const summary = summarizePython(source);
  const review = reviewPython(source);
  const lines = lineList(source);
  const steps = [];
  lines.forEach((raw, index) => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const codeLine = stripCode(raw).trim();
    if (!codeLine) return;
    if (steps.length < 14) steps.push({ line: index + 1, text: describeLine(codeLine) });
  });
  const parts = [
    "**What this code does**",
    "",
    overviewSentence(summary),
    "",
    "**Line by line**",
    "",
    ...steps.map((step) => `• Line ${step.line}: ${step.text}`),
  ];
  if (summary.functions.length) {
    parts.push("", "**How the pieces fit**", "");
    for (const fn of summary.functions.slice(0, 4)) {
      const returns = new RegExp(`^\\s*return\\b`, "m").test(source);
      parts.push(`• \`${fn.name}(${fn.params})\` ${returns ? "returns a value" : "runs its steps"}. Call it by name with the values it needs.`);
    }
  }
  if (review.findings.length) {
    parts.push("", "**Watch out**", "");
    for (const finding of review.findings.slice(0, 3)) {
      parts.push(`• ${finding.line ? `Line ${finding.line}: ` : ""}${finding.title}. ${finding.fix}`);
    }
  }
  const traced = traceCode(source);
  if (traced?.ok && traced.output) {
    parts.push("", "**Local tracer output**", "", "```text", traced.output, "```", "", "_Checked with the safe local tracer, not your Python install._");
  }
  parts.push("", "_I read the code; I did not run it on your machine._");
  return {
    text: parts.join("\n"),
    summary,
    review,
    mode: "code",
    kind: "code",
    confidence: 0.8,
    check: "Checked by static code analysis",
    verified: false,
  };
}

function lessonLink(model, id, label) {
  const passage = model?.passages?.find((item) => item.id === id && item.kind === "overview");
  return passage ? { label: label || `Open ${passage.lessonTitle}`, href: passage.href } : null;
}

function fixSnippet(code) {
  const lines = lineList(code);
  if (lines.length <= 48) return code;
  return `${lines.slice(0, 40).join("\n")}\n# … ${lines.length - 40} more lines …`;
}

/** Answer a review, fix, explain or improve request for a block of code. */
export function codeAnswer(model, code, prompt, context = {}) {
  const source = String(code || "").trim();
  if (!source) return null;
  const intent = classifyCodeIntent(prompt) || "review";
  const review = reviewPython(source);
  const links = [];
  const addLink = (id, label) => {
    const link = lessonLink(model, id, label);
    if (link && !links.some((item) => item.href === link.href)) links.push(link);
  };
  if (intent === "explain") {
    const explained = explainPython(source);
    addLink("L43");
    return { ...explained, links, topic: { term: "code explanation", def: "Read the code top to bottom, then trace one value." } };
  }
  if (intent === "improve") {
    const focus = /speed|fast|slow|perform|optimi[sz]|memory/i.test(prompt) ? "speed"
      : /safe|secur|robust|crash|valid/i.test(prompt) ? "safety" : "readability";
    const tips = [];
    if (focus === "speed") {
      if (/in\s+\w+\s*\(/.test(source) && !/set\s*\(/.test(source)) tips.push("Membership checks on a long list are slow. Build a `set` once, then use `in`.");
      if (/for\s+\w+\s+in\s+range\s*\(\s*len\s*\(/.test(source)) tips.push("Use `enumerate(items)` instead of `range(len(items))`.");
      if (/\+=\s*["']/.test(source) || /=\s*\w+\s*\+\s*["']/.test(source)) tips.push("Repeated string `+` in a loop copies the text each time. Collect parts in a list and use `\"\".join(parts)`.");
      tips.push("Measure before and after with `time.perf_counter()` so you know the change helped.");
    } else if (focus === "safety") {
      tips.push("Validate input at the edge: check the type, the range and the empty case.");
      tips.push("Catch only the errors you expect, such as `ValueError`, not every error.");
      if (/\//.test(source)) tips.push("Guard every division: check the divisor is not zero first.");
      if (/open\s*\(/.test(source)) tips.push("Open files with `with open(..., encoding=\"utf-8\") as handle:`.");
    } else {
      tips.push("Give each function one job and use names that say what the value means.");
      if (review.summary.functions.some((fn) => fn.params.length > 3)) tips.push("A function with many parameters is easier as a small class or a dictionary of options.");
      if (/range\s*\(\s*len\s*\(/.test(source)) tips.push("Use `enumerate(items)` when you need both the index and the item.");
      if (/\bprint\s*\(/.test(source) && review.summary.functions.length) tips.push("Return values from functions and print at the edge, so the logic is easy to test.");
      tips.push("Add one short comment only where the reason is not obvious from the code.");
    }
    const parts = [
      `**Make this code ${focus === "speed" ? "faster" : focus === "safety" ? "safer" : "easier to read"}**`,
      "",
      ...tips.slice(0, 5).map((tip, index) => `${index + 1}. ${tip}`),
    ];
    if (review.findings.length) {
      parts.push("", "**Fix these first**", "");
      for (const finding of review.findings.slice(0, 4)) parts.push(`• ${finding.line ? `Line ${finding.line}: ` : ""}${finding.title}. ${finding.fix}`);
    }
    parts.push("", "**What the code does now**", "", overviewSentence(review.summary), "", "_I read the code; I did not run it._");
    addLink("L30");
    addLink("L43");
    return {
      text: parts.join("\n"),
      links,
      mode: "code",
      kind: "code",
      confidence: 0.8,
      check: "Checked by static code analysis",
      topic: { term: "code quality", def: "Small functions, clear names, safe edges." },
    };
  }

  // review or fix
  const fixed = fixPython(source);
  const parts = [];
  if (review.findings.length) {
    parts.push(`**Code ${intent === "fix" ? "fix" : "review"}**`, "", `I found ${review.findings.length === 1 ? "one likely problem" : `${review.findings.length} likely problems`}. Start with the first one.`, "");
    review.findings.forEach((finding, index) => {
      parts.push(`${index + 1}. ${finding.line ? `**Line ${finding.line}** — ` : ""}**${finding.title}**. ${finding.detail}`, `   Fix: ${finding.fix}`);
    });
    if (fixed.changes.length) {
      parts.push("", "**Smallest safe fix**", "", "```python", fixSnippet(fixed.code), "```", "", fixed.changes.slice(0, 6).map((change) => `• Line ${change.line}: ${change.note}`).join("\n"));
    }
  } else {
    parts.push("**Code review**", "", `I read ${review.lines} line${review.lines === 1 ? "" : "s"} and found no common bug.`, "", "**What it does**", "", overviewSentence(review.summary), "", "**Check these next**", "");
    parts.push("1. Run it with one normal input and read the output.");
    parts.push("2. Try the empty case and a boundary value, such as `0`, `\"\"` or the last item.");
    parts.push("3. If it fails, paste the last line of the traceback and I will name the exact cause.");
  }
  parts.push("", "_I read the code; I did not run it on your machine._");
  addLink("L43");
  addLink("L31");
  return {
    text: parts.join("\n"),
    links,
    mode: "code",
    kind: "code",
    confidence: review.findings.length ? 0.84 : 0.76,
    check: review.findings.length ? "Checked by static code analysis" : "No common bug found by static analysis",
    topic: { term: "debugging", def: "Read the error, reproduce small, fix one cause." },
  };
}

/** Pull the exception type and line number from a pasted traceback. */
export function parseTraceback(raw) {
  const text = String(raw || "");
  const errorLine = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).reverse()
    .find((line) => /^[A-Za-z_][\w.]*(?:Error|Exception|Warning|Exit)\b/.test(line) || /^(?:[A-Za-z_][\w.]*Error):/.test(line));
  const match = errorLine?.match(/^([A-Za-z_][\w.]*)(?::\s*(.*))?$/);
  const lineMatch = text.match(/line\s+(\d+)/i);
  return {
    type: match?.[1] || "",
    message: match?.[2] || "",
    line: lineMatch ? Number(lineMatch[1]) : 0,
    errorLine: errorLine || "",
  };
}

/* ============================ code generators ============================ */

const GENERATORS = [
  {
    id: "even-odd",
    pattern: /\b(?:even|odd)\b/,
    title: "Check if a number is even or odd",
    code: `def is_even(number: int) -> bool:\n    return number % 2 == 0\n\nfor value in (4, 7, 10):\n    print(value, "even" if is_even(value) else "odd")`,
    note: "`% 2` gives the remainder. A remainder of 0 means the number is even.",
  },
  {
    id: "reverse-string",
    pattern: /\brevers(?:e|es|ed|ing)\b.*\b(?:string|text|word)\b|\b(?:string|text|word)\b.*\brevers(?:e|es|ed|ing)\b/,
    title: "Reverse a string",
    code: `def reverse_text(text: str) -> str:\n    return text[::-1]\n\nprint(reverse_text("Python"))  # nohtyP`,
    note: "The slice `[::-1]` walks the string from the end to the start.",
  },
  {
    id: "reverse-list",
    pattern: /\brevers(?:e|es|ed|ing)\b.*\b(?:list|array)\b|\b(?:list|array)\b.*\brevers(?:e|es|ed|ing)\b/,
    title: "Reverse a list",
    code: `def reverse_items(items: list) -> list:\n    return items[::-1]\n\nprint(reverse_items([1, 2, 3]))  # [3, 2, 1]`,
    note: "`items[::-1]` returns a new list. `items.reverse()` changes the list in place.",
  },
  {
    id: "palindrome",
    pattern: /\bpalindrome\b/,
    title: "Check if a word is a palindrome",
    code: `def is_palindrome(text: str) -> bool:\n    cleaned = "".join(ch.lower() for ch in text if ch.isalnum())\n    return cleaned == cleaned[::-1]\n\nprint(is_palindrome("Never odd or even"))  # True`,
    note: "Lowercase the text and keep only letters and digits before comparing with the reverse.",
  },
  {
    id: "vowels",
    pattern: /\b(?:count|number of)\b.*\bvowels?\b|\bvowels?\b.*\bcount\b/,
    title: "Count vowels in a string",
    code: `def count_vowels(text: str) -> int:\n    return sum(1 for ch in text.lower() if ch in "aeiou")\n\nprint(count_vowels("Code Companion"))  # 6`,
    note: "The generator expression adds 1 for each vowel.",
  },
  {
    id: "factorial",
    pattern: /\bfactorial\b/,
    title: "Calculate a factorial",
    code: `def factorial(n: int) -> int:\n    if n < 0:\n        raise ValueError("n must be zero or more")\n    result = 1\n    for number in range(2, n + 1):\n        result *= number\n    return result\n\nprint(factorial(5))  # 120`,
    note: "A loop avoids recursion limits. `math.factorial` is also in the standard library.",
  },
  {
    id: "fibonacci",
    pattern: /\bfibonacci\b|\bfib\b/,
    title: "Generate Fibonacci numbers",
    code: `def fibonacci(count: int) -> list[int]:\n    numbers = []\n    a, b = 0, 1\n    for _ in range(count):\n        numbers.append(a)\n        a, b = b, a + b\n    return numbers\n\nprint(fibonacci(8))  # [0, 1, 1, 2, 3, 5, 8, 13]`,
    note: "Each new value is the sum of the two before it.",
  },
  {
    id: "prime",
    pattern: /\bprime\b/,
    title: "Check if a number is prime",
    code: `def is_prime(number: int) -> bool:\n    if number < 2:\n        return False\n    if number % 2 == 0:\n        return number == 2\n    factor = 3\n    while factor * factor <= number:\n        if number % factor == 0:\n            return False\n        factor += 2\n    return True\n\nprint([n for n in range(2, 20) if is_prime(n)])`,
    note: "You only need to test factors up to the square root of the number.",
  },
  {
    id: "sum-list",
    pattern: /\b(?:sums?|total|totals?)\b.*\b(?:list|numbers|items)\b|\b(?:list|numbers)\b.*\b(?:sums?|total|totals?)\b/,
    title: "Sum a list of numbers",
    code: `def total(numbers: list[float]) -> float:\n    return sum(numbers)\n\nprint(total([4, 8, 15, 16, 23, 42]))  # 108`,
    note: "`sum()` starts at 0. Pass a second argument to start from another value.",
  },
  {
    id: "average",
    pattern: /\baverage\b|\bmean\b/,
    title: "Find the average of a list",
    code: `def average(numbers: list[float]) -> float:\n    if not numbers:\n        return 0\n    return sum(numbers) / len(numbers)\n\nprint(average([4, 8, 10, 14]))  # 9.0`,
    note: "Check for an empty list first so you never divide by zero.",
  },
  {
    id: "largest",
    pattern: /\b(?:largest|biggest|maximum|max)\b.*\b(?:list|number|value)|\b(?:find|get)\b.*\b(?:largest|biggest|maximum|max)\b/,
    title: "Find the largest and smallest value",
    code: `def largest_and_smallest(numbers: list[float]) -> tuple[float, float]:\n    if not numbers:\n        raise ValueError("the list is empty")\n    return max(numbers), min(numbers)\n\nprint(largest_and_smallest([7, 2, 9, 4]))  # (9, 2)`,
    note: "`max()` and `min()` each scan the list once.",
  },
  {
    id: "remove-duplicates",
    pattern: /\b(?:remove|drop|delete)\b.*\bduplicates?\b/,
    title: "Remove duplicates from a list",
    code: `def unique(items: list) -> list:\n    return list(dict.fromkeys(items))\n\nprint(unique([3, 1, 3, 2, 1]))  # [3, 1, 2]`,
    note: "`dict.fromkeys` keeps the first-seen order. Use `set(items)` when order does not matter.",
  },
  {
    id: "sort-list",
    pattern: /\bsort(?:s|ed|ing)?\b.*\b(?:list|numbers|items)\b|\b(?:list|numbers|items)\b.*\bsort(?:s|ed|ing)?\b/,
    title: "Sort a list",
    code: `numbers = [5, 2, 9, 1]\nprint(sorted(numbers))          # [1, 2, 5, 9]\nprint(sorted(numbers, reverse=True))  # [9, 5, 2, 1]\n\nnumbers.sort()                  # changes the list in place\nprint(numbers)`,
    note: "`sorted()` returns a new list. `.sort()` changes the original list.",
  },
  {
    id: "word-count",
    pattern: /\b(?:count|number of)\b.*\bwords?\b|\bword count\b/,
    title: "Count words in a sentence",
    code: `def word_count(text: str) -> int:\n    return len(text.split())\n\nprint(word_count("one small step, then another small step"))  # 7`,
    note: "`split()` breaks on spaces and new lines. Punctuation stays attached to a word in this simple version.",
  },
  {
    id: "char-frequency",
    pattern: /\b(?:frequency|count)\b.*\b(?:characters?|letters?)\b|\bcharacter count\b/,
    title: "Count each character",
    code: `from collections import Counter\n\ndef character_counts(text: str) -> dict[str, int]:\n    return dict(Counter(text.lower()))\n\nprint(character_counts("banana"))  # {'b': 1, 'a': 3, 'n': 2}`,
    note: "`Counter` counts items in one pass.",
  },
  {
    id: "anagram",
    pattern: /\banagram\b/,
    title: "Check if two words are anagrams",
    code: `def is_anagram(first: str, second: str) -> bool:\n    clean = lambda text: sorted(ch.lower() for ch in text if ch.isalnum())\n    return clean(first) == clean(second)\n\nprint(is_anagram("listen", "silent"))  # True`,
    note: "Two words are anagrams when their sorted letters match.",
  },
  {
    id: "binary-search",
    pattern: /\bbinary search\b/,
    title: "Binary search a sorted list",
    code: `def binary_search(items: list[int], target: int) -> int:\n    low, high = 0, len(items) - 1\n    while low <= high:\n        middle = (low + high) // 2\n        if items[middle] == target:\n            return middle\n        if items[middle] < target:\n            low = middle + 1\n        else:\n            high = middle - 1\n    return -1\n\nprint(binary_search([1, 3, 5, 7, 9], 7))  # 3`,
    note: "The list must be sorted first. Each step halves the search range.",
  },
  {
    id: "leap-year",
    pattern: /\bleap year\b/,
    title: "Check if a year is a leap year",
    code: `def is_leap_year(year: int) -> bool:\n    return year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)\n\nprint(is_leap_year(2024), is_leap_year(1900))  # True False`,
    note: "A year is a leap year if it divides by 4, except centuries that do not divide by 400.",
  },
  {
    id: "multiplication-table",
    pattern: /\bmultiplication table\b/,
    title: "Print a multiplication table",
    code: `def table(number: int, up_to: int = 10) -> None:\n    for step in range(1, up_to + 1):\n        print(f"{number} x {step} = {number * step}")\n\ntable(7)`,
    note: "Change `up_to` to choose how many rows to print.",
  },
  {
    id: "temperature",
    pattern: /\b(?:celsius|fahrenheit|temperature)\b/,
    title: "Convert Celsius and Fahrenheit",
    code: `def celsius_to_fahrenheit(celsius: float) -> float:\n    return celsius * 9 / 5 + 32\n\ndef fahrenheit_to_celsius(fahrenheit: float) -> float:\n    return (fahrenheit - 32) * 5 / 9\n\nprint(celsius_to_fahrenheit(100))  # 212.0\nprint(fahrenheit_to_celsius(32))   # 0.0`,
    note: "Use `round(value, 1)` if you want one decimal place.",
  },
  {
    id: "dice",
    pattern: /\b(?:dice|die|roll)\b/,
    title: "Roll a die",
    code: `import random\n\nfor roll in range(1, 6):\n    print(f"Roll {roll}: {random.randint(1, 6)}")`,
    note: "`randint(1, 6)` includes both ends. Use `secrets.randbelow(6) + 1` for games with prizes.",
  },
  {
    id: "password",
    pattern: /\bpassword\b.*\b(?:generat|random|make|create)\b|\b(?:generat|random|make|create)\b.*\bpassword\b/,
    title: "Make a random password",
    code: `import secrets\nimport string\n\nalphabet = string.ascii_letters + string.digits + "!@#$%"\npassword = "".join(secrets.choice(alphabet) for _ in range(16))\nprint(password)`,
    note: "Use `secrets`, not `random`, for passwords. This is a learning example, not a password manager.",
  },
  {
    id: "calculator",
    pattern: /\bcalculator\b|\badd two numbers\b|\bsimple sum\b/,
    title: "Tiny calculator",
    code: `def calculate(a: float, b: float, operator: str) -> float | None:\n    if operator == "+":\n        return a + b\n    if operator == "-":\n        return a - b\n    if operator == "*":\n        return a * b\n    if operator == "/":\n        if b == 0:\n            raise ValueError("cannot divide by zero")\n        return a / b\n    raise ValueError(f"unknown operator: {operator}")\n\nprint(calculate(6, 3, "+"))  # 9`,
    note: "Change the numbers and the operator. The function raises a clear error for bad input.",
  },
  {
    id: "todo",
    pattern: /\bto.?do\b|\btask list\b/,
    title: "Tiny to-do list",
    code: `tasks: list[str] = []\n\ndef add_task(title: str) -> None:\n    tasks.append(title.strip())\n\ndef show_tasks() -> None:\n    if not tasks:\n        print("No tasks yet.")\n        return\n    for number, task in enumerate(tasks, start=1):\n        print(f"{number}. {task}")\n\nadd_task("read the lesson")\nadd_task("run the example")\nshow_tasks()`,
    note: "Add `remove` and `save to JSON` steps when you want the list to survive a restart.",
  },
  {
    id: "guess",
    pattern: /\bguess(?:ing)? game\b|\bnumber game\b/,
    title: "Number guessing game",
    code: `import random\n\nsecret = random.randint(1, 10)\nfor attempt in range(1, 4):\n    guess = int(input("Guess 1-10: "))\n    if guess == secret:\n        print(f"Correct in {attempt} tries!")\n        break\n    print("Higher" if guess < secret else "Lower")\nelse:\n    print(f"The number was {secret}.")`,
    note: "This script asks for input. The playground asks for each value before it runs.",
  },
  {
    id: "rock-paper-scissors",
    pattern: /\brock[, ]+paper[, ]+scissors\b|\bstone[, ]+paper[, ]+scissors\b/,
    title: "Rock, paper, scissors",
    code: `import random\n\nbeats = {"rock": "scissors", "paper": "rock", "scissors": "paper"}\n\ndef winner(player: str, computer: str) -> str:\n    if player == computer:\n        return "draw"\n    return "you win" if beats[player] == computer else "computer wins"\n\nplayer = input("rock, paper or scissors? ").strip().lower()\ncomputer = random.choice(list(beats))\nif player not in beats:\n    print("Choose rock, paper or scissors.")\nelse:\n    print(f"You chose {player}, computer chose {computer}: {winner(player, computer)}")`,
    note: "A dictionary makes the winning rule short and easy to check.",
  },
  {
    id: "sum-digits",
    pattern: /\bsum\b.*\bdigits?\b|\bdigits?\b.*\bsum\b/,
    title: "Sum the digits of a number",
    code: `def digit_sum(number: int) -> int:\n    return sum(int(digit) for digit in str(abs(number)))\n\nprint(digit_sum(472))  # 13`,
    note: "Convert the number to text, then turn each character back into an integer.",
  },
  {
    id: "flatten",
    pattern: /\bflatten\b/,
    title: "Flatten a nested list",
    code: `def flatten(items: list) -> list:\n    result = []\n    for item in items:\n        if isinstance(item, list):\n            result.extend(flatten(item))\n        else:\n            result.append(item)\n    return result\n\nprint(flatten([1, [2, [3, 4]], 5]))  # [1, 2, 3, 4, 5]`,
    note: "Recursion handles lists inside lists at any depth.",
  },
  {
    id: "merge-dicts",
    pattern: /\bmerge\b.*\bdict|\bdict.*\bmerge\b/,
    title: "Merge two dictionaries",
    code: `defaults = {"theme": "light", "font": 15}\noverrides = {"theme": "dark"}\n\nsettings = defaults | overrides\nprint(settings)  # {'theme': 'dark', 'font': 15}`,
    note: "The `|` operator returns a new dictionary. The right side wins on shared keys.",
  },
  {
    id: "file-read",
    pattern: /\bread(?:s|ing)?\b.*\b(?:text\s+)?file\b|\b(?:text\s+)?file\b.*\bread(?:s|ing)?\b/,
    title: "Read a text file",
    code: `from pathlib import Path\n\npath = Path("notes.txt")\nif not path.exists():\n    path.write_text("First line\\nSecond line\\n", encoding="utf-8")\n\nfor line in path.read_text(encoding="utf-8").splitlines():\n    print(line)`,
    note: "If `notes.txt` is missing, the script writes two sample lines first so it can run. Delete that block when you use your own file.",
  },
  {
    id: "file-write",
    pattern: /\bwrite\b.*\bfile\b|\bsave\b.*\b(?:text|file)\b/,
    title: "Write a text file",
    code: `from pathlib import Path\n\npath = Path("notes.txt")\npath.write_text("First line\\nSecond line\\n", encoding="utf-8")\nprint(path.read_text(encoding="utf-8"))`,
    note: "`write_text` replaces the file. Use `open(path, \"a\")` to add lines instead.",
  },
  {
    id: "json",
    pattern: /\bjson\b/,
    title: "Read a JSON file",
    code: `import json\nfrom pathlib import Path\n\npath = Path("data.json")\nif not path.exists():\n    path.write_text(json.dumps({"name": "Ada", "scores": [4, 8, 10]}), encoding="utf-8")\n\nloaded = json.loads(path.read_text(encoding="utf-8"))\nprint(loaded["name"], loaded["scores"])`,
    note: "If `data.json` is missing, the script writes a small sample first. JSON stores dictionaries, lists, strings, numbers, booleans and null.",
  },
  {
    id: "csv",
    pattern: /\bcsv\b|\bspreadsheet\b/,
    title: "Read a CSV file",
    code: `import csv\nfrom pathlib import Path\n\npath = Path("scores.csv")\nif not path.exists():\n    print("Create scores.csv with a header row first.")\nelse:\n    with path.open(newline="", encoding="utf-8") as handle:\n        rows = list(csv.DictReader(handle))\n    for row in rows[:5]:\n        print(row)`,
    note: "The first CSV row must hold the column names.",
  },
  {
    id: "countdown",
    pattern: /\bcountdown\b|\bcount down\b|\btimer\b/,
    title: "Countdown timer",
    code: `import time\n\nfor seconds in range(5, 0, -1):\n    print(seconds)\n    time.sleep(1)\n\nprint("Go!")`,
    note: "`time.sleep(1)` waits one second. Start with 3 on a slow machine.",
  },
  {
    id: "fizzbuzz",
    pattern: /\bfizz\s*buzz\b/,
    title: "FizzBuzz",
    code: `for number in range(1, 21):\n    if number % 15 == 0:\n        print("FizzBuzz")\n    elif number % 3 == 0:\n        print("Fizz")\n    elif number % 5 == 0:\n        print("Buzz")\n    else:\n        print(number)`,
    note: "Check 15 first, because 15 is a multiple of both 3 and 5.",
  },
  {
    id: "godot-move",
    pattern: /\b(?:gdscript|godot script|player movement|characterbody)\b/,
    title: "Godot 4 movement script",
    lang: "gdscript",
    code: `extends CharacterBody2D\n\n@export var speed: float = 220.0\n\nfunc _physics_process(_delta: float) -> void:\n    var direction := Input.get_vector("move_left", "move_right", "move_up", "move_down")\n    velocity = direction * speed\n    move_and_slide()`,
    note: "Add the four input actions in Project Settings → Input Map.",
  },
];

const NUMBER_WORDS = Object.freeze({
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, twenty: 20,
});

function normalizeCodeRequest(prompt) {
  let text = String(prompt || "").trim();
  for (const [pattern, replacement] of [
    [/\bpyhton\b|\bpythn\b|\bphyton\b|\bpthon\b/gi, "python"],
    [/\bprnit\b|\bpirnt\b|\bpritn\b|\bprnt\b/gi, "print"],
    [/\bwrte\b|\bwrit\b/gi, "write"],
    [/\bhelo\b/gi, "hello"],
  ]) text = text.replace(pattern, replacement);
  return text;
}

const FILLER_PREFIX = /^(?:(?:bro|bruh|ok|okay|alright|all right|right|well|hey|yo|hi|hello|please|pls|plz|just|now|so|hmm|uh|um|can you|could you|would you|will you|help me|i need(?: you)?(?: to)?|i want(?: to)?|i'd like(?: to)?|i would like(?: to)?|let'?s)\b[\s,:-]*)+/i;

function stripCodeFillers(prompt) {
  return String(prompt || "").trim().replace(FILLER_PREFIX, "").trim();
}

/** One owner for "is this a request to build code?". Returns the cleaned request body. */
export function scriptBuildRequest(prompt) {
  const raw = normalizeCodeRequest(prompt);
  if (!raw) return "";
  if (/\b(?:meaning|definition)\s+of\b|^give me the meaning\b/i.test(raw)) return "";
  const body = stripCodeFillers(raw);
  if (!body || /^(?:what|how|why|where|when|which|who)\b/i.test(body)) return "";
  // Meta conversation phrases are not code requests: "say that again" must
  // never become print("that again").
  if (/^(?:say|tell|repeat|speak)\s+(?:that|it|this|something|anything)\b(?:\s+(?:again|once more|more))?(?:\s+please)?[.!?]*$/i.test(body)
    || /^(?:say|repeat)\s+(?:it\s+|that\s+)?again\b/i.test(body)) return "";
  if (/^(?:write|make|create|build|code|generate|develop|give me|show me|print|prints|display|output|say)\b/i.test(body)) return body;
  if (/^(?:a|an|some|the)?\s*(?:small\s+|simple\s+|tiny\s+|new\s+|working\s+|python\s+)*(?:function|script|program|code|game)\b/i.test(body)
    && /\b(?:called|named|that|which|to|for|with|does|doing|returns?|takes?)\b/i.test(body)) return body;
  return "";
}

function pyString(value) {
  return JSON.stringify(String(value));
}

function cleanMessage(value, { keepPunctuation = false } = {}) {
  let text = String(value || "")
    .trim()
    .replace(/^(?:out\s+)?(?:(?:the|a|an)\s+)?(?:(?:word|text|message|string|greeting|line)\s+)?/i, "")
    .replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, "")
    .replace(/\s+to\s+(?:the\s+)?(?:screen|console|terminal|output|stdout|user|viewer|person)\b.*$/i, "")
    .replace(/\s+(?:in|with|using)\s+python\b.*$/i, "")
    .trim();
  if (!keepPunctuation) text = text.replace(/[.?!]+$/g, "").trim();
  return text;
}

function countValue(token) {
  const key = String(token || "").toLowerCase();
  if (NUMBER_WORDS[key]) return NUMBER_WORDS[key];
  const value = Number(key);
  return Number.isFinite(value) ? Math.floor(value) : 0;
}

/** The smallest useful script for a direct request: print text, a range, repeats or two numbers. */
function simpleScript(prompt) {
  const raw = normalizeCodeRequest(prompt);
  const lower = raw.toLowerCase();
  const make = (title, source, note) => ({ title, lang: "python", source, note });
  const skipTarget = /\b(?:numbers?|sum|total|average|even|odd|primes?|factorials?|tables?|files?|csv|lists?|items?|arrays?|dictionar(?:y|ies)|keys?|values?|characters?|letters?|words?|vowels?|reverse|sorted?|loops?|range|each|every|all|from|to|times|count|largest|smallest|maximum|minimum|squares?|cubes?|random|dice|password|date|time|result|results)\b/i;

  // Repeat a message a set number of times.
  const repeat = raw.match(/\b(?:print(?:s|ing)?|outputs?|displays?|says?|say)\s+(?:out\s+)?(?:(?:the|a|an)\s+)?(?:(?:word|text|message|string|greeting|line)\s+)?(.+?)\s+(?:for\s+)?([a-z]+|\d+)\s+times?\b/i);
  const repeatCount = repeat ? countValue(repeat[2]) : 0;
  if (repeat && repeatCount >= 1 && repeatCount <= 1000) {
    const message = cleanMessage(repeat[1], { keepPunctuation: true });
    if (message && message.length <= 80) {
      return make(
        `Print ${message} ${repeatCount} time${repeatCount === 1 ? "" : "s"}`,
        `for _ in range(${repeatCount}):\n    print(${pyString(message)})`,
        `\`range(${repeatCount})\` repeats the same line ${repeatCount} time${repeatCount === 1 ? "" : "s"}. Change the count or the text.`,
      );
    }
  }

  // Print a quoted literal exactly as written.
  const quoted = raw.match(/\b(?:print(?:s|ing)?|outputs?|displays?|says?|say)\s+(?:out\s+)?(?:(?:the|a|an)\s+)?(?:(?:word|text|message|string|greeting|line)\s+)?["'`“”‘’]([^"'`“”‘’]{1,120})["'`“”‘’]/i);
  if (quoted) {
    const text = quoted[1];
    return make(
      `Print “${text.length > 28 ? `${text.slice(0, 27)}…` : text}”`,
      `print(${pyString(text)})`,
      "Change the text inside the quotes to print something else. This script needs no input.",
    );
  }

  // Print a range of numbers, with optional even/odd filter, step and reverse order.
  const range = lower.match(/\b(?:numbers?\s+)?(?:from\s+)?(-?\d+)\s*(?:to|through|until|up to|down to|-)\s*(-?\d+)\b/);
  const numericAsk = /\b(?:print(?:s|ing)?|outputs?|displays?|numbers?|even|odd|counting|countdown)\b/.test(lower);
  const rangeBlocked = /\b(?:files?|csv|input|sum|average|total|tables?|lists?|arrays?|factorial|password|dice|roll|multiply|add|subtract|divide|plus|minus)\b/.test(lower);
  if (range && numericAsk && !rangeBlocked) {
    const a = Number(range[1]);
    const b = Number(range[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && a !== b) {
      const low = Math.min(a, b);
      const high = Math.max(a, b);
      const descending = a > b || /\b(?:reverse|backwards?|descending|down)\b/.test(lower);
      const wantsEven = /\beven\b/.test(lower);
      const wantsOdd = /\bodd\b/.test(lower);
      const stepMatch = lower.match(/\b(?:with\s+)?step(?:\s+of|\s+size)?\s+(\d+)\b|\bby\s+(\d+)\b/);
      let step = stepMatch ? Number(stepMatch[1] || stepMatch[2]) : 1;
      let first = low;
      let last = high;
      if (wantsEven || wantsOdd) {
        const parity = wantsEven ? 0 : 1;
        first = Math.abs(low % 2) === parity ? low : low + 1;
        last = Math.abs(high % 2) === parity ? high : high - 1;
        if (!stepMatch) step = 2;
      }
      if (Number.isFinite(step) && step >= 1 && step <= 100 && first <= last) {
        const args = descending
          ? `${last}, ${first - 1}, -${step}`
          : (step === 1 ? `${first}, ${last + 1}` : `${first}, ${last + 1}, ${step}`);
        const label = wantsEven ? "even " : wantsOdd ? "odd " : "";
        const printedOrder = descending ? `${last} down to ${first}` : `${first} to ${last}`;
        const stepText = wantsEven
          ? "The step keeps only even numbers. "
          : wantsOdd
            ? "The step keeps only odd numbers. "
            : step > 1 ? `The step of ${step} skips numbers between lines. ` : "";
        const coverage = step > 1 && !wantsEven && !wantsOdd
          ? `covers ${printedOrder} with step ${step}`
          : `prints ${printedOrder}${wantsEven || wantsOdd ? ` (the ${wantsEven ? "even" : "odd"} numbers)` : ""}`;
        const note = `${stepText}\`range(${args})\` stops before its end value, so it ${coverage}. Change the numbers for a different range.`;
        return make(`Print ${label}numbers ${a} to ${b}`, `for number in range(${args}):\n    print(number)`, note);
      }
    }
  }

  // Ask for a name, then greet it.
  const inputGreeting = /\b(?:ask(?:s|ing)?|input|enter|type|read)\b/.test(lower)
    && /\bname\b/.test(lower)
    && /\b(?:print(?:s|ing)?|greet(?:s|ing)?|say(?:s)?|hello|hi)\b/.test(lower)
    && !/\b(?:file|csv|list|dictionar(?:y|ies))\b/.test(lower);
  if (inputGreeting) {
    return make(
      "Greet by name",
      'name = input("Your name: ").strip() or "world"\nprint(f"Hello, {name}!")',
      "This script asks for input. The playground asks for each value before it runs.",
    );
  }

  // Add two numbers from user input.
  const inputSum = /\b(?:ask(?:s|ing)?|input|enter|type|read)\b/.test(lower)
    && /\b(?:two|2)\s+numbers?\b/.test(lower)
    && /\b(?:add|sum|total|plus)\b/.test(lower);
  if (inputSum) {
    return make(
      "Add two numbers from input",
      'first = float(input("First number: "))\nsecond = float(input("Second number: "))\ntotal = first + second\nprint(int(total) if total.is_integer() else total)',
      "This script asks for input. The playground asks for each value before it runs.",
    );
  }

  // Add, subtract, multiply or divide two numbers (script or function).
  const operations = [
    { pattern: /\b(?:add(?:s|ing)?|sum(?:s|ming)?\s+of|plus|addition)\b/, symbol: "+", title: "Add two numbers", fn: "add", verb: "add" },
    { pattern: /\b(?:subtract(?:s|ing)?|minus|subtraction)\b/, symbol: "-", title: "Subtract two numbers", fn: "subtract", verb: "subtract" },
    { pattern: /\b(?:multipl(?:y|ies|ying)|times|product)\b/, symbol: "*", title: "Multiply two numbers", fn: "multiply", verb: "multiply" },
    { pattern: /\b(?:divid(?:e|es|ing)|quotient)\b/, symbol: "/", title: "Divide two numbers", fn: "divide", verb: "divide" },
  ];
  const operation = operations.find((item) => item.pattern.test(lower));
  if (operation) {
    const NUM = "(-?\\d+(?:\\.\\d+)?)";
    const fromMatch = lower.match(new RegExp(`\\bsubtract(?:s|ing)?\\s+${NUM}\\s+from\\s+${NUM}`));
    const byMatch = lower.match(new RegExp(`\\b(?:multiply|multiplies|multiplying|divide|divides|dividing)\\s+${NUM}\\s+by\\s+${NUM}`));
    const pair = lower.match(new RegExp(`\\b${NUM}\\s*(?:and|to|\\+|,)\\s*${NUM}\\b`));
    const two = /\b(?:two|2)\s+numbers?\b/.test(lower);
    const codeWords = /\b(?:script|program|code|function)\b/.test(lower);
    const otherDomain = /\b(?:game|calculator|list|vector|item|point|score|string|file|table|menu|class)\b/.test(lower);
    if (fromMatch || byMatch || pair || two || (codeWords && !otherDomain)) {
      let a = "2";
      let b = "3";
      if (operation.symbol === "-" && fromMatch) {
        a = fromMatch[2];
        b = fromMatch[1];
      } else if (operation.symbol !== "+" && operation.symbol !== "-" && byMatch) {
        a = byMatch[1];
        b = byMatch[2];
      } else if (pair) {
        a = pair[1];
        b = pair[2];
      }
      const wantsFunction = /\bfunction\b/.test(lower);
      const source = wantsFunction
        ? `def ${operation.fn}(a, b):\n    return a ${operation.symbol} b\n\nprint(${operation.fn}(${a}, ${b}))`
        : `a = ${a}\nb = ${b}\nprint(a ${operation.symbol} b)`;
      const note = wantsFunction
        ? `Call \`${operation.fn}(a, b)\` with any two numbers.`
        : `Change \`a\` and \`b\` to ${operation.verb} your own numbers.`;
      return make(operation.title, source, note);
    }
  }

  // Print a name, a number, a small sum or plain text.
  const printMatch = raw.match(/\b(?:print(?:s|ing)?|outputs?|displays?|says?|say)\s+(?:out\s+)?(.+)$/i);
  const asksForInput = /\b(?:ask(?:s|ing)?|input|enter|type|read)\b/.test(lower);
  const metaTarget = printMatch && /^(?:(?:that|it|this|something|anything|more|again)(?:\s+(?:again|once more|more|please))*|(?:that|it|this)\s+again\b.*)$/i.test(cleanMessage(printMatch[1]));
  if (printMatch && !asksForInput && !metaTarget) {
    const target = cleanMessage(printMatch[1])
      .replace(/^(?:the\s+)?(?:answer|result|output)\s+(?:to|of)\s+/i, "")
      .replace(/^(?:the\s+)?number\s+(?=-?\d)/i, "")
      .trim();
    const lowerTarget = target.toLowerCase();
    if (/^(?:my|your|the user's) name$/.test(lowerTarget)) {
      return make("Print your name", "name = \"Your Name\"  # replace with your name\nprint(name)", "Replace `Your Name` with your own name.");
    }
    if (target.length && target.length <= 60 && target.split(/\s+/).length <= 8 && !skipTarget.test(target) && !/[\n\r{}[\]<>`]/.test(target)) {
      if (/^-?\d+(?:\.\d+)?$/.test(target)) {
        return make(`Print ${target}`, `print(${target})`, "This prints the number. Add quotes to print it as text instead.");
      }
      if (/^[-\d\s.+*/()]+$/.test(target) && /\d/.test(target) && /[+*/-]/.test(target)) {
        return make("Do a quick sum", `print(${target})`, "Python calculates the sum before it prints the result.");
      }
      return make(`Print ${target}`, `print(${pyString(target)})`, "Change the text inside the quotes to print something else. This script needs no input.");
    }
  }

  if (/\bhello(?:\s+world)?\b/.test(lower) && /\b(?:script|program|code)\b/.test(lower)) {
    return make("Hello world", "print(\"Hello, world!\")", "Change the text inside the quotes to print a different greeting.");
  }
  return null;
}

const PY_RESERVED = new Set(["False", "None", "True", "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del", "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal", "not", "or", "pass", "raise", "return", "try", "while", "with", "yield"]);

/** Turn snake_case names into words so intents match is_even, count_words and friends. Strings and comments stay exact. */
function semanticCodeText(raw) {
  return String(raw || "")
    .split(/\r?\n/)
    .map((line) => mapCode(line, (code) => code.replace(/\b([A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+)\b/g, (word) => word.replace(/_/g, " "))))
    .join("\n");
}

/** Read an explicit function name from "Function: name", "called name" or "def name". */
export function extractFunctionName(raw) {
  const patterns = [
    /(?:^|\n)\s*(?:python\s+)?function(?:\s+name)?\s*[:=]\s*[`"'“]?([A-Za-z_]\w*)[`"'”]?/i,
    /\bdef\s+([A-Za-z_]\w*)\s*\(/,
    /\b(?:called|named)\s*[`"'“]?([A-Za-z_]\w*)[`"'”]?/i,
    /\bfunction\s+[`"'“]?([A-Za-z_]\w*)[`"'”]?/i,
  ];
  for (const pattern of patterns) {
    const match = raw.match(pattern);
    const name = match?.[1] || "";
    if (!/^[A-Za-z_]\w*$/.test(name) || PY_RESERVED.has(name)) continue;
    if (/^(?:that|which|to|for|the|a|an|called|named|python|script|program|code|function|is|like|checks?|returns?|takes?)$/i.test(name)) continue;
    return name;
  }
  return "";
}

function cleanFunctionDescription(raw) {
  return String(raw || "")
    .replace(FILLER_PREFIX, "")
    .replace(/(?:^|\n)\s*(?:python\s+)?function(?:\s+name)?\s*[:=]\s*[`"'“]?[A-Za-z_]\w*[`"'”]?[^\n]*/gi, " ")
    .replace(/\b(?:called|named)\s+[A-Za-z_]\w*\b/gi, " ")
    .replace(/^(?:please\s+)?(?:write|make|create|build|give me|show me)\s+(?:me\s+)?(?:a\s+|an\s+|the\s+)?(?:small\s+|simple\s+|tiny\s+|full\s+|playable\s+|working\s+)?(?:python\s+)?(?:function|script|program|code|game)\s*/i, "")
    .replace(/\b(?:in|with|using)\s+python\b/gi, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s:,-]+|[\s:,-]+$/g, "")
    .trim();
}

/** A compact grid-game board starter. It runs with no input and no engine claim. */
function gridScript(raw, lower) {
  const explicit = extractFunctionName(raw);
  const duplicate = /\b(?:duplicate|clone|copy|same|equal|match|compare)\b/.test(lower)
    || /\b(?:duplicate|same|equal|match|compare)\b/i.test(String(explicit || "").replace(/_/g, " "));
  const name = explicit && explicit !== "show_board" ? explicit : (duplicate ? "is_like_duplicate" : "show_board");
  const wantsPredicate = duplicate && name !== "show_board";
  const start = `START = [\n    "........",\n    "........",\n    "..XX....",\n    "..XO....",\n    "........",\n    "........",\n    "........",\n    "........",\n]`;
  const show = `def show_board(board):\n    for row in board:\n        print(" ".join(row))`;
  if (wantsPredicate) {
    const source = `${start}\n\n${show}\n\ndef ${name}(board, other=None):\n    """Return True when two grid positions match, or when one row repeats."""\n    if other is not None:\n        return board == other\n    seen = set()\n    for row in board:\n        if row in seen:\n            return True\n        seen.add(row)\n    return False\n\n\nif __name__ == "__main__":\n    board = [row[:] for row in START]\n    show_board(board)\n    print("Same position:", ${name}(board, [row[:] for row in START]))\n    print("Repeated row:", ${name}(["........", "........", "X.......", "........"]))\n    print("Different position:", ${name}(board, ["........"] * 8))`;
    return {
      title: "Grid board checker",
      lang: "python",
      source,
      note: `This script prints a small grid board and checks a duplicate position with \`${name}\`. It is a compact board starter, not a full game engine.`,
    };
  }
  if (explicit && explicit !== "show_board") {
    const source = `${start}\n\n${show}\n\ndef ${name}():\n    """Print the starting grid board."""\n    show_board(START)\n\n\nif __name__ == "__main__":\n    ${name}()`;
    return {
      title: "Grid board checker",
      lang: "python",
      source,
      note: `\`${name}()\` prints the starting grid board. This is a compact board starter, not a full game engine.`,
    };
  }
  const source = `${start}\n\n${show}\n\n\nif __name__ == "__main__":\n    show_board(START)`;
  return {
    title: "Grid board checker",
    lang: "python",
    source,
    note: "This script prints the starting grid board. It is a compact board starter, not a full game engine.",
  };
}

/** A working duplicate checker for function asks that mention duplicates. */
function duplicateScript(raw, lower) {
  const explicit = extractFunctionName(raw);
  const namedWords = String(explicit || "").replace(/_/g, " ");
  const namedDuplicate = /\b(?:duplicate|duplicates|same|equal)\b/i.test(namedWords);
  const checkContext = /\b(?:has|have|contains?|check(?:s|ing)?|detect|any|is there|are there)\b[^.\n]{0,40}\bduplicates?\b/.test(lower)
    || /\b(?:is|are)\s+(?:a\s+)?duplicate\s+of\b/.test(lower)
    || /\bduplicates?\b[^.\n]{0,24}\b(?:list|array|items?|values?|collection|strings?|numbers|elements?)\b/.test(lower)
    || /\bduplicate\s+(?:items?|values?|elements?|entries?)\b/.test(lower)
    || /\bis\s+like\s+duplicate\b/.test(lower);
  if (!checkContext && !namedDuplicate) return null;
  if (/\b(?:remove|drop|delete)\b/.test(lower)) return null;
  // Counting, finding or listing repeats is not a yes/no checker.
  if (/\b(?:count|how many|number of|find|show|print|display|get all|return all|list all)\b/.test(lower)) return null;
  // "duplicate a list" or "duplicate files" means copy, not check for repeats.
  if (/\bto\s+duplicate\b|\bduplicat(?:e|es|ing)\s+(?:a|an|the|my|this|these|those|all|every|files?|folders?|directories|list|array|string|dictionary|dict|table|dataset|data|it|them)\b/.test(lower)) return null;
  const listish = /\b(?:list|array|items?|values?|collection|numbers|elements?|string|sentence|word)\b/.test(lower);
  const compare = /\b(?:another|two\s+(?:values?|numbers?|items?|strings?)|compare|equal|same\s+as|matches?)\b/.test(lower) && !listish;
  const valid = explicit && explicit !== "show_board" ? explicit : "";
  if (compare) {
    const name = valid || "is_duplicate";
    const source = `def ${name}(a, b):\n    """Return True when the two values match."""\n    return a == b\n\n\nif __name__ == "__main__":\n    print(${name}("grid", "grid"))  # True\n    print(${name}("grid", "board"))  # False`;
    return {
      title: "Compare two values",
      lang: "python",
      source,
      note: `\`${name}(a, b)\` returns True when both values are equal.`,
    };
  }
  const name = valid || "has_duplicates";
  const source = `def ${name}(value):\n    """Return True when a value appears more than once."""\n    seen = set()\n    for item in value:\n        if item in seen:\n            return True\n        seen.add(item)\n    return False\n\n\nif __name__ == "__main__":\n    print(${name}([1, 2, 2, 3]))  # True\n    print(${name}([1, 2, 3]))     # False`;
  return {
    title: "Check for duplicates",
    lang: "python",
    source,
    note: `\`${name}(items)\` returns True when a value repeats. \`seen\` is a set, so the check stays fast.`,
  };
}

/** Ask one useful question instead of returning an empty function skeleton. */
export function clarifyScriptAsk(prompt) {
  const raw = normalizeCodeRequest(prompt);
  const name = extractFunctionName(raw);
  const description = cleanFunctionDescription(raw);
  const topic = {
    term: name || "Python script",
    def: name ? `Function ${name} needs one input and output example.` : "Tell me the input and the expected output.",
  };
  const lines = name
    ? [
      `**I need one example before I write \`${name}\`.**`,
      "",
      `I can see the name, but not enough detail to guess what it should do.${description && description.length > 3 ? ` Your words: “${description.slice(0, 120)}”.` : ""}`,
      "",
      "Tell me:",
      `• what goes in, such as \`${name}([1, 2, 2])\``,
      "• what should come out, such as `True` or `3`",
      "• one plain sentence, such as “return True when the list has a duplicate”",
      "",
      "I will not return a do-nothing skeleton.",
    ]
    : [
      "**Tell me what the script should do in one example.**",
      "",
      "Give me one input and the output you expect. For example: “write a script that takes a list of numbers and prints the total.”",
      "",
      "I will not return a do-nothing skeleton.",
    ];
  return {
    text: lines.join("\n"),
    links: [{ label: "Open Functions lesson", href: "#/lesson/L25" }],
    kind: "guide",
    mode: "clarify",
    webQuery: false,
    topic,
    check: "Waiting for one example; no skeleton guessed",
    confidence: 0.6,
  };
}

/** Rename the main helper when the user asks for a specific function name. */
function renamePrimaryFunction(script, raw) {
  if (!script?.source || !/\bdef\s+/.test(script.source)) return script;
  const name = extractFunctionName(raw);
  if (!name || PY_RESERVED.has(name)) return script;
  const def = script.source.match(/\bdef\s+([A-Za-z_]\w*)\s*\(/);
  if (!def || def[1] === name) return script;
  const pattern = new RegExp(`\\b${def[1]}\\b`, "g");
  return {
    ...script,
    source: script.source.replace(pattern, name),
    note: String(script.note || "").replace(pattern, name),
  };
}

/** Write a small runnable program for a common request. */
export function generateCode(prompt) {
  const raw = normalizeCodeRequest(prompt);
  if (!raw || !scriptBuildRequest(prompt)) return null;
  const semantic = semanticCodeText(raw);
  const lower = semantic.toLowerCase();
  const gridWord = /\b(?:tic[- ]tac[- ]toe|noughts and crosses|grid (?:board|game)|board game|connect four|checkers|draughts|battleship)\b/.test(lower);
  if (gridWord && !/\b(?:godot|gdscript)\b/.test(lower)) {
    return gridScript(raw, lower);
  }
  // Raw first keeps quoted and snake_case text exact; the semantic pass then matches names like is_even.
  const simple = simpleScript(raw) || simpleScript(semantic);
  if (simple) return renamePrimaryFunction(simple, raw);
  const duplicate = duplicateScript(raw, lower);
  if (duplicate) return duplicate;
  for (const item of GENERATORS) {
    if ((item.id === "file-read" || item.id === "file-write") && /\bcsv\b|\bspreadsheet\b|\bjson\b/.test(lower)) continue;
    if (item.id === "file-write" && /\bread(?:s|ing)?\b.*\bfile\b|\bfile\b.*\bread(?:s|ing)?\b/.test(lower)) continue;
    if ((item.id === "word-count" || item.id === "char-frequency") && /\b(?:duplicate|duplicates|unique|distinct|repeated?)\b/.test(lower)) continue;
    if (item.pattern.test(lower)) {
      if (item.id === "even-odd" && extractFunctionName(raw) === "is_odd") {
        return {
          title: item.title,
          lang: item.lang || "python",
          source: `def is_odd(number: int) -> bool:\n    return number % 2 == 1\n\nfor value in (4, 7, 10):\n    print(value, "odd" if is_odd(value) else "even")`,
          note: "`% 2` gives the remainder. A remainder of 1 means the number is odd.",
        };
      }
      return renamePrimaryFunction({ title: item.title, lang: item.lang || "python", source: item.code, note: item.note }, raw);
    }
  }
  // A generic user-input script goes after the specific generators, so
  // "takes a string as input and reverses it" still gets the reverse-string
  // generator instead of a generic read-and-print example.
  const inputIntent = /\b(?:user\s*input|userinput|takes?\s+input|with\s+input|asks?\s+for\s+input|accepts?\s+input|uses?\s+input|reads?\s+input|input\s+from\s+(?:the\s+)?user)\b/.test(lower)
    || (/\binput\b/.test(lower) && /\b(?:ask(?:s|ing)?|script|program|function|takes?|uses?|reads?|gets?|accepts?|enter|type)\b/.test(lower));
  if (inputIntent) {
    return {
      title: "Read user input",
      lang: "python",
      source: 'value = input("Enter something: ")\nprint(f"You entered: {value}")',
      note: "This script asks for input. The playground asks for each value before it runs.",
    };
  }
  // No do-nothing skeleton here. Callers use clarifyScriptAsk() for a focused question.
  return null;
}

/** One clean answer format for every generated local script. */
export function scriptAnswerText(script) {
  const title = script?.title || "Python script";
  const lang = script?.lang || "python";
  const note = script?.note ? `\n\n${script.note}` : "";
  return `**${title}**\n\n\`\`\`${lang}\n${script?.source || ""}\n\`\`\`${note}\n\nRun it in the playground to see the output.`;
}

/** Shared answer object so every local script entry shows the same honest check. */
export function scriptAnswer(script) {
  return {
    text: scriptAnswerText(script),
    links: [{ label: "Open the playground", href: "#/playground" }],
    kind: "example",
    mode: "code",
    verified: false,
    confidence: 0.78,
    check: "Checked template; not run yet",
    topic: { term: script?.title || "Python script", def: script?.note || "" },
  };
}
