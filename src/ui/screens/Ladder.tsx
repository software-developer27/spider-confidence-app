import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { PracticeRungId, RungId } from "../../data/protocol.types";
import { formatDuration } from "../../engine/format";
import { getStep } from "../../engine/lookup";
import { chooseStartStep, ladderRows, leaveStepOpen, nextStep } from "../../engine/progress";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Page } from "../components/Page";
import { useScreen } from "../screenText";

export function Ladder() {
  const { p, data, t, update } = useApp();
  const nav = useNavigate();
  const sc = useScreen("A5");
  const rows = ladderRows(p, data);
  const here = nextStep(p, data);
  const hereDef = here ? getStep(p, here) : null;
  const untouched = data.attempts.length === 0;
  const [asking, setAsking] = useState<RungId | null>(null);

  const prevId = (id: RungId): RungId | null => {
    const i = p.steps.findIndex((s) => s.id === id);
    return i > 0 ? (p.steps[i - 1]?.id ?? null) : null;
  };
  const open = (id: RungId) => nav(getStep(p, id).kind === "plan" ? "/plan" : `/step/${id}`);

  return (
    <Page title={sc.title()} lead={sc.line(0)}>
      <p className="text-muted">{sc.line(1)}</p>
      {hereDef ? (
        <Button kind="primary" onClick={() => open(hereDef.id)}>{sc.button("start", { n: hereDef.number })}</Button>
      ) : null}

      {p.stages.map((stage) => (
        <section key={stage.id} aria-labelledby={`st-${stage.id}`} className="space-y-2">
          <h2 id={`st-${stage.id}`} className="text-sm font-semibold uppercase tracking-wide text-muted">
            {t("stage.label", { n: stage.number })}: {stage.name}
          </h2>
          <ol className="space-y-2 p-0 m-0 list-none">
            {stage.stepIds.map((id) => {
              const step = getStep(p, id);
              const row = rows.find((r) => r.stepId === id);
              if (!row) return null;
              const tappable = row.status !== "locked";
              const hold = step.full ? formatDuration(p.strings, step.full.seconds) : null;
              const label = row.here ? t("status.here")
                : row.status === "cleared" ? t("status.cleared")
                : row.status === "leftOpen" ? (row.attempts === 0 ? t("status.skipped") : t("status.leftOpen"))
                : row.status === "open" ? t("status.open")
                : t("status.ahead");
              return (
                <li key={id}>
                  <Card className={row.here ? "border-accent border-2" : ""}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm text-muted">{t("ladder.stepN", { n: step.number })}</p>
                        <h3 className="font-medium">{step.title}</h3>
                        {step.kind === "plan" ? (
                          <p className="text-sm text-muted">{t("ladder.planNote")}</p>
                        ) : (
                          <p className="text-sm text-muted">
                            {t("ladder.yourHold", { hold })} · {step.track === "real" ? t("ladder.trackReal") : t("ladder.trackScreen")}
                            {step.needsRealSpider ? ` · ${t("ladder.realOnly")}` : ""}
                          </p>
                        )}
                      </div>
                      <span className={`shrink-0 rounded-full border px-3 py-1 text-sm ${row.status === "cleared" ? "border-accent bg-accent-soft font-medium" : "border-line"}`}>
                        {row.status === "cleared" ? `✓ ${label}` : label}
                      </span>
                    </div>

                    {tappable ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Button kind="secondary" block={false} onClick={() => open(id)}>{sc.button("open")}</Button>
                        {row.status === "open" && step.kind === "practice" ? (
                          <Button kind="link" block={false} onClick={() => setAsking(asking === id ? null : id)}>
                            {t("ladder.leaveOpen")}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                    {/* Before the first attempt, any of steps 1 to 4 can become the start, even one still ahead. */}
                    {untouched && !row.here && p.rules.start.startableSteps.includes(id as PracticeRungId) ? (
                      <div className="mt-2">
                        <Button kind="link" block={false} onClick={() => update((d) => chooseStartStep(p, d, id as PracticeRungId))}>
                          {t("ladder.startHere")}
                        </Button>
                      </div>
                    ) : null}

                    {asking === id ? (
                      <div className="mt-3 rounded-xl bg-accent-soft p-3">
                        <p>{t("ladder.leaveOpenAsk")}</p>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <Button kind="primary" onClick={() => { update((d) => leaveStepOpen(p, d, id as PracticeRungId)); setAsking(null); }}>
                            {t("ladder.leaveOpenConfirm")}
                          </Button>
                          <Button onClick={() => setAsking(null)}>{t("settings.cancel")}</Button>
                        </div>
                      </div>
                    ) : null}
                    {row.status === "locked" && prevId(id) === here && here ? (
                      <p className="mt-2 text-sm text-muted">{t("ladder.opensAfter", { n: getStep(p, here).number })}</p>
                    ) : null}
                    {row.here && step.needsRealSpider ? <p className="mt-2 text-sm text-muted">{t("ladder.noRealSpider")}</p> : null}
                  </Card>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </Page>
  );
}
