// src/engine/draft.ts
// The attempt in progress, as pure data. Timers use ABSOLUTE times (when it ends), never counters,
// so a phone that locks, a reloaded tab or a closed app picks up exactly where it should.
import type {
  Attempt, AttemptDraft, AttemptSource, EndState, HelperId, Place, PracticeRungId, ProtocolDefinition,
  Rating, RatingSkipReason, SavedData, StopReason, Variant,
} from "../data/protocol.types";
import type { Clock } from "./clock";
import { plannedSecondsFor } from "./lookup";
import { beginSession } from "./progress";

export interface StartInput {
  rungId: PracticeRungId;
  variant: Variant;
  source: AttemptSource;
  place: Place;
  helpersUsed: HelperId[];
  expectedFear: Rating | null;
  differentSpider?: boolean;
  variedBy?: Array<"spider" | "place" | "timeOfDay">;
}

export function draftPlannedSeconds(p: ProtocolDefinition, d: AttemptDraft): number {
  return plannedSecondsFor(p, d.rungId, d.variant, d.source);
}

/** Starts the timer. This is also the moment a session begins, if none is open. */
export function startAttempt(p: ProtocolDefinition, data: SavedData, input: StartInput, clock: Clock): SavedData {
  const begun = beginSession(p, data, clock);
  const now = clock.now();
  const seconds = plannedSecondsFor(p, input.rungId, input.variant, input.source);
  const draft: AttemptDraft = {
    sessionId: begun.sessionId,
    rungId: input.rungId,
    variant: input.variant,
    source: input.source,
    place: input.place,
    helpersUsed: [...input.helpersUsed],
    expectedFear: input.expectedFear,
    ...(input.differentSpider ? { differentSpider: true } : {}),
    ...(input.variedBy && input.variedBy.length > 0 ? { variedBy: [...input.variedBy] } : {}),
    tzOffsetMinutes: clock.tz(),
    phase: "timer",
    startedAt: now.toISOString(),
    timerEndsAt: new Date(now.getTime() + seconds * 1000).toISOString(),
    pausedRemainingMs: null,
    pauseCount: 0,
    endedAt: null,
    endState: null,
    actualSeconds: null,
  };
  return { ...begun.data, draft };
}

/** Milliseconds left on the timer, or null when no timer is running or paused. */
export function remainingMs(draft: AttemptDraft, clock: Clock): number | null {
  if (draft.phase === "timer" && draft.timerEndsAt) {
    return Math.max(0, Date.parse(draft.timerEndsAt) - clock.now().getTime());
  }
  if (draft.phase === "paused") return draft.pausedRemainingMs ?? 0;
  return null;
}

export function pauseAttempt(data: SavedData, clock: Clock): SavedData {
  const d = data.draft;
  if (!d || d.phase !== "timer") return data;
  const left = remainingMs(d, clock) ?? 0;
  return {
    ...data,
    draft: { ...d, phase: "paused", pausedRemainingMs: left, timerEndsAt: null, pauseCount: d.pauseCount + 1 },
  };
}

/** Freezes the timer while the person chooses why they are stopping. Not counted as a pause. */
export function holdForStop(data: SavedData, clock: Clock): SavedData {
  const d = data.draft;
  if (!d || d.phase !== "timer") return data;
  const left = remainingMs(d, clock) ?? 0;
  return { ...data, draft: { ...d, phase: "paused", pausedRemainingMs: left, timerEndsAt: null } };
}

export function resumeAttempt(data: SavedData, clock: Clock): SavedData {
  const d = data.draft;
  if (!d || d.phase !== "paused") return data;
  const end = new Date(clock.now().getTime() + (d.pausedRemainingMs ?? 0));
  return { ...data, draft: { ...d, phase: "timer", timerEndsAt: end.toISOString(), pausedRemainingMs: null } };
}

/**
 * Called on every tick and on app start. When the timer's end time has passed, the attempt is frozen
 * as completed at that end time and the wait before rating starts from there.
 */
export function tickAttempt(p: ProtocolDefinition, data: SavedData, clock: Clock): SavedData {
  const d = data.draft;
  if (!d || d.phase !== "timer" || !d.timerEndsAt) return data;
  if (clock.now().getTime() < Date.parse(d.timerEndsAt)) return data;
  return {
    ...data,
    draft: {
      ...d, phase: "waiting", endedAt: d.timerEndsAt, endState: "completed",
      actualSeconds: draftPlannedSeconds(p, d), timerEndsAt: null,
    },
  };
}

export type EndHow = { type: "itLeft" } | { type: "stop"; reason: StopReason };

/**
 * "It left" or "Stop". "It left" after the minimum seconds is a completed attempt and goes on to the
 * rating. Anything else is saved at once as stopped early, with the reason if one was given.
 */
export function endDraftEarly(
  p: ProtocolDefinition, data: SavedData, how: EndHow, clock: Clock,
): { data: SavedData; next: "rating" | "save"; stopReason: StopReason | null } {
  const d = data.draft;
  if (!d || (d.phase !== "timer" && d.phase !== "paused")) {
    return { data, next: "save", stopReason: null };
  }
  const planned = draftPlannedSeconds(p, d);
  const left = remainingMs(d, clock) ?? 0;
  // Whole seconds actually held, rounded down: 29.5 seconds must not count as 30.
  const actual = Math.max(0, Math.min(planned, Math.floor(planned - left / 1000)));
  const nowIso = clock.now().toISOString();

  if (how.type === "itLeft" && actual >= p.rules.clear.minSecondsWhenItLeft) {
    return {
      data: {
        ...data,
        draft: { ...d, phase: "waiting", endedAt: nowIso, endState: "itLeft30plus", actualSeconds: actual, timerEndsAt: null, pausedRemainingMs: null },
      },
      next: "rating", stopReason: null,
    };
  }
  const stopReason: StopReason | null = how.type === "stop" ? how.reason : null;
  return {
    data: {
      ...data,
      draft: { ...d, phase: "waiting", endedAt: nowIso, endState: "stoppedEarly", actualSeconds: actual, timerEndsAt: null, pausedRemainingMs: null },
    },
    next: "save", stopReason,
  };
}

/** Milliseconds until the rating opens, counted from the moment the attempt ended. */
export function waitRemainingMs(p: ProtocolDefinition, draft: AttemptDraft, clock: Clock): number {
  if (!draft.endedAt) return p.rules.limits.waitBeforeRatingSeconds * 1000;
  const opens = Date.parse(draft.endedAt) + p.rules.limits.waitBeforeRatingSeconds * 1000;
  return Math.max(0, opens - clock.now().getTime());
}

export function openRating(data: SavedData): SavedData {
  const d = data.draft;
  if (!d || d.phase !== "waiting") return data;
  return { ...data, draft: { ...d, phase: "rating" } };
}

export function discardDraft(data: SavedData): SavedData {
  return data.draft ? { ...data, draft: null } : data;
}

export interface FinishExtra {
  peakFear: Rating | null;
  ratingSkipReason: RatingSkipReason | null;
  stopReason: StopReason | null;
  note?: string;
}

/** Turns the finished draft into an attempt ready for recordAttempt. */
export function buildAttempt(
  p: ProtocolDefinition, data: SavedData, extra: FinishExtra,
): Omit<Attempt, "cleared"> | null {
  const d = data.draft;
  if (!d || !d.endState) return null;
  const endState: EndState = d.endState;
  const planned = draftPlannedSeconds(p, d);
  const stamp = Date.parse(d.startedAt);
  const out: Omit<Attempt, "cleared"> = {
    attemptId: `a-${stamp}-${d.rungId}`,
    sessionId: d.sessionId,
    rungId: d.rungId,
    variant: d.variant,
    source: d.source,
    startedAt: d.startedAt,
    plannedSeconds: planned,
    actualSeconds: d.actualSeconds ?? planned,
    pauseCount: d.pauseCount,
    endState,
    stopReason: extra.stopReason,
    peakFear: extra.peakFear,
    ratingSkipReason: extra.ratingSkipReason,
    helpersUsed: [...d.helpersUsed],
    place: d.place,
    expectedFear: d.expectedFear,
  };
  if (d.differentSpider) out.differentSpider = true;
  if (d.variedBy && d.variedBy.length > 0) out.variedBy = [...d.variedBy];
  if (d.tzOffsetMinutes !== undefined) out.tzOffsetMinutes = d.tzOffsetMinutes;
  if (extra.note) out.note = extra.note.slice(0, 140);
  return out;
}
