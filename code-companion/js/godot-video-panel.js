// One primary video for a Godot lesson. Nothing is fetched from YouTube on
// render: the learner clicks "Load video", and the player is replaced with a
// visible fallback if the network is down or the player never loads.
import { esc, icon, md } from "./util.js";
import { videosForLesson } from "./data/lesson-videos.js";

function parseStart(value) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.floor(value));
  if (typeof value === "string") {
    const parts = value.trim().split(":").map(Number);
    if (parts.every(Number.isFinite) && parts.length >= 2) {
      return parts.reduce((total, part) => total * 60 + part, 0);
    }
    const number = Number(value);
    if (Number.isFinite(number)) return Math.max(0, Math.floor(number));
  }
  return 0;
}

function clock(seconds) {
  const value = Math.max(0, Math.floor(seconds));
  const m = Math.floor(value / 60);
  const s = value % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function embedUrl(video, start) {
  const base = video.embed || `https://www.youtube-nocookie.com/embed/${video.id}`;
  const join = base.includes("?") ? "&" : "?";
  return `${base}${join}autoplay=1&rel=0${start > 0 ? `&start=${start}` : ""}`;
}

function verificationNote(video) {
  if (video.verified === true) {
    const date = video.verifiedAt ? `Checked ${esc(video.verifiedAt)}` : "Checked";
    return `${date} · ${video.chaptersVerified === true ? "Chapter start verified" : "Chapter start not verified"}`;
  }
  return "Link saved; this pick was not re-checked in this build";
}

export function godotVideoPanelHtml(lesson) {
  const picks = videosForLesson(lesson.id);
  const primary = picks[0] || null;
  const heading = `<div class="gd-video-head"><span class="eyebrow">${icon("video")} Lesson video</span><h2 class="gd-video-title" id="gdVideoTitle">One video for this lesson</h2></div>`;

  if (!primary) {
    const search = lesson.video?.query || `${lesson.title} Godot 4 tutorial`;
    return `
      <section class="gd-video-panel gd-video-empty card" aria-labelledby="gdVideoTitle" data-gd-video-panel>
        ${heading}
        <div class="gd-video-empty-body">
          <b>${icon("info")} No verified video for this lesson yet.</b>
          <p>The written lesson, line explanations and practice below cover the whole topic. A video is added only after its topic and Godot version are checked.</p>
          <div class="gd-video-actions">
            <a class="btn secondary sm" href="#lessonProse">${icon("book")} Read the written lesson</a>
            <a class="btn ghost sm" href="https://www.youtube.com/results?search_query=${encodeURIComponent(search)}" target="_blank" rel="noopener">${icon("search")} Search YouTube for this topic</a>
          </div>
        </div>
      </section>`;
  }

  const start = parseStart(primary.start ?? primary.startTime ?? 0);
  const end = parseStart(primary.end ?? primary.endTime ?? 0);
  const version = primary.version || "Godot 4";
  const url = primary.url || `https://www.youtube.com/watch?v=${primary.id}`;
  const metaBits = [
    primary.channel ? esc(primary.channel) : "",
    primary.duration ? esc(primary.duration) : "",
    esc(version),
  ].filter(Boolean);
  const timeText = start > 0
    ? `Start at ${clock(start)}${end > start ? ` · end ${clock(end)}` : ""}`
    : "Play from the start";
  const alternates = picks.slice(1);
  const alternatesHtml = alternates.length
    ? `<div class="gd-video-alts" data-gd-video-alts>
        <b class="gd-video-alts-title">${icon("video")} More picks for this lesson</b>
        <p class="tiny gd-video-alts-note">Extra options, listed under the primary video. Each link opens on YouTube; nothing loads until you click.</p>
        <ul class="gd-video-alt-list">
          ${alternates.map((video, index) => {
            const altStart = parseStart(video.start ?? video.startTime ?? 0);
            const altUrl = video.url || `https://www.youtube.com/watch?v=${video.id}`;
            const altMeta = [
              video.channel || "",
              video.duration || "",
              altStart > 0 ? `starts at ${clock(altStart)}` : "from the start",
            ].filter(Boolean);
            return `<li class="gd-video-alt" data-gd-video-alt="${index}">
              <a class="gd-video-alt-link" href="${esc(altUrl)}" target="_blank" rel="noopener">${icon("external")} ${esc(video.title || "Video option")}</a>
              <span class="gd-video-alt-meta">${altMeta.map((bit) => esc(bit)).join(" · ")}</span>
              <span class="tiny gd-video-alt-verify">${verificationNote(video)}</span>
            </li>`;
          }).join("")}
        </ul>
      </div>`
    : "";

  return `
    <section class="gd-video-panel card" aria-labelledby="gdVideoTitle"
      data-gd-video-panel
      data-video-embed="${esc(primary.embed || `https://www.youtube-nocookie.com/embed/${primary.id}`)}"
      data-video-start="${start}"
      data-video-title="${esc(primary.title || lesson.title)}">
      ${heading}
      <div class="gd-video-copy">
        <h3 class="gd-video-name">${esc(primary.title || "Lesson video")}</h3>
        <div class="gd-video-meta">
          ${metaBits.map((bit) => `<span>${bit}</span>`).join("<span aria-hidden=\"true\">·</span>")}
        </div>
        ${primary.matchWhy ? `<p class="gd-video-why">${md(primary.matchWhy)}</p>` : ""}
        <div class="gd-video-tags">
          <span class="pill plain">${icon("clock")} ${esc(timeText)}</span>
          <span class="pill plain">${icon("check")} ${verificationNote(primary)}</span>
        </div>
      </div>
      <div class="gd-video-stage" data-gd-video-stage>
        <button type="button" class="gd-video-facade" data-gd-video-load aria-label="Load video: ${esc(primary.title || lesson.title)}">
          <span class="gd-video-play" aria-hidden="true">${icon("play")}</span>
          <span class="gd-video-facade-copy">
            <b>Load video</b>
            <small>Loads from YouTube only when you click. Captions, speed and fullscreen use the YouTube player.</small>
          </span>
        </button>
      </div>
      <div class="gd-video-fallback" data-gd-video-fallback role="alert" hidden>
        <b>${icon("info")} The video did not open here</b>
        <p data-gd-video-msg>Check your connection, then try again or open the original video on YouTube.</p>
        <div class="gd-video-actions">
          <button class="btn secondary sm" type="button" data-gd-video-retry>${icon("refresh")} Try again</button>
          <a class="btn ghost sm" href="${esc(url)}" target="_blank" rel="noopener">${icon("external")} Open original video</a>
          <a class="link-btn" href="#lessonProse">Read the written lesson instead</a>
        </div>
      </div>
      <div class="gd-video-foot">
        <a class="gd-video-original" href="${esc(url)}" target="_blank" rel="noopener">${icon("external")} Open original video on YouTube</a>
        <span class="tiny">The written lesson and practice below stay the source of truth. If the player stays blank, use the original link.</span>
      </div>
      ${alternatesHtml}
    </section>`;
}

export function wireGodotVideoPanel(root) {
  const panel = root.querySelector("[data-gd-video-panel]");
  if (!panel) return;
  const loadButton = panel.querySelector("[data-gd-video-load]");
  const stage = panel.querySelector("[data-gd-video-stage]");
  const fallback = panel.querySelector("[data-gd-video-fallback]");
  const message = panel.querySelector("[data-gd-video-msg]");
  if (!loadButton || !stage) return;

  const embed = panel.dataset.videoEmbed || "";
  const start = parseStart(panel.dataset.videoStart || 0);
  const title = panel.dataset.videoTitle || "Godot lesson video";
  let timer = 0;
  let loaded = false;

  function showFallback(text) {
    window.clearTimeout(timer);
    loaded = false;
    stage.innerHTML = "";
    stage.hidden = true;
    if (message) message.textContent = text;
    if (fallback) fallback.hidden = false;
    loadButton.hidden = false;
  }

  function load() {
    if (!embed) {
      showFallback("No video link is saved for this lesson. Read the written lesson below.");
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      showFallback("You are offline. Connect to the internet, then try again, or read the written lesson below.");
      return;
    }
    if (fallback) fallback.hidden = true;
    stage.hidden = false;
    loaded = false;
    window.clearTimeout(timer);

    const frame = document.createElement("iframe");
    frame.className = "gd-video-frame";
    frame.src = embedUrl({ embed, id: "" }, start);
    frame.title = `Video: ${title}`;
    frame.loading = "lazy";
    frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.addEventListener("load", () => {
      loaded = true;
      window.clearTimeout(timer);
      stage.classList.add("is-loaded");
    });
    frame.addEventListener("error", () => {
      showFallback("This video could not load here. Open the original video on YouTube, or keep going with the written lesson.");
    });
    stage.innerHTML = "";
    stage.classList.remove("is-loaded");
    stage.appendChild(frame);
    timer = window.setTimeout(() => {
      if (!loaded && frame.isConnected) {
        showFallback("The video is taking too long to load. Try again, open the original video on YouTube, or read the written lesson below.");
      }
    }, 15000);
  }

  panel.querySelectorAll("[data-gd-video-load], [data-gd-video-retry]").forEach((button) => {
    button.addEventListener("click", load);
  });

  const onOffline = () => {
    if (!panel.isConnected) {
      window.removeEventListener("offline", onOffline);
      return;
    }
    showFallback("You went offline. The video player was closed. Reconnect and try again, or read the written lesson below.");
  };
  window.addEventListener("offline", onOffline);
}
