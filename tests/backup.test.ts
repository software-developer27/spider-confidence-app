import { test } from "node:test";
import assert from "node:assert/strict";
import { protocol as p } from "../src/data/protocol";
import { fixedClock } from "../src/engine/clock";
import { replay } from "../src/engine/scenarios";
import { exportBackup, parseBackup, mergeData, validateShape, backupFileName } from "../src/engine/backup";
import { newSavedData } from "../src/engine/progress";
import type { SavedData } from "../src/data/protocol.types";

const clock = fixedClock("2026-03-10T10:00:00.000Z");

function sample(): SavedData {
  return replay(p, {
    startAt: "R4",
    attempts: [
      { rung: "R4", at: "2026-03-02T09:00:00.000Z", peak: 2 },
      { rung: "R5", at: "2026-03-02T09:05:00.000Z", peak: 3 },
      { rung: "R6", at: "2026-03-02T09:10:00.000Z", peak: 6 },
    ],
  }).data;
}

test("export then import gives the same data", () => {
  const data = sample();
  const text = exportBackup(p, data, clock);
  const res = parseBackup(p, text);
  assert.ok(res.ok, res.ok ? "" : res.error);
  if (res.ok) assert.deepEqual(res.data, { ...data, draft: null });
});

test("the backup starts with the four header fields", () => {
  const keys = Object.keys(JSON.parse(exportBackup(p, sample(), clock)) as object);
  assert.deepEqual(keys.slice(0, 4), ["app", "blueprint", "schemaVersion", "exportedAt"]);
});

test("an attempt in progress is never exported", () => {
  const data = { ...sample(), draft: {
    sessionId: "s", rungId: "R2", variant: "full", source: "screen", place: "home", helpersUsed: [], expectedFear: null,
    phase: "timer", startedAt: "2026-03-10T09:00:00.000Z", timerEndsAt: "2026-03-10T09:01:00.000Z",
    pausedRemainingMs: null, pauseCount: 0, endedAt: null, endState: null, actualSeconds: null,
  } } as SavedData;
  assert.equal((JSON.parse(exportBackup(p, data, clock)) as { draft: unknown }).draft, null);
});

test("bad files give a plain sentence, never a stack trace", () => {
  const bad: Array<[string, string]> = [
    ["not json", "{oops"],
    ["json but a list", "[1,2,3]"],
    ["wrong blueprint", JSON.stringify({ ...JSON.parse(exportBackup(p, sample(), clock)), blueprint: "B" })],
    ["newer schema", JSON.stringify({ ...JSON.parse(exportBackup(p, sample(), clock)), schemaVersion: p.schemaVersion + 5 })],
    ["missing rungs", JSON.stringify({ ...JSON.parse(exportBackup(p, sample(), clock)), rungs: [] })],
    ["broken attempt", JSON.stringify({ ...JSON.parse(exportBackup(p, sample(), clock)), attempts: [{ attemptId: 1 }] })],
  ];
  for (const [name, text] of bad) {
    const res = parseBackup(p, text);
    assert.equal(res.ok, false, name);
    if (!res.ok) {
      assert.match(res.error, /^[A-Z].*\.$/, `${name}: should be a full sentence, got "${res.error}"`);
      assert.ok(!/undefined|TypeError|SyntaxError|\bat [\w$]+\.[\w$]+|[{}\[\]]/.test(res.error), `${name}: leaks internals: ${res.error}`);
    }
  }
});

test("newer-schema message says what to do", () => {
  const res = parseBackup(p, JSON.stringify({ ...JSON.parse(exportBackup(p, sample(), clock)), schemaVersion: 99 }));
  assert.ok(!res.ok && /newer version/.test(res.error));
});

test("a hand-edited rating outside 0 to 10 is refused", () => {
  const raw = JSON.parse(exportBackup(p, sample(), clock)) as { attempts: Array<{ peakFear: number | null }> };
  raw.attempts[0]!.peakFear = 42;
  assert.ok(validateShape(p, raw) !== null);
});

test("merge keeps the furthest status, the union of attempts and the earliest clear date", () => {
  const mine = sample();                           // R4, R5 cleared; R6 open
  const theirs = replay(p, {
    startAt: "R4",
    attempts: [
      { rung: "R4", at: "2026-03-01T09:00:00.000Z", peak: 1 },          // earlier clear of R4, different id
      { rung: "R5", at: "2026-03-01T09:05:00.000Z", peak: 2 },
      { rung: "R6", at: "2026-03-01T09:10:00.000Z", peak: 2 },          // R6 cleared there
    ],
  }).data;
  const merged = mergeData(p, mine, theirs);
  const status = (id: string) => merged.rungs.find((r) => r.rungId === id)?.status;
  assert.equal(status("R4"), "cleared");
  assert.equal(status("R6"), "cleared");
  assert.equal(status("R7"), "open");
  assert.equal(merged.attempts.length, mine.attempts.length + theirs.attempts.length);
  const r4 = merged.rungs.find((r) => r.rungId === "R4")!;
  assert.equal(r4.attemptCount, 2);
  assert.equal(Date.parse(r4.clearedAt!) <= Date.parse(mine.rungs.find((r) => r.rungId === "R4")!.clearedAt!), true);
  // attempts stay in time order
  const times = merged.attempts.map((a) => Date.parse(a.startedAt));
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
});

test("merging the same data twice changes nothing", () => {
  const d = sample();
  const merged = mergeData(p, d, d);
  assert.equal(merged.attempts.length, d.attempts.length);
  assert.deepEqual(merged.rungs.map((r) => r.status), d.rungs.map((r) => r.status));
});

test("merging into fresh data brings everything over", () => {
  const fresh = newSavedData(p, clock);
  const merged = mergeData(p, fresh, sample());
  assert.equal(merged.attempts.length, 3);
  assert.equal(merged.rungs.find((r) => r.rungId === "R5")?.status, "cleared");
});

test("backup file name is dated in the person's own day", () => {
  assert.equal(backupFileName(fixedClock("2026-03-10T23:30:00.000Z", -120), -120), "spider-workbook-backup-2026-03-11.json");
  assert.equal(backupFileName(fixedClock("2026-03-10T23:30:00.000Z", 0), 0), "spider-workbook-backup-2026-03-10.json");
});

/* An attempt in progress: the device's own storage keeps it across a reload, an imported file never does. */
const liveDraft = {
  sessionId: "s", rungId: "R2", variant: "full", source: "screen", place: "home", helpersUsed: ["lookAway"], expectedFear: 4,
  phase: "timer", startedAt: "2026-03-10T09:00:00.000Z", timerEndsAt: "2026-03-10T09:01:00.000Z",
  pausedRemainingMs: null, pauseCount: 1, endedAt: null, endState: null, actualSeconds: null,
};
const withDraft = (draft: unknown): string => JSON.stringify({ ...sample(), draft });

test("the device's own storage keeps an attempt in progress across a reload", () => {
  const res = parseBackup(p, withDraft(liveDraft), { keepDraft: true });
  assert.ok(res.ok);
  if (res.ok) assert.deepEqual(res.data.draft, liveDraft);
});

test("an imported file never brings an attempt in progress with it", () => {
  const res = parseBackup(p, withDraft(liveDraft));
  assert.ok(res.ok);
  if (res.ok) assert.equal(res.data.draft, null);
});

test("a damaged attempt in progress is dropped, not repaired, and the rest still loads", () => {
  const bad: unknown[] = [
    { ...liveDraft, rungId: "R99" },
    { ...liveDraft, phase: "running" },
    { ...liveDraft, timerEndsAt: null },
    { ...liveDraft, phase: "paused", pausedRemainingMs: null },
    { ...liveDraft, phase: "waiting", endedAt: null },
    { ...liveDraft, startedAt: "yesterday" },
    { ...liveDraft, expectedFear: 11 },
    "not an object",
  ];
  for (const d of bad) {
    const res = parseBackup(p, withDraft(d), { keepDraft: true });
    assert.ok(res.ok, JSON.stringify(d));
    if (res.ok) { assert.equal(res.data.draft, null, JSON.stringify(d)); assert.equal(res.data.attempts.length, 3); }
  }
});

test("a waiting attempt keeps its frozen end details", () => {
  const waiting = { ...liveDraft, phase: "waiting", timerEndsAt: null, endedAt: "2026-03-10T09:01:00.000Z", endState: "completed", actualSeconds: 60 };
  const res = parseBackup(p, withDraft(waiting), { keepDraft: true });
  assert.ok(res.ok);
  if (res.ok) assert.deepEqual(res.data.draft, waiting);
});

/* ---- damaged files found by the outside reviews: each is refused with a sentence, never accepted ---- */

function edited(change: (f: any) => void): string {
  const f = JSON.parse(exportBackup(p, sample(), clock));
  change(f);
  return JSON.stringify(f);
}

test("a damaged file is refused instead of crashing a screen later", () => {
  const cases: Array<[string, (f: any) => void]> = [
    ["cleared date that is not a date", (f) => { f.rungs[3].clearedAt = "not-a-date"; }],
    ["last backup that is not a date", (f) => { f.settings.lastBackupAt = "whenever"; }],
    ["helpers that are not a list", (f) => { f.attempts[0].helpersUsed = {}; }],
    ["cleared flag that is not true or false", (f) => { f.attempts[0].cleared = "false"; }],
    ["a stuck choice with no date", (f) => { f.stuckEvents = [{ rungId: "R2" }]; }],
    ["a booster date that is not a day", (f) => { f.plan.boosterDates = ["soon"]; }],
    ["a cleared step with no clearing attempt", (f) => { for (const a of f.attempts) if (a.rungId === "R5") a.cleared = false; }],
    ["an unknown stop reason", (f) => { f.attempts[0].stopReason = "bored"; }],
  ];
  for (const [what, change] of cases) {
    const res = parseBackup(p, edited(change));
    assert.equal(res.ok, false, `${what} was accepted`);
    if (!res.ok) assert.match(res.error, /\.$/, "the refusal is a plain sentence");
  }
});

test("a file with a step wrongly left locked is opened up again, so there is no dead end", () => {
  const res = parseBackup(p, edited((f) => { f.rungs[5].status = "locked"; }));
  assert.ok(res.ok);
  if (res.ok) assert.equal(res.data.rungs[5]?.status, "open", "step 6 opens again because step 5 is cleared");
});
