// Pure checks for the custom accent contrast helpers and search-safe highlighting
// guards added with the layout/search fixes.
import test from "node:test";
import assert from "node:assert/strict";
import { accentContrast, contrastRatio, readableAccent } from "../js/util.js";

test("contrastRatio matches WCAG reference values and is symmetric", () => {
  assert.ok(Math.abs(contrastRatio("#ffffff", "#000000") - 21) < 0.01);
  assert.ok(Math.abs(contrastRatio("#ffffff", "#ffffff") - 1) < 0.001);
  assert.ok(Math.abs(contrastRatio("#6c5cf6", "#ffffff") - contrastRatio("#ffffff", "#6c5cf6")) < 0.001);
  assert.ok(contrastRatio("#777777", "#ffffff") > 4.4 && contrastRatio("#777777", "#ffffff") < 4.6);
  assert.equal(contrastRatio("nope", "#ffffff"), 0);
});

test("accentContrast picks the higher-contrast ink and reports both backgrounds", () => {
  const light = accentContrast("#ffee00");
  assert.equal(light.hex, "#ffee00");
  assert.equal(light.ink, "#14121f");
  assert.equal(light.inkName, "dark");
  assert.ok(light.inkRatio >= light.onWhite);
  assert.ok(light.onDark > light.onWhite);

  const deep = accentContrast("#2b1c9c");
  assert.equal(deep.ink, "#ffffff");
  assert.ok(deep.onWhite > deep.onDark);
  assert.ok(deep.inkRatio >= 4.5 && deep.ok);
  assert.equal(deep.warn, false);

  assert.equal(accentContrast("bad"), null);
  assert.equal(accentContrast("#zzzzzz"), null);
  for (const hex of ["#6c5cf6", "#00a3ff", "#ff5c8a", "#777777", "#ffee00", "#0a5f3c"]) {
    const info = accentContrast(hex);
    assert.ok(info.inkRatio >= 1 && info.inkRatio <= 21);
    assert.ok(["white", "dark"].includes(info.inkName));
    assert.equal(info.warn, info.inkRatio < 3);
    assert.equal(info.ok, info.inkRatio >= 4.5);
  }
});

test("readableAccent keeps readable colours and adjusts low-contrast ones per theme", () => {
  const good = readableAccent("#6c5cf6", "light");
  assert.equal(good.adjusted, false);
  assert.equal(good.effective, "#6c5cf6");
  assert.ok(good.ratio >= 4.5);

  const pale = readableAccent("#ffee00", "light");
  assert.equal(pale.adjusted, true);
  assert.notEqual(pale.effective, "#ffee00");
  assert.ok(pale.ratio >= 4.5);
  assert.ok(contrastRatio(pale.effective, "#ffffff") >= 4.5, "adjusted light colour passes on white");
  // It must be darker than the original on a light background.
  assert.ok(contrastRatio(pale.effective, "#000000") < contrastRatio("#ffee00", "#000000"));

  const paleDark = readableAccent("#ffee00", "dark");
  assert.equal(paleDark.adjusted, false, "bright yellow already passes on the dark surface");
  assert.equal(paleDark.effective, "#ffee00");

  const navy = readableAccent("#101a3d", "dark");
  assert.equal(navy.adjusted, true);
  assert.ok(navy.ratio >= 4.5);
  assert.ok(contrastRatio(navy.effective, "#12101c") >= 4.5, "adjusted dark colour passes on the dark surface");
  assert.ok(navy.effective !== "#101a3d");

  // Effective colours stay valid 6-digit hex and keep the original as base.
  assert.match(pale.effective, /^#[0-9a-f]{6}$/);
  assert.equal(pale.base, "#ffee00");
  assert.equal(readableAccent("nope", "light"), null);
});
