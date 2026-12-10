import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { dayLabel } from "../../engine/format";
import { isLadderResolved, stepCounts } from "../../engine/progress";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Page } from "../components/Page";
import { useBackup } from "../useBackup";
import { useScreen } from "../screenText";

export function Finish() {
  const { p, data, t } = useApp();
  const nav = useNavigate();
  const sc = useScreen("A15");
  const a14 = useScreen("A14");
  const backup = useBackup();
  const [showDates, setShowDates] = useState(false);
  if (!isLadderResolved(p, data)) return <Navigate to="/ladder" replace />;
  if (data.plan.boosterDates.length === 0) return <Navigate to="/plan" replace />;
  const c = stepCounts(p, data);
  return (
    <Page title={sc.title()}>
      <Card tone="soft">
        <p className="text-lg font-medium">{sc.line(0, { cleared: c.cleared, of: c.of, leftOpen: c.leftOpen })}</p>
        <p className="mt-1">{sc.line(1)}</p>
      </Card>
      <Button kind="primary" onClick={backup}>{sc.button("backup")}</Button>
      <Button onClick={() => setShowDates((s) => !s)} aria-expanded={showDates}>{sc.button("booster")}</Button>
      {showDates ? (
        <Card>
          <ol className="m-0 list-none space-y-2 p-0">
            {data.plan.boosterDates.map((d, i) => (
              <li key={d + i}>
                <span className="font-medium">{dayLabel(d)}</span>
                {data.plan.boosterVariations[i] ? <span className="block text-muted">{t(`booster.${data.plan.boosterVariations[i]}`)}</span> : null}
              </li>
            ))}
          </ol>
        </Card>
      ) : null}
      <Button onClick={() => nav("/progress")}>{sc.button("summary")}</Button>
      <Button kind="link" onClick={() => nav("/plan")}>{a14.button("download")}</Button>
    </Page>
  );
}
