import { test } from "node:test";
import assert from "node:assert/strict";
import { protocol as p } from "../src/data/protocol";
import { fixedClock } from "../src/engine/clock";
import { replay } from "../src/engine/scenarios";
import { buildSummary, summaryToText } from "../src/engine/summary";
import { addCheckpoint, newSavedData } from "../src/engine/progress";
import { checkText } from "../src/engine/language";

const clock = fixedClock("2026-03-10T10:00:00.000Z");

function story() {
  const r = replay(p, {
    startAt: "R2",
    attempts: [
      { rung: "R2", at: "2026-03-02T09:00:00.000Z", peak: 6 },
      { rung: "R2", at: "2026-03-02T09:05:00.000Z", peak: 3 },
      { rung: "R3", at: "2026-03-04T09:00:00.000Z", peak: null },
      { rung: "R3", at: "2026-03-04T09:05:00.000Z", peak: 2, note: "Better with the door open" },
      { rung: "R4", at: "2026-03-04T09:10:00.000Z", peak: null, endState: "stoppedEarly", seconds: 15 },
    ],
  });
  return r.data;
}

test("an empty workbook gives an honest, short summary", () => {
  const s = buildSummary(p, newSavedData(p, clock), clock);
  assert.equal(s.practice.attempts, 0);
  assert.deepEqual(s.sentences, []);
  assert.equal(s.perStep.length, 0);
  const text = summaryToText(p, s, { includeNotes: true, tz: 0 });
  assert.match(text, /Nothing is open right now|Step \d/);
  assert.ok(text.includes(p.summary.footer));
});

test("numbers add up", () => {
  const d = story();
  const s = buildSummary(p, d, clock);
  assert.equal(s.practice.attempts, 5);
  assert.equal(s.practice.days, 2);
  assert.equal(s.practice.skippedRatings, 1);
  assert.equal(s.practice.stoppedEarly, 1);
  assert.equal(s.practice.screenAttempts, 5);
  const r2 = s.perStep.find((x) => x.stepId === "R2")!;
  assert.equal(r2.attempts, 2);
  assert.equal(r2.lowestPeak, 3);
  assert.equal(r2.highestPeak, 6);
  assert.equal(r2.averagePeak, 4.5);
  assert.equal(s.counts.cleared + s.counts.leftOpen + s.counts.ahead, s.counts.of);
});

test("sentences are neutral facts: no percentages, no scores, no judging words", () => {
  const s = buildSummary(p, story(), clock);
  assert.ok(s.sentences.length >= 4);
  for (const line of s.sentences) {
    assert.deepEqual(checkText(p, "summary", line), [], line);
    assert.ok(!/\{[a-z0-9]+/i.test(line), `unfilled slot in: ${line}`);
  }
});

test("singular and plural are right", () => {
  const one = replay(p, { attempts: [{ rung: "R2", at: "2026-03-02T09:00:00.000Z", peak: 2 }] }).data;
  const s = buildSummary(p, one, clock);
  assert.match(s.sentences[0]!, /1 attempt on 1 day/);
});

test("notes appear only when asked for", () => {
  const s = buildSummary(p, story(), clock);
  assert.equal(s.notes.length, 1);
  assert.ok(summaryToText(p, s, { includeNotes: true, tz: 0 }).includes("Better with the door open"));
  assert.ok(!summaryToText(p, s, { includeNotes: false, tz: 0 }).includes("Better with the door open"));
});

test("the full text passes the language check and ends with the footer", () => {
  let d = story();
  d = addCheckpoint(p, d, "baseline", { confLook: 3, confRoom: 2, confAvoided: null }, fixedClock("2026-03-02T08:55:00.000Z"));
  d = addCheckpoint(p, d, "stage", { confLook: 6, confRoom: 5, confAvoided: 4 }, fixedClock("2026-03-09T08:55:00.000Z"));
  const s = buildSummary(p, d, clock);
  const text = summaryToText(p, s, { includeNotes: true, tz: 0 });
  assert.deepEqual(checkText(p, "summary-text", text), []);
  assert.ok(text.trim().endsWith(p.summary.footer));
  assert.ok(s.sentences.some((x) => x.includes("no answer")), "a skipped confidence answer is stated, not hidden");
});

test("the summary is computed, not stored: the same data gives the same summary", () => {
  const d = story();
  assert.deepEqual(buildSummary(p, d, clock), buildSummary(p, d, clock));
});
