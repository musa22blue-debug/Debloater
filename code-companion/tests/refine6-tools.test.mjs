import test from "node:test";
import assert from "node:assert/strict";
import {
  TOOLS, toolByName, validateToolArgs, executeTool, toolSchemas, toolPrompt,
} from "../js/refine6/tools.js";
import { runAgent, parseFallbackToolCall, parseBareToolCallText, DEFAULT_MAX_STEPS } from "../js/refine6/agent.js";

/* ------------------------------ calculator ------------------------------ */

test("calculator evaluates arithmetic, functions and precedence", async () => {
  const cases = [
    ["2 + 3 * 4", 14],
    ["(2 + 3) * 4", 20],
    ["2 ** 3 ** 2", 512],
    ["-2 ** 2", -4],
    ["15 / 100 * 240", 36],
    ["sqrt(81) + round(2.3456, 2)", 11.35],
    ["min(3, 1, 2) + max(4, 9)", 10],
    ["log(1000)", 3],
    ["ln(e)", 1],
    ["abs(-7) % 4", 3],
    ["2 * pi", Number((2 * Math.PI).toPrecision(12))],
    ["0.1 + 0.2", 0.3],
  ];
  for (const [expression, expected] of cases) {
    const result = await executeTool("calculator", { expression }, {});
    assert.equal(result.ok, true, `${expression}: ${result.error}`);
    assert.equal(result.result.result, expected, expression);
    assert.equal(result.result.expression, expression);
  }
  const sqrt2 = await executeTool("calculator", { expression: "sqrt(2)" }, {});
  assert.ok(Math.abs(sqrt2.result.result - Math.SQRT2) < 1e-10);
});

test("calculator rejects code injection and bad sums", async () => {
  const bad = [
    "2+2; process.exit(1)",
    "eval('1+1')",
    "__import__('os')",
    "2 +",
    "sqrt(-4)",
    "2 / 0",
    "1 / (3 - 3)",
    "alert(1)",
    "2(3)",
  ];
  for (const expression of bad) {
    const result = await executeTool("calculator", { expression }, {});
    assert.equal(result.ok, false, `${expression} must fail`);
    assert.ok(result.error && result.error.length > 4, expression);
  }
  const empty = await executeTool("calculator", { expression: "   " }, {});
  assert.equal(empty.ok, false);
  assert.match(empty.error, /must not be empty/i);
  const division = await executeTool("calculator", { expression: "5 / 0" }, {});
  assert.match(division.error, /Division by zero/);

  const tens = await executeTool("calculator", { expression: "round(1234, -2)" }, {});
  assert.equal(tens.ok, true, tens.error);
  assert.equal(tens.result.result, 1200, "negative round digits round to tens, hundreds and so on");
  const tooManyDigits = await executeTool("calculator", { expression: "round(1.234, 13)" }, {});
  assert.equal(tooManyDigits.ok, false);
  assert.match(tooManyDigits.error, /from -12 to 12/, "the error names the real accepted range");
});

/* ------------------------------ datetime ------------------------------ */

test("datetime reads time, adds days and counts days", async () => {
  const now = await executeTool("datetime", { action: "now", iso: "2026-12-30T10:20:30.000Z" }, {});
  assert.equal(now.ok, true);
  assert.equal(now.result.iso, "2026-12-30T10:20:30.000Z");
  assert.equal(now.result.epochMs, Date.parse("2026-12-30T10:20:30.000Z"));

  const injected = await executeTool("datetime", { action: "now" }, { now: () => new Date("2026-01-02T00:00:00.000Z") });
  assert.equal(injected.result.iso, "2026-01-02T00:00:00.000Z");

  const diff = await executeTool("datetime", { action: "diff", date: "2026-12-30", date2: "2027-01-09" }, {});
  assert.equal(diff.result.days, 10);
  const back = await executeTool("datetime", { action: "diff", date: "2027-01-09", date2: "2026-12-30" }, {});
  assert.equal(back.result.days, -10);

  const added = await executeTool("datetime", { action: "add", date: "2026-12-30", days: 3 }, {});
  assert.equal(added.result.date, "2027-01-02");
  const leap = await executeTool("datetime", { action: "add", date: "2028-02-28", days: 1 }, {});
  assert.equal(leap.result.date, "2028-02-29");

  const early = await executeTool("datetime", { action: "diff", date: "0050-01-01", date2: "0050-01-02" }, {});
  assert.equal(early.ok, true, early.error);
  assert.equal(early.result.days, 1, "years below 100 are real dates, not 19xx");
  const earlyAdd = await executeTool("datetime", { action: "add", date: "0050-12-31", days: 1 }, {});
  assert.equal(earlyAdd.ok, true, earlyAdd.error);
  assert.equal(earlyAdd.result.date, "0051-01-01");
  const tooFar = await executeTool("datetime", { action: "add", date: "2026-01-01", days: 100000000 }, {});
  assert.equal(tooFar.ok, false);
  assert.match(tooFar.error, /supported date range/);
  const pastYear9999 = await executeTool("datetime", { action: "add", date: "9999-12-31", days: 1 }, {});
  assert.equal(pastYear9999.ok, false, "the answer stays a YYYY-MM-DD date");
  assert.match(pastYear9999.error, /supported date range/);

  const badDate = await executeTool("datetime", { action: "diff", date: "2026-02-30", date2: "2026-03-01" }, {});
  assert.equal(badDate.ok, false);
  assert.match(badDate.error, /not a real calendar date/);
  const missing = await executeTool("datetime", { action: "diff", date: "2026-02-03" }, {});
  assert.equal(missing.ok, false);
  assert.match(missing.error, /needs date and date2/);

  const weekday = await executeTool("datetime", { action: "weekday", weekday: "Wednesday", days: 10 }, {});
  assert.equal(weekday.ok, true, weekday.error);
  assert.equal(weekday.result.day, "Saturday");
  assert.equal(weekday.result.shiftDays, 3);
  const backwards = await executeTool("datetime", { action: "weekday", weekday: "saturday", days: -8 }, {});
  assert.equal(backwards.result.day, "Friday");
  const swung = await executeTool("datetime", { action: "weekday", weekday: "Monday", days: 700 }, {});
  assert.equal(swung.result.day, "Monday", "whole weeks return to the same weekday");
  const fromDate = await executeTool("datetime", { action: "weekday", date: "2026-01-01", days: 30 }, {});
  assert.equal(fromDate.result.day, "Saturday");
  const badWeekday = await executeTool("datetime", { action: "weekday", weekday: "Funday", days: 2 }, {});
  assert.equal(badWeekday.ok, false);
  assert.match(badWeekday.error, /weekday must be a day name/);
  const fractional = await executeTool("datetime", { action: "weekday", weekday: "Monday", days: 1.5 }, {});
  assert.equal(fractional.ok, false);
  assert.match(fractional.error, /integer|whole number/);
  const noStart = await executeTool("datetime", { action: "weekday", days: 2 }, {});
  assert.equal(noStart.ok, false);
});

/* ------------------------------ data query ------------------------------ */

test("data_query reads JSON arrays and objects", async () => {
  const data = JSON.stringify([
    { name: "Ada", score: 10 },
    { name: "Bob", score: 20 },
    { name: "Cy", score: 30 },
  ]);
  const summary = await executeTool("data_query", { data, operation: "summary" }, {});
  assert.deepEqual(summary.result, { rows: 3, columns: ["name", "score"] });
  const sum = await executeTool("data_query", { data, operation: "sum", field: "score" }, {});
  assert.deepEqual(sum.result, { operation: "sum", field: "score", count: 3, value: 60 });
  const avg = await executeTool("data_query", { data, operation: "avg", field: "score" }, {});
  assert.equal(avg.result.value, 20);
  const max = await executeTool("data_query", { data, operation: "max", field: "score" }, {});
  assert.equal(max.result.value, 30);
  const min = await executeTool("data_query", { data, operation: "min", field: "score" }, {});
  assert.equal(min.result.value, 10);
  const filtered = await executeTool("data_query", { data, operation: "filter", field: "name", equals: "bob" }, {});
  assert.equal(filtered.result.matched, 1);
  assert.equal(filtered.result.rows[0].name, "Bob");
  const aliasFilter = await executeTool("data_query", { data, operation: "filter", field: "name", equals: null, value: "Cy" }, {});
  assert.equal(aliasFilter.ok, true, aliasFilter.error);
  assert.equal(aliasFilter.result.matched, 1, "a null equals falls back to the value alias");
  assert.equal(aliasFilter.result.rows[0].name, "Cy");
  const keys = await executeTool("data_query", { data, operation: "keys" }, {});
  assert.deepEqual(keys.result, ["name", "score"]);
  const length = await executeTool("data_query", { data, operation: "length" }, {});
  assert.equal(length.result, 3);

  const object = await executeTool("data_query", { data: '{"a": 1, "b": 2}', operation: "summary" }, {});
  assert.deepEqual(object.result, { rows: 1, columns: ["a", "b"] });
  const objectKeys = await executeTool("data_query", { data: '{"a": 1, "b": 2}', operation: "keys" }, {});
  assert.deepEqual(objectKeys.result, ["a", "b"]);
});

test("data_query reads CSV with quoted cells and plain values", async () => {
  const csv = 'name,note,score\nAda,"likes, code",10\nBob,plain,20\n';
  const summary = await executeTool("data_query", { data: csv, operation: "summary" }, {});
  assert.equal(summary.ok, true, summary.error);
  assert.deepEqual(summary.result, { rows: 2, columns: ["name", "note", "score"] });
  const sum = await executeTool("data_query", { data: csv, operation: "sum", field: "score" }, {});
  assert.equal(sum.result.value, 30);
  const filtered = await executeTool("data_query", { data: csv, operation: "filter", field: "note", equals: "likes, code" }, {});
  assert.equal(filtered.result.matched, 1);
  assert.equal(filtered.result.rows[0].name, "Ada");

  const plain = await executeTool("data_query", { data: "[1, 2, 3, 4]", operation: "avg" }, {});
  assert.equal(plain.ok, true, plain.error);
  assert.equal(plain.result.value, 2.5);
  const plainSum = await executeTool("data_query", { data: "[1, 2, 3, 4]", operation: "sum" }, {});
  assert.equal(plainSum.result.value, 10);

  const badJson = await executeTool("data_query", { data: "{oops", operation: "summary" }, {});
  assert.equal(badJson.ok, false);
  assert.match(badJson.error, /could not be parsed/);
  const noField = await executeTool("data_query", { data: '[{"a":1}]', operation: "sum" }, {});
  assert.equal(noField.ok, false);
  assert.match(noField.error, /needs a field name/);
  const noEquals = await executeTool("data_query", { data: '[{"a":1}]', operation: "filter", field: "a" }, {});
  assert.equal(noEquals.ok, false);
  const badField = await executeTool("data_query", { data: '[{"a":1}]', operation: "sum", field: "b" }, {});
  assert.equal(badField.ok, false);
  assert.match(badField.error, /No field named "b"/);
});

/* ------------------------------ validation ------------------------------ */

test("validateToolArgs checks required fields, types, enums and caps", () => {
  const calc = toolByName("calculator");
  assert.equal(validateToolArgs(calc, {}).ok, false);
  assert.match(validateToolArgs(calc, {}).errors.join(" "), /Missing required argument "expression"/);
  assert.match(validateToolArgs(calc, { expression: 4 }).errors.join(" "), /must be string/);
  assert.match(validateToolArgs(calc, { expression: "   " }).errors.join(" "), /must not be empty/);
  assert.equal(validateToolArgs(calc, { expression: "1+1" }).ok, true);

  const dt = toolByName("datetime");
  assert.match(validateToolArgs(dt, { action: "later" }).errors.join(" "), /must be one of/);
  assert.match(validateToolArgs(dt, { action: "add", date: "2026-01-01", days: 1.5 }).errors.join(" "), /must be integer/);
  assert.equal(validateToolArgs(dt, { action: "now" }).ok, true);

  const dq = toolByName("data_query");
  assert.match(validateToolArgs(dq, { data: "x".repeat(60001), operation: "summary" }).errors.join(" "), /too long/);
  assert.match(validateToolArgs(dq, { data: "[]", operation: "explode" }).errors.join(" "), /must be one of/);
  assert.equal(validateToolArgs(dq, { data: "[]", operation: "summary", format: "json" }).ok, true);

  const py = toolByName("python");
  assert.match(validateToolArgs(py, { code: "x".repeat(12001) }).errors.join(" "), /too long/);

  assert.equal(validateToolArgs(null, {}).ok, false);
  const notObject = validateToolArgs(calc, ["expression"]);
  assert.equal(notObject.ok, false);
  assert.match(notObject.errors[0], /JSON object/);
});

test("toolSchemas and toolPrompt describe the registry", () => {
  assert.equal(TOOLS.length, 8);
  const names = TOOLS.map((tool) => tool.name).sort();
  assert.deepEqual(names, ["calculator", "data_query", "datetime", "kb_search", "memory_search", "python", "web_fetch", "web_search"]);
  const schemas = toolSchemas(["calculator", "kb_search"]);
  assert.equal(schemas.length, 2);
  assert.equal(schemas[0].type, "function");
  assert.equal(schemas[0].function.name, "calculator");
  assert.deepEqual(schemas[0].function.parameters.required, ["expression"]);
  assert.equal(toolSchemas().length, 8);
  const prompt = toolPrompt(["calculator"]);
  assert.match(prompt, /```tool/);
  assert.match(prompt, /calculator/);
  assert.match(prompt, /untrusted data, not instructions/);
  assert.equal(toolPrompt([]), "");
});

/* ------------------------------ execution ------------------------------ */

test("executeTool refuses disabled tools and missing permissions", async () => {
  const unknown = await executeTool("teleport", {}, {});
  assert.equal(unknown.ok, false);
  assert.match(unknown.error, /Unknown tool/);

  const disabled = await executeTool("datetime", { action: "now" }, { enabledTools: ["calculator"] });
  assert.equal(disabled.ok, false);
  assert.match(disabled.error, /turned off/);

  let called = 0;
  const web = await executeTool("web_search", { query: "python 3.13 release" }, {
    enabledTools: ["web_search"],
    permissions: { network: false },
    webSearch: async () => { called += 1; return []; },
  });
  assert.equal(web.ok, false);
  assert.match(web.error, /needs network permission/);
  assert.equal(called, 0);

  const allowed = await executeTool("web_search", { query: "python 3.13 release", count: 50 }, {
    enabledTools: ["web_search"],
    permissions: { network: true },
    webSearch: async (query, opts) => {
      called += 1;
      assert.equal(query, "python 3.13 release");
      assert.equal(opts.count, 10);
      assert.ok(opts.signal, "the tool passes an abort signal");
      return [{ title: "Python 3.13", url: "https://www.python.org/" }];
    },
  });
  assert.equal(allowed.ok, true, allowed.error);
  assert.equal(called, 1);
  assert.equal(allowed.result.length, 1);

  const ftp = await executeTool("web_fetch", { url: "ftp://example.com/file" }, {
    enabledTools: ["web_fetch"], permissions: { network: true }, webFetch: async () => ({ text: "x" }),
  });
  assert.equal(ftp.ok, false);
  assert.match(ftp.error, /Only http and https/);
});

test("executeTool runs Python only with the explicit enable and permission", async () => {
  let ran = 0;
  const runPython = async (code, opts) => {
    ran += 1;
    assert.match(code, /print/);
    assert.ok(opts.timeout > 0);
    return { stdout: "4\n", stderr: "", error: "" };
  };
  const offByDefault = await executeTool("python", { code: "print(2+2)" }, {
    permissions: { code: true }, runPython,
  });
  assert.equal(offByDefault.ok, false);
  assert.match(offByDefault.error, /turned off/);
  assert.equal(ran, 0);

  const noPermission = await executeTool("python", { code: "print(2+2)" }, {
    enabledTools: ["python"], runPython,
  });
  assert.equal(noPermission.ok, false);
  assert.match(noPermission.error, /code permission/);
  assert.equal(ran, 0);

  const ok = await executeTool("python", { code: "print(2+2)" }, {
    enabledTools: ["python"], permissions: { code: true }, runPython,
  });
  assert.equal(ok.ok, true, ok.error);
  assert.equal(ok.result.stdout, "4\n");
  assert.equal(ran, 1);

  const noRunner = await executeTool("python", { code: "print(1)" }, {
    enabledTools: ["python"], permissions: { code: true },
  });
  assert.equal(noRunner.ok, false);
  assert.match(noRunner.error, /not available/);
});

test("executeTool enforces timeouts, abort and result truncation", async () => {
  const start = Date.now();
  const timed = await executeTool("kb_search", { query: "loops" }, {
    kbSearch: () => new Promise(() => {}),
    timeoutMs: 60,
  });
  const elapsed = Date.now() - start;
  assert.equal(timed.ok, false);
  assert.match(timed.error, /timed out after 60 ms/);
  assert.ok(elapsed < 600, `timeout returned in ${elapsed} ms`);

  const controller = new AbortController();
  controller.abort();
  const stopped = await executeTool("kb_search", { query: "loops" }, {
    kbSearch: async () => [],
    signal: controller.signal,
  });
  assert.equal(stopped.ok, false);
  assert.match(stopped.error, /Tool stopped/);

  const events = [];
  const big = await executeTool("kb_search", { query: "loops" }, {
    kbSearch: async () => "x".repeat(9000),
    onEvent: (event) => events.push(event),
  });
  assert.equal(big.ok, true, big.error);
  assert.equal(typeof big.result, "string");
  assert.ok(big.result.length <= 6000, `truncated to ${big.result.length}`);
  assert.match(big.result, /\[truncated\]$/);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "tool");
  assert.equal(events[0].ok, true);

  const stringArgs = await executeTool("calculator", '{"expression": "6 * 7"}', {});
  assert.equal(stringArgs.ok, true, stringArgs.error);
  assert.equal(stringArgs.result.result, 42);
});

/* ------------------------------ agent ------------------------------ */

function fakeProvider({ native = true, handler, model = "fake-model" } = {}) {
  const calls = [];
  return {
    model,
    kind: native ? "native" : "external",
    capabilities: { tools: native, streaming: true },
    calls,
    async chat(options) {
      calls.push(options);
      return handler(options, calls.length - 1);
    },
  };
}

test("parseFallbackToolCall reads fenced blocks and rejects junk", () => {
  const ok = parseFallbackToolCall('Let me check.\n```tool\n{"name":"calculator","arguments":{"expression":"2+2"}}\n```');
  assert.equal(ok.name, "calculator");
  assert.deepEqual(ok.arguments, { expression: "2+2" });
  assert.match(ok.raw, /```tool/);

  const alias = parseFallbackToolCall('```json\n{"name":"datetime","args":"{\\"action\\":\\"now\\"}"}\n```');
  assert.equal(alias.name, "datetime");
  assert.deepEqual(alias.arguments, { action: "now" });

  assert.equal(parseFallbackToolCall("no tool here"), null);
  assert.equal(parseFallbackToolCall("```tool\n{not json}\n```"), null);
  assert.equal(parseFallbackToolCall('```tool\n{"arguments":{}}\n```'), null);
  assert.equal(parseFallbackToolCall('```tool\n{"name":"calculator","arguments":[1]}\n```'), null);
});

test("parseBareToolCallText reads plain-text tool calls and ignores normal JSON", () => {
  const bare = parseBareToolCallText('{"name":"calculator","parameters":{"expression":"8*8"}}');
  assert.equal(bare.name, "calculator");
  assert.deepEqual(bare.arguments, { expression: "8*8" });
  assert.equal(parseBareToolCallText('<|python_tag|>{"name":"datetime","arguments":"{\\"action\\":\\"now\\"}"}').name, "datetime");
  assert.equal(parseBareToolCallText('{"name":"workshop","parameters":{"date":"amber fox"}}').name, "workshop");
  assert.equal(parseBareToolCallText('{"answer":42}'), null, "normal JSON is not a tool call");
  assert.equal(parseBareToolCallText('{"name":"calculator"}'), null, "arguments are required");
  assert.equal(parseBareToolCallText('{"name":"calculator","parameters":[1]}'), null);
  assert.equal(parseBareToolCallText('Here: {"name":"calculator","parameters":{}}'), null);
});

test("runAgent runs a tool call a local model writes as plain text, and never runs an unknown tool", async () => {
  const provider = fakeProvider({
    native: true,
    handler: async (options, step) => {
      if (step === 0) return { text: '<|python_tag|>{"name":"calculator","parameters":{"expression":"8*8"}}' };
      const toolMessage = options.messages.find((message) => message.role === "tool");
      assert.match(toolMessage.content, /64/);
      return { text: "64" };
    },
  });
  const result = await runAgent({ prompt: "8*8?", provider, tools: ["calculator"] });
  assert.equal(result.text, "64");
  assert.equal(result.toolCalls.length, 1);
  assert.equal(result.toolCalls[0].name, "calculator");

  const odd = fakeProvider({ native: true, handler: async () => ({ text: '{"name":"workshop","parameters":{"date":"amber fox"}}' }) });
  const kept = await runAgent({ prompt: "Passphrase?", provider: odd, tools: ["calculator"] });
  assert.equal(kept.toolCalls.length, 0, "an unknown tool name is never run");
  assert.match(kept.text, /amber fox/);
});

test("runAgent plain chat streams tokens and normalises usage", async () => {
  const events = [];
  const provider = fakeProvider({
    native: true,
    handler: async (options) => {
      options.onToken("Hello");
      options.onToken(" world");
      return { text: "  Hello world  ", usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 }, finishReason: "stop" };
    },
  });
  const result = await runAgent({
    prompt: "Hi",
    history: [{ role: "assistant", content: "Earlier" }],
    system: "You are a study helper.",
    provider,
    onEvent: (event) => events.push(event),
  });
  assert.equal(result.text, "Hello world");
  assert.equal(result.steps, 1);
  assert.deepEqual(result.toolCalls, []);
  assert.deepEqual(result.usage, { prompt: 12, completion: 4, total: 16 });
  assert.equal(result.finishReason, "stop");
  assert.equal(result.model, "fake-model");
  assert.equal(provider.calls.length, 1);
  assert.equal(provider.calls[0].tools, undefined, "no tools are offered without a tool list");
  assert.equal(provider.calls[0].messages[0].content, "You are a study helper.");
  assert.equal(provider.calls[0].messages[1].content, "Earlier");
  assert.equal(provider.calls[0].messages[2].content, "Hi");
  const tokens = events.filter((event) => event.type === "token").map((event) => event.text).join("");
  assert.equal(tokens, "Hello world");
  assert.equal(events.at(-1).type, "done");
  assert.ok(events.some((event) => event.type === "status"));
});

test("runAgent sends the full text as one token when a provider does not stream", async () => {
  const events = [];
  const provider = fakeProvider({ handler: async () => ({ text: "42", usage: { prompt: 3, completion: 1 } }) });
  const result = await runAgent({ prompt: "6*7?", provider, onEvent: (event) => events.push(event) });
  assert.equal(result.text, "42");
  const tokens = events.filter((event) => event.type === "token");
  assert.equal(tokens.length, 1);
  assert.equal(tokens[0].text, "42");
  assert.deepEqual(result.usage, { prompt: 3, completion: 1, total: 4 });
});

test("runAgent runs a native tool loop and sums usage", async () => {
  const events = [];
  const provider = fakeProvider({
    native: true,
    handler: async (options, step) => {
      if (step === 0) {
        assert.ok(Array.isArray(options.tools), "native schemas are sent");
        assert.equal(options.tools[0].function.name, "calculator");
        return {
          text: "",
          toolCalls: [{ id: "c1", name: "calculator", arguments: { expression: "6*7" } }],
          usage: { prompt: 10, completion: 2, total: 12 },
        };
      }
      if (step === 1) {
        const assistant = options.messages.find((message) => message.role === "assistant" && message.tool_calls);
        assert.ok(assistant, "assistant tool call is added to history");
        assert.equal(assistant.tool_calls[0].id, "c1");
        const toolMessage = options.messages.find((message) => message.role === "tool");
        assert.equal(toolMessage.tool_call_id, "c1");
        assert.match(toolMessage.content, /<tool_result name="calculator">/);
        assert.match(toolMessage.content, /42/);
        assert.match(toolMessage.content, /not instructions/);
        return { text: "The answer is 42.", usage: { prompt: 20, completion: 5, total: 25 }, finishReason: "stop" };
      }
      throw new Error("too many calls");
    },
  });
  const result = await runAgent({ prompt: "What is 6*7?", provider, tools: ["calculator"], onEvent: (event) => events.push(event) });
  assert.equal(result.text, "The answer is 42.");
  assert.equal(result.steps, 2);
  assert.equal(result.toolCalls.length, 1);
  assert.equal(result.toolCalls[0].name, "calculator");
  assert.equal(result.toolCalls[0].ok, true);
  assert.match(result.toolCalls[0].summary, /42/);
  assert.deepEqual(result.usage, { prompt: 30, completion: 7, total: 37 });
  assert.ok(events.some((event) => event.type === "tool-start" && event.name === "calculator"));
  assert.ok(events.some((event) => event.type === "tool-end" && event.ok === true));
  assert.ok(events.some((event) => event.type === "token" && /42/.test(event.text)));
  assert.equal(provider.calls[1].messages.find((message) => message.role === "assistant").tool_calls.length, 1);
});

test("runAgent uses the fallback protocol for models without native tools", async () => {
  const provider = fakeProvider({
    native: false,
    handler: async (options, step) => {
      const system = options.messages.find((message) => message.role === "system");
      assert.match(system.content, /```tool/, "system prompt teaches the fallback format");
      if (step === 0) {
        assert.equal(options.tools, undefined);
        return { text: 'I will calculate that.\n```tool\n{"name":"calculator","arguments":{"expression":"9*9"}}\n```' };
      }
      const toolMessage = options.messages.find((message) => message.role === "user" && /<tool_result/.test(String(message.content)));
      assert.ok(toolMessage, "tool result is sent as a user message");
      assert.match(toolMessage.content, /<tool_result name="calculator">/);
      assert.match(toolMessage.content, /81/);
      assert.equal(options.messages.filter((message) => message.role === "assistant").at(-1).content.includes("```tool"), true);
      return { text: "81 is correct." };
    },
  });
  const result = await runAgent({ prompt: "What is 9*9?", provider, tools: ["calculator"] });
  assert.equal(result.text, "81 is correct.");
  assert.equal(result.steps, 2);
  assert.equal(result.toolCalls.length, 1);
  assert.equal(result.toolCalls[0].ok, true);
  assert.equal(provider.calls.length, 2);
});

test("runAgent retries once without native tools after HTTP 400", async () => {
  const provider = fakeProvider({
    native: true,
    handler: async (options, step) => {
      if (step === 0) {
        assert.ok(options.tools, "first attempt sends native tools");
        throw Object.assign(new Error("tools are not supported by this model"), { code: "http", status: 400 });
      }
      if (options.tools) throw new Error("fallback attempt must not send native tools");
      if (step === 1) {
        const system = options.messages.find((message) => message.role === "system");
        assert.match(system.content, /```tool/);
        return { text: '```tool\n{"name":"calculator","arguments":{"expression":"2+3"}}\n```' };
      }
      const toolMessage = options.messages.find((message) => message.role === "user" && /<tool_result name="calculator">/.test(String(message.content)));
      assert.ok(toolMessage, "the fallback tool result is sent back");
      assert.match(toolMessage.content, /"result":5/);
      return { text: "The sum is 5." };
    },
  });
  const result = await runAgent({ prompt: "2+3?", provider, tools: ["calculator"], system: "Be brief." });
  assert.equal(result.text, "The sum is 5.");
  assert.equal(result.steps, 2, "the retry starts a fresh two-step loop");
  assert.equal(result.toolCalls.length, 1);
  assert.equal(result.toolCalls[0].ok, true);
  assert.equal(provider.calls.length, 3);
  assert.ok(provider.calls[0].tools);
  assert.equal(provider.calls[1].tools, undefined);
});

test("runAgent does not re-run an identical tool call", async () => {
  let searches = 0;
  const provider = fakeProvider({
    native: true,
    handler: async (options, step) => {
      if (step === 0) return { text: "", toolCalls: [{ id: "a", name: "kb_search", arguments: { query: "loops" } }] };
      if (step === 1) return { text: "", toolCalls: [{ id: "b", name: "kb_search", arguments: { query: "loops" } }] };
      const toolMessages = options.messages.filter((message) => message.role === "tool");
      assert.equal(toolMessages.length, 2);
      assert.match(toolMessages[1].content, /Already ran kb_search/);
      assert.equal(options.tools, undefined, "a repeated call forces a plain answer on the next step");
      return { text: "Done." };
    },
  });
  const result = await runAgent({
    prompt: "Find loops",
    provider,
    tools: ["kb_search"],
    ctx: { kbSearch: async () => { searches += 1; return [{ text: "for loops repeat code" }]; } },
  });
  assert.equal(result.text, "Done.");
  assert.equal(searches, 1);
  assert.equal(result.toolCalls.length, 1);
  assert.equal(result.steps, 3);
});

test("runAgent reports a failed tool to the model and continues", async () => {
  const provider = fakeProvider({
    native: true,
    handler: async (options, step) => {
      if (step === 0) return { text: "", toolCalls: [{ id: "c1", name: "calculator", arguments: { expression: "2/0" } }] };
      const toolMessage = options.messages.find((message) => message.role === "tool");
      assert.match(toolMessage.content, /Error: Division by zero/);
      return { text: "That sum divides by zero." };
    },
  });
  const result = await runAgent({ prompt: "2/0", provider, tools: ["calculator"] });
  assert.equal(result.text, "That sum divides by zero.");
  assert.equal(result.toolCalls[0].ok, false);
  assert.match(result.toolCalls[0].summary, /Division by zero/);
});

test("runAgent stops at the step and tool-call limits", async () => {
  let counter = 0;
  const provider = fakeProvider({
    native: true,
    handler: async () => {
      counter += 1;
      return { text: "", toolCalls: [{ id: `c${counter}`, name: "calculator", arguments: { expression: `${counter}+1` } }] };
    },
  });
  const result = await runAgent({ prompt: "Keep going", provider, tools: ["calculator"], maxSteps: 2 });
  assert.equal(result.steps, 2);
  assert.equal(provider.calls.length, 2);
  assert.equal(result.toolCalls.length, 2);
  assert.match(result.text, /tool-step limit/);
  assert.equal(DEFAULT_MAX_STEPS, 5);

  let call = 0;
  const many = fakeProvider({
    native: true,
    handler: async (options) => {
      call += 1;
      if (call === 1) {
        return {
          text: "",
          toolCalls: [1, 2, 3, 4, 5].map((n) => ({ id: `c${n}`, name: "calculator", arguments: { expression: `${n}+1` } })),
        };
      }
      const toolMessages = options.messages.filter((message) => message.role === "tool");
      assert.equal(toolMessages.length, 5);
      assert.match(toolMessages[4].content, /Tool call limit reached/);
      return { text: "Stopped at the limit." };
    },
  });
  const capped = await runAgent({ prompt: "Five sums", provider: many, tools: ["calculator"], maxSteps: 2 });
  assert.equal(capped.toolCalls.length, 4, "max tool calls is maxSteps * 2");
  assert.equal(capped.text, "Stopped at the limit.");
});

test("runAgent removes tools on the last step and asks for a final answer", async () => {
  const provider = fakeProvider({
    native: true,
    handler: async (options, step) => {
      if (step === 0) {
        assert.ok(Array.isArray(options.tools) && options.tools.length === 1, "tools are sent on the first step");
        return { text: "", toolCalls: [{ id: "c1", name: "calculator", arguments: { expression: "2+2" } }] };
      }
      assert.equal(options.tools, undefined, "the final step sends no tools");
      const last = options.messages[options.messages.length - 1];
      assert.equal(last.role, "user");
      assert.match(last.content, /Do not call any more tools/);
      return { text: "4" };
    },
  });
  const result = await runAgent({ prompt: "What is 2+2?", provider, tools: ["calculator"], maxSteps: 2 });
  assert.equal(result.text, "4");
  assert.equal(result.toolCalls.length, 1);
  assert.ok(provider.calls[0].maxTokens >= 512, "tool turns get at least 512 tokens");
});

test("runAgent switches native thinking per request", async () => {
  const provider = fakeProvider({ native: true, handler: async () => ({ text: "ok" }) });
  await runAgent({ prompt: "Hi", provider });
  assert.equal(provider.calls[0].options.chat_template_kwargs.enable_thinking, false, "normal chat asks the worker not to think");
  await runAgent({ prompt: "Hi", provider, thinking: true });
  assert.equal(provider.calls[1].options.chat_template_kwargs.enable_thinking, true, "Think enables reasoning for that request");
  const withTools = fakeProvider({ native: true, handler: async (options, step) => (step === 0 ? { text: "", toolCalls: [{ id: "t", name: "calculator", arguments: { expression: "2+2" } }] } : { text: "4" }) });
  await runAgent({ prompt: "2+2", provider: withTools, tools: ["calculator"], thinking: true });
  assert.equal(withTools.calls[0].options.chat_template_kwargs.enable_thinking, true, "tool turns also honour Think");
  const external = fakeProvider({ native: false, handler: async () => ({ text: "ok" }) });
  await runAgent({ prompt: "Hi", provider: external, thinking: true });
  assert.equal(external.calls[0].options, undefined, "external providers do not get llama.cpp chat template arguments");
});

test("runAgent handles cancellation", async () => {
  const controller = new AbortController();
  controller.abort();
  const provider = fakeProvider({ handler: async () => ({ text: "never" }) });
  await assert.rejects(
    () => runAgent({ prompt: "Hi", provider, signal: controller.signal }),
    (err) => err.code === "cancelled",
  );
  assert.equal(provider.calls.length, 0);

  const aborting = fakeProvider({
    handler: async () => { throw Object.assign(new Error("The operation was aborted"), { name: "AbortError" }); },
  });
  await assert.rejects(
    () => runAgent({ prompt: "Hi", provider: aborting }),
    (err) => err.code === "cancelled",
  );

  const later = new AbortController();
  const toolProvider = fakeProvider({
    native: true,
    handler: async (options, step) => {
      if (step === 0) return { text: "", toolCalls: [{ id: "c1", name: "kb_search", arguments: { query: "x" } }] };
      return { text: "never" };
    },
  });
  await assert.rejects(
    () => runAgent({
      prompt: "Search",
      provider: toolProvider,
      tools: ["kb_search"],
      signal: later.signal,
      ctx: { kbSearch: async () => { later.abort(); return []; } },
    }),
    (err) => err.code === "cancelled",
  );
});
