// src/engine/counts.ts
// Anonymous step counts: which milestones a change has just reached. Pure, no browser code.
// A signal is one word and nothing else: no ratings, notes, dates or ID ever leave the device.
import type { ProtocolDefinition, SavedData } from "../data/protocol.types";
import { rungState } from "./lookup";
import { isFinished, isLadderResolved } from "./progress";

/** Every signal the app can ever send. The server accepts these and nothing else. */
export const COUNT_SIGNAL = /^(started|first-practice|ladder-done|plan-made|step-([1-9]|1[0-9])-cleared)$/;

/**
 * The milestones reached by going from `before` to `after`, in the order they happened.
 * A change that brings in several attempts at once (an imported backup) reaches none:
 * those steps were counted where they were done.
 */
export function milestonesReached(p: ProtocolDefinition, before: SavedData, after: SavedData): string[] {
  const added = after.attempts.length - before.attempts.length;
  if (added < 0 || added > 1) return [];
  const out: string[] = [];
  if (!before.profile.safetyAcceptedAt && after.profile.safetyAcceptedAt) out.push("started");
  if (before.attempts.length === 0 && after.attempts.length === 1) out.push("first-practice");
  for (const s of p.steps) {
    if (s.kind !== "practice") continue;
    if (rungState(before, s.id).status !== "cleared" && rungState(after, s.id).status === "cleared") out.push(`step-${s.number}-cleared`);
  }
  if (!isLadderResolved(p, before) && isLadderResolved(p, after)) out.push("ladder-done");
  if (!isFinished(p, before) && isFinished(p, after)) out.push("plan-made");
  return out.filter((n) => COUNT_SIGNAL.test(n));
}

/** Counts are on unless the person turned them off. */
export const countsOn = (data: SavedData) => data.settings.shareCounts !== false;
