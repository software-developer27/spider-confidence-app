import { useNavigate } from "react-router-dom";
import { fmt } from "../../engine/format";
import { confidenceDue, isFinished, nextStep, realLifeStep, stepCounts } from "../../engine/progress";
import { discardDraft } from "../../engine/draft";
import { getStep } from "../../engine/lookup";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Page } from "../components/Page";
import { useScreen } from "../screenText";

export function Home() {
  const { p, data, clock, t, update } = useApp();
  const nav = useNavigate();
  const sc = useScreen("A0");
  const started = data.profile.safetyAcceptedAt !== null;

  if (!started) {
    return (
      <Page title={sc.title()}>
        <p>{sc.line(0)}</p>
        <p className="text-muted">{sc.line(1)}</p>
        <Card tone="soft"><p className="font-medium">{sc.line(2)}</p><p className="mt-1">{sc.line(3)}</p></Card>
        <div className="space-y-3">
          <Button kind="primary" onClick={() => nav("/welcome")}>{sc.button("start")}</Button>
          <Button onClick={() => nav("/finder")}>{sc.button("finder")}</Button>
        </div>
        <p className="text-sm text-muted">{p.safety.evidenceLine}</p>
      </Page>
    );
  }

  const due = confidenceDue(p, data, clock);
  const next = nextStep(p, data);
  const nextDef = next ? getStep(p, next) : null;
  const spot = realLifeStep(p, data);
  const finished = isFinished(p, data);
  const counts = stepCounts(p, data);

  return (
    <Page title={sc.title()}>
      {data.draft ? (
        <Card tone="warn">
          <h2 className="text-lg font-semibold">{t("home.resumeTitle")}</h2>
          <p className="mt-1">{t("home.resumeBody")}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button kind="primary" onClick={() => nav("/practice")}>{t("home.resume")}</Button>
            <Button onClick={() => update(discardDraft)}>{t("home.discard")}</Button>
          </div>
        </Card>
      ) : null}

      {due && !data.draft ? (
        <Card tone="soft">
          <h2 className="text-lg font-semibold">{sc.vTitle("checkDue")}</h2>
          <p className="mt-1">{sc.vLine("checkDue", 0)}</p>
          <div className="mt-3"><Button kind="primary" onClick={() => nav("/check")}>{sc.button("check")}</Button></div>
        </Card>
      ) : null}

      {finished ? (
        <Card tone="soft">
          <h2 className="text-lg font-semibold">{sc.vTitle("finished")}</h2>
          <p className="mt-1">{sc.vLine("finished", 0)}</p>
          <div className="mt-3 grid gap-2"><Button kind="primary" onClick={() => nav("/finish")}>{t("home.finishedOpen")}</Button></div>
        </Card>
      ) : nextDef && !data.draft ? (
        <Card>
          <h2 className="text-lg font-semibold">{sc.vTitle("returning")}</h2>
          <p className="mt-1">{sc.vLine("returning", 0, { n: nextDef.number, title: nextDef.title })}</p>
          <div className="mt-3">
            <Button kind="primary" onClick={() => nav(nextDef.kind === "plan" ? "/plan" : `/step/${nextDef.id}`)}>
              {sc.button("continue", { n: nextDef.number })}
            </Button>
          </div>
        </Card>
      ) : null}

      <p className="text-muted">{fmt(t("home.stepsCleared"), { cleared: counts.cleared, of: counts.of })}</p>

      <div className="space-y-3">
        {spot && !data.draft ? (
          <Button onClick={() => nav(`/step/${spot}`, { state: { spotted: true } })}>{sc.button("spotted")}</Button>
        ) : null}
        <Button onClick={() => nav("/finder")}>{sc.button("finder")}</Button>
      </div>
      {spot && !data.draft ? <p className="text-sm text-muted">{sc.vLine("spotted", 0, { n: getStep(p, spot).number })}</p> : null}
      <Card tone="soft"><p>{sc.line(2)}</p></Card>
    </Page>
  );
}
