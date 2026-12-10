import { test } from "node:test";
import assert from "node:assert/strict";
import { protocol as p } from "../src/data/protocol";
import { fixedClock } from "../src/engine/clock";
import { acceptSafety, newSavedData, setShareCounts } from "../src/engine/progress";
import { COUNT_SIGNAL, countsOn, milestonesReached } from "../src/engine/counts";
import { parseBackup } from "../src/engine/backup";
import type { Attempt, SavedData } from "../src/data/protocol.types";

const clock = fixedClock("2026-03-02T09:00:00.000Z");
const fresh = () => newSavedData(p, clock);
const fakeAttempt = (n: number) => ({ id: `a${n}` }) as unknown as Attempt;
const withStatus = (d: SavedData, ids: string[], status: "cleared" | "leftOpen"): SavedData =>
  ({ ...d, rungs: d.rungs.map((r) => (ids.includes(r.rungId) ? { ...r, status } : r)) });
const practiceIds = p.steps.filter((s) => s.kind === "practice").map((s) => s.id as string);

test("accepting the first screen sends 'started'", () => {
  const d = fresh();
  assert.deepEqual(milestonesReached(p, d, acceptSafety(d, clock)), ["started"]);
});

test("the first saved practice and a newly cleared step are counted, once", () => {
  const d = fresh();
  const after = withStatus({ ...d, attempts: [fakeAttempt(1)] }, ["R3"], "cleared");
  assert.deepEqual(milestonesReached(p, d, after), ["first-practice", "step-3-cleared"]);
  const again = { ...after, attempts: [fakeAttempt(1), fakeAttempt(2)] };
  assert.deepEqual(milestonesReached(p, after, again), [], "a second attempt on a cleared step sends nothing");
});

test("an imported backup with several attempts sends nothing", () => {
  const d = fresh();
  const merged = withStatus({ ...d, attempts: [fakeAttempt(1), fakeAttempt(2)] }, ["R1", "R2"], "cleared");
  assert.deepEqual(milestonesReached(p, d, merged), []);
});

test("finishing the ladder and making the plan are counted", () => {
  const d = withStatus(fresh(), practiceIds.slice(0, -1), "cleared");
  const done = withStatus({ ...d, attempts: [fakeAttempt(1)] }, practiceIds.slice(-1), "leftOpen");
  assert.ok(milestonesReached(p, d, done).includes("ladder-done"));
  const planned = { ...done, plan: { ...done.plan, boosterDates: ["2026-04-01"] } };
  assert.deepEqual(milestonesReached(p, done, planned), ["plan-made"]);
});

test("only plain milestone words are allowed: nothing with data in it", () => {
  for (const ok of ["started", "first-practice", "step-1-cleared", "step-11-cleared", "ladder-done", "plan-made"]) assert.ok(COUNT_SIGNAL.test(ok), ok);
  for (const bad of ["step-3-cleared&fear=7", "rating-4", "step-3-cleared ", "note", ""]) assert.ok(!COUNT_SIGNAL.test(bad), bad);
  for (const s of p.steps.filter((x) => x.kind === "practice")) assert.ok(COUNT_SIGNAL.test(`step-${s.number}-cleared`));
});

test("counts are on by default, can be turned off, and a backup keeps the choice", () => {
  const d = fresh();
  assert.equal(countsOn(d), true);
  const off = setShareCounts(d, false);
  assert.equal(countsOn(off), false);
  const file = JSON.stringify({ ...off, exportedAt: "2026-03-02T10:00:00.000Z" });
  const back = parseBackup(p, file);
  assert.ok(back.ok, back.ok ? "" : back.error);
  if (back.ok) assert.equal(countsOn(back.data), false);
});
