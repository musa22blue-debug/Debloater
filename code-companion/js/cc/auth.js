// Code Companion — local account gate: onboarding wizard, sign-in lock screen,
// recovery flow and the account menu. Sessions live in memory only; every
// credential check is done by the Rust shell through invoke().
import { invoke } from "./bridge.js";
import { esc, icon, trap, copyText, download, toast } from "../util.js";
import {
  APP_NAME, APP_VERSION, APP_CODENAME, AVATAR_COLORS, VIBE_PRESETS, GOAL_CHOICES, DAILY_GOALS,
  STEP_TITLES, STEP_COUNT, normalizeUsername, usernameIssue, displayNameIssue, cleanDisplayName,
  passwordChecks, passwordIssue, passwordScore, PASSWORD_SCORE_LABELS, normalizeRecoveryCode,
  recoveryCodeValid, initials, avatarColorFor, memberSince, roleLabel, greetName, formatCountdown,
  loginError, buildPersonalization, presetById, goalLabel,
} from "./gate-core.js";

let session = null;
let hooks = { onUnlock: null, onLock: null };
const listeners = new Set();
let status = { hasAccounts: false, accounts: [] };
let timer = 0;
let screenToken = 0;
let wizard = null;
let modal = null; // open account menu

/* ---------- small DOM helpers ---------- */

function ensureHost(id, cls = "") {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("div");
    el.id = id;
    if (cls) el.className = cls;
    document.body.appendChild(el);
  }
  return el;
}

function gateHost() {
  return ensureHost("ccGate", "cc-gate-host");
}

function setLocked(on) {
  document.body.classList.toggle("cc-locked", !!on);
}

function stopTimer() {
  if (timer) {
    window.clearInterval(timer);
    timer = 0;
  }
}

function lastAccount() {
  try { return localStorage.getItem("code-companion.lastAccount") || ""; } catch { return ""; }
}

function rememberAccount(username) {
  try { localStorage.setItem("code-companion.lastAccount", username); } catch { /* storage off */ }
}

function emit() {
  const detail = { session: getSession(), user: session ? { ...session.user } : null, isOwner: isOwner() };
  for (const fn of listeners) {
    try { fn(detail); } catch { /* listeners must not break auth */ }
  }
  try { document.dispatchEvent(new CustomEvent("cc:auth", { detail })); } catch { /* ignore */ }
}

function shake(node) {
  if (!node) return;
  node.classList.remove("cc-shake");
  void node.offsetWidth;
  node.classList.add("cc-shake");
}

function showFormError(el, form, text) {
  if (!el) return;
  el.hidden = false;
  el.className = "cc-error";
  el.innerHTML = `${icon("alert")}<span>${esc(text)}</span>`;
  shake(form);
}

/* ---------- shared shell pieces ---------- */

function storyHtml(variant = "signin") {
  const copy = variant === "onboarding"
    ? {
      title: "Learn code.<br><em>Make things.</em>",
      lede: "Code Companion is a calm home for learning Python and Godot — with a real playground, quick games and Refine AI beside you.",
    }
    : {
      title: "Your study desk,<br><em>sharpened.</em>",
      lede: "Lessons, a real Python playground, quick games and Refine AI to check your code — all in one calm app that stays on your PC.",
    };
  return `<aside class="cc-story" aria-hidden="true">
    <div class="cc-story-glow cc-glow-a"></div>
    <div class="cc-story-glow cc-glow-b"></div>
    <div class="cc-story-top">
      <div class="cc-brand">
        <img class="cc-brand-tile" src="./assets/brand/icon.svg" alt="" width="42" height="42" />
        <span class="cc-brand-copy"><b>${esc(APP_NAME)}</b><small>Study studio for Python &amp; Godot</small></span>
      </div>
    </div>
    <div class="cc-story-mid">
      <div class="cc-story-kicker">Version ${esc(APP_VERSION)} \u00B7 ${esc(APP_CODENAME)}</div>
      <h2 class="cc-story-title">${copy.title}</h2>
      <p class="cc-story-lede">${esc(copy.lede)}</p>
      <ul class="cc-story-points">
        <li><span class="cc-pt-ico">${icon("book")}</span><div><b>Learn by doing</b><small>59 guided lessons across Python and Godot 4.</small></div></li>
        <li><span class="cc-pt-ico">${icon("terminal")}</span><div><b>Build and play</b><small>A real Python playground, nine quick games and Refine AI.</small></div></li>
        <li><span class="cc-pt-ico">${icon("lock")}</span><div><b>Yours alone</b><small>Your account and progress stay on this PC.</small></div></li>
      </ul>
    </div>
    <div class="cc-story-foot">${icon("lock")}<span>Local-first \u00B7 v${esc(APP_VERSION)} ${esc(APP_CODENAME)} \u00B7 Nothing leaves this PC</span></div>
  </aside>`;
}

function footerHtml() {
  return `<footer class="cc-panel-foot">
    <span class="cc-foot-note">v${esc(APP_VERSION)} \u00B7 ${esc(APP_CODENAME)} \u00B7 Local-first — your data stays on this PC</span>
    <button class="cc-link cc-foot-link" type="button" data-cc-check-updates>${icon("refresh")}<span>Check for updates</span></button>
  </footer>`;
}

let gateFramePlayed = false;

function gateShell(mode, variant, inner) {
  // The entrance plays on the first frame only; wizard steps and form re-renders keep the frame still.
  const enter = gateFramePlayed ? "" : " cc-frame-enter";
  gateFramePlayed = true;
  return `<div class="cc-gate cc-gate-${mode}" data-mode="${mode}"><div class="cc-gate-frame${enter}">${storyHtml(variant)}<main class="cc-panel"><div class="cc-panel-inner">${inner}</div>${footerHtml()}</main></div></div>`;
}

function wireFooter(root) {
  root.querySelectorAll("[data-cc-check-updates]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (typeof window.__ccCheckUpdates === "function") window.__ccCheckUpdates();
    });
  });
}

function avatarHtml(user, size = 36) {
  const label = (user && (user.displayName || user.username)) || "?";
  return `<span class="cc-avatar" data-avatar="${esc(avatarColorFor(user))}" style="--sz:${size}px" aria-hidden="true">${esc(initials(label))}</span>`;
}

function renderLoading(text) {
  const gate = gateHost();
  gate.hidden = false;
  gate.innerHTML = `<div class="cc-gate cc-gate-loading" data-mode="loading">
    <div class="cc-loading-card">
      <img src="./assets/brand/icon.svg" alt="" width="56" height="56" />
      <div class="cc-loading-copy"><b>${esc(APP_NAME)}</b><span>${esc(text)}</span></div>
      <span class="cc-spin cc-spin-lg" aria-hidden="true"></span>
    </div>
  </div>`;
}

function renderFatal(error) {
  const gate = gateHost();
  gate.hidden = false;
  const code = error && error.code;
  const message = (error && error.message) || "Code Companion could not open the account gate.";
  const hint = code === "NO_DESKTOP"
    ? "Open Code Companion from its desktop app to sign in. Accounts are handled by the Rust shell, not the browser."
    : code === "IO"
      ? "The account vault could not be read or saved. Check that the app can write to its data folder and try again."
      : "Try again. If it keeps failing, restart Code Companion.";
  gate.innerHTML = `<div class="cc-gate cc-gate-fatal" data-mode="fatal">
    <div class="cc-fatal-card" role="alert">
      <img src="./assets/brand/icon.svg" alt="" width="56" height="56" />
      <div class="cc-kicker">Account gate</div>
      <h1 class="cc-h1">We could not open your account.</h1>
      <p class="cc-sub">${esc(message)}</p>
      <p class="cc-fineprint">${esc(hint)}</p>
      <button class="cc-btn primary lg block" type="button" id="ccFatalRetry">${icon("refresh")} Try again</button>
    </div>
  </div>`;
  gate.querySelector("#ccFatalRetry")?.addEventListener("click", () => { initAuth({}); });
}

/* ---------- sign-in lock screen ---------- */

function accountChipHtml(account, selected) {
  return `<button class="cc-account${selected ? " is-selected" : ""}" type="button" role="radio" aria-checked="${selected}" data-cc-account="${esc(account.username)}">
    ${avatarHtml(account, 34)}
    <span class="cc-account-copy"><b>${esc(account.displayName || account.username)}</b><small>@${esc(account.username)}</small></span>
    ${account.role === "owner" ? `<span class="cc-role is-owner">Owner</span>` : ""}
  </button>`;
}

function identityHtml(account) {
  return `<div class="cc-identity">
    ${avatarHtml(account, 46)}
    <div class="cc-identity-copy">
      <b>${esc(account.displayName || account.username)}</b>
      <small>@${esc(account.username)}${account.role === "owner" ? ` <span class="cc-role is-owner">Owner</span>` : ""}</small>
    </div>
  </div>`;
}

function renderSignIn(opts = {}) {
  stopTimer();
  const tick = ++screenToken;
  const gate = gateHost();
  const accounts = status.accounts || [];
  if (!accounts.length) { startOnboarding({ startAt: 1 }); return; }
  const wanted = normalizeUsername(opts.username || lastAccount());
  const selected = accounts.find((a) => a.username === wanted) || accounts.find((a) => a.role === "owner") || accounts[0];
  const multi = accounts.length > 1;
  let lockUntil = Number(selected.lockRemainingMs) > 0 ? Date.now() + Number(selected.lockRemainingMs) : 0;
  let busy = false;

  setLocked(true);
  gate.hidden = false;
  gate.innerHTML = gateShell("signin", "signin", `
    <div class="cc-auth">
      <div class="cc-auth-head">
        <div class="cc-kicker">Welcome back</div>
        <h1 class="cc-h1" id="ccGateTitle">Unlock your study desk.</h1>
        <p class="cc-sub">Code Companion keeps every lesson, note and game on this PC. Sign in to pick up where you left off.</p>
      </div>
      ${multi ? `<div class="cc-accounts" role="radiogroup" aria-label="Choose account">${accounts.map((a) => accountChipHtml(a, a.id === selected.id)).join("")}</div>` : identityHtml(selected)}
      <form class="cc-form" id="ccLoginForm" novalidate autocomplete="off">
        <div class="cc-field">
          <div class="cc-label-row">
            <label for="ccLoginPass">Password</label>
            <span class="cc-caps" id="ccCaps" hidden>${icon("alert")} Caps Lock is on</span>
          </div>
          <div class="cc-control">
            <span class="cc-lead">${icon("lock")}</span>
            <input class="cc-input has-lead has-trail" id="ccLoginPass" type="password" autocomplete="current-password" placeholder="Enter your password" aria-describedby="ccLoginError" />
            <button class="cc-reveal" id="ccLoginReveal" type="button" aria-label="Show password" aria-pressed="false">${icon("eye")}</button>
          </div>
        </div>
        <div class="cc-error" id="ccLoginError" role="alert" hidden></div>
        <button class="cc-btn primary lg block" id="ccLoginSubmit" type="submit"><span class="cc-btn-ico">${icon("login")}</span><span class="cc-btn-label">Sign in</span></button>
      </form>
      <div class="cc-alt-row">
        <button class="cc-link" type="button" id="ccForgot">Forgot password? Use a recovery code</button>
        <button class="cc-link" type="button" id="ccNewAccount">Create another account</button>
      </div>
    </div>`);
  wireFooter(gate);

  const form = gate.querySelector("#ccLoginForm");
  const pass = gate.querySelector("#ccLoginPass");
  const reveal = gate.querySelector("#ccLoginReveal");
  const errEl = gate.querySelector("#ccLoginError");
  const submit = gate.querySelector("#ccLoginSubmit");
  const label = submit.querySelector(".cc-btn-label");
  const caps = gate.querySelector("#ccCaps");

  const hideError = () => { errEl.hidden = true; };
  const showError = (text, tone = "bad", withShake = true) => {
    errEl.hidden = false;
    errEl.className = `cc-error${tone === "note" ? " is-note" : ""}`;
    errEl.innerHTML = `${icon(tone === "note" ? "clock" : "alert")}<span>${esc(text)}</span>`;
    if (withShake) shake(form);
  };

  const paintLock = () => {
    if (!lockUntil) return false;
    const left = lockUntil - Date.now();
    if (left <= 0) {
      lockUntil = 0;
      stopTimer();
      if (screenToken !== tick) return false;
      submit.disabled = false;
      label.textContent = "Sign in";
      hideError();
      pass.focus();
      return false;
    }
    if (screenToken !== tick) return false;
    submit.disabled = true;
    label.textContent = `Try again in ${formatCountdown(left)}`;
    errEl.hidden = false;
    errEl.className = "cc-error is-note";
    errEl.innerHTML = `${icon("clock")}<span>Too many tries. Sign-in is locked for ${esc(formatCountdown(left))}. You can try again when the timer ends.</span>`;
    return true;
  };
  const startLockTimer = () => {
    stopTimer();
    if (!paintLock()) return;
    timer = window.setInterval(() => { if (!paintLock()) stopTimer(); }, 250);
  };

  const updateCaps = (event) => {
    const on = typeof event.getModifierState === "function" ? event.getModifierState("CapsLock") : false;
    caps.hidden = !on;
  };
  pass.addEventListener("keydown", updateCaps);
  pass.addEventListener("keyup", updateCaps);
  pass.addEventListener("blur", () => { caps.hidden = true; });
  pass.addEventListener("input", () => { if (!lockUntil) hideError(); });

  reveal.addEventListener("click", () => {
    const show = pass.type === "password";
    pass.type = show ? "text" : "password";
    reveal.setAttribute("aria-pressed", String(show));
    reveal.setAttribute("aria-label", show ? "Hide password" : "Show password");
    reveal.classList.toggle("is-on", show);
    pass.focus();
  });

  gate.querySelectorAll("[data-cc-account]").forEach((chip) => {
    chip.addEventListener("click", () => {
      if (busy) return;
      renderSignIn({ username: chip.dataset.ccAccount });
    });
  });

  gate.querySelector("#ccForgot")?.addEventListener("click", () => renderRecover(selected.username));
  gate.querySelector("#ccNewAccount")?.addEventListener("click", () => startOnboarding({ startAt: 1 }));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || lockUntil) return;
    if (!pass.value) { showError("Enter your password."); pass.focus(); return; }
    busy = true;
    submit.disabled = true;
    label.textContent = "Signing in…";
    hideError();
    try {
      const res = await invoke("auth_login", { username: selected.username, password: pass.value });
      if (screenToken !== tick) return;
      finishUnlock(res, { isNewAccount: false, personalization: null });
    } catch (error) {
      if (screenToken !== tick) return;
      busy = false;
      submit.disabled = false;
      label.textContent = "Sign in";
      const mapped = loginError(error);
      pass.value = "";
      if (mapped.lockMs > 0) {
        lockUntil = Date.now() + mapped.lockMs;
        startLockTimer();
      } else {
        showError(mapped.text);
        pass.focus();
      }
    }
  });

  if (opts.reason) showError(opts.reason, opts.tone || "note", false);
  if (lockUntil) startLockTimer();
  if (opts.focus !== false) window.setTimeout(() => { if (screenToken === tick) pass.focus(); }, 50);
}

/* ---------- recovery flow ---------- */

function wireCodeActions(root, { code, account, filename, copySel, downloadSel, savedSel, nextSel }) {
  const copyBtn = root.querySelector(copySel);
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const ok = await copyText(code);
      if (!ok) return;
      const original = copyBtn.innerHTML;
      copyBtn.innerHTML = `${icon("check")} Copied`;
      window.setTimeout(() => { if (copyBtn.isConnected) copyBtn.innerHTML = original; }, 1600);
    });
  }
  const dl = root.querySelector(downloadSel);
  if (dl) {
    const original = dl.innerHTML;
    const actions = dl.closest(".cc-inline-actions");
    let status = actions?.parentElement?.querySelector(".cc-dl-status");
    if (actions && !status) {
      status = document.createElement("p");
      status.className = "cc-dl-status";
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      status.hidden = true;
      actions.insertAdjacentElement("afterend", status);
    }
    let resetTimer = 0;
    dl.addEventListener("click", () => {
      const text = `${APP_NAME} recovery code\n${"=".repeat(34)}\n\nAccount: @${account}\nCode: ${code}\n\nThis code is the only way to reset your Code Companion password.\nKeep it private. Anyone with this code can reset the password on this PC.\n`;
      const ok = download(filename, text, "text/plain");
      if (!ok) {
        if (status) {
          status.className = "cc-dl-status is-bad";
          status.hidden = false;
          status.innerHTML = `${icon("info")}<span>The download did not start. Use <b>Copy code</b> and paste it into a file instead.</span>`;
        }
        toast("The download did not start. Copy the code instead.", { kind: "bad" });
        return;
      }
      // Make the result impossible to miss: button state, a status line and auto-tick the saved box.
      dl.classList.add("is-done");
      dl.innerHTML = `${icon("check")} Downloaded`;
      dl.title = `${filename} was saved to your Downloads folder. Click to download again.`;
      if (status) {
        status.className = "cc-dl-status is-good";
        status.hidden = false;
        status.innerHTML = `${icon("check")}<span><b>${esc(filename)}</b> is in your Downloads folder${account ? ` — open it to check that the code for @${esc(account)} is inside` : ""}. Click the button again to save another copy.</span>`;
      }
      const savedBox = root.querySelector(savedSel);
      if (savedBox && !savedBox.checked) {
        savedBox.checked = true;
        savedBox.dispatchEvent(new Event("change", { bubbles: true }));
      }
      toast(`${filename} downloaded — check your Downloads folder`, { kind: "good" });
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        if (!dl.isConnected) return;
        dl.innerHTML = original;
        dl.classList.remove("is-done");
        dl.title = "Download the recovery code as a .txt file";
      }, 6000);
    });
  }
  const saved = root.querySelector(savedSel);
  const next = root.querySelector(nextSel);
  if (saved && next) {
    const sync = () => { next.disabled = !saved.checked; };
    saved.addEventListener("change", sync);
    sync();
  }
}

function renderRecover(username = "") {
  stopTimer();
  const tick = ++screenToken;
  const gate = gateHost();
  let busy = false;
  let lockUntil = 0;

  setLocked(true);
  gate.hidden = false;
  gate.innerHTML = gateShell("signin", "signin", `
    <div class="cc-auth">
      <div class="cc-auth-head">
        <div class="cc-kicker">Account recovery</div>
        <h1 class="cc-h1" id="ccGateTitle">Reset with your recovery code.</h1>
        <p class="cc-sub">Enter the CC-XXXX-XXXX-XXXX code you saved when you created the account. You will set a new password and get a fresh recovery code.</p>
      </div>
      <form class="cc-form" id="ccRecoverForm" novalidate autocomplete="off">
        <div class="cc-field">
          <label for="ccRecUser">Username</label>
          <div class="cc-control"><span class="cc-lead">${icon("user")}</span><input class="cc-input has-lead" id="ccRecUser" type="text" spellcheck="false" autocomplete="username" placeholder="your username" value="${esc(normalizeUsername(username))}" data-autofocus /></div>
        </div>
        <div class="cc-field">
          <label for="ccRecCode">Recovery code</label>
          <div class="cc-control"><span class="cc-lead">${icon("key")}</span><input class="cc-input has-lead cc-mono" id="ccRecCode" type="text" spellcheck="false" autocomplete="off" placeholder="CC-XXXX-XXXX-XXXX" maxlength="24" /></div>
        </div>
        <div class="cc-field">
          <label for="ccRecPass">New password</label>
          <div class="cc-control">
            <span class="cc-lead">${icon("lock")}</span>
            <input class="cc-input has-lead has-trail" id="ccRecPass" type="password" autocomplete="new-password" placeholder="At least 10 characters, letter + number" />
            <button class="cc-reveal" type="button" data-reveal="ccRecPass" aria-label="Show password" aria-pressed="false">${icon("eye")}</button>
          </div>
          <div class="cc-strength" data-score="0" id="ccRecStrength" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
          <span class="cc-hint" id="ccRecStrengthText">Use 10+ characters with a letter and a number.</span>
        </div>
        <div class="cc-field">
          <label for="ccRecConfirm">Confirm new password</label>
          <div class="cc-control"><span class="cc-lead">${icon("lock")}</span><input class="cc-input has-lead" id="ccRecConfirm" type="password" autocomplete="new-password" placeholder="Type it again" /></div>
        </div>
        <div class="cc-error" id="ccRecError" role="alert" hidden></div>
        <button class="cc-btn primary lg block" id="ccRecSubmit" type="submit">${icon("key")} <span class="cc-btn-label">Reset password &amp; sign in</span></button>
        <button class="cc-btn ghost block" type="button" id="ccRecBack">${icon("arrow-left")} Back to sign in</button>
      </form>
    </div>`);
  wireFooter(gate);

  const form = gate.querySelector("#ccRecoverForm");
  const errEl = gate.querySelector("#ccRecError");
  const submit = gate.querySelector("#ccRecSubmit");
  const label = submit.querySelector(".cc-btn-label");
  const userInput = gate.querySelector("#ccRecUser");
  const codeInput = gate.querySelector("#ccRecCode");
  const passInput = gate.querySelector("#ccRecPass");
  const confirmInput = gate.querySelector("#ccRecConfirm");
  const strength = gate.querySelector("#ccRecStrength");
  const strengthText = gate.querySelector("#ccRecStrengthText");

  const showError = (text, tone = "bad") => {
    errEl.hidden = false;
    errEl.className = `cc-error${tone === "note" ? " is-note" : ""}`;
    errEl.innerHTML = `${icon(tone === "note" ? "clock" : "alert")}<span>${esc(text)}</span>`;
    if (tone !== "note") shake(form);
  };
  const hideError = () => { errEl.hidden = true; };

  const paintStrength = () => {
    const username = normalizeUsername(userInput.value);
    const score = passwordScore(passInput.value, { username });
    strength.dataset.score = String(score);
    const issue = passwordIssue(passInput.value, { username });
    strengthText.textContent = passInput.value ? `${PASSWORD_SCORE_LABELS[score]} — ${issue || "this password is ready to use."}` : "Use 10+ characters with a letter and a number.";
  };

  gate.querySelectorAll("[data-reveal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = gate.querySelector(`#${btn.dataset.reveal}`);
      if (!target) return;
      const show = target.type === "password";
      target.type = show ? "text" : "password";
      btn.setAttribute("aria-pressed", String(show));
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      btn.classList.toggle("is-on", show);
      target.focus();
    });
  });

  codeInput.addEventListener("input", () => {
    const next = normalizeRecoveryCode(codeInput.value);
    if (next !== codeInput.value) codeInput.value = next;
  });
  userInput.addEventListener("input", () => { userInput.value = normalizeUsername(userInput.value); });
  passInput.addEventListener("input", () => { paintStrength(); hideError(); });
  userInput.addEventListener("input", paintStrength);

  const paintLock = () => {
    if (!lockUntil) return false;
    const left = lockUntil - Date.now();
    if (left <= 0) {
      lockUntil = 0;
      stopTimer();
      if (screenToken !== tick) return false;
      submit.disabled = false;
      label.textContent = "Reset password & sign in";
      hideError();
      return false;
    }
    if (screenToken !== tick) return false;
    submit.disabled = true;
    label.textContent = `Try again in ${formatCountdown(left)}`;
    showError(`Too many tries. Try again in ${formatCountdown(left)}.`, "note");
    return true;
  };

  gate.querySelector("#ccRecBack")?.addEventListener("click", () => renderSignIn({ username: userInput.value }));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || lockUntil) return;
    const username = normalizeUsername(userInput.value);
    const code = normalizeRecoveryCode(codeInput.value);
    if (usernameIssue(username)) { showError(usernameIssue(username)); userInput.focus(); return; }
    if (!recoveryCodeValid(code)) { showError("Recovery codes look like CC-XXXX-XXXX-XXXX."); codeInput.focus(); return; }
    const issue = passwordIssue(passInput.value, { username });
    if (issue) { showError(issue); passInput.focus(); return; }
    if (passInput.value !== confirmInput.value) { showError("The two passwords do not match."); confirmInput.focus(); return; }
    busy = true;
    submit.disabled = true;
    label.textContent = "Checking your code…";
    hideError();
    try {
      const res = await invoke("auth_recover", { username, recoveryCode: code, newPassword: passInput.value });
      if (screenToken !== tick) return;
      renderNewRecovery(res, { username });
    } catch (error) {
      if (screenToken !== tick) return;
      busy = false;
      submit.disabled = false;
      label.textContent = "Reset password & sign in";
      const mapped = loginError(error);
      if (mapped.lockMs > 0) {
        lockUntil = Date.now() + mapped.lockMs;
        stopTimer();
        if (paintLock()) timer = window.setInterval(() => { if (!paintLock()) stopTimer(); }, 250);
      } else {
        showError(mapped.text);
      }
    }
  });

  paintStrength();
  window.setTimeout(() => { if (screenToken === tick) (username ? codeInput : userInput).focus(); }, 50);
}

function renderNewRecovery(res, { username = "" } = {}) {
  stopTimer();
  const tick = ++screenToken;
  const gate = gateHost();
  const code = res.recoveryCode || "";
  const name = (res.user && res.user.username) || username;
  setLocked(true);
  gate.hidden = false;
  gate.innerHTML = gateShell("signin", "signin", `
    <div class="cc-auth">
      <div class="cc-auth-head">
        <div class="cc-kicker">One more step</div>
        <h1 class="cc-h1" id="ccGateTitle">Your new recovery code.</h1>
        <p class="cc-sub">Your password was reset. This new code replaces the old one and is shown only now. Download the text file or copy the code, then continue.</p>
      </div>
      <div class="cc-codebox">
        <span class="cc-codebox-tag">${icon("key")} Shown once</span>
        <code id="ccNewCode">${esc(code)}</code>
      </div>
      <div class="cc-inline-actions">
        <button class="cc-btn secondary sm" type="button" id="ccNewCopy">${icon("copy")} Copy code</button>
        <button class="cc-btn secondary sm" type="button" id="ccNewDownload">${icon("download")} Download .txt</button>
      </div>
      <label class="cc-check"><input type="checkbox" id="ccNewSaved" /><span class="cc-check-box">${icon("check")}</span><span>I saved my new recovery code somewhere safe.</span></label>
      <button class="cc-btn primary lg block" id="ccNewContinue" type="button" disabled>Continue ${icon("arrow")}</button>
    </div>`);
  wireFooter(gate);
  wireCodeActions(gate, {
    code, account: name, filename: "code-companion-recovery.txt",
    copySel: "#ccNewCopy", downloadSel: "#ccNewDownload", savedSel: "#ccNewSaved", nextSel: "#ccNewContinue",
  });
  gate.querySelector("#ccNewContinue")?.addEventListener("click", () => {
    if (screenToken !== tick) return;
    finishUnlock({ token: res.token, user: res.user }, { isNewAccount: false, personalization: null });
  });
  window.setTimeout(() => { if (screenToken === tick) gate.querySelector("#ccNewCopy")?.focus(); }, 50);
}

/* ---------- onboarding wizard ---------- */

function freshWizard(startAt = 1) {
  return {
    step: Math.max(1, Math.min(STEP_COUNT, startAt)),
    accountsExist: (status.accounts || []).length > 0,
    registered: null,
    displayName: "",
    username: "",
    password: "",
    confirm: "",
    saved: false,
    preset: "studio",
    goals: ["python"],
    dailyGoal: 20,
  };
}

function startOnboarding({ startAt = 1 } = {}) {
  wizard = freshWizard(startAt);
  renderWizard();
}

function previewPreset(id) {
  const preset = presetById(id);
  const root = document.documentElement;
  if (preset.theme) root.dataset.theme = preset.theme;
  if (preset.accent) root.dataset.accent = preset.accent;
  if (preset.background) root.dataset.bg = preset.background;
  if (preset.fontStyle) root.dataset.font = preset.fontStyle;
}

function stepBarHtml(w) {
  const items = STEP_TITLES.map((title, index) => {
    const n = index + 1;
    const state = n < w.step ? "is-done" : n === w.step ? "is-active" : "is-todo";
    return `<li class="cc-step-item ${state}"${n === w.step ? ' aria-current="step"' : ""}>
      <span class="cc-step-node">${n < w.step ? icon("check") : n}</span>
      <span class="cc-step-label">${esc(title)}</span>
    </li>`;
  }).join("");
  return `<div class="cc-stepbar">
    <ol class="cc-steps" aria-label="Setup progress">${items}</ol>
    <span class="cc-step-count" aria-live="polite">Step ${w.step} of ${STEP_COUNT}</span>
  </div>`;
}

function stepWelcomeHtml() {
  const hasAccounts = wizard.accountsExist;
  return `<div class="cc-step-inner">
    <div class="cc-auth-head">
      <div class="cc-kicker">Start here</div>
      <h1 class="cc-h1">Learn code. Build things. <em>Keep them.</em></h1>
      <p class="cc-sub">Code Companion brings your lessons, a real Python playground, quick games and Refine AI into one quiet desktop app.</p>
    </div>
    <div class="cc-features">
      <div class="cc-feature"><span class="cc-feature-ico f-violet">${icon("book")}</span><div><b>59 guided lessons</b><small>Python from first print() to real projects, plus Godot 4.</small></div></div>
      <div class="cc-feature"><span class="cc-feature-ico f-teal">${icon("terminal")}</span><div><b>Real Python playground</b><small>Run code, catch bugs and review it with Refine AI.</small></div></div>
      <div class="cc-feature"><span class="cc-feature-ico f-amber">${icon("gamepad")}</span><div><b>Quick revision games</b><small>Nine byte-sized games and flashcards that remember what you forget.</small></div></div>
      <div class="cc-feature"><span class="cc-feature-ico f-rose">${icon("lock")}</span><div><b>Private by design</b><small>Your account, notes and progress stay on this PC.</small></div></div>
    </div>
    <button class="cc-btn primary lg block" type="button" id="ccStart" data-autofocus>Get started ${icon("arrow")}</button>
    ${hasAccounts
      ? `<div class="cc-center"><button class="cc-link" type="button" id="ccHaveAccount">I already have an account</button></div>`
      : `<p class="cc-fineprint">${icon("crown")} First account on this PC? You will be its owner. ${icon("clock")} About a minute · no internet needed.</p>`}
  </div>`;
}

function stepAccountHtml() {
  const w = wizard;
  const owner = !w.accountsExist;
  return `<div class="cc-step-inner">
    <div class="cc-auth-head">
      <div class="cc-kicker">${owner ? "Owner account" : "Your account"}</div>
      <h1 class="cc-h1">${owner ? "Create the owner account." : "Create your account."}</h1>
      <p class="cc-sub">${owner
        ? "This first account owns the PC. It can manage people, install updates and run the Security Lab."
        : "This account lives on this PC. The owner can change your role or reset your password later."}</p>
    </div>
    <form class="cc-form" id="ccRegForm" novalidate autocomplete="off">
      <div class="cc-field">
        <label for="ccRegName">Your name</label>
        <div class="cc-control"><span class="cc-lead">${icon("user")}</span><input class="cc-input has-lead" id="ccRegName" type="text" maxlength="40" placeholder="e.g. Jordan" autocomplete="name" value="${esc(w.displayName)}" data-autofocus /></div>
      </div>
      <div class="cc-field">
        <label for="ccRegUser">Username</label>
        <div class="cc-control"><span class="cc-lead cc-lead-text">@</span><input class="cc-input has-lead cc-mono" id="ccRegUser" type="text" maxlength="24" placeholder="jordan" autocomplete="username" spellcheck="false" autocapitalize="none" value="${esc(w.username)}" /></div>
        <span class="cc-hint">3–24 lowercase letters, numbers, dots, dashes or underscores.</span>
      </div>
      <div class="cc-field">
        <div class="cc-label-row">
          <label for="ccRegPass">Password</label>
          <span class="cc-caps" id="ccRegCaps" hidden>${icon("alert")} Caps Lock is on</span>
        </div>
        <div class="cc-control">
          <span class="cc-lead">${icon("lock")}</span>
          <input class="cc-input has-lead has-trail" id="ccRegPass" type="password" autocomplete="new-password" placeholder="At least 10 characters" value="${esc(w.password)}" />
          <button class="cc-reveal" id="ccRegReveal" type="button" aria-label="Show password" aria-pressed="false">${icon("eye")}</button>
        </div>
        <div class="cc-strength" data-score="0" id="ccStrength" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        <span class="cc-hint cc-strength-text" id="ccStrengthText">Use 10+ characters with a letter and a number.</span>
        <ul class="cc-rules" id="ccRules" aria-label="Password rules">
          <li data-rule="length">${icon("check")}<span>10+ characters</span></li>
          <li data-rule="letter">${icon("check")}<span>At least one letter</span></li>
          <li data-rule="number">${icon("check")}<span>At least one number</span></li>
          <li data-rule="notCommon">${icon("check")}<span>Not a common password</span></li>
          <li data-rule="noUsername">${icon("check")}<span>No username inside</span></li>
        </ul>
      </div>
      <div class="cc-field">
        <label for="ccRegConfirm">Confirm password</label>
        <div class="cc-control"><span class="cc-lead">${icon("lock")}</span><input class="cc-input has-lead" id="ccRegConfirm" type="password" autocomplete="new-password" placeholder="Type it again" value="${esc(w.confirm)}" /></div>
      </div>
      <div class="cc-note${owner ? " is-owner" : ""}">${icon(owner ? "crown" : "info")}<span>${owner ? "You will be the owner of this PC: you can manage accounts, install updates and run the Security Lab." : "Your lessons, notes and progress are saved separately for this account."}</span></div>
      <div class="cc-error" id="ccRegError" role="alert" hidden></div>
      <div class="cc-form-actions">
        <button class="cc-btn ghost" type="button" id="ccRegBack">${icon("arrow-left")} Back</button>
        <button class="cc-btn primary" type="submit" id="ccRegSubmit"><span class="cc-btn-ico">${icon("sparkle")}</span><span class="cc-btn-label">Create account</span></button>
      </div>
      <p class="cc-fineprint">${icon("lock")} This account lives only on this PC. Nothing is uploaded.</p>
    </form>
  </div>`;
}

function stepRecoveryHtml() {
  const w = wizard;
  const code = (w.registered && w.registered.recoveryCode) || "";
  return `<div class="cc-step-inner">
    <div class="cc-auth-head">
      <div class="cc-kicker">Save this \u00B7 shown once</div>
      <h1 class="cc-h1">Your recovery code.</h1>
      <p class="cc-sub">This code is the only way to reset your password if you forget it. Download the text file or copy the code into a password manager — Code Companion cannot show it again.</p>
    </div>
    <div class="cc-codebox">
      <span class="cc-codebox-tag">${icon("key")} Recovery code</span>
      <code id="ccRecoveryCode">${esc(code)}</code>
    </div>
    <div class="cc-inline-actions">
      <button class="cc-btn secondary sm" type="button" id="ccCopyCode">${icon("copy")} Copy code</button>
      <button class="cc-btn secondary sm" type="button" id="ccDownloadCode">${icon("download")} Download .txt</button>
    </div>
    <label class="cc-check"><input type="checkbox" id="ccSavedCode" ${w.saved ? "checked" : ""} /><span class="cc-check-box">${icon("check")}</span><span>I saved my recovery code somewhere safe.</span></label>
    <button class="cc-btn primary lg block" type="button" id="ccRecoveryNext" ${w.saved ? "" : "disabled"}>Continue ${icon("arrow")}</button>
    <p class="cc-fineprint">${icon("lock")} The code is stored only as a one-way hash on this PC.</p>
  </div>`;
}

function stepPersonalizeHtml() {
  const w = wizard;
  return `<div class="cc-step-inner">
    <div class="cc-auth-head">
      <div class="cc-kicker">Make it yours</div>
      <h1 class="cc-h1">Pick a vibe for your desk.</h1>
      <p class="cc-sub">This sets the theme, type and backdrop. You can change everything later in Settings.</p>
    </div>
    <div class="cc-vibes" role="radiogroup" aria-label="Theme vibe">
      ${VIBE_PRESETS.map((p) => `<button class="cc-vibe" type="button" role="radio" aria-checked="${p.id === w.preset}" data-preset="${p.id}">
        <span class="cc-vibe-art vib-${p.id}" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="cc-vibe-copy"><b>${esc(p.name)}</b><small>${esc(p.blurb)}</small></span>
      </button>`).join("")}
    </div>
    <div class="cc-field">
      <span class="cc-label" id="ccGoalLabel">What do you want to focus on?</span>
      <div class="cc-chips" role="group" aria-labelledby="ccGoalLabel">
        ${GOAL_CHOICES.map((g) => `<button class="cc-chip" type="button" data-goal="${g.id}" aria-pressed="${w.goals.includes(g.id)}">${icon(g.icon)}<span>${esc(g.label)}</span></button>`).join("")}
      </div>
    </div>
    <div class="cc-field">
      <span class="cc-label" id="ccMinLabel">Daily goal</span>
      <div class="cc-seg" role="radiogroup" aria-labelledby="ccMinLabel">
        ${DAILY_GOALS.map((m) => `<button class="cc-seg-btn" type="button" role="radio" aria-checked="${w.dailyGoal === m}" data-goal-min="${m}">${m} min</button>`).join("")}
      </div>
    </div>
    <button class="cc-btn primary lg block" type="button" id="ccVibeNext" data-autofocus>Continue ${icon("arrow")}</button>
    <div class="cc-center"><button class="cc-link" type="button" id="ccVibeSkip">Skip for now</button></div>
  </div>`;
}

function stepReadyHtml() {
  const w = wizard;
  const user = (w.registered && w.registered.user) || { displayName: w.displayName || "Friend", role: "learner", username: w.username, avatarColor: "" };
  const vibe = presetById(w.preset);
  const goalsText = w.goals.length ? w.goals.map(goalLabel).filter(Boolean).join(", ") : "A bit of everything";
  return `<div class="cc-step-inner cc-ready">
    <span class="cc-avatar cc-ready-avatar" data-avatar="${esc(avatarColorFor(user))}" style="--sz:66px" aria-hidden="true">${esc(initials(user.displayName || user.username))}</span>
    <div class="cc-kicker">You're all set</div>
    <h1 class="cc-h1">Welcome in, ${esc(greetName(user.displayName || user.username))}.</h1>
    <p class="cc-sub">Your desk is ready. Here is how it is set up — every part of it can change later.</p>
    <dl class="cc-summary">
      <div><dt>Account</dt><dd>@${esc(user.username)} <span class="cc-role${user.role === "owner" ? " is-owner" : ""}">${esc(roleLabel(user))}</span></dd></div>
      <div><dt>Vibe</dt><dd>${esc(vibe.name)}</dd></div>
      <div><dt>Daily goal</dt><dd>${w.dailyGoal} minutes</dd></div>
      <div><dt>Focus</dt><dd>${esc(goalsText)}</dd></div>
    </dl>
    <button class="cc-btn primary lg block" type="button" id="ccEnter" data-autofocus>Enter ${esc(APP_NAME)} ${icon("arrow")}</button>
  </div>`;
}

function wizardStepHtml(w) {
  if (w.step === 1) return stepWelcomeHtml();
  if (w.step === 2) return stepAccountHtml();
  if (w.step === 3) return stepRecoveryHtml();
  if (w.step === 4) return stepPersonalizeHtml();
  return stepReadyHtml();
}

function renderWizard() {
  stopTimer();
  const tick = ++screenToken;
  if (!wizard) wizard = freshWizard(1);
  const w = wizard;
  const gate = gateHost();
  setLocked(true);
  gate.hidden = false;
  gate.innerHTML = gateShell("onboarding", w.accountsExist ? "signin" : "onboarding", `
    <div class="cc-wizard" data-step="${w.step}">
      ${stepBarHtml(w)}
      <div class="cc-step" id="ccStepBody">${wizardStepHtml(w)}</div>
    </div>`);
  wireFooter(gate);
  wireWizard(tick);
  if (w.step === 4) previewPreset(w.preset);
  const focusEl = gate.querySelector("[data-autofocus]");
  if (focusEl) window.setTimeout(() => { if (screenToken === tick && focusEl.isConnected) focusEl.focus(); }, 70);
}

function wireWizard(tick) {
  const gate = gateHost();
  const w = wizard;

  if (w.step === 1) {
    gate.querySelector("#ccStart")?.addEventListener("click", () => { w.step = 2; renderWizard(); });
    gate.querySelector("#ccHaveAccount")?.addEventListener("click", () => renderSignIn());
    return;
  }

  if (w.step === 2) {
    const form = gate.querySelector("#ccRegForm");
    const nameInput = gate.querySelector("#ccRegName");
    const userInput = gate.querySelector("#ccRegUser");
    const passInput = gate.querySelector("#ccRegPass");
    const confirmInput = gate.querySelector("#ccRegConfirm");
    const reveal = gate.querySelector("#ccRegReveal");
    const strength = gate.querySelector("#ccStrength");
    const strengthText = gate.querySelector("#ccStrengthText");
    const rules = Array.from(gate.querySelectorAll("#ccRules li"));
    const errEl = gate.querySelector("#ccRegError");
    const submit = gate.querySelector("#ccRegSubmit");
    const label = submit.querySelector(".cc-btn-label");
    const caps = gate.querySelector("#ccRegCaps");
    let busy = false;

    const paintPassword = () => {
      const username = normalizeUsername(userInput.value);
      const checks = passwordChecks(passInput.value, { username });
      const score = passwordScore(passInput.value, { username });
      strength.dataset.score = String(score);
      const issue = passwordIssue(passInput.value, { username });
      strengthText.textContent = passInput.value
        ? `${PASSWORD_SCORE_LABELS[score]} — ${issue || "this password is ready to use."}`
        : "Use 10+ characters with a letter and a number.";
      rules.forEach((li) => li.classList.toggle("is-ok", Boolean(checks[li.dataset.rule])));
    };
    const hideError = () => { errEl.hidden = true; };

    nameInput.addEventListener("input", hideError);
    confirmInput.addEventListener("input", hideError);
    userInput.addEventListener("input", () => {
      const next = normalizeUsername(userInput.value);
      if (next !== userInput.value) userInput.value = next;
      hideError();
      paintPassword();
    });
    passInput.addEventListener("input", () => { hideError(); paintPassword(); });
    const updateCaps = (event) => {
      const on = typeof event.getModifierState === "function" ? event.getModifierState("CapsLock") : false;
      caps.hidden = !on;
    };
    passInput.addEventListener("keydown", updateCaps);
    passInput.addEventListener("keyup", updateCaps);
    passInput.addEventListener("blur", () => { caps.hidden = true; });
    reveal.addEventListener("click", () => {
      const show = passInput.type === "password";
      passInput.type = show ? "text" : "password";
      reveal.setAttribute("aria-pressed", String(show));
      reveal.setAttribute("aria-label", show ? "Hide password" : "Show password");
      reveal.classList.toggle("is-on", show);
      passInput.focus();
    });
    gate.querySelector("#ccRegBack")?.addEventListener("click", () => {
      w.displayName = nameInput.value;
      w.username = normalizeUsername(userInput.value);
      w.step = 1;
      renderWizard();
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (busy) return;
      const displayName = cleanDisplayName(nameInput.value);
      const username = normalizeUsername(userInput.value);
      const nameProblem = displayNameIssue(displayName);
      if (nameProblem) { showFormError(errEl, form, nameProblem); nameInput.focus(); return; }
      const userProblem = usernameIssue(username);
      if (userProblem) { showFormError(errEl, form, userProblem); userInput.focus(); return; }
      const passProblem = passwordIssue(passInput.value, { username });
      if (passProblem) { showFormError(errEl, form, passProblem); passInput.focus(); return; }
      if (passInput.value !== confirmInput.value) { showFormError(errEl, form, "The two passwords do not match."); confirmInput.focus(); return; }
      busy = true;
      submit.disabled = true;
      label.textContent = "Creating your account…";
      hideError();
      try {
        const res = await invoke("auth_register", { username, displayName, password: passInput.value });
        if (screenToken !== tick) return;
        w.registered = res;
        w.displayName = displayName;
        w.username = username;
        w.password = "";
        w.confirm = "";
        w.saved = false;
        w.step = 3;
        renderWizard();
      } catch (error) {
        if (screenToken !== tick) return;
        busy = false;
        submit.disabled = false;
        label.textContent = "Create account";
        showFormError(errEl, form, loginError(error).text);
      }
    });

    paintPassword();
    return;
  }

  if (w.step === 3) {
    wireCodeActions(gate, {
      code: (w.registered && w.registered.recoveryCode) || "",
      account: w.username || "owner",
      filename: "code-companion-recovery.txt",
      copySel: "#ccCopyCode", downloadSel: "#ccDownloadCode", savedSel: "#ccSavedCode", nextSel: "#ccRecoveryNext",
    });
    gate.querySelector("#ccSavedCode")?.addEventListener("change", (event) => { w.saved = event.target.checked; });
    gate.querySelector("#ccRecoveryNext")?.addEventListener("click", () => {
      w.saved = Boolean(gate.querySelector("#ccSavedCode")?.checked);
      if (!w.saved) return;
      w.step = 4;
      renderWizard();
    });
    return;
  }

  if (w.step === 4) {
    gate.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        w.preset = btn.dataset.preset;
        gate.querySelectorAll("[data-preset]").forEach((other) => other.setAttribute("aria-checked", String(other === btn)));
        previewPreset(w.preset);
      });
    });
    gate.querySelectorAll("[data-goal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.goal;
        const index = w.goals.indexOf(id);
        if (index >= 0) w.goals.splice(index, 1);
        else w.goals.push(id);
        btn.setAttribute("aria-pressed", String(w.goals.includes(id)));
      });
    });
    gate.querySelectorAll("[data-goal-min]").forEach((btn) => {
      btn.addEventListener("click", () => {
        w.dailyGoal = Number(btn.dataset.goalMin) || 20;
        gate.querySelectorAll("[data-goal-min]").forEach((other) => other.setAttribute("aria-checked", String(other === btn)));
      });
    });
    gate.querySelector("#ccVibeNext")?.addEventListener("click", () => { w.step = 5; renderWizard(); });
    gate.querySelector("#ccVibeSkip")?.addEventListener("click", () => {
      w.preset = "studio";
      w.goals = [];
      w.dailyGoal = 20;
      previewPreset("studio");
      w.step = 5;
      renderWizard();
    });
    return;
  }

  gate.querySelector("#ccEnter")?.addEventListener("click", () => {
    if (!w.registered) { renderSignIn(); return; }
    const personalization = buildPersonalization({ preset: w.preset, goals: w.goals, dailyGoal: w.dailyGoal });
    const payload = { token: w.registered.token, user: w.registered.user };
    finishUnlock(payload, { isNewAccount: true, personalization });
  });
}

/* ---------- session lifecycle ---------- */

function finishUnlock(res, opts = {}) {
  stopTimer();
  if (!res || !res.token || !res.user) {
    renderFatal({ message: "The account response was incomplete. Try again." });
    return null;
  }
  session = { token: res.token, user: res.user };
  wizard = null;
  if (session.user && session.user.username) rememberAccount(session.user.username);
  setLocked(false);
  const gate = document.getElementById("ccGate");
  if (gate) {
    gate.hidden = true;
    gate.innerHTML = "";
  }
  refreshAccountChrome();
  emit();
  if (typeof hooks.onUnlock === "function") {
    try { hooks.onUnlock(getSession(), { isNewAccount: !!opts.isNewAccount, personalization: opts.personalization || null }); }
    catch (error) { console.error("Code Companion could not unlock the app:", error); }
  }
  return getSession();
}

async function endSession({ note = "", tone = "note" } = {}) {
  stopTimer();
  const oldToken = session && session.token;
  closeAccountModal();
  session = null;
  if (oldToken) {
    try { await invoke("auth_logout", { token: oldToken }); } catch { /* the token dies with the session either way */ }
  }
  setLocked(true);
  refreshAccountChrome();
  emit();
  if (typeof hooks.onLock === "function") {
    try { hooks.onLock(); } catch { /* keep locking */ }
  }
  try {
    status = await invoke("auth_status");
  } catch { /* keep the cached account list */ }
  renderSignIn({ reason: note, tone });
  return true;
}

export async function initAuth({ onUnlock, onLock } = {}) {
  if (typeof onUnlock === "function") hooks.onUnlock = onUnlock;
  if (typeof onLock === "function") hooks.onLock = onLock;
  setLocked(true);
  renderLoading("Opening your account…");
  try {
    const next = await invoke("auth_status");
    status = {
      hasAccounts: !!(next && next.hasAccounts),
      accounts: Array.isArray(next && next.accounts) ? next.accounts : [],
    };
  } catch (error) {
    renderFatal(error);
    return { ok: false, error };
  }
  if (status.accounts.length) renderSignIn();
  else startOnboarding({ startAt: 1 });
  return { ok: true, hasAccounts: status.accounts.length > 0 };
}

export function getSession() {
  return session ? { token: session.token, user: { ...session.user } } : null;
}

/** Rename the signed-in account. The account display name is the one name the app uses. */
export async function updateDisplayName(displayName) {
  if (!session) throw { code: "UNAUTHENTICATED", message: "Your session ended. Sign in again." };
  const updated = await invoke("account_update", { token: session.token, displayName });
  session.user = { ...session.user, ...updated };
  refreshAccountChrome();
  emit();
  return updated;
}

export function isOwner() {
  return !!(session && session.user && session.user.role === "owner");
}

export async function lockApp(reason = "") {
  return endSession({ note: reason || "Locked. Sign in again to continue.", tone: "note" });
}

export async function signOut() {
  return endSession({ note: "", tone: "note" });
}

export function onAuthChange(fn) {
  if (typeof fn !== "function") return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function refreshAccountChrome() {
  const user = session && session.user;
  const displayName = user ? (user.displayName || user.username) : "Guest";
  const initial = user ? initials(displayName) : "G";
  const el = (id) => document.getElementById(id);
  if (el("avatarName")) el("avatarName").textContent = displayName;
  if (el("avatarInitial")) el("avatarInitial").textContent = initial;
  const btn = el("avatarBtn");
  if (btn) {
    btn.setAttribute("aria-label", user ? `Account: ${displayName} (${roleLabel(user)})` : "Open account");
    btn.title = user ? `@${user.username} \u00B7 ${roleLabel(user)}` : "Account";
    const meta = btn.querySelector(".avatar-meta small");
    if (meta) meta.textContent = user ? (user.role === "owner" ? "Owner \u00B7 Admin" : "Signed in") : "Local profile";
  }
  if (document.body) {
    document.body.dataset.ccRole = user ? user.role : "";
    document.body.dataset.ccUser = user ? user.username : "";
  }
  return { user, displayName, initial };
}

/* ---------- account menu ---------- */

function accountModalHtml() {
  const user = session.user;
  const color = modal.color || avatarColorFor(user);
  if (modal.newRecovery) {
    return `
      <div class="cc-acct-head">
        <span class="cc-avatar" data-avatar="${esc(color)}" style="--sz:52px" aria-hidden="true">${esc(initials(user.displayName || user.username))}</span>
        <div class="cc-acct-id"><h2 id="ccAcctTitle">Your new recovery code</h2><div class="cc-acct-meta"><span>@${esc(user.username)}</span></div></div>
        <button class="cc-iconbtn" type="button" data-cc-acct-close aria-label="Close account menu">${icon("x")}</button>
      </div>
      <section class="cc-acct-sec">
        <p class="cc-sub">Your password is changed. This new recovery code replaces the old one and is shown only now — save it somewhere safe.</p>
        <div class="cc-codebox slim"><span class="cc-codebox-tag">${icon("key")} Shown once</span><code id="ccAcctNewCode">${esc(modal.newRecovery)}</code></div>
        <div class="cc-inline-actions">
          <button class="cc-btn secondary sm" type="button" id="ccAcctCopyCode">${icon("copy")} Copy code</button>
          <button class="cc-btn secondary sm" type="button" id="ccAcctDlCode">${icon("download")} Download .txt</button>
        </div>
        <label class="cc-check"><input type="checkbox" id="ccAcctSaved" /><span class="cc-check-box">${icon("check")}</span><span>I saved my new recovery code.</span></label>
        <button class="cc-btn primary sm" type="button" id="ccAcctDone" disabled>Done</button>
      </section>`;
  }
  return `
    <div class="cc-acct-head">
      <span class="cc-avatar" id="ccAcctAvatar" data-avatar="${esc(color)}" style="--sz:52px" aria-hidden="true">${esc(initials(user.displayName || user.username))}</span>
      <div class="cc-acct-id">
        <h2 id="ccAcctTitle">${esc(user.displayName || user.username)}</h2>
        <div class="cc-acct-meta">
          <span>@${esc(user.username)}</span>
          <span class="cc-role${user.role === "owner" ? " is-owner" : ""}">${esc(roleLabel(user))}</span>
          ${memberSince(user.createdAt) ? `<span>Member since ${esc(memberSince(user.createdAt))}</span>` : ""}
        </div>
      </div>
      <button class="cc-iconbtn" type="button" data-cc-acct-close aria-label="Close account menu">${icon("x")}</button>
    </div>
    <section class="cc-acct-sec">
      <h3>Profile</h3>
      <div class="cc-field">
        <label for="ccAcctName">Display name</label>
        <div class="cc-control"><span class="cc-lead">${icon("user")}</span><input class="cc-input has-lead" id="ccAcctName" type="text" maxlength="40" autocomplete="off" value="${esc(user.displayName || "")}" /></div>
      </div>
      <div class="cc-field">
        <span class="cc-label" id="ccAcctColorLabel">Avatar colour</span>
        <div class="cc-swatches" role="radiogroup" aria-labelledby="ccAcctColorLabel">
          ${AVATAR_COLORS.map((c) => `<button class="cc-swatch" type="button" role="radio" aria-checked="${color === c}" aria-label="${esc(c)}" data-avatar="${esc(c)}" data-cc-color="${esc(c)}"><i></i></button>`).join("")}
        </div>
      </div>
      <div class="cc-acct-row">
        <button class="cc-btn primary sm" type="button" id="ccAcctSave">${icon("check")} Save profile</button>
      </div>
    </section>
    <section class="cc-acct-sec">
      <h3>Change password</h3>
      <div class="cc-field">
        <label for="ccAcctCur">Current password</label>
        <div class="cc-control"><span class="cc-lead">${icon("lock")}</span><input class="cc-input has-lead" id="ccAcctCur" type="password" autocomplete="current-password" placeholder="Current password" /></div>
      </div>
      <div class="cc-field">
        <label for="ccAcctNew">New password</label>
        <div class="cc-control"><span class="cc-lead">${icon("key")}</span><input class="cc-input has-lead" id="ccAcctNew" type="password" autocomplete="new-password" placeholder="At least 10 characters, letter + number" /></div>
      </div>
      <div class="cc-field">
        <label for="ccAcctNew2">Confirm new password</label>
        <div class="cc-control"><span class="cc-lead">${icon("key")}</span><input class="cc-input has-lead" id="ccAcctNew2" type="password" autocomplete="new-password" placeholder="Type it again" /></div>
      </div>
      <div class="cc-acct-row">
        <button class="cc-btn secondary sm" type="button" id="ccAcctPassBtn">${icon("refresh")} Change password</button>
      </div>
      <p class="cc-fineprint">Changing your password gives you a new recovery code.</p>
    </section>
    <div class="cc-error" id="ccAcctError" role="alert" hidden></div>
    <div class="cc-acct-foot">
      <button class="cc-btn ghost sm" type="button" id="ccAcctLock">${icon("lock")} Lock now</button>
      <button class="cc-btn ghost sm" type="button" id="ccAcctOut">${icon("logout")} Sign out</button>
      ${isOwner() ? `<button class="cc-btn secondary sm cc-acct-admin" type="button" id="ccAcctAdmin">${icon("shield")} Admin center</button>` : ""}
    </div>`;
}

function showAcctError(text) {
  if (!modal) return;
  const el = modal.acct.querySelector("#ccAcctError");
  if (!el) return;
  el.hidden = false;
  el.innerHTML = `${icon("alert")}<span>${esc(text)}</span>`;
  shake(modal.acct);
  el.scrollIntoView({ block: "nearest" });
}

function hideAcctError() {
  const el = modal && modal.acct.querySelector("#ccAcctError");
  if (el) el.hidden = true;
}

function paintAccountModal(focusId = "") {
  if (!modal || !session) return;
  modal.acct.innerHTML = accountModalHtml();
  wireAccountModal(focusId);
}

function wireAccountModal(focusId = "") {
  const acct = modal.acct;
  const user = session.user;
  acct.querySelectorAll("[data-cc-acct-close]").forEach((btn) => btn.addEventListener("click", closeAccountModal));

  if (modal.newRecovery) {
    wireCodeActions(acct, {
      code: modal.newRecovery, account: user.username, filename: "code-companion-recovery.txt",
      copySel: "#ccAcctCopyCode", downloadSel: "#ccAcctDlCode", savedSel: "#ccAcctSaved", nextSel: "#ccAcctDone",
    });
    acct.querySelector("#ccAcctDone")?.addEventListener("click", () => {
      modal.newRecovery = "";
      paintAccountModal("ccAcctPassBtn");
    });
    window.setTimeout(() => { if (modal) acct.querySelector("#ccAcctSaved")?.focus(); }, 50);
    return;
  }

  acct.querySelectorAll("[data-cc-color]").forEach((swatch) => {
    swatch.addEventListener("click", () => {
      modal.color = swatch.dataset.ccColor;
      acct.querySelectorAll("[data-cc-color]").forEach((other) => other.setAttribute("aria-checked", String(other === swatch)));
      const avatar = acct.querySelector("#ccAcctAvatar");
      if (avatar) avatar.dataset.avatar = modal.color;
    });
  });
  acct.querySelector("#ccAcctName")?.addEventListener("input", hideAcctError);
  acct.querySelector("#ccAcctSave")?.addEventListener("click", async () => {
    const nameInput = acct.querySelector("#ccAcctName");
    const displayName = cleanDisplayName(nameInput ? nameInput.value : "");
    const problem = displayNameIssue(displayName);
    if (problem) { showAcctError(problem); nameInput?.focus(); return; }
    const btn = acct.querySelector("#ccAcctSave");
    btn.disabled = true;
    hideAcctError();
    try {
      const updated = await invoke("account_update", { token: session.token, displayName, avatarColor: modal.color });
      if (!modal) return;
      session.user = { ...session.user, ...updated };
      refreshAccountChrome();
      emit();
      paintAccountModal("ccAcctName");
      toast("Profile saved.", { kind: "good" });
    } catch (error) {
      if (!modal) return;
      btn.disabled = false;
      showAcctError(loginError(error).text);
    }
  });

  acct.querySelector("#ccAcctPassBtn")?.addEventListener("click", async () => {
    const cur = acct.querySelector("#ccAcctCur");
    const next = acct.querySelector("#ccAcctNew");
    const again = acct.querySelector("#ccAcctNew2");
    if (!cur.value) { showAcctError("Enter your current password."); cur.focus(); return; }
    const problem = passwordIssue(next.value, { username: user.username });
    if (problem) { showAcctError(problem); next.focus(); return; }
    if (next.value !== again.value) { showAcctError("The two new passwords do not match."); again.focus(); return; }
    const btn = acct.querySelector("#ccAcctPassBtn");
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = "Changing password…";
    hideAcctError();
    try {
      const res = await invoke("account_change_password", { token: session.token, currentPassword: cur.value, newPassword: next.value });
      if (!modal) return;
      modal.newRecovery = res.recoveryCode || "";
      paintAccountModal();
    } catch (error) {
      if (!modal) return;
      btn.disabled = false;
      btn.innerHTML = original;
      showAcctError(loginError(error, { context: error && error.code === "INVALID_CREDENTIALS" ? "change" : "login" }).text);
    }
  });

  acct.querySelector("#ccAcctLock")?.addEventListener("click", () => { closeAccountModal(); lockApp(); });
  acct.querySelector("#ccAcctOut")?.addEventListener("click", () => { closeAccountModal(); signOut(); });
  acct.querySelector("#ccAcctAdmin")?.addEventListener("click", () => {
    closeAccountModal();
    if (window.location.hash !== "#/admin") window.location.hash = "#/admin";
  });

  if (focusId) {
    const target = acct.querySelector(`#${focusId}`);
    if (target) window.setTimeout(() => target.focus(), 30);
  }
}

export function openAccountModal() {
  if (!session) return;
  closeAccountModal();
  const host = ensureHost("modalRoot");
  const opener = document.activeElement && typeof document.activeElement.focus === "function" ? document.activeElement : null;
  const wrap = document.createElement("div");
  wrap.className = "cc-modal-overlay";
  wrap.dataset.ccAccount = "1";
  wrap.innerHTML = `<div class="cc-acct" role="dialog" aria-modal="true" aria-labelledby="ccAcctTitle"></div>`;
  host.appendChild(wrap);
  const acct = wrap.querySelector(".cc-acct");
  const onKey = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeAccountModal();
    }
  };
  const untrap = trap(acct);
  wrap.addEventListener("mousedown", (event) => { if (event.target === wrap) closeAccountModal(); });
  document.addEventListener("keydown", onKey, true);
  modal = { wrap, acct, untrap, onKey, opener, color: avatarColorFor(session.user), newRecovery: "" };
  paintAccountModal("ccAcctName");
}

export function closeAccountModal() {
  if (!modal) return;
  const { wrap, untrap, onKey, opener } = modal;
  modal = null;
  try { untrap(); } catch { /* ignore */ }
  document.removeEventListener("keydown", onKey, true);
  wrap.remove();
  if (opener && opener.isConnected && typeof opener.focus === "function") {
    try { opener.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
}
