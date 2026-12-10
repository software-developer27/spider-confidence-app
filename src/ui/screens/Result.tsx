import { Navigate, useNavigate } from "react-router-dom";
import { formatDuration, fmt } from "../../engine/format";
import { afterResult, resultVariant } from "../../engine/result";
import { getStep } from "../../engine/lookup";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Page } from "../components/Page";
import { useScreen } from "../screenText";

export function Result() {
  const { p, lastResult, t } = useApp();
  const nav = useNavigate();
  const sc = useScreen("A9");
  const a6 = useScreen("A6");
  if (!lastResult) return <Navigate to="/" replace />;
  const r = lastResult;
  const step = getStep(p, r.attempt.rungId);
  const id = resultVariant(r);
  const vars = {
    n: step.number,
    seconds: formatDuration(p.strings, r.attempt.actualSeconds),
    peak: r.attempt.peakFear ?? "",
  };
  const positive = id === "cleared" || id === "clearedTwo";
  return (
    <Page title={sc.vTitle(id, vars)}>
      <Card tone={positive ? "soft" : "plain"}>
        <p className="text-lg">{sc.vLine(id, 0, vars)}</p>
        {r.guess !== null && r.attempt.peakFear !== null ? (
          <p className="mt-3 text-muted">{fmt(t("guess.shown"), { guess: r.guess, peak: r.attempt.peakFear })}</p>
        ) : null}
      </Card>
      <Button kind="primary" onClick={() => nav(afterResult(r), { replace: true })}>{sc.button("continue")}</Button>
      {id === "stopped" && step.easier ? (
        <Button onClick={() => nav(`/step/${r.attempt.rungId}`, { state: { variant: "easier" } })}>
          {a6.button("easier")}
        </Button>
      ) : null}
    </Page>
  );
}
