import test from "node:test";
import assert from "node:assert/strict";
import {
  LICENCE_COOLDOWN_MS, LICENCE_KEY_PATTERN, LICENCE_TERMS_VERSION, SUPPORT_EVIDENCE_MAX, SUPPORT_REASONS,
  cooldownInfo, createLicenceRecord, createSupportRequest, formatCooldown, formatLicenceDate, generateLicenceKey,
  isLicenceUnlocked, licenceAuditDetail, licenceAuditEvent, licenceKeyId, licenceKeyValid, maskLicenceKey, normalizeLicenceKey,
  normalizeLicenceRecord, normalizeSupportRequest, regenerateLicence, supportReasonLabel, unlockLicence, verifyLicenceKey,
} from "../js/cc/licence-core.js";

const DAY = 24 * 60 * 60 * 1000;
const ACCOUNT = { id: "acc_owner", username: "owner", displayName: "Owner", role: "owner" };
const KEY_A = "CCAI-7K3M-9QX2-VB4N-H5T6";
const KEY_B = "CCAI-2C8D-5F6G-8H9J-3K4M";

const T0 = Date.parse("2026-12-31T12:00:00.000Z");

test("licence keys have the CCAI-XXXX-XXXX-XXXX-XXXX shape and avoid look-alike letters", () => {
  assert.match(generateLicenceKey(), LICENCE_KEY_PATTERN);
  for (let i = 0; i < 40; i += 1) {
    const key = generateLicenceKey();
    assert.match(key, LICENCE_KEY_PATTERN);
    assert.doesNotMatch(key.slice(5), /[ILOU]/);
  }
  const zero = generateLicenceKey(() => new Uint8Array(16));
  assert.equal(zero, "CCAI-0000-0000-0000-0000");
  const fixed = generateLicenceKey(() => Uint8Array.from({ length: 16 }, (_, i) => i));
  assert.equal(fixed, "CCAI-0123-4567-89AB-CDEF");
});

test("licence keys normalise typed input and reject incomplete keys", () => {
  assert.equal(normalizeLicenceKey("ccai 7k3m 9qx2 vb4n h5t6"), KEY_A);
  assert.equal(normalizeLicenceKey("7K3M9QX2VB4NH5T6"), KEY_A);
  assert.equal(normalizeLicenceKey("CCAI-7K3M-0QX2-VB4N-H5T6"), "CCAI-7K3M-0QX2-VB4N-H5T6");
  assert.equal(normalizeLicenceKey("ccai 7k3m oqx2 vb4n h5t6"), "CCAI-7K3M-0QX2-VB4N-H5T6", "O reads as zero");
  assert.equal(normalizeLicenceKey("7k3m iqx2 vb4n h5t6"), "CCAI-7K3M-1QX2-VB4N-H5T6", "I reads as one");
  assert.equal(normalizeLicenceKey("7k3m 9qx2 vb4n h5tu"), "CCAI-7K3M-9QX2-VB4N-H5TV", "U reads as V");
  assert.equal(normalizeLicenceKey(""), "");
  assert.ok(licenceKeyValid(KEY_A));
  assert.ok(licenceKeyValid("ccai7k3m9qx2vb4nh5t6"));
  assert.ok(!licenceKeyValid("CCAI-7K3M-9QX2-VB4N"));
  assert.ok(!licenceKeyValid(`${KEY_A}-EXTRA`));
  assert.ok(!licenceKeyValid("CCAI-7K3M-9QX2-VB4N-H5T!"));
  assert.ok(!licenceKeyValid("CCAI-7K3M-9QX2-VB4N-H5T6-AAAA"));
  assert.equal(licenceKeyId(KEY_A), "H5T6");
  assert.equal(licenceKeyId("x"), "");
});

test("agreeing creates one key record with the account snapshot and terms version", () => {
  const record = createLicenceRecord(ACCOUNT, { now: T0, key: KEY_A });
  assert.equal(record.v, 1);
  assert.equal(record.termsVersion, LICENCE_TERMS_VERSION);
  assert.equal(record.key, KEY_A);
  assert.equal(record.keyId, "H5T6");
  assert.equal(record.agreedAt, new Date(T0).toISOString());
  assert.equal(record.issuedAt, record.agreedAt);
  assert.equal(record.renewedAt, record.agreedAt);
  assert.equal(record.unlocked, false);
  assert.deepEqual(record.account, ACCOUNT);
  assert.deepEqual(record.history, [{ action: "issued", keyId: "H5T6", at: record.agreedAt }]);
  assert.equal(createLicenceRecord(null, { now: T0, key: KEY_A }), null);
  assert.equal(createLicenceRecord({ id: "acc_1" }, { now: T0, key: KEY_A }), null);
  assert.equal(createLicenceRecord(ACCOUNT, { now: T0, key: "CCAI-BAD" }), null);
});

test("broken or forged storage records are rejected", () => {
  assert.equal(normalizeLicenceRecord(null), null);
  assert.equal(normalizeLicenceRecord("nope"), null);
  assert.equal(normalizeLicenceRecord({ key: "CCAI-BAD", agreedAt: new Date(T0).toISOString() }), null);
  assert.equal(normalizeLicenceRecord({ key: KEY_A }), null);
  assert.equal(normalizeLicenceRecord({ key: KEY_A, agreedAt: "not a date" }), null);
  const clean = normalizeLicenceRecord({ key: KEY_A.toLowerCase(), agreedAt: new Date(T0).toISOString(), unlocked: "yes", history: "x" });
  assert.equal(clean.key, KEY_A);
  assert.equal(clean.unlocked, false);
  assert.deepEqual(clean.history, []);
  assert.equal(clean.account, null);
  const badHistory = normalizeLicenceRecord({
    key: KEY_A, agreedAt: new Date(T0).toISOString(), unlocked: true, unlockedAt: new Date(T0 + 5).toISOString(),
    history: [null, { action: "issued", keyId: "H5T6", at: new Date(T0).toISOString() }, { action: "x", at: "bad" }],
  });
  assert.equal(badHistory.history.length, 1);
  assert.equal(isLicenceUnlocked(badHistory), true);
  assert.equal(isLicenceUnlocked({ ...badHistory, unlocked: false }), false);
  assert.equal(isLicenceUnlocked(null), false);
});

test("the right key unlocks and the wrong key does not", () => {
  const record = createLicenceRecord(ACCOUNT, { now: T0, key: KEY_A });
  assert.deepEqual(verifyLicenceKey(record, " "), { ok: false, reason: "empty" });
  assert.equal(verifyLicenceKey(record, "hello").reason, "format");
  assert.equal(verifyLicenceKey(record, KEY_B).reason, "mismatch");
  assert.equal(verifyLicenceKey(null, KEY_A).reason, "no-key");
  assert.equal(verifyLicenceKey(record, KEY_A).ok, true);
  assert.equal(verifyLicenceKey(record, "ccai 7k3m 9qx2 vb4n h5t6").ok, true, "lower case and spaces are fine");
  const wrong = unlockLicence(record, KEY_B, T0 + 1000);
  assert.equal(wrong.ok, false);
  const unlocked = unlockLicence(record, KEY_A, T0 + 1000);
  assert.equal(unlocked.ok, true);
  assert.equal(unlocked.record.unlocked, true);
  assert.equal(unlocked.record.unlockedAt, new Date(T0 + 1000).toISOString());
  assert.equal(unlocked.record.key, KEY_A);
  assert.equal(record.unlocked, false, "input record is not changed");
});

test("the one-week cooldown starts at key creation and reopens after seven days", () => {
  const record = createLicenceRecord(ACCOUNT, { now: T0, key: KEY_A });
  const start = cooldownInfo(record, T0);
  assert.equal(start.active, true);
  assert.equal(start.canCreate, false);
  assert.equal(start.remainingMs, LICENCE_COOLDOWN_MS);
  assert.equal(start.nextAt, new Date(T0 + 7 * DAY).toISOString());
  assert.equal(cooldownInfo(record, T0 + 6 * DAY).active, true);
  assert.equal(cooldownInfo(record, T0 + 6 * DAY).remainingMs, DAY);
  assert.equal(cooldownInfo(record, T0 + 7 * DAY).active, false);
  assert.equal(cooldownInfo(record, T0 + 7 * DAY).canCreate, true);
  assert.deepEqual(cooldownInfo(null, T0), { active: false, remainingMs: 0, nextAt: "", canCreate: true, waived: false });
  assert.deepEqual(cooldownInfo(record, T0 + DAY, { waived: true }), { active: false, remainingMs: 0, nextAt: "", canCreate: true, waived: true });
  assert.equal(cooldownInfo(record, T0 + DAY).waived, false);
  assert.equal(cooldownInfo(null, T0, { waived: true }).waived, false, "a waiver needs a key to renew");
  assert.equal(cooldownInfo("not a record", T0).canCreate, true);
  assert.equal(formatCooldown(0), "1 minute");
  assert.equal(formatCooldown(59 * 1000), "1 minute");
  assert.equal(formatCooldown(5 * 60 * 1000), "5 minutes");
  assert.equal(formatCooldown(3 * 60 * 60 * 1000), "3 hours");
  assert.equal(formatCooldown(2 * DAY + 5 * 60 * 60 * 1000), "2 days, 5 hours");
  assert.equal(formatCooldown(DAY), "1 day");
});

test("a new key is refused during cooldown and replaces the old key after it", () => {
  const record = unlockLicence(createLicenceRecord(ACCOUNT, { now: T0, key: KEY_A }), KEY_A, T0 + 1000).record;
  const early = regenerateLicence(record, ACCOUNT, { now: T0 + 6 * DAY, key: KEY_B });
  assert.equal(early.ok, false);
  assert.equal(early.reason, "cooldown");
  assert.equal(early.remainingMs, DAY);
  assert.equal(early.nextAt, new Date(T0 + 7 * DAY).toISOString());
  const same = regenerateLicence(record, ACCOUNT, { now: T0 + 7 * DAY, key: KEY_A });
  assert.equal(same.ok, false);
  assert.equal(same.reason, "same-key");
  assert.equal(regenerateLicence(record, ACCOUNT, { now: T0 + 7 * DAY, key: "nope" }).reason, "bad-key");
  assert.equal(regenerateLicence(null, ACCOUNT, { now: T0 + 7 * DAY }).reason, "no-key");

  const approved = regenerateLicence(record, ACCOUNT, { now: T0 + DAY, key: KEY_B, allowEarly: true });
  assert.equal(approved.ok, true, "a support approval lets the owner allow an early new key");
  assert.equal(approved.record.renewedAt, new Date(T0 + DAY).toISOString());
  assert.equal(cooldownInfo(approved.record, T0 + DAY).active, true, "the early key starts its own one-week cooldown");

  const later = T0 + 7 * DAY;
  const fresh = regenerateLicence(record, { ...ACCOUNT, displayName: "Owner Two" }, { now: later, key: KEY_B });
  assert.equal(fresh.ok, true);
  const next = fresh.record;
  assert.equal(next.key, KEY_B);
  assert.equal(next.keyId, "3K4M");
  assert.equal(next.agreedAt, record.agreedAt, "the original agreement stays on file");
  assert.equal(next.issuedAt, record.issuedAt);
  assert.equal(next.renewedAt, new Date(later).toISOString());
  assert.equal(next.unlocked, false, "a new key locks Refine AI again");
  assert.equal(next.unlockedAt, null);
  assert.equal(next.account.displayName, "Owner Two");
  assert.equal(next.history.length, 2);
  assert.deepEqual(next.history[1], { action: "renewed", keyId: "3K4M", at: new Date(later).toISOString() });

  assert.equal(verifyLicenceKey(next, KEY_A).reason, "mismatch", "the old key stops working");
  assert.equal(verifyLicenceKey(next, KEY_B).ok, true);
  assert.equal(isLicenceUnlocked(next), false);
  assert.equal(cooldownInfo(next, later).active, true, "a new one-week cooldown starts at renewal");
  assert.equal(cooldownInfo(next, later + 7 * DAY).active, false);
});

test("audit events log the account and key suffix, never the full key", () => {
  const record = createLicenceRecord(ACCOUNT, { now: T0, key: KEY_A });
  assert.equal(licenceAuditEvent("agree"), "licence.agree");
  assert.equal(licenceAuditEvent("renew"), "licence.renew");
  assert.equal(licenceAuditEvent("unlock"), "licence.unlock");
  assert.equal(licenceAuditEvent("support"), "licence.support");
  assert.equal(licenceAuditEvent("other"), "licence.activity");
  const agree = licenceAuditDetail("agree", record);
  assert.match(agree, /Terms v1\.0 accepted/);
  assert.match(agree, /H5T6/);
  assert.match(agree, /Owner \(@owner, owner\)/);
  const unlock = licenceAuditDetail("unlock", record);
  assert.match(unlock, /Refine AI unlocked with key ending H5T6 by Owner \(@owner, owner\)/);
  const renew = licenceAuditDetail("renew", regenerateLicence(record, ACCOUNT, { now: T0 + 7 * DAY, key: KEY_B }).record, { previousKeyId: "H5T6" });
  assert.match(renew, /old key ending H5T6 retired/);
  assert.match(renew, /3K4M/);
  for (const text of [agree, unlock, renew]) {
    assert.ok(!text.includes(KEY_A), "full key must not reach the log");
    assert.ok(!text.includes(KEY_B), "full key must not reach the log");
    assert.ok(text.length <= 300);
  }
  const leaky = licenceAuditDetail("support", record, { reason: "lost-key", evidence: `my key is ${KEY_A} please help` });
  assert.ok(!leaky.includes(KEY_A));
  assert.match(leaky, /\[key hidden\]/);
  assert.match(leaky, /I lost my key/);
});

test("support requests need a reason and real evidence, and are cleaned before storage", () => {
  assert.equal(supportReasonLabel("lost-key"), "I lost my key");
  assert.equal(supportReasonLabel("nope"), "");
  assert.equal(SUPPORT_REASONS.length, 4);
  const record = createLicenceRecord(ACCOUNT, { now: T0, key: KEY_A });
  const noAccount = createSupportRequest({ reason: "lost-key", evidence: "I lost my key yesterday" }, null, record, { now: T0 });
  assert.equal(noAccount.ok, false);
  assert.equal(noAccount.reason, "account");
  const noReason = createSupportRequest({ reason: "x", evidence: "I lost my key yesterday" }, ACCOUNT, record, { now: T0 });
  assert.equal(noReason.reason, "reason");
  const short = createSupportRequest({ reason: "lost-key", evidence: "  lost it  " }, ACCOUNT, record, { now: T0 });
  assert.equal(short.ok, false);
  assert.equal(short.reason, "evidence");
  const ok = createSupportRequest({ reason: "lost-key", evidence: "  I lost my key\n when I reset my PC. Key ended H5T6.  " }, ACCOUNT, record, { now: T0, id: "sup-1" });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.request, {
    id: "sup-1",
    at: new Date(T0).toISOString(),
    accountId: "acc_owner",
    username: "owner",
    displayName: "Owner",
    role: "owner",
    keyId: "H5T6",
    reason: "lost-key",
    evidence: "I lost my key when I reset my PC. Key ended H5T6.",
    status: "open",
  });
  const auto = createSupportRequest({ reason: "other", evidence: "Refine AI will not accept my key." }, ACCOUNT, record, { now: T0 });
  assert.match(auto.request.id, /^sup-[a-z0-9]+-[0-9a-f]{8}$/);
  const long = createSupportRequest({ reason: "other", evidence: "x".repeat(SUPPORT_EVIDENCE_MAX + 50) }, ACCOUNT, record, { now: T0 });
  assert.equal(long.request.evidence.length, SUPPORT_EVIDENCE_MAX);
});

test("stored support requests are normalised and bad entries are dropped", () => {
  const raw = { id: "sup-9", at: new Date(T0).toISOString(), accountId: "acc_owner", username: "owner", displayName: "Owner", role: "owner", keyId: "H5T6", reason: "lost-key", evidence: "I lost my key on Monday", status: "resolved" };
  assert.deepEqual(normalizeSupportRequest(raw), { ...raw, role: "owner" });
  assert.equal(normalizeSupportRequest({ ...raw, reason: "weird" }).reason, "other");
  assert.equal(normalizeSupportRequest({ ...raw, status: "weird" }).status, "open");
  assert.equal(normalizeSupportRequest({ ...raw, role: "admin" }).role, "learner");
  assert.equal(normalizeSupportRequest({ ...raw, evidence: "   " }), null);
  assert.equal(normalizeSupportRequest({ ...raw, at: "bad" }), null);
  assert.equal(normalizeSupportRequest({ ...raw, id: "" }), null);
  assert.equal(normalizeSupportRequest(null), null);
  assert.match(formatLicenceDate(T0, "en-GB"), /2026/);
  assert.equal(formatLicenceDate("bad"), "—");
});

test("a key can be masked for display without losing its last four characters", () => {
  assert.equal(maskLicenceKey(KEY_A), "CCAI-••••-••••-••••-H5T6");
  assert.equal(maskLicenceKey(KEY_A.toLowerCase().replace(/-/g, " ")), "CCAI-••••-••••-••••-H5T6");
  assert.equal(maskLicenceKey("CCAI-2C8D-5F6G-8H9J-3K4M"), "CCAI-••••-••••-••••-3K4M");
  assert.equal(maskLicenceKey("not a key"), "CCAI-••••-••••-••••-••••");
  assert.equal(maskLicenceKey(""), "CCAI-••••-••••-••••-••••");
  assert.ok(!maskLicenceKey(KEY_A).includes("7K3M"));
});
