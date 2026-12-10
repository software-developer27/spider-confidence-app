import { Navigate, useNavigate, useParams } from "react-router-dom";
import { backupWorthMentioning, isLadderResolved } from "../../engine/progress";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Page } from "../components/Page";
import { useBackup } from "../useBackup";
import { useScreen } from "../screenText";

export function Stage() {
  const { id } = useParams();
  const { p, data, clock } = useApp();
  const nav = useNavigate();
  const sc = useScreen("A13");
  const backup = useBackup();
  const stage = p.stages.find((s) => s.id === id);
  if (!stage) return <Navigate to="/" replace />;
  const mentionBackup = backupWorthMentioning(p, data, clock);
  const toPlan = isLadderResolved(p, data) && data.plan.boosterDates.length === 0;
  return (
    <Page title={sc.title({ stage: stage.doneText })}>
      <p>{sc.line(0)}</p>
      {mentionBackup ? <p>{sc.line(1)}</p> : null}
      <Button kind="primary" onClick={() => nav(toPlan ? "/plan" : "/next", { replace: true })}>{sc.button("continue")}</Button>
      {mentionBackup ? <Button onClick={backup}>{sc.button("backup")}</Button> : null}
    </Page>
  );
}
