import { Navigate, useNavigate, useParams } from "react-router-dom";
import type { PracticeRungId, StuckChoice } from "../../data/protocol.types";
import { getStep, isPracticeId } from "../../engine/lookup";
import { recordStuckChoice } from "../../engine/progress";
import { stuckCount } from "../../engine/rules";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Page } from "../components/Page";
import { useScreen } from "../screenText";

/** Never a dead end: three real choices, each as easy to take as the others. */
export function Stuck() {
  const { id } = useParams();
  const { p, data, clock, update } = useApp();
  const nav = useNavigate();
  const sc = useScreen("A11");
  if (!id || !isPracticeId(p, id)) return <Navigate to="/" replace />;
  const rung: PracticeRungId = id;
  const step = getStep(p, rung);
  const tries = stuckCount(data.attempts, rung, data.stuckEvents);

  const choose = (choice: StuckChoice) => {
    update((d) => recordStuckChoice(p, d, rung, choice, clock));
    if (choice === "easier") nav(`/step/${rung}`, { replace: true, state: { variant: "easier" } });
    else if (choice === "changeOne") nav(`/step/${rung}`, { replace: true, state: { changeOne: true } });
    else nav("/next", { replace: true });
  };

  return (
    <Page title={sc.title()}>
      <p className="text-lg">{sc.line(0, { tries, n: step.number })}</p>
      <Card>
        <Button onClick={() => choose("easier")}>{sc.button("easier")}</Button>
      </Card>
      <Card>
        <p className="mb-3">{sc.line(1)}</p>
        <Button onClick={() => choose("changeOne")}>{sc.button("changeOne")}</Button>
      </Card>
      <Card tone="soft">
        <p className="mb-3">{sc.line(2)}</p>
        <Button kind="primary" onClick={() => choose("leaveOpen")}>{sc.button("leaveOpen")}</Button>
      </Card>
    </Page>
  );
}
