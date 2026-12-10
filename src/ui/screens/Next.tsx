import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { formatMinutes } from "../../engine/format";
import { nextStepId, rungState, getStep } from "../../engine/lookup";
import {
  attemptsInSession, currentSession, endSession, leaveStepOpen,
} from "../../engine/progress";
import type { PracticeRungId } from "../../data/protocol.types";
import { anotherAttemptAllowed, countsTowardLimits } from "../../engine/rules";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Page } from "../components/Page";
import { useScreen } from "../screenText";

export function Next() {
  const { p, data, clock, lastResult, update, t } = useApp();
  const nav = useNavigate();
  const sc = useScreen("A10");
  const [asking, setAsking] = useState(false);
  const rung = lastResult?.attempt.rungId ?? data.attempts[data.attempts.length - 1]?.rungId;
  if (!rung) return <Navigate to="/" replace />;
  const session = currentSession(p, data, clock);
  const mine = session ? attemptsInSession(data, session.sessionId) : [];
  const count = mine.filter((a) => a.rungId === rung && countsTowardLimits(a)).length;
  const verdict = session ? anotherAttemptAllowed(p, session, mine, rung, clock) : ({ allowed: true } as const);
  const capped = !verdict.allowed;
  const state = rungState(data, rung);
  const nextId = nextStepId(p, rung);
  const nextState = nextId ? rungState(data, nextId) : null;
  const resolved = state.status === "cleared" || state.status === "leftOpen";
  const canNext = !!nextId && !!nextState && nextState.status !== "locked" && resolved;
  const nextDef = nextId ? getStep(p, nextId) : null;
  // Never a dead end: an unresolved step can be left open from here, as from the ladder.
  const canLeave = !resolved && !!nextDef && getStep(p, rung).kind === "practice";
  const leave = () => {
    if (!nextDef) return;
    update((d) => leaveStepOpen(p, d, rung as PracticeRungId));
    nav(nextDef.kind === "plan" ? "/plan" : `/step/${nextDef.id}`);
  };

  const done = () => {
    if (session) update((d) => endSession(d, session.sessionId, verdict.allowed ? "userDone" : verdict.cause, clock));
    nav("/end");
  };

  return (
    <Page title={capped ? sc.vTitle(verdict.cause) : sc.title()}>
      <p className="text-lg">
        {capped
          ? sc.vLine(verdict.cause, 0, {
            cap: p.rules.limits.attemptsPerStepPerSession,
            minutes: formatMinutes(p.strings, p.rules.limits.sessionMinutes),
          })
          : sc.line(0, { attempts: t("count.attempts", { n: count }) })}
      </p>
      <div className="space-y-3">
        {canNext && nextDef ? (
          <Button kind="primary" onClick={() => nav(nextDef.kind === "plan" ? "/plan" : `/step/${nextDef.id}`)}>
            {sc.button("next")}
          </Button>
        ) : null}
        {!capped ? <Button kind={canNext ? "secondary" : "primary"} onClick={() => nav(`/step/${rung}`)}>{sc.button("again")}</Button> : null}
        <Button kind={capped && !canNext ? "primary" : "secondary"} onClick={done}>{sc.button("done")}</Button>
        {canLeave ? (
          <div className="text-center"><Button kind="link" aria-expanded={asking} onClick={() => setAsking((v) => !v)}>{t("next.leaveOpen")}</Button></div>
        ) : null}
        {asking ? (
          <div className="rounded-xl bg-accent-soft p-3">
            <p>{t("ladder.leaveOpenAsk")}</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button kind="primary" onClick={leave}>{t("ladder.leaveOpenConfirm")}</Button>
              <Button onClick={() => setAsking(false)}>{t("settings.cancel")}</Button>
            </div>
          </div>
        ) : null}
      </div>
      {capped ? <Card tone="soft"><p>{t("result.counted")}</p></Card> : null}
    </Page>
  );
}
