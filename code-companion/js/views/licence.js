// Code Companion — Refine AI licence page: safety agreement, key, cooldown and support.
import { getSession } from "../cc/auth.js";
import { esc, icon, toast, copyText, confirmDialog } from "../util.js";
import {
  LICENCE_TERMS_VERSION, SUPPORT_EVIDENCE_MAX, SUPPORT_REASONS, formatCooldown, formatLicenceDate,
  isLicenceUnlocked, supportReasonLabel,
} from "../cc/licence-core.js";
import {
  acceptLicenceAgreement, currentCooldown, currentLicence, licenceKeyHtml, ownSupportRequests, regenerateLicenceKey, sendSupportRequest,
  wireLicenceKeyToggle,
} from "../licence.js";

let lastSentId = "";

function requestsHtml(requests) {
  if (!requests.length) return `<p class="tiny lic-requests-empty">You have not sent a support message from this PC yet.</p>`;
  return `
    <h3 class="lic-requests-title">Your messages (${requests.length})</h3>
    <ul class="lic-request-list">
      ${requests.map((entry) => `
        <li class="lic-request" data-support-request="${esc(entry.id)}">
          <div class="lic-request-head">
            <span class="pill plain">${esc(supportReasonLabel(entry.reason))}</span>
            <span class="pill ${entry.status === "resolved" ? "good" : "warn"}">${entry.status === "resolved" ? "Resolved" : "Open"}</span>
            <time datetime="${esc(entry.at)}">${esc(formatLicenceDate(entry.at))}</time>
          </div>
          <p>${esc(entry.evidence)}</p>
        </li>`).join("")}
    </ul>`;
}

function pageHtml(user) {
  const record = currentLicence();
  const agreed = Boolean(record);
  const cd = currentCooldown(record);
  const unlocked = isLicenceUnlocked(record);
  const requests = ownSupportRequests(user.id);
  const displayName = record?.account?.displayName || user.displayName || user.username;
  const username = record?.account?.username || user.username;

  return `
    <div class="page-head lic-head">
      <div>
        <div class="eyebrow">Refine AI licence</div>
        <h1>Use Refine AI safely and appropriately</h1>
        <p class="page-sub">Refine AI 6 needs a licence key for your account. Read the safety agreement, press <b>Agree</b> to get your key, then enter the key when Refine AI asks for it.</p>
      </div>
      <div class="page-actions lic-head-actions">
        <div class="lic-head-status" role="status" aria-label="Licence status">
          <span class="pill ${agreed ? "good" : "plain"}">${icon(agreed ? "check" : "info")} ${agreed ? "Terms agreed" : "Terms not agreed"}</span>
          ${agreed ? `<span class="pill ${unlocked ? "good" : "plain"}">${icon(unlocked ? "check" : "lock")} ${unlocked ? "Unlocked in Refine AI" : "Not entered yet"}</span>` : ""}
        </div>
        <a class="btn secondary sm" href="#/settings">${icon("settings")} Settings → API</a>
      </div>
    </div>

    <div class="lic-grid">
      <section class="card lic-card lic-agree${agreed ? " is-agreed" : ""}" id="licenceAgreement" data-licence-card="agreement" aria-labelledby="licAgreeTitle">
        <div class="lic-card-head">
          <span class="lic-badge" aria-hidden="true">${icon("shield")}</span>
          <div>
            <h2 id="licAgreeTitle">Safety agreement</h2>
            <p>Terms version ${esc(LICENCE_TERMS_VERSION)} · ${agreed ? `agreed ${esc(formatLicenceDate(record.agreedAt))}` : "not agreed yet"}</p>
          </div>
        </div>
        <p class="lic-lead">Refine AI is the AI section of Code Companion. To use the AI section, you need a licence key, and to get a key you must agree that you will use it safely and appropriately.</p>
        <p>By pressing <b>Agree</b>, you confirm all of these points:</p>
        <ul class="lic-terms">
          <li>You will use Refine AI safely and appropriately, for lawful learning and work.</li>
          <li>You will not use it to harm, harass, threaten or deceive anyone, to break the law, to bypass security, or to make or share illegal content. Sexual content that involves children is never allowed.</li>
          <li>You will check answers before you rely on them, because AI can be wrong, and you stay responsible for what you do with them.</li>
          <li>You will keep your licence key to yourself. You will not share, publish or sell it, and you will not try to unrestrict or bypass the AI section.</li>
          <li>You will follow the law where you live and the rules of your school or workplace.</li>
        </ul>
        <p class="tiny">When you agree, the app records your account name, display name, role, this terms version and the time on this PC and in the activity log. It then creates one licence key for your account.</p>
        ${agreed
          ? `<div class="lic-agreed" data-licence-agreed>${icon("check")}<span>Agreed by <b>${esc(displayName)}</b> (@${esc(username)}) on ${esc(formatLicenceDate(record.agreedAt))}. Your key is ready.</span></div>`
          : `<div class="lic-agree-foot">
              <button class="btn primary lic-agree-btn" id="licenceAgree" type="button">${icon("check")} Agree</button>
              <span class="tiny">Pressing Agree creates your licence key and shows it in the card next to this one.</span>
            </div>`}
      </section>

      <section class="card lic-card lic-key-card${record ? " has-key" : ""}" id="licenceKeyCard" data-licence-card="key" aria-labelledby="licKeyTitle">
        ${record ? `
          <div class="lic-card-head">
            <span class="lic-badge" aria-hidden="true">${icon("key")}</span>
            <div>
              <h2 id="licKeyTitle">Your licence key</h2>
              <p>For ${esc(displayName)} (@${esc(username)}) · created ${esc(formatLicenceDate(record.renewedAt))}</p>
            </div>
          </div>
          <div class="lic-key-row">
            ${licenceKeyHtml(record.key, { big: true })}
            <div class="lic-key-btns">
              <button class="btn secondary sm" id="licenceCopyKey" type="button">${icon("copy")} Copy key</button>
              <button class="btn ghost sm" type="button" data-licence-mask aria-pressed="false" aria-label="Hide the licence key">${icon("eye")} Hide</button>
            </div>
          </div>
          <div class="lic-meta-row">
            <span class="pill ${unlocked ? "good" : "plain"}">${icon(unlocked ? "check" : "lock")} ${unlocked ? "Unlocked in Refine AI" : "Not entered yet"}</span>
            <span class="pill plain">${icon("clock")} ${cd.active ? `New key in ${esc(formatCooldown(cd.remainingMs))}` : cd.waived ? "New key approved by support" : "New key ready now"}</span>
          </div>
          ${cd.waived ? `<div class="lic-agreed lic-waived" data-licence-waived>${icon("check")}<span>Support approved a new key for this account. Press <b>Create a new key</b> to get it now.</span></div>` : ""}
          <ol class="lic-steps">
            <li>Press <b>Refine AI</b> in the top bar (or <b>Refine AI 6</b> in the sidebar, or Alt R).</li>
            <li>Enter this key in the licence window and press <b>Unlock Refine AI</b>.</li>
            <li>Find the key again at any time in <a href="#/settings">Settings → API</a>.</li>
          </ol>
          <p class="tiny">${cd.waived
            ? `Support skipped the one-week wait for this account once. Creating the new key locks Refine AI again until you enter it, and a new one-week cooldown starts.`
            : cd.active
              ? `To prevent abuse, you can create a new key once a week. The next key can be created on <b>${esc(formatLicenceDate(cd.nextAt))}</b> (in ${esc(formatCooldown(cd.remainingMs))}). If you lost this key and cannot wait, send a support message with evidence below.`
              : `You can create a new key now. The old key stops working and Refine AI locks again until you enter the new key. A new key can be created once a week.`}</p>
          <div class="row lic-key-actions">
            <button class="btn secondary sm" id="licenceRenew" type="button" ${cd.active ? "disabled" : ""}>${icon("refresh")} Create a new key</button>
            <button class="btn ghost sm" type="button" data-licence-support-focus>${icon("message")} Need help?</button>
          </div>
        ` : `
          <div class="lic-card-head">
            <span class="lic-badge" aria-hidden="true">${icon("key")}</span>
            <div><h2 id="licKeyTitle">Your licence key</h2><p>No key yet</p></div>
          </div>
          <p>Press <b>Agree</b> in the safety agreement to create your licence key. It appears here at once, and it is always visible later in <a href="#/settings">Settings → API</a>.</p>
          <div class="lic-key-row is-empty"><code class="lic-key lic-key-big lic-key-ghost" aria-hidden="true">CCAI-••••-••••-••••-••••</code></div>
          <p class="tiny">You can create a new key once a week. The cooldown starts when the first key is created.</p>
        `}
      </section>

      <section class="card lic-card lic-support" id="licenceSupport" data-licence-card="support" aria-labelledby="licSupportTitle">
        <div class="lic-card-head">
          <span class="lic-badge" aria-hidden="true">${icon("message")}</span>
          <div>
            <h2 id="licSupportTitle">Support</h2>
            <p>Need a new key before the cooldown ends, or a key problem?</p>
          </div>
        </div>
        <p>If you lost your key or really need a new one during the one-week cooldown, send a message to support in the app with evidence. The owner sees it in <b>Admin → Support</b> on this PC and decides what to do.</p>
        ${lastSentId && requests.some((entry) => entry.id === lastSentId)
          ? `<div class="lic-agreed lic-sent" data-licence-support-sent>${icon("check")}<span>Your support message was sent. The owner can now read it in Admin → Support.</span></div>`
          : ""}
        <form class="lic-support-form" id="licenceSupportForm" novalidate>
          <div class="lic-field">
            <label class="set-label" for="licenceSupportReason">Reason</label>
            <select class="select" id="licenceSupportReason">
              ${SUPPORT_REASONS.map((entry) => `<option value="${esc(entry.id)}">${esc(entry.label)}</option>`).join("")}
            </select>
          </div>
          <div class="lic-field">
            <label class="set-label" for="licenceSupportEvidence">Message and evidence</label>
            <textarea class="input lic-support-text" id="licenceSupportEvidence" rows="4" maxlength="${SUPPORT_EVIDENCE_MAX}" placeholder="Say what happened and add evidence: when you created the key, what you see now, and anything that helps the owner check it." aria-describedby="licenceSupportCount licenceSupportError"></textarea>
            <div class="lic-support-count"><span id="licenceSupportCount">0 / ${SUPPORT_EVIDENCE_MAX}</span></div>
          </div>
          <p class="lic-field-error" id="licenceSupportError" role="alert" hidden></p>
          <div class="row">
            <button class="btn primary sm" id="licenceSupportSend" type="submit">${icon("send")} Send support message</button>
          </div>
        </form>
        <div class="lic-requests" id="licenceSupportRequests">${requestsHtml(requests)}</div>
      </section>
    </div>`;
}

function draw(root, params = {}) {
  const user = getSession()?.user;
  if (!user) {
    root.innerHTML = `
      <div class="page-head">
        <div>
          <div class="eyebrow">Refine AI licence</div>
          <h1>Refine AI licence</h1>
          <p class="page-sub">Sign in to agree to the safety terms and get a licence key for your account.</p>
        </div>
      </div>`;
    return;
  }
  root.innerHTML = pageHtml(user);
  wire(root, user, params);
}

function wire(root, user, params) {
  wireLicenceKeyToggle(root);
  const agree = root.querySelector("#licenceAgree");
  agree?.addEventListener("click", () => {
    const result = acceptLicenceAgreement();
    if (!result.ok) {
      toast(result.message, { kind: "bad" });
      return;
    }
    toast(result.existing ? "Your licence key is ready" : `Licence key created for @${user.username}`, { kind: "good" });
    draw(root);
    root.querySelector("#licenceKeyCard")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    root.querySelector("#licenceCopyKey")?.focus({ preventScroll: true });
  });

  const copy = root.querySelector("#licenceCopyKey");
  copy?.addEventListener("click", async () => {
    const record = currentLicence();
    if (!record) return;
    const ok = await copyText(record.key);
    toast(ok ? "Licence key copied" : "Could not copy the key. Select it and copy it by hand.", { kind: ok ? "good" : "warn" });
  });

  const renew = root.querySelector("#licenceRenew");
  renew?.addEventListener("click", async () => {
    const record = currentLicence();
    if (!record) return;
    const cd = currentCooldown(record);
    if (cd.active) {
      toast(`A new key can be created in ${formatCooldown(cd.remainingMs)}. Use support below if you really need one sooner.`, { kind: "warn" });
      return;
    }
    const yes = await confirmDialog({
      title: "Create a new licence key?",
      body: "The old key stops working on this PC and Refine AI locks again. Enter the new key the next time you open Refine AI. You can make one new key a week.",
      confirm: "Create a new key",
    });
    if (!yes) return;
    const result = regenerateLicenceKey();
    if (!result.ok) {
      toast(result.message, { kind: result.reason === "cooldown" ? "warn" : "bad" });
      draw(root);
      return;
    }
    lastSentId = "";
    toast("New licence key created. Enter it to unlock Refine AI.", { kind: "good" });
    draw(root);
    root.querySelector("#licenceCopyKey")?.focus({ preventScroll: true });
  });

  const form = root.querySelector("#licenceSupportForm");
  const evidence = root.querySelector("#licenceSupportEvidence");
  const count = root.querySelector("#licenceSupportCount");
  const error = root.querySelector("#licenceSupportError");
  const reason = root.querySelector("#licenceSupportReason");
  const paintCount = () => { if (count && evidence) count.textContent = `${evidence.value.length} / ${SUPPORT_EVIDENCE_MAX}`; };
  evidence?.addEventListener("input", () => {
    paintCount();
    if (error) error.hidden = true;
    evidence.classList.remove("is-invalid");
  });
  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    const result = sendSupportRequest({ reason: reason?.value, evidence: evidence?.value });
    if (!result.ok) {
      if (error) { error.textContent = result.message || "The support message could not be sent."; error.hidden = false; }
      evidence?.classList.add("is-invalid");
      evidence?.focus();
      return;
    }
    lastSentId = result.request.id;
    toast("Support message sent", { kind: "good" });
    const requests = ownSupportRequests(user.id);
    const list = root.querySelector("#licenceSupportRequests");
    if (list) list.innerHTML = requestsHtml(requests);
    const note = root.querySelector("[data-licence-support-sent]");
    if (note) note.hidden = false;
    else {
      const anchor = root.querySelector("#licenceSupportForm");
      anchor?.insertAdjacentHTML("beforebegin", `<div class="lic-agreed lic-sent" data-licence-support-sent>${icon("check")}<span>Your support message was sent. The owner can now read it in Admin → Support.</span></div>`);
    }
    if (form) form.reset();
    if (error) error.hidden = true;
    paintCount();
  });

  root.querySelectorAll("[data-licence-support-focus]").forEach((button) => {
    button.addEventListener("click", () => {
      root.querySelector("#licenceSupport")?.scrollIntoView({ behavior: "smooth", block: "start" });
      reason?.focus({ preventScroll: true });
    });
  });

  if (params.support === "1") {
    window.setTimeout(() => {
      root.querySelector("#licenceSupport")?.scrollIntoView({ behavior: "smooth", block: "start" });
      evidence?.focus({ preventScroll: true });
    }, 80);
  }
  paintCount();
}

export function render(root, params = {}) {
  draw(root, params);
}
