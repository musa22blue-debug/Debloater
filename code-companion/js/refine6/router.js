// Refine AI 6 — task classification and model routing.
// Deterministic rules. No model output, no invented metadata. Scores use real
// capability flags, real model sizes and measured results when they exist.

export const TASK_LABELS = {
  general: "General",
  reasoning: "Reasoning",
  code: "Code",
  math: "Maths",
  document: "Document",
  summarise: "Summary",
  research: "Research",
  quick: "Quick answer",
};

const STABLE_QUESTION = /^(?:what(?:'s| is| are| was| were)|define|explain|who (?:is|was)|where is|which planet|how many (?:legs|days|planets|continents)|meaning of)\b/i;
const RESEARCH_WORDS = /\b(research|look up|lookup|find (?:sources|information|articles|references|papers)|(?:find|get|give|list|show|check|with|from|credible|reliable|good|your|its|their|any)\s+(?:me\s+)?(?:the\s+)?sources?|sources?\s+(?:for|on|about)|citations?|cite|fact[- ]check|verify (?:this|that|the) claim|latest|recent|news|current events?)\b/i;
const MATH_WORDS = /\b(calculate|compute|solve|equation|integral|derivative|percentage|percent|average|mean|median|sum of|product of|probability|geometry|algebra|arithmetic|area of|volume of|circumference|factor(?:ise|ize)?|simplify)\b|\d+\s*[+\-*/^%]\s*\d+/i;
const CODE_WORDS = /\b(code|program|function|def|class|method|debug|bug|error|traceback|exception|syntax|refactor|unit test|test case|algorithm|implement|python|javascript|typescript|gdscript|godot|sql|regex|api|html|css|json)\b|```/i;
const REASONING_WORDS = /\b(why|prove|logic|deduce|infer|reasoning|step[- ]by[- ]step|analyse|analyze|evaluate|trade-?offs?|compare|contrast|advantages?|disadvantages?|should i|best .* for|what happens if|contradiction)\b/i;
const SUMMARY_WORDS = /\b(summar(?:y|ise|ize)|tl;?dr|shorten|condense|key points|main points|outline)\b/i;
const TOOL_WORDS = /\b(calculate|compute|convert|json|csv|table|data|time|date|days between|search|look up|lookup|fetch|download|read (?:the |this )?file|database|weather|price|stock)\b/i;

// Everyday chat that happens to contain a time word ("How are you today?",
// "What should I cook today?", "I am tired right now"). These are not requests
// for current facts and must not start a web search.
const SMALL_TALK = [
  /^(?:hi|hey|hello|yo|hiya|howdy|good\s+(?:morning|afternoon|evening|night))(?:\s+(?:there|everyone|all|friend|mate))?[\s!,.?~]*$/i,
  /\bhow are you(?: doing)?\b/i,
  /\bhow(?:'s| is) it going\b/i,
  /\bwhat are you (?:doing|up to|working on|thinking about|planning)\b/i,
  /\bwhat should i (?:cook|eat|watch|play|read|do|wear|study|learn|practice|draw|make)\b/i,
  /\bi(?:'m| am| feel)\b[^?.!]*\b(?:today|tonight|right now|currently)\b/i,
  /\bhow do i feel\b/i,
  /\bwhat(?:'s| is) up\b/i,
];

/**
 * Decide whether a question needs current information from the web.
 * Stable definitions, maths, course questions and pre-2024 history stay offline.
 */
export function needsWebResearch(prompt) {
  const text = String(prompt || "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!text) return false;
  if (SMALL_TALK.some((pattern) => pattern.test(text))) return false;
  // Price puzzles and maths word problems ("A bat and a ball cost 1.10 in total …
  // how much does the ball cost in cents?") are arithmetic, not price lookups.
  // They stay offline unless the message also asks for current facts.
  const PRICE_PUZZLE = /\b(?:in total|altogether|more than|less than|each|per\s+\w+|cents?|discount(?:ed)?|sale price|change from)\b/i;
  if (PRICE_PUZZLE.test(text) && /\d/.test(text) && /\bhow much\b/.test(text)
    && !/\b(latest|newest|news|weather|release[sd]?|version|changelog|what'?s new|whats new|stock|share price|exchange rate|who won|right now|currently|current|price of|pricing|cost of|costs? each|msrp|buy|store|amazon)\b/i.test(text)
    && !/\b20[2-9]\d\b/.test(text)) {
    return false;
  }
  const current = /\b(latest|newest|currently|today|tonight|right now|this (?:week|month|year)|as of now|just released|recently|recent news|in the news|weather|who won|exchange rate|stock price|share price)\b/.test(text);
  const explicitCurrent = /\b(latest|newest|current version|right now|today|this year|as of|current documentation|current docs|current price|current release)\b/.test(text);
  const fresh = /\b(release date|released?|versions?|updates?|updated|changelog|what'?s new|whats new|prices?|pricing|costs?|roadmap|end of life|eol|deprecated|support status|available now|out yet|out now)\b/.test(text);
  const timeQuestion = /\b(when (?:is|will|does|did) .{1,60}(?:release|come out|launch)|how much (?:does|do|is) .{1,60}(?:cost|price)|what is the (?:price|cost|version) of|which version|supported versions?)\b/.test(text);
  const yearMatch = text.match(/\b(20[2-9]\d)\b/);
  const recentYear = yearMatch ? Number(yearMatch[1]) >= 2024 : false;
  const strongFresh = /\b(release date|what'?s new|whats new|changelog|price of|pricing|how much (?:does|is|do) .{1,40}(?:cost|price)|latest version|newest version|current version|end of life|eol)\b/.test(text);
  const stableStart = STABLE_QUESTION.test(text);
  const mathOnly = /^[\s\d+\-*/^%().,]+$/.test(text) || /^(?:what is|what's|calculate|solve)\s+[\d\s+\-*/^%().]+$/.test(text);
  if (mathOnly) return false;
  if (!current && !explicitCurrent && !timeQuestion && !recentYear && !strongFresh) {
    // "What is X?" and "Explain X" with no freshness cue are stable knowledge.
    return false;
  }
  if (stableStart && !strongFresh && !timeQuestion && !recentYear && /\b(what is|define|explain) (?:a |an |the )?[a-z0-9 +-]{1,40}\?*$/.test(text) && !explicitCurrent) {
    // "What is the current version" is handled above; "What is a variable?" is stable.
    return false;
  }
  if (current || explicitCurrent || timeQuestion || strongFresh) return true;
  if (fresh && (recentYear || explicitCurrent)) return true;
  if (recentYear && /\b(news|released?|updates?|versions?|prices?|costs?|support|changelog|docs|documentation)\b/.test(text)) return true;
  return false;
}

/** Classify the task, its size and the capability hints it needs. */
export function classifyTask(prompt, { hasImage = false, hasDocuments = false, code = "" } = {}) {
  const text = String(prompt || "").trim();
  const lower = text.toLowerCase();
  const codeText = String(code || "");
  const codeLines = codeText.split(/\r?\n/).filter((line) => line.trim()).length;
  const reasons = [];
  let task = "general";

  if (hasDocuments && SUMMARY_WORDS.test(lower)) {
    task = "summarise";
    reasons.push("asks for a summary of supplied documents");
  } else if (hasDocuments || hasImage) {
    task = "document";
    reasons.push(hasImage ? "includes an image" : "includes documents");
  } else if (SUMMARY_WORDS.test(lower)) {
    task = "summarise";
    reasons.push("asks for a summary");
  } else if (RESEARCH_WORDS.test(lower)) {
    task = "research";
    reasons.push("asks for research or sources");
  } else if (MATH_WORDS.test(lower) && !/\b(function|class|def|code|script)\b/i.test(lower)) {
    task = "math";
    reasons.push("asks for a calculation");
  } else if (CODE_WORDS.test(lower) || codeLines > 0) {
    task = "code";
    reasons.push(codeLines > 0 ? "includes code" : "mentions code");
  } else if (REASONING_WORDS.test(lower)) {
    task = "reasoning";
    reasons.push("asks for analysis or reasoning");
  } else if (text.length > 0 && text.length <= 60 && STABLE_QUESTION.test(lower)) {
    task = "quick";
    reasons.push("short direct question");
  }

  const hasImageFlag = hasImage === true;
  if (hasImageFlag) reasons.push("vision is needed");

  let complexity = "low";
  const bigCode = codeLines > 24;
  const longText = text.length > 420;
  const manyParts = (text.match(/\?/g) || []).length > 1 || /\band\b.{10,}\band\b/i.test(text);
  const hardWords = /\b(architecture|refactor|optimi[sz]e|prove|essay|report|in depth|multi[- ]step|comprehensive|from scratch|design a)\b/i.test(lower);
  if (longText || bigCode || hardWords || (manyParts && text.length > 180)) {
    complexity = "high";
    reasons.push(bigCode ? "long code block" : longText ? "long prompt" : hardWords ? "asks for deep work" : "several linked parts");
  } else if (text.length > 140 || codeLines > 8 || task === "research" || (task === "math" && /\b(step|explain|show (?:your )?work)\b/i.test(lower))) {
    complexity = "medium";
    reasons.push(codeLines > 8 ? "several lines of code" : "moderate length");
  }

  const needsWeb = needsWebResearch(text);
  const needsTools = task === "math"
    || task === "research"
    || /\b(json|csv|calculator|convert|current (?:time|date)|days between|fetch|download|read (?:the |this )?file|search the web|look up)\b/i.test(lower)
    || (TOOL_WORDS.test(lower) && /\b(compute|calculate|exact|precise|convert|search|fetch)\b/i.test(lower));
  if (needsWeb) reasons.push("asks for current information");
  if (needsTools) reasons.push("a tool can help");

  return { task, complexity, needsTools, needsWeb, reasons, hasImage: hasImageFlag, hasDocuments: hasDocuments === true };
}

/** Usable model memory after Windows and the app keep a reserve. */
export function usableRamMb(totalRamMb, { reservedMb = 3072 } = {}) {
  const total = Number(totalRamMb);
  if (!Number.isFinite(total) || total <= 0) return null;
  const reserve = Number.isFinite(Number(reservedMb)) && Number(reservedMb) >= 0 ? Number(reservedMb) : 3072;
  return Math.max(0, Math.round(total - reserve));
}

// Approximate bits per weight for common GGUF quantisation levels.
// Q4_K_M mixes 4-bit and 6-bit tensors, so 4.5 bits is a fair average.
const BITS_PER_WEIGHT = {
  Q2_K: 2.8,
  Q3_K_S: 3.2,
  Q3_K_M: 3.6,
  Q3_K_L: 3.9,
  Q4_0: 4.5,
  Q4_K_S: 4.4,
  Q4_K_M: 4.8,
  IQ4_XS: 4.3,
  Q5_0: 5.5,
  Q5_K_S: 5.4,
  Q5_K_M: 5.7,
  Q6_K: 6.6,
  Q8_0: 8.5,
  F16: 16,
  BF16: 16,
  F32: 32,
};

// Rough KV-cache assumption: a common 7B–8B grouped-query layout with 32 layers,
// 8 KV heads and head dimension 128, stored as FP16. Small models use less; large
// models use more. The figure is an estimate for planning, not a measurement.
const KV_BYTES_PER_TOKEN = 2 * 32 * 8 * 128 * 2; // 131,072 bytes = 128 KiB per token

/** Estimate memory for weights, KV cache and runtime overhead. */
export function estimateModelMemoryMb({ parameterBillions, quantization = "Q4_K_M", contextTokens = 4096 } = {}) {
  const params = Number(parameterBillions);
  if (!Number.isFinite(params) || params <= 0 || params > 10000) return null;
  const key = String(quantization || "Q4_K_M").toUpperCase().replace(/[- ]/g, "_");
  const bits = BITS_PER_WEIGHT[key] ?? BITS_PER_WEIGHT.Q4_K_M;
  const ctx = Math.round(Math.min(131072, Math.max(512, Number(contextTokens) || 4096)));
  const weightsMb = Math.round((params * 1e9 * (bits / 8)) / (1024 * 1024));
  const kvCacheMb = Math.round((KV_BYTES_PER_TOKEN * ctx) / (1024 * 1024));
  const overheadMb = Math.round(Math.min(1024, Math.max(256, weightsMb * 0.1)));
  return { weightsMb, kvCacheMb, overheadMb, totalMb: weightsMb + kvCacheMb + overheadMb };
}

/** Check a model file size against the RAM that is actually usable. */
export function fitCheck({ sizeBytes, contextTokens = 4096, totalRamMb = null, reservedMb = 3072 } = {}) {
  const usable = usableRamMb(totalRamMb, { reservedMb });
  const size = Number(sizeBytes);
  const weightsMb = Number.isFinite(size) && size > 0 ? Math.round(size / (1024 * 1024)) : null;
  const notes = [];
  const ctx = Math.round(Math.min(131072, Math.max(512, Number(contextTokens) || 4096)));
  let estimateMb = null;
  if (weightsMb !== null) {
    const kvCacheMb = Math.round((KV_BYTES_PER_TOKEN * ctx) / (1024 * 1024));
    const overheadMb = Math.round(Math.min(1024, Math.max(256, weightsMb * 0.1)));
    estimateMb = weightsMb + kvCacheMb + overheadMb;
  }
  if (usable === null || estimateMb === null) {
    if (usable === null) notes.push("Total RAM is not known. A fit check needs real memory data.");
    if (estimateMb === null) notes.push("The model file size is not known.");
    return { fits: null, level: "unknown", weightsMb, estimateMb, usableMb: usable, notes };
  }
  let fits;
  let level;
  if (estimateMb <= usable * 0.8) {
    fits = true;
    level = "good";
    notes.push("The model leaves room for the system and another app.");
  } else if (estimateMb <= usable) {
    fits = true;
    level = "tight";
    notes.push("The model is close to the limit. Lower the context size or close other apps.");
  } else {
    fits = false;
    level = "too-large";
    notes.push("The model needs more memory than the usable RAM. Choose a smaller or more compressed model.");
  }
  return { fits, level, weightsMb, estimateMb, usableMb: usable, notes };
}

function measuredFor(model, measured) {
  if (!measured || typeof measured !== "object") return null;
  if (measured.byModel && typeof measured.byModel === "object") {
    const entry = measured.byModel[model.id];
    return entry && typeof entry === "object" ? entry : null;
  }
  if (Number.isFinite(Number(measured.passRate)) || Number.isFinite(Number(measured.tokensPerSecond))) {
    return measured;
  }
  return null;
}

/** Score one model for one task. Capabilities, size fit and measurements only. */
export function scoreModel(model, taskInfo = {}, { measured = null, ramMb = null } = {}) {
  if (!model || typeof model !== "object") return { score: 0, reasons: ["no model metadata"], matched: false };
  const caps = model.capabilities || {};
  const info = taskInfo || {};
  const reasons = [];
  let score = 50;
  let matched = false;

  if (caps.embedding === true && caps.completion === false) {
    return { score: 0, reasons: ["embedding model cannot chat"], matched: false };
  }

  if (info.hasImage) {
    if (caps.vision === true) { score += 14; reasons.push("supports vision"); matched = true; }
    else if (caps.vision === false) { score -= 12; reasons.push("vision is not reported"); }
  }
  if (info.needsTools) {
    if (caps.tools === true) { score += 12; reasons.push("supports tool calls"); matched = true; }
    else if (caps.tools === false) { score -= 8; reasons.push("tool calls are not reported"); }
  }
  if (info.task === "document" || info.task === "summarise" || info.task === "research") {
    const ctx = Number(model.contextLength);
    if (Number.isFinite(ctx) && ctx > 0) {
      if (ctx >= 32768) { score += 10; reasons.push("long context"); matched = true; }
      else if (ctx >= 8192) { score += 5; reasons.push("useful context length"); }
      else if (ctx < 4096) { score -= 6; reasons.push("short context"); }
    }
  }
  if (info.task === "reasoning" || info.task === "math") {
    if (caps.thinking === true) { score += 6; reasons.push("supports thinking mode"); matched = true; }
  }

  const m = measuredFor(model, measured);
  if (m) {
    const passRate = Number(m.passRate);
    if (Number.isFinite(passRate) && passRate >= 0) {
      score += Math.round(passRate * 25);
      reasons.push(`measured pass rate ${Math.round(passRate * 100)}%`);
      matched = true;
    }
    const tps = Number(m.tokensPerSecond);
    if (Number.isFinite(tps) && tps > 0) {
      score += Math.min(10, Math.round((tps / 5) * 10) / 10);
      reasons.push(`measured ${Math.round(tps)} tokens/s`);
    }
    const latency = Number(m.latencyMs);
    if (Number.isFinite(latency) && latency > 8000) {
      score -= 5;
      reasons.push("slow measured latency");
    }
  }

  const sizeBytes = Number(model.sizeBytes);
  if (Number.isFinite(sizeBytes) && sizeBytes > 0) {
    if (ramMb) {
      const fit = fitCheck({ sizeBytes, contextTokens: model.contextLength || 4096, totalRamMb: ramMb });
      if (fit.level === "too-large") { score -= 30; reasons.push("does not fit usable memory"); }
      else if (fit.level === "tight") { score -= 8; reasons.push("tight memory fit"); }
      else if (fit.level === "good") { score += 3; reasons.push("fits memory well"); if (info.task === "quick") matched = true; }
    } else if (sizeBytes >= 6 * 1024 ** 3) {
      score -= 6;
      reasons.push("large model and RAM is unknown");
    }
    if (info.task === "quick") {
      const gb = sizeBytes / (1024 ** 3);
      if (gb <= 2.5) { score += 4; reasons.push("small model suits quick answers"); }
      else if (gb >= 8) { score -= 4; reasons.push("large model is slower for quick answers"); }
    }
  }
  if (caps.completion === true && !reasons.length) reasons.push("general chat model");
  if (!Number.isFinite(m?.passRate) && !info.needsTools && !info.hasImage) matched = matched || false;

  score = Math.max(0, Math.min(100, Math.round(score * 10) / 10));
  return { score, reasons, matched };
}

/** Choose a model. Manual selection wins; auto mode uses the score table. */
export function selectModel({ taskInfo = {}, models = [], mode = "auto", manualModel = "", measured = {} } = {}) {
  const list = Array.isArray(models) ? models.filter((model) => model && model.id) : [];
  const wanted = String(manualModel || "").trim();
  if (mode === "manual" && wanted) {
    // Manual selection wins even when the name is not in the discovered list.
    const hit = list.find((model) => model.id === wanted || model.name === wanted);
    return { model: hit || { id: wanted, name: wanted }, id: wanted, reason: "manual", listed: Boolean(hit) };
  }
  if (!list.length) return { model: null, id: "", reason: "no-models" };
  const ramMb = measured?.ramMb ?? null;
  const ranked = list.map((model) => ({ model, ...scoreModel(model, taskInfo, { measured, ramMb }) }))
    .sort((a, b) => b.score - a.score || String(a.model.id).localeCompare(String(b.model.id)));
  const top = ranked[0];
  const reason = ranked.length > 1 && top.matched ? "task-fit" : "best-available";
  return { model: top.model, id: top.model.id, reason };
}

/** Model classes with honest memory estimates for this hardware. */
export function recommendModels({ totalRamMb = null, availableMb = null } = {}) {
  const available = Number(availableMb);
  const usable = availableMb !== null && availableMb !== undefined && Number.isFinite(available) && available > 0
    ? Math.round(available)
    : usableRamMb(totalRamMb);
  const classes = [
    { cls: "1B–2B", params: 1.2, example: "llama3.2:1b", context: 4096, useFor: "Quick answers, summaries and short chats", tradeoff: "Less world knowledge and weaker multi-step work" },
    { cls: "3B–4B", params: 3.2, example: "llama3.2:3b", context: 4096, useFor: "Everyday study help and light code questions", tradeoff: "Good speed; misses some niche facts" },
    { cls: "7B–8B", params: 7.6, example: "llama3.1:8b", context: 4096, useFor: "Explanations, code and reasoning", tradeoff: "Needs about 5 GB of free memory and is slower on CPU" },
    { cls: "13B–14B", params: 13, example: "qwen2.5:14b", context: 4096, useFor: "Harder reasoning and longer answers", tradeoff: "Slow on a laptop CPU; best with a strong GPU or 32 GB RAM" },
  ];
  return classes.map((item) => {
    const estimate = estimateModelMemoryMb({ parameterBillions: item.params, quantization: "Q4_K_M", contextTokens: item.context });
    const memoryMb = estimate ? estimate.totalMb : null;
    const fits = usable === null || memoryMb === null ? null : memoryMb <= usable;
    return {
      class: item.cls,
      quant: "Q4_K_M",
      example: item.example,
      memoryMb,
      fits,
      useFor: item.useFor,
      tradeoff: item.tradeoff,
    };
  });
}
