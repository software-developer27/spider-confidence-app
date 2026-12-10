// src/engine/lookup.ts
// Small read-only helpers over a ProtocolDefinition.
import type {
  PracticeRungId, ProtocolDefinition, RungId, RungState, SavedData, StageDef, StepDef, StepVariant,
  AttemptSource, Variant,
} from "../data/protocol.types";

export function getStep(p: ProtocolDefinition, id: RungId): StepDef {
  const s = p.steps.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown step ${id}`);
  return s;
}

export function practiceSteps(p: ProtocolDefinition): StepDef[] {
  return p.steps.filter((s) => s.kind === "practice");
}

export function isPracticeId(p: ProtocolDefinition, id: string): id is PracticeRungId {
  return p.steps.some((s) => s.id === id && s.kind === "practice");
}

export function stageOfStep(p: ProtocolDefinition, id: RungId): StageDef {
  const step = getStep(p, id);
  const st = p.stages.find((s) => s.id === step.stage);
  if (!st) throw new Error(`Unknown stage for ${id}`);
  return st;
}

export function rungState(data: SavedData, id: RungId): RungState {
  const r = data.rungs.find((x) => x.rungId === id);
  if (!r) throw new Error(`Missing rung state ${id}`);
  return r;
}

/** The step variant an attempt is built from. A stand-in uses the stand-in step's full version. */
export function variantFor(
  p: ProtocolDefinition, rungId: PracticeRungId, variant: Variant, source: AttemptSource,
): StepVariant {
  const step = getStep(p, rungId);
  if (source === "standIn" && step.standInStep) {
    const stand = getStep(p, step.standInStep);
    if (stand.full) return stand.full;
  }
  const chosen = variant === "easier" ? step.easier : step.full;
  const fallback = step.full ?? step.easier;
  if (!chosen && !fallback) throw new Error(`Step ${rungId} has no timed version`);
  return (chosen ?? fallback) as StepVariant;
}

export function plannedSecondsFor(
  p: ProtocolDefinition, rungId: PracticeRungId, variant: Variant, source: AttemptSource,
): number {
  return variantFor(p, rungId, variant, source).seconds;
}

export function rungIndex(p: ProtocolDefinition, id: RungId): number {
  return p.steps.findIndex((s) => s.id === id);
}

export function nextStepId(p: ProtocolDefinition, id: RungId): RungId | null {
  const i = rungIndex(p, id);
  const n = p.steps[i + 1];
  return n ? n.id : null;
}
