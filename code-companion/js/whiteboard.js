// Lesson whiteboard: sketch with a mouse, pen or finger. Draw, erase, undo,
// clear and save a PNG. Strokes stay in this browser, saved per lesson.
import { icon, toast, trap } from "./util.js";

const STORE_KEY = "python-studio.board.v1";
const MAX_HISTORY = 30;
const MAX_STROKES = 120;
const MAX_POINTS = 600;
const SAVE_BUDGETS = [[MAX_STROKES, MAX_POINTS], [90, 420], [60, 260], [36, 140], [20, 80]];
const PAPER = "#fdfbf6";
const INK = "#221c3a";
const PALETTE = [
  { name: "Ink", value: INK },
  { name: "Violet", value: "#6c5cf6" },
  { name: "Coral", value: "#e8592a" },
  { name: "Teal", value: "#0b9a84" },
  { name: "Pink", value: "#d83f7d" },
];
const SIZES = [
  { name: "Fine", value: 3 },
  { name: "Medium", value: 6 },
  { name: "Bold", value: 11 },
];

function loadAll() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

function saveAll(data) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

function finiteNumber(value) {
  if (value === null || value === "" || typeof value === "boolean") return NaN;
  return Number(value);
}

const clamp01 = (value) => {
  const number = finiteNumber(value);
  return Number.isFinite(number) ? Math.min(1, Math.max(0, Math.round(number * 10000) / 10000)) : 0;
};

function limitPoints(points, maxPoints) {
  if (points.length <= maxPoints) return points;
  const out = [];
  const step = points.length / maxPoints;
  for (let i = 0; i < maxPoints; i += 1) out.push(points[Math.floor(i * step)]);
  out[out.length - 1] = points[points.length - 1];
  return out;
}

/** Clean saved or incoming strokes so bad data can never break the board. */
export function sanitizeStrokes(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((stroke) => stroke && typeof stroke === "object")
    .map((stroke) => {
      const raw = Array.isArray(stroke.p) ? stroke.p : [];
      const points = raw
        .filter((point) => Array.isArray(point) && point.length >= 2 && Number.isFinite(finiteNumber(point[0])) && Number.isFinite(finiteNumber(point[1])))
        .map((point) => [clamp01(point[0]), clamp01(point[1])]);
      return {
        c: /^#[0-9a-f]{6}$/i.test(stroke.c || "") ? stroke.c : INK,
        w: Number.isFinite(finiteNumber(stroke.w)) ? Math.min(48, Math.max(1, Number(stroke.w))) : 6,
        e: stroke.e ? 1 : 0,
        p: limitPoints(points, MAX_POINTS),
      };
    })
    .filter((stroke) => stroke.p.length > 0)
    .slice(-MAX_STROKES);
}

function shrinkStrokes(list, maxStrokes, maxPoints) {
  return list.slice(-maxStrokes).map((stroke) => ({ ...stroke, p: limitPoints(stroke.p, maxPoints) }));
}

/** True when this lesson already has a valid saved sketch on this device. */
export function hasSketch(lessonId) {
  return sanitizeStrokes(loadAll()[lessonId]).length > 0;
}

export function openWhiteboard({ lesson, trigger = null, onChange = null } = {}) {
  if (!lesson) return () => {};
  const host = document.getElementById("modalRoot");
  if (!host) return () => {};
  document.querySelectorAll(".tool-overlay").forEach((node) => node.__closeTool?.());

  let strokes = sanitizeStrokes(loadAll()[lesson.id]);
  let undoStack = [];
  let color = INK;
  let size = SIZES[1].value;
  let eraser = false;
  let active = null;
  let drawFrame = 0;
  let cssW = 0;
  let cssH = 0;
  let dpr = 1;
  const prevOverflow = document.body.style.overflow;

  const overlay = document.createElement("div");
  overlay.className = "overlay tool-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "boardTitle");
  overlay.innerHTML = `
    <div class="tool-dialog glass-strong board-dialog" tabindex="-1">
      <div class="tool-head">
        <div class="tool-head-copy">
          <span class="tool-mark">${icon("palette")}</span>
          <div><h2 id="boardTitle">Whiteboard</h2><p>${lesson.id} · ${lesson.title}</p></div>
        </div>
        <button class="icon-btn" type="button" data-close aria-label="Close whiteboard" title="Close (Esc)">${icon("x")}</button>
      </div>
      <div class="board-bar">
        <div class="board-group" role="group" aria-label="Pen colour">
          ${PALETTE.map((item, index) => `<button type="button" class="wb-swatch ${index === 0 ? "active" : ""}" style="--swatch:${item.value}" data-color="${item.value}" aria-label="${item.name} pen" aria-pressed="${index === 0}" title="${item.name}"></button>`).join("")}
          <button type="button" class="board-tool eraser" data-eraser aria-pressed="false" aria-label="Eraser" title="Eraser">${icon("eraser")} <span>Eraser</span></button>
        </div>
        <div class="board-group" role="group" aria-label="Pen size">
          ${SIZES.map((item, index) => `<button type="button" class="size-btn ${index === 1 ? "active" : ""}" data-size="${item.value}" aria-label="${item.name} pen" aria-pressed="${index === 1}" title="${item.name}"><i style="width:${item.value + 2}px;height:${item.value + 2}px"></i></button>`).join("")}
        </div>
        <div class="board-actions">
          <button type="button" class="board-act" data-undo disabled title="Undo last stroke">${icon("undo")} <span>Undo</span></button>
          <button type="button" class="board-act" data-clear disabled title="Clear the board">${icon("trash")} <span>Clear</span></button>
          <button type="button" class="board-act primary" data-png disabled title="Download as PNG">${icon("download")} <span>Save PNG</span></button>
        </div>
      </div>
      <div class="board-stage" data-stage>
        <canvas class="board-canvas" data-canvas aria-label="Whiteboard canvas. Draw with a mouse, pen or finger.">Your browser does not support the canvas element.</canvas>
        <div class="board-empty" data-empty><span class="be-ico">${icon("palette")}</span><b>Sketch the idea.</b><span>Use a mouse, pen or finger. Draw boxes, arrows and labels.</span></div>
      </div>
      <div class="board-foot">
        <span class="board-hint">${icon("bulb")} Draw the idea in your own words. It sticks better when you draw it.</span>
        <span class="board-status" data-status aria-live="polite"></span>
      </div>
    </div>`;
  host.appendChild(overlay);
  overlay.__closeTool = () => close();
  document.body.style.overflow = "hidden";

  const dialog = overlay.querySelector(".board-dialog");
  const canvas = overlay.querySelector("[data-canvas]");
  const ctx = canvas.getContext("2d");
  const stage = overlay.querySelector("[data-stage]");
  const emptyEl = overlay.querySelector("[data-empty]");
  const statusEl = overlay.querySelector("[data-status]");
  const undoBtn = overlay.querySelector("[data-undo]");
  const clearBtn = overlay.querySelector("[data-clear]");
  const pngBtn = overlay.querySelector("[data-png]");
  const eraserBtn = overlay.querySelector("[data-eraser]");

  const untrap = trap(overlay);
  const clone = (value) => JSON.parse(JSON.stringify(value));

  function paintTools() {
    overlay.querySelectorAll(".wb-swatch").forEach((button) => {
      const on = !eraser && button.dataset.color === color;
      button.classList.toggle("active", on);
      button.setAttribute("aria-pressed", String(on));
    });
    eraserBtn.classList.toggle("active", eraser);
    eraserBtn.setAttribute("aria-pressed", String(eraser));
    overlay.querySelectorAll(".size-btn").forEach((button) => {
      const on = Number(button.dataset.size) === size;
      button.classList.toggle("active", on);
      button.setAttribute("aria-pressed", String(on));
    });
  }

  function syncButtons() {
    const has = strokes.length > 0;
    emptyEl.hidden = has;
    undoBtn.disabled = undoStack.length === 0;
    clearBtn.disabled = !has;
    pngBtn.disabled = !has;
  }

  function persist(message = "") {
    const data = loadAll();
    for (const key of Object.keys(data)) {
      if (key !== lesson.id) data[key] = sanitizeStrokes(data[key]);
    }
    let saved = false;
    if (strokes.length) {
      for (const [maxStrokes, maxPoints] of SAVE_BUDGETS) {
        const candidate = shrinkStrokes(strokes, maxStrokes, maxPoints);
        data[lesson.id] = candidate;
        if (saveAll(data)) {
          strokes = candidate;
          saved = true;
          break;
        }
      }
      if (!saved) delete data[lesson.id];
    } else {
      delete data[lesson.id];
      saved = saveAll(data);
    }
    if (!saved) statusEl.textContent = "Could not save on this device";
    else if (message) statusEl.textContent = message;
    else statusEl.textContent = strokes.length ? "Saved on this device" : "Blank board";
    statusEl.classList.toggle("ok", saved && strokes.length > 0);
    syncButtons();
    onChange?.(saved ? strokes.length > 0 : hasSketch(lesson.id));
  }

  function drawStroke(stroke) {
    if (!ctx || !cssW || !cssH) return;
    const pts = stroke.p.map(([x, y]) => [x * cssW, y * cssH]);
    const lineWidth = Math.max(1, stroke.w || 6);
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.globalCompositeOperation = stroke.e ? "destination-out" : "source-over";
    ctx.strokeStyle = stroke.c;
    ctx.fillStyle = stroke.c;
    ctx.lineWidth = lineWidth;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0][0], pts[0][1], lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i += 1) {
      const [cx, cy] = pts[i];
      const [nx, ny] = pts[i + 1];
      ctx.quadraticCurveTo(cx, cy, (cx + nx) / 2, (cy + ny) / 2);
    }
    const lastPoint = pts[pts.length - 1];
    ctx.lineTo(lastPoint[0], lastPoint[1]);
    ctx.stroke();
    ctx.restore();
  }

  function drawAll() {
    drawFrame = 0;
    if (!ctx || !cssW || !cssH) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    for (const stroke of strokes) drawStroke(stroke);
  }

  function scheduleDraw() {
    if (drawFrame) return;
    drawFrame = window.requestAnimationFrame(drawAll);
  }

  function sizeCanvas() {
    const rect = stage.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    cssW = rect.width;
    cssH = rect.height;
    dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const width = Math.round(cssW * dpr);
    const height = Math.round(cssH * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    scheduleDraw();
  }

  function snapshot() {
    undoStack.push(clone(strokes));
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    syncButtons();
  }

  function pointFrom(event, rect = canvas.getBoundingClientRect()) {
    return [
      clamp01((event.clientX - rect.left) / (rect.width || 1)),
      clamp01((event.clientY - rect.top) / (rect.height || 1)),
    ];
  }

  function startStroke(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (!cssW || !cssH) sizeCanvas();
    if (!cssW || !cssH) return;
    event.preventDefault();
    snapshot();
    active = {
      c: color,
      w: eraser ? Math.max(18, size * 3) : size,
      e: eraser ? 1 : 0,
      p: [pointFrom(event)],
    };
    strokes.push(active);
    try { canvas.setPointerCapture(event.pointerId); } catch {}
    emptyEl.hidden = true;
    syncButtons();
    scheduleDraw();
  }

  function moveStroke(event) {
    if (!active) return;
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const coalesced = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : null;
    const events = coalesced && coalesced.length ? coalesced : [event];
    let last = active.p[active.p.length - 1];
    for (const item of events) {
      if (active.p.length >= MAX_POINTS) break;
      const point = pointFrom(item, rect);
      const dx = point[0] - last[0];
      const dy = point[1] - last[1];
      if (active.p.length > 1 && dx * dx + dy * dy < 0.000002) continue;
      active.p.push(point);
      last = point;
    }
    scheduleDraw();
  }

  function endStroke(event) {
    if (!active) return;
    active = null;
    try { canvas.releasePointerCapture?.(event.pointerId); } catch {}
    persist();
    scheduleDraw();
  }

  function keepFocus() {
    const active = document.activeElement;
    if (active && active !== document.body && overlay.contains(active) && !active.disabled) return;
    const target = !undoBtn.disabled ? undoBtn : !clearBtn.disabled ? clearBtn : overlay.querySelector(".wb-swatch.active") || eraserBtn || dialog;
    if (!target) return;
    try { target.focus({ preventScroll: true }); } catch { target.focus(); }
  }

  function undo() {
    if (!undoStack.length) return;
    strokes = undoStack.pop();
    persist("Undone");
    scheduleDraw();
    keepFocus();
  }

  function clearBoard() {
    if (!strokes.length) return;
    snapshot();
    active = null;
    strokes = [];
    persist("Board cleared");
    scheduleDraw();
    keepFocus();
  }

  function downloadPng() {
    if (!strokes.length || !canvas.width) return;
    const out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = canvas.height;
    const octx = out.getContext("2d");
    if (!octx) return;
    octx.fillStyle = PAPER;
    octx.fillRect(0, 0, out.width, out.height);
    const step = Math.max(16, Math.round((cssW / 28) * dpr));
    const dot = Math.max(1, 1.05 * dpr);
    octx.fillStyle = "rgba(34, 28, 58, 0.15)";
    for (let y = step / 2; y < out.height; y += step) {
      for (let x = step / 2; x < out.width; x += step) {
        octx.beginPath();
        octx.arc(x, y, dot, 0, Math.PI * 2);
        octx.fill();
      }
    }
    octx.drawImage(canvas, 0, 0);
    const filename = `whiteboard-${lesson.id.toLowerCase()}.png`;
    out.toBlob((blob) => {
      if (!blob) {
        toast("Could not make the PNG.", { kind: "bad" });
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2500);
      toast("Whiteboard image saved.", { kind: "good" });
    }, "image/png");
  }

  overlay.querySelectorAll(".wb-swatch").forEach((button) => {
    button.addEventListener("click", () => {
      color = button.dataset.color;
      eraser = false;
      paintTools();
    });
  });
  eraserBtn.addEventListener("click", () => {
    eraser = !eraser;
    paintTools();
  });
  overlay.querySelectorAll(".size-btn").forEach((button) => {
    button.addEventListener("click", () => {
      size = Number(button.dataset.size) || SIZES[1].value;
      paintTools();
    });
  });
  undoBtn.addEventListener("click", undo);
  clearBtn.addEventListener("click", clearBoard);
  pngBtn.addEventListener("click", downloadPng);
  overlay.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => close()));
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  canvas.addEventListener("pointerdown", startStroke);
  canvas.addEventListener("pointermove", moveStroke);
  canvas.addEventListener("pointerup", endStroke);
  canvas.addEventListener("pointercancel", endStroke);

  let observer = null;
  if (typeof window.ResizeObserver === "function") {
    observer = new ResizeObserver(() => sizeCanvas());
    observer.observe(stage);
  }
  window.addEventListener("resize", sizeCanvas);

  function onKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "Tab") event.stopPropagation();
  }
  document.addEventListener("keydown", onKey, true);

  let closedOnce = false;
  function close() {
    if (closedOnce) return;
    closedOnce = true;
    if (active) {
      active = null;
      persist();
    }
    if (drawFrame) window.cancelAnimationFrame(drawFrame);
    observer?.disconnect();
    window.removeEventListener("resize", sizeCanvas);
    document.removeEventListener("keydown", onKey, true);
    untrap();
    overlay.remove();
    document.body.style.overflow = prevOverflow;
    if (trigger && document.contains(trigger)) {
      try { trigger.focus({ preventScroll: true }); } catch { trigger.focus(); }
    }
  }

  paintTools();
  syncButtons();
  statusEl.textContent = strokes.length ? "Saved on this device" : "Blank board";
  statusEl.classList.toggle("ok", strokes.length > 0);
  overlay.querySelector("[data-close]")?.focus({ preventScroll: true });
  window.setTimeout(() => {
    if (closedOnce) return;
    sizeCanvas();
    dialog.focus({ preventScroll: true });
  }, 30);

  return close;
}
