// Code Companion — owner admin: Overview, People, Security Lab, Tests, Updates, Backups, Support, Activity.
// Every action goes through the Rust shell and is checked there: these tabs are
// only drawn for the owner, and the backend refuses owner commands for anyone else.
import { invoke, formatBytes } from "../cc/bridge.js";
import { getSession, isOwner } from "../cc/auth.js";
import {
  APP_CODENAME, APP_VERSION, AVATAR_COLORS, avatarColorFor, displayNameIssue, initials, normalizeUsername, passwordIssue,
  roleLabel, usernameIssue,
} from "../cc/gate-core.js";
import { confirmDialog, copyText, esc, icon, swapIn, toast, trap } from "../util.js";
import { supportReasonLabel } from "../cc/licence-core.js";
import { readPiracyCases } from "../cc/piracy-core.js";
import { forgetLicenceForAccount, grantLicenceRenewal, readSupportRequests, setSupportStatus } from "../licence.js";

const TABS = [
  { id: "overview", label: "Overview", icon: "chart" },
  { id: "people", label: "People", icon: "users" },
  { id: "security", label: "Security Lab", icon: "shield" },
  { id: "tests", label: "Tests", icon: "bug" },
  { id: "updates", label: "Updates", icon: "update" },
  { id: "backups", label: "Backups", icon: "folder" },
  { id: "support", label: "Support", icon: "message" },
  { id: "activity", label: "Activity", icon: "clock" },
];

let activeTab = null;
let mountToken = 0;
let cleanupTab = null;

function token() {
  return getSession()?.token || "";
}

function when(iso) {
  const date = new Date(iso || "");
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function ago(iso) {
  const date = new Date(iso || "");
  if (Number.isNaN(date.getTime())) return "";
  const sec = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (sec < 60) return "just now";
  if (sec < 3600) return `${Math.floor(sec / 60)} min ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} h ago`;
  return `${Math.floor(sec / 86400)} d ago`;
}

function eventTone(event = "") {
  if (/piracy|detected/.test(event)) return "bad";
  if (/fail|locked|deleted|error|denied/.test(event)) return "bad";
  if (/role|password|prefs|recover|update|backup|security/.test(event)) return "warn";
  return "good";
}

function eventIcon(event = "") {
  const name = String(event).toLowerCase();
  if (/piracy|detected/.test(name)) return "shield";
  if (/fail|locked|denied|lock/.test(name)) return "lock";
  if (/login|sign|session|logout/.test(name)) return "user";
  if (/backup|restore|export|data/.test(name)) return "cloud";
  if (/update|download|install/.test(name)) return "download";
  if (/account|password|role|recover|prefs/.test(name)) return "key";
  if (/delete|remove|revoke/.test(name)) return "trash";
  return "info";
}

// An audit entry without an `ok` field (preview shim) counts as OK; the desktop shell always sends it.
function entryOk(entry) {
  return entry?.ok !== false;
}

// One tone per audit row: failures and piracy detections are alert, account/update/backup events are notices, the rest are OK.
function entryTone(entry) {
  const base = eventTone(entry?.event || "");
  return (!entryOk(entry) || base === "bad") ? "bad" : base;
}

const TONE_LABELS = { all: "All", good: "OK", warn: "Notice", bad: "Failed" };

function errorLine(error) {
  if (error?.code === "FORBIDDEN") return "Only the owner can do that.";
  if (error?.code === "UNAUTHENTICATED") return "Your session ended. Sign in again.";
  if (error?.code === "NO_DESKTOP") return "This needs the Code Companion desktop app.";
  return error?.message || "Something went wrong.";
}

/* ---------- small dialogs used by the People tab ---------- */

function formDialog({ title, intro = "", fields = [], confirm = "Save", danger = false }) {
  return new Promise((resolve) => {
    const host = document.getElementById("modalRoot");
    if (!host) { resolve(null); return; }
    const wrap = document.createElement("div");
    wrap.className = "overlay";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="modal glass-strong ad-modal">
        <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-x type="button" aria-label="Close">${icon("x")}</button></div>
        <form class="modal-body" novalidate>
          ${intro ? `<p class="ad-modal-intro">${esc(intro)}</p>` : ""}
          ${fields.map((field, index) => field.type === "select"
            ? `<label class="ad-field" for="adF${index}"><span>${esc(field.label)}</span><select class="select" id="adF${index}" data-f="${esc(field.name)}">${field.options.map((option) => `<option value="${esc(option.value)}" ${option.value === field.value ? "selected" : ""}>${esc(option.label)}</option>`).join("")}</select></label>`
            : `<label class="ad-field" for="adF${index}"><span>${esc(field.label)}</span><input class="input" id="adF${index}" data-f="${esc(field.name)}" type="${esc(field.type || "text")}" value="${esc(field.value || "")}" placeholder="${esc(field.placeholder || "")}" autocomplete="${esc(field.autocomplete || "off")}" spellcheck="false" ${field.maxlength ? `maxlength="${Number(field.maxlength)}"` : ""} /></label>`).join("")}
          <p class="ad-modal-error" data-err role="alert" hidden></p>
          <div class="modal-actions">
            <button class="btn ghost" type="button" data-x>Cancel</button>
            <button class="btn ${danger ? "danger" : "primary"}" type="submit">${esc(confirm)}</button>
          </div>
        </form>
      </div>`;
    host.appendChild(wrap);
    const untrap = trap(wrap);
    const errorBox = wrap.querySelector("[data-err]");
    const close = (value) => {
      wrap.remove();
      untrap();
      document.removeEventListener("keydown", onEsc);
      resolve(value);
    };
    const onEsc = (event) => { if (event.key === "Escape") close(null); };
    document.addEventListener("keydown", onEsc);
    wrap.addEventListener("click", (event) => { if (event.target === wrap) close(null); });
    wrap.querySelectorAll("[data-x]").forEach((button) => button.addEventListener("click", () => close(null)));
    wrap.querySelector("form").addEventListener("submit", (event) => {
      event.preventDefault();
      const values = {};
      wrap.querySelectorAll("[data-f]").forEach((input) => { values[input.dataset.f] = input.value; });
      const problem = fields.map((field) => field.validate?.(values[field.name], values)).find(Boolean);
      if (problem) {
        errorBox.textContent = problem;
        errorBox.hidden = false;
        wrap.querySelector("form")?.classList.remove("shake");
        void wrap.offsetWidth;
        wrap.querySelector("form")?.classList.add("shake");
        return;
      }
      close(values);
    });
    setTimeout(() => wrap.querySelector("input, select")?.focus(), 40);
  });
}

function showRecoveryCode({ username, code, title = "Recovery code" }) {
  return new Promise((resolve) => {
    const host = document.getElementById("modalRoot");
    if (!host) { resolve(); return; }
    const wrap = document.createElement("div");
    wrap.className = "overlay";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="modal glass-strong ad-modal">
        <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-x type="button" aria-label="Close">${icon("x")}</button></div>
        <div class="modal-body">
          <p class="ad-modal-intro">Give this code to <strong>${esc(username)}</strong>. It is shown once and it is the only way to reset the password.</p>
          <div class="ad-secret" data-code>${esc(code)}</div>
          <div class="modal-actions">
            <button class="btn secondary" type="button" data-copy>${icon("copy")} Copy code</button>
            <button class="btn primary" type="button" data-x>I saved it</button>
          </div>
        </div>
      </div>`;
    host.appendChild(wrap);
    const untrap = trap(wrap);
    const close = () => {
      wrap.remove();
      untrap();
      document.removeEventListener("keydown", onEsc);
      resolve();
    };
    const onEsc = (event) => { if (event.key === "Escape") close(); };
    document.addEventListener("keydown", onEsc);
    wrap.querySelectorAll("[data-x]").forEach((button) => button.addEventListener("click", close));
    wrap.querySelector("[data-copy]").addEventListener("click", async () => {
      const ok = await copyText(code);
      toast(ok ? "Recovery code copied" : "Could not copy. Select the code and copy it.", { kind: ok ? "good" : "warn" });
    });
    setTimeout(() => wrap.querySelector("[data-copy]")?.focus(), 40);
  });
}

/* ---------- gates ---------- */

function gate(root, kind) {
  const copy = kind === "forbidden"
    ? {
      icon: "shield",
      title: "Owner only",
      body: "This area is for the owner of this PC. Sign in with the owner account to open the command center.",
      actions: `<a class="btn primary" href="#/home">Back to Home</a>`,
    }
    : {
      icon: "lock",
      title: "Sign in first",
      body: "Your session ended. Sign in with the owner account to open the admin area.",
      actions: `<a class="btn primary" href="#/home">Back to Home</a>`,
    };
  root.innerHTML = `
    <div class="admin-gate card ad-gate">
      <span class="admin-gate-art">${icon(copy.icon)}</span>
      <div class="eyebrow">Private area</div>
      <h1>${copy.title}</h1>
      <p>${copy.body}</p>
      <div class="row">${copy.actions}</div>
    </div>`;
}

/* ---------- shell ---------- */

function heroHtml(tab, user) {
  return `<div class="ad-page">
    <section class="admin-hero ad-hero">
      <div class="admin-hero-copy">
        <div class="eyebrow">Owner command center</div>
        <h1>Hello, <em>${esc(user.displayName || user.username)}</em>. This PC is <em>yours</em> to run.</h1>
        <p class="page-sub">Accounts, security checks, updates and backups — all stored locally. Only the owner account can open this area.</p>
        <div class="admin-live-row">
          <span class="admin-live-pill">${icon("lock")} Local vault active</span>
          <span class="admin-live-pill">${icon("shield")} Argon2id passwords</span>
          <span class="admin-live-pill">${icon("package")} Code Companion v${esc(APP_VERSION)} · ${esc(APP_CODENAME)}</span>
        </div>
      </div>
      <div class="page-actions admin-hero-actions">
        <button class="btn secondary sm" type="button" data-admin-refresh>${icon("refresh")} Refresh</button>
        <button class="btn secondary sm" type="button" data-admin-goto="security">${icon("shield")} Security Lab</button>
      </div>
    </section>
    <div class="admin-command ad-command">
      <div class="admin-tabs" role="tablist" aria-label="Admin sections">
        ${TABS.map((item) => `<button class="admin-tab ad-tab${item.id === tab ? " is-active" : ""}" type="button" role="tab" aria-selected="${item.id === tab}" tabindex="${item.id === tab ? "0" : "-1"}" data-admin-tab="${item.id}">${icon(item.icon)}<span>${item.label}</span></button>`).join("")}
      </div>
      <div class="admin-body ad-body" data-admin-body></div>
    </div></div>`;
}

/* ---------- overview ---------- */

async function renderOverview(host, tokenValue, isCurrent) {
  host.innerHTML = `<div class="ad-loading"><span class="ad-spin" aria-hidden="true"></span><span>Reading the local vault…</span></div>`;
  try {
    const [accountsRaw, auditRaw, summaryRaw, update] = await Promise.all([
      invoke("owner_list_accounts", { token: tokenValue }),
      invoke("audit_list", { token: tokenValue, limit: 7 }),
      invoke("owner_data_summary", { token: tokenValue }),
      invoke("update_state").catch(() => null),
    ]);
    if (!isCurrent()) return;
    // A bridge reply can be empty while data is still loading or unavailable.
    // Show empty states instead of an unhandled error.
    const accounts = Array.isArray(accountsRaw) ? accountsRaw : [];
    const audit = Array.isArray(auditRaw) ? auditRaw : [];
    const summary = summaryRaw && typeof summaryRaw === "object" ? summaryRaw : {};
    const owners = accounts.filter((item) => item.role === "owner").length;
    const owners_ = accounts.filter((item) => item.role !== "owner").length;
    const lastBackup = summary.backups?.[0] || null;
    const supportOpen = readSupportRequests().filter((entry) => entry.status !== "resolved").length;
    let caseCount = 0;
    try { caseCount = readPiracyCases().length; } catch { caseCount = 0; }
    const updateNote = !update ? "Update state unavailable"
      : update.lastCheck?.status === "available" ? `Version ${update.lastCheck.latest?.version} is ready`
        : update.lastCheck?.status === "error" ? "Last update check failed"
          : update.lastCheck ? "Up to date" : "Not checked yet";
    host.innerHTML = `
      <div class="ad-stats">
        <div class="ad-stat card"><span class="ad-stat-ico">${icon("users")}</span><div><small>Accounts</small><b>${accounts.length}</b><em>${owners} owner${owners === 1 ? "" : "s"} · ${owners_} learner${owners_ === 1 ? "" : "s"}</em></div></div>
        <div class="ad-stat card"><span class="ad-stat-ico">${icon("clock")}</span><div><small>Activity entries</small><b>${Number(summary.auditEntries) || 0}</b><em>newest first in Activity</em></div></div>
        <div class="ad-stat card"><span class="ad-stat-ico">${icon("lock")}</span><div><small>Vault size</small><b>${formatBytes(summary.vaultBytes) || "—"}</b><em>hashes only, never plain passwords</em></div></div>
        <div class="ad-stat card"><span class="ad-stat-ico">${icon("package")}</span><div><small>Updates</small><b>${esc(update?.current?.version ? `v${update.current.version}` : `v${APP_VERSION}`)}</b><em>${esc(updateNote)}</em></div></div>
      </div>
      <div class="ad-grid">
        <section class="ad-panel card">
          <div class="ad-panel-head">
            <div><div class="eyebrow">Quick actions</div><h2>Run the place</h2></div>
          </div>
          <div class="ad-actions">
            <button class="ad-action" type="button" data-admin-goto="security"><span class="ad-action-ico">${icon("shield")}</span><span><b>Run the Security Lab</b><small>12 real checks: hashing, lockout, forged sessions, tampered updates.</small></span>${icon("arrow")}</button>
            <button class="ad-action" type="button" data-admin-goto="tests"><span class="ad-action-ico">${icon("bug")}</span><span><b>Run the piracy tests</b><small>${caseCount ? `${caseCount} saved case${caseCount === 1 ? "" : "s"} on this PC · 7 simulated pirated builds.` : "7 simulated pirated builds checked by the app's own detectors."}</small></span>${icon("arrow")}</button>
            <button class="ad-action" type="button" data-admin-goto="support"><span class="ad-action-ico">${icon("message")}</span><span><b>Licence support inbox</b><small>${supportOpen ? `${supportOpen} open request${supportOpen === 1 ? "" : "s"} waiting for you.` : "No open requests. Messages from the licence page land here."}</small></span>${icon("arrow")}</button>
            <button class="ad-action" type="button" data-admin-goto="updates"><span class="ad-action-ico">${icon("update")}</span><span><b>Check for updates</b><small>Read the feed, verify a download, install when ready.</small></span>${icon("arrow")}</button>
            <button class="ad-action" type="button" data-admin-goto="people"><span class="ad-action-ico">${icon("user-plus")}</span><span><b>Add a person</b><small>Create a learner account on this PC with its own recovery code.</small></span>${icon("arrow")}</button>
            <button class="ad-action" type="button" data-admin-backup-quick><span class="ad-action-ico">${icon("folder")}</span><span><b>Back up the vault</b><small>${lastBackup ? `Last backup ${esc(ago(lastBackup.createdAt))} · ${esc(formatBytes(lastBackup.sizeBytes) || "")}` : "No backup yet. One click saves a copy."}</small></span>${icon("arrow")}</button>
          </div>
        </section>
        <section class="ad-panel card">
          <div class="ad-panel-head">
            <div><div class="eyebrow">Recent activity</div><h2>What happened lately</h2></div>
            <button class="chip" type="button" data-admin-goto="activity">${icon("clock")} All activity</button>
          </div>
          ${audit.length ? `<div class="ad-feed">${audit.map((entry) => `
            <div class="ad-feed-row">
              <span class="ad-feed-ico ${eventTone(entry.event)}" aria-hidden="true">${icon(eventIcon(entry.event))}</span>
              <div><b>${esc(entry.event)}</b><small>${esc(entry.detail || "")}</small></div>
              <time datetime="${esc(entry.ts)}" title="${esc(when(entry.ts))}">${esc(ago(entry.ts))}</time>
            </div>`).join("")}</div>` : `<div class="ad-empty">${icon("clock")}<b>No activity yet</b><p>Sign-ins, account changes, backups and update checks will show up here.</p></div>`}
        </section>
      </div>
      <div class="ad-foot-note">${icon("info")} Everything in this console is stored in <code>${esc(summary.dataDir || "the app data folder")}</code>. Passwords are hashed with Argon2id; the vault carries a tamper-evident checksum.</div>`;
  } catch (error) {
    if (!isCurrent()) return;
    host.innerHTML = `<div class="ad-error-panel">${icon("alert")}<div><b>Could not read the admin data</b><p>${esc(errorLine(error))}</p></div></div>`;
  }
}

/* ---------- people ---------- */

async function renderPeople(host, tokenValue, isCurrent, rerender) {
  host.innerHTML = `<div class="ad-loading"><span class="ad-spin" aria-hidden="true"></span><span>Loading accounts…</span></div>`;
  try {
    const accounts = await invoke("owner_list_accounts", { token: tokenValue });
    if (!isCurrent()) return;
    const me = getSession()?.user;
    host.innerHTML = `
      <section class="ad-panel card">
        <div class="ad-panel-head">
          <div><div class="eyebrow">People</div><h2>${accounts.length} account${accounts.length === 1 ? "" : "s"} on this PC</h2><p>Each account has its own recovery code, its own progress and its own sign-in. The first account is the owner.</p></div>
          <button class="btn primary sm" type="button" data-person-add>${icon("user-plus")} Add account</button>
        </div>
        <div class="ad-toolbar ad-people-toolbar">
          <label class="ad-search">${icon("search")}<input type="search" placeholder="Search people by name, username or role…" aria-label="Search people" data-person-filter /></label>
          <span class="ad-toolbar-note" data-person-count aria-live="polite">Showing ${accounts.length} of ${accounts.length}</span>
        </div>
        <div class="ad-table-wrap">
          <table class="ad-table">
            <thead><tr><th>Person</th><th>Role</th><th>Created</th><th>Last sign-in</th><th>Status</th><th></th></tr></thead>
            <tbody>
              ${accounts.map((account) => {
                const locked = Number(account.lockRemainingMs) > 0;
                const isMe = account.id === me?.id;
                return `<tr data-person="${esc(account.id)}" data-search="${esc(`${account.displayName} ${account.username} ${account.role} ${roleLabel(account)}`.toLowerCase())}">
                  <td><div class="ad-person"><span class="cc-avatar" data-avatar="${esc(avatarColorFor(account))}">${esc(initials(account.displayName || account.username))}</span><div><b>${esc(account.displayName)}${isMe ? ' <em class="ad-you">you</em>' : ""}</b><small>@${esc(account.username)}</small></div></div></td>
                  <td><span class="pill ${account.role === "owner" ? "accent" : ""}">${account.role === "owner" ? `${icon("crown")} Owner` : roleLabel(account)}</span></td>
                  <td>${esc(when(account.createdAt))}</td>
                  <td>${account.lastLoginAt ? esc(ago(account.lastLoginAt)) : "never"}</td>
                  <td>${locked ? `<span class="ad-flag bad">${icon("lock")} Locked ${esc(Math.ceil(Number(account.lockRemainingMs) / 1000))}s</span>` : `<span class="ad-flag good">${icon("check")} Active</span>`}</td>
                  <td class="ad-row-actions">
                    <button class="chip" type="button" data-person-reset="${esc(account.id)}" title="Set a new password and get a fresh recovery code">${icon("key")} Reset password</button>
                    <button class="chip" type="button" data-person-role="${esc(account.id)}" data-role="${account.role === "owner" ? "learner" : "owner"}">${account.role === "owner" ? "Make learner" : "Make owner"}</button>
                    ${isMe ? "" : `<button class="chip danger" type="button" data-person-delete="${esc(account.id)}" data-name="${esc(account.displayName)}">${icon("trash")} Delete</button>`}
                  </td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
        <div class="ad-empty ad-person-empty" data-person-empty hidden>${icon("users")}<b>No people match that search</b><p>Try a name, username or role.</p></div>
      </section>
      <div class="ad-foot-note">${icon("info")} Deleting an account removes its sign-in from the vault. Its lesson progress stays in this app's local storage under that account's name.</div>`;

    const peopleFilter = host.querySelector("[data-person-filter]");
    peopleFilter?.addEventListener("input", () => {
      const query = peopleFilter.value.trim().toLowerCase();
      const rows = Array.from(host.querySelectorAll("tr[data-person]"));
      let shown = 0;
      rows.forEach((row) => {
        const match = !query || (row.dataset.search || "").includes(query);
        row.hidden = !match;
        if (match) shown += 1;
      });
      const count = host.querySelector("[data-person-count]");
      if (count) count.textContent = `Showing ${shown} of ${rows.length}`;
      const empty = host.querySelector("[data-person-empty]");
      if (empty) empty.hidden = shown > 0;
    });

    host.querySelector("[data-person-add]")?.addEventListener("click", async () => {
      const values = await formDialog({
        title: "Add an account",
        intro: "This person can sign in on this PC with their own password. You will get a one-time recovery code to hand over.",
        confirm: "Create account",
        fields: [
          { name: "displayName", label: "Display name", placeholder: "e.g. Sam", maxlength: 40, validate: (v) => displayNameIssue(v) },
          { name: "username", label: "Username", placeholder: "sam", maxlength: 24, validate: (v) => usernameIssue(v) },
          { name: "password", label: "Temporary password", type: "password", placeholder: "10+ characters, letter + number", autocomplete: "new-password", validate: (v, all) => passwordIssue(v, { username: normalizeUsername(all.username) }) },
          { name: "role", label: "Role", type: "select", value: "learner", options: [{ value: "learner", label: "Learner" }, { value: "owner", label: "Owner (full admin)" }] },
          { name: "avatarColor", label: "Avatar colour", type: "select", value: "teal", options: AVATAR_COLORS.map((color) => ({ value: color, label: color[0].toUpperCase() + color.slice(1) })) },
        ],
      });
      if (!values) return;
      try {
        const created = await invoke("owner_create_account", {
          token: tokenValue,
          displayName: values.displayName.trim(),
          username: normalizeUsername(values.username),
          password: values.password,
          role: values.role,
          avatarColor: values.avatarColor,
        });
        await showRecoveryCode({ username: `@${created.user.username}`, code: created.recoveryCode, title: "New account created" });
        toast(`${created.user.displayName} can now sign in.`, { kind: "good" });
        rerender();
      } catch (error) {
        toast(errorLine(error), { kind: "bad" });
      }
    });

    host.querySelectorAll("[data-person-role]").forEach((button) => button.addEventListener("click", async () => {
      const account = accounts.find((item) => item.id === button.dataset.personRole);
      const nextRole = button.dataset.role;
      const ok = await confirmDialog({
        title: nextRole === "owner" ? `Make ${account?.displayName} an owner?` : `Make ${account?.displayName} a learner?`,
        body: nextRole === "owner" ? "Owners can add accounts, reset passwords, install updates and open the Security Lab." : "Learners keep their lessons and progress, but lose access to the admin area.",
        confirm: nextRole === "owner" ? "Make owner" : "Make learner",
        danger: nextRole !== "owner",
      });
      if (!ok) return;
      try {
        await invoke("owner_set_role", { token: tokenValue, userId: button.dataset.personRole, role: nextRole });
        toast(`${account?.displayName || "Account"} is now ${nextRole === "owner" ? "an owner" : "a learner"}.`, { kind: "good" });
        rerender();
      } catch (error) {
        toast(errorLine(error), { kind: "bad" });
      }
    }));

    host.querySelectorAll("[data-person-reset]").forEach((button) => button.addEventListener("click", async () => {
      const account = accounts.find((item) => item.id === button.dataset.personReset);
      const values = await formDialog({
        title: `Reset ${account?.displayName}'s password`,
        intro: "Set a new temporary password. Their old sessions close and they get a fresh recovery code.",
        confirm: "Reset password",
        fields: [
          { name: "password", label: "New temporary password", type: "password", placeholder: "10+ characters, letter + number", autocomplete: "new-password", validate: (v) => passwordIssue(v, { username: account?.username || "" }) },
        ],
      });
      if (!values) return;
      try {
        const result = await invoke("owner_reset_password", { token: tokenValue, userId: button.dataset.personReset, newPassword: values.password });
        await showRecoveryCode({ username: `@${account?.username || ""}`, code: result.recoveryCode, title: "Password reset" });
        toast("Password reset. Other sessions for that account were closed.", { kind: "good" });
        rerender();
      } catch (error) {
        toast(errorLine(error), { kind: "bad" });
      }
    }));

    host.querySelectorAll("[data-person-delete]").forEach((button) => button.addEventListener("click", async () => {
      const ok = await confirmDialog({
        title: `Delete ${button.dataset.name}?`,
        body: "This removes the account and its sign-in from this PC. It cannot be undone.",
        confirm: "Delete account",
        danger: true,
      });
      if (!ok) return;
      try {
        await invoke("owner_delete_account", { token: tokenValue, userId: button.dataset.personDelete });
        forgetLicenceForAccount(button.dataset.personDelete);
        toast(`${button.dataset.name} was removed.`, { kind: "warn" });
        rerender();
      } catch (error) {
        toast(errorLine(error), { kind: "bad" });
      }
    }));
  } catch (error) {
    if (!isCurrent()) return;
    host.innerHTML = `<div class="ad-error-panel">${icon("alert")}<div><b>Could not load accounts</b><p>${esc(errorLine(error))}</p></div></div>`;
  }
}

/* ---------- backups ---------- */

async function renderBackups(host, tokenValue, isCurrent, rerender) {
  host.innerHTML = `<div class="ad-loading"><span class="ad-spin" aria-hidden="true"></span><span>Checking backups…</span></div>`;
  try {
    const summary = await invoke("owner_data_summary", { token: tokenValue });
    if (!isCurrent()) return;
    const backups = summary.backups || [];
    const updateBytes = Number(summary.updateCacheBytes) || 0;
    host.innerHTML = `
      <div class="ad-grid">
        <section class="ad-panel card">
          <div class="ad-panel-head">
            <div><div class="eyebrow">Local vault</div><h2>Protect the account vault</h2><p>The vault holds account names, password hashes, recovery hashes and the tamper checksum. No plain passwords and no lesson data.</p></div>
            <div class="row">
              <button class="btn primary sm" type="button" data-backup-create>${icon("folder")} Create backup</button>
              <button class="btn secondary sm" type="button" data-open-dir>${icon("external")} Open data folder</button>
            </div>
          </div>
          <div class="ad-kv">
            <div><small>Data folder</small><code>${esc(summary.dataDir || "the app data folder")}</code></div>
            <div><small>Vault size</small><b>${esc(formatBytes(summary.vaultBytes) || "—")}</b></div>
            <div><small>Accounts</small><b>${summary.accounts} (${summary.owners} owner, ${summary.learners} learner)</b></div>
            <div><small>Audit entries</small><b>${Number(summary.auditEntries) || 0}</b></div>
            <div><small>Downloaded update files</small><b>${esc(formatBytes(updateBytes) || "0 KB")}</b></div>
          </div>
          <div class="ad-foot-note">${icon("info")} Backups are plain copies of <code>vault.json</code> in the <code>backups</code> folder. The newest 10 are kept. Keep them private: they contain password hashes, not passwords.</div>
        </section>
        <section class="ad-panel card">
          <div class="ad-panel-head">
            <div><div class="eyebrow">Backups</div><h2>${backups.length ? `${backups.length} saved cop${backups.length === 1 ? "y" : "ies"}` : "No backups yet"}</h2></div>
            <span class="pill ${backups.length ? "good" : "plain"}">${icon(backups.length ? "check" : "folder")} ${backups.length ? `Latest ${esc(ago(backups[0].createdAt))}` : "None yet"}</span>
          </div>
          ${backups.length ? `<div class="ad-backups">${backups.map((backup) => `
            <div class="ad-backup-row">
              <span class="ad-backup-ico">${icon("folder")}</span>
              <div><b>${esc(backup.name)}</b><small>${esc(when(backup.createdAt))} · ${esc(formatBytes(backup.sizeBytes) || "—")}</small></div>
            </div>`).join("")}</div>` : `<div class="ad-empty">${icon("folder")}<b>Nothing saved yet</b><p>Create a backup before big changes, or before resetting a password.</p></div>`}
        </section>
      </div>`;
    host.querySelector("[data-backup-create]")?.addEventListener("click", async () => {
      try {
        const result = await invoke("owner_backup_create", { token: tokenValue });
        toast(`Backup saved (${formatBytes(result.sizeBytes) || "vault"}).`, { kind: "good", title: "Vault backed up" });
        rerender();
      } catch (error) {
        toast(errorLine(error), { kind: "bad" });
      }
    });
    host.querySelector("[data-open-dir]")?.addEventListener("click", async () => {
      try {
        await invoke("open_data_dir", { token: tokenValue });
      } catch (error) {
        toast(errorLine(error), { kind: "bad" });
      }
    });
  } catch (error) {
    if (!isCurrent()) return;
    host.innerHTML = `<div class="ad-error-panel">${icon("alert")}<div><b>Could not load backups</b><p>${esc(errorLine(error))}</p></div></div>`;
  }
}

/* ---------- activity ---------- */

async function renderActivity(host, tokenValue, isCurrent, rerender) {
  host.innerHTML = `<div class="ad-loading"><span class="ad-spin" aria-hidden="true"></span><span>Reading the activity log…</span></div>`;
  try {
    const entries = await invoke("audit_list", { token: tokenValue, limit: 300 });
    if (!isCurrent()) return;
    const toneCounts = { all: entries.length, good: 0, warn: 0, bad: 0 };
    const rows = entries.map((entry) => {
      const ok = entryOk(entry);
      const tone = entryTone(entry);
      toneCounts[tone] += 1;
      const line = `${when(entry.ts)} | ${ok ? "ok" : "FAILED"} | ${entry.event || ""} | ${entry.actor || ""} | ${entry.detail || ""}`;
      return `<div class="ad-audit-row" data-tone="${tone}" data-audit-line="${esc(line)}" data-search="${esc(`${entry.event} ${entry.actor} ${entry.detail} ${ok ? "ok" : "failed"}`.toLowerCase())}">
              <span class="ad-audit-ico ${tone}" aria-hidden="true">${icon(eventIcon(entry.event))}</span>
              <time datetime="${esc(entry.ts)}" title="${esc(when(entry.ts))}">${esc(when(entry.ts))}</time>
              <span class="ad-audit-event">${esc(entry.event)}</span>
              <span class="ad-audit-detail">${esc(entry.detail || "—")}</span>
              <span class="ad-audit-actor">${esc(entry.actor)}</span>
              <span class="ad-flag ${ok ? "good" : "bad"}">${icon(ok ? "check" : "x")} ${ok ? "ok" : "failed"}</span>
            </div>`;
    }).join("");
    host.innerHTML = `
      <section class="ad-panel card">
        <div class="ad-panel-head">
          <div><div class="eyebrow">Activity</div><h2>Audit log</h2><p>Sign-ins, account changes, backups, update checks and Security Lab runs. Secrets are never written here.</p></div>
          <div class="row ad-activity-actions">
            <label class="ad-search">${icon("search")}<input type="search" placeholder="Filter events, people, details…" aria-label="Filter activity" data-audit-filter /></label>
            <button class="btn ghost sm" type="button" data-audit-copy title="Copy the entries shown by the current filter">${icon("copy")} Copy shown</button>
            <button class="btn secondary sm" type="button" data-admin-refresh>${icon("refresh")} Refresh</button>
          </div>
        </div>
        ${entries.length ? `<div class="ad-filter-row" role="group" aria-label="Filter activity by type">
          ${["all", "good", "warn", "bad"].map((tone) => `<button class="ad-filter-chip${tone === "all" ? " is-active" : ""}" type="button" data-audit-tone="${tone}" aria-pressed="${tone === "all"}">${TONE_LABELS[tone]}<span class="ad-filter-count">${toneCounts[tone]}</span></button>`).join("")}
        </div>
        <div class="ad-audit" data-audit-list>${rows}</div>
        <div class="ad-audit-empty" data-audit-empty hidden>No entries match that filter.</div>` : `<div class="ad-audit" data-audit-list><div class="ad-empty">${icon("clock")}<b>The log is empty</b><p>Activity appears after the next sign-in, change or check.</p></div></div>`}
        <div class="ad-foot-note">${icon("info")} <span data-audit-count>Showing newest first · ${entries.length} ${entries.length === 1 ? "entry" : "entries"}.</span></div>
      </section>`;
    const filter = host.querySelector("[data-audit-filter]");
    const state = { query: "", tone: "all" };
    const visibleRows = () => Array.from(host.querySelectorAll("[data-audit-list] [data-search]"));
    const apply = () => {
      let shown = 0;
      visibleRows().forEach((row) => {
        const match = (!state.query || (row.dataset.search || "").includes(state.query)) && (state.tone === "all" || row.dataset.tone === state.tone);
        row.hidden = !match;
        if (match) shown += 1;
      });
      const empty = host.querySelector("[data-audit-empty]");
      if (empty) empty.hidden = shown > 0 || !entries.length;
      const count = host.querySelector("[data-audit-count]");
      if (count) count.textContent = `Showing ${shown} of ${entries.length} ${entries.length === 1 ? "entry" : "entries"} · newest first`;
      const copyBtn = host.querySelector("[data-audit-copy]");
      if (copyBtn) copyBtn.disabled = shown === 0;
    };
    filter?.addEventListener("input", () => { state.query = filter.value.trim().toLowerCase(); apply(); });
    host.querySelectorAll("[data-audit-tone]").forEach((chip) => chip.addEventListener("click", () => {
      state.tone = chip.dataset.auditTone || "all";
      host.querySelectorAll("[data-audit-tone]").forEach((other) => {
        const on = other === chip;
        other.classList.toggle("is-active", on);
        other.setAttribute("aria-pressed", String(on));
      });
      apply();
    }));
    host.querySelector("[data-audit-copy]")?.addEventListener("click", async () => {
      const lines = visibleRows().filter((row) => !row.hidden).map((row) => row.dataset.auditLine || "").filter(Boolean);
      if (!lines.length) { toast("No entries to copy.", { kind: "warn" }); return; }
      const ok = await copyText(lines.join("\n"));
      toast(ok ? `Copied ${lines.length} activit${lines.length === 1 ? "y" : "ies"}` : "Could not copy the activity log.", { kind: ok ? "good" : "warn" });
    });
    apply();
  } catch (error) {
    if (!isCurrent()) return;
    host.innerHTML = `<div class="ad-error-panel">${icon("alert")}<div><b>Could not read the activity log</b><p>${esc(errorLine(error))}</p></div></div>`;
  }
}

/* ---------- support ---------- */

function renderSupport(host, isCurrent) {
  const draw = () => {
    if (!isCurrent()) return;
    const requests = readSupportRequests();
    const open = requests.filter((entry) => entry.status !== "resolved").length;
    host.innerHTML = `
      <section class="ad-panel card">
        <div class="ad-panel-head">
          <div><div class="eyebrow">Support</div><h2>Licence support requests</h2><p>Messages sent from the Refine AI licence page on this PC. Read the evidence, then use <b>Allow a new key now</b> to let that account skip the one-week cooldown once (the request is marked resolved), or mark it resolved on its own. The inbox stays on this PC.</p></div>
          <div class="row">
            <span class="pill ${open ? "warn" : "good"}">${icon(open ? "clock" : "check")} ${open} open</span>
            <button class="btn ghost sm" type="button" data-support-copy ${open ? "" : "disabled"} title="Copy the open requests">${icon("copy")} Copy open</button>
            <button class="btn secondary sm" type="button" data-admin-refresh>${icon("refresh")} Refresh</button>
          </div>
        </div>
        ${requests.length ? `<div class="ad-support-list">${requests.map((entry) => `
          <article class="ad-support-item${entry.status === "resolved" ? " is-resolved" : ""}" data-support-id="${esc(entry.id)}">
            <div class="ad-support-head">
              <b>${esc(entry.displayName)} <span class="ad-support-handle">@${esc(entry.username)} · ${entry.role === "owner" ? "Owner" : "Learner"}</span></b>
              <time datetime="${esc(entry.at)}" title="${esc(when(entry.at))}">${esc(ago(entry.at))}</time>
            </div>
            <div class="ad-support-meta">
              <span class="pill plain">${esc(supportReasonLabel(entry.reason))}</span>
              ${entry.keyId ? `<span class="pill plain">Key ending ${esc(entry.keyId)}</span>` : ""}
              <span class="pill ${entry.status === "resolved" ? "good" : "warn"}">${entry.status === "resolved" ? "Resolved" : "Open"}</span>
            </div>
            <p class="ad-support-evidence">${esc(entry.evidence)}</p>
            <div class="row ad-support-actions">
              ${entry.status === "resolved"
                ? `<button class="btn ghost sm" type="button" data-support-reopen="${esc(entry.id)}">Reopen</button>`
                : `<button class="btn secondary sm" type="button" data-support-allow="${esc(entry.accountId)}" data-support-allow-id="${esc(entry.id)}">${icon("key")} Allow a new key now</button>
                   <button class="btn ghost sm" type="button" data-support-resolve="${esc(entry.id)}">${icon("check")} Mark resolved</button>`}
            </div>
          </article>`).join("")}</div>` : `<div class="ad-empty">${icon("message")}<b>No support requests</b><p>Messages sent from the Refine AI licence page appear here.</p></div>`}
        <div class="ad-foot-note">${icon("info")} ${requests.length} ${requests.length === 1 ? "request" : "requests"} · newest first · stored on this PC.</div>
      </section>`;
    host.querySelectorAll("[data-support-allow]").forEach((button) => button.addEventListener("click", () => {
      const result = grantLicenceRenewal(button.dataset.supportAllow, button.dataset.supportAllowId || "");
      if (!result.ok) { toast(result.message, { kind: "bad" }); return; }
      draw();
      toast(`New key allowed for @${result.username || "account"}. The request is resolved.`, { kind: "good" });
    }));
    host.querySelectorAll("[data-support-resolve]").forEach((button) => button.addEventListener("click", () => {
      if (setSupportStatus(button.dataset.supportResolve, "resolved")) { draw(); toast("Request marked resolved", { kind: "good" }); }
    }));
    host.querySelectorAll("[data-support-reopen]").forEach((button) => button.addEventListener("click", () => {
      if (setSupportStatus(button.dataset.supportReopen, "open")) { draw(); toast("Request reopened", { kind: "" }); }
    }));
    host.querySelector("[data-support-copy]")?.addEventListener("click", async () => {
      const openList = readSupportRequests().filter((entry) => entry.status !== "resolved");
      if (!openList.length) { toast("No open requests to copy.", { kind: "warn" }); return; }
      const text = openList.map((entry) => [
        `${entry.id} | ${entry.displayName} (@${entry.username}, ${entry.role === "owner" ? "Owner" : "Learner"})`,
        `Reason: ${supportReasonLabel(entry.reason)}${entry.keyId ? ` | Key ending ${entry.keyId}` : ""} | Status: open | ${entry.at}`,
        `Evidence: ${entry.evidence}`,
      ].join("\n")).join("\n\n");
      const ok = await copyText(text);
      toast(ok ? `Copied ${openList.length} open request${openList.length === 1 ? "" : "s"}` : "Could not copy the requests.", { kind: ok ? "good" : "warn" });
    });
  };
  draw();
}

/* ---------- tabs ---------- */

async function mountTab(host, tab, tokenValue, isCurrent) {
  const rerender = () => { if (isCurrent()) mountTab(host, tab, tokenValue, isCurrent); };
  if (tab === "overview") return renderOverview(host, tokenValue, isCurrent);
  if (tab === "people") return renderPeople(host, tokenValue, isCurrent, rerender);
  if (tab === "backups") return renderBackups(host, tokenValue, isCurrent, rerender);
  if (tab === "activity") return renderActivity(host, tokenValue, isCurrent, rerender);
  if (tab === "support") return renderSupport(host, isCurrent);
  if (tab === "security") {
    host.innerHTML = `<div class="ad-loading"><span class="ad-spin" aria-hidden="true"></span><span>Opening the Security Lab…</span></div>`;
    try {
      const mod = await import("./hacklab.js");
      if (!isCurrent()) return;
      host.innerHTML = "";
      mod.mountHackLab(host);
    } catch (error) {
      if (!isCurrent()) return;
      host.innerHTML = `<div class="ad-error-panel">${icon("alert")}<div><b>The Security Lab could not open</b><p>${esc(error?.message || "Reload the app and try again.")}</p></div></div>`;
    }
    return undefined;
  }
  if (tab === "tests") {
    host.innerHTML = `<div class="ad-loading"><span class="ad-spin" aria-hidden="true"></span><span>Opening Tests…</span></div>`;
    try {
      const mod = await import("./admin-tests.js");
      if (!isCurrent()) return;
      host.innerHTML = "";
      mod.mountAdminTests(host, { token: tokenValue, user: getSession()?.user });
    } catch (error) {
      if (!isCurrent()) return;
      host.innerHTML = `<div class="ad-error-panel">${icon("alert")}<div><b>Tests could not open</b><p>${esc(error?.message || "Reload the app and try again.")}</p></div></div>`;
    }
    return undefined;
  }
  if (tab === "updates") {
    host.innerHTML = `<div class="ad-loading"><span class="ad-spin" aria-hidden="true"></span><span>Opening Updates…</span></div>`;
    try {
      const mod = await import("./updatecenter.js");
      if (!isCurrent()) return;
      host.innerHTML = "";
      mod.mountUpdateCenter(host);
    } catch (error) {
      if (!isCurrent()) return;
      host.innerHTML = `<div class="ad-error-panel">${icon("alert")}<div><b>Updates could not open</b><p>${esc(error?.message || "Reload the app and try again.")}</p></div></div>`;
    }
    return undefined;
  }
  return undefined;
}

export function render(root, params = {}) {
  const session = getSession();
  root.classList.add("ad-view");
  if (!session) { gate(root, "signin"); return; }
  if (!isOwner()) { gate(root, "forbidden"); return; }
  const wanted = ["overview", "people", "security", "tests", "updates", "backups", "support", "activity"].includes(params.id) ? params.id : null;
  const tab = wanted || activeTab || "overview";
  activeTab = tab;
  const user = session.user;
  root.innerHTML = heroHtml(tab, user);
  const page = root.querySelector(".ad-page");
  const body = page.querySelector("[data-admin-body]");

  const show = (nextTab) => {
    activeTab = nextTab;
    mountToken += 1;
    const mine = mountToken;
    const isCurrent = () => mine === mountToken && body.isConnected;
    page.querySelectorAll("[data-admin-tab]").forEach((button) => {
      const on = button.dataset.adminTab === nextTab;
      button.classList.toggle("is-active", on);
      button.setAttribute("aria-selected", String(on));
      button.tabIndex = on ? 0 : -1;
      if (on && tabsEl && tabsEl.scrollWidth > tabsEl.clientWidth + 1) {
        try { tabsEl.scrollTo({ left: Math.max(0, button.offsetLeft - 12), behavior: "smooth" }); } catch { /* older web views scroll without options */ }
      }
    });
    if (cleanupTab) { try { cleanupTab(); } catch { /* ignore */ } cleanupTab = null; }
    if (window.location.hash !== `#/admin`) {
      try { window.history.replaceState(null, "", nextTab === "overview" ? "#/admin" : `#/admin/${nextTab}`); } catch { /* ignore */ }
    }
    const mounting = mountTab(body, nextTab, token(), isCurrent);
    if (mounting && typeof mounting.then === "function") return mounting.then(() => { if (isCurrent()) swapIn(body); });
    return mounting;
  };

  const tabsEl = page.querySelector(".admin-tabs");
  page.querySelectorAll("[data-admin-tab]").forEach((button) => button.addEventListener("click", () => show(button.dataset.adminTab)));
  tabsEl?.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const buttons = Array.from(tabsEl.querySelectorAll("[data-admin-tab]"));
    if (!buttons.length) return;
    const current = buttons.findIndex((button) => button.dataset.adminTab === activeTab);
    let next = current < 0 ? 0 : current;
    if (event.key === "ArrowRight") next = (current + 1 + buttons.length) % buttons.length;
    if (event.key === "ArrowLeft") next = (current - 1 + buttons.length) % buttons.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = buttons.length - 1;
    event.preventDefault();
    buttons[next]?.focus();
    show(buttons[next].dataset.adminTab);
  });
  page.addEventListener("click", (event) => {
    const go = event.target.closest?.("[data-admin-goto]");
    if (go) show(go.dataset.adminGoto);
    if (event.target.closest?.("[data-admin-refresh]")) {
      show(activeTab || "overview");
      toast("Refreshed", { kind: "good" });
    }
    if (event.target.closest?.("[data-admin-backup-quick]")) {
      invoke("owner_backup_create", { token: token() })
        .then((result) => { toast(`Backup saved (${formatBytes(result.sizeBytes) || "vault"}).`, { kind: "good", title: "Vault backed up" }); show(activeTab || "overview"); })
        .catch((error) => toast(errorLine(error), { kind: "bad" }));
    }
  });
  show(tab);
  return () => { mountToken += 1; if (cleanupTab) { try { cleanupTab(); } catch { /* ignore */ } cleanupTab = null; } };
}
