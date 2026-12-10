import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import type { BoosterVariation } from "../../data/protocol.types";
import { buildBoosterIcs, defaultBoosterDates, defaultBoosterVariations } from "../../engine/booster";
import { isIsoDay, localDay } from "../../engine/format";
import { isLadderResolved, markIcsDownloaded, savePlan } from "../../engine/progress";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { ChoiceRow } from "../components/Chips";
import { Page } from "../components/Page";
import { saveTextFile } from "../download";
import { useScreen } from "../screenText";

export function Plan() {
  const { p, data, clock, update, t } = useApp();
  const nav = useNavigate();
  const sc = useScreen("A14");
  const today = localDay(clock.now(), clock.tz());
  const saved = data.plan.boosterDates.length > 0;
  const [dates, setDates] = useState<string[]>(saved ? data.plan.boosterDates : defaultBoosterDates(p, today));
  const [vars, setVars] = useState<BoosterVariation[]>(saved ? data.plan.boosterVariations : defaultBoosterVariations(p));
  if (!isLadderResolved(p, data)) return <Navigate to="/ladder" replace />;

  const valid = dates.every(isIsoDay);
  const download = (plan = { ...data.plan, boosterDates: dates, boosterVariations: vars }) =>
    saveTextFile("spider-workbook-booster-dates.ics", buildBoosterIcs(p, plan, clock), "text/calendar");

  const save = () => {
    if (!valid) return;
    update((d) => markIcsDownloaded(savePlan(p, d, dates, vars, clock), clock));
    download();
    nav("/finish", { replace: true });
  };

  return (
    <Page title={sc.title()}>
      <p>{sc.line(0)}</p>
      <p>{sc.line(1)}</p>
      <p className="font-medium">{sc.line(2)}</p>
      {dates.map((d, i) => (
        <Card key={i} className="space-y-3">
          <div>
            <label htmlFor={`bd-${i}`} className="block font-medium">{t("plan.dateLabel", { i: i + 1 })}</label>
            <input
              id={`bd-${i}`} type="date" value={d} min={today}
              onChange={(e) => setDates(dates.map((x, j) => (j === i ? e.target.value : x)))}
              className="mt-1 min-h-tap w-full rounded-xl border-2 border-edge bg-card px-3 text-ink"
            />
          </div>
          <ChoiceRow<BoosterVariation>
            label={t("plan.variation")} columns={1} value={vars[i] ?? "newPlace"}
            onChange={(v) => setVars(vars.map((x, j) => (j === i ? v : x)))}
            options={p.rules.booster.variations.map((v) => ({ id: v, label: t(`booster.${v}`) }))}
          />
        </Card>
      ))}
      <Button kind="primary" disabled={!valid} onClick={save}>{sc.button("save")}</Button>
      {saved ? <Button onClick={() => download()}>{sc.button("download")}</Button> : null}
    </Page>
  );
}
