// Code Companion — owner Updates view (admin "Updates" tab).
// Shows the installed version, feed settings, the available update and the
// download / verify / install flow. All status text comes from real results.
import { invoke, openExternal } from "../cc/bridge.js";
import * as auth from "../cc/auth.js";
import * as updater from "../cc/updater.js";
import { APP_VERSION, APP_CODENAME } from "../cc/gate-core.js";
import { copyText, esc, icon, toast } from "../util.js";
import {
  CHANNELS, channelLabel, checkBanner, downloadModel, downloadSteps, errorAdvice, formatPublished,
  formatSize, formatWhen, installPathFor, prefsPatch, releaseMeta,
} from "./updatecenter-core.js";

function loadingHtml() {
  return `<section class="cc-upd" aria-busy="true" aria-label="Loading updates">
    <div class="cc-upd-skel cc-upd-skel-hero"></div>
    <div class="cc-upd-skel-grid"><div class="cc-upd-skel"></div><div class="cc-upd-skel"></div></div>
    <div class="cc-upd-skel cc-upd-skel-tall"></div>
  </section>`;
}

function errorHtml(error) {
  return `<section class="cc-upd">
    <div class="cc-upd-card cc-upd-error" role="alert">
      <div class="cc-upd-idle-art is-bad" aria-hidden="true">${icon("alert")}</div>
      <h2 class="cc-upd-title">Updates are not available right now</h2>
      <p>${esc(errorAdvice(error))}</p>
      <button class="btn primary" type="button" data-cc-upd-action="reload">${icon("refresh")} Try again</button>
    </div>
  </section>`;
}

export function mountUpdateCenter(host) {
  if (!host) return;
  host.innerHTML = `<div data-cc-upd-root></div>`;
  const root = host.querySelector("[data-cc-upd-root]");

  let state = null;
  let loadError = null;
  let bannerCheck = null;
  let dl = { stage: "idle" };
  let busy = ""; // "" | "check" | "save"
  let seq = 0;
  let refreshTimer = 0;
  let disposed = false;

  function alive() { return !disposed && host.isConnected && root.isConnected; }
  function token() { return auth.getSession?.()?.token || ""; }
  function ctx() { return { currentVersion: state?.current?.version || "", channel: state?.channel || "stable" }; }

  /* ---------- focus keeping across re-renders ---------- */
  function captureFocus() {
    const active = document.activeElement;
    if (!active || !root.contains(active)) return null;
    if (active.tagName !== "INPUT" && active.tagName !== "SELECT") return null;
    const key = active.getAttribute("data-cc-upd-field");
    if (!key) return null;
    return {
      key,
      start: typeof active.selectionStart === "number" ? active.selectionStart : null,
      end: typeof active.selectionEnd === "number" ? active.selectionEnd : null,
    };
  }
  function restoreFocus(info) {
    if (!info) return;
    const node = root.querySelector(`[data-cc-upd-field="${info.key}"]`);
    if (!node) return;
    try {
      node.focus({ preventScroll: true });
      if (info.start != null && typeof node.setSelectionRange === "function") node.setSelectionRange(info.start, info.end ?? info.start);
    } catch { /* focus is a nicety, not a requirement */ }
  }

  /* ---------- markup ---------- */
  function heroHtml() {
    const cur = state.current || {};
    const version = cur.version || APP_VERSION;
    const codename = cur.codename || APP_CODENAME;
    const published = formatPublished(cur.published);
    const meta = [codename ? `"${codename}"` : "", published ? `Released ${published}` : "", `${channelLabel(state.channel)} channel`].filter(Boolean).join(" · ");
    const checking = busy === "check";
    return `<section class="cc-upd-hero" aria-label="Installed version">
      <div class="cc-upd-appicon" aria-hidden="true">
        <span class="cc-upd-appicon-fb">C</span>
        <img src="./assets/brand/icon.svg" alt="" width="68" height="68" draggable="false" />
      </div>
      <div class="cc-upd-hero-copy">
        <div class="cc-upd-hero-eyebrow">Installed app</div>
        <h2 class="cc-upd-hero-title" id="ccUpdTitle">Code Companion <span>v${esc(version)}</span></h2>
        <p class="cc-upd-hero-meta">${esc(meta)}</p>
        <div class="cc-upd-hero-chips">
          <span class="cc-upd-chip">${icon("shield")} Local-first</span>
          <span class="cc-upd-chip">${icon("refresh")} ${state.autoCheck ? "Auto-check on launch" : "Auto-check off"}</span>
          <span class="cc-upd-chip">Windows · x64</span>
        </div>
      </div>
      <div class="cc-upd-hero-act">
        <button class="btn cc-upd-hero-ghost" type="button" data-cc-upd-action="whats-new">${icon("sparkle")} What's new</button>
        <button class="btn cc-upd-hero-ghost" type="button" data-cc-upd-action="copy-info" title="Copy version, channel and feed info">${icon("copy")} Copy info</button>
        <button class="btn cc-upd-hero-cta" type="button" data-cc-upd-action="check" ${checking ? "disabled" : ""}>
          ${checking ? `<span class="cc-upd-spin" aria-hidden="true"></span> Checking…` : `${icon("refresh")} Check for updates`}
        </button>
      </div>
    </section>`;
  }

  function bannerHtml() {
    const model = bannerCheck ? checkBanner(bannerCheck, ctx()) : null;
    if (!model) return "";
    return `<div class="cc-upd-banner is-${model.tone}" role="status">
      <span class="cc-upd-banner-ico" aria-hidden="true">${icon(model.icon)}</span>
      <div class="cc-upd-banner-copy"><b>${esc(model.title)}</b><p>${esc(model.text)}</p></div>
    </div>`;
  }

  function feedCardHtml() {
    const saving = busy === "save";
    return `<section class="cc-upd-card cc-upd-feed" aria-labelledby="ccUpdFeedTitle">
      <div class="cc-upd-card-head">
        <span class="cc-upd-card-ico" aria-hidden="true">${icon("globe")}</span>
        <div><h3 id="ccUpdFeedTitle">Update feed</h3><p>Where Code Companion looks for new releases.</p></div>
      </div>
      <form class="cc-upd-form" data-cc-upd-form novalidate>
        <div class="cc-upd-row">
          <label class="cc-upd-field">
            <span>Channel</span>
            <select class="cc-upd-select" data-cc-upd-field="channel">
              ${CHANNELS.map((c) => `<option value="${esc(c.id)}"${state.channel === c.id ? " selected" : ""}>${esc(c.label)}</option>`).join("")}
            </select>
          </label>
          <label class="cc-upd-field cc-upd-field-wide">
            <span>Feed address</span>
            <input class="cc-upd-input" type="url" data-cc-upd-field="feedUrl" value="${esc(state.feedUrl || "")}" spellcheck="false" autocomplete="off" placeholder="https://…/latest.json" />
          </label>
        </div>
        <p class="cc-upd-hint">Default feed: <code>${esc(state.defaultFeedUrl || "—")}</code>. Only https addresses are accepted (http is allowed for localhost testing).</p>
        <div class="cc-upd-form-foot">
          <label class="cc-upd-switch">
            <input type="checkbox" data-cc-upd-field="autoCheck" ${state.autoCheck ? "checked" : ""} />
            <span class="cc-upd-switch-ui" aria-hidden="true"></span>
            <span>Check for updates when Code Companion opens</span>
          </label>
          <button class="btn primary sm" type="submit" ${saving ? "disabled" : ""}>
            ${saving ? `<span class="cc-upd-spin" aria-hidden="true"></span> Saving…` : `${icon("check")} Save changes`}
          </button>
        </div>
        <p class="cc-upd-formerr" data-cc-upd-formerr role="alert" hidden></p>
      </form>
    </section>`;
  }

  function actionsHtml(latest, isSkipped) {
    const preview = `<button class="btn secondary" type="button" data-cc-upd-action="preview">${icon("eye")} Preview dialog</button>`;
    switch (dl.stage) {
      case "idle":
        return `<button class="btn primary" type="button" data-cc-upd-action="download">${icon("download")} Download &amp; install</button>${preview}${isSkipped ? "" : `<button class="btn ghost cc-upd-skip" type="button" data-cc-upd-action="skip">Skip this version</button>`}`;
      case "staged":
        return `<button class="btn primary" type="button" data-cc-upd-action="restart">${icon("refresh")} Restart &amp; install</button>`;
      case "installer":
        return `<button class="btn primary" type="button" data-cc-upd-action="installer">${icon("download")} Open installer</button>`;
      case "error":
        return `<button class="btn primary" type="button" data-cc-upd-action="download">${icon("refresh")} Try again</button>${preview}`;
      case "file":
        return preview;
      default:
        return "";
    }
  }

  function availCardHtml() {
    const latest = state.lastCheck.latest;
    const isSkipped = !!(state.skippedVersion && state.skippedVersion === latest.version);
    const hasPkg = !!(latest.downloadUrl && latest.sha256);
    const model = downloadModel(dl);
    const steps = downloadSteps(dl);
    const notes = Array.isArray(latest.notes) ? latest.notes : [];
    const published = formatPublished(latest.published);
    const meta = [published ? `Published ${published}` : "", formatSize(latest.sizeBytes)].filter(Boolean).join(" · ");
    return `<section class="cc-upd-card cc-upd-avail" aria-labelledby="ccUpdAvailTitle">
      <div class="cc-upd-avail-head">
        <span class="cc-upd-badge">${icon("sparkle")} New version</span>
        <span class="cc-upd-avail-ver">v${esc(latest.version)}</span>
      </div>
      <h3 id="ccUpdAvailTitle" class="cc-upd-avail-title">Code Companion ${esc(latest.version)}${latest.codename ? ` <em>"${esc(latest.codename)}"</em>` : ""}</h3>
      <p class="cc-upd-avail-meta">${esc(meta || releaseMeta(latest) || "Release details come from the update feed.")}</p>
      ${notes.length ? `<ul class="cc-upd-notes-list">${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      ${isSkipped ? `<p class="cc-upd-skipnote">${icon("info")} <span>Launch checks skip this version. A newer release will still be offered.</span></p>` : ""}
      ${hasPkg ? `
        <ol class="cc-upd-steps" aria-label="Update steps">
          ${steps.map((s) => `<li class="cc-upd-step is-${s.state}"><i aria-hidden="true"></i><span>${esc(s.label)}</span></li>`).join("")}
        </ol>
        ${model ? `<div class="cc-upd-dl is-${model.tone}" role="status">
          <span class="cc-upd-dl-ico" aria-hidden="true">${model.spin ? `<span class="cc-upd-spin" aria-hidden="true"></span>` : icon(model.icon)}</span>
          <div class="cc-upd-dl-copy">
            <b>${esc(model.title)}</b>
            <p>${esc(model.text)}</p>
            ${model.spin ? `<div class="cc-upd-progress" aria-hidden="true"><i></i></div>` : ""}
          </div>
        </div>` : ""}
        <div class="cc-upd-actions">${actionsHtml(latest, isSkipped)}</div>
      ` : `<p class="cc-upd-warnbox">${icon("alert")} <span>This release has no download link or SHA-256 fingerprint in the feed, so Code Companion will not install it.</span></p>`}
      ${latest.url ? `<button class="cc-upd-link" type="button" data-cc-upd-action="full-notes">Full release notes ${icon("external")}</button>` : ""}
    </section>`;
  }

  function idleCardHtml() {
    const check = state.lastCheck;
    if (!check || typeof check !== "object") {
      return `<section class="cc-upd-card cc-upd-idle">
        <div class="cc-upd-idle-art" aria-hidden="true">${icon("refresh")}</div>
        <h3>No update check has run yet</h3>
        <p>Ask the update feed for the newest release. Nothing is downloaded until you choose to install it.</p>
        <button class="btn primary" type="button" data-cc-upd-action="check">${icon("refresh")} Check for updates</button>
      </section>`;
    }
    if (check.status === "up_to_date") {
      const when = formatWhen(check.checkedAt);
      if (check.skipped) {
        return `<section class="cc-upd-card cc-upd-idle is-info">
          <div class="cc-upd-idle-art" aria-hidden="true">${icon("info")}</div>
          <h3>This version is skipped</h3>
          <p>Launch checks ignore version ${esc(check.latest?.version || "")} until a newer release arrives. A forced check can still offer it.</p>
          <div class="cc-upd-idle-act">
            <button class="btn secondary" type="button" data-cc-upd-action="check">${icon("refresh")} Check again</button>
            <button class="btn ghost" type="button" data-cc-upd-action="whats-new">${icon("sparkle")} What's new</button>
          </div>
        </section>`;
      }
      return `<section class="cc-upd-card cc-upd-idle is-good">
        <div class="cc-upd-idle-art" aria-hidden="true">${icon("check")}</div>
        <h3>You are up to date</h3>
        <p>Code Companion ${esc(state.current?.version || "")} is the newest ${esc(channelLabel(state.channel).toLowerCase())} release.${when ? ` Last checked ${esc(when)}.` : ""}</p>
        <div class="cc-upd-idle-act">
          <button class="btn secondary" type="button" data-cc-upd-action="check">${icon("refresh")} Check again</button>
          <button class="btn ghost" type="button" data-cc-upd-action="whats-new">${icon("sparkle")} What's new</button>
        </div>
      </section>`;
    }
    if (check.status === "available" && !check.latest) {
      return `<section class="cc-upd-card cc-upd-idle is-bad">
        <div class="cc-upd-idle-art" aria-hidden="true">${icon("alert")}</div>
        <h3>The update feed is incomplete</h3>
        <p>The feed reported a newer version but did not describe it. Nothing will be installed until the feed is fixed.</p>
        <div class="cc-upd-idle-act"><button class="btn primary" type="button" data-cc-upd-action="check">${icon("refresh")} Try again</button></div>
      </section>`;
    }
    return `<section class="cc-upd-card cc-upd-idle is-bad">
      <div class="cc-upd-idle-art" aria-hidden="true">${icon("alert")}</div>
      <h3>Could not check for updates</h3>
      <p>${esc(check.error || "The update feed could not be read.")}</p>
      <p class="cc-upd-idle-advice">${esc(errorAdvice({ code: check.errorCode || "", message: check.error || "" }))}</p>
      <div class="cc-upd-idle-act">
        <button class="btn primary" type="button" data-cc-upd-action="check">${icon("refresh")} Try again</button>
      </div>
    </section>`;
  }

  function notesCardHtml() {
    const cur = state.current || {};
    const notes = Array.isArray(cur.notes) ? cur.notes : [];
    return `<section class="cc-upd-card cc-upd-notes" aria-labelledby="ccUpdNotesTitle">
      <div class="cc-upd-card-head">
        <span class="cc-upd-card-ico" aria-hidden="true">${icon("book")}</span>
        <div><h3 id="ccUpdNotesTitle">Release notes for ${esc(cur.version || "this version")}</h3><p>What changed in "${esc(cur.codename || APP_CODENAME)}", the version installed on this PC.</p></div>
        <button class="btn secondary sm cc-upd-notes-btn" type="button" data-cc-upd-action="whats-new">${icon("eye")} Open in dialog</button>
      </div>
      ${notes.length
        ? `<ul class="cc-upd-notes-list">${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`
        : `<p class="cc-upd-muted">No release notes were recorded for this version.</p>`}
    </section>`;
  }

  function viewHtml() {
    const check = state.lastCheck;
    const available = !!(check && check.status === "available" && check.latest);
    return `<section class="cc-upd" aria-labelledby="ccUpdTitle">
      <header class="cc-upd-head">
        <div class="eyebrow">Owner tools · Updates</div>
        <h2 class="cc-upd-title" id="ccUpdTitle">Updates</h2>
        <p class="cc-upd-sub">Code Companion checks its update feed when it opens. Packages are fetched over HTTPS, checked against a SHA-256 fingerprint, and installed by a helper script that restarts the app.</p>
      </header>
      ${heroHtml()}
      ${bannerHtml()}
      <div class="cc-upd-grid">
        ${feedCardHtml()}
        ${available ? availCardHtml() : idleCardHtml()}
      </div>
      ${notesCardHtml()}
      <p class="cc-upd-foot">${icon("shield")} <span>Updates use HTTPS only, are checked with SHA-256, and never install without your click. A feed is only a suggestion: the SHA-256 value in it must match the downloaded file.</span></p>
    </section>`;
  }

  function paint() {
    if (!alive()) return;
    const info = captureFocus();
    if (loadError) root.innerHTML = errorHtml(loadError);
    else if (!state) root.innerHTML = loadingHtml();
    else root.innerHTML = viewHtml();
    if (info) restoreFocus(info);
  }

  /* ---------- backend ---------- */
  async function fetchState() {
    try {
      return await invoke("update_state");
    } catch (error) {
      try {
        const cached = updater.getUpdateState();
        if (cached && cached.current) return cached;
      } catch { /* fall through to the real error */ }
      throw error;
    }
  }

  async function init() {
    if (!alive()) return;
    const my = ++seq;
    loadError = null;
    paint();
    try {
      const next = await fetchState();
      if (!alive() || my !== seq) return;
      state = next;
      if (bannerCheck && next.lastCheck) bannerCheck = next.lastCheck;
    } catch (error) {
      if (!alive() || my !== seq) return;
      if (state) toast(errorAdvice(error), { kind: "bad" });
      else loadError = error;
    }
    if (alive() && my === seq) paint();
  }

  async function refreshQuietly() {
    if (!alive() || busy) return;
    try {
      const next = await fetchState();
      if (!alive() || busy) return;
      state = next;
      if (bannerCheck && next.lastCheck) bannerCheck = next.lastCheck;
      paint();
    } catch { /* keep what is on screen */ }
  }

  /* ---------- actions ---------- */
  function showFormError(message) {
    const node = root.querySelector("[data-cc-upd-formerr]");
    if (!node) return;
    if (!message) { node.hidden = true; node.textContent = ""; return; }
    node.hidden = false;
    node.textContent = message;
  }

  async function runCheck() {
    if (busy) return;
    busy = "check";
    bannerCheck = null;
    paint();
    try {
      const check = await updater.checkNow({ force: true });
      if (!alive()) return;
      bannerCheck = check && typeof check === "object" ? check : null;
      dl = { stage: "idle" };
      try {
        const next = await fetchState();
        if (alive()) state = next;
      } catch { /* the banner still shows the real check result */ }
      if (bannerCheck && bannerCheck.status === "available" && bannerCheck.latest) {
        toast(`Version ${bannerCheck.latest.version} is available`, { kind: "good" });
      }
    } catch (error) {
      if (alive()) {
        bannerCheck = { status: "error", error: error?.message || "Could not check for updates.", errorCode: error?.code === "NETWORK" ? "NETWORK" : "BAD_FEED" };
      }
    } finally {
      busy = "";
      if (alive()) paint();
    }
  }

  async function savePrefs(patch) {
    if (busy) return;
    const t = token();
    if (!t) {
      bannerCheck = { status: "error", error: "Your session has ended. Lock the app and sign in again." };
      paint();
      return;
    }
    busy = "save";
    paint();
    try {
      const next = await invoke("update_set_prefs", { token: t, ...patch });
      if (!alive()) return;
      state = next;
      bannerCheck = null;
      dl = { stage: "idle" };
      toast(patch.autoCheck != null && Object.keys(patch).length === 1 ? `Launch checks ${patch.autoCheck ? "on" : "off"}.` : "Update settings saved.", { kind: "good" });
    } catch (error) {
      if (alive()) toast(error?.message || "Could not save update settings.", { kind: "bad" });
    } finally {
      busy = "";
      if (alive()) paint();
    }
  }

  function saveForm(form) {
    if (busy || !state) return;
    const draft = {
      channel: form.querySelector('[data-cc-upd-field="channel"]')?.value || state.channel,
      feedUrl: form.querySelector('[data-cc-upd-field="feedUrl"]')?.value ?? state.feedUrl,
      autoCheck: !!form.querySelector('[data-cc-upd-field="autoCheck"]')?.checked,
    };
    const { patch, error } = prefsPatch(state, draft);
    if (error) { showFormError(error); return; }
    if (!Object.keys(patch).length) {
      showFormError("");
      toast("Everything is already saved.", { kind: "" });
      return;
    }
    savePrefs(patch);
  }

  async function skipVersion() {
    const latest = state?.lastCheck?.latest;
    if (!latest || busy) return;
    await savePrefs({ skippedVersion: latest.version });
    if (alive() && state?.skippedVersion === latest.version) {
      toast(`Version ${latest.version} will be skipped on launch.`, { kind: "" });
    }
  }

  async function downloadUpdate() {
    const latest = state?.lastCheck?.latest;
    if (!latest || busy) return;
    if (dl.stage === "downloading" || dl.stage === "installing") return;
    const t = token();
    if (!t) {
      dl = { stage: "error", error: { code: "UNAUTHENTICATED" }, retry: null };
      paint();
      return;
    }
    if (!latest.downloadUrl || !latest.sha256) {
      dl = { stage: "error", error: { code: "BAD_FEED", message: "This release has no download link or SHA-256 fingerprint." }, retry: null };
      paint();
      return;
    }
    dl = { stage: "downloading", version: latest.version };
    paint();
    try {
      const result = await updater.downloadRelease(t, latest);
      if (!alive()) return;
      if (result?.staged) dl = { stage: "staged", result };
      else if (result?.isInstaller) dl = { stage: "installer", result };
      else dl = { stage: "file", result };
    } catch (error) {
      if (!alive()) return;
      dl = { stage: "error", error, retry: "download" };
    }
    paint();
  }

  async function installUpdate(kind) {
    const t = token();
    const path = installPathFor(dl.result);
    if (!t || !path) return;
    const result = dl.result;
    dl = { stage: "installing", installer: kind === "installer", result };
    paint();
    try {
      await updater.installRelease(t, path);
      // The backend starts the helper and exits the app a moment later. Keep the
      // "Restarting…" panel on screen until the window closes.
    } catch (error) {
      if (!alive()) return;
      dl = {
        stage: "error",
        error,
        retry: "install",
        result,
        title: kind === "installer" ? "The installer could not be opened" : "The update could not be installed",
      };
      paint();
    }
  }

  async function openNotes() {
    try {
      await updater.openWhatsNew();
    } catch (error) {
      toast(error?.message || "Could not open the release notes.", { kind: "bad" });
    }
  }

  async function openPreview() {
    if (!state?.lastCheck?.latest) return;
    try {
      await updater.openUpdateDialog({ check: state.lastCheck });
    } catch (error) {
      toast(error?.message || "Could not open the update dialog.", { kind: "bad" });
    }
  }

  async function openFullNotes() {
    const url = state?.lastCheck?.latest?.url;
    if (!url) return;
    try { await openExternal(url); } catch (error) { toast(error?.message || "Could not open the release notes link.", { kind: "bad" }); }
  }

  async function copyUpdateInfo() {
    if (!state) return;
    const cur = state.current || {};
    const last = state.lastCheck;
    const lastText = last
      ? `${last.status || "unknown"}${last.checkedAt ? ` at ${formatWhen(last.checkedAt) || last.checkedAt}` : ""}${last.latest?.version ? ` (latest ${last.latest.version})` : ""}`
      : "not run yet";
    const text = [
      "Code Companion update info",
      `Installed: v${cur.version || APP_VERSION}${cur.codename ? ` "${cur.codename}"` : ""}`,
      `Channel: ${channelLabel(state.channel || "stable")}`,
      `Feed: ${state.feedUrl || state.defaultFeedUrl || "default feed"}`,
      `Auto-check on launch: ${state.autoCheck ? "on" : "off"}`,
      `Last check: ${lastText}`,
    ].join("\n");
    const ok = await copyText(text);
    toast(ok ? "Update info copied" : "Could not copy the update info.", { kind: ok ? "good" : "warn" });
  }

  function handleAction(action) {
    switch (action) {
      case "copy-info": copyUpdateInfo(); return;
      case "whats-new": openNotes(); return;
      case "check": runCheck(); return;
      case "reload": state = null; init(); return;
      case "download": downloadUpdate(); return;
      case "restart": installUpdate("restart"); return;
      case "installer": installUpdate("installer"); return;
      case "skip": skipVersion(); return;
      case "preview": openPreview(); return;
      case "full-notes": openFullNotes(); return;
      default: return;
    }
  }

  /* ---------- events (delegated on the persistent root) ---------- */
  root.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const button = target?.closest("[data-cc-upd-action]");
    if (!button || !root.contains(button)) return;
    if (button.disabled) return;
    handleAction(button.getAttribute("data-cc-upd-action"));
  });

  root.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.getAttribute("data-cc-upd-field") === "autoCheck" && state) {
      savePrefs({ autoCheck: target.checked });
    }
  });

  root.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.matches("[data-cc-upd-form]")) return;
    event.preventDefault();
    saveForm(form);
  });

  /* ---------- follow updater events (dialog checks, launch checks) ---------- */
  updater.onUpdateChange(() => {
    if (!alive()) return;
    const active = document.activeElement;
    if (active && root.contains(active) && active.getAttribute?.("data-cc-upd-field") === "feedUrl") return;
    window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(refreshQuietly, 140);
  });

  paint();
  init();
}
