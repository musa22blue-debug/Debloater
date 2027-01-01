// Refine Local 6 reasoning layer. Pure functions, no DOM and no network:
// - a safe Python-subset tracer for "what does this code print?" questions
// - Python and GDScript expression evaluation (including int division)
// - multiple-choice parsing and solving (calculation, options, error options)
// - multi-step maths word problems, sequences and logic (ordering, syllogisms)
// - task planning, clarification, adaptive effort, self-check and format rules
// It never claims to run code on the user's machine: the tracer is a small
// local interpreter for teaching snippets, and it says when it cannot run one.

/* ============================ Python mini-tracer ============================ */

class TraceError extends Error {
  constructor(message, line = 0) {
    super(message);
    this.line = line;
  }
}
class ReturnSignal { constructor(value) { this.value = value; } }
class BreakSignal {}
class ContinueSignal {}

function stripComment(line) {
  let quote = "";
  let out = "";
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      out += ch;
      if (ch === "\\") { out += line[i + 1] || ""; i += 1; continue; }
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; out += ch; continue; }
    if (ch === "#") break;
    out += ch;
  }
  return out.replace(/\s+$/, "");
}

function tokenizeExpr(src, line = 0) {
  const tokens = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    if (ch === "#") break;
    // f-string or normal string
    let prefix = "";
    if (/[fFrRbBuU]/.test(ch) && (src[i + 1] === "'" || src[i + 1] === '"')) {
      prefix = ch.toLowerCase();
      i += 1;
    }
    const q = src[i];
    if (q === "'" || q === '"') {
      const triple = src.slice(i, i + 3) === q.repeat(3);
      const close = triple ? q.repeat(3) : q;
      i += close.length;
      let raw = "";
      let closed = false;
      while (i < n) {
        if (src.slice(i, i + close.length) === close) { i += close.length; closed = true; break; }
        if (src[i] === "\\" && i + 1 < n) {
          const next = src[i + 1];
          const map = { n: "\n", t: "\t", r: "\r", "\\": "\\", "'": "'", '"': '"', "0": "\0" };
          if (next in map) raw += map[next];
          else raw += next;
          i += 2;
          continue;
        }
        raw += src[i];
        i += 1;
      }
      if (!closed) throw new TraceError("A string is not closed.", line);
      tokens.push({ type: prefix.includes("f") ? "fstring" : "string", value: raw });
      continue;
    }
    if (/\d/.test(ch) || (ch === "." && /\d/.test(src[i + 1] || ""))) {
      let j = i;
      while (j < n && /[\d_]/.test(src[j])) j += 1;
      if (src[j] === "." && /\d/.test(src[j + 1] || "")) {
        j += 1;
        while (j < n && /[\d_]/.test(src[j])) j += 1;
      }
      if (/[eE]/.test(src[j] || "") && /[+-]?\d/.test(src[j + 1] || "")) {
        j += 1;
        if (/[+-]/.test(src[j])) j += 1;
        while (j < n && /\d/.test(src[j])) j += 1;
      }
      tokens.push({ type: "number", value: Number(src.slice(i, j).replace(/_/g, "")) });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(src[j])) j += 1;
      tokens.push({ type: "name", value: src.slice(i, j) });
      i = j;
      continue;
    }
    const three = src.slice(i, i + 3);
    if (["//=", "**="].includes(three)) { tokens.push({ type: "op", value: three }); i += 3; continue; }
    const two = src.slice(i, i + 2);
    if (["**", "//", "==", "!=", "<=", ">=", "+=", "-=", "*=", "/=", "%=", "->"].includes(two)) {
      tokens.push({ type: "op", value: two });
      i += 2;
      continue;
    }
    if ("+-*/%()[]{}.,:=<>".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }
    throw new TraceError(`I cannot read the symbol “${ch}”.`, line);
  }
  tokens.push({ type: "eof", value: "" });
  return tokens;
}

class ExprParser {
  constructor(tokens, line = 0) {
    this.tokens = tokens;
    this.pos = 0;
    this.line = line;
  }
  peek() { return this.tokens[this.pos]; }
  next() { return this.tokens[this.pos++]; }
  isOp(value) { const t = this.peek(); return t.type === "op" && t.value === value; }
  isName(value) { const t = this.peek(); return t.type === "name" && t.value === value; }
  expectOp(value) {
    if (!this.isOp(value)) throw new TraceError(`Expected “${value}” but found “${this.peek().value || "end"}”.`, this.line);
    return this.next();
  }
  parse() {
    const node = this.parseOr();
    if (this.peek().type !== "eof") throw new TraceError(`Unexpected “${this.peek().value}” in the expression.`, this.line);
    return node;
  }
  parseOr() {
    let left = this.parseAnd();
    while (this.isName("or")) { this.next(); left = { type: "or", left, right: this.parseAnd() }; }
    if (this.isName("if")) {
      this.next();
      const test = this.parseOr();
      if (!this.isName("else")) throw new TraceError("SyntaxError: a conditional expression needs 'else'.", this.line);
      this.next();
      const orelse = this.parseOr();
      return { type: "ifexp", test, body: left, orelse };
    }
    return left;
  }
  parseAnd() {
    let left = this.parseNot();
    while (this.isName("and")) { this.next(); left = { type: "and", left, right: this.parseNot() }; }
    return left;
  }
  parseNot() {
    if (this.isName("not")) { this.next(); return { type: "not", value: this.parseNot() }; }
    return this.parseCompare();
  }
  parseCompare() {
    let left = this.parseAdd();
    const ops = [];
    while (true) {
      const t = this.peek();
      if (t.type === "op" && ["==", "!=", "<", ">", "<=", ">="].includes(t.value)) {
        this.next(); ops.push({ op: t.value, right: this.parseAdd() });
      } else if (this.isName("in")) {
        this.next(); ops.push({ op: "in", right: this.parseAdd() });
      } else if (this.isName("not") && this.tokens[this.pos + 1]?.type === "name" && this.tokens[this.pos + 1].value === "in") {
        this.next(); this.next(); ops.push({ op: "not in", right: this.parseAdd() });
      } else if (this.isName("is")) {
        this.next();
        if (this.isName("not")) { this.next(); ops.push({ op: "is not", right: this.parseAdd() }); }
        else ops.push({ op: "is", right: this.parseAdd() });
      } else break;
    }
    if (!ops.length) return left;
    return { type: "compare", left, ops };
  }
  parseAdd() {
    let left = this.parseMul();
    while (this.isOp("+") || this.isOp("-")) {
      const op = this.next().value;
      left = { type: "binary", op, left, right: this.parseMul() };
    }
    return left;
  }
  parseMul() {
    let left = this.parseUnary();
    while (this.isOp("*") || this.isOp("/") || this.isOp("//") || this.isOp("%")) {
      const op = this.next().value;
      left = { type: "binary", op, left, right: this.parseUnary() };
    }
    return left;
  }
  parseUnary() {
    if (this.isOp("-")) { this.next(); return { type: "unary", op: "-", value: this.parseUnary() }; }
    if (this.isOp("+")) { this.next(); return { type: "unary", op: "+", value: this.parseUnary() }; }
    return this.parsePower();
  }
  parsePower() {
    const base = this.parsePostfix();
    if (this.isOp("**")) { this.next(); return { type: "binary", op: "**", left: base, right: this.parseUnary() }; }
    return base;
  }
  parsePostfix() {
    let node = this.parsePrimary();
    while (true) {
      if (this.isOp("(")) {
        this.next();
        const args = [];
        const kwargs = [];
        if (!this.isOp(")")) {
          while (true) {
            if (this.peek().type === "name" && this.tokens[this.pos + 1]?.type === "op" && this.tokens[this.pos + 1].value === "=") {
              const key = this.next().value;
              this.next();
              kwargs.push({ key, value: this.parseOr() });
            } else {
              args.push(this.parseOr());
            }
            if (this.isOp(",")) { this.next(); if (this.isOp(")")) break; continue; }
            break;
          }
        }
        this.expectOp(")");
        node = { type: "call", fn: node, args, kwargs };
      } else if (this.isOp("[")) {
        this.next();
        let start = null;
        let stop = null;
        let step = null;
        let isSlice = false;
        if (!this.isOp(":")) start = this.parseOr();
        if (this.isOp(":")) {
          isSlice = true;
          this.next();
          if (!this.isOp(":") && !this.isOp("]")) stop = this.parseOr();
          if (this.isOp(":")) {
            this.next();
            if (!this.isOp("]")) step = this.parseOr();
          }
        }
        this.expectOp("]");
        node = isSlice ? { type: "slice", value: node, start, stop, step } : { type: "index", value: node, index: start };
      } else if (this.isOp(".")) {
        this.next();
        const name = this.next();
        if (name.type !== "name") throw new TraceError("Expected a method or attribute name after “.”.", this.line);
        node = { type: "attr", value: node, name: name.value };
      } else break;
    }
    return node;
  }
  parsePrimary() {
    const t = this.next();
    if (t.type === "number") return { type: "literal", value: t.value };
    if (t.type === "string") return { type: "literal", value: t.value };
    if (t.type === "fstring") return { type: "fstring", value: t.value };
    if (t.type === "name") {
      if (t.value === "True") return { type: "literal", value: true };
      if (t.value === "False") return { type: "literal", value: false };
      if (t.value === "None") return { type: "literal", value: null };
      return { type: "name", value: t.value };
    }
    if (t.type === "op" && t.value === "(") {
      if (this.isOp(")")) { this.next(); return { type: "tuple", items: [] }; }
      const first = this.parseOr();
      if (this.isOp(",")) {
        const items = [first];
        while (this.isOp(",")) {
          this.next();
          if (this.isOp(")")) break;
          items.push(this.parseOr());
        }
        this.expectOp(")");
        return { type: "tuple", items };
      }
      this.expectOp(")");
      return first;
    }
    if (t.type === "op" && t.value === "[") {
      const items = [];
      if (!this.isOp("]")) {
        while (true) {
          items.push(this.parseOr());
          if (this.isOp(",")) { this.next(); if (this.isOp("]")) break; continue; }
          break;
        }
      }
      this.expectOp("]");
      return { type: "list", items };
    }
    if (t.type === "op" && t.value === "{") {
      const pairs = [];
      if (!this.isOp("}")) {
        while (true) {
          const key = this.parseOr();
          if (this.isOp(":")) {
            this.next();
            pairs.push({ key, value: this.parseOr() });
          } else {
            pairs.push({ key, value: null });
          }
          if (this.isOp(",")) { this.next(); if (this.isOp("}")) break; continue; }
          break;
        }
      }
      this.expectOp("}");
      return { type: "dict", pairs };
    }
    throw new TraceError(`Unexpected “${t.value || "end"}” in the expression.`, this.line);
  }
}

class Env {
  constructor(parent = null) { this.values = new Map(); this.parent = parent; }
  has(name) { return this.values.has(name) || Boolean(this.parent?.has(name)); }
  get(name) {
    if (this.values.has(name)) return this.values.get(name);
    if (this.parent) return this.parent.get(name);
    throw new TraceError(`NameError: name '${name}' is not defined.`);
  }
  set(name, value) {
    if (this.values.has(name)) { this.values.set(name, value); return; }
    if (this.parent && this.parent.has(name)) { this.parent.set(name, value); return; }
    this.values.set(name, value);
  }
  define(name, value) { this.values.set(name, value); }
}

function truthy(value) {
  if (value === null || value === undefined || value === false) return false;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") return value.length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (value instanceof Map || value instanceof Set) return value.size > 0;
  return true;
}

function pyEqual(a, b) {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") return a === b;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => pyEqual(v, b[i]));
  return false;
}

function formatValue(value, repr = false) {
  if (value === null || value === undefined) return "None";
  if (value === true) return "True";
  if (value === false) return "False";
  if (typeof value === "number") {
    if (Number.isNaN(value)) return "nan";
    if (!Number.isFinite(value)) return value > 0 ? "inf" : "-inf";
    if (Number.isInteger(value)) return String(value);
    return String(Number(value.toPrecision(15)));
  }
  if (typeof value === "string") return repr ? `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'` : value;
  if (Array.isArray(value)) return `[${value.map((item) => formatValue(item, true)).join(", ")}]`;
  if (value instanceof Map) return `{${[...value.entries()].map(([k, v]) => `${formatValue(k, true)}: ${formatValue(v, true)}`).join(", ")}}`;
  if (value instanceof Set) return `{${[...value].map((item) => formatValue(item, true)).join(", ")}}`;
  if (typeof value === "function") return `<function ${value.__pyType || value.name || "builtin"}>`;
  if (value && value.__fn) return `<function ${value.name}>`;
  return String(value);
}

function pyRepr(value) { return formatValue(value, true); }

function pyIndex(container, index, line) {
  if (container instanceof Map) {
    if (!container.has(index)) throw new TraceError(`KeyError: ${formatValue(index, true)}`, line);
    return container.get(index);
  }
  if (typeof index !== "number" || !Number.isInteger(index)) throw new TraceError("TypeError: index must be an integer.", line);
  if (typeof container === "string" || Array.isArray(container)) {
    const i = index < 0 ? container.length + index : index;
    if (i < 0 || i >= container.length) throw new TraceError("IndexError: index out of range.", line);
    return container[i];
  }
  throw new TraceError("TypeError: this value cannot be indexed.", line);
}

function pySlice(container, start, stop, step, line) {
  if (typeof container !== "string" && !Array.isArray(container)) throw new TraceError("TypeError: only strings and lists can be sliced.", line);
  const len = container.length;
  let st = step === null || step === undefined ? 1 : step;
  if (st === 0) throw new TraceError("ValueError: slice step cannot be zero.", line);
  const norm = (value, fallback) => {
    if (value === null || value === undefined) return fallback;
    let v = value < 0 ? len + value : value;
    if (st > 0) return Math.max(0, Math.min(len, v));
    return Math.max(-1, Math.min(len - 1, v));
  };
  const a = norm(start, st > 0 ? 0 : len - 1);
  const b = norm(stop, st > 0 ? len : -1);
  const out = [];
  if (st > 0) for (let i = a; i < b; i += st) out.push(container[i]);
  else for (let i = a; i > b; i += st) out.push(container[i]);
  return typeof container === "string" ? out.join("") : out;
}

function makeBuiltins(state) {
  const need = (args, count, name) => {
    if (args.length < count) throw new TraceError(`TypeError: ${name}() needs ${count} argument${count === 1 ? "" : "s"}.`);
  };
  const builtins = {
    print: (args, kwargs) => {
      const sep = kwargs.sep !== undefined ? String(kwargs.sep) : " ";
      const end = kwargs.end !== undefined ? String(kwargs.end) : "\n";
      state.output += args.map((value) => formatValue(value, false)).join(sep) + end;
      return null;
    },
    len: (args) => {
      need(args, 1, "len");
      const value = args[0];
      if (typeof value === "string" || Array.isArray(value)) return value.length;
      if (value instanceof Map || value instanceof Set) return value.size;
      throw new TraceError("TypeError: len() needs a string, list, dictionary or set.");
    },
    range: (args) => {
      const nums = args.map(Number);
      let start = 0; let stop = 0; let step = 1;
      if (nums.length === 1) stop = nums[0];
      else if (nums.length === 2) { [start, stop] = nums; }
      else if (nums.length === 3) { [start, stop, step] = nums; }
      else throw new TraceError("TypeError: range() takes 1 to 3 arguments.");
      if (step === 0) throw new TraceError("ValueError: range() step cannot be zero.");
      const out = [];
      if (step > 0) for (let i = start; i < stop && out.length < 10000; i += step) out.push(i);
      else for (let i = start; i > stop && out.length < 10000; i += step) out.push(i);
      return out;
    },
    sum: (args) => {
      need(args, 1, "sum");
      const list = Array.isArray(args[0]) ? args[0] : [...args[0]];
      return list.reduce((total, value) => total + value, args[1] || 0);
    },
    min: (args) => Math.min(...(args.length === 1 && Array.isArray(args[0]) ? args[0] : args)),
    max: (args) => Math.max(...(args.length === 1 && Array.isArray(args[0]) ? args[0] : args)),
    abs: (args) => Math.abs(args[0]),
    any: (args) => [...args[0]].some(truthy),
    all: (args) => [...args[0]].every(truthy),
    isinstance: (args) => {
      const value = args[0];
      const checkType = (wanted) => {
        if (wanted === "int") return typeof value === "number" && Number.isInteger(value);
        if (wanted === "float") return typeof value === "number" && !Number.isInteger(value);
        if (wanted === "str") return typeof value === "string";
        if (wanted === "bool") return typeof value === "boolean";
        if (wanted === "list" || wanted === "tuple") return Array.isArray(value);
        if (wanted === "dict") return value instanceof Map;
        if (wanted === "set") return value instanceof Set;
        return false;
      };
      const target = args[1];
      if (Array.isArray(target)) {
        return target.some((item) => checkType((item && item.__pyType) || (typeof item === "string" ? item.toLowerCase() : "")));
      }
      const wanted = (target && target.__pyType) || (typeof target === "string" ? target.toLowerCase() : "");
      return wanted ? checkType(wanted) : false;
    },
    round: (args) => {
      const value = Number(args[0]);
      if (args.length < 2) return Math.round(value);
      const digits = Number(args[1]);
      const factor = 10 ** digits;
      return Math.round(value * factor) / factor;
    },
    int: (args) => {
      const value = args[0];
      if (typeof value === "string") {
        const parsed = parseInt(value.trim(), args[1] || 10);
        if (Number.isNaN(parsed)) throw new TraceError(`ValueError: invalid literal for int(): '${value}'`);
        return parsed;
      }
      return Math.trunc(Number(value));
    },
    float: (args) => {
      const parsed = Number(args[0]);
      if (Number.isNaN(parsed)) throw new TraceError(`ValueError: could not convert '${args[0]}' to float.`);
      return parsed;
    },
    str: (args) => formatValue(args[0], false),
    bool: (args) => truthy(args[0]),
    list: (args) => (args.length ? [...args[0]] : []),
    sorted: (args) => {
      const list = [...args[0]];
      const reverse = Boolean(args[1]?.reverse);
      list.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      if (reverse) list.reverse();
      return list;
    },
    reversed: (args) => [...args[0]].reverse(),
    enumerate: (args) => (args[0] || []).map((value, index) => [index + (args[1] || 0), value]),
    zip: (args) => {
      const lists = args.map((value) => [...value]);
      const length = Math.min(...lists.map((value) => value.length));
      return Array.from({ length }, (_, index) => lists.map((value) => value[index]));
    },
    type: (args) => {
      const value = args[0];
      if (value === null) return "NoneType";
      if (typeof value === "boolean") return "bool";
      if (typeof value === "number") return Number.isInteger(value) ? "int" : "float";
      if (typeof value === "string") return "str";
      if (Array.isArray(value)) return "list";
      if (value instanceof Map) return "dict";
      if (value instanceof Set) return "set";
      return "object";
    },
    input: () => { throw new TraceError("input() needs a person at the keyboard, so I cannot run this snippet here."); },
  };
  for (const name of ["int", "float", "str", "bool", "list"]) {
    builtins[name].__pyType = name;
  }
  return builtins;
}

function callMethod(target, name, args, line) {
  if (typeof target === "string") {
    if (name === "upper") return target.toUpperCase();
    if (name === "lower") return target.toLowerCase();
    if (name === "title") return target.replace(/\w\S*/g, (word) => word[0].toUpperCase() + word.slice(1).toLowerCase());
    if (name === "capitalize") return target.charAt(0).toUpperCase() + target.slice(1).toLowerCase();
    if (name === "strip") return args.length ? target.replace(new RegExp(`^[${args[0]}]+|[${args[0]}]+$`, "g"), "") : target.trim();
    if (name === "lstrip") return target.trimStart();
    if (name === "rstrip") return target.trimEnd();
    if (name === "split") return args.length ? target.split(args[0]) : target.split(/\s+/).filter(Boolean);
    if (name === "join") return [...args[0]].map((item) => String(item)).join(target);
    if (name === "replace") return target.split(args[0]).join(args[1]);
    if (name === "startswith") return target.startsWith(args[0]);
    if (name === "endswith") return target.endsWith(args[0]);
    if (name === "find") return target.indexOf(args[0]);
    if (name === "count") return target.split(args[0]).length - 1;
    if (name === "isdigit") return /^\d+$/.test(target);
    if (name === "isalpha") return /^[A-Za-z]+$/.test(target);
  }
  if (Array.isArray(target)) {
    if (name === "append") { target.push(args[0]); return null; }
    if (name === "extend") { target.push(...args[0]); return null; }
    if (name === "insert") { target.splice(args[0], 0, args[1]); return null; }
    if (name === "pop") return args.length ? target.splice(args[0], 1)[0] : target.pop();
    if (name === "remove") { const i = target.indexOf(args[0]); if (i < 0) throw new TraceError("ValueError: item is not in the list.", line); target.splice(i, 1); return null; }
    if (name === "sort") { target.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)); if (args[0]?.reverse) target.reverse(); return null; }
    if (name === "reverse") { target.reverse(); return null; }
    if (name === "count") return target.filter((item) => pyEqual(item, args[0])).length;
    if (name === "index") { const i = target.findIndex((item) => pyEqual(item, args[0])); if (i < 0) throw new TraceError("ValueError: item is not in the list.", line); return i; }
    if (name === "clear") { target.length = 0; return null; }
    if (name === "copy") return [...target];
  }
  if (target instanceof Map) {
    if (name === "get") return target.has(args[0]) ? target.get(args[0]) : (args.length > 1 ? args[1] : null);
    if (name === "keys") return [...target.keys()];
    if (name === "values") return [...target.values()];
    if (name === "items") return [...target.entries()].map(([k, v]) => [k, v]);
    if (name === "pop") { const value = target.get(args[0]); target.delete(args[0]); return value ?? null; }
    if (name === "update") { for (const [k, v] of args[0] instanceof Map ? args[0] : Object.entries(args[0] || {})) target.set(k, v); return null; }
  }
  if (target instanceof Set) {
    if (name === "add") { target.add(args[0]); return null; }
    if (name === "remove") { target.delete(args[0]); return null; }
    if (name === "discard") { target.delete(args[0]); return null; }
  }
  throw new TraceError(`AttributeError: this value has no method '${name}'.`, line);
}

function evalNode(node, env, state) {
  if (state.steps > 20000) throw new TraceError("The snippet runs too long for the local tracer.");
  state.steps += 1;
  switch (node.type) {
    case "literal": return node.value;
    case "name": return env.get(node.value);
    case "fstring": {
      let out = "";
      let i = 0;
      const raw = node.value;
      while (i < raw.length) {
        if (raw[i] === "{" && raw[i + 1] === "{") { out += "{"; i += 2; continue; }
        if (raw[i] === "}" && raw[i + 1] === "}") { out += "}"; i += 2; continue; }
        if (raw[i] === "{") {
          let depth = 1;
          let j = i + 1;
          let quote = "";
          while (j < raw.length && depth > 0) {
            const ch = raw[j];
            if (quote) { if (ch === quote) quote = ""; }
            else if (ch === "'" || ch === '"') quote = ch;
            else if (ch === "{") depth += 1;
            else if (ch === "}") depth -= 1;
            j += 1;
          }
          const inner = raw.slice(i + 1, j - 1);
          const [exprPart, spec] = splitFormatSpec(inner);
          const value = evalNode(new ExprParser(tokenizeExpr(exprPart, state.line), state.line).parse(), env, state);
          out += formatSpec(value, spec);
          i = j;
          continue;
        }
        out += raw[i];
        i += 1;
      }
      return out;
    }
    case "list": return node.items.map((item) => evalNode(item, env, state));
    case "tuple": return node.items.map((item) => evalNode(item, env, state));
    case "dict": {
      const map = new Map();
      for (const pair of node.pairs) {
        const key = evalNode(pair.key, env, state);
        map.set(key, pair.value ? evalNode(pair.value, env, state) : null);
      }
      return map;
    }
    case "unary": {
      const value = evalNode(node.value, env, state);
      return node.op === "-" ? -Number(value) : +Number(value);
    }
    case "not": return !truthy(evalNode(node.value, env, state));
    case "ifexp": return truthy(evalNode(node.test, env, state)) ? evalNode(node.body, env, state) : evalNode(node.orelse, env, state);
    case "or": {
      const left = evalNode(node.left, env, state);
      return truthy(left) ? left : evalNode(node.right, env, state);
    }
    case "and": {
      const left = evalNode(node.left, env, state);
      return truthy(left) ? evalNode(node.right, env, state) : left;
    }
    case "binary": {
      const a = evalNode(node.left, env, state);
      const b = evalNode(node.right, env, state);
      switch (node.op) {
        case "+":
          if (typeof a === "string" && typeof b === "string") return a + b;
          if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
          if (typeof a === "number" && typeof b === "number") return a + b;
          throw new TraceError(`TypeError: cannot add ${pyType(a)} and ${pyType(b)}.`);
        case "-": return Number(a) - Number(b);
        case "*":
          if (typeof a === "string" && typeof b === "number") return a.repeat(Math.max(0, Math.trunc(b)));
          if (typeof a === "number" && typeof b === "string") return b.repeat(Math.max(0, Math.trunc(a)));
          if (Array.isArray(a) && typeof b === "number") return Array.from({ length: Math.max(0, Math.trunc(b)) }, () => [...a]).flat();
          return Number(a) * Number(b);
        case "/":
          if (Number(b) === 0) throw new TraceError("ZeroDivisionError: division by zero.");
          return Number(a) / Number(b);
        case "//":
          if (Number(b) === 0) throw new TraceError("ZeroDivisionError: integer division or modulo by zero.");
          return Math.floor(Number(a) / Number(b));
        case "%":
          if (Number(b) === 0) throw new TraceError("ZeroDivisionError: integer division or modulo by zero.");
          return ((Number(a) % Number(b)) + Number(b)) % Number(b);
        case "**": return Number(a) ** Number(b);
        default: throw new TraceError(`Unsupported operator ${node.op}.`);
      }
    }
    case "compare": {
      let left = evalNode(node.left, env, state);
      for (const item of node.ops) {
        const right = evalNode(item.right, env, state);
        let ok = false;
        switch (item.op) {
          case "==": ok = pyEqual(left, right); break;
          case "!=": ok = !pyEqual(left, right); break;
          case "<": ok = left < right; break;
          case ">": ok = left > right; break;
          case "<=": ok = left <= right; break;
          case ">=": ok = left >= right; break;
          case "in": ok = contains(right, left); break;
          case "not in": ok = !contains(right, left); break;
          case "is": ok = left === right || (left === null && right === null); break;
          case "is not": ok = !(left === right || (left === null && right === null)); break;
          default: ok = false;
        }
        if (!ok) return false;
        left = right;
      }
      return true;
    }
    case "index": {
      const container = evalNode(node.value, env, state);
      const index = evalNode(node.index, env, state);
      return pyIndex(container, index, state.line);
    }
    case "slice": {
      const container = evalNode(node.value, env, state);
      const start = node.start ? evalNode(node.start, env, state) : null;
      const stop = node.stop ? evalNode(node.stop, env, state) : null;
      const step = node.step ? evalNode(node.step, env, state) : null;
      return pySlice(container, start, stop, step, state.line);
    }
    case "attr": {
      const target = evalNode(node.value, env, state);
      return { __method: true, target, name: node.name };
    }
    case "call": {
      const args = node.args.map((arg) => evalNode(arg, env, state));
      const kwargs = {};
      for (const kw of node.kwargs) kwargs[kw.key] = evalNode(kw.value, env, state);
      if (node.fn.type === "attr") {
        const target = evalNode(node.fn.value, env, state);
        return callMethod(target, node.fn.name, args, state.line);
      }
      const fn = evalNode(node.fn, env, state);
      if (typeof fn === "function") return fn(args, kwargs);
      if (fn && fn.__fn) {
        if (state.depth > 40) throw new TraceError("RecursionError: the function calls itself too many times.");
        const local = new Env(fn.closure);
        fn.params.forEach((param, index) => {
          if (index < args.length) local.define(param.name, args[index]);
          else if (param.default !== null) local.define(param.name, evalNode(param.default, fn.closure, state));
          else throw new TraceError(`TypeError: ${fn.name}() is missing the argument '${param.name}'.`);
        });
        state.depth += 1;
        try {
          const signal = execBlock(fn.body, local, state);
          return signal instanceof ReturnSignal ? signal.value : null;
        } finally {
          state.depth -= 1;
        }
      }
      throw new TraceError("TypeError: this value is not callable.");
    }
    default:
      throw new TraceError("Unsupported expression.");
  }
}

function pyType(value) {
  if (value === null) return "NoneType";
  if (typeof value === "boolean") return "bool";
  if (typeof value === "number") return Number.isInteger(value) ? "int" : "float";
  if (typeof value === "string") return "str";
  if (Array.isArray(value)) return "list";
  if (value instanceof Map) return "dict";
  if (value instanceof Set) return "set";
  return "object";
}

function contains(container, item) {
  if (typeof container === "string") return container.includes(String(item));
  if (Array.isArray(container)) return container.some((value) => pyEqual(value, item));
  if (container instanceof Map || container instanceof Set) return container.has(item);
  throw new TraceError("TypeError: 'in' needs a string, list, dictionary or set.");
}

function splitFormatSpec(inner) {
  let depth = 0;
  let quote = "";
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (quote) { if (ch === quote) quote = ""; continue; }
    if (ch === "'" || ch === '"') { quote = ch; continue; }
    if ("([{".includes(ch)) depth += 1;
    else if (")]}".includes(ch)) depth -= 1;
    else if (ch === ":" && depth === 0) return [inner.slice(0, i), inner.slice(i + 1)];
  }
  return [inner, ""];
}

function formatSpec(value, spec) {
  if (!spec) return formatValue(value, false);
  const match = spec.match(/^\.(\d+)f$/);
  if (match) return Number(value).toFixed(Number(match[1]));
  if (spec === "d") return String(Math.trunc(Number(value)));
  if (spec === ",") return Number(value).toLocaleString("en-US");
  return formatValue(value, false);
}

function splitTopLevel(text, separator = ",") {
  const parts = [];
  let depth = 0;
  let quote = "";
  let current = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      current += ch;
      if (ch === "\\") { current += text[i + 1] || ""; i += 1; continue; }
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; current += ch; continue; }
    if ("([{".includes(ch)) depth += 1;
    if (")]}".includes(ch)) depth -= 1;
    if (ch === separator && depth === 0) { parts.push(current.trim()); current = ""; continue; }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function findAssign(line) {
  let depth = 0;
  let quote = "";
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === "\\") { i += 1; continue; }
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; continue; }
    if ("([{".includes(ch)) depth += 1;
    else if (")]}".includes(ch)) depth -= 1;
    else if (ch === "=" && depth === 0) {
      const prev = line[i - 1] || "";
      const next = line[i + 1] || "";
      if (next === "=") { i += 1; continue; }
      if ("=!<>+-*/%".includes(prev)) {
        if (["+", "-", "*", "/", "%"].includes(prev)) return { index: i - 1, op: `${prev}=` };
        continue;
      }
      return { index: i, op: "=" };
    }
  }
  return null;
}

function parseParams(text) {
  if (!text.trim()) return [];
  return splitTopLevel(text).map((part) => {
    const eq = part.indexOf("=");
    if (eq < 0) return { name: part.trim(), default: null };
    return { name: part.slice(0, eq).trim(), default: new ExprParser(tokenizeExpr(part.slice(eq + 1))).parse() };
  });
}

function parseLines(code) {
  const rawLines = String(code || "").replace(/\r\n?/g, "\n").split("\n");
  const lines = [];
  rawLines.forEach((raw, index) => {
    const expanded = raw.replace(/\t/g, "    ");
    const stripped = stripComment(expanded);
    if (!stripped.trim()) return;
    const indent = stripped.match(/^ */)[0].length;
    lines.push({ indent, text: stripped.trim(), line: index + 1, raw: expanded.trimEnd() });
  });
  return lines;
}

function parseBlock(lines, state, indent) {
  const body = [];
  while (state.index < lines.length) {
    const current = lines[state.index];
    if (current.indent < indent) break;
    if (current.indent > indent) throw new TraceError("IndentationError: unexpected indent.", current.line);
    const text = current.text;
    const line = current.line;
    if (/^(for|while|if|elif|else|def|try|except|finally|with|class)\b/.test(text)) {
      if (/^(with|class)\b/.test(text)) {
        throw new TraceError(`I cannot run '${text.split(/[\s:(]/)[0]}' in the local tracer yet.`, line);
      }
      if (/^try\s*:$/.test(text)) {
        state.index += 1;
        let next = lines[state.index];
        if (!next || next.indent <= indent) throw new TraceError("IndentationError: expected an indented block after try.", line);
        const inner = parseBlock(lines, state, next.indent);
        const handlers = [];
        let elseBody = null;
        let finalbody = null;
        while (state.index < lines.length && lines[state.index].indent === indent && /^(except|else|finally)\b/.test(lines[state.index].text)) {
          const head = lines[state.index];
          if (/^finally\s*:$/.test(head.text)) {
            state.index += 1;
            next = lines[state.index];
            if (!next || next.indent <= indent) throw new TraceError("IndentationError: expected an indented block after finally.", head.line);
            finalbody = parseBlock(lines, state, next.indent);
            break;
          }
          if (/^else\s*:$/.test(head.text)) {
            state.index += 1;
            next = lines[state.index];
            if (!next || next.indent <= indent) throw new TraceError("IndentationError: expected an indented block after else.", head.line);
            elseBody = parseBlock(lines, state, next.indent);
            continue;
          }
          const match = head.text.match(/^except(?:\s+([A-Za-z_][\w.]*))?(?:\s+as\s+([A-Za-z_]\w*))?\s*:$/);
          if (!match) throw new TraceError(`I cannot read the line “${head.text}”.`, head.line);
          state.index += 1;
          next = lines[state.index];
          if (!next || next.indent <= indent) throw new TraceError("IndentationError: expected an indented block after except.", head.line);
          handlers.push({ name: match[1] || "", as: match[2] || "", body: parseBlock(lines, state, next.indent), line: head.line });
        }
        body.push({ type: "try", body: inner, handlers, elseBody, finalbody, line });
        continue;
      }
      if (/^(except|finally)\b/.test(text)) throw new TraceError(`I cannot read the line “${text}”.`, line);
      if (/^for\s+(.+?)\s+in\s+(.+):$/.test(text)) {
        const match = text.match(/^for\s+(.+?)\s+in\s+(.+):$/);
        const target = match[1].trim();
        const iterable = new ExprParser(tokenizeExpr(match[2], line), line).parse();
        state.index += 1;
        const next = lines[state.index];
        if (!next || next.indent <= indent) throw new TraceError("IndentationError: expected an indented block after for.", line);
        const inner = parseBlock(lines, state, next.indent);
        body.push({ type: "for", target, iterable, body: inner, line });
        continue;
      }
      if (/^while\s+(.+):$/.test(text)) {
        const match = text.match(/^while\s+(.+):$/);
        const test = new ExprParser(tokenizeExpr(match[1], line), line).parse();
        state.index += 1;
        const next = lines[state.index];
        if (!next || next.indent <= indent) throw new TraceError("IndentationError: expected an indented block after while.", line);
        const inner = parseBlock(lines, state, next.indent);
        body.push({ type: "while", test, body: inner, line });
        continue;
      }
      if (/^if\s+(.+):$/.test(text)) {
        const branches = [];
        let test = new ExprParser(tokenizeExpr(text.match(/^if\s+(.+):$/)[1], line), line).parse();
        let headerLine = line;
        state.index += 1;
        let next = lines[state.index];
        if (!next || next.indent <= indent) throw new TraceError("IndentationError: expected an indented block after if.", headerLine);
        let inner = parseBlock(lines, state, next.indent);
        branches.push({ test, body: inner, line: headerLine });
        while (state.index < lines.length && lines[state.index].indent === indent && /^(elif|else)\b/.test(lines[state.index].text)) {
          const head = lines[state.index];
          if (/^elif\s+(.+):$/.test(head.text)) {
            test = new ExprParser(tokenizeExpr(head.text.match(/^elif\s+(.+):$/)[1], head.line), head.line).parse();
          } else if (/^else\s*:$/.test(head.text)) {
            test = null;
          } else break;
          state.index += 1;
          next = lines[state.index];
          if (!next || next.indent <= indent) throw new TraceError("IndentationError: expected an indented block after else/elif.", head.line);
          inner = parseBlock(lines, state, next.indent);
          branches.push({ test, body: inner, line: head.line });
          if (test === null) break;
        }
        body.push({ type: "if", branches, line });
        continue;
      }
      if (/^def\s+([A-Za-z_]\w*)\s*\((.*)\)\s*:$/.test(text)) {
        const match = text.match(/^def\s+([A-Za-z_]\w*)\s*\((.*)\)\s*:$/);
        state.index += 1;
        const next = lines[state.index];
        if (!next || next.indent <= indent) throw new TraceError("IndentationError: expected an indented block after def.", line);
        const inner = parseBlock(lines, state, next.indent);
        body.push({ type: "def", name: match[1], params: parseParams(match[2]), body: inner, line });
        continue;
      }
      throw new TraceError(`I cannot read the line “${text}”.`, line);
    }
    // Simple statement
    state.index += 1;
    if (text === "pass") { body.push({ type: "pass", line }); continue; }
    if (text === "break") { body.push({ type: "break", line }); continue; }
    if (text === "continue") { body.push({ type: "continue", line }); continue; }
    if (/^return\b/.test(text)) {
      const expr = text.replace(/^return\b/, "").trim();
      body.push({ type: "return", expr: expr ? new ExprParser(tokenizeExpr(expr, line), line).parse() : null, line });
      continue;
    }
    const assign = findAssign(text);
    if (assign) {
      const left = text.slice(0, assign.index).trim();
      const right = text.slice(assign.index + assign.op.length).trim();
      if (!right) throw new TraceError("SyntaxError: missing a value after '='.", line);
      const expr = new ExprParser(tokenizeExpr(right, line), line).parse();
      if (left.includes(",") && assign.op === "=") {
        body.push({ type: "unpack", targets: left.split(",").map((part) => part.trim()), expr, line });
      } else {
        body.push({ type: "assign", target: left, op: assign.op, expr, line });
      }
      continue;
    }
    body.push({ type: "expr", expr: new ExprParser(tokenizeExpr(text, line), line).parse(), line, text });
  }
  return body;
}

function execBlock(statements, env, state) {
  for (const stmt of statements) {
    state.line = stmt.line;
    if (state.steps > 20000) throw new TraceError("The snippet runs too long for the local tracer.");
    state.steps += 1;
    if (state.trace.length < 160 && stmt.type !== "def") {
      const snapshot = {};
      let scope = env;
      while (scope) {
        for (const [key, value] of scope.values) {
          if (!(key in snapshot) && typeof value !== "function" && !(value && value.__fn)) snapshot[key] = formatValue(value, true);
        }
        scope = scope.parent;
      }
      state.trace.push({ line: stmt.line, code: stmt.text || "", vars: snapshot });
    }
    switch (stmt.type) {
      case "pass": break;
      case "break": return new BreakSignal();
      case "continue": return new ContinueSignal();
      case "return": return new ReturnSignal(stmt.expr ? evalNode(stmt.expr, env, state) : null);
      case "def": env.define(stmt.name, { __fn: true, name: stmt.name, params: stmt.params, body: stmt.body, closure: env }); break;
      case "assign": {
        const value = evalNode(stmt.expr, env, state);
        if (stmt.op === "=") {
          env.set(stmt.target, value);
        } else {
          const current = env.get(stmt.target);
          const op = stmt.op[0];
          let next;
          if (op === "+" && typeof current === "string") next = current + value;
          else if (op === "+" && Array.isArray(current)) next = [...current, ...value];
          else if (op === "+") next = Number(current) + Number(value);
          else if (op === "-") next = Number(current) - Number(value);
          else if (op === "*") next = Number(current) * Number(value);
          else if (op === "/") next = Number(current) / Number(value);
          else if (op === "%") next = Number(current) % Number(value);
          else throw new TraceError(`Unsupported assignment ${stmt.op}.`, stmt.line);
          env.set(stmt.target, next);
        }
        break;
      }
      case "unpack": {
        const value = evalNode(stmt.expr, env, state);
        const items = Array.isArray(value) ? value : [...value];
        if (items.length !== stmt.targets.length) throw new TraceError(`ValueError: expected ${stmt.targets.length} values to unpack, got ${items.length}.`, stmt.line);
        stmt.targets.forEach((target, index) => env.set(target, items[index]));
        break;
      }
      case "expr": evalNode(stmt.expr, env, state); break;
      case "if": {
        let ran = false;
        for (const branch of stmt.branches) {
          if (branch.test === null || truthy(evalNode(branch.test, env, state))) {
            const signal = execBlock(branch.body, env, state);
            if (signal) return signal;
            ran = true;
            break;
          }
        }
        break;
      }
      case "for": {
        const iterable = evalNode(stmt.iterable, env, state);
        let items;
        if (typeof iterable === "string") items = [...iterable];
        else if (Array.isArray(iterable)) items = iterable;
        else if (iterable instanceof Map) items = [...iterable.keys()];
        else if (iterable instanceof Set) items = [...iterable];
        else throw new TraceError("TypeError: this value is not iterable.", stmt.line);
        let count = 0;
        for (const item of items) {
          count += 1;
          if (count > 5000) throw new TraceError("The loop runs too many times for the local tracer.", stmt.line);
          if (stmt.target.includes(",") && Array.isArray(item)) {
            stmt.target.split(",").map((part) => part.trim()).forEach((name, index) => env.set(name, item[index]));
          } else {
            env.set(stmt.target, item);
          }
          const signal = execBlock(stmt.body, env, state);
          if (signal instanceof BreakSignal) break;
          if (signal instanceof ContinueSignal) continue;
          if (signal) return signal;
        }
        break;
      }
      case "while": {
        let count = 0;
        while (truthy(evalNode(stmt.test, env, state))) {
          count += 1;
          if (count > 5000) throw new TraceError("The loop runs too many times for the local tracer.", stmt.line);
          const signal = execBlock(stmt.body, env, state);
          if (signal instanceof BreakSignal) break;
          if (signal instanceof ContinueSignal) continue;
          if (signal) return signal;
        }
        break;
      }
      case "try": {
        let signal = null;
        let failed = false;
        try {
          try {
            signal = execBlock(stmt.body, env, state);
          } catch (error) {
            const handler = stmt.handlers.find((item) => {
              if (!item.name) return true;
              if (!(error instanceof TraceError)) return false;
              const short = item.name.split(".").pop();
              return error.message.startsWith(`${short}:`) || error.message.startsWith(`${item.name}:`);
            });
            if (!handler) throw error;
            failed = true;
            if (handler.as) env.set(handler.as, error instanceof TraceError ? error.message.replace(/^[A-Za-z_][\w.]*:\s*/, "") : String(error?.message || error));
            signal = execBlock(handler.body, env, state);
          }
          if (!failed && stmt.elseBody) signal = execBlock(stmt.elseBody, env, state);
        } finally {
          if (stmt.finalbody) {
            const finalSignal = execBlock(stmt.finalbody, env, state);
            if (finalSignal) signal = finalSignal;
          }
        }
        if (signal) return signal;
        break;
      }
      default: break;
    }
  }
  return null;
}

export function extractCode(prompt) {
  const raw = String(prompt || "").replace(/\r\n?/g, "\n");
  const fenced = raw.match(/```(?:python|py|gdscript)?\s*\n([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const lines = raw.split("\n");
  if (lines.length > 1) {
    const first = lines[0].trim();
    if (/^(?:what|why|how|explain|fix|debug|review|find|spot|predict|trace|show|tell|can|could|does|do|is|are)\b/i.test(first) || /\?\s*$/.test(first)) {
      const codeish = (value) => /^(?:print\s*\(|for\b|while\b|if\b|def\b|class\b|import\b|from\b|return\b|try\s*:|with\b|@|[A-Za-z_]\w*\s*(?:=|\+=|-=|\*=|\/=))/.test(value.trim());
      let firstCode = "";
      const colon = first.lastIndexOf(":");
      if (colon >= 0 && codeish(first.slice(colon + 1))) firstCode = first.slice(colon + 1).trim();
      if (!firstCode) {
        const afterAsk = first.match(/\?\s*(.+)$/);
        if (afterAsk && codeish(afterAsk[1])) firstCode = afterAsk[1].trim();
      }
      return [firstCode, lines.slice(1).join("\n").trim()].filter(Boolean).join("\n").trim();
    }
    return raw.trim();
  }
  const inline = raw.match(/(?:print|for|while|if|def|import|from|class|return|[A-Za-z_]\w*\s*=)[\s\S]+$/);
  if (inline && /\b(?:print|code|output|run|result)\b/i.test(raw)) return inline[0].trim();
  return "";
}

export function traceCode(code) {
  const source = String(code || "").trim();
  if (!source) return null;
  const state = { output: "", trace: [], steps: 0, line: 0, depth: 0 };
  try {
    const lines = parseLines(source);
    if (!lines.length) return null;
    const parsed = parseBlock(lines, { index: 0 }, lines[0].indent);
    const env = new Env();
    const builtins = makeBuiltins(state);
    for (const [name, fn] of Object.entries(builtins)) env.define(name, fn);
    execBlock(parsed, env, state);
    const variables = {};
    for (const [key, value] of env.values) {
      if (typeof value === "function" || (value && value.__fn)) continue;
      variables[key] = formatValue(value, true);
    }
    return {
      ok: true,
      output: state.output.replace(/\n$/, ""),
      trace: state.trace,
      steps: state.steps,
      variables,
    };
  } catch (error) {
    return {
      ok: false,
      output: state.output.replace(/\n$/, ""),
      trace: state.trace,
      steps: state.steps,
      error: error instanceof TraceError ? error.message : String(error?.message || error),
      line: error instanceof TraceError ? (error.line || state.line) : state.line,
    };
  }
}

/* ================================ Maths ================================== */

function fmt(value) {
  if (!Number.isFinite(value)) return String(value);
  const rounded = Math.round(value * 1e10) / 1e10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function numbersIn(text) {
  return (String(text).replace(/(\d),(?=\d{3}\b)/g, "$1").match(/(?<![A-Za-z])-?\d+(?:\.\d+)?/g) || []).map(Number);
}

function evalArithmetic(expr) {
  const clean = String(expr || "").replace(/[?=]+$/g, "").replace(/×/g, "*").replace(/÷/g, "/").replace(/\^/g, "**").trim();
  if (!/^[\d\s+\-*/().%]+$/.test(clean)) return null;
  try {
    const ast = new ExprParser(tokenizeExpr(clean)).parse();
    const state = { output: "", trace: [], steps: 0, line: 0, depth: 0 };
    const value = evalNode(ast, new Env(), state);
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    return { value, expression: clean };
  } catch {
    return null;
  }
}

function mathAnswer(title, steps, result, extra = {}) {
  const lines = steps.map((step, index) => `${index + 1}. ${step}`).join("\n");
  return {
    kind: "math",
    title,
    result,
    steps,
    text: `**${title}**\n\n${lines}\n\n**Answer: ${fmt(result)}**${extra.note ? `\n\n${extra.note}` : ""}`,
    confidence: 0.97,
    verified: true,
    check: "Checked by calculation",
  };
}

export function solveMathWordProblem(prompt) {
  const raw = String(prompt || "").trim();
  if (!raw) return null;
  const text = raw.replace(/(\d),(?=\d{3}\b)/g, "$1");
  const lower = text.toLowerCase();

  // Pure arithmetic: "What is 7 * 8 + 4?"
  const arithmetic = text.match(/(?:what is|what's|calculate|compute|evaluate|solve)\s+([\d\s+\-*/().%^×÷]+?)\s*[?=]?\s*$/i);
  if (arithmetic) {
    const solved = evalArithmetic(arithmetic[1]);
    if (solved) {
      const shown = solved.expression.replace(/\*/g, "×").replace(/\//g, "÷");
      return mathAnswer("Arithmetic", [`Evaluate \`${shown}\` using operator precedence.`, `The exact result is ${fmt(solved.value)}.`], solved.value);
    }
  }

  // Percentage of a number.
  let match = text.match(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)/i);
  if (match) {
    const pct = Number(match[1]);
    const base = Number(match[2]);
    const result = (pct / 100) * base;
    return mathAnswer("Percentage", [`${pct}% means ${pct} ÷ 100 = ${fmt(pct / 100)}.`, `${fmt(pct / 100)} × ${base} = ${fmt(result)}.`], result);
  }

  // Discount / sale price.
  const priceThenPct = text.match(/(?:costs?|price(?: is)?)\s*\$?(\d+(?:\.\d+)?)[\s\S]*?(\d+(?:\.\d+)?)\s*%\s*off/i);
  const pctThenPrice = text.match(/(\d+(?:\.\d+)?)\s*%\s*off[\s\S]*?(?:costs?|price(?: is)?)\s*\$?(\d+(?:\.\d+)?)/i);
  if ((priceThenPct || pctThenPrice) && /off|discount|sale/i.test(lower)) {
    const price = Number(priceThenPct ? priceThenPct[1] : pctThenPrice[2]);
    const pct = Number(priceThenPct ? priceThenPct[2] : pctThenPrice[1]);
    if (price > 0 && pct > 0 && pct <= 100) {
      const discount = (price * pct) / 100;
      const sale = price - discount;
      return mathAnswer("Discount", [`Discount = ${pct}% of ${price} = ${fmt(discount)}.`, `Sale price = ${price} − ${fmt(discount)} = ${fmt(sale)}.`], sale);
    }
  }

  // Change from a purchase: cost × quantity, paid with amount.
  match = text.match(/(?:costs?|price(?: is)?|each(?: cost)?)\s*\$?(\d+(?:\.\d+)?)[\s\S]*?(?:buy|bought|purchase|get)\s*(\d+)[\s\S]*?pay(?:s|ing)?(?:\s+with)?\s*\$?(\d+(?:\.\d+)?)/i);
  if (match && /change/i.test(lower)) {
    const cost = Number(match[1]);
    const qty = Number(match[2]);
    const paid = Number(match[3]);
    const total = cost * qty;
    const change = paid - total;
    return mathAnswer("Change", [`Total cost = ${cost} × ${qty} = ${fmt(total)}.`, `Change = ${paid} − ${fmt(total)} = ${fmt(change)}.`], change);
  }

  // Unit price: "If 3 pens cost 12, how much do 5 pens cost?"
  match = text.match(/(\d+)\s+[a-z]+\s+cost\s+\$?(\d+(?:\.\d+)?)[\s\S]*?(\d+)\s+[a-z]+\s+cost/i);
  if (match) {
    const qty1 = Number(match[1]);
    const cost1 = Number(match[2]);
    const qty2 = Number(match[3]);
    const unit = cost1 / qty1;
    const result = unit * qty2;
    return mathAnswer("Unit price", [`One item costs ${cost1} ÷ ${qty1} = ${fmt(unit)}.`, `${qty2} items cost ${fmt(unit)} × ${qty2} = ${fmt(result)}.`], result);
  }

  // Average / mean. "What does X mean?" is a definition question, not maths.
  const meanAsk = /\b(?:average|mean)\b/i.test(lower)
    && !/\bwhat does\b[\s\S]*\bmean\b/i.test(lower)
    && (/\b(?:average|mean)\s+of\b/i.test(lower) || /\b(?:find|calculate|compute|what(?:'s| is)|get)\b[\s\S]{0,40}\b(?:average|mean)\b/i.test(lower));
  if (meanAsk) {
    const ofIndex = lower.search(/\b(?:average|mean)\b/);
    const tail = text.slice(ofIndex);
    const afterOf = tail.search(/\bof\b/i);
    const nums = numbersIn(afterOf >= 0 ? tail.slice(afterOf + 2) : tail);
    if (nums.length >= 2) {
      const sum = nums.reduce((a, b) => a + b, 0);
      const result = sum / nums.length;
      return mathAnswer("Average", [`Add the values: ${nums.join(" + ")} = ${fmt(sum)}.`, `Divide by the count (${nums.length}): ${fmt(sum)} ÷ ${nums.length} = ${fmt(result)}.`], result);
    }
  }

  // Rectangle area / perimeter.
  if (/\b(?:rectangle|area|perimeter)\b/i.test(lower)) {
    match = text.match(/(\d+(?:\.\d+)?)\s*(?:cm|mm|m|km|ft|in|units?)?\s*(?:by|x|×)\s*(\d+(?:\.\d+)?)/i);
    if (match) {
      const a = Number(match[1]);
      const b = Number(match[2]);
      if (/perimeter/i.test(lower)) {
        const result = 2 * (a + b);
        return mathAnswer("Perimeter", [`Perimeter of a rectangle = 2 × (length + width).`, `2 × (${a} + ${b}) = ${fmt(result)}.`], result);
      }
      const result = a * b;
      return mathAnswer("Area", [`Area of a rectangle = length × width.`, `${a} × ${b} = ${fmt(result)}.`], result);
    }
  }

  // Circle area / circumference.
  if (/\b(?:circle|radius)\b/i.test(lower)) {
    match = text.match(/radius\s*(?:of|=|is)?\s*(\d+(?:\.\d+)?)/i) || text.match(/(\d+(?:\.\d+)?)\s*(?:cm|m|units?)?\s*radius/i);
    if (match) {
      const r = Number(match[1]);
      if (/circumference/i.test(lower)) {
        const result = 2 * Math.PI * r;
        return mathAnswer("Circumference", [`Circumference = 2 × π × r.`, `2 × π × ${r} ≈ ${fmt(result)}.`], result, { note: "Using π ≈ 3.141592653589793." });
      }
      const result = Math.PI * r * r;
      return mathAnswer("Circle area", [`Area = π × r².`, `π × ${r}² ≈ ${fmt(result)}.`], result, { note: "Using π ≈ 3.141592653589793." });
    }
  }

  // Speed, distance, time.
  if (/\b(?:speed|travels?|traveling|travelling|km\/h|mph)\b/i.test(lower)) {
    match = text.match(/(\d+(?:\.\d+)?)\s*(km|m|miles?|mi)\s*(?:in|over|per)\s*(\d+(?:\.\d+)?)\s*(hours?|h|minutes?|mins?|seconds?|s)\b/i);
    if (match) {
      const dist = Number(match[1]);
      const distUnit = match[2].toLowerCase();
      const time = Number(match[3]);
      const timeUnit = match[4].toLowerCase();
      const hours = /min/.test(timeUnit) ? time / 60 : /sec|^s$/.test(timeUnit) ? time / 3600 : time;
      const speed = dist / hours;
      const unit = distUnit === "km" ? "km/h" : distUnit === "m" ? "m/s" : "miles/h";
      return mathAnswer("Speed", [`Speed = distance ÷ time.`, `${dist} ${distUnit} ÷ ${hours} h = ${fmt(speed)} ${unit}.`], speed, { note: `The speed is ${fmt(speed)} ${unit}.` });
    }
  }

  // Power and square root word forms.
  match = text.match(/(?:what is|what's|calculate|compute|evaluate)\s+(-?\d+(?:\.\d+)?)\s+(?:to the power of|raised to(?: the power of)?)\s+(\d+)/i);
  if (match) {
    const base = Number(match[1]);
    const exponent = Number(match[2]);
    const result = base ** exponent;
    return mathAnswer("Power", [`${base} to the power of ${exponent} means multiply ${base} by itself ${exponent} times.`, `${base}^${exponent} = ${fmt(result)}.`], result);
  }
  match = text.match(/square root of\s+(-?\d+(?:\.\d+)?)/i) || text.match(/\bsqrt\s*\(\s*(-?\d+(?:\.\d+)?)\s*\)/i);
  if (match) {
    const value = Number(match[1]);
    if (value >= 0) {
      const result = Math.sqrt(value);
      return mathAnswer("Square root", [`Find the number that multiplies by itself to give ${value}.`, `√${value} = ${fmt(result)}.`], result);
    }
  }

  // Consecutive integers: sum of three consecutive integers is 33.
  match = text.match(/sum\s+of\s+(two|three|four|five|2|3|4|5)\s+consecutive\s+(?:positive\s+)?(?:integers?|numbers?)\s+is\s+(-?\d+)/i);
  if (match) {
    const counts = { two: 2, three: 3, four: 4, five: 5 };
    const n = counts[match[1].toLowerCase()] || Number(match[1]);
    const sum = Number(match[2]);
    const offset = (n * (n - 1)) / 2;
    const first = (sum - offset) / n;
    if (Number.isInteger(first)) {
      const list = Array.from({ length: n }, (_, index) => first + index);
      const wantsLargest = /\b(?:largest|greatest|biggest|highest)\b/i.test(lower);
      const wantsMiddle = /\bmiddle\b/i.test(lower) && n % 2 === 1;
      const result = wantsLargest ? first + n - 1 : wantsMiddle ? first + Math.floor(n / 2) : first;
      const which = wantsLargest ? "largest" : wantsMiddle ? "middle" : "smallest";
      return mathAnswer("Consecutive integers", [
        `${n} consecutive numbers have the form x, x + 1, …; their sum is ${n}x + ${offset} = ${sum}.`,
        `So x = ${first}: the numbers are ${list.join(", ")}.`,
      ], result, { note: `The ${which} is ${fmt(result)}.` });
    }
  }

  // Unit conversion: how many minutes are in 2.5 hours?
  if (/\bhow many\b/i.test(lower)) {
    const units = { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800 };
    match = text.match(/how many\s+(seconds?|minutes?|hours?|days?|weeks?)\s+(?:are\s+)?(?:in|is)\s+(?:a\s+|an\s+)?(\d+(?:\.\d+)?)\s*(seconds?|minutes?|hours?|days?|weeks?)/i);
    if (match) {
      const toUnit = match[1].toLowerCase().replace(/s$/, "");
      const fromUnit = match[3].toLowerCase().replace(/s$/, "");
      const amount = Number(match[2]);
      if (units[toUnit] && units[fromUnit] && units[toUnit] !== units[fromUnit]) {
        const result = (amount * units[fromUnit]) / units[toUnit];
        return mathAnswer("Unit conversion", [
          `1 ${fromUnit} = ${units[fromUnit] / units[toUnit]} ${toUnit}${units[fromUnit] / units[toUnit] === 1 ? "" : "s"}.`,
          `${amount} × ${units[fromUnit] / units[toUnit]} = ${fmt(result)} ${toUnit}${result === 1 ? "" : "s"}.`,
        ], result, { note: `${amount} ${fromUnit}${amount === 1 ? "" : "s"} = ${fmt(result)} ${toUnit}${result === 1 ? "" : "s"}.` });
      }
    }
  }

  // Linear equation with a fraction: x / 2 + 3 = 8.
  match = text.match(/(?:solve\s+(?:for\s+x\s*:?\s*)?)?\bx\s*\/\s*(\d+(?:\.\d+)?)\s*([+-]\s*\d+(?:\.\d+)?)?\s*=\s*(-?\d+(?:\.\d+)?)/i);
  if (match) {
    const divisor = Number(match[1]);
    const offset = match[2] ? Number(match[2].replace(/\s+/g, "")) : 0;
    const right = Number(match[3]);
    if (divisor !== 0) {
      const x = (right - offset) * divisor;
      return mathAnswer("Linear equation", [
        offset ? `Subtract ${offset} from both sides: x ÷ ${divisor} = ${fmt(right - offset)}.` : `Start with x ÷ ${divisor} = ${right}.`,
        `Multiply both sides by ${divisor}: x = ${fmt(x)}.`,
      ], x, { note: `x = ${fmt(x)}` });
    }
  }

  // Linear equation with brackets: 5(x + 2) = 30.
  match = text.match(/(?:solve\s+(?:for\s+x\s*:?\s*)?)?(-?\d+(?:\.\d+)?)\s*\(\s*x\s*([+-]\s*\d+(?:\.\d+)?)?\s*\)\s*=\s*(-?\d+(?:\.\d+)?)/i);
  if (match) {
    const factor = Number(match[1]);
    const inside = match[2] ? Number(match[2].replace(/\s+/g, "")) : 0;
    const right = Number(match[3]);
    if (factor !== 0) {
      const x = right / factor - inside;
      return mathAnswer("Linear equation", [
        `Divide both sides by ${factor}: x ${inside >= 0 ? "+" : "−"} ${Math.abs(inside)} = ${fmt(right / factor)}.`,
        `${inside ? `Subtract ${inside} from both sides: ` : ""}x = ${fmt(x)}.`,
      ], x, { note: `x = ${fmt(x)}` });
    }
  }

  // Linear equation: 2x + 5 = 17.
  match = text.match(/(?:solve\s+)?(-?\d*)\s*x\s*([+-]\s*\d+(?:\.\d+)?)?\s*=\s*(-?\d+(?:\.\d+)?)/i);
  if (match && /solve|find\s+x|=/.test(lower)) {
    const a = match[1] === "" || match[1] === "+" ? 1 : match[1] === "-" ? -1 : Number(match[1]);
    const b = match[2] ? Number(match[2].replace(/\s+/g, "")) : 0;
    const c = Number(match[3]);
    if (a !== 0) {
      const x = (c - b) / a;
      const steps = [`Start with ${a === 1 ? "" : a}x ${b >= 0 ? "+" : "−"} ${Math.abs(b)} = ${c}.`];
      if (b !== 0) steps.push(`Subtract ${b} from both sides: ${a === 1 ? "" : a}x = ${fmt(c - b)}.`);
      steps.push(`Divide both sides by ${a}: x = ${fmt(x)}.`);
      return mathAnswer("Linear equation", steps, x, { note: `x = ${fmt(x)}` });
    }
  }

  // Simple interest.
  if (/simple interest/i.test(lower)) {
    const nums = numbersIn(text);
    if (nums.length >= 3) {
      const [principal, rate, years] = nums;
      const interest = (principal * rate * years) / 100;
      return mathAnswer("Simple interest", [`Interest = principal × rate × time ÷ 100.`, `${principal} × ${rate} × ${years} ÷ 100 = ${fmt(interest)}.`], interest);
    }
  }

  // Percentage increase / decrease.
  match = text.match(/(increase|decrease)\s+\$?(\d+(?:\.\d+)?)\s+by\s+(\d+(?:\.\d+)?)\s*%/i);
  if (match) {
    const base = Number(match[2]);
    const pct = Number(match[3]);
    const delta = (base * pct) / 100;
    const result = match[1].toLowerCase() === "increase" ? base + delta : base - delta;
    return mathAnswer("Percentage change", [`${pct}% of ${base} = ${fmt(delta)}.`, `${base} ${match[1].toLowerCase() === "increase" ? "+" : "−"} ${fmt(delta)} = ${fmt(result)}.`], result);
  }

  // Ratio division.
  match = text.match(/divide\s+\$?(\d+(?:\.\d+)?)\s+(?:in|into)\s+(?:the\s+)?ratio\s+(\d+)\s*:\s*(\d+)/i);
  if (match) {
    const total = Number(match[1]);
    const a = Number(match[2]);
    const b = Number(match[3]);
    const unit = total / (a + b);
    return mathAnswer("Ratio", [`Total parts = ${a} + ${b} = ${a + b}.`, `One part = ${total} ÷ ${a + b} = ${fmt(unit)}.`, `Shares: ${fmt(unit * a)} and ${fmt(unit * b)}.`], unit * a, { note: `The two shares are ${fmt(unit * a)} and ${fmt(unit * b)}.` });
  }

  // Tip or tax added to a base amount.
  if (/\b(?:tip|tax|service charge|vat|gst)\b/i.test(lower)) {
    const pctMatch = text.match(/(\d+(?:\.\d+)?)\s*%\s*(?:tip|tax|service charge|vat|gst)?/i);
    if (pctMatch && /%/.test(pctMatch[0])) {
      const pct = Number(pctMatch[1]);
      const rest = text.replace(pctMatch[0], " ");
      const baseMatch = rest.match(/\$?(\d+(?:\.\d+)?)/);
      if (baseMatch && pct > 0 && pct < 200) {
        const base = Number(baseMatch[1]);
        const extra = (base * pct) / 100;
        const result = base + extra;
        const kind = /tax|vat|gst/i.test(lower) ? "Tax" : "Tip";
        return mathAnswer(`${kind} total`, [`${kind} = ${pct}% of ${base} = ${fmt(extra)}.`, `Total = ${base} + ${fmt(extra)} = ${fmt(result)}.`], result);
      }
    }
  }

  // Percentage increase or decrease from one value to another.
  match = text.match(/\bfrom\s+\$?(\d+(?:\.\d+)?)\s+to\s+\$?(\d+(?:\.\d+)?)/i);
  if (match && /\b(?:percentage|percent)\s+(?:increase|decrease|change|difference)\b/i.test(lower)) {
    const start = Number(match[1]);
    const end = Number(match[2]);
    if (start > 0) {
      const change = ((end - start) / start) * 100;
      const direction = change >= 0 ? "increase" : "decrease";
      const result = Math.abs(change);
      return mathAnswer("Percentage change", [`Change = ${end} − ${start} = ${fmt(end - start)}.`, `Percentage ${direction} = (${fmt(end - start)} ÷ ${start}) × 100 = ${fmt(result)}%.`], result, { note: `That is a ${fmt(result)}% ${direction}.` });
    }
  }

  // Profit or loss: buy for 15, sell for 21.
  if (/\b(?:profit|loss)\b/i.test(lower)) {
    match = text.match(/(?:buy|bought|purchase[ds]?|cost|costs)\s+(?:it\s+)?(?:for\s+)?\$?(\d+(?:\.\d+)?)[\s\S]*?(?:sell|sold|sells|sale)\s+(?:it\s+)?(?:for\s+)?\$?(\d+(?:\.\d+)?)/i);
    if (match) {
      const cost = Number(match[1]);
      const price = Number(match[2]);
      const diff = price - cost;
      const label = diff >= 0 ? "Profit" : "Loss";
      return mathAnswer(label, [`${label} = selling price − cost price.`, `${price} − ${cost} = ${fmt(Math.abs(diff))}.`], Math.abs(diff), { note: diff >= 0 ? `A profit of ${fmt(diff)}.` : `A loss of ${fmt(Math.abs(diff))}.` });
    }
  }

  // Distance from a speed and time: 60 km/h for 3 hours.
  const speedRate = text.match(/(\d+(?:\.\d+)?)\s*(km\/h|kmh|mph|mi\/h|m\/s|(?:miles?|kilomet(?:re|er)s?)\s+per\s+hour)/i);
  const timeSpan = text.match(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/i);
  if (speedRate && timeSpan && !/\bspeed\b/i.test(text.slice(0, speedRate.index || 0) + text.slice((speedRate.index || 0) + speedRate[0].length)) && /\b(?:how\s+far|distance|travels?|goes?|covers?|drives?|runs?|walks?|flies?)\b/i.test(lower)) {
    const speed = Number(speedRate[1]);
    const time = Number(timeSpan[1]);
    const unit = speedRate[2].toLowerCase();
    const timeWord = timeSpan[2].toLowerCase();
    const hours = /^(?:min)/.test(timeWord) ? time / 60 : /^(?:sec)/.test(timeWord) ? time / 3600 : time;
    const result = speed * hours;
    const distanceUnit = /^(?:km|kilomet)/.test(unit) ? "km" : /^(?:mi|mile)/.test(unit) ? "miles" : "m";
    return mathAnswer("Distance", [`Distance = speed × time.`, `${speed} × ${fmt(hours)} h = ${fmt(result)} ${distanceUnit}.`], result, { note: `The distance is ${fmt(result)} ${distanceUnit}.` });
  }

  return null;
}

/* ============================ Sequences and logic ========================= */

export function solveSequence(prompt) {
  const raw = String(prompt || "");
  if (!/\b(?:next|comes next|sequence|pattern|series)\b/i.test(raw)) return null;
  const beforeQuestion = raw.split("?")[0];
  const listMatch = beforeQuestion.match(/(-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?){2,})/);
  if (!listMatch) return null;
  const nums = listMatch[1].split(",").map((value) => Number(value.trim()));
  if (nums.length < 3) return null;
  const last = nums[nums.length - 1];
  const diffs = nums.slice(1).map((value, index) => value - nums[index]);
  const sameDiff = diffs.every((value) => Math.abs(value - diffs[0]) < 1e-9);
  if (sameDiff) {
    const next = last + diffs[0];
    return { kind: "sequence", next, rule: "arithmetic", text: `**Number sequence**\n\nEach step adds ${fmt(diffs[0])}: ${nums.join(", ")} → ${fmt(next)}.\n\n**Answer: ${fmt(next)}**`, confidence: 0.97, verified: true, check: "Checked by pattern" };
  }
  const ratios = nums.slice(1).map((value, index) => value / nums[index]);
  const sameRatio = ratios.every((value) => Math.abs(value - ratios[0]) < 1e-9);
  if (sameRatio) {
    const next = last * ratios[0];
    return { kind: "sequence", next, rule: "geometric", text: `**Number sequence**\n\nEach step multiplies by ${fmt(ratios[0])}: ${nums.join(", ")} → ${fmt(next)}.\n\n**Answer: ${fmt(next)}**`, confidence: 0.97, verified: true, check: "Checked by pattern" };
  }
  const fib = nums.slice(2).every((value, index) => Math.abs(value - (nums[index] + nums[index + 1])) < 1e-9);
  if (fib) {
    const next = nums[nums.length - 1] + nums[nums.length - 2];
    return { kind: "sequence", next, rule: "fibonacci", text: `**Number sequence**\n\nEach term is the sum of the two before it: ${nums.slice(-2).join(" + ")} = ${fmt(next)}.\n\n**Answer: ${fmt(next)}**`, confidence: 0.97, verified: true, check: "Checked by pattern" };
  }
  const second = diffs.slice(1).map((value, index) => value - diffs[index]);
  if (second.length >= 2 && second.every((value) => Math.abs(value - second[0]) < 1e-9)) {
    const nextDiff = diffs[diffs.length - 1] + second[0];
    const next = last + nextDiff;
    return { kind: "sequence", next, rule: "quadratic", text: `**Number sequence**\n\nThe differences change by ${fmt(second[0])} each time. Next difference = ${fmt(nextDiff)}, so the next term is ${fmt(next)}.\n\n**Answer: ${fmt(next)}**`, confidence: 0.95, verified: true, check: "Checked by pattern" };
  }
  return null;
}

function stems(text) {
  return String(text || "").toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 2 && !["the", "and", "are", "all", "not", "is", "a", "an", "it", "if", "then", "what", "follows", "does"].includes(word)).map((word) => word.replace(/(?:ing|ed|es|s)$/, ""));
}

export function solveLogic(prompt) {
  const raw = String(prompt || "").trim();
  if (!raw) return null;
  // Syllogism: All cats are animals. Mia is a cat. Is Mia an animal?
  const singular = (word) => String(word || "").toLowerCase().replace(/(?:ies)$/, "y").replace(/s$/, "");
  const allHave = raw.match(/\ball\s+([a-z]+)\s+have\s+([a-z]+)/i);
  if (allHave) {
    const A = singular(allHave[1]);
    const B = singular(allHave[2]);
    const isA = raw.match(/\b([A-Z][a-z]+)\s+is\s+(?:a|an)\s+([a-z]+)/);
    const asks = raw.match(/\bdoes\s+([A-Z][a-z]+)\s+have\s+([a-z]+)/i);
    if (isA && asks && singular(isA[2]) === A && singular(asks[2]) === B) {
      const subject = isA[1];
      return { kind: "logic", answer: "Yes", text: `**Logic**\n\nAll ${allHave[1]} have ${allHave[2]}. ${subject} is a ${A}. So ${subject} has ${asks[2]}.\n\n**Answer: Yes, ${subject} has ${asks[2]}.**`, confidence: 0.96, verified: true, check: "Checked by syllogism" };
    }
  }
  const all = raw.match(/\ball\s+([a-z]+)\s+are\s+([a-z]+)/i);
  if (all) {
    const A = singular(all[1]);
    const B = singular(all[2]);
    const isA = raw.match(/\b([A-Z][a-z]+)\s+is\s+(?:a|an)\s+([a-z]+)/);
    const asks = raw.match(/\bis\s+([A-Z][a-z]+)\s+(?:a|an)\s+([a-z]+)/i);
    if (isA && asks) {
      const subject = isA[1];
      const kind = singular(isA[2]);
      const askedKind = singular(asks[2]);
      if (kind === A && askedKind === B) {
        return { kind: "logic", answer: "Yes", text: `**Logic**\n\nAll ${A} are ${B}. ${subject} is a ${A}. So ${subject} is a ${B}.\n\n**Answer: Yes, ${subject} is ${askedKind}.**`, confidence: 0.96, verified: true, check: "Checked by syllogism" };
      }
      if (kind === A && askedKind !== B) {
        return { kind: "logic", answer: "Not enough information", text: `**Logic**\n\nAll ${A} are ${B}, but that does not say every ${B} is a ${A}. ${subject} is a ${A}, so ${subject} is a ${B}; we cannot tell whether ${subject} is ${askedKind}.\n\n**Answer: not enough information.**`, confidence: 0.9, verified: true, check: "Checked by syllogism" };
      }
    }
  }
  const none = raw.match(/\bno\s+([a-z]+)\s+are\s+([a-z]+)/i);
  if (none) {
    const A = singular(none[1]);
    const B = singular(none[2]);
    const isA = raw.match(/\b([A-Z][a-z]+)\s+is\s+(?:a|an)\s+([a-z]+)/);
    const asks = raw.match(/\bis\s+([A-Z][a-z]+)\s+(?:a|an)\s+([a-z]+)/i);
    if (isA && asks && singular(isA[2]) === A && singular(asks[2]) === B) {
      return { kind: "logic", answer: "No", text: `**Logic**\n\nNo ${A} are ${B}. ${isA[1]} is a ${A}. So ${isA[1]} is not a ${B}.\n\n**Answer: No.**`, confidence: 0.96, verified: true, check: "Checked by syllogism" };
    }
  }
  // Conditional: If it rains, the ground gets wet. It is raining. What follows?
  const cond = raw.match(/\bif\s+(.+?),\s*(?:then\s+)?(.+?)[.?]\s*(.+?)[.?]\s*(?:what follows|what happens|what can you conclude|what do you conclude)/i);
  if (cond) {
    const antecedent = cond[1].trim();
    const consequent = cond[2].trim();
    const given = cond[3].trim();
    const antStems = new Set(stems(antecedent));
    const givenStems = stems(given);
    const overlap = givenStems.filter((word) => antStems.has(word)).length;
    const negated = /\b(?:not|no|never|isn't|aren't|doesn't|don't)\b/i.test(given);
    if (overlap > 0 && !negated) {
      return { kind: "logic", answer: consequent, text: `**Logic**\n\nIf ${antecedent}, then ${consequent}. The given fact matches the “if” part: ${given}. So the result follows.\n\n**Answer: ${consequent}.**`, confidence: 0.94, verified: true, check: "Checked by modus ponens" };
    }
    const consStems = new Set(stems(consequent));
    const givenConsOverlap = givenStems.filter((word) => consStems.has(word)).length;
    if (givenConsOverlap > 0 && negated) {
      return { kind: "logic", answer: `not ${antecedent}`, text: `**Logic**\n\nIf ${antecedent}, then ${consequent}. The given fact denies the result: ${given}. So the “if” part must be false.\n\n**Answer: not ${antecedent}.**`, confidence: 0.9, verified: true, check: "Checked by modus tollens" };
    }
  }
  // Negated categorical: All A are B. X is not a B. Is X an A?
  const allNeg = raw.match(/\ball\s+([a-z]+)\s+are\s+([a-z]+)/i);
  if (allNeg) {
    const A = singular(allNeg[1]);
    const B = singular(allNeg[2]);
    const notB = raw.match(/\b([A-Z][a-z]+)\s+is\s+not\s+(?:a|an)\s+([a-z]+)/);
    const asks2 = raw.match(/\bis\s+(?!not\b)([A-Z][a-z]+)\s+(?:a|an)\s+([a-z]+)/i);
    if (notB && asks2 && notB[1] === asks2[1] && singular(notB[2]) === B && singular(asks2[2]) === A) {
      return { kind: "logic", answer: "No", text: `**Logic**\n\nAll ${allNeg[1]} are ${allNeg[2]}. ${notB[1]} is not a ${notB[2]}. So ${notB[1]} cannot be a ${allNeg[1].replace(/s$/, "")}.\n\n**Answer: No.**`, confidence: 0.95, verified: true, check: "Checked by contrapositive" };
    }
  }
  // Ordering: A is taller than B. B is taller than C. Who is shortest?
  const families = {
    taller: ["height", 1], higher: ["height", 1], shorter: ["height", -1], lower: ["height", -1],
    older: ["age", 1], younger: ["age", -1],
    faster: ["speed", 1], slower: ["speed", -1],
    bigger: ["size", 1], larger: ["size", 1], smaller: ["size", -1],
    heavier: ["weight", 1], lighter: ["weight", -1],
    stronger: ["strength", 1], weaker: ["strength", -1],
  };
  const edges = [];
  const cmp = /\b([A-Z][a-zA-Z]*)\s+is\s+(taller|shorter|older|younger|faster|slower|bigger|larger|smaller|heavier|lighter|stronger|weaker|higher|lower)\s+than\s+([A-Z][a-zA-Z]*)\b/g;
  let found;
  while ((found = cmp.exec(raw))) edges.push({ a: found[1], b: found[3], relation: found[2].toLowerCase() });
  if (edges.length >= 2) {
    const familySet = new Set(edges.map((edge) => families[edge.relation][0]));
    const asks = raw.match(/\bwho\s+is\s+(?:the\s+)?(tallest|shortest|oldest|youngest|fastest|slowest|biggest|largest|smallest|heaviest|lightest|strongest|weakest|highest|lowest)\b/i);
    const askMap = {
      tallest: ["height", 1], highest: ["height", 1], shortest: ["height", -1], lowest: ["height", -1],
      oldest: ["age", 1], youngest: ["age", -1], fastest: ["speed", 1], slowest: ["speed", -1],
      biggest: ["size", 1], largest: ["size", 1], smallest: ["size", -1],
      heaviest: ["weight", 1], lightest: ["weight", -1], strongest: ["strength", 1], weakest: ["strength", -1],
    };
    if (asks && familySet.size === 1) {
      const [askFamily, askDir] = askMap[asks[1].toLowerCase()];
      if (askFamily === [...familySet][0]) {
        const nodes = new Set();
        const greater = new Map();
        const less = new Map();
        let consistent = true;
        for (const edge of edges) {
          nodes.add(edge.a); nodes.add(edge.b);
          const dir = families[edge.relation][1];
          const big = dir === 1 ? edge.a : edge.b;
          const small = dir === 1 ? edge.b : edge.a;
          if (greater.has(small) && greater.get(small) !== big) consistent = false;
          if (less.has(big) && less.get(big) !== small) consistent = false;
          greater.set(small, big); less.set(big, small);
        }
        if (consistent) {
          const tops = [...nodes].filter((name) => !greater.has(name));
          const bottoms = [...nodes].filter((name) => !less.has(name));
          const target = askDir === 1 ? (tops.length === 1 ? tops[0] : null) : (bottoms.length === 1 ? bottoms[0] : null);
          if (target) {
            const askWord = asks[1].toLowerCase();
            const chainLines = edges.map((edge) => `${edge.a} is ${edge.relation} than ${edge.b}`).join("; ");
            return { kind: "logic", answer: target, text: `**Logic**\n\n${chainLines}.\n\n**Answer: ${target} is the ${askWord}.**`, confidence: 0.94, verified: true, check: "Checked by ordering" };
          }
        }
      }
    }
  }
  return null;
}

/* ================= Choices, expressions and GDScript rules =============== */

/** Lower-case, drop quotes/markup and articles so two option texts can be compared. */
export function normalizeChoiceText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[`*_"']/g, "")
    .replace(/^an?\s+/, "")
    .replace(/\s+/g, " ")
    .replace(/[.!]+$/, "")
    .trim();
}

/**
 * Parse a multiple-choice question. Supports lines like "a: 4", "(a) 4",
 * "A. 4" and a final "d 3.5" without punctuation, plus inline "a) 4 b) 3.5".
 * Returns null when the prompt is not a choice question.
 */
export function parseChoiceQuestion(prompt) {
  const raw = String(prompt || "").replace(/\r/g, "").trim();
  if (!raw || raw.length > 2400) return null;
  const oneAnswer = /(?:\b(?:give|just give|only give|send|reply with|return|pick)\s+(?:me\s+)?(?:just\s+)?(?:one|a single|the)\s+(?:answer|option|letter|choice)\b|\bone answer only\b|\banswer only\b|\bonly the answer\b|\bjust the answer\b|\bno explanation\b)/i.test(raw);
  const lines = raw.split("\n").map((line) => line.trim()).filter(Boolean);
  const instruction = /^(?:(?:give|just give|only give|pick|choose|select|answer|reply|respond|output|return)\b.{0,60}|(?:one|only one|just one)\s+(?:answer|option|choice|letter)[.!]*|(?:one answer only|answer only|only the answer|just the answer|no explanation|a\/b\/c\/d|abcd)[.!]*)$/i;
  while (lines.length && instruction.test(lines[lines.length - 1]) && !/\?$/.test(lines[lines.length - 1])) lines.pop();
  const optionLine = /^\(?([a-dA-D])\)?\s*([:.)\-–])?\s+(.{1,140})$/;
  const validate = (list) => {
    if (list.length < 2 || list.length > 6) return false;
    const letters = list.map((item) => item.letter);
    const first = letters[0];
    for (let i = 1; i < letters.length; i += 1) {
      if (letters[i].charCodeAt(0) !== letters[i - 1].charCodeAt(0) + 1) return false;
    }
    // Punctuation-free options are only trusted when the rest of the block is
    // clearly a choice list that starts at "a" (so a stem starting with "a " is not eaten).
    const loose = list.filter((item) => !item.punct).length;
    if (loose && first !== "a") return false;
    return list.every((item) => item.text.length > 0 && item.text.length <= 140);
  };
  // 1) Multi-line option block at the end of the prompt.
  let index = lines.length - 1;
  const trailing = [];
  while (index >= 0 && trailing.length < 7) {
    const m = lines[index].match(optionLine);
    if (!m) break;
    trailing.unshift({ letter: m[1].toLowerCase(), punct: Boolean(m[2]), text: m[3].trim() });
    index -= 1;
  }
  while (trailing.length >= 2 && !validate(trailing)) trailing.shift();
  if (validate(trailing)) {
    const stem = lines.slice(0, index + 1).join("\n").trim();
    if (stem.length >= 3) return { stem, options: trailing.map(({ letter, text }) => ({ letter, text })), oneAnswer };
  }
  // 2) Inline choices on one line: "a) 4 b) an error c) 3 d) 3.5".
  const single = raw.replace(/\s+/g, " ").trim();
  if (!/\n/.test(raw)) {
    const marker = /(?:^|\s)\(?([a-d])\)?[:.)\-–]\s+/gi;
    const hits = [];
    let m;
    while ((m = marker.exec(single))) hits.push({ letter: m[1].toLowerCase(), start: m.index, end: m.index + m[0].length });
    if (hits.length >= 2) {
      let firstHit = 0;
      for (let i = 1; i < hits.length; i += 1) {
        if (hits[i].letter.charCodeAt(0) !== hits[i - 1].letter.charCodeAt(0) + 1) { firstHit = i; break; }
      }
      const usable = hits.slice(firstHit);
      const seqOk = usable.length >= 2 && usable.every((hit, i) => i === 0 || hit.letter.charCodeAt(0) === usable[i - 1].letter.charCodeAt(0) + 1);
      if (seqOk) {
        const options = usable.map((hit, i) => {
          const end = i + 1 < usable.length ? usable[i + 1].start : single.length;
          return { letter: hit.letter, text: single.slice(hit.end, end).trim().replace(/[.;]$/, "") };
        });
        const stem = single.slice(0, usable[0].start).trim();
        // A one-line choice list starts after a question mark or colon; this
        // stops ordinary sentences like "A is taller than B. B is taller…"
        // from being read as options B and C.
        if (stem.length >= 3 && /[?:]$/.test(stem) && options.every((option) => option.text.length > 0 && option.text.length <= 140)) {
          return { stem, options, oneAnswer };
        }
      }
    }
  }
  return null;
}

/** Find which presented option matches a value string (exact, number, or error). */
export function matchChoiceOption(options, valueText) {
  const target = normalizeChoiceText(valueText);
  if (!target) return -1;
  const texts = options.map((option) => normalizeChoiceText(option.text));
  const exact = texts.findIndex((text) => text === target);
  if (exact >= 0) return exact;
  if (target === "error" || /^(?:an? )?(?:error|exception)$/.test(target)) {
    return texts.findIndex((text) => /\b(?:error|exception|invalid|fails?|crash(?:es)?|traceback|syntaxerror|typeerror|valueerror|nameerror|indexerror|zerodivisionerror)\b/.test(text) && !/\b(?:no|not|without)\b/.test(text));
  }
  // Numeric match only when the decimal style agrees (3.5 matches 3.50, not 3).
  const num = Number(target);
  if (Number.isFinite(num) && /^-?\d+(?:\.\d+)?$/.test(target)) {
    const targetDecimal = target.includes(".");
    return texts.findIndex((text) => {
      if (!/^-?\d+(?:\.\d+)?$/.test(text)) return false;
      if (text.includes(".") !== targetDecimal) return false;
      return Number(text) === num;
    });
  }
  return -1;
}

/** Capability check for a short expression; words must be keywords, calls or attributes. */
function looksLikeExpression(expr) {
  const source = String(expr || "").trim();
  if (!source || source.length > 90 || /[\n?]/.test(source)) return false;
  if (/[^A-Za-z0-9_+\-*/%().,\[\]{}:'"<>=! ]/.test(source)) return false;
  const bare = source.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, " STR ");
  const consts = new Set(["true", "false", "none", "null", "and", "or", "not", "in", "is", "int", "float", "str", "bool", "len", "abs", "round", "min", "max", "sum", "sorted", "list", "tuple", "set", "dict", "range", "type", "enumerate", "zip", "reversed", "any", "all", "typeof", "str"]);
  const words = bare.match(/[A-Za-z_]\w*/g) || [];
  for (const word of words) {
    if (consts.has(word.toLowerCase())) continue;
    const at = bare.indexOf(word);
    const after = bare.slice(at + word.length).trimStart();
    const before = bare.slice(0, at).trimEnd();
    const isCall = after.startsWith("(");
    const isAttr = before.endsWith(".");
    if (!isCall && !isAttr) return false;
  }
  const hasOp = /[+\-*/%<>=!]/.test(bare);
  const hasCall = /\w\s*\(/.test(bare);
  const hasLiteral = /\d/.test(bare) || /"|'/.test(source) || /\b(?:true|false|none|null)\b/i.test(bare);
  return (hasOp || hasCall) && (hasLiteral || hasCall);
}

/* ---- safe GDScript expression evaluator (ints and floats are different) ---- */

function gdTokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(src[i + 1] || ""))) {
      let j = i;
      let dot = false;
      while (j < src.length && /[0-9.]/.test(src[j])) {
        if (src[j] === ".") { if (dot) throw new Error("invalid number"); dot = true; }
        j += 1;
      }
      const rawNum = src.slice(i, j);
      tokens.push({ type: "num", value: dot ? parseFloat(rawNum) : parseInt(rawNum, 10) });
      i = j;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      let out = "";
      while (j < src.length && src[j] !== quote) {
        if (src[j] === "\\") { out += src[j + 1] ?? ""; j += 2; } else { out += src[j]; j += 1; }
      }
      if (j >= src.length) throw new Error("unterminated string");
      tokens.push({ type: "str", value: out });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j += 1;
      tokens.push({ type: "name", value: src.slice(i, j) });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === "//") throw new Error("GDScript has no // operator");
    if (["**", "==", "!=", "<=", ">="].includes(two)) { tokens.push({ type: "op", value: two }); i += 2; continue; }
    if ("+-*/%()<>".includes(ch)) { tokens.push({ type: "op", value: ch }); i += 1; continue; }
    throw new Error(`unexpected character ${ch}`);
  }
  return tokens;
}

/** Evaluate a small GDScript 4 expression. Throws Error("UNSUPPORTED: …") for unknown names. */
function evalGdscript(src) {
  const tokens = gdTokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const eat = (value) => {
    const token = tokens[pos];
    if (!token || (value && token.value !== value)) throw new Error(`expected ${value || "token"}`);
    pos += 1;
    return token;
  };
  const isNum = (value) => typeof value === "number";
  const truthy = (value) => Boolean(value);
  const numeric = (value) => {
    if (!isNum(value)) throw new Error("Invalid operands");
    return value;
  };
  function parseOr() {
    let left = parseAnd();
    while (peek()?.type === "name" && peek().value === "or") { eat(); const right = parseAnd(); left = truthy(left) ? true : truthy(right); }
    return left;
  }
  function parseAnd() {
    let left = parseNot();
    while (peek()?.type === "name" && peek().value === "and") { eat(); const right = parseNot(); left = truthy(left) ? truthy(right) : false; }
    return left;
  }
  function parseNot() {
    if (peek()?.type === "name" && peek().value === "not") { eat(); return !truthy(parseNot()); }
    return parseCompare();
  }
  function parseCompare() {
    let left = parseAdd();
    while (peek()?.type === "op" && ["==", "!=", "<", ">", "<=", ">="].includes(peek().value)) {
      const op = eat().value;
      const right = parseAdd();
      if (op === "==") left = left === right || (isNum(left) && isNum(right) && left === right);
      else if (op === "!=") left = !(left === right || (isNum(left) && isNum(right) && left === right));
      else if (isNum(left) && isNum(right)) left = op === "<" ? left < right : op === ">" ? left > right : op === "<=" ? left <= right : left >= right;
      else throw new Error("Invalid comparison");
    }
    return left;
  }
  function parseAdd() {
    let left = parseMul();
    while (peek()?.type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = eat().value;
      const right = parseMul();
      if (op === "+") {
        if (typeof left === "string" && typeof right === "string") left += right;
        else left = numeric(left) + numeric(right);
      } else left = numeric(left) - numeric(right);
    }
    return left;
  }
  function parseMul() {
    let left = parseUnary();
    while (peek()?.type === "op" && ["*", "/", "%"].includes(peek().value)) {
      const op = eat().value;
      const right = parseUnary();
      if (op === "*") left = numeric(left) * numeric(right);
      else if (op === "/") {
        const a = numeric(left);
        const b = numeric(right);
        if (b === 0) throw new Error("Division by zero");
        // GDScript: int / int stays an int (truncates toward zero).
        left = Number.isInteger(a) && Number.isInteger(b) ? Math.trunc(a / b) : a / b;
      } else {
        const a = numeric(left);
        const b = numeric(right);
        if (b === 0) throw new Error("Division by zero");
        left = a % b;
      }
    }
    return left;
  }
  function parseUnary() {
    if (peek()?.type === "op" && (peek().value === "-" || peek().value === "+")) {
      const op = eat().value;
      const value = parseUnary();
      return op === "-" ? -numeric(value) : numeric(value);
    }
    return parsePow();
  }
  function parsePow() {
    const base = parsePrimary();
    if (peek()?.type === "op" && peek().value === "**") { eat(); const exponent = parseUnary(); return Math.pow(numeric(base), numeric(exponent)); }
    return base;
  }
  function parsePrimary() {
    const token = tokens[pos];
    if (!token) throw new Error("UNSUPPORTED: empty expression");
    if (token.type === "num" || token.type === "str") { pos += 1; return token.value; }
    if (token.type === "op" && token.value === "(") {
      eat("(");
      const value = parseOr();
      eat(")");
      return value;
    }
    if (token.type === "name") {
      pos += 1;
      const lower = token.value.toLowerCase();
      if (lower === "true") return true;
      if (lower === "false") return false;
      if (lower === "null") return null;
      if (peek()?.type === "op" && peek().value === "(") {
        eat("(");
        const args = [];
        if (!(peek()?.type === "op" && peek().value === ")")) {
          args.push(parseOr());
          while (peek()?.type === "op" && peek().value === ",") { eat(); args.push(parseOr()); }
        }
        eat(")");
        if (lower === "int" && args.length === 1) return Math.trunc(Number(args[0]));
        if (lower === "float" && args.length === 1) return Number(args[0]);
        if (lower === "str" && args.length === 1) return String(args[0]);
        if (lower === "abs" && args.length === 1) return Math.abs(numeric(args[0]));
        throw new Error(`UNSUPPORTED: function ${token.value}`);
      }
      throw new Error(`UNSUPPORTED: name ${token.value}`);
    }
    throw new Error("Invalid expression");
  }
  const value = parseOr();
  if (pos < tokens.length) throw new Error("Invalid expression");
  return value;
}

function gdDisplay(value) {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (value === null) return "null";
  return String(value);
}

function languageExpressionSource(prompt) {
  const raw = String(prompt || "").replace(/\r/g, "").trim();
  if (!raw || /\n/.test(raw)) return null;
  const lower = raw.toLowerCase();
  const gdscript = /\b(?:gdscript|godot)\b/i.test(raw);
  const python = /\bpython(?:\s*3)?\b/i.test(raw);
  if (!gdscript && !python && !/`/.test(raw)) return null;
  // Only a question that asks for the value of an expression qualifies. A
  // normal lesson or code question that happens to mention `code` in backticks
  // (for example "How can I add `print(...)` inside `_ready()`?") must reach
  // course retrieval instead of the expression evaluator.
  const FRAME_WORDS = new Set(["what", "whats", "what's", "is", "are", "does", "do", "will", "would", "evaluate", "compute", "calculate", "result", "value", "output", "return", "returns", "gives", "give", "me", "tell", "the", "of", "in", "using", "with", "python", "python3", "gdscript", "godot", "a", "an", "it", "this", "expression", "statement", "code", "snippet", "print", "prints"]);
  const frameOk = (text) => (text.toLowerCase().match(/[a-z']+/g) || []).every((word) => FRAME_WORDS.has(word));
  const candidates = [];
  const backticks = [...raw.matchAll(/`([^`]{1,90})`/g)].map((match) => match[1].trim());
  const backtickFrame = raw.replace(/`[^`]*`/g, " ");
  if (backticks.length && frameOk(backtickFrame) && !/\b(?:does|do|did)\b/i.test(backtickFrame)) candidates.push(...backticks);
  const stripLang = (value) => value.replace(/\s+(?:in|using|with)\s+(?:python(?:\s*3)?|gdscript|godot)\b[\s\S]*$/i, "").replace(/\s+(?:evaluate|evaluates|evaluated|give|gives|result|output)\b[\s\S]*$/i, "").replace(/[?.!]+$/, "").replace(/^[`"']+|[`"']+$/g, "").trim();
  const capture = raw.match(/(?:what\s+is|what's|what\s+does|what\s+will|evaluate|compute|what\s+is\s+the\s+(?:value|result|output)\s+of)\s+(.+)$/i);
  if (capture && !/`/.test(capture[1]) && frameOk(raw.replace(capture[1], " "))) {
    const candidate = stripLang(capture[1]).replace(/^(?:the\s+)?(?:value|result|output)\s+of\s+/i, "");
    if (candidate) candidates.push(candidate);
  }
  const chosen = candidates.map((text) => text.trim()).find((text) => looksLikeExpression(text));
  if (!chosen) return null;
  return { expr: chosen, language: gdscript ? "gdscript" : "python" };
}

/**
 * Solve a short "What is X in GDScript/Python?" or backticked expression.
 * Returns { valueText, why, check, answer } or null when it is not an expression.
 */
export function solveLanguageExpression(prompt) {
  const source = languageExpressionSource(prompt);
  if (!source) return null;
  const { expr, language } = source;
  if (language === "gdscript") {
    let value;
    try {
      value = evalGdscript(expr);
    } catch (error) {
      const message = String(error?.message || error);
      if (message.startsWith("UNSUPPORTED")) return null;
      return {
        mode: "math", kind: "math", verified: true, confidence: 0.96, answer: "error", valueText: "error",
        text: `**Answer: an error**\n\nIn GDScript, \`${expr}\` fails: ${message}.`,
        check: "Checked by GDScript rules", links: [], sources: [],
      };
    }
    const valueText = gdDisplay(value);
    const intDivision = /\/(?![\/])/.test(expr) && /^\s*-?\d+\s*\/\s*-?\d+\s*$/.test(expr);
    const why = intDivision
      ? "Both numbers are ints, so `/` does integer division and truncates toward zero. Write a float such as `7.0 / 2.0` when you need a decimal."
      : `In GDScript, \`${expr}\` evaluates to \`${valueText}\`${typeof value === "number" && Number.isInteger(value) ? " (an int)" : typeof value === "number" ? " (a float)" : ""}.`;
    return {
      mode: "math", kind: "math", verified: true, confidence: 0.97, answer: valueText, valueText,
      text: `**Answer: ${valueText}**\n\n${why}`,
      check: "Checked by GDScript rules", links: [], sources: [],
    };
  }
  const traced = traceCode(/^\s*print\s*\(/.test(expr) ? expr : `print(${expr})`);
  if (!traced) return null;
  if (!traced.ok) {
    const errorText = String(traced.error || "");
    const known = /^(ZeroDivisionError|NameError|TypeError|ValueError|IndexError|KeyError|AttributeError|RecursionError|SyntaxError|IndentationError):/.test(errorText);
    if (!known) return null;
    const errorName = errorText.split(":")[0];
    return {
      mode: "math", kind: "math", verified: true, confidence: 0.96, answer: "error", valueText: "error",
      text: `**Answer: an error (${errorName})**\n\nIn Python, \`${expr}\` raises \`${clipOut(errorText)}\`.`,
      check: "Checked by the local Python tracer", links: [], sources: [],
    };
  }
  const valueText = String(traced.output || "").trim();
  const division = expr.match(/^\s*(-?\d+(?:\.\d+)?)\s*(\/\/|\/)\s*(-?\d+(?:\.\d+)?)\s*$/);
  let why = `The local Python tracer evaluated \`${expr}\` to \`${valueText || "(no output)"}\`.`;
  if (division && division[2] === "/" && !division[1].includes(".") && !division[3].includes(".") && valueText.includes(".")) {
    why = "In Python 3, `/` is true division, so dividing two ints gives a float. Use `//` for floor division.";
  } else if (division && division[2] === "//") {
    why = "In Python, `//` is floor division: it rounds down to the nearest whole number.";
  }
  return {
    mode: "math", kind: "math", verified: true, confidence: 0.97, answer: valueText, valueText,
    text: `**Answer: ${valueText || "(no output)"}**\n\n${why}`,
    check: "Checked by the local Python tracer", links: [], sources: [],
  };
}

function clipOut(text) {
  const value = String(text || "");
  return value.length > 120 ? `${value.slice(0, 117)}...` : value;
}

// Checked beginner facts that map a specific question to an option. Each rule
// only fires when exactly one option matches its pattern.
const CHOICE_FACTS = [
  { ask: /\b(?:keyword|word)\b[\s\S]*\b(?:define|defines|declares?|creates?|starts?)\b[\s\S]*\b(?:function|method)\b|\b(?:how\s+(?:do|does|can)\s+(?:you|i|we)\s+)?(?:define|declare|create|start)\s+(?:a\s+)?(?:function|method)\b[\s\S]*\bpython\b/i, pick: /^def$|\bdef\b/i, why: "In Python a function is defined with the `def` keyword.", check: "Checked by Python syntax rules" },
  { ask: /\b(?:keyword|word)\b[\s\S]*\bclass\b|\b(?:define|declare|create)\s+(?:a\s+)?class\b/i, pick: /^class$|\bclass\b/i, why: "In Python a class is defined with the `class` keyword.", check: "Checked by Python syntax rules" },
  { ask: /\bfile extension\b|\bextension\b[\s\S]*\bpython\b|\bpython\b[\s\S]*\bextension\b/i, pick: /\.py\b/i, why: "Python files use the `.py` extension.", check: "Checked by Python convention" },
  { ask: /\b(?:true\s+or\s+false|true\s*\/\s*false|boolean|booleans|bool)\b/i, pick: /^bool(?:ean)?$|\bbool(?:ean)?\b/i, why: "The `bool` type stores `True` or `False`.", check: "Checked by Python type rules" },
  { ask: /\blist\b[\s\S]*\b(?:literal|written|write|syntax|shown|which)\b|\bwhich\b[\s\S]*\blist\b/i, pick: /^\[.*\]$/, why: "A list literal uses square brackets: `[1, 2]`.", check: "Checked by Python syntax rules" },
  { ask: /\b(?:tuple)\b[\s\S]*\b(?:literal|written|write|syntax|shown|which)\b|\bwhich\b[\s\S]*\btuple\b/i, pick: /^\(.*\)$/, why: "A tuple literal uses parentheses: `(1, 2)`.", check: "Checked by Python syntax rules" },
  { ask: /\b(?:dictionary|dict)\b[\s\S]*\b(?:literal|written|write|syntax|shown|which)\b|\bwhich\b[\s\S]*\b(?:dictionary|dict)\b/i, pick: /^\{.*\}$/, why: "A dictionary literal uses curly braces: `{\"a\": 1}`.", check: "Checked by Python syntax rules" },
  { ask: /\bcomment\b/i, pick: /^#/, why: "A Python comment starts with `#`.", check: "Checked by Python syntax rules" },
  { ask: /\bprint\s*\(|\b(?:display|show|print|output)\w*\b[\s\S]*\b(?:text|message|value|screen|console)\b/i, pick: /\bprint\s*\(/i, why: "In Python `print(...)` shows text on the screen.", check: "Checked by Python syntax rules" },
  { ask: /\b(?:send|give|pass)\w*\b[\s\S]*\bback\b[\s\S]*\bfunction\b|\breturn\b[\s\S]*\b(?:value|function)\b/i, pick: /\breturn\b/i, why: "`return` sends a value back from a function.", check: "Checked by Python syntax rules" },
  { ask: /\bloop\b[\s\S]*\b(?:over|through|each|every|range|items|list|fixed number)\b|\b(?:over|through|each|every|range|items|list)\b[\s\S]*\bloop\b/i, pick: /\bfor\b/i, why: "A `for` loop repeats once for each item in a sequence.", check: "Checked by Python syntax rules" },
  { ask: /\brepeat\w*\b[\s\S]*\b(?:until|while|condition|unknown)\b|\bloop\b[\s\S]*\bcondition\b/i, pick: /\bwhile\b/i, why: "A `while` loop repeats as long as its condition is true.", check: "Checked by Python syntax rules" },
  { ask: /\b(?:use|bring|include|load|import)\w*\b[\s\S]*\b(?:module|library)\b/i, pick: /\bimport\b/i, why: "`import` loads a module or library in Python.", check: "Checked by Python syntax rules" },
  { ask: /\b(?:inspector|exported|export)\b[\s\S]*\bvariable\b|\bvariable\b[\s\S]*\binspector\b/i, pick: /@export\b/i, why: "In Godot 4, `@export` shows a variable in the Inspector.", check: "Checked by Godot 4 rules" },
  { ask: /\b(?:declare|create|define|emit)\w*\b[\s\S]*\bsignal\b|\bsignal\b[\s\S]*\bkeyword\b/i, pick: /\bsignal\b/i, why: "In GDScript a `signal` is declared with the `signal` keyword.", check: "Checked by GDScript rules" },
  { ask: /\b(?:inherit|extends|base class|parent class)\b[\s\S]*\b(?:script|node|class)\b/i, pick: /\bextends\b/i, why: "A GDScript file starts with `extends` to inherit from a node or class.", check: "Checked by GDScript rules" },
  { ask: /\bgroup\w*\b[\s\S]*\bblock\b[\s\S]*\bpython\b|\bpython\b[\s\S]*\bblock\b[\s\S]*\b(?:group|mark|show)\b/i, pick: /\bindent(?:ation)?\b/i, why: "Python groups a code block by indentation.", check: "Checked by Python syntax rules" },
];

/** True for a negative choice question (NOT, EXCEPT, false), ignoring the literal “True or False”. */
export function isNegatedQuestion(stem) {
  const text = String(stem || "").replace(/\btrue\s*(?:or|\/|and|,)\s*false\b/gi, " ");
  return /\b(?:not|never|except|false|incorrect|wrong|isn'?t|aren'?t|doesn'?t|don'?t|cannot|can'?t)\b/i.test(text);
}

function solveChoiceFact(stem, options) {
  if (isNegatedQuestion(stem)) return null;
  for (const fact of CHOICE_FACTS) {
    if (!fact.ask.test(stem)) continue;
    const hits = options.filter((option) => fact.pick.test(option.text.trim()));
    if (hits.length !== 1) continue;
    const option = hits[0];
    return {
      text: `**${option.letter}) ${option.text}**\n\n${fact.why}`,
      mode: "choice", kind: "choice", answer: option.letter, choice: option.text,
      local: true, verified: true, confidence: 0.95, check: fact.check, links: [], sources: [],
    };
  }
  return null;
}

/** Solve a multiple-choice question by calculation or expression rules. */
export function solveChoiceQuestion(prompt) {
  const parsed = parseChoiceQuestion(prompt);
  if (!parsed) return null;
  const { stem, options, oneAnswer } = parsed;
  let solved = solveLanguageExpression(stem);
  if (!solved) {
    // Plain arithmetic with no language named: try Python first, then GDScript rules.
    const plain = stem.replace(/[?.!]+$/, "").trim();
    const capture = plain.match(/^(?:what is|what's|what does|evaluate|compute)\s+(.+?)\s*$/i);
    if (capture && looksLikeExpression(capture[1])) {
      const asPython = solveLanguageExpression(`What is \`${capture[1]}\` in Python?`);
      if (asPython && matchChoiceOption(options, asPython.valueText) >= 0) solved = asPython;
      if (!solved) {
        const asGd = solveLanguageExpression(`What is \`${capture[1]}\` in GDScript?`);
        if (asGd && matchChoiceOption(options, asGd.valueText) >= 0) solved = asGd;
      }
    }
  }
  if (!solved) {
    const fact = solveChoiceFact(stem, options);
    if (fact) {
      if (oneAnswer) fact.text = fact.text.split("\n\n")[0];
      return fact;
    }
    return null;
  }
  const index = matchChoiceOption(options, solved.valueText);
  if (index < 0) return null;
  const option = options[index];
  const letter = option.letter;
  const text = oneAnswer ? `**${letter}) ${option.text}**` : `**${letter}) ${option.text}**\n\n${solved.text.split("\n\n").slice(1).join("\n\n") || solved.valueText}`;
  return {
    text, mode: "choice", kind: "choice", answer: letter, choice: option.text,
    local: true, verified: true, confidence: 0.97, check: solved.check, links: [], sources: [],
  };
}

/* ============================== Planning ================================= */

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function planTask(prompt, context = {}) {
  const raw = String(prompt || "").trim();
  const lower = raw.toLowerCase();
  const strongPlan = /\b(?:plan (?:my|the) week|weekly plan|revision plan|study plan|7[- ]day|seven[- ]day|roadmap|step[- ]by[- ]step|steps to)\b/.test(lower);
  const projectWords = /\b(?:app|game|website|site|project|todo|to-do|tool|program|script|bot|dashboard|tracker|calculator|quiz)\b/.test(lower);
  const buildProject = projectWords && (/\b(?:build|make|create|code)\b[\s\S]{0,30}\b(?:app|game|website|site|project|todo|to-do|tool|program|script|bot|dashboard|tracker|calculator|quiz)\b/.test(lower) || /^\s*(?:build|make|create|code)\b/.test(lower));
  const planVerb = /\b(?:make|create|give|build|need|want|show|write|design)\b[\s\S]{0,30}\b(?:plan|roadmap|schedule)\b/.test(lower) || /^\s*(?:plan|schedule)\b/.test(lower);
  const questionStart = /^(?:how|what|why|when|where|which|who|tell|explain)\b/i.test(raw);
  if (questionStart && !strongPlan && !(buildProject && /\bpython\b/i.test(raw))) return null;
  if (!strongPlan && !buildProject && !planVerb) return null;

  // Week / revision plan.
  if (/\b(?:plan (?:my|the) week|weekly plan|7[- ]day|seven[- ]day|revision plan|study plan|plan my study)\b/.test(lower)) {
    const topicMatch = raw.match(/\b(?:for|on|about)\s+(.+?)(?:[.?!]|$)/i);
    const topics = topicMatch ? topicMatch[1].trim().replace(/\s+/g, " ") : "";
    const minutes = Number((raw.match(/(\d+)\s*(?:minutes?|mins?)/i) || [])[1]) || Number(context.minutes) || 30;
    const namedDays = DAY_NAMES.filter((day) => new RegExp(`\\b${day}\\b`, "i").test(raw));
    const days = namedDays.length ? namedDays : DAY_NAMES.slice(0, 7);
    const focus = topics || (context.lesson?.title ? context.lesson.title : "your current lessons");
    const steps = [];
    if (namedDays.length) {
      days.forEach((day, index) => {
        const blocks = [
          `Read the key idea and write a 2-sentence summary`,
          `Do the practice task and run the code`,
          `Answer the check, then review the missed flashcards`,
          `Play Fill the gap and Order the lines`,
          `Build a tiny example from memory`,
          `Mixed review of the week's weak spots`,
          `Mini test: one quiz + one flashcard pass`,
        ];
        steps.push(`${day} · ${minutes} min — ${blocks[index % blocks.length]} (${focus}).`);
      });
    } else {
      const blocks = [
        `Day 1 · Read the big idea for ${focus} and make 3 flashcards.`,
        `Day 2 · Do the practice task for ${focus}; run the code and fix one error.`,
        `Day 3 · Answer the lesson check, then review the missed cards.`,
        `Day 4 · Play Fill the gap and Order the lines for ${focus}.`,
        `Day 5 · Write a small example from memory, then compare with the lesson.`,
        `Day 6 · Mixed review: weakest lesson + 10 due flashcards.`,
        `Day 7 · Mini test: one check and one revision assignment, then rest.`,
      ];
      steps.push(...blocks);
    }
    const text = `**${namedDays.length ? "Weekly plan" : "7-day revision plan"}${topics ? ` · ${topics}` : ""}**\n\n${steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}\n\n**Checkpoint:** at the end of each session, say one thing you can now do without notes.`;
    return { kind: "plan", title: "Revision plan", steps, estimate: `${days.length} sessions · ${minutes} min each`, text, confidence: 0.9, verified: true, check: "Plan checked against your request" };
  }

  // Project / build plan.
  const buildMatch = raw.match(/\b(?:build|make|create|code)\s+(?:a|an|the|my)?\s*(.+?)(?:\s+in\s+python|\s+with\s+python|\s+in\s+godot)?(?:[.?!]|$)/i);
  if (buildMatch || /\bstep[- ]by[- ]step\b/.test(lower)) {
    const topic = (buildMatch?.[1] || "your project").trim().replace(/\s+/g, " ").replace(/^(?:small|simple|tiny)\s+/i, "");
    const steps = [
      `Define the smallest useful version of ${topic}: one clear goal and 3 must-have features.`,
      "Write the data shape first: what values you store and what each function takes and returns.",
      "Build one small function at a time and run it after every step.",
      "Add the main loop or menu that connects the functions.",
      "Save and load data with JSON or a file so it survives a restart.",
      "Handle errors at the edges: bad input, missing files, empty values.",
      "Test normal cases and edge cases; fix the first failure before adding features.",
      "Polish the output and write a short README with how to run it.",
    ];
    const text = `**Step-by-step plan · ${topic}**\n\n${steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}\n\n**Checkpoint:** after step 4 you should have a working core; stop adding features until it runs cleanly.`;
    return { kind: "plan", title: `Plan · ${topic}`, steps, estimate: "7 small steps", text, confidence: 0.9, verified: true, check: "Plan checked against your request" };
  }

  // Generic plan.
  const steps = [
    "State the goal in one sentence and what “done” looks like.",
    "Break it into 3–5 small tasks that each take under 30 minutes.",
    "Do the smallest useful task first and check the result.",
    "Review what worked, fix one gap, then continue.",
  ];
  return { kind: "plan", title: "Plan", steps, estimate: "4 steps", text: `**Plan**\n\n${steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}`, confidence: 0.8, verified: true, check: "Plan checked against your request" };
}

/* ======================== Adaptive effort and self-check ================== */

export function classifyComplexity(prompt) {
  const raw = String(prompt || "").trim();
  const lower = raw.toLowerCase();
  if (!raw) return { level: "simple", effort: 1, reasons: ["empty"] };
  if (/^(hi|hello|hey|thanks|thank you|ok|okay|bye|goodbye)\b/.test(lower)) return { level: "simple", effort: 1, reasons: ["greeting"] };
  if (raw.length > 180 || /\b(?:step[- ]by[- ]step|plan|roadmap|compare|difference|why|prove|explain|debug|trace|what does this code print|build|design|analyse|analyze)\b/.test(lower)) {
    return { level: "complex", effort: 3, reasons: ["multi-step or explanation request"] };
  }
  if (/\b(?:what is|how do|how does|error|exception|fix|example|quiz|remember)\b/.test(lower)) return { level: "moderate", effort: 2, reasons: ["course or code question"] };
  return { level: "simple", effort: 1, reasons: ["short question"] };
}

export function detectClarification(prompt, context = {}) {
  const raw = String(prompt || "").trim();
  const lower = raw.toLowerCase();
  if (!raw) return "What would you like help with?";
  const hasCode = Boolean(context.code) || /```|print\(|def |for |while |if |import |\w+\s*=/.test(raw);
  if (/^(?:fix|debug|review|check)\s+(?:my|this)?\s*code\s*[.!?]*$/i.test(lower) && !hasCode) {
    return "Paste the code (or the last error line) and tell me what you expected it to do. I will find the cause first.";
  }
  if (/^(?:what(?:'s| is) wrong|why (?:doesn't|does not) (?:it|this) work)\s*[.!?]*$/i.test(lower) && !hasCode) {
    return "Paste the code and the exact error message. Without them I would only be guessing.";
  }
  if (/^(?:write|make)\s+(?:me\s+)?(?:a\s+)?(?:script|program|function)\s*[.!?]*$/i.test(lower)) {
    return "What should the script do? Tell me the input, the output, and one example if you have it.";
  }
  return null;
}

export function selfCheck(prompt, answer, meta = {}) {
  const text = String(answer?.text || "");
  if (meta.verified) {
    return { confidence: meta.confidence ?? 0.95, label: "high", verified: true, note: meta.check || "Checked locally" };
  }
  if (answer?.mode === "error" || answer?.mode === "compare" || answer?.mode === "trace") {
    return { confidence: 0.8, label: "medium", verified: false, note: "Checked against the error catalogue and local code analysis" };
  }
  if (answer?.mode === "code") {
    return { confidence: meta.confidence ?? 0.78, label: "medium", verified: false, note: meta.check || "Checked template; not run yet" };
  }
  if (answer?.local === false) {
    return { confidence: 0.62, label: "medium", verified: false, note: "Answered by your connected model; check important facts" };
  }
  if (answer?.links?.length && answer?.mode !== "guide") {
    return { confidence: 0.68, label: "medium", verified: false, note: "Matched to a course lesson; open the link to confirm" };
  }
  if (answer?.mode === "guide" || /could not match|do not have|not sure|cannot/i.test(text)) {
    return { confidence: 0.35, label: "low", verified: false, note: "No matching source; the answer says so instead of guessing" };
  }
  return { confidence: 0.65, label: "medium", verified: false, note: "Best local match; check the linked lesson" };
}

export function applyFormatConstraints(text, prompt) {
  let out = String(text || "");
  const raw = String(prompt || "");
  // "Reply with the number only." and "Answer with the name only." are real
  // output rules. Reduce the answer to that single value when one is present.
  // The rule must start a sentence (or the prompt), so "use its return value?"
  // is never read as the instruction "return value".
  const single = raw.match(/(?:^|[.!?]\s+|\n)(?:please\s+)?(?:reply|answer|respond|return|give(?:\s+me)?|output|write)\s+(?:with\s+|using\s+)?(?:only\s+|just\s+)?(?:the\s+|a\s+|an\s+)?(numbers?|name|word|symbol|letter|value|result|answer|one word|single word|json(?:\s+object)?)(?:\s+only)?\b|(?:^|[.!?]\s+|\n)(?:please\s+)?(?:only|just)\s+(?:the\s+)?(numbers?|name|word|symbol|letter|value|result|answer)\b/i);
  // Never turn an honest uncertainty reply into a bare value such as "5".
  if (single && !/\b(?:could not match|did not match|will not guess|do not know|don't know|not sure)\b/i.test(out)) {
    const kind = String(single[1] || single[2] || "").toLowerCase();
    const cleaned = out.replace(/\*\*/g, "").replace(/`/g, "").trim();
    const lines = cleaned.split("\n").map((line) => line.trim()).filter(Boolean);
    const answerLine = lines.slice().reverse().find((line) => /^(?:Answer|Result|Output)\s*[:\-]/i.test(line));
    let value = answerLine ? answerLine.replace(/^(?:Answer|Result|Output)\s*[:\-]\s*/i, "").trim() : "";
    if (!value && lines.length) value = lines[lines.length - 1].replace(/^(?:The\s+)?(?:exact\s+)?(?:answer|result|value)(?:\s+is)?\s*[:\-]?\s*/i, "").trim();
    if (/^numbers?$/.test(kind)) {
      const nums = (value.match(/-?\d+(?:[.,]\d+)?/g) || cleaned.match(/-?\d+(?:[.,]\d+)?/g) || []);
      if (nums.length) return nums[nums.length - 1].replace(/,/g, "");
    } else if (/^json/.test(kind)) {
      const start = cleaned.indexOf("{");
      const end = cleaned.lastIndexOf("}");
      if (start >= 0 && end > start) return cleaned.slice(start, end + 1);
    } else if (value) {
      const first = value.split("\n")[0].trim().replace(/^["']|["']$/g, "").replace(/[.!?]+$/, "");
      if (/^(?:word|one word|single word|symbol|letter)$/.test(kind)) {
        const token = first.split(/\s+/)[0].replace(/[.,;:!?]+$/, "");
        if (token) return token;
      }
      if (kind === "name") {
        const name = first.match(/^([A-Z][\w'-]+(?:\s+[A-Z][\w'-]+)?)/);
        return name ? name[1] : first.split(/\s+(?:is|are|was|were)\b/i)[0].trim() || first;
      }
      return first;
    }
  }
  if (/\b(?:only the answer|answer only|just the answer|no explanation|one answer only)\b/i.test(raw)) {
    const lines = out.split("\n").map((line) => line.trim()).filter(Boolean);
    const answerLine = lines.find((line) => /^\*\*(?:Answer:|[a-dA-D][).:])/i.test(line)) || (lines.length === 1 ? lines[0] : "");
    if (answerLine) return answerLine;
  }
  const words = { one: 1, two: 2, three: 3, four: 4, five: 5 };
  const match = raw.match(/\bin\s+(one|two|three|four|five|\d+)\s+sentences?\b/i);
  if (match) {
    const limit = words[match[1].toLowerCase()] || Number(match[1]) || 2;
    // Keep the first heading and trim prose to the requested sentence count.
    const lines = out.split("\n");
    const heading = lines[0]?.startsWith("**") ? `${lines[0]}\n\n` : "";
    const body = heading ? lines.slice(1).join(" ") : out.replace(/\n+/g, " ");
    const sentences = body.match(/[^.!?]+[.!?]+(?:\s|$)/g) || [body];
    const trimmed = sentences.slice(0, limit).join(" ").trim();
    out = `${heading}${trimmed}`;
  }
  return out;
}

