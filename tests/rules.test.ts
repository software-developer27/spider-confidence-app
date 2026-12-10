import { test } from "node:test";
import assert from "node:assert/strict";
import { protocol as p } from "../src/data/protocol";
import { scenarios, runScenario } from "../src/engine/scenarios";
import { timeBand, countsTowardLimits, countsTowardStuck, isCompleted } from "../src/engine/rules";

for (const sc of scenarios) {
  test(`scenario ${sc.id}: ${sc.title}`, () => {
    const r = runScenario(p, sc);
    const bad = r.rows.filter((x) => !x.ok).map((x) => `${x.label}: expected ${x.expected}, got ${x.actual}`);
    assert.deepEqual(bad, [], bad.join("\n"));
    assert.ok(r.rows.length > 0 || sc.attempts.length === 0, "a scenario should check something");
  });
}

test("every rule id in the protocol has at least one scenario", () => {
  const covered = new Set(scenarios.map((s) => s.ruleId));
  for (const note of p.ruleNotes) {
    if (note.id === "confidenceTiming" || note.id === "booster") continue; // covered by confidence.test.ts
    assert.ok(covered.has(note.id), `rule "${note.id}" has no scenario`);
  }
});

test("scenario ids are unique", () => {
  const ids = scenarios.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("time bands cover the whole day with no gaps", () => {
  for (let h = 0; h < 24; h++) {
    for (const m of [0, 30, 59]) {
      const iso = `2026-03-02T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00.000Z`;
      assert.ok(timeBand(p, iso, 0), `no band at ${h}:${m}`);
    }
  }
  assert.equal(timeBand(p, "2026-03-02T04:59:00.000Z", 0), "night");
  assert.equal(timeBand(p, "2026-03-02T05:00:00.000Z", 0), "morning");
  assert.equal(timeBand(p, "2026-03-02T11:59:00.000Z", 0), "morning");
  assert.equal(timeBand(p, "2026-03-02T12:00:00.000Z", 0), "afternoon");
  assert.equal(timeBand(p, "2026-03-02T18:00:00.000Z", 0), "evening");
  assert.equal(timeBand(p, "2026-03-02T22:00:00.000Z", 0), "night");
});

test("time band follows the person's own time zone", () => {
  // 21:00 UTC is 23:00 at UTC+2 (offset -120)
  assert.equal(timeBand(p, "2026-03-02T21:00:00.000Z", -120), "night");
  assert.equal(timeBand(p, "2026-03-02T21:00:00.000Z", 0), "evening");
  // 01:00 UTC is 20:00 the evening before at UTC-5 (offset 300)
  assert.equal(timeBand(p, "2026-03-02T01:00:00.000Z", 300), "evening");
});

test("counting helpers", () => {
  assert.equal(countsTowardLimits({ endState: "stoppedEarly", stopReason: "interrupted" }), false);
  assert.equal(countsTowardLimits({ endState: "stoppedEarly", stopReason: "feltUnwell" }), false);
  assert.equal(countsTowardLimits({ endState: "stoppedEarly", stopReason: "tooHard" }), true);
  assert.equal(countsTowardStuck({ endState: "completed", stopReason: null, variant: "easier", source: "screen" }), false);
  assert.equal(countsTowardStuck({ endState: "completed", stopReason: null, variant: "full", source: "standIn" }), false);
  assert.equal(countsTowardStuck({ endState: "completed", stopReason: null, variant: "full", source: "real" }), true);
  assert.equal(isCompleted(p, { endState: "itLeft30plus", actualSeconds: 29 }), false);
  assert.equal(isCompleted(p, { endState: "itLeft30plus", actualSeconds: 30 }), true);
  assert.equal(isCompleted(p, { endState: "stoppedEarly", actualSeconds: 100 }), false);
});

test("the scenario runner can fail: a wrong expectation is reported", () => {
  const wrong = runScenario(p, {
    id: "wrong", ruleId: "clear", title: "x", why: "x",
    attempts: [{ rung: "R2", at: "2026-03-02T09:00:00.000Z", peak: 9, expect: { cleared: true, reason: "ratedLowEnough" } }],
  });
  assert.equal(wrong.passed, false);
  assert.ok(wrong.rows.some((r) => !r.ok));
});
