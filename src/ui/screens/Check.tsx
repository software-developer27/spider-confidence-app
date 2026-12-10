import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import type { CheckpointKind, Rating } from "../../data/protocol.types";
import { addCheckpoint, baselineCheckpoint, confidenceDue, latestCheckpoint } from "../../engine/progress";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Page } from "../components/Page";
import { RatingPad } from "../components/RatingPad";
import { useScreen } from "../screenText";

type Answers = [Rating | null, Rating | null, Rating | null];

/** The three confidence questions: one at a time, each skippable, never straight after practice. */
export function Check() {
  const { p, data, clock, update, t } = useApp();
  const nav = useNavigate();
  const a4 = useScreen("A4");
  const intro = useScreen("check");
  const [kind] = useState<CheckpointKind | null>(() => confidenceDue(p, data, clock));
  const [step, setStep] = useState(kind === "baseline" ? 1 : 0); // 0 = intro, 1..3 = questions, 4 = compare
  const [answers, setAnswers] = useState<Answers>([null, null, null]);
  const [picked, setPicked] = useState<Rating | null>(null);

  if (kind === null && step !== 4) return <Navigate to="/" replace />;

  const items = p.confidenceItems;
  const save = (finalAnswers: Answers) => {
    update((d) => addCheckpoint(p, d, kind ?? "stage", {
      confLook: finalAnswers[0], confRoom: finalAnswers[1], confAvoided: finalAnswers[2],
    }, clock));
    if (kind === "baseline") nav("/ladder"); else setStep(4);
  };
  const advance = (value: Rating | null) => {
    const next = answers.map((a, i) => (i === step - 1 ? value : a)) as Answers;
    setAnswers(next);
    setPicked(null);
    if (step === 3) save(next); else setStep(step + 1);
  };

  if (step === 0) {
    return (
      <Page title={intro.title()}>
        <p>{intro.line(0)}</p>
        <Button kind="primary" onClick={() => setStep(1)}>{intro.button("continue")}</Button>
      </Page>
    );
  }

  if (step === 4) {
    const start = baselineCheckpoint(data);
    const now = latestCheckpoint(data);
    const show = (v: Rating | null | undefined) => (v === null || v === undefined ? t("compare.dash") : String(v));
    return (
      <Page title={a4.vTitle("compare")}>
        <p className="text-muted">{a4.line(0)}</p>
        <Card>
          <table className="w-full text-left">
            <thead>
              <tr className="text-sm text-muted">
                <th scope="col" className="pb-2 font-medium">{t("table.item")}</th>
                <th scope="col" className="pb-2 font-medium">{t("compare.start")}</th>
                <th scope="col" className="pb-2 font-medium">{t("compare.now")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={it.id} className="border-t border-line align-top">
                  <th scope="row" className="py-2 pr-2 font-normal">{t(`confidence.short.${it.id}`)}</th>
                  <td className="py-2 tabular">{show(i === 0 ? start?.confLook : i === 1 ? start?.confRoom : start?.confAvoided)}</td>
                  <td className="py-2 tabular">{show(i === 0 ? now?.confLook : i === 1 ? now?.confRoom : now?.confAvoided)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Button kind="primary" onClick={() => nav("/")}>{a4.button("done")}</Button>
      </Page>
    );
  }

  const item = items[step - 1];
  if (!item) return <Navigate to="/" replace />;
  return (
    <Page title={a4.title()}>
      <p className="text-muted">{a4.line(0)}</p>
      <p className="text-sm text-muted" aria-live="polite">{a4.line(2, { i: step })}</p>
      <h2 className="text-lg font-medium">{item.question}</h2>
      <RatingPad label={item.question} value={picked} onChange={setPicked} low={item.lowLabel} high={item.highLabel} />
      <p className="text-sm text-muted">{a4.line(1)}</p>
      <Button kind="primary" disabled={picked === null} onClick={() => advance(picked)}>
        {step === 3 ? a4.button("done") : a4.button("continue")}
      </Button>
      <div className="text-center"><Button kind="link" onClick={() => advance(null)}>{a4.button("skip")}</Button></div>
    </Page>
  );
}
