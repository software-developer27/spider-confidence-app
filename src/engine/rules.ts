// src/engine/rules.ts
// The clear rule, the limits and the stuck rule. Pure functions: data in, answer out.
// Every number comes from protocol.rules, so changing a rule means changing data, not logic.
import type {
  Attempt, ClearedBy, PracticeRungId, ProtocolDefinition, Session, StuckEvent, TimeBandId,
} from "../data/protocol.types";
import type { Clock } from "./clock";

export type ClearReason =
  | "ratedLowEnough"      // completed and peak fear at or under the limit
  | "ratedTooHigh"        // completed, peak fear over the limit
  | "notCompleted"        // stopped early, or "It left" before 30 seconds
  | "standInNeverClears"  // stand-in attempts never clear a real-life step
  | "easierNeverClears"   // the easier version is a stepping stone, not a clear
  | "ratingSkippedFirst"  // completed, rating skipped, no completed attempt before it
  | "ratingSkippedSecond" // completed, rating skipped, previous counted attempt was completed
  | "variationMissing";   // step 9 matched step 8's clearing attempt in place and time of day

export interface ClearVerdict { cleared: boolean; by: ClearedBy | null; reason: ClearReason }

type AttemptLike = Omit<Attempt, "cleared">;

/** The timer ran out, or "It left" was tapped after the minimum number of seconds. */
export function isCompleted(
  p: ProtocolDefinition, a: Pick<Attempt, "endState" | "actualSeconds">,
): boolean {
  if (a.endState === "completed") return true;
  if (a.endState === "itLeft30plus") return a.actualSeconds >= p.rules.clear.minSecondsWhenItLeft;
  return false;
}

/** Which part of the day a moment falls in, in the person's own time zone. */
export function timeBand(p: ProtocolDefinition, startedAtIso: string, tzOffsetMinutes: number): TimeBandId {
  const d = new Date(startedAtIso);
  const localMinutes = (((d.getUTCHours() * 60 + d.getUTCMinutes() - tzOffsetMinutes) % 1440) + 1440) % 1440;
  const hour = localMinutes / 60;
  for (const b of p.rules.variation.timeBands) {
    const inside = b.fromHour < b.toHour
      ? hour >= b.fromHour && hour < b.toHour
      : hour >= b.fromHour || hour < b.toHour; // a band that wraps past midnight
    if (inside) return b.id;
  }
  const first = p.rules.variation.timeBands[0];
  if (!first) throw new Error("No time bands in the protocol");
  return first.id;
}

/** "Interrupted" and "felt unwell" stops are logged but count toward no limit. */
export function countsTowardLimits(a: Pick<Attempt, "endState" | "stopReason">): boolean {
  return !(a.endState === "stoppedEarly" && (a.stopReason === "interrupted" || a.stopReason === "feltUnwell"));
}

/** The stuck count also leaves out the easier version and stand-in clips. */
export function countsTowardStuck(
  a: Pick<Attempt, "endState" | "stopReason" | "variant" | "source">,
): boolean {
  return countsTowardLimits(a) && a.variant !== "easier" && a.source !== "standIn";
}

/**
 * Decides whether an attempt clears its step. The first matching line decides:
 *  1 stand-in, 2 easier, 3 not completed, 4 peak fear too high, 5 rating skipped with no
 *  completed attempt before, 6 step 9 matching step 8, 7 cleared.
 * `earlierOnThisStep` is every earlier attempt on the same step, oldest first.
 * `clearingAttemptOfComparedStep` is the attempt that cleared step 8 (or null if none).
 */
export function evaluateAttempt(
  p: ProtocolDefinition,
  earlierOnThisStep: Attempt[],
  attempt: AttemptLike,
  clearingAttemptOfComparedStep: Attempt | null,
  tzOffsetMinutes: number,
): ClearVerdict {
  if (attempt.source === "standIn") return { cleared: false, by: null, reason: "standInNeverClears" };
  if (attempt.variant === "easier") return { cleared: false, by: null, reason: "easierNeverClears" };
  if (!isCompleted(p, attempt)) return { cleared: false, by: null, reason: "notCompleted" };

  const rated = attempt.peakFear !== null;
  if (rated && (attempt.peakFear as number) > p.rules.clear.maxPeakFear) {
    return { cleared: false, by: null, reason: "ratedTooHigh" };
  }

  let by: ClearedBy = "rule";
  let reason: ClearReason = "ratedLowEnough";
  if (!rated) {
    // Rating skipped: the previous counted attempt on this step must also have been completed.
    // "Two completed attempts in a row": the attempt just before, whatever stopped it. Only the easier
    // version and the stand-in clip are a different exercise and are passed over.
    const sameExercise = earlierOnThisStep.filter((a) => a.variant !== "easier" && a.source !== "standIn");
    const previous = sameExercise[sameExercise.length - 1];
    if (!previous || !isCompleted(p, previous)) {
      return { cleared: false, by: null, reason: "ratingSkippedFirst" };
    }
    by = "twoCompletions";
    reason = "ratingSkippedSecond";
  }

  const v = p.rules.variation;
  if (attempt.rungId === v.step && clearingAttemptOfComparedStep) {
    const other = clearingAttemptOfComparedStep;
    const samePlace = attempt.place === other.place;
    // Each attempt is read in the offset it was made in, so a daylight-saving change cannot move it to another part of the day.
    const sameBand = timeBand(p, attempt.startedAt, attempt.tzOffsetMinutes ?? tzOffsetMinutes)
      === timeBand(p, other.startedAt, other.tzOffsetMinutes ?? tzOffsetMinutes);
    const needSpider = v.differIn.includes("spider");
    const needPlace = v.differIn.includes("place");
    const needTime = v.differIn.includes("timeOfDay");
    // The person's word is taken: whatever they ticked as different counts. A different place or part of the
    // day that the app can see also counts, even if nothing was ticked.
    const ticked = (attempt.variedBy ?? []).some((x) => v.differIn.includes(x));
    const differs = ticked || (needSpider && attempt.differentSpider === true) || (needPlace && !samePlace) || (needTime && !sameBand);
    if (!differs) return { cleared: false, by: null, reason: "variationMissing" };
  }

  return { cleared: true, by, reason };
}

export type StopCause = "attemptCap" | "timeCap";

/**
 * Another attempt is offered only if the session is under the time limit and the step is under the
 * attempt limit. The running attempt is never cut off; this is only asked between attempts.
 */
export function anotherAttemptAllowed(
  p: ProtocolDefinition,
  session: Session,
  attemptsThisSession: Attempt[],
  rungId: PracticeRungId,
  clock: Clock,
): { allowed: true } | { allowed: false; cause: StopCause } {
  const elapsedMinutes = (clock.now().getTime() - Date.parse(session.startedAt)) / 60000;
  if (elapsedMinutes >= p.rules.limits.sessionMinutes) return { allowed: false, cause: "timeCap" };
  const counted = attemptsThisSession.filter((a) => a.rungId === rungId && countsTowardLimits(a)).length;
  if (counted >= p.rules.limits.attemptsPerStepPerSession) return { allowed: false, cause: "attemptCap" };
  return { allowed: true };
}

/** True once there have been enough counted, uncleared attempts since the last stuck choice. */
export function stuckDue(
  p: ProtocolDefinition, rungId: PracticeRungId, attempts: Attempt[], stuckEvents: StuckEvent[],
): boolean {
  let last = -Infinity;
  for (const e of stuckEvents) {
    const t = Date.parse(e.shownAt);
    if (e.rungId === rungId && Number.isFinite(t)) last = Math.max(last, t);
  }
  // Only attempts where the fear stayed high count. One rated low that did not clear for another reason
  // (step 9 without a change) is not a sign of being stuck.
  const low = (a: Attempt) => a.peakFear !== null && a.peakFear <= p.rules.clear.maxPeakFear;
  const n = attempts.filter(
    (a) => a.rungId === rungId && !a.cleared && !low(a) && countsTowardStuck(a) && Date.parse(a.startedAt) > last,
  ).length;
  return n >= p.rules.limits.stuckAfterAttempts;
}

/** How many counted, uncleared attempts the stuck screen is reporting. */
export function stuckCount(
  attempts: Attempt[], rungId: PracticeRungId, stuckEvents: StuckEvent[],
): number {
  let last = -Infinity;
  for (const e of stuckEvents) {
    if (e.rungId === rungId) last = Math.max(last, Date.parse(e.shownAt));
  }
  return attempts.filter(
    (a) => a.rungId === rungId && !a.cleared && countsTowardStuck(a) && Date.parse(a.startedAt) > last,
  ).length;
}
