// Lesson walkthrough player + curated video tab. Everything here works offline except the embeds.
import { CURATED_VIDEOS, PYTHON_DOCS } from "./data/course.js";
import { GODOT_DOCS, GODOT_LINKS, GODOT_MEDIA, GODOT_VIDEOS } from "./data/godot.js";
import { videosForLesson } from "./data/lesson-videos.js";
import { docsForLesson } from "./data/lesson-docs.js";
import { esc, highlight, icon, swapIn, toast } from "./util.js";

const WALK_KEY = "code-companion.walkpos.v1";

function readWalkPositions() {
  try {
    const saved = JSON.parse(localStorage.getItem(WALK_KEY) || "{}");
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function saveWalkPosition(lessonId, index) {
  try {
    const all = { ...readWalkPositions(), [lessonId]: index };
    const trimmed = {};
    Object.keys(all).slice(-80).forEach((key) => { trimmed[key] = all[key]; });
    localStorage.setItem(WALK_KEY, JSON.stringify(trimmed));
  } catch {
    /* saved position is a convenience only */
  }
}

function stepsFor(lesson) {
  const codeBlocks = lesson.body.filter((block) => block.t === "code");
  const steps = codeBlocks.map((block, index) => ({
    code: block.source,
    lang: block.lang,
    runnable: block.run !== false,
    caption: block.caption || block.title || `Example ${index + 1}`,
    title: block.title || `Example ${index + 1}`,
    duration: Math.max(4, Math.min(11, block.source.split("\n").length * 0.75)),
  }));
  if (!steps.length && lesson.practice) {
    steps.push({
      code: lesson.practice.code || lesson.practice.starter || "",
      lang: lesson.practice.mode === "godot" ? "gdscript" : undefined,
      runnable: true,
      caption: lesson.practice.brief,
      title: "Practice starter",
      duration: 7,
    });
  }
  return steps;
}

const fmt = (seconds) => {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

export class Walkthrough {
  constructor(host, lesson, options = {}) {
    this.host = host;
    this.lesson = lesson;
    this.steps = stepsFor(lesson);
    this.index = 0;
    this.stepElapsed = 0;
    this.playing = false;
    this.speed = 1;
    this.timer = null;
    this.onSetting = options.onSetting || (() => {});
    this.track = options.track === "godot" ? "godot" : "python";
    this.searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(lesson.video?.query || `${lesson.title} ${this.track === "godot" ? "godot 4" : "python"}`)}`;
    this.picks = videosForLesson(lesson.id);
    this.lessonDocs = docsForLesson(lesson.id);
    this.courses = this.track === "godot" ? GODOT_VIDEOS : CURATED_VIDEOS;
    this.videos = [...this.picks, ...this.courses];
    this.sourceId = this.videos[0].id;
    this.onOpenPlayground = typeof options.onOpenPlayground === "function" ? options.onOpenPlayground : null;
    this.mode = options.mode === "video" ? "video" : options.mode === "docs" ? "docs" : "walkthrough";
    const savedStep = readWalkPositions()[lesson.id];
    this.resumeIndex = Number.isInteger(savedStep) && savedStep >= 0 ? savedStep : 0;
    this.onNetworkChange = () => {
      if (this.mode === "video") this.renderVideo();
    };
    window.addEventListener("online", this.onNetworkChange);
    window.addEventListener("offline", this.onNetworkChange);
    this.render();
  }

  get totalDuration() {
    return this.steps.reduce((sum, step) => sum + step.duration, 0);
  }

  get elapsedTotal() {
    let total = 0;
    for (let i = 0; i < this.index; i += 1) total += this.steps[i].duration;
    return total + this.stepElapsed;
  }

  setMode(mode) {
    const next = mode === "video" ? "video" : mode === "docs" ? "docs" : "walkthrough";
    if (this.mode === next) return;
    this.mode = next;
    this.onSetting("tab", next);
    this.pause();
    this.render();
    swapIn(this.host.querySelector("[data-stage]"));
    swapIn(this.host.querySelector("[data-lower]"));
  }

  render() {
    this.host.innerHTML = `
      <div class="video-card">
        <div class="video-top">
          <span class="vt-label">Watch</span>
          <span class="vt-title">${esc(this.lesson.title)}</span>
          <button class="icon-btn" data-close-pane type="button" aria-label="Close the video pane" title="Close pane">${icon("x")}</button>
        </div>
        <div class="vtabs" role="tablist" aria-label="Watch mode">
          <button type="button" role="tab" data-mode="walkthrough" class="${this.mode === "walkthrough" ? "active" : ""}" aria-selected="${this.mode === "walkthrough"}">${icon("play")} Walkthrough</button>
          <button type="button" role="tab" data-mode="video" class="${this.mode === "video" ? "active" : ""}" aria-selected="${this.mode === "video"}" title="Videos for this lesson, plus full courses for this track">${icon("video")} Videos</button>
          <button type="button" role="tab" data-mode="docs" class="${this.mode === "docs" ? "active" : ""}" aria-selected="${this.mode === "docs"}" title="Official documentation">${icon("book")} Docs</button>
        </div>
        <div data-stage></div>
        <div data-lower></div>
      </div>`;

    this.host.querySelector("[data-close-pane]").addEventListener("click", () => {
      this.playing = false;
      this.pause();
      this.onSetting("close");
    });
    this.host.querySelectorAll("[data-mode]").forEach((button) => {
      button.addEventListener("click", () => this.setMode(button.dataset.mode));
    });
    if (this.mode === "docs") this.renderDocs();
    else if (this.mode === "video") this.renderVideo();
    else this.renderWalkthrough();
  }

  renderWalkthrough() {
    const stage = this.host.querySelector("[data-stage]");
    const lower = this.host.querySelector("[data-lower]");
    stage.innerHTML = `
      <div class="vstage">
        <div class="walk" data-walk tabindex="0" role="button" aria-label="Play or pause the walkthrough">
          <div class="walk-chapter" data-chapter></div>
          <div class="walk-code" data-code></div>
          <div class="walk-caption" data-caption></div>
        </div>
      </div>`;
    lower.innerHTML = `
      <div class="vcontrols">
        <button class="vbtn" data-play type="button" aria-label="Play">${icon("play")}</button>
        <span class="vtime" data-time>00:00 / ${fmt(this.totalDuration)}</span>
        <input class="vrange" data-range type="range" min="0" max="1000" value="0" aria-label="Walkthrough position" />
        <button class="vspeed" data-speed type="button" title="Playback speed">1×</button>
      </div>
      <div class="chapter-list" data-chapters>
        <div class="chapter-head">${icon("book")} Code steps</div>
        ${this.steps.map((step, index) => `<button class="chapter" type="button" data-chapter="${index}" aria-current="${index === 0 ? "step" : "false"}">
          <span class="ch-num">${String(index + 1).padStart(2, "0")}</span>
          <span class="ch-copy"><b>${esc(step.title)}</b><small>${fmt(step.duration)}</small></span>
        </button>`).join("")}
      </div>
      <div class="video-foot">
        <span data-step-label>Step 1 of ${this.steps.length}</span>
        ${this.track === "godot" ? "" : `<button class="link-btn" type="button" data-try-step>${icon("terminal")} Try this step</button>`}
        <a href="${this.searchUrl}" target="_blank" rel="noopener">Find a video ${icon("external")}</a>
      </div>
      <p class="video-footer-note">Built from this lesson's code, so it works offline. ${this.track === "godot" ? "The Videos tab holds Godot videos for this lesson and full courses; Docs opens the official pages." : "The Videos tab holds videos for this lesson and full courses; Docs opens official docs for this lesson."}</p>`;

    this.stage = stage;
    this.codeEl = stage.querySelector("[data-code]");
    this.captionEl = stage.querySelector("[data-caption]");
    this.chapterEl = stage.querySelector("[data-chapter]");
    this.playBtn = lower.querySelector("[data-play]");
    this.timeEl = lower.querySelector("[data-time]");
    this.rangeEl = lower.querySelector("[data-range]");
    this.stepLabel = lower.querySelector("[data-step-label]");
    this.speedBtn = lower.querySelector("[data-speed]");
    this.tryBtn = lower.querySelector("[data-try-step]");
    this.chapterBtns = Array.from(lower.querySelectorAll("[data-chapter]"));

    this.chapterBtns.forEach((button) => {
      button.addEventListener("click", () => {
        this.pause();
        this.showStep(Number(button.dataset.chapter), false);
      });
    });

    this.playBtn.addEventListener("click", () => this.toggle());
    stage.querySelector("[data-walk]").addEventListener("click", () => this.toggle());
    stage.querySelector("[data-walk]").addEventListener("keydown", (event) => {
      if (event.key === " " || event.key === "Enter") { event.preventDefault(); this.toggle(); }
      if (event.key === "ArrowRight") { event.preventDefault(); this.next(); }
      if (event.key === "ArrowLeft") { event.preventDefault(); this.previous(); }
    });
    this.rangeEl.addEventListener("input", () => this.seek(Number(this.rangeEl.value) / 1000));
    this.speedBtn.addEventListener("click", () => {
      const speeds = [1, 1.25, 1.5, 0.75];
      this.speed = speeds[(speeds.indexOf(this.speed) + 1) % speeds.length];
      this.speedBtn.textContent = `${this.speed}×`;
    });
    this.tryBtn?.addEventListener("click", () => {
      const step = this.steps[this.index];
      if (step?.runnable && this.onOpenPlayground) this.onOpenPlayground(step.code);
      else if (step && !step.runnable) toast("This step is for reading only — it is not runnable code.", { kind: "info" });
    });

    const startIndex = Math.max(0, Math.min(this.steps.length - 1, this.resumeIndex || 0));
    this.resumeIndex = 0;
    this.showStep(startIndex, false);
  }

  renderVideo() {
    const stage = this.host.querySelector("[data-stage]");
    const lower = this.host.querySelector("[data-lower]");
    const picks = this.picks;
    const courses = this.courses;
    const source = this.videos.find((item) => item.id === this.sourceId) || this.videos[0];
    const isPick = picks.some((item) => item.id === source.id);
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    const thumbMeta = (item) => esc(item.duration || item.meta || "");
    const sourceButton = (item, tag) => `<button class="video-source ${item.id === source.id ? "active" : ""}" type="button" data-source="${item.id}" aria-pressed="${item.id === source.id}">
          <span class="vs-thumb"><span class="vs-thumb-art" aria-hidden="true">${icon("video")}</span><span class="vs-play">${icon("play")}</span><em class="vs-tag">${tag}</em></span>
          <span class="vs-copy"><b>${esc(item.title)}</b><small>${esc(item.channel)} · ${thumbMeta(item)}</small></span>
        </button>`;
    const metaLine = `${esc(source.channel)}${source.duration || source.meta ? ` · ${esc(source.duration || source.meta)}` : ""}`;
    const actions = (offlineMode) => `
        ${offlineMode
          ? `<p class="vf-offline-note">${icon("info")} You are offline. Videos need the internet — the written walkthrough and lesson text still work.</p>`
          : `<button class="btn primary sm" type="button" data-video-play>${icon("play")} Play video</button>`}
        <button class="btn secondary sm" type="button" data-video-read>${icon("book")} Read the walkthrough instead</button>
        <a class="btn secondary sm" href="${esc(source.url)}" target="_blank" rel="noopener">Open on YouTube ${icon("external")}</a>`;
    const facade = `<div class="vstage"><div class="video-facade${offline ? " offline" : ""}" data-video-facade>
        <span class="vf-badge">${icon("video")} ${isPick ? "Video pick for this lesson" : "Full course"}${offline ? " · offline" : ""}</span>
        <b class="vf-title">${esc(source.title)}</b>
        <span class="vf-meta">${metaLine}</span>
        <div class="vf-actions">${actions(offline)}</div>
        <p class="vf-note">${offline
          ? "The lesson notes, the written walkthrough, the practice and the check all work offline."
          : "The video loads from YouTube only after you press Play. Playback controls — captions, speed, fullscreen — are in the YouTube player. Source: " + esc(source.channel) + "."}</p>
      </div></div>`;
    stage.innerHTML = facade;
    stage.querySelector(".vstage")?.classList.add("is-facade");
    lower.innerHTML = `
      ${picks.length
        ? `<div class="video-list-head"><span class="eyebrow">For this lesson</span><em>${picks.length} pick${picks.length === 1 ? "" : "s"}</em></div>
      <div class="video-source-list lesson-picks">${picks.map((item) => sourceButton(item, "Lesson")).join("")}</div>`
        : `<div class="video-list-head"><span class="eyebrow">For this lesson</span><em>no linked pick yet</em></div>
      <p class="video-picks-empty">No lesson-specific video is linked yet. Use the full courses below, search YouTube for this exact topic, or read the written walkthrough.</p>`}
      <div class="video-list-head"><span class="eyebrow">Full courses</span><em>${courses.length} trusted picks</em></div>
      <div class="video-source-list">
        ${courses.map((item) => sourceButton(item, "Course")).join("")}
        <a class="video-source search" href="${this.searchUrl}" target="_blank" rel="noopener">
          <span class="vs-thumb search">${icon("search")}</span>
          <span class="vs-copy"><b>Find another video for this lesson</b><small>Opens a YouTube search</small></span>
        </a>
      </div>
      <div class="video-foot" style="padding-top:10px">
        <span>${esc(source.channel)}${isPick ? " · chosen for this lesson" : ""}</span>
        <a href="${source.url}" target="_blank" rel="noopener">Open on YouTube ${icon("external")}</a>
      </div>
      <p class="video-footer-note">${isPick ? "A focused video for this lesson. The lesson text and practice below stay the source of truth." : esc(source.note || "A full course for this track.")} ${this.track === "godot" ? "Full courses are long; use the lesson steps for Godot 4.8." : "The Docs tab opens official docs for this lesson."}</p>`;

    const openPlayer = () => {
      const wrap = stage.querySelector(".vstage");
      if (!wrap) return;
      wrap.innerHTML = `<iframe src="${esc(source.embed)}" title="${esc(source.title)}" data-video-embed="${esc(source.id)}" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
        <div class="video-fallback" role="status">
          <span>${icon("info")} Video not loading? Check your connection or try another source.</span>
          <a href="${esc(source.url)}" target="_blank" rel="noopener">Open on YouTube ${icon("external")}</a>
          <button type="button" class="link-btn" data-video-read2>${icon("book")} Read the walkthrough</button>
        </div>`;
      wrap.classList.remove("is-facade");
      wrap.classList.add("is-playing");
      wrap.querySelector("[data-video-read2]")?.addEventListener("click", () => this.setMode("walkthrough"));
    };
    stage.querySelector("[data-video-play]")?.addEventListener("click", openPlayer);
    stage.querySelector("[data-video-read]")?.addEventListener("click", () => this.setMode("walkthrough"));
    lower.querySelectorAll("[data-source]").forEach((button) => {
      button.addEventListener("click", () => {
        this.sourceId = button.dataset.source;
        this.renderVideo();
      });
    });
  }

  renderDocs() {
    const stage = this.host.querySelector("[data-stage]");
    const lower = this.host.querySelector("[data-lower]");
    const isGodot = this.track === "godot";
    const lessonDocs = this.lessonDocs;
    const generalDocs = (isGodot ? GODOT_DOCS : PYTHON_DOCS).filter((doc) => !lessonDocs.some((item) => item.url === doc.url));
    const docsIcon = isGodot ? GODOT_MEDIA.icon : "./assets/images/python-icon.png";
    const docLink = (doc) => `<a class="docs-item" href="${doc.url}" target="_blank" rel="noopener"><b>${esc(doc.title)} ${icon("external")}</b><span>${esc(doc.note)}</span></a>`;
    stage.innerHTML = `<div class="vstage docs-stage"><div class="docs-panel">
      <div class="docs-head"><img src="${docsIcon}" alt="" width="28" height="26" /><div class="eyebrow">Official documentation</div></div>
      <h3>${isGodot ? "Godot" : "Python"} docs for this lesson</h3>
      ${lessonDocs.length ? `<div class="docs-list lesson-docs">${lessonDocs.map(docLink).join("")}</div>` : ""}
      ${generalDocs.length ? `<div class="docs-sub">All ${isGodot ? "Godot" : "Python"} references</div><div class="docs-list">${generalDocs.map(docLink).join("")}</div>` : ""}
      <p class="tiny">${isGodot ? "Godot's docs are short, current, and use the same node names as the editor. Docs are CC BY 3.0." : "These are the official Python docs. They are the source of truth when a tutorial disagrees."}</p>
    </div></div>`;
    lower.innerHTML = `
      <div class="video-foot" style="padding-top:10px">
        <span>${isGodot ? "Official Godot reference" : "Official Python reference"}</span>
        <a href="${isGodot ? GODOT_LINKS.docs : "https://docs.python.org/3/"}" target="_blank" rel="noopener">${isGodot ? "Open docs.godotengine.org" : "Open docs.python.org"} ${icon("external")}</a>
      </div>
      <p class="video-footer-note">${isGodot ? "The docs always match the engine you installed. The Videos tab holds Godot videos for this lesson and three full courses, including the Brackeys beginner tutorial." : "Read the section that matches this lesson. The docs are current, precise, and free. Use the search link for another video explanation."}</p>
      <div class="eyebrow-select" style="margin-top:8px">
        <a class="chip" href="${this.searchUrl}" target="_blank" rel="noopener">${icon("search")} Search this lesson on YouTube</a>
        <button class="chip" type="button" data-mode-back>${icon("play")} Back to the walkthrough</button>
      </div>`;
    lower.querySelector("[data-mode-back]")?.addEventListener("click", () => this.setMode("walkthrough"));
  }

  syncTryButton() {
    if (!this.tryBtn) return;
    const step = this.steps[this.index];
    this.tryBtn.hidden = !step || !step.runnable;
    this.tryBtn.disabled = !step || !step.runnable;
  }

  showStep(index, animate = true) {
    if (!this.steps.length) {
      this.index = 0;
      this.syncTryButton();
      if (this.codeEl) this.codeEl.textContent = "No code in this lesson — try the practice below.";
      return;
    }
    this.index = Math.max(0, Math.min(this.steps.length - 1, index));
    this.stepElapsed = 0;
    saveWalkPosition(this.lesson.id, this.index);
    const step = this.steps[this.index];
    this.syncTryButton();
    if (animate) {
      this.codeEl.style.opacity = "0";
      this.codeEl.style.transform = "translateY(6px)";
      window.setTimeout(() => {
        this.paintStep(step);
        this.codeEl.style.opacity = "1";
        this.codeEl.style.transform = "none";
      }, 120);
    } else {
      this.paintStep(step);
    }
  }

  paintStep(step) {
    if (!this.codeEl) return;
    this.syncTryButton();
    this.chapterEl.textContent = `${step.title} · ${this.index + 1} / ${this.steps.length}`;
    this.codeEl.innerHTML = highlight(step.code, step.lang);
    this.captionEl.textContent = step.caption;
    this.updateTransport();
  }

  updateTransport() {
    if (!this.rangeEl) return;
    const total = this.totalDuration || 1;
    const elapsed = this.elapsedTotal;
    this.rangeEl.value = String(Math.round((elapsed / total) * 1000));
    this.timeEl.textContent = `${fmt(elapsed)} / ${fmt(total)}`;
    this.stepLabel.textContent = `Step ${this.index + 1} of ${this.steps.length}`;
    this.chapterBtns?.forEach((button, index) => {
      const active = index === this.index;
      button.classList.toggle("active", active);
      button.setAttribute("aria-current", active ? "step" : "false");
    });
    this.playBtn.innerHTML = this.playing ? icon("pause") : icon("play");
    this.playBtn.setAttribute("aria-label", this.playing ? "Pause" : "Play");
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  play() {
    if (this.playing || !this.steps.length) return;
    if (this.elapsedTotal >= this.totalDuration - 0.05) {
      this.index = 0;
      this.stepElapsed = 0;
      this.showStep(0, false);
    }
    this.playing = true;
    this.timer = window.setInterval(() => this.tick(), 120);
    this.updateTransport();
  }

  pause() {
    this.playing = false;
    if (this.timer) window.clearInterval(this.timer);
    this.timer = null;
    if (this.playBtn) this.updateTransport();
  }

  tick() {
    if (!this.playing) return;
    this.stepElapsed += 0.12 * this.speed;
    const step = this.steps[this.index];
    if (this.stepElapsed >= step.duration) {
      if (this.index < this.steps.length - 1) {
        this.index += 1;
        this.stepElapsed = 0;
        this.paintStep(this.steps[this.index]);
        return;
      }
      this.stepElapsed = step.duration;
      this.pause();
      this.updateTransport();
      return;
    }
    this.updateTransport();
  }

  next() {
    this.pause();
    if (this.index < this.steps.length - 1) this.showStep(this.index + 1);
  }

  previous() {
    this.pause();
    this.showStep(Math.max(0, this.index - 1));
  }

  seek(fraction) {
    const target = Math.max(0, Math.min(1, fraction)) * this.totalDuration;
    let cursor = 0;
    for (let i = 0; i < this.steps.length; i += 1) {
      const end = cursor + this.steps[i].duration;
      if (target <= end) {
        this.index = i;
        this.stepElapsed = Math.max(0, target - cursor);
        this.paintStep(this.steps[i]);
        return;
      }
      cursor = end;
    }
    this.index = this.steps.length - 1;
    this.stepElapsed = this.steps[this.index].duration;
    this.paintStep(this.steps[this.index]);
  }

  destroy() {
    this.pause();
    window.removeEventListener("online", this.onNetworkChange);
    window.removeEventListener("offline", this.onNetworkChange);
    this.host.innerHTML = "";
  }
}
