import { test } from "node:test";
import assert from "node:assert/strict";
import { protocol as p } from "../src/data/protocol";
import { fixedClock, scaledClock } from "../src/engine/clock";
import { replay } from "../src/engine/scenarios";
import {
  startAttempt, tickAttempt, pauseAttempt, resumeAttempt, endDraftEarly, waitRemainingMs, openRating,
  buildAttempt, remainingMs, draftPlannedSeconds,
} from "../src/engine/draft";
import {
  newSavedData, recordAttempt, confidenceDue, addCheckpoint, backupNudgeVisible, backupNudgeDue, backupWorthMentioning, dismissBackupNudge, savePlan, isFinished,
  leaveStepOpen, chooseStartStep, nextStep, realLifeStep, markBackedUp, beginSession, currentSession,
} from "../src/engine/progress";
import { buildBoosterIcs, buildNextPracticeIcs, defaultBoosterDates, defaultBoosterVariations } from "../src/engine/booster";
import { fmt, formatDuration, clockText, addDays, localDay, dayLabel, slotsIn } from "../src/engine/format";
import type { SavedData } from "../src/data/protocol.types";

const start = (clock = fixedClock("2026-03-02T09:00:00.000Z")) => {
  let d = newSavedData(p, clock);
  d = startAttempt(p, d, { rungId: "R2", variant: "full", source: "screen", place: "home", helpersUsed: [], expectedFear: null }, clock);
  return { d, clock };
};

/* ---- the attempt timer ---- */

test("the timer is an absolute end time, so a locked phone loses nothing", () => {
  const { d, clock } = start();
  assert.equal(draftPlannedSeconds(p, d.draft!), 60);
  clock.advance(30_000);
  assert.equal(remainingMs(d.draft!, clock), 30_000);
  clock.advance(10 * 60_000); // phone slept for ten minutes
  const after = tickAttempt(p, d, clock);
  assert.equal(after.draft!.phase, "waiting");
  assert.equal(after.draft!.endState, "completed");
  assert.equal(after.draft!.endedAt, "2026-03-02T09:01:00.000Z"); // frozen at the real end, not "now"
});

test("pause and resume keep the remaining time", () => {
  const { d, clock } = start();
  clock.advance(20_000);
  const paused = pauseAttempt(d, clock);
  assert.equal(paused.draft!.phase, "paused");
  assert.equal(paused.draft!.pausedRemainingMs, 40_000);
  clock.advance(5 * 60_000); // paused for five minutes
  assert.equal(tickAttempt(p, paused, clock).draft!.phase, "paused");
  const resumed = resumeAttempt(paused, clock);
  assert.equal(remainingMs(resumed.draft!, clock), 40_000);
  assert.equal(resumed.draft!.pauseCount, 1);
});

test("the wait before rating counts from when the attempt ended", () => {
  const { d, clock } = start();
  clock.advance(60_000 + 5_000);
  const w = tickAttempt(p, d, clock);
  assert.equal(waitRemainingMs(p, w.draft!, clock), 15_000);
  clock.advance(20_000);
  assert.equal(waitRemainingMs(p, w.draft!, clock), 0);
  assert.equal(openRating(w).draft!.phase, "rating");
});

test("It left after 30 seconds is completed and goes to rating", () => {
  const { d, clock } = start();
  clock.advance(35_000);
  const r = endDraftEarly(p, d, { type: "itLeft" }, clock);
  assert.equal(r.next, "rating");
  assert.equal(r.data.draft!.endState, "itLeft30plus");
  assert.equal(r.data.draft!.actualSeconds, 35);
});

test("It left before 30 seconds is saved as stopped early", () => {
  const { d, clock } = start();
  clock.advance(12_000);
  const r = endDraftEarly(p, d, { type: "itLeft" }, clock);
  assert.equal(r.next, "save");
  assert.equal(r.data.draft!.endState, "stoppedEarly");
});

test("Stop saves at once, with the reason", () => {
  const { d, clock } = start();
  clock.advance(10_000);
  const r = endDraftEarly(p, d, { type: "stop", reason: "interrupted" }, clock);
  assert.equal(r.next, "save");
  assert.equal(r.stopReason, "interrupted");
  const built = buildAttempt(p, r.data, { peakFear: null, ratingSkipReason: null, stopReason: r.stopReason })!;
  assert.equal(built.endState, "stoppedEarly");
  assert.equal(built.actualSeconds, 10);
  const rec = recordAttempt(p, r.data, built, clock);
  assert.equal(rec.data.draft, null);
  assert.equal(rec.verdict.cleared, false);
});

test("a finished timer becomes an attempt with the rating the person gave", () => {
  const { d, clock } = start();
  clock.advance(61_000);
  const w = openRating(tickAttempt(p, d, clock));
  const built = buildAttempt(p, w, { peakFear: 3, ratingSkipReason: null, stopReason: null, note: "x".repeat(300) })!;
  assert.equal(built.peakFear, 3);
  assert.equal(built.note!.length, 140);
  const rec = recordAttempt(p, w, built, clock);
  assert.equal(rec.verdict.cleared, true);
  assert.equal(rec.data.sessions.length, 1);
  assert.equal(rec.data.sessions[0]!.attemptIds.length, 1);
});

/* ---- sessions ---- */

test("a session lives through 59 minutes of quiet and ends at 60", () => {
  const { d, clock } = start();
  clock.advance(59 * 60_000);
  assert.ok(currentSession(p, d, clock));
  clock.advance(2 * 60_000);
  assert.equal(currentSession(p, d, clock), null);
  const again = beginSession(p, d, clock);
  assert.equal(again.data.sessions.length, 2);
  assert.notEqual(again.sessionId, d.sessions[0]!.sessionId);
});

/* ---- confidence check-ins ---- */

const cp = { confLook: 3 as const, confRoom: 3 as const, confAvoided: 3 as const };
/** A baseline taken before any practice, as it always is in the real flow. */
const withBaseline = (d: SavedData): SavedData => ({
  ...d,
  checkpoints: [{ checkpointId: "c-base", kind: "baseline", takenAt: "2026-03-02T08:55:00.000Z", ...cp, stagesDone: 0 }],
});

test("the baseline is asked first and only once", () => {
  const clock = fixedClock("2026-03-02T09:00:00.000Z");
  let d = newSavedData(p, clock);
  assert.equal(confidenceDue(p, d, clock), "baseline");
  d = addCheckpoint(p, d, "baseline", cp, clock);
  assert.equal(confidenceDue(p, d, clock), null);
});

test("a stage check-in is due after a stage, but never in the middle of a session", () => {
  const r = replay(p, { startAt: "R1", attempts: ["R1", "R2", "R3", "R4"].map((rung, i) => ({
    rung: rung as "R1", at: `2026-03-02T09:${String(i * 5).padStart(2, "0")}:00.000Z`, peak: 2 as const })) });
  let d = withBaseline(r.data);
  r.clock.set("2026-03-02T09:30:00.000Z");
  assert.equal(confidenceDue(p, d, r.clock), null, "session is still open");
  r.clock.set("2026-03-04T09:00:00.000Z");
  assert.equal(confidenceDue(p, d, r.clock), "stage");
  d = addCheckpoint(p, d, "stage", cp, r.clock);
  assert.equal(confidenceDue(p, d, r.clock), null, "asked once for that stage");
});

test("one check-in covers several stages finished since the last one", () => {
  const rungs = ["R4", "R5", "R6", "R7"] as const;
  const r = replay(p, { startAt: "R4", attempts: rungs.map((rung, i) => ({
    rung, at: `2026-03-02T09:${String(i * 5).padStart(2, "0")}:00.000Z`, peak: 2 as const })) });
  let d = withBaseline(r.data);
  r.clock.set("2026-03-05T09:00:00.000Z");
  assert.equal(confidenceDue(p, d, r.clock), "stage");
  d = addCheckpoint(p, d, "stage", cp, r.clock);
  assert.equal(confidenceDue(p, d, r.clock), null);
});

/* ---- backup nudge, plan, finishing ---- */

test("the backup banner waits: several practice days, a week in, then at most once a month", () => {
  const clock = fixedClock("2026-03-02T09:00:00.000Z");
  assert.equal(backupNudgeVisible(newSavedData(p, clock)), false);
  // day one, even after a cleared step and a finished stage: quiet
  const day1 = replay(p, { attempts: [
    { rung: "R2", at: "2026-03-02T09:00:00.000Z", peak: 2 }, { rung: "R3", at: "2026-03-02T09:10:00.000Z", peak: 2 },
  ] });
  assert.equal(backupNudgeVisible(day1.data), false, "not on the first day");
  // three practice days but only three days in: still quiet
  const early = replay(p, { attempts: [
    { rung: "R2", at: "2026-03-02T09:00:00.000Z", peak: 6 }, { rung: "R2", at: "2026-03-03T09:00:00.000Z", peak: 6 },
    { rung: "R2", at: "2026-03-04T09:00:00.000Z", peak: 6 },
  ] });
  assert.equal(backupNudgeVisible(early.data), false, "not in the first week");
  // a third practice day a week after starting: it appears once
  const later = replay(p, { attempts: [
    { rung: "R2", at: "2026-03-02T09:00:00.000Z", peak: 6 }, { rung: "R2", at: "2026-03-05T09:00:00.000Z", peak: 6 },
    { rung: "R2", at: "2026-03-09T09:00:00.000Z", peak: 6 },
  ] });
  assert.equal(backupNudgeVisible(later.data), true);
  const after = fixedClock("2026-03-09T10:00:00.000Z");
  const backedUp = markBackedUp(later.data, after);
  assert.equal(backupNudgeVisible(backedUp), false);
  assert.equal(backupNudgeDue(p, backedUp, fixedClock("2026-03-30T10:00:00.000Z")), false, "not again within a month");
  assert.equal(backupNudgeDue(p, backedUp, fixedClock("2026-04-09T10:00:00.000Z")), true, "a month later it may come back");
});

function finished(): { d: SavedData; clock: ReturnType<typeof fixedClock> } {
  const clock = fixedClock("2026-03-02T09:00:00.000Z");
  let d = chooseStartStep(p, newSavedData(p, clock), "R1");
  for (const s of p.steps.filter((x) => x.kind === "practice")) d = leaveStepOpen(p, d, s.id as "R1");
  return { d, clock };
}

test("the booster plan opens when every practice step is resolved, and saving it finishes the ladder", () => {
  const { d, clock } = finished();
  assert.equal(nextStep(p, d), "R12");
  assert.equal(isFinished(p, d), false);
  const dates = defaultBoosterDates(p, "2026-03-02");
  assert.deepEqual(dates, ["2026-03-09", "2026-03-23", "2026-04-27"]);
  const saved = savePlan(p, d, dates, defaultBoosterVariations(p), clock);
  assert.equal(isFinished(p, saved), true);
  assert.equal(saved.rungs.find((r) => r.rungId === "R12")!.status, "cleared");
});

test("booster check-ins fall due one per passed date", () => {
  const { d, clock } = finished();
  let data = addCheckpoint(p, d, "baseline", cp, clock);
  data = addCheckpoint(p, data, "final", cp, clock);
  data = savePlan(p, data, ["2026-03-09", "2026-03-23", "2026-04-27"], defaultBoosterVariations(p), clock);
  clock.set("2026-03-08T09:00:00.000Z");
  assert.equal(confidenceDue(p, data, clock), null);
  clock.set("2026-03-10T09:00:00.000Z");
  assert.equal(confidenceDue(p, data, clock), "booster");
  data = addCheckpoint(p, data, "booster", cp, clock);
  assert.equal(confidenceDue(p, data, clock), null);
});

test("Spotted one! points at the right real-life step", () => {
  const clock = fixedClock("2026-03-02T09:00:00.000Z");
  const d = newSavedData(p, clock);
  assert.equal(realLifeStep(p, d), null, "no real-life step is open at the start");
  const r = replay(p, { startAt: "R4", attempts: [{ rung: "R4", at: "2026-03-02T09:00:00.000Z", peak: 2 }] });
  assert.equal(realLifeStep(p, r.data), "R5");
});

/* ---- calendar files ---- */

test("the booster calendar file is valid and holds three all-day events", () => {
  const { d, clock } = finished();
  const data = savePlan(p, d, ["2026-03-09", "2026-03-23", "2026-04-27"], defaultBoosterVariations(p), clock);
  const ics = buildBoosterIcs(p, data.plan, clock);
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 3);
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20260309"));
  assert.ok(ics.includes("DTEND;VALUE=DATE:20260310"));
  assert.ok(!/VALARM/.test(ics), "no alarms: the workbook sends no reminders");
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, `line too long: ${line}`);
});

test("the next-practice calendar file names the step and has no alarm", () => {
  const ics = buildNextPracticeIcs(p, "2026-03-04", 3, fixedClock("2026-03-02T09:00:00.000Z"));
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20260304"));
  assert.ok(ics.replace(/\r\n /g, "").includes("step 3"));
  assert.ok(!/VALARM/.test(ics));
});

/* ---- formatting and clocks ---- */

test("templates fill slots and pick singular or plural", () => {
  assert.equal(fmt("{n:day|days}", { n: 1 }), "1 day");
  assert.equal(fmt("{n:day|days}", { n: 3 }), "3 days");
  assert.equal(fmt("Step {n}", { n: 4 }), "Step 4");
  assert.equal(fmt("Step {n}"), "Step {n}", "a missing value stays visible");
  assert.deepEqual(slotsIn("{a} and {b:x|y} and {a}"), ["a", "b"]);
});

test("durations read naturally", () => {
  assert.equal(formatDuration(p.strings, 60), "60 seconds");
  assert.equal(formatDuration(p.strings, 90), "90 seconds");
  assert.equal(formatDuration(p.strings, 120), "2 minutes");
  assert.equal(formatDuration(p.strings, 300), "5 minutes");
  assert.equal(clockText(75), "01:15");
  assert.equal(clockText(0), "00:00");
  assert.equal(clockText(0.2), "00:01");
});

test("day maths works across month and year ends", () => {
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(addDays("2026-02-27", 2), "2026-03-01");
  assert.equal(localDay(new Date("2026-03-02T23:30:00.000Z"), -120), "2026-03-03");
  assert.equal(dayLabel("2026-12-07"), "7 Dec 2026");
});

test("the scaled clock runs faster than real time", async () => {
  const c = scaledClock({ speed: 60, start: new Date("2026-03-02T09:00:00.000Z") });
  const a = c.now().getTime();
  await new Promise((r) => setTimeout(r, 50));
  const b = c.now().getTime();
  assert.ok(b - a >= 2_000, `expected at least 2 s of pretend time, got ${(b - a) / 1000}`);
});

test("the stage card mentions a backup only after several practice days", async () => {
  const { backupWorthMentioning } = await import("../src/engine/progress");
  const one = replay(p, { attempts: [{ rung: "R2", at: "2026-03-02T09:00:00.000Z", peak: 2 }] });
  assert.equal(backupWorthMentioning(p, one.data, fixedClock("2026-03-02T10:00:00.000Z")), false);
  const three = replay(p, { attempts: [
    { rung: "R2", at: "2026-03-02T09:00:00.000Z", peak: 6 }, { rung: "R2", at: "2026-03-03T09:00:00.000Z", peak: 6 },
    { rung: "R2", at: "2026-03-04T09:00:00.000Z", peak: 2 },
  ] });
  const c = fixedClock("2026-03-04T10:00:00.000Z");
  assert.equal(backupWorthMentioning(p, three.data, c), true);
  assert.equal(backupWorthMentioning(p, markBackedUp(three.data, c), c), false);
});

/* ---- fixes from the outside reviews ---- */

test("'It left' at 29.5 seconds is not 30: it does not count as completed", () => {
  const clock = fixedClock("2026-03-02T09:00:00.000Z");
  let d = newSavedData(p, clock);
  d = startAttempt(p, d, { rungId: "R5", variant: "full", source: "real", place: "home", helpersUsed: [], expectedFear: null }, clock);
  clock.advance(29_500);
  const r = endDraftEarly(p, d, { type: "itLeft" }, clock);
  assert.equal(r.next, "save");
  assert.equal(r.data.draft?.endState, "stoppedEarly");
  clock.advance(500);
  const ok = endDraftEarly(p, startAttempt(p, newSavedData(p, fixedClock("2026-03-02T09:00:00.000Z")),
    { rungId: "R5", variant: "full", source: "real", place: "home", helpersUsed: [], expectedFear: null }, fixedClock("2026-03-02T09:00:00.000Z")),
    { type: "itLeft" }, fixedClock("2026-03-02T09:00:30.000Z"));
  assert.equal(ok.next, "rating", "a full 30 seconds does count");
});

test("a skipped rating does not clear across an interrupted stop", () => {
  const r = replay(p, { attempts: [
    { rung: "R2", at: "2026-03-02T09:00:00.000Z", peak: 6 },
    { rung: "R2", at: "2026-03-02T09:03:00.000Z", peak: null, endState: "stoppedEarly", stop: "interrupted", seconds: 5 },
    { rung: "R2", at: "2026-03-02T09:05:00.000Z", peak: null },
  ] });
  assert.equal(r.data.rungs.find((x) => x.rungId === "R2")?.status, "open");
  assert.equal(r.verdicts[r.verdicts.length - 1]?.reason, "ratingSkippedFirst");
});

test("step 9 reads each attempt in the clock offset it was made in (summer to winter time)", async () => {
  const { evaluateAttempt } = await import("../src/engine/rules");
  const { toAttempt } = await import("../src/engine/scenarios");
  // Step 8: 1 July, 10:30 UTC = 12:30 in summer time (UTC+2): afternoon.
  const r8 = { ...toAttempt(p, { rung: "R8", at: "2026-07-01T10:30:00.000Z", peak: 2 }, "s1", 0), cleared: true, tzOffsetMinutes: -120 };
  // Step 9: 10 December, 10:00 UTC = 11:00 in winter time (UTC+1): morning. Same place, same spider.
  const r9 = { ...toAttempt(p, { rung: "R9", at: "2026-12-10T10:00:00.000Z", peak: 2 }, "s2", 0), tzOffsetMinutes: -60 };
  const v = evaluateAttempt(p, [], r9, r8, -60);
  assert.equal(v.cleared, true, "afternoon then morning is a different time of day");
});

test("'Not now' keeps the backup banner away even when an older backup exists", () => {
  const clock = fixedClock("2026-03-02T09:00:00.000Z");
  let d = replay(p, { attempts: [
    { rung: "R2", at: "2026-03-02T09:00:00.000Z", peak: 6 }, { rung: "R2", at: "2026-03-03T09:00:00.000Z", peak: 6 },
    { rung: "R2", at: "2026-03-04T09:00:00.000Z", peak: 6 },
  ] }).data;
  d = markBackedUp(d, clock);                                         // backup on 2 March
  const later = fixedClock("2026-04-10T09:00:00.000Z");               // more than 30 days later
  assert.equal(backupNudgeDue(p, d, later), true);
  d = dismissBackupNudge(d, later);                                   // "Not now" on 10 April
  assert.equal(backupNudgeDue(p, d, fixedClock("2026-04-11T09:00:00.000Z")), false, "quiet the next day");
  assert.equal(backupWorthMentioning(p, d, fixedClock("2026-04-11T09:00:00.000Z")), false, "and not on a stage card either");
});

test("a step already left open does not bring the stuck screen back", () => {
  const six = Array.from({ length: 6 }, (_, i) => ({ rung: "R2" as const, at: `2026-03-0${i + 2}T09:00:00.000Z`, peak: 7 as const }));
  const r = replay(p, { attempts: [
    ...six.slice(0, 6).map((a, i) => (i === 5 ? { ...a, stuckChoiceAfter: "leaveOpen" as const } : a)),
    ...Array.from({ length: 6 }, (_, i) => ({ rung: "R2" as const, at: `2026-03-1${i}T09:00:00.000Z`, peak: 7 as const })),
  ] });
  assert.equal(r.data.rungs.find((x) => x.rungId === "R2")?.status, "leftOpen");
  assert.ok(r.verdicts.slice(6).every((v) => !v.effects.includes("stuckDue")), "no stuck screen for a step that is already left open");
});

test("step 9 takes the person's tick for what is different, and low ratings never bring the stuck screen", async () => {
  const { evaluateAttempt, stuckDue } = await import("../src/engine/rules");
  const { toAttempt } = await import("../src/engine/scenarios");
  const r8 = { ...toAttempt(p, { rung: "R8", at: "2026-03-02T09:00:00.000Z", peak: 2 }, "s1", 0), cleared: true };
  const same = toAttempt(p, { rung: "R9", at: "2026-03-02T09:30:00.000Z", peak: 2 }, "s1", 1);
  assert.equal(evaluateAttempt(p, [], same, r8, 0).cleared, false, "nothing ticked, nothing changed: not yet");
  for (const k of ["spider", "place", "timeOfDay"] as const) {
    assert.equal(evaluateAttempt(p, [], { ...same, variedBy: [k] }, r8, 0).cleared, true, `ticking ${k} is enough`);
  }
  // six low-rated step 9 attempts that did not clear: no stuck screen
  const lows = Array.from({ length: 6 }, (_, i) => ({ ...toAttempt(p, { rung: "R9", at: `2026-03-0${i + 2}T09:30:00.000Z`, peak: 2 }, "s", i), cleared: false }));
  assert.equal(stuckDue(p, "R9", lows, []), false);
  const highs = lows.map((a) => ({ ...a, peakFear: 7 as const }));
  assert.equal(stuckDue(p, "R9", highs, []), true, "high ratings still bring it");
});
