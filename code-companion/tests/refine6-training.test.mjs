import test from "node:test";
import assert from "node:assert/strict";
import {
  DATASET_FORMATS,
  STARTER_DATASET,
  parseDataset,
  validateExample,
  inspectDataset,
  dedupeExamples,
  filterQuality,
  splitDataset,
  toJsonl,
  exportSplit,
  TRAINING_METHODS,
  buildTrainingConfig,
  estimateTrainingFeasibility,
  listAdapters,
  activeAdapter,
  registerAdapter,
  activateAdapter,
  rollbackAdapter,
  removeAdapter,
  probeTraining,
  newJobId,
  startTraining,
  trainingStatus,
  stopTraining,
  formatJobStatus,
} from "../js/refine6/training.js";

const store = new Map();
globalThis.localStorage = {
  get length() { return store.size; },
  key(index) { return [...store.keys()][index] ?? null; },
  getItem(key) { return store.has(key) ? store.get(key) : null; },
  setItem(key, value) { store.set(String(key), String(value)); },
  removeItem(key) { store.delete(key); },
  clear() { store.clear(); },
};

const makeExample = (user, assistant, system = "") => ({
  messages: [
    ...(system ? [{ role: "system", content: system }] : []),
    { role: "user", content: user },
    { role: "assistant", content: assistant },
  ],
});

test("starter dataset is valid chat JSONL with six reviewed examples", () => {
  assert.deepEqual(DATASET_FORMATS, ["chat-jsonl", "instruction-json", "instruction-jsonl"]);
  const parsed = parseDataset(STARTER_DATASET);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.examples.length, 6);
  for (const example of parsed.examples) {
    const check = validateExample(example);
    assert.equal(check.ok, true, check.errors.join("; "));
  }
  const info = inspectDataset(parsed.examples);
  assert.equal(info.valid, 6);
  assert.equal(info.invalid, 0);
  assert.equal(info.duplicates, 0);
  assert.ok(info.roles.system > 0 && info.roles.user === 6 && info.roles.assistant === 6);
  assert.equal(TRAINING_METHODS.length, 2);
  assert.equal(TRAINING_METHODS[0].id, "lora");
  assert.equal(TRAINING_METHODS[1].id, "qlora");
});

test("parseDataset reads chat JSONL, JSON arrays, instruction JSON and reports bad lines", () => {
  const jsonl = [
    JSON.stringify(makeExample("What is a list?", "A list is an ordered collection you can change.")),
    "",
    "{not json}",
    JSON.stringify({ messages: [{ role: "user", content: "hi" }] }),
    JSON.stringify(makeExample("What is a loop?", "A loop repeats a block of code until a condition stops it.")),
  ].join("\n");
  const parsed = parseDataset(jsonl);
  assert.equal(parsed.examples.length, 3);
  assert.equal(parsed.errors.length, 1);
  assert.equal(parsed.errors[0].line, 3);
  assert.equal(validateExample(parsed.examples[1]).ok, false, "missing assistant is caught later by validation");

  const array = JSON.stringify([makeExample("Q one?", "Answer one is here."), makeExample("Q two?", "Answer two is here.")]);
  assert.equal(parseDataset(array).examples.length, 2);
  assert.equal(parseDataset(array, "instruction-json").examples.length, 2);

  const instructionJson = JSON.stringify([
    { instruction: "Add two numbers.", input: "2 and 3", output: "5" },
    { prompt: "Say hello.", response: "Hello." },
  ]);
  const converted = parseDataset(instructionJson, "instruction-json");
  assert.equal(converted.examples.length, 2);
  assert.equal(converted.examples[0].messages[0].content, "Add two numbers.\n\n2 and 3");
  assert.equal(converted.examples[0].messages[1].content, "5");
  assert.equal(converted.examples[1].messages[0].content, "Say hello.");

  const instructionLines = [
    JSON.stringify({ instruction: "Name the capital of France.", output: "Paris." }),
    JSON.stringify({ instruction: "Name the capital of Spain.", output: "Madrid." }),
  ].join("\n");
  const lines = parseDataset(instructionLines, "instruction-jsonl");
  assert.equal(lines.examples.length, 2);
  assert.equal(lines.errors.length, 0);

  // A top-level JSON array is accepted even when chat JSONL is selected.
  const chatArray = parseDataset(JSON.stringify([makeExample("Q one?", "Answer one is here."), makeExample("Q two?", "Answer two is here.")]), "chat-jsonl");
  assert.equal(chatArray.examples.length, 2);
  assert.equal(chatArray.errors.length, 0);
  const prettyArray = parseDataset(JSON.stringify([makeExample("Q one?", "Answer one is here.")], null, 2), "chat-jsonl");
  assert.equal(prettyArray.examples.length, 1);
  assert.equal(prettyArray.errors.length, 0);
  assert.ok(parseDataset("[\n{not json}\n]", "chat-jsonl").errors.length >= 1, "a broken array still reports errors");

  assert.deepEqual(parseDataset("   "), { examples: [], errors: [] });
  assert.equal(parseDataset("{}").errors.length, 1);
  assert.equal(parseDataset("[1, 2]").errors.length, 2);
  assert.equal(parseDataset("x", "unknown").errors.length, 1);
});

test("validateExample checks roles, content, endpoints and size", () => {
  assert.equal(validateExample(null).ok, false);
  assert.equal(validateExample({ messages: [] }).ok, false);
  assert.equal(validateExample({ messages: [{ role: "user", content: "hi" }] }).ok, false);
  assert.equal(validateExample(makeExample("hi", "hello")).ok, true);
  assert.match(validateExample({ messages: [{ role: "user", content: "hi" }, { role: "tool", content: "x" }, { role: "assistant", content: "ok" }] }).errors[0], /unknown role/);
  assert.match(validateExample({ messages: [{ role: "user", content: "   " }, { role: "assistant", content: "ok" }] }).errors.join(" "), /empty content/);
  const long = makeExample("q".repeat(100), "a".repeat(20000));
  assert.match(validateExample(long).errors.join(" "), /limit is 20000/);
});

test("dedupeExamples normalises text and inspect counts duplicates", () => {
  const a = makeExample("What is a list?", "A list stores items.");
  const b = makeExample("  what is   a list? ", "a list stores items.");
  const c = makeExample("What is a tuple?", "A tuple cannot change.");
  const deduped = dedupeExamples([a, b, c]);
  assert.equal(deduped.kept.length, 2);
  assert.equal(deduped.removed.length, 1);
  assert.deepEqual(deduped.removed[0], { index: 1, duplicateOf: 0 });
  assert.equal(inspectDataset([a, b, c]).duplicates, 1);
});

test("filterQuality drops invalid, short and long examples with reasons", () => {
  const good = makeExample("Explain how a Python for loop works.", "A for loop repeats a block once for each item in a sequence.");
  const short = makeExample("Hi", "Hello");
  const bad = { messages: [{ role: "user", content: "Only a user message here." }] };
  const long = makeExample("Question", "x".repeat(13000));
  const { kept, dropped } = filterQuality([good, short, bad, long]);
  assert.equal(kept.length, 1);
  assert.equal(dropped.length, 3);
  assert.match(dropped[0].reason, /Too short/);
  assert.match(dropped[1].reason, /assistant message/);
  assert.match(dropped[2].reason, /Too long/);
  assert.deepEqual(dropped.map((item) => item.index), [1, 2, 3]);
});

test("splitDataset is deterministic, disjoint and keeps a validation sample", () => {
  const examples = Array.from({ length: 20 }, (_, index) => makeExample(`Question number ${index} about Python?`, `This is answer number ${index} with enough words.`));
  const first = splitDataset(examples, { seed: 42 });
  const second = splitDataset(examples, { seed: 42 });
  assert.deepEqual(first, second);
  assert.equal(first.train.length + first.val.length + first.test.length, 20);
  assert.equal(first.val.length, 2);
  assert.equal(first.test.length, 2);
  const all = [...first.train, ...first.val, ...first.test].map((item) => item.messages[0].content);
  assert.equal(new Set(all).size, 20, "no example appears in two splits");
  assert.deepEqual(splitDataset(examples, { seed: 7 }).train, splitDataset(examples, { seed: 7 }).train);
  assert.notDeepEqual(splitDataset(examples, { seed: 7 }).train.map((x) => x.messages[0].content), first.train.map((x) => x.messages[0].content));
  const small = splitDataset(examples.slice(0, 5));
  assert.equal(small.train.length, 4);
  assert.equal(small.val.length, 1);
  assert.equal(small.test.length, 0);
  assert.deepEqual(splitDataset([]), { train: [], val: [], test: [] });
  assert.equal(splitDataset(examples.slice(0, 1)).train.length, 1);
  assert.throws(() => splitDataset(examples, { train: 0, val: 0, test: 0 }), (error) => error.code === "invalid");
  assert.equal(splitDataset(examples, { train: 1, val: 0, test: 0 }).train.length, 20);
});

test("exportSplit round-trips through parseDataset", () => {
  const examples = Array.from({ length: 10 }, (_, index) => makeExample(`Question ${index} about loops?`, `Answer ${index} explains the loop clearly.`));
  const split = splitDataset(examples, { seed: 3 });
  const exported = exportSplit(split);
  assert.deepEqual(exported.counts, { train: 8, val: 1, test: 1 });
  const reparsed = parseDataset(exported.trainJsonl);
  assert.equal(reparsed.errors.length, 0);
  assert.equal(reparsed.examples.length, 8);
  assert.equal(exported.valJsonl.trim().split("\n").length, 1);
  assert.equal(toJsonl([]), "");
});

test("buildTrainingConfig fills defaults and rejects bad values", () => {
  const defaults = buildTrainingConfig();
  assert.deepEqual(defaults, {
    method: "lora",
    epochs: 3,
    learningRate: 0.0002,
    loraRank: 8,
    loraAlpha: 16,
    loraDropout: 0.05,
    maxSeqLen: 512,
    batchSize: 1,
    gradAccum: 8,
    saveSteps: 25,
    evalSteps: 25,
    seed: 42,
  });
  const qlora = buildTrainingConfig({ method: "QLoRA", epochs: "2", loraRank: 16, loraAlpha: 32 });
  assert.equal(qlora.method, "qlora");
  assert.equal(qlora.epochs, 2);
  assert.equal(qlora.loraRank, 16);
  for (const input of [{ method: "full" }, { epochs: 0 }, { epochs: 2.5 }, { learningRate: 1 }, { loraRank: 500 }, { loraDropout: 0.9 }, { maxSeqLen: 32 }, { batchSize: 0 }, { seed: -1 }, { epochs: "many" }]) {
    assert.throws(() => buildTrainingConfig(input), (error) => error.code === "invalid", JSON.stringify(input));
  }
  const blank = buildTrainingConfig({ epochs: "   ", loraRank: null });
  assert.equal(blank.epochs, 3, "a blank field falls back to its default");
  assert.equal(blank.loraRank, 8);
  for (const input of [{ epochs: true }, { loraDropout: [] }, { loraRank: {} }, { batchSize: [2] }]) {
    assert.throws(() => buildTrainingConfig(input), (error) => error.code === "invalid" && /must be a number/.test(error.message), JSON.stringify(input));
  }
});

test("estimateTrainingFeasibility is honest about missing tools, CUDA and RAM", () => {
  assert.equal(estimateTrainingFeasibility({}).level, "unknown");
  const noPython = estimateTrainingFeasibility({ probe: { available: false, error: "Python was not found." } });
  assert.equal(noPython.feasible, false);
  assert.equal(noPython.level, "needs-install");
  assert.match(noPython.notes[0], /Python was not found/);

  const missing = estimateTrainingFeasibility({
    probe: { available: true, python: { available: true }, packages: { torch: "2.1", transformers: "4.40" }, accelerator: {} },
  });
  assert.equal(missing.level, "needs-install");
  assert.deepEqual(missing.missing, ["peft", "datasets"]);
  assert.match(missing.notes[0], /pip install peft datasets/);

  const full = { available: true, python: { available: true }, packages: { torch: "2.1", transformers: "4.40", peft: "0.10", datasets: "2.18" }, accelerator: { cuda: false, note: "CPU only" } };
  const cpuLora = estimateTrainingFeasibility({ config: { method: "lora" }, probe: full, hardware: { totalRamMb: 16384 } });
  assert.equal(cpuLora.feasible, true);
  assert.equal(cpuLora.level, "ready");
  assert.match(cpuLora.notes.join(" "), /CPU training is slow/);

  const lowRam = estimateTrainingFeasibility({ config: { method: "lora" }, probe: full, hardware: { totalRamMb: 4096 } });
  assert.equal(lowRam.feasible, false);
  assert.equal(lowRam.level, "too-slow");

  const qloraNoCuda = estimateTrainingFeasibility({
    config: { method: "qlora" },
    probe: { ...full, packages: { ...full.packages, accelerate: "0.30", bitsandbytes: "0.43" } },
    hardware: { totalRamMb: 16384 },
  });
  assert.equal(qloraNoCuda.feasible, false);
  assert.equal(qloraNoCuda.level, "too-slow");
  assert.deepEqual(qloraNoCuda.missing, ["CUDA GPU"]);

  const qloraCuda = estimateTrainingFeasibility({
    config: { method: "qlora" },
    probe: { ...full, packages: { ...full.packages, accelerate: "0.30", bitsandbytes: "0.43" }, accelerator: { cuda: true, note: "NVIDIA RTX" } },
    hardware: { totalRamMb: 16384 },
  });
  assert.equal(qloraCuda.feasible, true);
  assert.equal(qloraCuda.level, "ready");
});

test("adapter registry stores metadata, activates, rolls back and removes", () => {
  store.clear();
  assert.deepEqual(listAdapters(), []);
  assert.equal(activeAdapter(), null);
  assert.throws(() => registerAdapter({ name: "", baseModel: "meta-llama/Llama-3.2-3B" }), (error) => error.code === "invalid");
  assert.throws(() => registerAdapter({ name: "Study style", baseModel: "" }), (error) => error.code === "invalid");
  const first = registerAdapter({ name: "Study style", baseModel: "meta-llama/Llama-3.2-3B", path: "C:/jobs/train-1/adapter", metrics: { trainLoss: 1.2 }, config: { method: "lora" } });
  const second = registerAdapter({ name: "Code style", baseModel: "meta-llama/Llama-3.2-3B" });
  assert.equal(listAdapters().length, 2);
  assert.equal(listAdapters()[0].id, second.id, "newest first");
  const active = activateAdapter(first.id);
  assert.equal(active.active, true);
  assert.equal(activeAdapter().id, first.id);
  assert.equal(rollbackAdapter(), true);
  assert.equal(activeAdapter(), null);
  assert.equal(removeAdapter(first.id), true);
  assert.equal(removeAdapter("missing"), false);
  activateAdapter(second.id);
  removeAdapter(second.id);
  assert.equal(activeAdapter(), null, "removing the active adapter returns to the base model");
  assert.equal(listAdapters().length, 0);
  assert.throws(() => activateAdapter("missing"), (error) => error.code === "invalid");
  assert.match(store.get("python-studio.refine6.adapters.v1"), /"activeId":null/);
});

test("probeTraining returns real data and fails honestly in a browser", async () => {
  const ok = await probeTraining(async (command) => {
    assert.equal(command, "refine_train_probe");
    return { python: { available: true, command: "python", version: "3.12.10" }, packages: { torch: null, peft: null }, accelerator: { cuda: false, note: "CPU only" }, ready: false, message: "Missing packages." };
  });
  assert.equal(ok.available, true);
  assert.equal(ok.python.version, "3.12.10");
  assert.equal(ok.ready, false);
  assert.equal(ok.error, "");
  const browser = await probeTraining(async () => { throw { code: "NO_DESKTOP", message: "This needs the Code Companion desktop app." }; });
  assert.equal(browser.available, false);
  assert.equal(browser.ready, false);
  assert.match(browser.error, /desktop app/);
  assert.deepEqual(browser.packages, {});
});

test("startTraining validates input and sends the exact Rust payload", async () => {
  const calls = [];
  const fakeInvoke = async (command, payload) => {
    calls.push({ command, payload });
    if (command === "refine_train_start") return { jobId: payload.jobId, started: true, dir: "C:/jobs" };
    if (command === "refine_train_status") return { jobId: payload.jobId, state: "running", step: 2, totalSteps: 10, percent: 20, loss: 1.23 };
    if (command === "refine_train_stop") return { requested: true };
    throw new Error(`unexpected ${command}`);
  };
  const jobId = newJobId();
  assert.match(jobId, /^train-[a-z0-9]+-[a-z0-9]{4}$/);
  assert.match(jobId, /^[a-z0-9-]{4,40}$/);

  const examples = parseDataset(STARTER_DATASET).examples;
  const split = splitDataset(examples, { seed: 9 });
  const out = await startTraining({ invokeFn: fakeInvoke, jobId, baseModel: "meta-llama/Llama-3.2-1B", config: { epochs: 1 }, split });
  assert.equal(out.started, true);
  assert.equal(out.jobId, jobId);
  const started = calls.find((call) => call.command === "refine_train_start");
  assert.equal(started.payload.baseModel, "meta-llama/Llama-3.2-1B");
  assert.equal(started.payload.config.method, "lora");
  assert.equal(started.payload.config.epochs, 1);
  assert.equal(started.payload.trainJsonl.split("\n").length, split.train.length);
  assert.equal(started.payload.valJsonl.split("\n").length, split.val.length);
  assert.equal(JSON.parse(started.payload.trainJsonl.split("\n")[0]).messages[0].role, "system");

  // A raw dataset string also works and goes through quality filtering.
  const raw = await startTraining({ invokeFn: fakeInvoke, jobId, baseModel: "base", config: {}, dataset: STARTER_DATASET });
  assert.equal(raw.started, true);
  assert.ok(calls.filter((call) => call.command === "refine_train_start").at(-1).payload.trainJsonl.length > 0);

  await assert.rejects(() => startTraining({ invokeFn: fakeInvoke, jobId: "BAD ID", baseModel: "base", split }), (error) => error.code === "invalid");
  await assert.rejects(() => startTraining({ invokeFn: fakeInvoke, jobId, baseModel: "", split }), (error) => error.code === "invalid");
  await assert.rejects(() => startTraining({ invokeFn: fakeInvoke, jobId, baseModel: "base", config: { epochs: 99 }, split }), (error) => error.code === "invalid");
  await assert.rejects(() => startTraining({ invokeFn: fakeInvoke, jobId, baseModel: "base" }), (error) => error.code === "invalid");
  await assert.rejects(() => startTraining({ invokeFn: fakeInvoke, jobId, baseModel: "base", split: { train: [], val: [] } }), (error) => error.code === "invalid");
  await assert.rejects(() => startTraining({ invokeFn: fakeInvoke, jobId, baseModel: "base", dataset: "not a dataset" }), (error) => error.code === "invalid");

  const status = await trainingStatus(fakeInvoke, jobId);
  assert.equal(status.state, "running");
  const stop = await stopTraining(fakeInvoke, jobId);
  assert.deepEqual(stop, { requested: true });
  await assert.rejects(() => trainingStatus(fakeInvoke, "x"), (error) => error.code === "invalid");
});

test("formatJobStatus shows only real values", () => {
  assert.equal(formatJobStatus(null), "No status yet.");
  assert.equal(formatJobStatus({ state: "queued" }), "Queued");
  assert.equal(formatJobStatus({ state: "running", step: 5, totalSteps: 20, percent: 25, loss: 1.23456 }), "Running · step 5/20 · 25% · loss 1.235");
  assert.equal(formatJobStatus({ state: "completed", step: 20, totalSteps: 20, percent: 100, loss: 0.5, evalLoss: 0.62 }), "Completed · step 20/20 · 100% · loss 0.500 · val loss 0.620");
  assert.equal(formatJobStatus({ state: "failed", message: "Missing Python packages." }), "Failed — Missing Python packages.");
  assert.equal(formatJobStatus({ state: "cancelled" }), "Stopped");
});

test("training feasibility notes when RAM is only a browser estimate or unknown", () => {
  const fullProbe = { available: true, python: { available: true }, packages: { torch: "2.1", transformers: "4.40", peft: "0.10", datasets: "2.18" }, accelerator: { cuda: false, note: "CPU only" } };
  const estimate = estimateTrainingFeasibility({ config: { method: "lora" }, probe: fullProbe, hardware: { totalRamMb: 16384, ramSource: "browser" } });
  assert.equal(estimate.feasible, true);
  assert.match(estimate.notes.join(" "), /browser estimate/i);
  const unknown = estimateTrainingFeasibility({ config: { method: "lora" }, probe: fullProbe, hardware: {} });
  assert.equal(unknown.feasible, true);
  assert.match(unknown.notes.join(" "), /could not be measured/i);
});
