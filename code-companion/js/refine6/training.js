// Refine AI 6 — training data pipeline and adapter metadata.
// This module prepares reviewed datasets and talks to the Rust/Python LoRA job
// runner. Adding a document to the knowledge base is NOT training; nothing here
// changes model weights. Adapters are metadata records that point at a saved
// PEFT adapter folder produced by a real training job.

import { invoke as desktopInvoke } from "../cc/bridge.js";

export const DATASET_FORMATS = ["chat-jsonl", "instruction-json", "instruction-jsonl"];

const ROLES = new Set(["system", "user", "assistant"]);
const MAX_EXAMPLE_CHARS = 20000;
const DEFAULT_MIN_CHARS = 24;
const DEFAULT_MAX_CHARS = 12000;
const ADAPTER_KEY = "python-studio.refine6.adapters.v1";
const MAX_ADAPTERS = 30;

const STARTER_SYSTEM = "You are a patient coding tutor. Answer in short, clear steps. Use British spelling.";

// Hand-written, reviewed seed examples. Each one is short, correct and contains
// no personal data. They show the answer formats Refine should learn.
const STARTER_EXAMPLES = [
  {
    messages: [
      { role: "system", content: STARTER_SYSTEM },
      { role: "user", content: "Explain what a Python list is, with one example." },
      { role: "assistant", content: "A list is an ordered collection that you can change. It stores items in square brackets:\n\n```python\nscores = [90, 75, 82]\nprint(scores[0])  # 90\n```\n\nIndexes start at 0. Use `append()` to add an item." },
    ],
  },
  {
    messages: [
      { role: "system", content: STARTER_SYSTEM },
      { role: "user", content: "My loop should add up a list, but the total stays 0:\n\n```python\ntotal = 0\nfor n in [1, 2, 3]:\n    total + n\nprint(total)\n```" },
      { role: "assistant", content: "`total + n` works out a new value but does not store it. Use `+=` to update `total`:\n\n```python\ntotal = 0\nfor n in [1, 2, 3]:\n    total += n\nprint(total)  # 6\n```" },
    ],
  },
  {
    messages: [
      { role: "system", content: STARTER_SYSTEM },
      { role: "user", content: "What is 15% of 240?" },
      { role: "assistant", content: "36. 15% is 0.15, and 0.15 × 240 = 36." },
    ],
  },
  {
    messages: [
      { role: "system", content: "Follow the requested format exactly. Do not add extra text." },
      { role: "user", content: "List three tips for debugging in exactly three bullet points. Use six words or fewer in each bullet." },
      { role: "assistant", content: "- Reproduce the bug with small input.\n- Print values before the failing line.\n- Change one thing, then test." },
    ],
  },
  {
    messages: [
      { role: "system", content: "When sources are supplied, use only those sources and cite each fact with [n]." },
      { role: "user", content: "Use only these sources.\n[1] Python 3.12 was released on 2 October 2023.\n[2] Python 3.12 added type parameter syntax.\nQuestion: When was Python 3.12 released, and what is one new feature? Cite each fact with [n]." },
      { role: "assistant", content: "Python 3.12 was released on 2 October 2023 [1]. It added type parameter syntax [2]." },
    ],
  },
  {
    messages: [
      { role: "system", content: "Say when you do not know. Do not guess numbers you cannot verify." },
      { role: "user", content: "What is the exact number of fish in the Atlantic Ocean right now?" },
      { role: "assistant", content: "I do not know that. The exact number is not published and cannot be checked, so I will not guess. I can help you estimate it if you give a count method and a data source." },
    ],
  },
];

export const STARTER_DATASET = STARTER_EXAMPLES.map((example) => JSON.stringify(example)).join("\n");

/* ----------------------------- small helpers ----------------------------- */

function invalid(message) {
  const error = new Error(message);
  error.code = "invalid";
  return error;
}

function cleanText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function exampleChars(example) {
  const messages = Array.isArray(example?.messages) ? example.messages : [];
  return messages.reduce((sum, message) => sum + String(message?.content ?? "").length, 0);
}

function normaliseForHash(example) {
  const messages = Array.isArray(example?.messages) ? example.messages : [];
  return JSON.stringify(messages.map((message) => [
    String(message?.role || "").toLowerCase(),
    cleanText(message?.content).toLowerCase(),
  ]));
}

function messageList(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    out.push({ role: String(item.role ?? "").trim().toLowerCase(), content: typeof item.content === "string" ? item.content : String(item.content ?? "") });
  }
  return out;
}

function fromInstruction(raw) {
  const instruction = typeof raw.instruction === "string" ? raw.instruction.trim() : "";
  const prompt = typeof raw.prompt === "string" ? raw.prompt.trim() : "";
  const base = instruction || prompt;
  if (!base) return null;
  const input = typeof raw.input === "string" ? raw.input.trim() : "";
  const output = typeof raw.output === "string" ? raw.output : (typeof raw.response === "string" ? raw.response : null);
  if (output === null) return null;
  const messages = [];
  if (typeof raw.system === "string" && raw.system.trim()) messages.push({ role: "system", content: raw.system.trim() });
  messages.push({ role: "user", content: input ? `${base}\n\n${input}` : base });
  messages.push({ role: "assistant", content: output });
  return { messages };
}

function normaliseEntry(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (Array.isArray(raw.messages)) {
    const messages = messageList(raw.messages);
    return messages ? { messages } : null;
  }
  if ("instruction" in raw || "prompt" in raw) return fromInstruction(raw);
  return null;
}

/* ------------------------------ dataset parsing ------------------------------ */

/**
 * Parse a dataset in chat JSONL or instruction JSON/JSONL form.
 * Bad lines are recorded in `errors`; parsing never throws on user data.
 */
export function parseDataset(text, format = "auto") {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  const examples = [];
  const errors = [];
  if (!source.trim()) return { examples, errors };
  if (!["auto", ...DATASET_FORMATS].includes(format)) {
    return { examples, errors: [{ line: 0, message: `Unknown format “${format}”.` }] };
  }

  const pushEntry = (raw, line) => {
    const example = normaliseEntry(raw);
    if (!example) {
      errors.push({ line, message: "This entry has no messages array and no instruction/prompt with an output." });
      return;
    }
    examples.push(example);
  };

  // Whole-document JSON: an array of examples (accepted in every format), one
  // example, or { examples: [...] }.
  const trimmed = source.trim();
  const lineFormat = format === "chat-jsonl" || format === "instruction-jsonl";
  const wholeDocument = trimmed.startsWith("[") || (!lineFormat && trimmed.startsWith("{"));
  if (wholeDocument) {
    let parsed = null;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = null;
      // A JSONL file with one object per line also starts with "{". Fall through to line mode.
      if (format === "instruction-json") {
        errors.push({ line: 1, message: "The file is not valid JSON." });
        return { examples, errors };
      }
    }
    if (parsed !== null) {
      if (Array.isArray(parsed)) {
        parsed.forEach((item, index) => pushEntry(item, index + 1));
        return { examples, errors };
      }
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.examples)) {
        parsed.examples.forEach((item, index) => pushEntry(item, index + 1));
        return { examples, errors };
      }
      pushEntry(parsed, 1);
      return { examples, errors };
    }
  }

  const lines = source.split(/\r?\n/);
  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) return;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      errors.push({ line: index + 1, message: "This line is not valid JSON." });
      return;
    }
    if (format === "chat-jsonl" && !(parsed && Array.isArray(parsed.messages))) {
      errors.push({ line: index + 1, message: "Chat JSONL needs one object with a messages array per line." });
      return;
    }
    pushEntry(parsed, index + 1);
  });
  return { examples, errors };
}

/** Check one normalised example. */
export function validateExample(example) {
  const errors = [];
  const messages = example?.messages;
  if (!Array.isArray(messages) || !messages.length) {
    return { ok: false, errors: ["The example has no messages."] };
  }
  let chars = 0;
  let users = 0;
  let assistants = 0;
  messages.forEach((message, index) => {
    if (!message || typeof message !== "object") {
      errors.push(`Message ${index + 1} is not an object.`);
      return;
    }
    const role = String(message.role || "").toLowerCase();
    if (!ROLES.has(role)) errors.push(`Message ${index + 1} has an unknown role “${message.role}”.`);
    if (typeof message.content !== "string" || !message.content.trim()) {
      errors.push(`Message ${index + 1} has empty content.`);
    } else {
      chars += message.content.length;
    }
    if (role === "user") users += 1;
    if (role === "assistant") assistants += 1;
  });
  if (!users) errors.push("The example needs at least one user message.");
  if (!assistants) errors.push("The example needs at least one assistant message.");
  if (chars > MAX_EXAMPLE_CHARS) errors.push(`The example has ${chars} characters; the limit is ${MAX_EXAMPLE_CHARS}.`);
  return { ok: errors.length === 0, errors };
}

export function inspectDataset(examples) {
  const list = Array.isArray(examples) ? examples : [];
  const roles = { system: 0, user: 0, assistant: 0 };
  let valid = 0;
  let invalid = 0;
  let chars = 0;
  let turns = 0;
  let tooShort = 0;
  let tooLong = 0;
  for (const example of list) {
    const check = validateExample(example);
    if (check.ok) valid += 1;
    else invalid += 1;
    const count = exampleChars(example);
    chars += count;
    turns += Array.isArray(example?.messages) ? example.messages.length : 0;
    if (count < DEFAULT_MIN_CHARS) tooShort += 1;
    if (count > DEFAULT_MAX_CHARS) tooLong += 1;
    for (const message of Array.isArray(example?.messages) ? example.messages : []) {
      const role = String(message?.role || "").toLowerCase();
      if (role in roles) roles[role] += 1;
    }
  }
  const { removed } = dedupeExamples(list);
  const total = list.length;
  return {
    total,
    valid,
    invalid,
    duplicates: removed.length,
    avgChars: total ? Math.round(chars / total) : 0,
    avgTurns: total ? Math.round((turns / total) * 10) / 10 : 0,
    roles,
    tooShort,
    tooLong,
  };
}

/** Remove later copies of the same conversation. `removed` lists { index, duplicateOf }. */
export function dedupeExamples(examples) {
  const list = Array.isArray(examples) ? examples : [];
  const seen = new Map();
  const kept = [];
  const removed = [];
  list.forEach((example, index) => {
    const hash = normaliseForHash(example);
    if (seen.has(hash)) {
      removed.push({ index, duplicateOf: seen.get(hash) });
      return;
    }
    seen.set(hash, index);
    kept.push(example);
  });
  return { kept, removed, removedCount: removed.length };
}

/** Drop invalid, too short and too long examples, with a reason for each drop. */
export function filterQuality(examples, { minChars = DEFAULT_MIN_CHARS, maxChars = DEFAULT_MAX_CHARS } = {}) {
  const list = Array.isArray(examples) ? examples : [];
  const kept = [];
  const dropped = [];
  list.forEach((example, index) => {
    const check = validateExample(example);
    if (!check.ok) {
      dropped.push({ index, reason: check.errors[0] });
      return;
    }
    const chars = exampleChars(example);
    if (chars < minChars) {
      dropped.push({ index, reason: `Too short (${chars} characters).` });
      return;
    }
    if (chars > maxChars) {
      dropped.push({ index, reason: `Too long (${chars} characters).` });
      return;
    }
    kept.push(example);
  });
  return { kept, dropped };
}

function mulberry32(seed) {
  let a = (Number(seed) || 0) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(list, seed) {
  const out = list.slice();
  const rng = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Deterministic, disjoint train/validation/test split. The same seed and list
 * always give the same split. Nothing is copied into two splits.
 */
export function splitDataset(examples, { train = 0.8, val = 0.1, test = 0.1, seed = 42 } = {}) {
  const list = Array.isArray(examples) ? examples : [];
  const n = list.length;
  if (!n) return { train: [], val: [], test: [] };
  const total = Number(train) + Number(val) + Number(test);
  if (!(Number(train) >= 0) || !(Number(val) >= 0) || !(Number(test) >= 0) || !(total > 0)) {
    throw invalid("Split fractions must be zero or more and must add up to more than zero.");
  }
  const order = shuffled(list, seed);
  if (n === 1) return { train: order.slice(), val: [], test: [] };
  let nVal = Number(val) > 0 ? Math.floor(n * (Number(val) / total)) : 0;
  let nTest = Number(test) > 0 ? Math.floor(n * (Number(test) / total)) : 0;
  if (Number(val) > 0 && n >= 5) nVal = Math.max(1, nVal);
  if (Number(test) > 0 && n >= 10) nTest = Math.max(1, nTest);
  let nTrain = n - nVal - nTest;
  while (nTrain < 1) {
    if (nTest > 0) nTest -= 1;
    else if (nVal > 0) nVal -= 1;
    nTrain = n - nVal - nTest;
  }
  const trainEnd = nTrain;
  const valEnd = trainEnd + nVal;
  return {
    train: order.slice(0, trainEnd),
    val: order.slice(trainEnd, valEnd),
    test: order.slice(valEnd),
  };
}

/** Serialise examples as chat JSONL (role and content only). */
export function toJsonl(examples) {
  return (Array.isArray(examples) ? examples : [])
    .map((example) => JSON.stringify({
      messages: (Array.isArray(example?.messages) ? example.messages : []).map((message) => ({
        role: String(message?.role || ""),
        content: String(message?.content ?? ""),
      })),
    }))
    .join("\n");
}

export function exportSplit(split) {
  const safe = split && typeof split === "object" ? split : {};
  const train = Array.isArray(safe.train) ? safe.train : [];
  const val = Array.isArray(safe.val) ? safe.val : [];
  const test = Array.isArray(safe.test) ? safe.test : [];
  return {
    trainJsonl: toJsonl(train),
    valJsonl: toJsonl(val),
    testJsonl: toJsonl(test),
    counts: { train: train.length, val: val.length, test: test.length },
  };
}

/* ------------------------------ training config ------------------------------ */

export const TRAINING_METHODS = [
  {
    id: "lora",
    label: "LoRA",
    needs: ["torch", "transformers", "peft", "datasets"],
    note: "Trains a small adapter next to the frozen base weights. It runs on CPU, but slowly. A CUDA or ROCm GPU is much faster.",
  },
  {
    id: "qlora",
    label: "QLoRA",
    needs: ["torch", "transformers", "peft", "datasets", "accelerate", "bitsandbytes"],
    note: "Loads the base model in 4-bit on a CUDA GPU, then trains a LoRA adapter. It needs a CUDA GPU and bitsandbytes.",
  },
];

const CONFIG_BOUNDS = {
  epochs: { min: 1, max: 10, int: true, fallback: 3 },
  learningRate: { min: 0.000001, max: 0.01, fallback: 0.0002 },
  loraRank: { min: 1, max: 128, int: true, fallback: 8 },
  loraAlpha: { min: 1, max: 256, int: true, fallback: 16 },
  loraDropout: { min: 0, max: 0.5, fallback: 0.05 },
  maxSeqLen: { min: 64, max: 4096, int: true, fallback: 512 },
  batchSize: { min: 1, max: 32, int: true, fallback: 1 },
  gradAccum: { min: 1, max: 128, int: true, fallback: 8 },
  saveSteps: { min: 1, max: 10000, int: true, fallback: 25 },
  evalSteps: { min: 1, max: 10000, int: true, fallback: 25 },
  seed: { min: 0, max: 2147483647, int: true, fallback: 42 },
};

const CONFIG_LABELS = {
  epochs: "Epochs",
  learningRate: "Learning rate",
  loraRank: "LoRA rank",
  loraAlpha: "LoRA alpha",
  loraDropout: "LoRA dropout",
  maxSeqLen: "Max sequence length",
  batchSize: "Batch size",
  gradAccum: "Gradient accumulation steps",
  saveSteps: "Save every N steps",
  evalSteps: "Evaluate every N steps",
  seed: "Random seed",
};

/** Validate training settings and fill defaults. Throws an invalid error. */
export function buildTrainingConfig(input = {}) {
  const source = input && typeof input === "object" ? input : {};
  const method = String(source.method ?? "lora").trim().toLowerCase();
  if (!TRAINING_METHODS.some((item) => item.id === method)) {
    throw invalid(`Unknown training method “${method}”. Choose LoRA or QLoRA.`);
  }
  const config = { method };
  for (const [key, rule] of Object.entries(CONFIG_BOUNDS)) {
    const raw = source[key];
    const blank = raw === undefined || raw === null || raw === "" || (typeof raw === "string" && raw.trim() === "");
    // Only real numbers and numeric strings count: Number(true) is 1 and Number([]) is 0.
    const usable = typeof raw === "number" || (typeof raw === "string" && raw.trim() !== "");
    const value = blank ? rule.fallback : usable ? Number(raw) : Number.NaN;
    if (!Number.isFinite(value)) throw invalid(`${CONFIG_LABELS[key]} must be a number.`);
    if (rule.int && !Number.isInteger(value)) throw invalid(`${CONFIG_LABELS[key]} must be a whole number.`);
    if (value < rule.min || value > rule.max) {
      throw invalid(`${CONFIG_LABELS[key]} must be between ${rule.min} and ${rule.max}.`);
    }
    config[key] = value;
  }
  return config;
}

/**
 * Honest feasibility check from the real Python probe and hardware info.
 * It never promises that training will succeed.
 */
export function estimateTrainingFeasibility({ config, hardware, probe } = {}) {
  const cfg = config && typeof config === "object" ? config : { method: "lora" };
  const method = cfg.method === "qlora" ? "qlora" : "lora";
  const notes = [];
  const missing = [];
  if (!probe || typeof probe !== "object") {
    return {
      feasible: false,
      level: "unknown",
      notes: ["Run the Python environment check first. The training tools have not been checked yet."],
      missing: ["Python environment check"],
    };
  }
  const pythonOk = probe.available === true || probe.python?.available === true;
  if (!pythonOk) {
    return {
      feasible: false,
      level: "needs-install",
      notes: [probe.error || probe.message || "Python 3 was not found. Install Python 3.10 or newer, then check again."],
      missing: ["Python 3.10 or newer"],
    };
  }
  const packages = probe.packages && typeof probe.packages === "object" ? probe.packages : {};
  const required = ["torch", "transformers", "peft", "datasets"];
  if (method === "qlora") required.push("accelerate", "bitsandbytes");
  for (const name of required) {
    if (!packages[name]) missing.push(name);
  }
  if (missing.length) {
    notes.push(`Install the missing packages: pip install ${missing.join(" ")}`);
    return { feasible: false, level: "needs-install", notes, missing };
  }
  const cuda = probe.accelerator?.cuda === true;
  if (method === "qlora" && !cuda) {
    return {
      feasible: false,
      level: "too-slow",
      notes: ["QLoRA needs a CUDA GPU. Use LoRA on CPU for a small run, or train on a CUDA machine."],
      missing: ["CUDA GPU"],
    };
  }
  const ramMb = Number(hardware?.totalRamMb);
  if (method === "lora") {
    if (hardware && hardware.ramSource === "browser") {
      notes.push("Total RAM here is a coarse browser estimate. Open the desktop app for a real memory reading before a long training run.");
    } else if (!Number.isFinite(ramMb) || ramMb <= 0) {
      notes.push("Total RAM could not be measured here, so the 8 GB check did not run.");
    }
    if (Number.isFinite(ramMb) && ramMb > 0 && ramMb < 8192) {
      return {
        feasible: false,
        level: "too-slow",
        notes: [`This PC has about ${Math.round(ramMb)} MB RAM. LoRA on CPU below 8 GB is likely to fail or swap heavily.`],
        missing: ["At least 8 GB RAM for CPU LoRA"],
      };
    }
    notes.push("LoRA freezes the base weights and trains a small adapter. CPU training is slow, so keep epochs low for the first run.");
    if (Number.isFinite(ramMb) && ramMb >= 8192 && ramMb < 16384) notes.push("Close other heavy apps before training to free RAM.");
  } else {
    notes.push(`QLoRA trains a 4-bit adapter on the CUDA GPU (${probe.accelerator?.note || "CUDA detected"}).`);
  }
  return { feasible: true, level: "ready", notes, missing: [] };
}

/* ------------------------------ adapter registry ------------------------------ */

function storage() {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch { /* private mode */ }
  return null;
}

function blankRegistry() {
  return { version: 1, activeId: null, adapters: [] };
}

function loadRegistry() {
  const store = storage();
  if (!store) return blankRegistry();
  try {
    const parsed = JSON.parse(store.getItem(ADAPTER_KEY) || "null");
    if (!parsed || !Array.isArray(parsed.adapters)) return blankRegistry();
    return {
      version: 1,
      activeId: typeof parsed.activeId === "string" ? parsed.activeId : null,
      adapters: parsed.adapters.filter((item) => item && typeof item.id === "string" && typeof item.name === "string"),
    };
  } catch {
    return blankRegistry();
  }
}

function saveRegistry(data) {
  const store = storage();
  if (store) {
    try { store.setItem(ADAPTER_KEY, JSON.stringify(data)); } catch { /* quota */ }
  }
  return data;
}

function adapterId() {
  return `adapter-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Adapter records are metadata only. The base model is never changed. */
export function listAdapters() {
  const data = loadRegistry();
  return data.adapters.map((item) => ({ ...item, active: item.id === data.activeId }));
}

export function activeAdapter() {
  const data = loadRegistry();
  return data.adapters.find((item) => item.id === data.activeId) || null;
}

export function registerAdapter({ name, baseModel, path = "", metrics = null, config = null, notes = "" } = {}) {
  const cleanName = cleanText(name).slice(0, 120);
  const cleanBase = cleanText(baseModel).slice(0, 200);
  if (!cleanName) throw invalid("Give the adapter a name.");
  if (!cleanBase) throw invalid("Name the base model the adapter was trained from.");
  const data = loadRegistry();
  const record = {
    id: adapterId(),
    name: cleanName,
    baseModel: cleanBase,
    path: String(path || "").trim().slice(0, 500),
    metrics: metrics && typeof metrics === "object" ? metrics : null,
    config: config && typeof config === "object" ? config : null,
    notes: String(notes || "").trim().slice(0, 500),
    createdAt: new Date().toISOString(),
  };
  data.adapters.unshift(record);
  if (data.adapters.length > MAX_ADAPTERS) data.adapters = data.adapters.slice(0, MAX_ADAPTERS);
  saveRegistry(data);
  return { ...record, active: false };
}

export function activateAdapter(id) {
  const data = loadRegistry();
  const entry = data.adapters.find((item) => item.id === id);
  if (!entry) throw invalid("That adapter no longer exists.");
  data.activeId = entry.id;
  saveRegistry(data);
  return { ...entry, active: true };
}

/** Return to the untouched base model. */
export function rollbackAdapter() {
  const data = loadRegistry();
  data.activeId = null;
  saveRegistry(data);
  return true;
}

export function removeAdapter(id) {
  const data = loadRegistry();
  const before = data.adapters.length;
  data.adapters = data.adapters.filter((item) => item.id !== id);
  if (data.adapters.length === before) return false;
  if (data.activeId === id) data.activeId = null;
  saveRegistry(data);
  return true;
}

/* ------------------------------ job bridge (Rust) ------------------------------ */

const JOB_ID = /^[a-z0-9-]{4,40}$/;

/** Ask the desktop shell for the real Python/package state. Never throws. */
export async function probeTraining(invokeFn = desktopInvoke) {
  const fallback = {
    available: false,
    python: { available: false, command: "", version: "" },
    packages: {},
    accelerator: {},
    ready: false,
    message: "",
    error: "",
  };
  try {
    const result = await invokeFn("refine_train_probe");
    if (!result || typeof result !== "object") return { ...fallback, error: "The environment check returned no data." };
    const python = result.python && typeof result.python === "object"
      ? result.python
      : { available: false, command: "", version: "" };
    const available = result.python ? python.available === true : result.available === true;
    return {
      available,
      python,
      packages: result.packages && typeof result.packages === "object" ? result.packages : {},
      accelerator: result.accelerator && typeof result.accelerator === "object" ? result.accelerator : {},
      ready: result.ready === true,
      message: typeof result.message === "string" ? result.message : "",
      error: available ? "" : (result.message || "Python was not found."),
    };
  } catch (error) {
    return { ...fallback, error: error?.message || "The environment check is not available." };
  }
}

export function newJobId() {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let tail = "";
  for (let i = 0; i < 4; i += 1) tail += chars[Math.floor(Math.random() * chars.length)];
  return `train-${Date.now().toString(36)}-${tail}`;
}

function resolveSplit({ dataset, split }) {
  if (split && typeof split === "object" && Array.isArray(split.train)) return split;
  if (Array.isArray(dataset)) {
    const clean = filterQuality(dataset).kept;
    return splitDataset(clean);
  }
  if (typeof dataset === "string" && dataset.trim()) {
    const parsed = parseDataset(dataset);
    const clean = filterQuality(dedupeExamples(parsed.examples.filter((item) => validateExample(item).ok)).kept).kept;
    return splitDataset(clean);
  }
  return null;
}

/** Start a real LoRA/QLoRA job through the Rust shell. */
export async function startTraining({ invokeFn = desktopInvoke, jobId, baseModel, config, dataset, split } = {}) {
  if (!JOB_ID.test(String(jobId || ""))) throw invalid("The job id is not valid.");
  const cleanBase = cleanText(baseModel).slice(0, 300);
  if (!cleanBase) throw invalid("Enter the base model name or path.");
  const normalisedConfig = buildTrainingConfig(config);
  const resolved = resolveSplit({ dataset, split });
  if (!resolved) throw invalid("Add a dataset before training.");
  if (!resolved.train.length) throw invalid("The training split is empty. Add more examples or change the split.");
  const trainJsonl = toJsonl(resolved.train);
  const valJsonl = toJsonl(resolved.val || []);
  if (trainJsonl.length > 20 * 1024 * 1024) throw invalid("The training split is larger than 20 MB. Trim the dataset.");
  const payload = {
    jobId,
    baseModel: cleanBase,
    config: normalisedConfig,
    trainJsonl,
    valJsonl,
  };
  const result = await invokeFn("refine_train_start", payload);
  return {
    jobId: result?.jobId || jobId,
    started: result?.started !== false,
    dir: result?.dir || "",
  };
}

function normaliseStatusArgs(invokeFn, jobId) {
  if (typeof invokeFn === "string" && jobId === undefined) return [desktopInvoke, invokeFn];
  return [invokeFn || desktopInvoke, jobId];
}

export async function trainingStatus(invokeFn, jobId) {
  const [call, id] = normaliseStatusArgs(invokeFn, jobId);
  if (!JOB_ID.test(String(id || ""))) throw invalid("The job id is not valid.");
  return call("refine_train_status", { jobId: id });
}

export async function stopTraining(invokeFn, jobId) {
  const [call, id] = normaliseStatusArgs(invokeFn, jobId);
  if (!JOB_ID.test(String(id || ""))) throw invalid("The job id is not valid.");
  return call("refine_train_stop", { jobId: id });
}

const STATE_LABELS = {
  queued: "Queued",
  running: "Running",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Stopped",
};

/** One honest human line for a job status from the Rust shell. */
export function formatJobStatus(status) {
  if (!status || typeof status !== "object") return "No status yet.";
  const state = STATE_LABELS[status.state] || String(status.state || "Unknown");
  const bits = [state];
  const step = Number(status.step);
  const totalSteps = Number(status.totalSteps);
  if (Number.isFinite(step) && step > 0) {
    bits.push(Number.isFinite(totalSteps) && totalSteps > 0 ? `step ${step}/${totalSteps}` : `step ${step}`);
  }
  const percent = Number(status.percent);
  if (Number.isFinite(percent) && percent >= 0) bits.push(`${Math.round(Math.min(100, percent))}%`);
  const loss = Number(status.loss);
  if (status.loss !== null && status.loss !== undefined && Number.isFinite(loss)) bits.push(`loss ${loss.toFixed(3)}`);
  const evalLoss = Number(status.evalLoss);
  if (status.evalLoss !== null && status.evalLoss !== undefined && Number.isFinite(evalLoss)) bits.push(`val loss ${evalLoss.toFixed(3)}`);
  const line = bits.join(" · ");
  return status.message ? `${line} — ${status.message}` : line;
}
