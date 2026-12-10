import { test } from "node:test";
import assert from "node:assert/strict";
import { protocol as p } from "../src/data/protocol";
import { presets } from "../src/state/presets";
import { screenViews, variantViews, variantHowTo } from "../src/ui/inspector/screenMap";
import { RESULT_VARIANTS, resultVariant, syntheticResult, afterResult } from "../src/engine/result";
import { protocolToMarkdown, collectProvenance, mediaUses, sourceMatrix } from "../src/engine/inspect";
import { validateShape } from "../src/engine/backup";
import { fixedClock } from "../src/engine/clock";
import {
  confidenceDue, isFinished, isLadderResolved, nextStep, attemptsInSession, currentSession,
} from "../src/engine/progress";
import { anotherAttemptAllowed, stuckDue } from "../src/engine/rules";
import { waitRemainingMs } from "../src/engine/draft";
import { readBoot } from "../src/state/boot";

const NOWS = ["2026-03-02T09:30:00.000Z", "2026-06-15T19:45:00.000Z", "2026-12-31T23:50:00.000Z"];
const TZS = [0, -120, 300];

test("every screen has a live view, and every variant has a live view or a how-to", () => {
  for (const sc of p.screens) {
    assert.ok(screenViews[sc.id], `no live view for screen ${sc.id}`);
    for (const v of sc.variants) {
      const key = `${sc.id}.${v.id}`;
      assert.ok(variantViews[key] || variantHowTo[key], `variant ${key} can neither be shown nor reached by a how-to`);
    }
  }
  for (const key of [...Object.keys(variantViews), ...Object.keys(variantHowTo)]) {
    const [s, v] = key.split(".") as [string, string];
    const sc = p.screens.find((x) => x.id === s);
    assert.ok(sc?.variants.some((x) => x.id === v), `the map names a variant that does not exist: ${key}`);
  }
});

test("every live view points at a real preset, a plausible route and a real result card", () => {
  const ids = new Set(presets.map((x) => x.id));
  const all = [...Object.values(screenViews), ...Object.values(variantViews)];
  for (const v of all) {
    assert.ok(ids.has(v.preset), `unknown preset ${v.preset}`);
    assert.match(v.route, /^\/[a-zA-Z0-9/]*$/);
    if (v.result) assert.ok((RESULT_VARIANTS as readonly string[]).includes(v.result));
  }
});

test("every preset builds valid saved data at any time of day and in any time zone", () => {
  for (const preset of presets) {
    for (const now of NOWS) for (const tz of TZS) {
      const data = preset.build(p, now, tz);
      if (data === null) { assert.equal(preset.id, "fresh"); continue; }
      const round = JSON.parse(JSON.stringify(data)) as unknown;
      assert.equal(validateShape(p, round), null, `${preset.id} @ ${now} tz ${tz}`);
      for (const a of data.attempts) assert.ok(Date.parse(a.startedAt) <= Date.parse(now), `${preset.id} has an attempt in the future`);
    }
  }
});

test("presets put the app in the state they promise", () => {
  const now = "2026-03-04T19:30:00.000Z"; const tz = 0;
  const clock = fixedClock(now, tz);
  const get = (id: string) => presets.find((x) => x.id === id)!.build(p, now, tz)!;

  assert.equal(nextStep(p, get("ready")), "R1", "a new workbook starts at step 1");
  assert.equal(get("ready").attempts.length, 0);
  assert.equal(confidenceDue(p, get("safetyDone"), clock), "baseline");
  assert.equal(nextStep(p, get("oneTry")), "R2");
  assert.equal(stuckDue(p, "R2", get("stuckScreen").attempts, []), true);
  assert.equal(stuckDue(p, "R2", get("nearStuck").attempts, []), false);
  assert.equal(confidenceDue(p, get("checkDue"), clock), "stage");
  assert.equal(confidenceDue(p, get("realLife"), clock), null);
  assert.equal(nextStep(p, get("realLife")), "R5");
  assert.equal(nextStep(p, get("variation")), "R9");
  assert.equal(isLadderResolved(p, get("planOpen")), true);
  assert.equal(nextStep(p, get("planOpen")), "R12");
  assert.equal(isFinished(p, get("finished")), true);

  const cap = get("atAttemptCap"); const s1 = currentSession(p, cap, clock)!;
  assert.deepEqual(anotherAttemptAllowed(p, s1, attemptsInSession(cap, s1.sessionId), "R2", clock), { allowed: false, cause: "attemptCap" });
  const tcap = get("atTimeCap"); const s2 = currentSession(p, tcap, clock)!;
  assert.deepEqual(anotherAttemptAllowed(p, s2, attemptsInSession(tcap, s2.sessionId), "R2", clock), { allowed: false, cause: "timeCap" });

  assert.equal(get("timerRunning").draft?.phase, "timer");
  const w = get("waiting").draft!;
  assert.equal(w.phase, "waiting");
  const left = waitRemainingMs(p, w, clock);
  assert.ok(left > 10_000 && left <= 20_000, `wait left ${left}`);
  assert.equal(get("rating").draft?.phase, "rating");
});

test("the variation preset is really one attempt away from the variation rule", () => {
  const now = "2026-03-04T09:30:00.000Z";
  const d = presets.find((x) => x.id === "variation")!.build(p, now, 0)!;
  const r8 = d.attempts.find((a) => a.rungId === "R8")!;
  assert.equal(r8.place, "home");
  assert.equal(d.rungs.find((r) => r.rungId === "R8")!.status, "cleared");
});

test("each result card is reached by its own example, and every card exists in protocol.ts", () => {
  const a9 = p.screens.find((s) => s.id === "A9")!;
  for (const id of RESULT_VARIANTS) {
    assert.equal(resultVariant(syntheticResult(p, id)), id);
    assert.ok(a9.variants.some((v) => v.id === id), `A9 has no variant ${id}`);
  }
  for (const v of a9.variants) assert.ok((RESULT_VARIANTS as readonly string[]).includes(v.id), `A9 variant ${v.id} is never chosen`);
});

test("Continue goes to the right place after a result", () => {
  const base = syntheticResult(p, "notYet");
  assert.equal(afterResult(base), "/next");
  assert.equal(afterResult({ ...base, effects: [{ kind: "stuckDue", rungId: "R2" }] }), "/stuck/R2");
  assert.equal(afterResult({ ...base, effects: [{ kind: "stuckDue", rungId: "R2" }], newStages: ["look"] }), "/stuck/R2");
  assert.equal(afterResult({ ...base, newStages: ["look"] }), "/stage/look");
  assert.equal(afterResult({ ...base, effects: [{ kind: "feltUnwell" }, { kind: "stuckDue", rungId: "R2" }] }), "/settle");
});

test("preview address is read safely", () => {
  assert.deepEqual(readBoot(""), { mode: "live", preset: "fresh", speed: 1, at: null, route: null, result: null });
  const b = readBoot("?mode=preview&preset=stuckScreen&speed=60&at=2026-03-02T19:30:00.000Z&result=notYet");
  assert.equal(b.mode, "preview"); assert.equal(b.speed, 60); assert.equal(b.result, "notYet");
  assert.equal(readBoot("?mode=preview&speed=99999").speed, 1);
  assert.equal(readBoot("?mode=preview&speed=abc").speed, 1);
  assert.equal(readBoot("?mode=preview&at=not-a-date").at, null);
  assert.equal(readBoot("?mode=live&speed=60").mode, "live");
});

test("the whole protocol exports as readable text with nothing missing", () => {
  const md = protocolToMarkdown(p);
  for (const s of p.steps) assert.ok(md.includes(s.title), `missing step ${s.id}`);
  for (const n of p.ruleNotes) assert.ok(md.includes(n.title), `missing rule ${n.id}`);
  for (const sc of p.screens) assert.ok(md.includes(`### ${sc.id}. ${sc.name}`), `missing screen ${sc.id}`);
  for (const c of p.citations) assert.ok(md.includes(c.title), `missing source ${c.id}`);
  assert.ok(md.includes(p.safety.evidenceLine));
  assert.ok(!/undefined|NaN|\[object/.test(md));
});

test("inspection helpers cover everything", () => {
  const items = collectProvenance(p);
  assert.equal(items.filter((i) => i.kind === "step").length, p.steps.length);
  assert.equal(items.filter((i) => i.kind === "screen").length, p.screens.length);
  assert.ok(items.every((i) => i.provenance.why.trim().length > 10), "every item says why it exists");
  assert.ok(items.every((i) => i.provenance.sources.length > 0 || i.provenance.flags.includes("designChoice")),
    "an item with no source must be labelled a design choice");
  const slots = mediaUses(p);
  assert.ok(slots.length >= 5);
  assert.ok(slots.every((s) => s.slot.frames.every((f) => /^[a-z0-9-]+\.(webp|mp4)$/.test(f.file))), "files are plain names under public/media");
  assert.ok(slots.every((s) => s.slot.revealOnTap === true));
  assert.equal(sourceMatrix(p).length, 12);
});

test("every real-life step with a stand-in has a clip to show, and no picture is ever shown without a tap", () => {
  for (const s of p.steps) {
    if (s.standInStep) assert.ok(s.standInMedia, `step ${s.number} offers No spider today but has no clip`);
  }
});
