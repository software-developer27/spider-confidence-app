// src/engine/media.ts
// Which picture belongs to which moment of an attempt. Pure: the clock is passed in.
import type { AttemptDraft, MediaSlot, ProtocolDefinition } from "../data/protocol.types";
import type { Clock } from "./clock";
import { draftPlannedSeconds, remainingMs } from "./draft";
import { getStep, variantFor } from "./lookup";

/**
 * Which of `count` pictures is showing, when the step is `plannedMs` long and `leftMs` is still to go.
 * Every picture gets an equal share of the time, so with two pictures the second one appears exactly at half
 * time. Always a valid index. A paused timer has a fixed `leftMs`, so the picture stays where it was.
 */
export function frameIndexAt(count: number, plannedMs: number, leftMs: number): number {
  if (count <= 1 || plannedMs <= 0) return 0;
  const elapsed = Math.min(plannedMs, Math.max(0, plannedMs - leftMs));
  return Math.min(count - 1, Math.floor((elapsed * count) / plannedMs));
}

/** The picture or clip for an attempt in progress. Real-life steps have none: the spider is the picture. */
export function draftMedia(p: ProtocolDefinition, d: AttemptDraft): MediaSlot | null {
  if (d.source === "real") return null;
  if (d.source === "standIn") {
    const own = getStep(p, d.rungId).standInMedia;
    if (own) return own;
  }
  return variantFor(p, d.rungId, d.variant, d.source).media;
}

/** The index of the picture to show right now for an attempt with a timer running or paused. */
export function draftFrameIndex(p: ProtocolDefinition, d: AttemptDraft, clock: Clock): number {
  const slot = draftMedia(p, d);
  if (!slot) return 0;
  return frameIndexAt(slot.frames.length, draftPlannedSeconds(p, d) * 1000, remainingMs(d, clock) ?? 0);
}
