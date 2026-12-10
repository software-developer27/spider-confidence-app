import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { buildNextPracticeIcs } from "../../engine/booster";
import { addDays, formatMinutes, isIsoDay, localDay } from "../../engine/format";
import { getStep } from "../../engine/lookup";
import { attemptsInSession, endSession, nextStep, sessionMinutes } from "../../engine/progress";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Notice } from "../components/Notice";
import { Page } from "../components/Page";
import { saveTextFile } from "../download";
import { useScreen } from "../screenText";

export function End() {
  const { p, data, clock, update, t } = useApp();
  const nav = useNavigate();
  const sc = useScreen("A12");
  const last = data.sessions[data.sessions.length - 1];
  const mine = last ? attemptsInSession(data, last.sessionId) : [];
  const today = localDay(clock.now(), clock.tz());
  const [day, setDay] = useState(addDays(today, p.rules.calendar.nextPracticeAfterDays));
  const [made, setMade] = useState(false);
  const next = nextStep(p, data);
  const stepNumber = next ? getStep(p, next).number : 1;

  const calendar = () => {
    if (!isIsoDay(day)) return;
    saveTextFile("spider-workbook-next-practice.ics", buildNextPracticeIcs(p, day, stepNumber, clock), "text/calendar");
    setMade(true);
  };
  const done = () => {
    if (last) update((d) => endSession(d, last.sessionId, "userDone", clock));
    nav("/", { replace: true });
  };

  return (
    <Page title={sc.title()}>
      <p className="text-lg">{sc.line(0, { attempts: t("count.attempts", { n: mine.length }), minutes: formatMinutes(p.strings, sessionMinutes(mine)) })}</p>
      <div className="space-y-2">
        <label htmlFor="next-day" className="block font-medium">{t("end.dateLabel")}</label>
        <input
          id="next-day" type="date" value={day} min={today} onChange={(e) => setDay(e.target.value)}
          className="min-h-tap w-full rounded-xl border-2 border-edge bg-card px-3 text-ink"
        />
        <p className="text-sm text-muted">{sc.line(1)}</p>
      </div>
      <Button disabled={!isIsoDay(day)} onClick={calendar}>{sc.button("calendar")}</Button>
      {made ? <Notice role="status">{t("end.calendarDone")}</Notice> : null}
      <Button kind="primary" onClick={done}>{sc.button("done")}</Button>
    </Page>
  );
}
