import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { acceptSafety, setShareCounts } from "../../engine/progress";
import { countsOn } from "../../engine/counts";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Page } from "../components/Page";
import { useScreen } from "../screenText";

export function Safety() {
  const { p, data, update, clock, t } = useApp();
  const on = countsOn(data);
  const nav = useNavigate();
  const sc = useScreen("A2");
  const [ticked, setTicked] = useState([false, false, false]);
  const all = ticked.every(Boolean);
  return (
    <Page title={sc.title()} lead={sc.line(0)}>
      <div className="space-y-2">
        {p.safety.ticks.map((text, i) => (
          <label key={i} className={`flex min-h-tap items-start gap-3 rounded-xl border-2 p-3 cursor-pointer ${ticked[i] ? "border-accent bg-accent-soft" : "border-edge bg-card"}`}>
            <input
              type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[var(--accent)]" checked={ticked[i] ?? false}
              onChange={() => setTicked((t) => t.map((v, j) => (j === i ? !v : v)))}
            />
            <span>{text}</span>
          </label>
        ))}
      </div>
      <Card tone="warn">
        <h2 className="font-semibold">{p.safety.checkFirstLabel}</h2>
        <p className="mt-1">{p.safety.checkFirstText}</p>
        <p className="mt-3">{p.safety.watchOnlyText}</p>
      </Card>
      <p className="text-sm text-muted">{p.safety.evidenceLine}</p>
      <p className="text-sm text-muted">
        {on ? t("counts.on") : t("counts.off")}{" "}
        <button type="button" className="-my-3 inline-block py-3 underline underline-offset-2" onClick={() => update((d) => setShareCounts(d, !on))}>
          {on ? t("counts.turnOff") : t("counts.turnOn")}
        </button>
      </p>
      <Button kind="primary" disabled={!all} onClick={() => { update((d) => acceptSafety(d, clock)); nav("/helpers"); }}>
        {sc.button("continue")}
      </Button>
    </Page>
  );
}
