// Refine AI 6 — image attachments.
// Validation and preprocessing are real. Capability checks never pretend that
// a text-only model can see: an image is sent only to an external model whose
// discovered metadata reports vision support, and only then as a standard
// OpenAI-style image content part. The built-in Qwen3.5-4B model is text-only.

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = Object.freeze(["image/jpeg", "image/png", "image/webp", "image/gif"]);
export const MAX_IMAGE_EDGE = 1280;
export const JPEG_QUALITY = 0.82;
// The desktop bridge rejects HTTP bodies over 1,000,000 bytes (Rust
// MAX_HTTP_BODY). Base64 adds about 4/3 to the JPEG size and the prompt,
// system text and history travel in the same JSON body, so the prepared data
// URL is capped below that limit. If the first encode is larger, the image is
// re-encoded at lower quality and then smaller edges until it fits.
export const MAX_IMAGE_DATA_URL_CHARS = 520000;
export const EDGE_LADDER = Object.freeze([MAX_IMAGE_EDGE, 1024, 800, 640]);
export const QUALITY_LADDER = Object.freeze([JPEG_QUALITY, 0.72, 0.62, 0.52]);
// A decoded image is held in memory at full size before it is scaled down.
// Very large images (decompression bombs) are refused before that happens.
export const MAX_IMAGE_PIXELS = 40 * 1000 * 1000;

/** True when the image dimensions are invalid or above the safe pixel cap. */
export function imageTooLarge(width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return true;
  return w * h > MAX_IMAGE_PIXELS;
}

/** True when a prepared image data URL fits inside the request payload cap. */
export function fitsImagePayload(dataUrl) {
  return typeof dataUrl === "string" && dataUrl.length > 0 && dataUrl.length <= MAX_IMAGE_DATA_URL_CHARS;
}

function mimeFromName(name) {
  const lower = String(name || "").toLowerCase();
  if (/\.jpe?g$/.test(lower)) return "image/jpeg";
  if (/\.png$/.test(lower)) return "image/png";
  if (/\.webp$/.test(lower)) return "image/webp";
  if (/\.gif$/.test(lower)) return "image/gif";
  return "";
}

/**
 * Check one chosen file before it is read. Returns { ok, error, name, type, size }.
 * The MIME type and the extension must both be an accepted image kind, so a
 * renamed non-image file is rejected before any decoder sees it.
 */
export function validateImageFile(file) {
  if (!file || typeof file !== "object") return { ok: false, error: "Choose an image file.", name: "", type: "", size: 0 };
  const name = String(file.name || "image");
  const declared = String(file.type || "").toLowerCase();
  const fromName = mimeFromName(name);
  const size = Number(file.size) || 0;
  if (declared && !ALLOWED_IMAGE_TYPES.includes(declared)) {
    return { ok: false, error: `${declared} is not supported. Choose a JPEG, PNG, WebP or GIF image.`, name, type: declared, size };
  }
  if (!declared && !fromName) {
    return { ok: false, error: "Only JPEG, PNG, WebP or GIF images are supported.", name, type: "", size };
  }
  if (fromName && declared && fromName !== declared) {
    return { ok: false, error: "The file name and its type do not match. Choose a real JPEG, PNG, WebP or GIF image.", name, type: declared, size };
  }
  if (size <= 0) return { ok: false, error: "The image file is empty or could not be read.", name, type: declared || fromName, size };
  if (size > MAX_IMAGE_BYTES) {
    return { ok: false, error: `The image is ${(size / (1024 * 1024)).toFixed(1)} MB. Choose an image under 4 MB.`, name, type: declared || fromName, size };
  }
  return { ok: true, error: "", name, type: declared || fromName, size };
}

/** True only when the model metadata explicitly reports vision support. */
export function modelSupportsVision(model) {
  return Boolean(model && model.capabilities && model.capabilities.vision === true);
}

/**
 * Decide whether the current selection may receive an image. This is the one
 * gate used before any image data leaves the composer.
 * Returns { ok, reason, message, model? }.
 */
export function imageCapability({ engine = "native", modelId = "", discovered = [] } = {}) {
  if (engine === "native") {
    return {
      ok: false, reason: "text-only",
      message: "Image understanding is not available with the built-in model: Qwen3.5-4B is text-only, so the image was not sent. Remove the image to ask a text question, or switch to an external provider with a vision-capable model in Models.",
    };
  }
  const list = Array.isArray(discovered) ? discovered : [];
  const wanted = String(modelId || "").trim();
  const matched = list.find((model) => model && String(model.id || "") === wanted) || null;
  const visionModels = list.filter((model) => modelSupportsVision(model)).map((model) => String(model.id));
  const offer = visionModels.length
    ? ` Vision-capable models from your last discovery: ${visionModels.slice(0, 3).join(", ")}.`
    : " No vision-capable model is known yet; press Discover models in Models, or check your provider's model list.";
  if (!matched) {
    return {
      ok: false, reason: "unverified",
      message: `Refine AI 6 has not verified whether the selected external model accepts images, so the image was not sent. Press Discover models in Models first.${offer}`,
    };
  }
  if (!modelSupportsVision(matched)) {
    return {
      ok: false, reason: "no-vision",
      message: `The selected model (${matched.id}) does not report image support, so the image was not sent.${offer}`,
    };
  }
  return { ok: true, reason: "vision", model: matched.id, message: "" };
}

/**
 * Build an OpenAI-style user content array with the text and one image part
 * per prepared attachment. Invalid data URLs are skipped, never guessed.
 */
export function imageMessageContent(prompt, images = []) {
  const parts = [{ type: "text", text: String(prompt || "").trim() || "Describe this image." }];
  for (const image of Array.isArray(images) ? images : []) {
    const url = image && typeof image.dataUrl === "string" ? image.dataUrl : "";
    if (!/^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(url)) continue;
    parts.push({ type: "image_url", image_url: { url } });
  }
  return parts;
}

/**
 * Read, validate and downscale one image in the browser. The original file is
 * never changed. The result is a JPEG data URL with a white background behind
 * transparent pixels, no larger than 1280 px on its longest edge and no longer
 * than MAX_IMAGE_DATA_URL_CHARS characters so the request fits the bridge.
 */
export function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const check = validateImageFile(file);
    if (!check.ok) { reject(new Error(check.error)); return; }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The image could not be read."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("The image could not be decoded. It may be corrupt or not a real image."));
      img.onload = () => {
        try {
          if (!img.width || !img.height) throw new Error("The image has no pixels.");
          if (imageTooLarge(img.width, img.height)) throw new Error("The image is too large to open safely (over 40 megapixels). Choose a smaller image.");
          const longest = Math.max(img.width, img.height);
          for (const maxEdge of EDGE_LADDER) {
            const scale = Math.min(1, maxEdge / longest);
            const width = Math.max(1, Math.round(img.width * scale));
            const height = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("This device could not prepare the image.");
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            for (const quality of QUALITY_LADDER) {
              const dataUrl = canvas.toDataURL("image/jpeg", quality);
              if (!/^data:image\/jpeg;base64,/.test(dataUrl)) throw new Error("The image could not be prepared.");
              if (fitsImagePayload(dataUrl)) {
                resolve({ dataUrl, name: check.name, type: "image/jpeg", width, height, bytes: Math.round((dataUrl.length * 3) / 4) });
                return;
              }
            }
          }
          reject(new Error("The image is too detailed to send safely. Choose a smaller or simpler image."));
        } catch (error) {
          reject(error instanceof Error ? error : new Error("The image could not be prepared."));
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}
