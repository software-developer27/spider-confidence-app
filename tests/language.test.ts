import { test } from "node:test";
import assert from "node:assert/strict";
import { protocol as p } from "../src/data/protocol";
import { checkLanguage, checkText, collectTexts, TONE_WORDS } from "../src/engine/language";

test("protocol.ts passes the language check", () => {
  const found = checkLanguage(p);
  assert.deepEqual(found.map((f) => `${f.rule} "${f.match}" at ${f.where}: ${f.text}`), []);
});

test("the checker catches what it should", () => {
  const sc = (t: string) => checkText(p, "x", t).map((f) => f.rule);
  assert.ok(sc("This is exposure therapy.").includes("avoidWord"));
  assert.ok(sc("Your phobia score").includes("avoidWord"));
  assert.ok(sc("Great job, keep your streak!").includes("tone"));
  assert.ok(sc("You did well \u{1F389}").includes("emoji"));
  assert.ok(sc("Most people improve by 80%").includes("percent"));
});

test("allowed phrases are allowed, but only as whole phrases", () => {
  assert.deepEqual(checkText(p, "x", "This is not therapy or medical advice."), []);
  assert.deepEqual(checkText(p, "x", "This has not been tested as a stand-alone tool."), []);
  assert.ok(checkText(p, "x", "This is a test.").length > 0);
});

test("words match on word boundaries, not inside other words", () => {
  assert.deepEqual(checkText(p, "x", "A contest of attestation and a protester."), []);
});

test("every screen text is collected, including variants and buttons", () => {
  const items = collectTexts(p);
  const where = new Set(items.map((i) => i.where));
  for (const sc of p.screens) {
    assert.ok(where.has(`screens.${sc.id}.title`), `missing title for ${sc.id}`);
    for (const b of sc.buttons) assert.ok(where.has(`screens.${sc.id}.buttons.${b.id}`));
    for (const v of sc.variants) assert.ok(where.has(`screens.${sc.id}.variants.${v.id}.title`));
  }
});

test("tone list has no word that the protocol needs", () => {
  const all = collectTexts(p).map((i) => i.text.toLowerCase()).join(" \n ");
  for (const w of TONE_WORDS) assert.ok(!new RegExp(`(?<![a-z])${w}(?![a-z])`).test(all), `"${w}" appears in the protocol`);
});

test("every distance also gives feet or inches in brackets, for readers in the US", () => {
  const metric = /\b(\d+)\s?(m|cm|metres?|centimetres?)\b(?!\s\((\d+(\.\d+)?)\s?(ft|feet|in|inch|inches)\))/g;
  const misses: string[] = [];
  for (const it of collectTexts(p)) {
    if (it.scope !== "visible") continue;
    for (const m of it.text.matchAll(metric)) misses.push(`${it.where}: "${m[0]}" in "${it.text}"`);
  }
  assert.deepEqual(misses, []);
});

test("each real-life version's label starts with its own distance, in both units", async () => {
  const { distanceText } = await import("../src/engine/format");
  for (const s of p.steps) for (const v of [s.full, s.easier]) {
    if (!v || v.distanceCm === null) continue;
    assert.ok(v.label.startsWith(distanceText(v.distanceCm)), `${s.id}: "${v.label}" should start with "${distanceText(v.distanceCm)}"`);
  }
});
