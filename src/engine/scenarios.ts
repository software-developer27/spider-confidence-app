// src/engine/scenarios.ts
// Rule scenarios: small stories, written as data, replayed through the real engine.
// They do two jobs. The test suite fails if any story ends differently than written, and the
// Protocol Inspector's Rules tab shows the same stories with a live pass mark, so an examiner can
// check every rule without doing any exercise. They also build the Preview presets.
import type {
  Attempt, AttemptSource, ClearedBy, EndState, Place, PracticeRungId, ProtocolDefinition, Rating,
  RatingSkipReason, RuleId, RungId, RungStatus, SavedData, StopReason, Variant,
} from "../data/protocol.types";
import { fixedClock, type FixedClock } from "./clock";
import { anotherAttemptAllowed, type ClearReason } from "./rules";
import { getStep, plannedSecondsFor } from "./lookup";
import {
  beginSession, chooseStartStep, currentSession, newSavedData, recordAttempt, recordStuckChoice,
  attemptsInSession, type Effect,
} from "./progress";

export interface ScenarioAttempt {
  rung: PracticeRungId;
  at: string;                         // ISO moment the attempt started (UTC)
  peak: Rating | null;
  variant?: Variant;
  source?: AttemptSource;
  endState?: EndState;
  seconds?: number;                   // actual seconds; default is the planned length (10 if stopped early)
  skip?: RatingSkipReason;            // default "tooHardToRate" when peak is null on a completed attempt
  stop?: StopReason;
  place?: Place;
  differentSpider?: boolean;
  note?: string;
  stuckChoiceAfter?: "easier" | "changeOne" | "leaveOpen";
  expect?: { cleared: boolean; reason: ClearReason };
  effects?: Array<Effect["kind"]>;    // all of these must appear
  noEffects?: Array<Effect["kind"]>;  // none of these may appear
}

export interface ScenarioExpectation {
  status?: Partial<Record<RungId, RungStatus>>;
  clearedBy?: Partial<Record<RungId, ClearedBy>>;
  sessions?: number;
  /** Is another attempt on this step allowed right after the last one (or at `at`)? */
  another?: { rung: PracticeRungId; result: "allowed" | "attemptCap" | "timeCap"; at?: string };
}

export interface Scenario {
  id: string;
  ruleId: RuleId;
  title: string;                      // plain sentence: what the person does
  why: string;                        // plain sentence: what the rule makes of it
  startAt?: PracticeRungId;           // default: the protocol's default start step
  tz?: number;                        // minutes behind UTC, like getTimezoneOffset
  attempts: ScenarioAttempt[];
  after?: ScenarioExpectation;
}

/* ------------------------------------------------------------------ */
/* Replaying                                                           */
/* ------------------------------------------------------------------ */

export interface CheckRow { label: string; expected: string; actual: string; ok: boolean }
export interface ReplayResult {
  data: SavedData;
  clock: FixedClock;
  rows: CheckRow[];
  verdicts: Array<{ cleared: boolean; reason: ClearReason; effects: Array<Effect["kind"]> }>;
}

export function toAttempt(p: ProtocolDefinition, a: ScenarioAttempt, sessionId: string, n: number): Omit<Attempt, "cleared"> {
  const step = getStep(p, a.rung);
  const variant: Variant = a.variant ?? "full";
  const source: AttemptSource = a.source ?? (step.track === "real" ? "real" : "screen");
  const endState: EndState = a.endState ?? "completed";
  const planned = plannedSecondsFor(p, a.rung, variant, source);
  const actual = a.seconds ?? (endState === "stoppedEarly" ? 10 : planned);
  const stopped = endState === "stoppedEarly";
  const base: Omit<Attempt, "cleared"> = {
    attemptId: `a-${Date.parse(a.at)}-${a.rung}-${n}`,
    sessionId,
    rungId: a.rung,
    variant, source,
    startedAt: a.at,
    plannedSeconds: planned,
    actualSeconds: actual,
    pauseCount: 0,
    endState,
    stopReason: stopped ? (a.stop ?? "tooHard") : null,
    peakFear: a.peak,
    ratingSkipReason: a.peak === null && !stopped ? (a.skip ?? "tooHardToRate") : null,
    helpersUsed: [],
    place: a.place ?? "home",
    expectedFear: null,
    ...(a.differentSpider ? { differentSpider: true } : {}),
  };
  return a.note ? { ...base, note: a.note } : base;
}

/** Builds saved data by feeding attempts through the real engine, in order. */
export function replay(p: ProtocolDefinition, sc: Pick<Scenario, "startAt" | "tz" | "attempts" | "after">): ReplayResult {
  const first = sc.attempts[0]?.at ?? "2026-03-02T09:00:00.000Z";
  const clock = fixedClock(first, sc.tz ?? 0);
  // Scenarios start at step 2 unless they say otherwise, so they read the same whatever the default start is.
  let data = chooseStartStep(p, newSavedData(p, clock), sc.startAt ?? "R2");
  const rows: CheckRow[] = [];
  const verdicts: ReplayResult["verdicts"] = [];

  sc.attempts.forEach((a, i) => {
    clock.set(a.at);
    const begun = beginSession(p, data, clock);
    data = begun.data;
    const input = toAttempt(p, a, begun.sessionId, i);
    const r = recordAttempt(p, data, input, clock);
    data = r.data;
    const kinds = r.effects.map((e) => e.kind);
    verdicts.push({ cleared: r.verdict.cleared, reason: r.verdict.reason, effects: kinds });
    const label = `Attempt ${i + 1}, step ${getStep(p, a.rung).number}`;

    if (a.expect) {
      rows.push({
        label: `${label}: result`,
        expected: `${a.expect.cleared ? "cleared" : "not cleared"} (${a.expect.reason})`,
        actual: `${r.verdict.cleared ? "cleared" : "not cleared"} (${r.verdict.reason})`,
        ok: r.verdict.cleared === a.expect.cleared && r.verdict.reason === a.expect.reason,
      });
    }
    for (const k of a.effects ?? []) {
      rows.push({ label: `${label}: effect`, expected: `${k} happens`, actual: kinds.includes(k) ? `${k} happened` : `${k} did not happen`, ok: kinds.includes(k) });
    }
    for (const k of a.noEffects ?? []) {
      rows.push({ label: `${label}: effect`, expected: `${k} does not happen`, actual: kinds.includes(k) ? `${k} happened` : `${k} did not happen`, ok: !kinds.includes(k) });
    }
    if (a.stuckChoiceAfter) {
      data = recordStuckChoice(p, data, a.rung, a.stuckChoiceAfter, clock);
    }
  });

  const after = sc.after;
  if (after?.status) {
    for (const [id, want] of Object.entries(after.status) as Array<[RungId, RungStatus]>) {
      const got = data.rungs.find((r) => r.rungId === id)?.status;
      rows.push({ label: `Step ${getStep(p, id).number} at the end`, expected: want, actual: String(got), ok: got === want });
    }
  }
  if (after?.clearedBy) {
    for (const [id, want] of Object.entries(after.clearedBy) as Array<[RungId, ClearedBy]>) {
      const got = data.rungs.find((r) => r.rungId === id)?.clearedBy;
      rows.push({ label: `Step ${getStep(p, id).number} cleared by`, expected: want, actual: String(got), ok: got === want });
    }
  }
  if (after?.sessions !== undefined) {
    rows.push({ label: "Sessions", expected: String(after.sessions), actual: String(data.sessions.length), ok: data.sessions.length === after.sessions });
  }
  if (after?.another) {
    const lastAt = sc.attempts[sc.attempts.length - 1]?.at ?? first;
    clock.set(after.another.at ?? lastAt);
    const session = currentSession(p, data, clock);
    let actual: string;
    if (!session) actual = "allowed"; // a new session would start
    else {
      const res = anotherAttemptAllowed(p, session, attemptsInSession(data, session.sessionId), after.another.rung, clock);
      actual = res.allowed ? "allowed" : res.cause;
    }
    rows.push({ label: "Another attempt right after", expected: after.another.result, actual, ok: actual === after.another.result });
  }
  return { data, clock, rows, verdicts };
}

export interface ScenarioResult { scenario: Scenario; passed: boolean; rows: CheckRow[] }

export function runScenario(p: ProtocolDefinition, sc: Scenario): ScenarioResult {
  const { rows } = replay(p, sc);
  return { scenario: sc, passed: rows.every((r) => r.ok), rows };
}

export function runAll(p: ProtocolDefinition, list: Scenario[] = scenarios): ScenarioResult[] {
  return list.map((s) => runScenario(p, s));
}

/* ------------------------------------------------------------------ */
/* The stories                                                         */
/* ------------------------------------------------------------------ */

const D1 = "2026-03-02";
const D2 = "2026-03-04";
const at = (day: string, hhmm: string) => `${day}T${hhmm}:00.000Z`;

/** Clears steps in order, one attempt each, five minutes apart. Used to reach a later step. */
function climb(rungs: PracticeRungId[], day: string, startHour: number, place: Place = "home"): ScenarioAttempt[] {
  return rungs.map((rung, i) => ({
    rung, at: at(day, `${String(startHour).padStart(2, "0")}:${String(i * 5).padStart(2, "0")}`),
    peak: 2 as Rating, place,
    expect: { cleared: true, reason: "ratedLowEnough" as const },
  }));
}

const tooHigh = (rung: PracticeRungId, time: string, day = D1): ScenarioAttempt => ({
  rung, at: at(day, time), peak: 6, expect: { cleared: false, reason: "ratedTooHigh" },
});

export const scenarios: Scenario[] = [
  {
    id: "clear-at-4", ruleId: "clear",
    title: "You finish a step and rate your peak fear 4 out of 10.",
    why: "A completed attempt with a peak of 4 or lower clears the step. The next step opens.",
    attempts: [{ rung: "R2", at: at(D1, "09:00"), peak: 4, expect: { cleared: true, reason: "ratedLowEnough" }, effects: ["stepCleared"] }],
    after: { status: { R2: "cleared", R3: "open" }, clearedBy: { R2: "rule" } },
  },
  {
    id: "no-clear-at-5", ruleId: "clear",
    title: "You finish a step and rate your peak fear 5 out of 10.",
    why: "A peak above 4 does not clear the step. You can try again, or take the easier version.",
    attempts: [{ rung: "R2", at: at(D1, "09:00"), peak: 5, expect: { cleared: false, reason: "ratedTooHigh" }, noEffects: ["stepCleared"] }],
    after: { status: { R2: "open", R3: "locked" } },
  },
  {
    id: "clear-at-0", ruleId: "clear",
    title: "You finish a step and rate your peak fear 0 out of 10.",
    why: "Any peak from 0 to 4 clears the step.",
    attempts: [{ rung: "R2", at: at(D1, "09:00"), peak: 0, expect: { cleared: true, reason: "ratedLowEnough" } }],
    after: { status: { R2: "cleared" } },
  },
  {
    id: "it-left-29", ruleId: "clear",
    title: "You tap It left after 29 seconds and rate your peak 1.",
    why: "It left only counts as completed after at least 30 seconds, so this attempt does not clear.",
    attempts: [{ rung: "R2", at: at(D1, "09:00"), peak: 1, endState: "itLeft30plus", seconds: 29, expect: { cleared: false, reason: "notCompleted" } }],
    after: { status: { R2: "open" } },
  },
  {
    id: "it-left-30", ruleId: "clear",
    title: "You tap It left after 30 seconds and rate your peak 1.",
    why: "From 30 seconds on, It left counts as a completed attempt.",
    attempts: [{ rung: "R2", at: at(D1, "09:00"), peak: 1, endState: "itLeft30plus", seconds: 30, expect: { cleared: true, reason: "ratedLowEnough" } }],
    after: { status: { R2: "cleared" } },
  },
  {
    id: "stopped-early", ruleId: "clear",
    title: "You press Stop 20 seconds into the timer.",
    why: "Stopping is always allowed and is saved like any attempt, but it does not clear the step.",
    attempts: [{ rung: "R2", at: at(D1, "09:00"), peak: null, endState: "stoppedEarly", seconds: 20, expect: { cleared: false, reason: "notCompleted" } }],
    after: { status: { R2: "open" } },
  },
  {
    id: "skip-twice", ruleId: "skippedRating",
    title: "You finish a step twice in a row and skip the rating both times.",
    why: "One skipped rating cannot clear a step. Two completed attempts in a row can.",
    attempts: [
      { rung: "R2", at: at(D1, "09:00"), peak: null, expect: { cleared: false, reason: "ratingSkippedFirst" } },
      { rung: "R2", at: at(D1, "09:05"), peak: null, expect: { cleared: true, reason: "ratingSkippedSecond" } },
    ],
    after: { status: { R2: "cleared" }, clearedBy: { R2: "twoCompletions" } },
  },
  {
    id: "skip-after-stop", ruleId: "skippedRating",
    title: "You stop once, then finish and skip the rating, then finish and skip again.",
    why: "The attempt before a skipped rating must also be completed. A stop in between starts the count again.",
    attempts: [
      { rung: "R2", at: at(D1, "09:00"), peak: null, endState: "stoppedEarly", expect: { cleared: false, reason: "notCompleted" } },
      { rung: "R2", at: at(D1, "09:05"), peak: null, expect: { cleared: false, reason: "ratingSkippedFirst" } },
      { rung: "R2", at: at(D1, "09:10"), peak: null, expect: { cleared: true, reason: "ratingSkippedSecond" } },
    ],
    after: { status: { R2: "cleared" }, clearedBy: { R2: "twoCompletions" } },
  },
  {
    id: "easier-never-clears", ruleId: "clear",
    title: "You do the easier version of step 2 and rate your peak 1.",
    why: "The easier version is a stepping stone. It is saved, but it never clears a step.",
    attempts: [{ rung: "R2", at: at(D1, "09:00"), peak: 1, variant: "easier", expect: { cleared: false, reason: "easierNeverClears" } }],
    after: { status: { R2: "open" } },
  },
  {
    id: "stand-in-never-clears", ruleId: "standIn",
    title: "No spider today: you watch the stand-in clip for a real-life step and rate your peak 1.",
    why: "A stand-in clip keeps you practising, but only a real attempt clears a real-life step.",
    startAt: "R4",
    attempts: [
      ...climb(["R4"], D1, 9),
      { rung: "R5", at: at(D1, "09:20"), peak: 1, source: "standIn", expect: { cleared: false, reason: "standInNeverClears" } },
      { rung: "R5", at: at(D1, "09:30"), peak: 3, expect: { cleared: true, reason: "ratedLowEnough" } },
    ],
    after: { status: { R4: "cleared", R5: "cleared", R6: "open" } },
  },
  {
    id: "variation-missing", ruleId: "variation",
    title: "You clear step 8 at home in the morning, then do step 9 at home in the morning too.",
    why: "Step 9 must differ from step 8 in the spider, the place or the time of day, so the result is not tied to one setting.",
    startAt: "R4",
    attempts: [
      ...climb(["R4", "R5", "R6", "R7", "R8"], D1, 9),
      { rung: "R9", at: at(D2, "09:10"), peak: 2, place: "home", expect: { cleared: false, reason: "variationMissing" } },
    ],
    after: { status: { R8: "cleared", R9: "open" } },
  },
  {
    id: "variation-new-place", ruleId: "variation",
    title: "You clear step 8 at home, then step 9 outdoors at the same time of day.",
    why: "A new place is enough to count as a variation.",
    startAt: "R4",
    attempts: [
      ...climb(["R4", "R5", "R6", "R7", "R8"], D1, 9),
      { rung: "R9", at: at(D2, "09:10"), peak: 2, place: "outdoors", expect: { cleared: true, reason: "ratedLowEnough" } },
    ],
    after: { status: { R9: "cleared", R10: "open" } },
  },
  {
    id: "variation-new-spider", ruleId: "variation",
    title: "You clear step 8 at home in the morning, then do step 9 at home in the morning with a different spider.",
    why: "A different spider is enough. The person ticks it on the step card and their word is taken.",
    startAt: "R4",
    attempts: [
      ...climb(["R4", "R5", "R6", "R7", "R8"], D1, 9),
      { rung: "R9", at: at(D2, "09:10"), peak: 2, place: "home", differentSpider: true, expect: { cleared: true, reason: "ratedLowEnough" } },
    ],
    after: { status: { R9: "cleared", R10: "open" } },
  },
  {
    id: "variation-new-time", ruleId: "variation",
    title: "You clear step 8 in the morning, then step 9 in the evening, both at home.",
    why: "A new time of day is also enough. Morning, afternoon, evening and night are the four parts of the day.",
    startAt: "R4",
    attempts: [
      ...climb(["R4", "R5", "R6", "R7", "R8"], D1, 9),
      { rung: "R9", at: at(D2, "19:10"), peak: 2, place: "home", expect: { cleared: true, reason: "ratedLowEnough" } },
    ],
    after: { status: { R9: "cleared" } },
  },
  {
    id: "variation-uses-local-time", ruleId: "variation",
    title: "Step 8 is cleared at 19:30 UTC and step 9 at 21:00 UTC, in a time zone two hours ahead.",
    why: "The part of the day is read in your own time zone: 21:30 is evening, 23:00 is night, so they differ.",
    startAt: "R4",
    tz: -120,
    attempts: [
      ...climb(["R4", "R5", "R6", "R7"], D1, 9),
      { rung: "R8", at: at(D1, "19:30"), peak: 2, expect: { cleared: true, reason: "ratedLowEnough" } },
      { rung: "R9", at: at(D1, "21:00"), peak: 2, place: "home", expect: { cleared: true, reason: "ratedLowEnough" } },
    ],
    after: { status: { R9: "cleared" } },
  },
  {
    id: "attempt-cap", ruleId: "caps",
    title: "You do three attempts on one step in a session, all above the limit.",
    why: "After three counted attempts on a step, the session suggests stopping for today.",
    attempts: [tooHigh("R2", "09:00"), tooHigh("R2", "09:05"), tooHigh("R2", "09:10")],
    after: { another: { rung: "R2", result: "attemptCap" } },
  },
  {
    id: "interrupted-does-not-count", ruleId: "caps",
    title: "Two attempts are interrupted, then you do two more.",
    why: "Interrupted and felt-unwell stops are saved but count toward no limit, so a third counted attempt is still allowed.",
    attempts: [
      { rung: "R2", at: at(D1, "09:00"), peak: null, endState: "stoppedEarly", stop: "interrupted", expect: { cleared: false, reason: "notCompleted" } },
      { rung: "R2", at: at(D1, "09:03"), peak: null, endState: "stoppedEarly", stop: "interrupted", expect: { cleared: false, reason: "notCompleted" } },
      tooHigh("R2", "09:06"), tooHigh("R2", "09:09"),
    ],
    after: { another: { rung: "R2", result: "allowed" } },
  },
  {
    id: "time-cap", ruleId: "caps",
    title: "You practise for 21 minutes in one session.",
    why: "A session ends after 20 minutes on the clock. A running timer is never cut off, but no new attempt is offered.",
    attempts: [tooHigh("R2", "09:00")],
    after: { another: { rung: "R2", result: "timeCap", at: at(D1, "09:21") } },
  },
  {
    id: "idle-new-session", ruleId: "caps",
    title: "You practise at 09:00, stop for 90 minutes, and come back.",
    why: "After 60 minutes of nothing a session is over. Coming back starts a new one with fresh limits.",
    attempts: [tooHigh("R2", "09:00"), tooHigh("R2", "09:05"), tooHigh("R2", "09:10"), tooHigh("R2", "10:40")],
    after: { sessions: 2, another: { rung: "R2", result: "allowed" } },
  },
  {
    id: "stuck-after-six", ruleId: "stuck",
    title: "You have six counted attempts on one step without clearing it, over two sessions.",
    why: "After six counted attempts that did not clear, the app asks what would help. It is never a failure screen.",
    attempts: [
      tooHigh("R2", "09:00"), tooHigh("R2", "09:05"), tooHigh("R2", "09:10"),
      tooHigh("R2", "09:15", D2), tooHigh("R2", "09:20", D2),
      { ...tooHigh("R2", "09:25", D2), effects: ["stuckDue"] },
    ],
  },
  {
    id: "stuck-not-yet-at-five", ruleId: "stuck",
    title: "You have five counted attempts that did not clear.",
    why: "The stuck screen waits for the sixth.",
    attempts: [
      tooHigh("R2", "09:00"), tooHigh("R2", "09:05"), tooHigh("R2", "09:10"),
      tooHigh("R2", "09:15", D2), { ...tooHigh("R2", "09:20", D2), noEffects: ["stuckDue"] },
    ],
  },
  {
    id: "stuck-ignores-easier", ruleId: "stuck",
    title: "Five full attempts and two easier ones, none cleared.",
    why: "The easier version is a stepping stone and does not count toward the stuck screen.",
    attempts: [
      tooHigh("R2", "09:00"), tooHigh("R2", "09:05"), tooHigh("R2", "09:10"),
      { rung: "R2", at: at(D2, "09:00"), peak: 6, variant: "easier", expect: { cleared: false, reason: "easierNeverClears" } },
      { rung: "R2", at: at(D2, "09:05"), peak: 6, variant: "easier", expect: { cleared: false, reason: "easierNeverClears" }, noEffects: ["stuckDue"] },
      tooHigh("R2", "09:10", D2), { ...tooHigh("R2", "09:15", D2), noEffects: ["stuckDue"] },
    ],
  },
  {
    id: "stuck-counts-again-after-choice", ruleId: "stuck",
    title: "You see the stuck screen, choose the easier version, then try five more times.",
    why: "After a choice the count starts again from zero.",
    attempts: [
      tooHigh("R2", "09:00"), tooHigh("R2", "09:05"), tooHigh("R2", "09:10"),
      tooHigh("R2", "09:15", D2), tooHigh("R2", "09:20", D2),
      { ...tooHigh("R2", "09:25", D2), effects: ["stuckDue"], stuckChoiceAfter: "easier" },
      { ...tooHigh("R2", "09:30", D2), noEffects: ["stuckDue"] },
    ],
  },
  {
    id: "leave-open-unlocks", ruleId: "unlock",
    title: "You choose Leave it open on the stuck screen for step 2.",
    why: "Leaving a step open is allowed and opens the next step. You can come back to it any time.",
    attempts: [
      tooHigh("R2", "09:00"), tooHigh("R2", "09:05"), tooHigh("R2", "09:10"),
      tooHigh("R2", "09:15", D2), tooHigh("R2", "09:20", D2),
      { ...tooHigh("R2", "09:25", D2), effects: ["stuckDue"], stuckChoiceAfter: "leaveOpen" },
    ],
    after: { status: { R2: "leftOpen", R3: "open" } },
  },
  {
    id: "felt-unwell", ruleId: "caps",
    title: "You stop because you felt unwell.",
    why: "The session ends at once and the stop counts toward no limit. The screen only asks you to settle.",
    attempts: [{
      rung: "R2", at: at(D1, "09:00"), peak: null, endState: "stoppedEarly", stop: "feltUnwell",
      expect: { cleared: false, reason: "notCompleted" }, effects: ["feltUnwell"],
    }],
    after: { sessions: 1 },
  },
  {
    id: "stage-done", ruleId: "completion",
    title: "You clear the fourth step of the first stage.",
    why: "When every step of a stage is cleared or left open, the stage is done and a confidence check-in becomes due.",
    startAt: "R1",
    attempts: climb(["R1", "R2", "R3"], D1, 9).concat([
      { rung: "R4", at: at(D1, "09:15"), peak: 3, expect: { cleared: true, reason: "ratedLowEnough" }, effects: ["stageCleared", "confidenceCheckDue"] },
    ]),
    after: { status: { R4: "cleared", R5: "open" } },
  },
  {
    id: "start-higher", ruleId: "startPoint",
    title: "You choose to start at step 3.",
    why: "Steps before your start are marked as left open on purpose, and your start step is the first one open.",
    startAt: "R3",
    attempts: [],
    after: { status: { R1: "leftOpen", R2: "leftOpen", R3: "open", R4: "locked" } },
  },
];
