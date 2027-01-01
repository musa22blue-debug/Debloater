// Code Companion — owner Security Lab ("hack test") view.
// Runs the real Rust security suite in its sandbox and shows the results as-is.
import { invoke } from "../cc/bridge.js";
import * as auth from "../cc/auth.js";
import { copyText, download, esc, icon, toast } from "../util.js";
import {
  CATEGORY_LABELS, KNOWN_CATEGORIES, LAB_CATEGORIES, SEVERITY_LABELS, categoryCounts, clampScore,
  errorCopy, filterResults, formatDuration, formatWhen, normalizeReport, reportFilename,
  revealDelay, scanLine, scoreBand, statusIcon, statusLabel, statusTone, summarizeReport,
} from "./hacklab-core.js";

const TOTAL_CHECKS = 12;

function reduceMotion() {
  try {
    if (document.documentElement.dataset.motion === "off") return true;
    return !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch { return false; }
}

function animateNumber(node, to, duration = 900) {
  if (!node) return;
  const target = Math.round(Number(to) || 0);
  if (reduceMotion() || duration <= 0) { node.textContent = String(target); return; }
  const from = Number(node.textContent) || 0;
  if (from === target) { node.textContent = String(target); return; }
  const started = performance.now();
  const step = (now) => {
    if (!node.isConnected) return;
    const t = Math.min(1, (now - started) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    node.textContent = String(Math.round(from + (target - from) * eased));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function shellHtml() {
  return `
  <section class="cc-lab" aria-labelledby="ccLabTitle">
    <header class="cc-lab-head">
      <div class="cc-lab-emblem" aria-hidden="true">
        <span class="cc-lab-emblem-ring"></span>
        <span class="cc-lab-emblem-core">${icon("shield")}</span>
      </div>
      <div class="cc-lab-headcopy">
        <div class="eyebrow">Owner tools · Security</div>
        <h2 class="cc-lab-title" id="ccLabTitle">Security Lab</h2>
        <p class="cc-lab-sub">Real checks against Code Companion's own security code. They run in a sandbox and never touch your accounts.</p>
      </div>
      <div class="cc-lab-headact">
        <button class="btn primary cc-lab-runbtn" type="button" data-cc-lab-run>
          <span class="cc-lab-runbtn-ico" data-cc-lab-runico>${icon("bolt")}</span>
          <span data-cc-lab-runlabel>Run all tests</span>
        </button>
      </div>
    </header>

    <div class="cc-lab-banner" data-cc-lab-banner role="alert" hidden></div>

    <div class="cc-lab-scan" data-cc-lab-scan hidden aria-live="polite">
      <div class="cc-lab-scan-bar">
        <i></i><i></i><i></i>
        <span>cc-security · sandbox</span>
        <em data-cc-lab-elapsed>0.0s</em>
      </div>
      <div class="cc-lab-scan-body">
        <div class="cc-lab-scan-beam" aria-hidden="true"></div>
        <span class="cc-lab-spinner" aria-hidden="true"></span>
        <div class="cc-lab-scan-copy">
          <b data-cc-lab-scanline>Running security checks…</b>
          <small>${TOTAL_CHECKS} checks · isolated sandbox · real results, nothing is simulated</small>
        </div>
      </div>
      <div class="cc-lab-scan-progress" aria-hidden="true"><i></i></div>
    </div>

    <div class="cc-lab-loading" data-cc-lab-loading>
      <i></i><i></i><i></i>
    </div>

    <div class="cc-lab-dash" data-cc-lab-dash hidden>
      <div class="cc-lab-scorecard" data-cc-lab-scorecard>
        <div class="cc-lab-ringwrap" aria-hidden="true">
          <svg class="cc-lab-ring" viewBox="0 0 132 132">
            <circle class="cc-lab-ring-track" cx="66" cy="66" r="56"></circle>
            <circle class="cc-lab-ring-fill" data-cc-lab-ring cx="66" cy="66" r="56" pathLength="100"></circle>
          </svg>
          <div class="cc-lab-ringnum"><b data-cc-lab-score>0</b><small>/ 100</small></div>
        </div>
        <div class="cc-lab-scorecopy">
          <span class="cc-lab-band" data-cc-lab-band>—</span>
          <b class="cc-lab-summaryline" data-cc-lab-summary>—</b>
          <small class="cc-lab-when" data-cc-lab-when>—</small>
        </div>
      </div>
      <div class="cc-lab-statgrid">
        <div class="cc-lab-stat is-good">
          <span class="cc-lab-stat-ico">${icon("check")}</span>
          <b data-cc-lab-passed>0</b>
          <small>Passed</small>
        </div>
        <div class="cc-lab-stat is-warn">
          <span class="cc-lab-stat-ico">${icon("alert")}</span>
          <b data-cc-lab-warned>0</b>
          <small>Warnings</small>
        </div>
        <div class="cc-lab-stat is-bad">
          <span class="cc-lab-stat-ico">${icon("x")}</span>
          <b data-cc-lab-failed>0</b>
          <small>Failed</small>
        </div>
        <div class="cc-lab-stat is-meta">
          <span class="cc-lab-stat-ico">${icon("clock")}</span>
          <b data-cc-lab-dur>—</b>
          <small>Run time</small>
        </div>
      </div>
    </div>

    <div class="cc-lab-empty" data-cc-lab-empty hidden>
      <div class="cc-lab-empty-art" aria-hidden="true">${icon("shield")}</div>
      <h3>No security report yet</h3>
      <p>Run the suite to probe password hashing, account lockout, session tokens, vault tampering, hostile input, update integrity and more. Every check returns a real pass, warning or failure.</p>
      <ul class="cc-lab-empty-chips" aria-label="Checks in the suite">
        ${LAB_CATEGORIES.filter((c) => c.id !== "all").map((c) => `<li>${esc(c.label)}</li>`).join("")}
      </ul>
      <button class="btn primary" type="button" data-cc-lab-run>${icon("bolt")} Run all tests</button>
    </div>

    <div class="cc-lab-report" data-cc-lab-report hidden>
      <div class="cc-lab-toolbar">
        <div class="cc-lab-cats" role="group" aria-label="Filter checks" data-cc-lab-cats></div>
        <div class="cc-lab-tools">
          <button class="btn secondary sm" type="button" data-cc-lab-copy>${icon("copy")} Copy report</button>
          <button class="btn secondary sm" type="button" data-cc-lab-export>${icon("download")} Export JSON</button>
        </div>
      </div>
      <div class="cc-lab-list" data-cc-lab-list></div>
    </div>

    <p class="cc-lab-foot">${icon("info")} <span>The sandbox runs the same rules the app uses. Your accounts, sessions and vault are never changed by a test.</span></p>
  </section>`;
}

export function mountHackLab(host) {
  if (!host) return;
  host.innerHTML = shellHtml();
  const root = host.querySelector(".cc-lab");
  const el = {
    banner: root.querySelector("[data-cc-lab-banner]"),
    scan: root.querySelector("[data-cc-lab-scan]"),
    scanline: root.querySelector("[data-cc-lab-scanline]"),
    elapsed: root.querySelector("[data-cc-lab-elapsed]"),
    loading: root.querySelector("[data-cc-lab-loading]"),
    dash: root.querySelector("[data-cc-lab-dash]"),
    scorecard: root.querySelector("[data-cc-lab-scorecard]"),
    ring: root.querySelector("[data-cc-lab-ring]"),
    score: root.querySelector("[data-cc-lab-score]"),
    band: root.querySelector("[data-cc-lab-band]"),
    summary: root.querySelector("[data-cc-lab-summary]"),
    when: root.querySelector("[data-cc-lab-when]"),
    passed: root.querySelector("[data-cc-lab-passed]"),
    warned: root.querySelector("[data-cc-lab-warned]"),
    failed: root.querySelector("[data-cc-lab-failed]"),
    dur: root.querySelector("[data-cc-lab-dur]"),
    empty: root.querySelector("[data-cc-lab-empty]"),
    report: root.querySelector("[data-cc-lab-report]"),
    cats: root.querySelector("[data-cc-lab-cats]"),
    list: root.querySelector("[data-cc-lab-list]"),
    runBtn: root.querySelector(".cc-lab-runbtn"),
    runIco: root.querySelector("[data-cc-lab-runico]"),
    runLabel: root.querySelector("[data-cc-lab-runlabel]"),
  };

  let report = null;
  let loading = true;
  let running = false;
  let justRevealed = false;
  let filter = "all";
  let banner = null;       // { tone, title, text, account? }
  let seq = 0;
  let scanTimer = 0;
  let tickTimer = 0;
  let scanStarted = 0;
  let loadingFor = 0;

  function alive() { return host.isConnected && root.isConnected; }
  function token() { return auth.getSession?.()?.token || ""; }

  function setBanner(next) {
    banner = next;
    paintBanner();
  }

  function paintBanner() {
    if (!el.banner) return;
    if (!banner) { el.banner.hidden = true; el.banner.innerHTML = ""; return; }
    el.banner.hidden = false;
    el.banner.className = `cc-lab-banner is-${banner.tone || "bad"}`;
    el.banner.innerHTML = `
      <span class="cc-lab-banner-ico" aria-hidden="true">${icon(banner.tone === "good" ? "check" : "alert")}</span>
      <div class="cc-lab-banner-copy">
        <b>${esc(banner.title || "")}</b>
        <p>${esc(banner.text || "")}</p>
      </div>
      ${banner.account ? `<button class="btn secondary sm" type="button" data-cc-lab-account>${icon("user")} Account</button>` : ""}`;
  }

  function paintChrome() {
    const busy = running;
    root.classList.toggle("is-running", busy);
    if (el.runBtn) el.runBtn.disabled = busy;
    if (el.runLabel) el.runLabel.textContent = busy ? "Running checks…" : report ? "Run again" : "Run all tests";
    if (el.runIco) el.runIco.innerHTML = busy ? `<span class="cc-lab-spinner tiny" aria-hidden="true"></span>` : icon("bolt");
    el.scan.hidden = !busy;
    el.loading.hidden = busy || !loading || !!report;
    el.empty.hidden = busy || loading || !!report;
    el.dash.hidden = busy || loading || !report;
    el.report.hidden = busy || loading || !report;
  }

  function paintScore(animate) {
    const score = clampScore(report.score);
    const band = scoreBand(score);
    el.scorecard.classList.remove("is-good", "is-warn", "is-bad");
    el.scorecard.classList.add(`is-${band.tone}`);
    el.band.textContent = band.label;
    el.band.className = `cc-lab-band is-${band.tone}`;
    el.summary.textContent = summarizeReport(report);
    el.when.textContent = report.finishedAt || report.startedAt
      ? `Last run ${formatWhen(report.finishedAt || report.startedAt)} · ${formatDuration(report.durationMs)} total`
      : "Run finished";
    el.passed.textContent = String(report.passed);
    el.warned.textContent = String(report.warned);
    el.failed.textContent = String(report.failed);
    el.dur.textContent = formatDuration(report.durationMs);
    if (animate && !reduceMotion()) {
      el.ring.style.transition = "none";
      el.ring.style.strokeDashoffset = "100";
      el.score.textContent = "0";
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!el.ring.isConnected) return;
          el.ring.style.transition = "";
          el.ring.style.strokeDashoffset = String(100 - score);
          animateNumber(el.score, score, 950);
        });
      });
    } else {
      // No count-up (reduced motion, or a repaint without reveal): show the real score now.
      el.ring.style.transition = "none";
      el.ring.style.strokeDashoffset = String(100 - score);
      el.score.textContent = String(score);
    }
  }

  function paintCats() {
    if (!report) { el.cats.innerHTML = ""; return; }
    const counts = categoryCounts(report.results);
    const extra = Object.keys(counts).filter((id) => id !== "all" && !KNOWN_CATEGORIES.includes(id));
    const chips = [
      ...LAB_CATEGORIES,
      ...extra.map((id) => ({ id, label: CATEGORY_LABELS[id] || id })),
    ];
    el.cats.innerHTML = chips.map((c) => {
      const active = filter === c.id;
      const count = counts[c.id] ?? 0;
      return `<button class="cc-lab-cat${active ? " is-active" : ""}" type="button" data-cc-lab-cat="${esc(c.id)}" aria-pressed="${active}">
        <span>${esc(c.label)}</span><em>${count}</em>
      </button>`;
    }).join("");
  }

  function cardHtml(r, index, reveal) {
    const tone = statusTone(r.status);
    const sev = SEVERITY_LABELS[r.severity] || SEVERITY_LABELS.medium;
    const evidence = Array.isArray(r.evidence) && r.evidence.length
      ? `<div class="cc-lab-evidence"><div class="cc-lab-evidence-head">evidence</div>${r.evidence.map((line) => `<code>${esc(line)}</code>`).join("")}</div>`
      : "";
    const style = reveal ? ` style="animation-delay:${revealDelay(index)}ms"` : "";
    return `<article class="cc-lab-card is-${tone}${reveal ? " cc-lab-card--in" : ""}"${style}>
      <div class="cc-lab-card-ico" aria-hidden="true">${icon(statusIcon(r.status))}</div>
      <div class="cc-lab-card-main">
        <div class="cc-lab-card-top">
          <h3>${esc(r.name)}</h3>
          <span class="cc-lab-pill is-${tone}">${icon(statusIcon(r.status))} ${esc(statusLabel(r.status))}</span>
          <span class="cc-lab-chip sev-${esc(r.severity)}" title="Severity">${esc(sev)}</span>
          <span class="cc-lab-ms" title="Run time">${esc(formatDuration(r.durationMs))}</span>
        </div>
        <p class="cc-lab-card-sum">${esc(r.summary)}</p>
        <details class="cc-lab-more">
          <summary>Details &amp; evidence</summary>
          <div class="cc-lab-more-body">
            <p>${esc(r.detail)}</p>
            ${evidence}
          </div>
        </details>
      </div>
    </article>`;
  }

  function paintList(reveal) {
    if (!report) { el.list.innerHTML = ""; return; }
    const items = filterResults(report.results, filter);
    if (!items.length) {
      el.list.innerHTML = `<div class="cc-lab-none">${icon("info")} No checks ran in this category.</div>`;
      return;
    }
    el.list.innerHTML = items.map((r, i) => cardHtml(r, i, reveal)).join("");
  }

  function paintAll({ animateScore = false, reveal = false } = {}) {
    paintChrome();
    paintBanner();
    if (!report || running || loading) return;
    paintScore(animateScore);
    paintCats();
    paintList(reveal);
  }

  async function loadLast() {
    const t = token();
    if (!t) { loading = false; setBanner({ tone: "bad", ...errorCopy({ code: "UNAUTHENTICATED" }) }); paintAll(); return; }
    const my = ++loadingFor;
    loading = true;
    paintAll();
    try {
      const raw = await invoke("security_last", { token: t });
      if (!alive() || my !== loadingFor) return;
      report = raw && typeof raw === "object" ? normalizeReport(raw) : null;
    } catch (error) {
      if (!alive() || my !== loadingFor) return;
      const copy = errorCopy(error);
      // A missing report is not an error; real errors get a clear banner.
      if (error?.code === "UNAUTHENTICATED" || error?.code === "FORBIDDEN" || error?.code === "NO_DESKTOP") {
        setBanner({ tone: "bad", ...copy });
      }
    } finally {
      if (alive() && my === loadingFor) {
        loading = false;
        justRevealed = false;
        paintAll({ animateScore: false, reveal: false });
      }
    }
  }

  function startScan() {
    scanStarted = performance.now();
    let line = 0;
    el.scanline.textContent = scanLine(0);
    el.elapsed.textContent = "0.0s";
    window.clearInterval(scanTimer);
    window.clearInterval(tickTimer);
    scanTimer = window.setInterval(() => {
      if (!alive()) { stopScan(); return; }
      line += 1;
      el.scanline.textContent = scanLine(line);
    }, 1100);
    tickTimer = window.setInterval(() => {
      if (!alive()) { stopScan(); return; }
      const s = (performance.now() - scanStarted) / 1000;
      el.elapsed.textContent = `${s.toFixed(1)}s`;
    }, 100);
  }

  function stopScan() {
    window.clearInterval(scanTimer);
    window.clearInterval(tickTimer);
    scanTimer = 0;
    tickTimer = 0;
  }

  async function run() {
    if (running) return;
    const t = token();
    if (!t) {
      setBanner({ tone: "bad", ...errorCopy({ code: "UNAUTHENTICATED" }) });
      return;
    }
    const my = ++seq;
    loadingFor += 1; // cancel any pending "load last" result
    running = true;
    loading = false;
    banner = null;
    justRevealed = false;
    paintAll();
    startScan();
    const began = performance.now();
    try {
      const raw = await invoke("security_run", { token: t });
      if (!alive() || my !== seq) return;
      report = normalizeReport(raw);
      filter = "all";
      justRevealed = true;
    } catch (error) {
      if (!alive() || my !== seq) return;
      const copy = errorCopy(error);
      banner = { tone: "bad", ...copy };
    } finally {
      if (my === seq) {
        const elapsed = performance.now() - began;
        if (elapsed < 500 && !reduceMotion()) {
          // Let the scan panel register for a beat so the run never flickers.
          await new Promise((resolve) => window.setTimeout(resolve, 500 - elapsed));
        }
        if (alive() && my === seq) {
          stopScan();
          running = false;
          paintAll({ animateScore: justRevealed, reveal: justRevealed });
          justRevealed = false;
        }
      }
    }
  }

  host.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest("[data-cc-lab-run]")) { run(); return; }
    const cat = target.closest("[data-cc-lab-cat]");
    if (cat) {
      filter = cat.getAttribute("data-cc-lab-cat") || "all";
      paintCats();
      paintList(false);
      return;
    }
    if (target.closest("[data-cc-lab-copy]")) {
      if (!report) return;
      copyText(JSON.stringify(report, null, 2)).then((ok) => {
        toast(ok ? "Security report copied as JSON." : "Could not copy the report. Select the text instead.", { kind: ok ? "good" : "warn" });
      });
      return;
    }
    if (target.closest("[data-cc-lab-export]")) {
      if (!report) return;
      const name = reportFilename(report);
      if (download(name, JSON.stringify(report, null, 2), "application/json")) toast(`${name} saved to your Downloads folder`, { kind: "good" });
      else toast("The report could not be saved. Try again.", { kind: "bad" });
      return;
    }
    if (target.closest("[data-cc-lab-account]")) {
      auth.openAccountModal?.();
    }
  });

  // Start: show saved report first (if any).
  loading = true;
  paintAll();
  loadLast();
}
