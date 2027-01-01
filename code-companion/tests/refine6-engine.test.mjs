import test from "node:test";
import assert from "node:assert/strict";
import { PROVIDER_KINDS, detectProvider, createProvider } from "../js/refine6/providers.js";
import {
  TASK_LABELS, classifyTask, needsWebResearch, scoreModel, selectModel, estimateModelMemoryMb,
  fitCheck, recommendModels, usableRamMb,
} from "../js/refine6/router.js";
import { getBrowserHardware, getGpuHint, getSystemInfo, getHardwareInfo, assessHardware, usableRamMb as hardwareUsableRamMb } from "../js/refine6/hardware.js";

/* ------------------------------ fetch stubs ------------------------------ */

function streamBody(chunks) {
  const encoder = new TextEncoder();
  let index = 0;
  return {
    getReader() {
      return {
        async read() {
          if (index >= chunks.length) return { done: true, value: undefined };
          return { done: false, value: encoder.encode(chunks[index++]) };
        },
        releaseLock() {},
        async cancel() {},
      };
    },
  };
}

function jsonResponse(data, status = 200) {
  const text = JSON.stringify(data);
  return {
    ok: status >= 200 && status < 300,
    status,
    body: null,
    json: async () => data,
    text: async () => text,
  };
}

function textResponse(text, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    body: null,
    text: async () => text,
    json: async () => JSON.parse(text),
  };
}

function streamResponse(chunks, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    body: streamBody(chunks),
    text: async () => chunks.join(""),
    json: async () => JSON.parse(chunks.join("")),
  };
}

function splitEvery(text, size) {
  const parts = [];
  for (let i = 0; i < text.length; i += size) parts.push(text.slice(i, i + size));
  return parts;
}

/* ------------------------------ providers ------------------------------ */

test("provider kinds cover every external runtime and omit the retired one", () => {
  const ids = PROVIDER_KINDS.map((kind) => kind.id);
  for (const id of ["llamacpp", "lmstudio", "openai", "openrouter", "custom"]) {
    assert.ok(ids.includes(id), id);
  }
  assert.deepEqual(ids, ["llamacpp", "lmstudio", "openai", "openrouter", "custom"], "exactly the external providers are offered");
  const llama = PROVIDER_KINDS.find((kind) => kind.id === "llamacpp");
  assert.equal(llama.local, true);
  assert.equal(llama.keyOptional, true);
});

test("detectProvider names local and cloud endpoints without the retired runtime", () => {
  assert.equal(detectProvider("http://localhost:8080/v1"), "llamacpp");
  assert.equal(detectProvider("http://127.0.0.1:1234/v1"), "lmstudio");
  assert.equal(detectProvider("https://api.openai.com/v1"), "openai");
  assert.equal(detectProvider("https://openrouter.ai/api/v1"), "openrouter");
  assert.equal(detectProvider("https://example.com/v1"), "custom");
  assert.equal(detectProvider("http://localhost:9000/v1"), "custom", "unknown local ports stay custom endpoints");
  assert.equal(detectProvider("not a url"), "custom");
});

test("the built-in native engine has its own provider kind and capabilities", () => {
  const native = createProvider({ kind: "native", endpoint: "http://127.0.0.1:5555/v1", apiKey: "session-key", model: "qwen3.5-4b", contextTokens: 8192 });
  assert.equal(native.kind, "native");
  assert.equal(native.label, "built-in engine (llama.cpp)");
  assert.deepEqual(native.capabilities, {
    streaming: true, tools: true, embeddings: false, unload: false, modelDiscovery: false, running: false,
  });
  assert.equal(native.config.contextTokens, 8192);
  const unknownKey = createProvider({ kind: "retired-engine", endpoint: "http://localhost:9000/v1", model: "old-model" });
  assert.equal(unknownKey.kind, "custom", "an unknown saved kind falls back to a plain OpenAI-compatible provider");
});

test("native engine health checks the local worker and never throws", async () => {
  const provider = createProvider({ kind: "native", endpoint: "http://127.0.0.1:5555/v1", apiKey: "session-key", model: "qwen3.5-4b" }, {
    fetchImpl: async (url, init) => {
      assert.equal(url, "http://127.0.0.1:5555/v1/models");
      assert.equal(init.headers.Authorization, "Bearer session-key");
      return jsonResponse({ data: [{ id: "qwen3.5-4b" }] });
    },
  });
  const health = await provider.health();
  assert.equal(health.ok, true);
  assert.equal(health.kind, "native");
  assert.ok(health.latencyMs >= 0);

  const broken = createProvider({ kind: "native", endpoint: "http://127.0.0.1:5555/v1", apiKey: "k", model: "x" }, {
    fetchImpl: async () => { throw new TypeError("fetch failed"); },
  });
  const failed = await broken.health();
  assert.equal(failed.ok, false);
  assert.match(failed.error, /server/i);
});


test("OpenAI-compatible listModels reads /v1/models and keeps unknown metadata null", async () => {
  let seenAuth = "";
  const provider = createProvider({ kind: "lmstudio", endpoint: "http://localhost:1234/v1", apiKey: "local-key", model: "qwen" }, {
    fetchImpl: async (url, init) => {
      assert.equal(url, "http://localhost:1234/v1/models");
      seenAuth = init.headers.Authorization;
      return jsonResponse({ data: [{ id: "qwen2.5-7b-instruct", object: "model", type: "llm" }, { id: "nomic-embed", type: "embeddings" }] });
    },
  });
  const models = await provider.listModels();
  assert.equal(seenAuth, "Bearer local-key");
  assert.equal(models[0].id, "qwen2.5-7b-instruct");
  assert.equal(models[0].sizeBytes, null);
  assert.equal(models[0].family, null);
  assert.equal(models[0].contextLength, null);
  assert.equal(models[0].capabilities.tools, false);
  assert.equal(models[0].capabilities.completion, true);
  assert.equal(models[1].capabilities.embedding, true);
  assert.equal(models[1].capabilities.completion, false);
});

test("native engine chat uses the local OpenAI-compatible route with its session key", async () => {
  let request = null;
  const provider = createProvider({ kind: "native", endpoint: "http://127.0.0.1:5555/v1", apiKey: "session-key", model: "qwen3.5-4b", contextTokens: 8192 }, {
    fetchImpl: async (url, init) => {
      request = { url, headers: init.headers, body: JSON.parse(init.body) };
      return jsonResponse({
        model: "qwen3.5-4b",
        choices: [{
          message: {
            role: "assistant",
            content: "Let me check.",
            tool_calls: [{ id: "call_1", type: "function", function: { name: "calculator", arguments: "{\"expression\":\"2+2\"}" } }],
          },
          finish_reason: "tool_calls",
        }],
        usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 },
      });
    },
  });
  const result = await provider.chat({
    messages: [{ role: "system", content: "Be brief." }, { role: "user", content: "What is 2+2?" }],
    temperature: 0.2,
    maxTokens: 100,
    stream: false,
    tools: [{ type: "function", function: { name: "calculator", description: "Maths", parameters: { type: "object", properties: {} } } }],
  });
  assert.equal(request.url, "http://127.0.0.1:5555/v1/chat/completions");
  assert.equal(request.headers.Authorization, "Bearer session-key");
  assert.equal(request.body.stream, false);
  assert.equal("stream_options" in request.body, false);
  assert.equal(request.body.max_tokens, 100);
  assert.equal(request.body.temperature, 0.2);
  assert.equal(request.body.tools[0].function.name, "calculator");
  assert.equal(result.text, "Let me check.");
  assert.deepEqual(result.usage, { prompt: 12, completion: 4, total: 16 });
  assert.deepEqual(result.toolCalls, [{ id: "call_1", name: "calculator", arguments: { expression: "2+2" } }]);
  assert.equal(result.finishReason, "tool_calls");
  assert.equal(result.model, "qwen3.5-4b");
  assert.ok(result.latencyMs >= 1);
});



test("OpenAI-compatible streaming parses SSE text, streamed tool calls and usage", async () => {
  const sse = [
    'data: {"model":"local-llama","choices":[{"delta":{"content":"Hi "}}]}',
    '',
    'data: {"model":"local-llama","choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_a","function":{"name":"calculator","arguments":"{\\"expression\\":"}}]}}]}',
    '',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"2+3\\"}"}}]}}]}',
    '',
    'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}',
    '',
    'data: {"choices":[],"usage":{"prompt_tokens":20,"completion_tokens":5,"total_tokens":25}}',
    '',
    'data: [DONE]',
    '',
  ].join("\n") + "\n";
  let request = null;
  const provider = createProvider({ kind: "llamacpp", endpoint: "http://localhost:8080/v1", apiKey: "k", model: "local-llama" }, {
    fetchImpl: async (url, init) => {
      request = { url, headers: init.headers, body: JSON.parse(init.body) };
      return streamResponse(splitEvery(sse, 31));
    },
  });
  assert.equal(provider.kind, "llamacpp");
  assert.equal(provider.capabilities.tools, true);
  assert.equal(provider.capabilities.unload, false);
  const deltas = [];
  const result = await provider.chat({
    messages: [
      { role: "system", content: "sys" },
      { role: "user", content: "hi" },
      { role: "assistant", content: "", tool_calls: [{ id: "c0", name: "calculator", arguments: { expression: "1+1" } }] },
      { role: "tool", tool_call_id: "c0", content: "2" },
    ],
    temperature: 0.1,
    maxTokens: 128,
    tools: [{ type: "function", function: { name: "calculator", description: "Maths", parameters: { type: "object", properties: {} } } }],
    toolChoice: "auto",
    onToken: (delta) => { deltas.push(delta); },
  });
  assert.equal(request.url, "http://localhost:8080/v1/chat/completions");
  assert.equal(request.headers.Authorization, "Bearer k");
  assert.equal(request.body.stream, true);
  assert.equal(request.body.max_tokens, 128);
  assert.equal(request.body.temperature, 0.1);
  assert.deepEqual(request.body.stream_options, { include_usage: true });
  assert.equal(request.body.tools[0].function.name, "calculator");
  assert.equal(request.body.tool_choice, "auto");
  assert.equal(request.body.messages[2].tool_calls[0].function.arguments, '{"expression":"1+1"}');
  assert.equal(request.body.messages[3].role, "tool");
  assert.equal(request.body.messages[3].tool_call_id, "c0");
  assert.deepEqual(deltas, ["Hi "]);
  assert.equal(result.text, "Hi ");
  assert.deepEqual(result.toolCalls, [{ id: "call_a", name: "calculator", arguments: { expression: "2+3" } }]);
  assert.equal(result.finishReason, "tool_calls");
  assert.deepEqual(result.usage, { prompt: 20, completion: 5, total: 25 });
  assert.equal(result.model, "local-llama");
  assert.ok(result.tokensPerSecond > 0);
});

test("OpenAI non-streaming chat sends tools only when given and reads the reply", async () => {
  let request = null;
  const provider = createProvider({ kind: "openai", endpoint: "https://api.openai.com/v1", apiKey: "sk-test", model: "gpt-4.1-mini" }, {
    fetchImpl: async (url, init) => {
      request = { url, headers: init.headers, body: JSON.parse(init.body) };
      return jsonResponse({
        model: "gpt-4.1-mini-2026",
        choices: [{ message: { role: "assistant", content: "4" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 9, completion_tokens: 1, total_tokens: 10 },
      });
    },
  });
  const result = await provider.chat({ messages: [{ role: "user", content: "2+2?" }], stream: false, maxTokens: 32 });
  assert.equal(request.url, "https://api.openai.com/v1/chat/completions");
  assert.equal(request.body.stream, false);
  assert.equal("stream_options" in request.body, false);
  assert.equal("tools" in request.body, false);
  assert.equal(request.body.max_tokens, 32);
  assert.equal(result.text, "4");
  assert.equal(result.finishReason, "stop");
  assert.deepEqual(result.usage, { prompt: 9, completion: 1, total: 10 });
  assert.equal(result.model, "gpt-4.1-mini-2026");
  assert.equal(result.firstTokenMs !== null, true);
});

test("HTTP errors carry the server message and status", async () => {
  const provider = createProvider({ kind: "native", endpoint: "http://127.0.0.1:18080/v1", apiKey: "k", model: "missing" }, {
    fetchImpl: async () => textResponse(JSON.stringify({ error: "model 'missing' not found" }), 404),
  });
  await assert.rejects(
    () => provider.chat({ messages: [{ role: "user", content: "hi" }], stream: false }),
    (error) => error.code === "http" && error.status === 404 && /not found/.test(error.message),
  );
  const openAi = createProvider({ kind: "openai", endpoint: "https://api.openai.com/v1", apiKey: "k", model: "m" }, {
    fetchImpl: async () => textResponse(JSON.stringify({ error: { message: "Invalid API key" } }), 401),
  });
  await assert.rejects(
    () => openAi.chat({ messages: [{ role: "user", content: "hi" }], stream: false }),
    (error) => error.code === "http" && error.status === 401 && error.message === "Invalid API key",
  );
});

test("network failures and cancellation use clear codes", async () => {
  const offline = createProvider({ kind: "openai", endpoint: "https://api.openai.com/v1", apiKey: "k", model: "m" }, {
    fetchImpl: async () => { throw new TypeError("fetch failed"); },
  });
  await assert.rejects(
    () => offline.chat({ messages: [{ role: "user", content: "hi" }], stream: false }),
    (error) => error.code === "network",
  );

  let called = false;
  const aborted = new AbortController();
  aborted.abort();
  const cancelled = createProvider({ kind: "native", endpoint: "http://127.0.0.1:18080/v1", apiKey: "k", model: "m" }, {
    fetchImpl: async () => { called = true; return jsonResponse({}); },
  });
  await assert.rejects(
    () => cancelled.chat({ messages: [{ role: "user", content: "hi" }], stream: false, signal: aborted.signal }),
    (error) => error.code === "cancelled",
  );
  assert.equal(called, false, "an already aborted signal stops before fetch");

  const during = new AbortController();
  const sse = 'data: {"choices":[{"delta":{"content":"one"}}]}\n\ndata: {"choices":[{"delta":{"content":"two"}}]}\n\n';
  const streamer = createProvider({ kind: "openai", endpoint: "https://api.openai.com/v1", apiKey: "k", model: "m" }, {
    fetchImpl: async () => streamResponse(splitEvery(sse, 40)),
  });
  await assert.rejects(
    () => streamer.chat({
      messages: [{ role: "user", content: "hi" }],
      signal: during.signal,
      onToken: () => during.abort(),
    }),
    (error) => error.code === "cancelled",
  );
});

test("aborted body reads and fetch rejections throw code cancelled", async () => {
  const abortError = () => Object.assign(new Error("This operation was aborted."), { name: "AbortError" });
  const abortingBody = () => {
    let reads = 0;
    return {
      getReader() {
        return {
          async read() {
            reads += 1;
            if (reads === 1) {
              const line = JSON.stringify({ message: { content: "part" } }) + "\n";
              return { done: false, value: new TextEncoder().encode(line) };
            }
            throw abortError();
          },
          releaseLock() {},
        };
      },
    };
  };
  const streamStub = () => ({
    ok: true, status: 200, body: abortingBody(), text: async () => "", json: async () => ({}),
  });
  const bodyStub = () => ({
    ok: true, status: 200, body: null, text: async () => "{broken", json: async () => { throw abortError(); },
  });

  const nativeStream = createProvider({ kind: "native", endpoint: "http://127.0.0.1:18080/v1", apiKey: "k", model: "m" }, { fetchImpl: async () => streamStub() });
  await assert.rejects(
    () => nativeStream.chat({ messages: [{ role: "user", content: "hi" }], stream: true }),
    (error) => error.code === "cancelled",
    "a native stream reader that throws AbortError becomes code cancelled",
  );
  const openAiStream = createProvider({ kind: "openai", endpoint: "https://api.openai.com/v1", apiKey: "k", model: "m" }, { fetchImpl: async () => streamStub() });
  await assert.rejects(
    () => openAiStream.chat({ messages: [{ role: "user", content: "hi" }], stream: true, onToken() {} }),
    (error) => error.code === "cancelled",
    "an OpenAI stream reader that throws AbortError becomes code cancelled",
  );

  const nativeBody = createProvider({ kind: "native", endpoint: "http://127.0.0.1:18080/v1", apiKey: "k", model: "m" }, { fetchImpl: async () => bodyStub() });
  await assert.rejects(
    () => nativeBody.chat({ messages: [{ role: "user", content: "hi" }], stream: false }),
    (error) => error.code === "cancelled",
    "an aborted native JSON body read is not reported as a bad reply",
  );
  const openAiBody = createProvider({ kind: "openai", endpoint: "https://api.openai.com/v1", apiKey: "k", model: "m" }, { fetchImpl: async () => bodyStub() });
  await assert.rejects(
    () => openAiBody.chat({ messages: [{ role: "user", content: "hi" }], stream: false }),
    (error) => error.code === "cancelled",
    "an aborted OpenAI JSON body read is not reported as a bad reply",
  );

  const controller = new AbortController();
  const cancelling = createProvider({ kind: "native", endpoint: "http://127.0.0.1:18080/v1", apiKey: "k", model: "m" }, {
    fetchImpl: (url, init) => new Promise((_, reject) => {
      init.signal.addEventListener("abort", () => reject(abortError()), { once: true });
      setTimeout(() => controller.abort(), 5);
    }),
  });
  await assert.rejects(
    () => cancelling.chat({ messages: [{ role: "user", content: "hi" }], stream: false, signal: controller.signal }),
    (error) => error.code === "cancelled",
    "a fetch that rejects with AbortError becomes code cancelled",
  );

  const embedController = new AbortController();
  const embedding = createProvider({ kind: "openai", endpoint: "https://api.openai.com/v1", apiKey: "k", model: "text-embedding-3-small" }, {
    fetchImpl: (url, init) => new Promise((_, reject) => {
      init.signal.addEventListener("abort", () => reject(abortError()), { once: true });
      setTimeout(() => embedController.abort(), 5);
    }),
  });
  await assert.rejects(
    () => embedding.embeddings({ input: ["x"], signal: embedController.signal }),
    (error) => error.code === "cancelled",
    "embeddings report cancellation with the contract code",
  );
});

test("broken or interrupted streams fail honestly instead of returning an empty answer", async () => {
  const htmlStub = { ok: true, status: 200, body: null, text: async () => "<html>proxy error</html>", json: async () => ({}) };
  const nativeHtml = createProvider({ kind: "native", endpoint: "http://127.0.0.1:18080/v1", apiKey: "k", model: "m" }, { fetchImpl: async () => htmlStub });
  await assert.rejects(
    () => nativeHtml.chat({ messages: [{ role: "user", content: "hi" }], stream: true }),
    (error) => error.code === "http" && /empty or invalid streaming reply/i.test(error.message),
    "a non-SSE native reply is an error, not an empty answer",
  );

  const emptyStub = { ok: true, status: 200, body: null, text: async () => "", json: async () => ({}) };
  const nativeEmpty = createProvider({ kind: "native", endpoint: "http://127.0.0.1:18080/v1", apiKey: "k", model: "m" }, { fetchImpl: async () => emptyStub });
  await assert.rejects(
    () => nativeEmpty.chat({ messages: [{ role: "user", content: "hi" }], stream: true }),
    (error) => error.code === "http" && /empty or invalid streaming reply/i.test(error.message),
  );

  const openAiHtml = createProvider({ kind: "openai", endpoint: "https://api.openai.com/v1", apiKey: "k", model: "m" }, { fetchImpl: async () => htmlStub });
  await assert.rejects(
    () => openAiHtml.chat({ messages: [{ role: "user", content: "hi" }], stream: true, onToken() {} }),
    (error) => error.code === "http" && /empty or invalid streaming reply/i.test(error.message),
    "a reply with no SSE events is an error, not an empty answer",
  );

  const dropError = new TypeError("terminated");
  const droppingBody = {
    getReader() {
      let reads = 0;
      return {
        async read() {
          reads += 1;
          if (reads === 1) {
            const line = 'data: {"choices":[{"delta":{"content":"part"}}]}\n\n';
            return { done: false, value: new TextEncoder().encode(line) };
          }
          throw dropError;
        },
        releaseLock() {},
      };
    },
  };
  const nativeDrop = createProvider({ kind: "native", endpoint: "http://127.0.0.1:18080/v1", apiKey: "k", model: "m" }, {
    fetchImpl: async () => ({ ok: true, status: 200, body: droppingBody, text: async () => "", json: async () => ({}) }),
  });
  await assert.rejects(
    () => nativeDrop.chat({ messages: [{ role: "user", content: "hi" }], stream: true }),
    (error) => error.code === "network" && /interrupted/i.test(error.message),
    "a dropped connection mid-stream is reported as a network error",
  );
});

test("missing endpoint or model gives an honest validation error", async () => {
  const noEndpoint = createProvider({ kind: "custom", endpoint: "", model: "m" });
  await assert.rejects(() => noEndpoint.chat({ messages: [{ role: "user", content: "hi" }], stream: false }), (error) => error.code === "invalid" && /endpoint/i.test(error.message));
  const noModel = createProvider({ kind: "openai", endpoint: "https://api.openai.com/v1", apiKey: "k", model: "" }, {
    fetchImpl: async () => jsonResponse({}),
  });
  await assert.rejects(() => noModel.chat({ messages: [{ role: "user", content: "hi" }], stream: false }), (error) => error.code === "invalid" && /model/i.test(error.message));
});

test("the built-in engine refuses external unload and reports no running models", async () => {
  const native = createProvider({ kind: "native", endpoint: "http://127.0.0.1:18080/v1", apiKey: "k", model: "m" });
  assert.equal(native.capabilities.unload, false);
  await assert.rejects(() => native.unload(), (error) => error.code === "not-supported");
  const llama = createProvider({ kind: "llamacpp", endpoint: "http://localhost:8080/v1", model: "m" });
  await assert.rejects(() => llama.unload(), (error) => error.code === "not-supported");
  assert.deepEqual(await native.running(), []);
  assert.deepEqual(await llama.running(), []);
});

test("embeddings refuse the built-in engine and OpenRouter, and use OpenAI /embeddings when offered", async () => {
  const native = createProvider({ kind: "native", endpoint: "http://127.0.0.1:18080/v1", apiKey: "k", model: "qwen3.5-4b" });
  assert.equal(native.capabilities.embeddings, false);
  await assert.rejects(() => native.embeddings({ input: "alpha" }), (error) => error.code === "not-supported");

  const openrouter = createProvider({ kind: "openrouter", endpoint: "https://openrouter.ai/api/v1", apiKey: "k", model: "m" });
  assert.equal(openrouter.capabilities.embeddings, false);
  await assert.rejects(() => openrouter.embeddings({ input: "alpha" }), (error) => error.code === "not-supported");

  const openai = createProvider({ kind: "openai", endpoint: "https://api.openai.com/v1", apiKey: "k", model: "text-embedding-3-small" }, {
    fetchImpl: async (url, init) => {
      assert.equal(url, "https://api.openai.com/v1/embeddings");
      assert.deepEqual(JSON.parse(init.body), { model: "text-embedding-3-small", input: ["x"] });
      return jsonResponse({ data: [{ index: 0, embedding: [1, 2] }] });
    },
  });
  assert.deepEqual(await openai.embeddings({ input: ["x"] }), [[1, 2]]);
});


/* ------------------------------ router ------------------------------ */

test("classifyTask picks the task, complexity and capability hints", () => {
  const math = classifyTask("Calculate 15% of 240");
  assert.equal(math.task, "math");
  assert.equal(math.needsTools, true);
  assert.ok(math.reasons.length > 0);

  assert.equal(classifyTask("Write a Python function to reverse a string").task, "code");
  assert.equal(classifyTask("Summarise this article about tides").task, "summarise");
  const research = classifyTask("Research the latest battery technology");
  assert.equal(research.task, "research");
  assert.equal(research.needsWeb, true);
  assert.equal(classifyTask("Why do planets orbit the sun?").task, "reasoning");
  const quick = classifyTask("What is the capital of France?");
  assert.equal(quick.task, "quick");
  assert.equal(quick.needsWeb, false);
  assert.equal(quick.needsTools, false);
  assert.equal(classifyTask("Explain tides to me", { hasDocuments: true }).task, "document");
  const image = classifyTask("What is shown in this picture?", { hasImage: true });
  assert.equal(image.task, "document");
  assert.equal(image.hasImage, true);
  assert.equal(classifyTask("Write a poem about the sea").needsTools, false);

  const long = classifyTask("Explain how databases work. ".repeat(20));
  assert.equal(long.complexity, "high");
  const bigCode = classifyTask("Fix this code", { code: "x = 1\n".repeat(30) });
  assert.equal(bigCode.task, "code");
  assert.equal(bigCode.complexity, "high");
  const medium = classifyTask("Explain how dictionaries store keys and how hash collisions are handled in practice, and why the load factor matters so much for lookup speed in a large table?");
  assert.equal(medium.complexity, "medium");
  assert.ok(TASK_LABELS[medium.task]);
});

test("needsWebResearch asks for fresh data and stays quiet on stable knowledge", () => {
  const fresh = [
    "What is the latest Python version?",
    "How much does an RTX 5090 cost?",
    "Python 3.14 release date",
    "Current documentation for Tauri 2 permissions",
    "What's new in Rust 1.90?",
    "Who won the 2026 World Cup?",
    "What is the weather in London today?",
    "What is the current version of Node.js?",
    "Which version is supported until 2027 and when is the end of life?",
  ];
  for (const prompt of fresh) assert.equal(needsWebResearch(prompt), true, prompt);

  const stable = [
    "What is a variable?",
    "Explain recursion",
    "Calculate 15% of 240",
    "How many legs does a spider have?",
    "What is the capital of France?",
    "Write a Python function to add two numbers",
    "What happened in the Roman Empire in 100 BC?",
    "What is a list in Python?",
    "2 + 2",
  ];
  for (const prompt of stable) assert.equal(needsWebResearch(prompt), false, prompt);
  assert.equal(needsWebResearch(""), false);
});

test("estimateModelMemoryMb scales with parameters, quantisation and context", () => {
  const q4 = estimateModelMemoryMb({ parameterBillions: 7.6, quantization: "Q4_K_M", contextTokens: 4096 });
  const weights = Math.round((7.6e9 * 0.6) / (1024 * 1024));
  const kv = Math.round((2 * 32 * 8 * 128 * 2 * 4096) / (1024 * 1024));
  const overhead = Math.round(Math.min(1024, Math.max(256, weights * 0.1)));
  assert.deepEqual(q4, { weightsMb: weights, kvCacheMb: kv, overheadMb: overhead, totalMb: weights + kv + overhead });
  assert.equal(q4.kvCacheMb, 512);
  assert.ok(q4.totalMb > 5000 && q4.totalMb < 5600);

  const q8 = estimateModelMemoryMb({ parameterBillions: 7.6, quantization: "Q8_0", contextTokens: 4096 });
  assert.ok(q8.weightsMb > q4.weightsMb * 1.6 && q8.weightsMb < q4.weightsMb * 1.9);
  const half = estimateModelMemoryMb({ parameterBillions: 7.6, quantization: "F16", contextTokens: 4096 });
  assert.ok(half.weightsMb > q8.weightsMb * 1.7);
  const shortCtx = estimateModelMemoryMb({ parameterBillions: 7.6, quantization: "Q4_K_M", contextTokens: 2048 });
  assert.ok(shortCtx.kvCacheMb < q4.kvCacheMb);
  const unknownQuant = estimateModelMemoryMb({ parameterBillions: 7.6, quantization: "made-up", contextTokens: 4096 });
  assert.equal(unknownQuant.weightsMb, q4.weightsMb, "unknown quantisation falls back to Q4_K_M");
  assert.equal(estimateModelMemoryMb({ parameterBillions: 0 }), null);
  assert.equal(estimateModelMemoryMb({ parameterBillions: "many" }), null);
  assert.equal(estimateModelMemoryMb({}), null);
});

test("fitCheck reports good, tight, too-large and unknown honestly", () => {
  const usable16 = usableRamMb(16384);
  assert.equal(usable16, 13312);
  assert.equal(usableRamMb(null), null);
  assert.equal(usableRamMb(2000), 0);

  const good = fitCheck({ sizeBytes: 4.7 * 1024 ** 3, totalRamMb: 16384 });
  assert.equal(good.fits, true);
  assert.equal(good.level, "good");
  assert.equal(good.usableMb, 13312);
  assert.ok(good.estimateMb > good.weightsMb);
  assert.ok(good.notes.length > 0);

  const tight = fitCheck({ sizeBytes: 3.5 * 1024 ** 3, totalRamMb: 8000 });
  assert.equal(tight.usableMb, 4928);
  assert.equal(tight.fits, true);
  assert.equal(tight.level, "tight");

  const large = fitCheck({ sizeBytes: 4 * 1024 ** 3, totalRamMb: 6000 });
  assert.equal(large.fits, false);
  assert.equal(large.level, "too-large");

  const unknownRam = fitCheck({ sizeBytes: 4 * 1024 ** 3, totalRamMb: null });
  assert.equal(unknownRam.fits, null);
  assert.equal(unknownRam.level, "unknown");
  assert.match(unknownRam.notes.join(" "), /RAM is not known/i);

  const unknownSize = fitCheck({ totalRamMb: 16384 });
  assert.equal(unknownSize.fits, null);
  assert.equal(unknownSize.level, "unknown");
});

test("scoreModel and selectModel use capabilities, memory fit and measurements", () => {
  const researchTask = classifyTask("Research the latest battery technology");
  const toolModel = { id: "m-tools", sizeBytes: 4.7 * 1024 ** 3, contextLength: 32768, capabilities: { tools: true, vision: false, thinking: false, completion: true } };
  const smallModel = { id: "m-small", sizeBytes: 0.8 * 1024 ** 3, contextLength: 4096, capabilities: { tools: false, vision: false, thinking: false, completion: true } };
  const visionModel = { id: "m-vision", sizeBytes: 4.7 * 1024 ** 3, contextLength: 8192, capabilities: { tools: false, vision: true, thinking: false, completion: true } };
  const embedModel = { id: "m-embed", sizeBytes: 0.3 * 1024 ** 3, capabilities: { embedding: true, completion: false } };

  const toolScore = scoreModel(toolModel, researchTask, { ramMb: 16384 });
  const smallScore = scoreModel(smallModel, researchTask, { ramMb: 16384 });
  assert.ok(toolScore.score > smallScore.score, `${toolScore.score} > ${smallScore.score}`);
  assert.ok(toolScore.reasons.some((reason) => /tool/i.test(reason)));
  assert.equal(scoreModel(embedModel, researchTask, { ramMb: 16384 }).score, 0);

  const imageTask = classifyTask("What is in this image?", { hasImage: true });
  assert.ok(scoreModel(visionModel, imageTask, { ramMb: 16384 }).score > scoreModel(toolModel, imageTask, { ramMb: 16384 }).score);

  const measured = { byModel: { "m-small": { passRate: 0.9, tokensPerSecond: 40, latencyMs: 1500 } } };
  const measuredScore = scoreModel(smallModel, classifyTask("What is 17 * 23?"), { measured, ramMb: 16384 });
  assert.ok(measuredScore.reasons.some((reason) => /measured pass rate 90%/.test(reason)));
  assert.ok(measuredScore.score > 50);

  const tooLarge = scoreModel({ id: "m-huge", sizeBytes: 40 * 1024 ** 3, capabilities: { completion: true } }, researchTask, { ramMb: 16384 });
  assert.ok(tooLarge.reasons.some((reason) => /does not fit/i.test(reason)));
  assert.ok(tooLarge.score < scoreModel(toolModel, researchTask, { ramMb: 16384 }).score);

  const models = [smallModel, toolModel, visionModel, embedModel];
  const auto = selectModel({ taskInfo: researchTask, models, measured: { ramMb: 16384 } });
  assert.equal(auto.id, "m-tools");
  assert.equal(auto.reason, "task-fit");

  const manual = selectModel({ taskInfo: researchTask, models, mode: "manual", manualModel: "m-small" });
  assert.equal(manual.id, "m-small");
  assert.equal(manual.reason, "manual");

  const manualMissing = selectModel({ taskInfo: researchTask, models: [smallModel, toolModel], mode: "manual", manualModel: "gone" });
  assert.equal(manualMissing.reason, "manual");
  assert.equal(manualMissing.id, "gone");
  assert.equal(manualMissing.listed, false);
  const manualEmpty = selectModel({ taskInfo: researchTask, models: [], mode: "manual", manualModel: "typed-model" });
  assert.equal(manualEmpty.id, "typed-model");
  assert.equal(manualEmpty.reason, "manual");

  const single = selectModel({ taskInfo: researchTask, models: [smallModel] });
  assert.equal(single.reason, "best-available");
  assert.deepEqual(selectModel({ taskInfo: researchTask, models: [] }), { model: null, id: "", reason: "no-models" });
});

test("recommendModels gives honest memory classes with and without RAM data", () => {
  const unknown = recommendModels({});
  assert.equal(unknown.length, 4);
  assert.ok(unknown.every((item) => item.fits === null));
  assert.ok(unknown.every((item) => item.memoryMb > 0 && item.class && item.quant === "Q4_K_M"));
  assert.deepEqual(unknown.map((item) => item.class), ["1B–2B", "3B–4B", "7B–8B", "13B–14B"]);

  const sixteen = recommendModels({ totalRamMb: 16384 });
  assert.equal(sixteen[2].fits, true, "8B fits 16 GB");
  assert.equal(sixteen[3].fits, true, "14B fits 16 GB after the reserve");
  assert.ok(sixteen[0].memoryMb < sixteen[2].memoryMb);

  const eight = recommendModels({ totalRamMb: 8192 });
  assert.equal(eight[0].fits, true);
  assert.equal(eight[2].fits, false, "8B does not fit 8 GB after the reserve");
});

/* ------------------------------ hardware ------------------------------ */

test("getBrowserHardware reports only what the browser exposes", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { value: { hardwareConcurrency: 12, deviceMemory: 8 }, configurable: true });
  try {
    assert.deepEqual(getBrowserHardware(), { cpus: 12, totalRamGbEstimate: 8, ramSource: "browser", os: "browser", gpu: null });
    Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
    assert.deepEqual(getBrowserHardware(), { cpus: null, totalRamGbEstimate: null, ramSource: "none", os: "browser", gpu: null });
    assert.equal(getGpuHint(), null, "no document means no GPU hint");
  } finally {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else delete globalThis.navigator;
  }
});

test("getHardwareInfo merges system data over browser hints and stays null when unknown", async () => {
  const commands = [];
  const info = await getHardwareInfo({
    invoke: async (command) => {
      commands.push(command);
      return { os: "windows", arch: "x86_64", cpus: 16, totalRamMb: 16384, availableRamMb: 9000, appVersion: "2.5.4" };
    },
  });
  assert.deepEqual(commands, ["refine_system_info"]);
  assert.equal(info.cpus, 16);
  assert.equal(info.totalRamMb, 16384);
  assert.equal(info.availableRamMb, 9000);
  assert.equal(info.ramSource, "system");
  assert.equal(info.os, "windows");
  assert.equal(info.arch, "x86_64");
  assert.equal(info.appVersion, "2.5.4");
  assert.equal(info.python, null);

  const fallback = await getHardwareInfo({ invoke: async () => { throw new Error("NO_DESKTOP"); } });
  assert.equal(fallback.ramSource, "none");
  assert.equal(fallback.totalRamMb, null);
  assert.equal(fallback.availableRamMb, null);
  assert.match(fallback.notes.join(" "), /not known/i);

  assert.equal(await getSystemInfo(async () => { throw new Error("nope"); }), null);
  assert.equal(await getSystemInfo(null), null);
  assert.equal(hardwareUsableRamMb(16384), 13312);
  assert.equal(hardwareUsableRamMb(null), null);
  assert.equal(hardwareUsableRamMb(16384, { reservedMb: 4096 }), 12288);
});

test("assessHardware gives plain-language categories from real RAM only", () => {
  const unknown = assessHardware({});
  assert.equal(unknown.level, "unknown");
  assert.match(unknown.title, /partly known/i);
  const small = assessHardware({ totalRamMb: 4096, cpus: 4 });
  assert.equal(small.level, "limited");
  assert.equal(small.usableRamMb, 1024);
  assert.equal(small.gpuVramMb, null, "GPU memory is not invented");
  assert.equal(small.storageFreeMb, null, "free disk space is not invented");
  const eight = assessHardware({ totalRamMb: 8192, cpus: 8 });
  assert.equal(eight.level, "light");
  assert.match(eight.detail, /sensible upper limit/i);
  const sixteen = assessHardware({ totalRamMb: 16077, cpus: 12, gpu: { name: "Intel UHD Graphics", source: "webgl" } });
  assert.equal(sixteen.level, "moderate");
  assert.equal(sixteen.gpu, "Intel UHD Graphics");
  assert.match(sixteen.detail, /4B model.*fits comfortably/i);
  assert.equal(assessHardware({ totalRamMb: 16384 }).level, "moderate");
  assert.equal(assessHardware({ totalRamMb: 32768 }).level, "large");
  for (const item of [unknown, small, eight, sixteen]) {
    assert.doesNotMatch(item.detail, /tokens per second|tok\/s/i, "no speed promise is made");
  }
});

/* --------------------------- desktop HTTP bridge --------------------------- */

test("remote providers use the Rust refine_http bridge in the desktop app", async () => {
  const calls = [];
  const invoke = async (command, payload) => {
    calls.push({ command, payload });
    return { ok: true, status: 200, body: JSON.stringify({ choices: [{ message: { role: "assistant", content: "From bridge" }, finish_reason: "stop" }], usage: { prompt_tokens: 4, completion_tokens: 2 } }), truncated: false, finalUrl: payload.url };
  };
  const provider = createProvider({ kind: "custom", endpoint: "https://models.example.test/v1", model: "m1", apiKey: "secret-key" }, { invoke });
  const answer = await provider.chat({ messages: [{ role: "user", content: "hi" }], stream: false });
  assert.equal(answer.text, "From bridge");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, "refine_http");
  assert.equal(calls[0].payload.url, "https://models.example.test/v1/chat/completions");
  assert.equal(calls[0].payload.method, "POST");
  assert.equal(calls[0].payload.allowLocal, false);
  assert.equal(calls[0].payload.headers.Authorization, "Bearer secret-key");
  assert.equal(calls[0].payload.headers["Content-Type"], "application/json");
  assert.equal(calls[0].payload.timeoutMs, 180000);
  assert.equal(JSON.parse(calls[0].payload.body).model, "m1");

  const errorProvider = createProvider({ kind: "custom", endpoint: "https://models.example.test/v1", model: "m1" }, {
    invoke: async () => { throw { code: "URL_BLOCKED", message: "Private and local network addresses are blocked for web requests." }; },
  });
  await assert.rejects(() => errorProvider.chat({ messages: [{ role: "user", content: "hi" }], stream: false }), (error) => error.code === "network" && /blocked/.test(error.message));
});

test("local providers stream with fetch and fall back to the bridge when the webview blocks fetch", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  try {
    const sse = [
      'data: {"choices":[{"delta":{"content":"Local via bridge"}}]}',
      '',
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}',
      '',
      'data: {"choices":[],"usage":{"prompt_tokens":5,"completion_tokens":2,"total_tokens":7}}',
      '',
      'data: [DONE]',
      '',
    ].join("\n") + "\n";
    const invoke = async (command, payload) => {
      calls.push({ command, payload });
      return { ok: true, status: 200, body: sse, truncated: false, finalUrl: payload.url };
    };
    const provider = createProvider({ kind: "native", endpoint: "http://127.0.0.1:18080/v1", apiKey: "session-key", model: "qwen3.5-4b" }, { invoke });
    const answer = await provider.chat({ messages: [{ role: "user", content: "hi" }], stream: true });
    assert.equal(answer.text, "Local via bridge");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].command, "refine_http");
    assert.equal(calls[0].payload.allowLocal, true);
    assert.equal(calls[0].payload.url, "http://127.0.0.1:18080/v1/chat/completions");
    assert.equal(calls[0].payload.method, "POST");
    assert.equal(calls[0].payload.headers.Authorization, "Bearer session-key");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("chat accepts a per-request model override and refuses a missing model", async () => {
  const bodies = [];
  const fetchImpl = async (url, init) => {
    bodies.push({ url: String(url), body: init && init.body ? JSON.parse(init.body) : null });
    return new Response(JSON.stringify({ model: "qwen3.5-4b", choices: [{ message: { role: "assistant", content: "ok" }, finish_reason: "stop" }] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const provider = createProvider({ kind: "native", endpoint: "http://127.0.0.1:18080/v1", apiKey: "k", model: "" }, { fetchImpl });
  const answer = await provider.chat({ model: "qwen3.5-4b", messages: [{ role: "user", content: "hi" }], stream: false });
  assert.equal(answer.text, "ok");
  assert.equal(bodies[0].url, "http://127.0.0.1:18080/v1/chat/completions");
  assert.equal(bodies[0].body.model, "qwen3.5-4b");
  await assert.rejects(() => provider.chat({ messages: [{ role: "user", content: "hi" }], stream: false }), (error) => error.code === "invalid" && /Choose a model first/.test(error.message));
});
