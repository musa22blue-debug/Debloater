import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MAX_IMAGE_BYTES, ALLOWED_IMAGE_TYPES, validateImageFile, modelSupportsVision,
  imageCapability, imageMessageContent, MAX_IMAGE_DATA_URL_CHARS, EDGE_LADDER,
  QUALITY_LADDER, fitsImagePayload, imageTooLarge, MAX_IMAGE_PIXELS,
} from "../js/refine6/attachments.js";
import { runAgent } from "../js/refine6/agent.js";

const DATA_URL = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";

test("image validation accepts the four real image types and rejects the rest", () => {
  assert.deepEqual([...ALLOWED_IMAGE_TYPES], ["image/jpeg", "image/png", "image/webp", "image/gif"]);
  for (const [name, type] of [["photo.jpg", "image/jpeg"], ["shot.png", "image/png"], ["pic.webp", "image/webp"], ["anim.gif", "image/gif"]]) {
    const ok = validateImageFile({ name, type, size: 1200 });
    assert.equal(ok.ok, true, name);
    assert.equal(ok.type, type);
    assert.equal(ok.size, 1200);
  }
  const renamedPng = validateImageFile({ name: "shot.png", type: "image/png", size: 50 });
  assert.equal(renamedPng.ok, true);
  const guessed = validateImageFile({ name: "photo.jpeg", type: "", size: 50 });
  assert.equal(guessed.ok, true, "a missing MIME type can be read from a correct extension");
  assert.equal(guessed.type, "image/jpeg");

  const pdf = validateImageFile({ name: "notes.pdf", type: "application/pdf", size: 100 });
  assert.equal(pdf.ok, false);
  assert.match(pdf.error, /application\/pdf is not supported/);
  const svg = validateImageFile({ name: "drawing.svg", type: "image/svg+xml", size: 100 });
  assert.equal(svg.ok, false, "SVG can carry scripts and is not accepted as an image");
  const noType = validateImageFile({ name: "file.bin", type: "", size: 100 });
  assert.equal(noType.ok, false);
  const mismatch = validateImageFile({ name: "photo.jpg", type: "image/png", size: 100 });
  assert.equal(mismatch.ok, false);
  assert.match(mismatch.error, /do not match/);
  const empty = validateImageFile({ name: "empty.png", type: "image/png", size: 0 });
  assert.equal(empty.ok, false);
  assert.match(empty.error, /empty/);
  const huge = validateImageFile({ name: "huge.png", type: "image/png", size: MAX_IMAGE_BYTES + 1 });
  assert.equal(huge.ok, false);
  assert.match(huge.error, /under 4 MB/);
  assert.equal(validateImageFile(null).ok, false);
});

test("vision support is only claimed when the model metadata says so", () => {
  assert.equal(modelSupportsVision({ id: "vision-model", capabilities: { vision: true } }), true);
  assert.equal(modelSupportsVision({ id: "text-model", capabilities: { vision: false } }), false);
  assert.equal(modelSupportsVision({ id: "unknown-model" }), false);
  assert.equal(modelSupportsVision(null), false);
});

test("the image gate refuses text-only and unverified models and names a vision model when known", () => {
  const native = imageCapability({ engine: "native" });
  assert.equal(native.ok, false);
  assert.equal(native.reason, "text-only");
  assert.match(native.message, /Qwen3\.5-4B is text-only/);
  assert.match(native.message, /image was not sent/);

  const discovered = [
    { id: "small-text", capabilities: { vision: false, tools: true } },
    { id: "vl-7b", capabilities: { vision: true, tools: true } },
  ];
  const unverified = imageCapability({ engine: "provider", modelId: "small-text", discovered: [] });
  assert.equal(unverified.ok, false);
  assert.equal(unverified.reason, "unverified");
  assert.match(unverified.message, /not sent/);

  const textOnly = imageCapability({ engine: "provider", modelId: "small-text", discovered });
  assert.equal(textOnly.ok, false);
  assert.equal(textOnly.reason, "no-vision");
  assert.match(textOnly.message, /does not report image support/);
  assert.match(textOnly.message, /vl-7b/, "an available vision model is offered");

  const wrongModel = imageCapability({ engine: "provider", modelId: "typed-by-hand", discovered });
  assert.equal(wrongModel.ok, false, "a typed model name that was not discovered is not verified");
  assert.match(wrongModel.message, /vl-7b/);

  const vision = imageCapability({ engine: "provider", modelId: "vl-7b", discovered });
  assert.equal(vision.ok, true);
  assert.equal(vision.reason, "vision");
  assert.equal(vision.model, "vl-7b");
  assert.equal(vision.message, "");
});

test("image message content uses OpenAI-style parts and skips invalid data", () => {
  const parts = imageMessageContent("What is in this screenshot?", [{ dataUrl: DATA_URL }]);
  assert.equal(parts.length, 2);
  assert.deepEqual(parts[0], { type: "text", text: "What is in this screenshot?" });
  assert.deepEqual(parts[1], { type: "image_url", image_url: { url: DATA_URL } });
  const emptyPrompt = imageMessageContent("", [{ dataUrl: DATA_URL }]);
  assert.equal(emptyPrompt[0].text, "Describe this image.");
  const rejected = imageMessageContent("Look", [
    { dataUrl: "javascript:alert(1)" },
    { dataUrl: "data:text/html;base64,AAAA" },
    { dataUrl: "https://example.com/image.png" },
    { dataUrl: "data:image/svg+xml;base64,AAAA" },
    {},
  ]);
  assert.equal(rejected.length, 1, "only a real base64 image data URL becomes an image part");
});

test("an image content array reaches the provider unchanged", async () => {
  let seen = null;
  const provider = {
    id: "stub", label: "Stub provider", capabilities: { tools: false },
    async chat({ messages }) {
      seen = messages;
      return { text: "A white cat.", toolCalls: [], usage: { prompt: 10, completion: 4, total: 14 }, finishReason: "stop", latencyMs: 1 };
    },
  };
  const content = imageMessageContent("What is this?", [{ dataUrl: DATA_URL }]);
  const result = await runAgent({ prompt: content, history: [], system: "Be brief.", provider, model: "vl-7b", maxTokens: 100 });
  assert.equal(result.text, "A white cat.");
  assert.ok(Array.isArray(seen), "the provider received messages");
  assert.equal(seen[0].role, "system");
  const user = seen[seen.length - 1];
  assert.equal(user.role, "user");
  assert.ok(Array.isArray(user.content));
  assert.deepEqual(user.content[1], { type: "image_url", image_url: { url: DATA_URL } });
});

test("the studio keeps the attachment on refusal and never sends images to the built-in model", () => {
  const studio = readFileSync(new URL("../js/refine6/studio.js", import.meta.url), "utf8");
  assert.match(studio, /from "\.\/attachments\.js"/);
  assert.match(studio, /imageCapability\(\{ engine, modelId: settings\.provider\.model/);
  assert.match(studio, /S\.chat\.attachError = gate\.message;\s*\n\s*renderChatAttachment\(\);\s*\n\s*if \(input\) input\.focus\(\);\s*\n\s*return;/, "a refused image keeps the composer entry and stops the send");
  assert.match(studio, /imageMessageContent\(prompt, \[attachment\]\)/);
  assert.match(studio, /sent to \$\{provider\.label\} \(\$\{chosen\.id\}\) with this message/, "external image sends are disclosed in the message");
  assert.match(studio, /id="r6ImageInput" accept="image\/jpeg,image\/png,image\/webp,image\/gif"/);
  assert.match(studio, /data-act="chat-unattach"/);
  const attachments = readFileSync(new URL("../js/refine6/attachments.js", import.meta.url), "utf8");
  assert.match(attachments, /export function readImageFile/, "read and downscale live in the attachments module");
  assert.match(attachments, /MAX_IMAGE_EDGE = 1280/);
  assert.match(attachments, /JPEG_QUALITY = 0\.82/);
  assert.match(attachments, /for \(const quality of QUALITY_LADDER\)/, "quality is lowered until the payload fits");
  assert.match(attachments, /for \(const maxEdge of EDGE_LADDER\)/, "edge is lowered when quality alone is not enough");
  assert.match(attachments, /if \(fitsImagePayload\(dataUrl\)\)/);
  assert.match(studio, /data-act="chat-attach"/, "the attach control is a real button in the tab order");
  assert.match(studio, /case "chat-attach":/, "the attach button opens the file picker");
  assert.match(studio, /if \(!fitsImagePayload\(attachment\.dataUrl\)\)/, "oversized prepared images are refused before sending");
  assert.doesNotMatch(studio, /<label class="r6-attach-btn"/, "the old non-focusable label wrapper is gone");
  const panel = readFileSync(new URL("../js/refine.js", import.meta.url), "utf8");
  assert.match(panel, /function readImage\(file\) \{\s*return readImageFile\(file\);\s*\}/, "the side panel reuses the validated reader");
  assert.doesNotMatch(panel, /file\.type\.startsWith\("image\/"\)/, "the side panel no longer accepts any image type");
});

test("prepared image data URLs stay under the desktop bridge body limit", () => {
  // Rust MAX_HTTP_BODY is 1,000,000 bytes; base64 adds 4/3, and prompt and
  // history share the JSON body, so the data URL cap leaves real headroom.
  assert.ok(MAX_IMAGE_DATA_URL_CHARS <= 600000, "cap leaves at least ~400 KB for prompt, tools and history");
  assert.deepEqual([...EDGE_LADDER], [1280, 1024, 800, 640], "edge ladder starts at the documented limit");
  assert.deepEqual([...QUALITY_LADDER], [0.82, 0.72, 0.62, 0.52], "quality ladder starts at JPEG_QUALITY");
  assert.equal(fitsImagePayload("data:image/jpeg;base64," + "A".repeat(1000)), true);
  const prefix = "data:image/jpeg;base64,";
  assert.equal(fitsImagePayload(prefix + "A".repeat(MAX_IMAGE_DATA_URL_CHARS - prefix.length)), true);
  assert.equal(fitsImagePayload(prefix + "A".repeat(MAX_IMAGE_DATA_URL_CHARS - prefix.length + 1)), false);
  assert.equal(fitsImagePayload(""), false);
  assert.equal(fitsImagePayload(null), false);
  const rust = readFileSync(new URL("../src-tauri/src/refine.rs", import.meta.url), "utf8");
  assert.match(rust, /pub const MAX_HTTP_BODY: usize = 1_000_000;/);
  assert.ok(MAX_IMAGE_DATA_URL_CHARS < 1_000_000, "the JS cap is below the Rust body limit");
});

test("image dimension guard rejects empty and oversized images before decoding", () => {
  assert.equal(imageTooLarge(0, 100), true);
  assert.equal(imageTooLarge(1280, 720), false);
  assert.equal(imageTooLarge(8000, 6000), true, "48 megapixels is over the 40 megapixel cap");
  assert.equal(imageTooLarge(MAX_IMAGE_PIXELS / 100, 100), false, "exactly at the cap is allowed");
  assert.equal(imageTooLarge(NaN, 100), true);
  const source = readFileSync(new URL("../js/refine6/attachments.js", import.meta.url), "utf8");
  assert.match(source, /imageTooLarge\(img\.width, img\.height\)/, "the reader applies the guard to decoded images");
});
