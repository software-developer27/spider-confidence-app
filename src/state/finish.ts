// src/state/finish.ts
// Turns the finished draft into a saved attempt and remembers what the result card needs.
import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { buildAttempt, type FinishExtra } from "../engine/draft";
import { rungState } from "../engine/lookup";
import { newlyCompletedStages, recordAttempt } from "../engine/progress";
import { useApp, type LastResult } from "./store";

export function useFinishAttempt() {
  const { p, clock, update, setLastResult } = useApp();
  const nav = useNavigate();
  return useCallback((extra: FinishExtra, opts: { itLeftEarly?: boolean } = {}) => {
    let result = null as LastResult | null;
    update((d) => {
      const built = buildAttempt(p, d, extra);
      if (!built) return d;
      const wasCleared = rungState(d, built.rungId).status === "cleared";
      const r = recordAttempt(p, d, built, clock);
      result = {
        attempt: { ...built, cleared: r.verdict.cleared },
        verdict: r.verdict, effects: r.effects, wasCleared,
        itLeftEarly: opts.itLeftEarly === true,
        newStages: newlyCompletedStages(p, d, r.data),
        guess: built.expectedFear ?? null,
      };
      return r.data;
    });
    if (!result) return;
    setLastResult(result);
    // Someone who stopped because they felt unwell goes straight to the settle screen, not a result card.
    const unwell = (result as LastResult).effects.some((e) => e.kind === "feltUnwell");
    nav(unwell ? "/settle" : "/result", { replace: true });
  }, [p, clock, update, setLastResult, nav]);
}
