import { useMemo, useState } from "react";
import type { Attempt, PracticeRungId, Rating } from "../../data/protocol.types";
import { useApp } from "../../state/store";
import { evaluateAttempt, type ClearReason } from "../../engine/rules";
import { runAll, toAttempt, type ScenarioAttempt } from "../../engine/scenarios";
import { Card } from "../components/Card";
import { Pill, SectionTitle } from "./bits";

const REASON_TEXT: Record<ClearReason, (max: number, min: number) => string> = {
  ratedLowEnough: (max) => `Cleared. The attempt was completed and peak fear was ${max} or lower.`,
  ratedTooHigh: (max) => `Not cleared. Peak fear was above ${max}. Fear may stay high and the step was still done.`,
  notCompleted: (_m, min) => `Not cleared. The timer did not finish, and "It left" counts only after ${min} seconds.`,
  standInNeverClears: () => "Not cleared. A stand-in clip keeps the person practising but never clears a real-life step.",
  easierNeverClears: () => "Not cleared. The easier version is a stepping stone and never clears a step.",
  ratingSkippedFirst: () => "Not cleared yet. The rating was skipped and the attempt before it was not a completed one. One more completed attempt in a row clears it.",
  ratingSkippedSecond: () => "Cleared. The rating was skipped, but this is the second completed attempt in a row.",
  variationMissing: () => "Not cleared yet. Step 9 must differ from step 8 in the spider, the place or the time of day.",
};

type Ending = "completed" | "itLeft" | "stopped";

function Tester() {
  const { p } = useApp();
  const [rung, setRung] = useState<PracticeRungId>("R2");
  const [version, setVersion] = useState<"full" | "easier" | "standIn">("full");
  const [ending, setEnding] = useState<Ending>("completed");
  const [secs, setSecs] = useState(45);
  const [peak, setPeak] = useState<Rating | "skip">(3);
  const [before, setBefore] = useState<"none" | "completed" | "notCompleted">("none");
  const [samePlace, setSamePlace] = useState(true);
  const [sameTime, setSameTime] = useState(true);

  const step = p.steps.find((s) => s.id === rung);
  const isVar = rung === p.rules.variation.step;

  const verdict = useMemo(() => {
    const t0 = "2026-03-02T09:00:00.000Z";
    const mk = (over: Partial<ScenarioAttempt> & { rung: PracticeRungId }, n: number): Attempt =>
      ({ ...toAttempt(p, { at: t0, peak: 2, ...over }, "s", n), cleared: false });
    const earlier: Attempt[] = before === "none" ? [] : [
      mk({ rung, at: "2026-03-02T08:50:00.000Z", peak: null, endState: before === "completed" ? "completed" : "stoppedEarly" }, 1),
    ];
    const compared = isVar ? mk({ rung: p.rules.variation.comparedWith as PracticeRungId, at: "2026-03-01T09:00:00.000Z", place: "home" }, 2) : null;
    const attempt = toAttempt(p, {
      rung, peak: peak === "skip" ? null : peak,
      at: sameTime ? "2026-03-02T09:30:00.000Z" : "2026-03-02T19:30:00.000Z",
      variant: version === "easier" ? "easier" : "full",
      source: version === "standIn" ? "standIn" : undefined,
      place: samePlace ? "home" : "outdoors",
      endState: ending === "completed" ? "completed" : ending === "itLeft" ? "itLeft30plus" : "stoppedEarly",
      seconds: ending === "itLeft" ? secs : ending === "stopped" ? 15 : undefined,
    }, "s", 3);
    return evaluateAttempt(p, earlier, attempt, compared, 0);
  }, [p, rung, version, ending, secs, peak, before, samePlace, sameTime, isVar]);

  const sel = "mt-1 min-h-tap w-full rounded-xl border-2 border-edge bg-card px-2 text-ink";
  return (
    <Card className="space-y-4">
      <p className="text-muted">Pick what happened in one attempt. The answer comes from the same function the app uses, so there is nothing to practise.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor="t-step" className="block text-sm font-medium">Step</label>
          <select id="t-step" className={sel} value={rung} onChange={(e) => { setRung(e.target.value as PracticeRungId); if (e.target.value === "R10") setVersion((v) => (v === "standIn" ? "full" : v)); }}>
            {p.steps.filter((s) => s.kind === "practice").map((s) => <option key={s.id} value={s.id}>Step {s.number}. {s.title}</option>)}
          </select></div>
        <div><label htmlFor="t-ver" className="block text-sm font-medium">Version</label>
          <select id="t-ver" className={sel} value={version} onChange={(e) => setVersion(e.target.value as typeof version)}>
            <option value="full">Full version</option>
            <option value="easier">Easier version</option>
            {step?.standInStep ? <option value="standIn">Stand-in clip (No spider today)</option> : null}
          </select></div>
        <div><label htmlFor="t-end" className="block text-sm font-medium">How it ended</label>
          <select id="t-end" className={sel} value={ending} onChange={(e) => setEnding(e.target.value as Ending)}>
            <option value="completed">The timer ran out</option>
            <option value="itLeft">Tapped It left</option>
            <option value="stopped">Tapped Stop early</option>
          </select></div>
        {ending === "itLeft" ? (
          <div><label htmlFor="t-secs" className="block text-sm font-medium">Seconds held before It left</label>
            <input id="t-secs" type="number" min={0} max={300} value={secs} onChange={(e) => setSecs(Number(e.target.value))} className={sel} /></div>
        ) : null}
        <div><label htmlFor="t-peak" className="block text-sm font-medium">Peak fear rated</label>
          <select id="t-peak" className={sel} value={String(peak)} onChange={(e) => setPeak(e.target.value === "skip" ? "skip" : (Number(e.target.value) as Rating))}>
            {Array.from({ length: 11 }, (_, i) => <option key={i} value={i}>{i}</option>)}
            <option value="skip">Rating skipped</option>
          </select></div>
        <div><label htmlFor="t-before" className="block text-sm font-medium">The attempt before this one on this step</label>
          <select id="t-before" className={sel} value={before} onChange={(e) => setBefore(e.target.value as typeof before)}>
            <option value="none">There was none</option>
            <option value="completed">It was completed</option>
            <option value="notCompleted">It was stopped early</option>
          </select></div>
      </div>
      {isVar ? (
        <div className="space-y-2">
          <label className="flex min-h-tap items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={samePlace} onChange={() => setSamePlace((v) => !v)} />Same place as the attempt that cleared step 8</label>
          <label className="flex min-h-tap items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={sameTime} onChange={() => setSameTime((v) => !v)} />Same part of the day as that attempt (morning)</label>
        </div>
      ) : null}
      <div className="rounded-xl border-2 border-ink p-4" role="status" aria-live="polite">
        <p className="font-semibold">{REASON_TEXT[verdict.reason](p.rules.clear.maxPeakFear, p.rules.clear.minSecondsWhenItLeft)}</p>
        <p className="mt-1 text-sm text-muted">Reason code: {verdict.reason}{verdict.by ? `; cleared by ${verdict.by}` : ""}</p>
      </div>
    </Card>
  );
}

export function RulesTab() {
  const { p } = useApp();
  const results = useMemo(() => runAll(p), [p]);
  const failed = results.filter((r) => !r.passed).length;
  const groups = p.ruleNotes.map((n) => ({ note: n, items: results.filter((r) => r.scenario.ruleId === n.id) })).filter((g) => g.items.length > 0);

  return (
    <div className="space-y-6">
      <Card tone={failed ? "warn" : "soft"} role="status">
        <p className="text-lg font-semibold">
          {failed === 0
            ? `All ${results.length} rule checks pass.`
            : `${failed} of ${results.length} rule checks fail.`}
        </p>
        <p className="mt-1 text-sm">Each check below is a short story played through the real engine, right now, in this browser. The same stories run as tests when the app is built.</p>
      </Card>

      <SectionTitle>What would happen if...</SectionTitle>
      <Tester />

      <SectionTitle>The stories</SectionTitle>
      {groups.map(({ note, items }) => (
        <section key={note.id} className="space-y-3">
          <h3 className="text-lg font-semibold">{note.title}</h3>
          {items.map(({ scenario, passed, rows }) => (
            <details key={scenario.id} className="rounded-2xl border border-line bg-card px-4 py-3">
              <summary className="flex min-h-tap cursor-pointer items-center justify-between gap-3">
                <span className="font-medium">{scenario.title}</span>
                <Pill ok={passed}>{passed ? "Pass" : "Fail"}</Pill>
              </summary>
              <div className="space-y-2 pt-2">
                <p className="text-muted">{scenario.why}</p>
                <table className="w-full text-left text-sm">
                  <thead><tr className="text-muted"><th scope="col" className="py-1 pr-2 font-medium">Check</th><th scope="col" className="py-1 pr-2 font-medium">Expected</th><th scope="col" className="py-1 pr-2 font-medium">Got</th><th scope="col" className="py-1 font-medium">Result</th></tr></thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i} className="border-t border-line align-top">
                        <td className="py-1 pr-2">{r.label}</td><td className="py-1 pr-2">{r.expected}</td><td className="py-1 pr-2">{r.actual}</td>
                        <td className="py-1">{r.ok ? "Pass" : "Fail"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ))}
        </section>
      ))}
    </div>
  );
}
