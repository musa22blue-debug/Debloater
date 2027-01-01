// Offline helpers for playground input(): read Python-like stdin lines and
// find input() calls (with simple range loops) before a run starts.

const MAX_FIELDS = 50;

/** Split stdin the same way Python's str.splitlines() does for a textarea. */
export function inputLines(text) {
  const raw = String(text ?? "").replace(/\r\n?/g, "\n");
  if (!raw) return [];
  const lines = raw.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** Join values so Python's splitlines() gives back exactly one line per value. */
export function joinInputLines(values) {
  const list = values.map((value) => String(value ?? "").replace(/\r\n?/g, "\n"));
  if (!list.length) return "";
  let text = list.join("\n");
  // splitlines() drops one trailing line break, so protect a final empty value.
  if (list[list.length - 1] === "") text += "\n";
  return text;
}

// Replace comments and string bodies with spaces. Indices and newlines stay
// aligned with the original source so prompt text can still be read from it.
function maskPython(source) {
  const text = String(source || "");
  const out = text.split("");
  const n = text.length;
  const blank = (start, end) => {
    for (let i = start; i < end; i += 1) {
      if (out[i] !== "\n" && out[i] !== "\r") out[i] = " ";
    }
  };
  let i = 0;
  while (i < n) {
    const ch = text[i];
    if (ch === "#") {
      let j = i;
      while (j < n && text[j] !== "\n") j += 1;
      blank(i, j);
      i = j;
      continue;
    }
    if (ch === "\"" || ch === "'") {
      const triple = text.slice(i, i + 3) === ch.repeat(3);
      const quote = triple ? ch.repeat(3) : ch;
      let j = i + quote.length;
      while (j < n) {
        if (text[j] === "\\") { j += 2; continue; }
        if (triple) {
          if (text.slice(j, j + 3) === quote) { j += 3; break; }
          j += 1;
        } else {
          if (text[j] === ch) { j += 1; break; }
          if (text[j] === "\n") break;
          j += 1;
        }
      }
      blank(i, j);
      i = j;
      continue;
    }
    i += 1;
  }
  return out.join("");
}

function readPromptString(source, index) {
  let i = index;
  while (i < source.length && /\s/.test(source[i])) i += 1;
  const ch = source[i];
  if (ch !== "\"" && ch !== "'") return "";
  const triple = source.slice(i, i + 3) === ch.repeat(3);
  const quote = triple ? ch.repeat(3) : ch;
  let j = i + quote.length;
  let out = "";
  const escapes = { n: "\n", t: "\t", r: "\r", "\\": "\\", "'": "'", "\"": "\"" };
  while (j < source.length) {
    if (source[j] === "\\") {
      const next = source[j + 1];
      if (next === undefined) break;
      out += escapes[next] ?? next;
      j += 2;
      continue;
    }
    if (source.slice(j, j + quote.length) === quote) break;
    out += source[j];
    j += 1;
  }
  return out;
}

function rangeCount(args) {
  const parts = String(args || "").split(",").map((part) => part.trim()).filter(Boolean);
  if (!parts.length || parts.length > 3) return null;
  const numbers = parts.map((part) => (/^[-+]?\d+$/.test(part) ? Number(part) : null));
  if (numbers.some((value) => value === null)) return null;
  let [start, stop, step] = numbers.length === 1
    ? [0, numbers[0], 1]
    : [numbers[0], numbers[1], numbers[2] ?? 1];
  if (step === 0) return 0;
  if ((step > 0 && start >= stop) || (step < 0 && start <= stop)) return 0;
  return Math.max(0, Math.ceil((stop - start) / step));
}

/**
 * Find real input() calls, ignoring comments and strings. Simple
 * `for ... in range(...)` loops multiply the values they ask for.
 * Returns prompts in call order (capped to keep the dialog small).
 */
export function analyzeInputCalls(source) {
  const text = String(source || "").replace(/\r\n?/g, "\n");
  const masked = maskPython(text);
  const maskedLines = masked.split("\n");
  const sourceLines = text.split("\n");
  const lineStarts = [];
  let offset = 0;
  for (const line of sourceLines) {
    lineStarts.push(offset);
    offset += line.length + 1;
  }
  const loops = [];
  const prompts = [];
  for (let index = 0; index < maskedLines.length; index += 1) {
    const maskedLine = maskedLines[index];
    const stripped = maskedLine.trim();
    if (!stripped) continue;
    const indent = maskedLine.match(/^[ \t]*/)[0].replace(/\t/g, "    ").length;
    while (loops.length && loops[loops.length - 1].indent >= indent) loops.pop();
    const loopMatch = stripped.match(/^for\s+.+\s+in\s+range\s*\(([^)]*)\)\s*:/);
    const loopIterations = loopMatch ? rangeCount(loopMatch[1]) : null;
    const inlineBody = loopMatch && /:\s*\S/.test(stripped);
    const linePrompts = [];
    const regex = /\binput\s*\(/g;
    let match;
    while ((match = regex.exec(maskedLine))) {
      if (match.index > 0 && maskedLine[match.index - 1] === ".") continue;
      const openIndex = match.index + match[0].lastIndexOf("(");
      const absolute = lineStarts[index] + openIndex + 1;
      const rawPrompt = readPromptString(text, absolute).replace(/\s+/g, " ").trim();
      linePrompts.push(rawPrompt || `Value ${linePrompts.length + 1}`);
    }
    if (linePrompts.length) {
      let multiplier = loops.reduce((product, loop) => product * loop.iterations, 1);
      if (inlineBody && loopIterations && loopIterations > 0) multiplier *= loopIterations;
      // Repeat the whole line, not each call, so iteration order stays right.
      for (let n = 0; n < multiplier && prompts.length < MAX_FIELDS; n += 1) {
        for (const prompt of linePrompts) {
          if (prompts.length >= MAX_FIELDS) break;
          prompts.push(prompt);
        }
      }
    }
    if (loopMatch && loopIterations !== null && loopIterations > 0) loops.push({ indent, iterations: loopIterations });
  }
  return { count: prompts.length, prompts };
}

/** Build dialog fields from detected prompts, existing stdin and a minimum. */
export function inputFields(source, existingLines = [], minValues = 0) {
  const analysis = analyzeInputCalls(source);
  const existing = existingLines.map((value) => String(value ?? ""));
  const total = Math.max(analysis.count, existing.length, Number(minValues) || 0);
  const fields = [];
  for (let index = 0; index < total; index += 1) {
    fields.push({
      label: analysis.prompts[index] || `Value ${index + 1}`,
      value: existing[index] ?? "",
    });
  }
  return { count: total, fields };
}
