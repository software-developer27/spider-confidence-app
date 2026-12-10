// src/engine/result.ts
// Which result card follows an attempt, and where Continue goes next. Pure, so the same mapping
// is tested here and shown by the Preview in the Protocol Inspector.
import type { Attempt, PracticeRungId, ProtocolDefinition, StageId } from "../data/protocol.types";
import type { Effect } from "./progress";
import type { ClearVerdict } from "./rules";
import { toAttempt } from "./scenarios";

export interface ResultInfo {
  attempt: Attempt;
  verdict: ClearVerdict;
  effects: Effect[];
  wasCleared: boolean;
  itLeftEarly: boolean;
  newStages: StageId[];
  guess: number | null;
}

export const RESULT_VARIANTS = [
  "cleared", "clearedTwo", "notYet", "firstSkip", "variationMissing", "standIn", "easier", "again", "stopped", "itLeftEarly",
] as const;
export type ResultVariantId = (typeof RESULT_VARIANTS)[number];

/** The result card never grades the number: it says what happened and what counts. */
export function resultVariant(r: Pick<ResultInfo, "attempt" | "verdict" | "wasCleared" | "itLeftEarly">): ResultVariantId {
  if (r.attempt.endState === "stoppedEarly") return r.itLeftEarly ? "itLeftEarly" : "stopped";
  if (r.verdict.reason === "standInNeverClears") return "standIn";
  if (r.verdict.reason === "easierNeverClears") return "easier";
  if (r.wasCleared) return "again";
  switch (r.verdict.reason) {
    case "ratedLowEnough": return "cleared";
    case "ratingSkippedSecond": return "clearedTwo";
    case "ratedTooHigh": return "notYet";
    case "ratingSkippedFirst": return "firstSkip";
    case "variationMissing": return "variationMissing";
    default: return "stopped";
  }
}

/** Where Continue goes: settle if unwell, then the stuck screen, then a stage card, then "What next?". */
export function afterResult(r: Pick<ResultInfo, "attempt" | "effects" | "newStages">): string {
  if (r.effects.some((e) => e.kind === "feltUnwell")) return "/settle";
  if (r.effects.some((e) => e.kind === "stuckDue")) return `/stuck/${r.attempt.rungId}`;
  const stage = r.newStages[0];
  if (stage) return `/stage/${stage}`;
  return "/next";
}

/** An example result for each card, used only by Preview so a reviewer can see every card at once. */
export function syntheticResult(p: ProtocolDefinition, id: ResultVariantId): ResultInfo {
  const at = "2026-03-02T09:00:00.000Z";
  const rung: PracticeRungId = id === "variationMissing" ? "R9" : id === "standIn" ? "R5" : "R2";
  const base = (over: Partial<Parameters<typeof toAttempt>[1]>) =>
    toAttempt(p, { rung, at, peak: 3, ...over }, "s-example", 0);
  const mk = (
    over: Partial<Parameters<typeof toAttempt>[1]>, cleared: boolean, reason: ClearVerdict["reason"], extra: Partial<ResultInfo> = {},
  ): ResultInfo => {
    const a = { ...base(over), cleared };
    return {
      attempt: a, verdict: { cleared, by: cleared ? "rule" : null, reason }, effects: [],
      wasCleared: false, itLeftEarly: false, newStages: [], guess: null, ...extra,
    };
  };
  switch (id) {
    case "cleared": return mk({ peak: 3 }, true, "ratedLowEnough", { guess: 5 });
    case "clearedTwo": return mk({ peak: null }, true, "ratingSkippedSecond");
    case "notYet": return mk({ peak: 6 }, false, "ratedTooHigh", { guess: 4 });
    case "firstSkip": return mk({ peak: null }, false, "ratingSkippedFirst");
    case "variationMissing": return mk({ peak: 2 }, false, "variationMissing");
    case "standIn": return mk({ peak: 1, source: "standIn" }, false, "standInNeverClears");
    case "easier": return mk({ peak: 1, variant: "easier" }, false, "easierNeverClears");
    case "again": return mk({ peak: 2 }, true, "ratedLowEnough", { wasCleared: true });
    case "stopped": return mk({ peak: null, endState: "stoppedEarly", stop: "tooHard", seconds: 20 }, false, "notCompleted");
    case "itLeftEarly": return mk({ peak: null, endState: "stoppedEarly", seconds: 12 }, false, "notCompleted", { itLeftEarly: true });
  }
}
