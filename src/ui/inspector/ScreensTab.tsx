import { useState } from "react";
import type { ScreenDef } from "../../data/protocol.types";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { PhoneFrame, type PretendTime } from "./PhoneFrame";
import { Where, WithSlots } from "./bits";
import { viewFor, variantHowTo, type LiveView } from "./screenMap";

function ScreenCard({ sc, show }: { sc: ScreenDef; show(v: LiveView): void }) {
  const main = viewFor(sc.id);
  return (
    <Card className="space-y-4">
      <div>
        <p className="text-sm text-muted">{sc.id}</p>
        <h3 className="text-xl font-semibold">{sc.name}</h3>
        <p className="text-muted"><span className="font-medium text-ink">When: </span>{sc.when}</p>
      </div>
      {main ? <Button kind="primary" block={false} onClick={() => show(main)}>Show this screen in the phone</Button> : null}

      <div className="space-y-1">
        {sc.title ? <p className="text-lg font-semibold"><WithSlots text={sc.title} /></p> : <p className="text-muted">(no title: this screen shows only what it needs)</p>}
        {sc.lines.map((l, i) => <p key={i}><WithSlots text={l} /></p>)}
      </div>

      {sc.buttons.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {sc.buttons.map((b) => (
            <span key={b.id} className={`rounded-lg border-2 px-3 py-1 text-sm ${b.kind === "primary" ? "border-accent bg-accent text-on-accent" : b.kind === "secondary" ? "border-line" : "border-transparent underline"}`}>
              <WithSlots text={b.label} />
            </span>
          ))}
        </div>
      ) : null}

      {sc.variants.length > 0 ? (
        <div className="space-y-3">
          <h4 className="font-semibold">Versions of this screen</h4>
          {sc.variants.map((v) => {
            const view = viewFor(sc.id, v.id);
            const how = variantHowTo[`${sc.id}.${v.id}`];
            return (
              <div key={v.id} className="rounded-xl border border-line p-3 space-y-1">
                <p className="text-sm text-muted">{v.id}</p>
                <p className="font-medium"><WithSlots text={v.title || "(no title)"} /></p>
                {v.lines.map((l, i) => <p key={i}><WithSlots text={l} /></p>)}
                {view ? <Button kind="secondary" block={false} onClick={() => show(view)}>Show in the phone</Button> : null}
                {!view && how ? <p className="text-sm text-muted">How to reach it: {how}</p> : null}
              </div>
            );
          })}
        </div>
      ) : null}
      <Where provenance={sc.provenance} />
    </Card>
  );
}

export function ScreensTab() {
  const { p } = useApp();
  const [view, setView] = useState<LiveView>({ preset: "fresh", route: "/" });
  const [speed, setSpeed] = useState(1);
  const [when, setWhen] = useState<PretendTime>("now");
  const [nonce, setNonce] = useState(0);
  const [selected, setSelected] = useState<string>(p.screens[0]?.id ?? "A0");
  const sc = p.screens.find((s) => s.id === selected) ?? p.screens[0];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="space-y-4">
        <div className="no-print">
          <label htmlFor="screen-pick" className="block font-medium">Screen</label>
          <select
            id="screen-pick" value={selected} onChange={(e) => setSelected(e.target.value)}
            className="mt-1 min-h-tap w-full rounded-xl border-2 border-edge bg-card px-3 text-ink"
          >
            {p.screens.map((s) => <option key={s.id} value={s.id}>{s.id}: {s.name}</option>)}
          </select>
        </div>
        {sc ? <ScreenCard sc={sc} show={(v) => { setView(v); setNonce((n) => n + 1); }} /> : null}
        <details className="no-print rounded-xl border border-line bg-card px-4 py-2">
          <summary className="min-h-tap flex cursor-pointer items-center font-medium">All {p.screens.length} screens in a list</summary>
          <ul className="m-0 list-none space-y-1 p-0 py-2">
            {p.screens.map((s) => (
              <li key={s.id}><Button kind="link" block={false} onClick={() => setSelected(s.id)}>{s.id}: {s.name}</Button></li>
            ))}
          </ul>
        </details>
      </div>

      <aside className="no-print space-y-3 lg:sticky lg:top-4 lg:self-start" aria-label="Phone preview">
        <h3 className="text-lg font-semibold">Phone preview</h3>
        <p className="text-sm text-muted">A real copy of the app with its own memory. Nothing you do here touches your own notes.</p>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="pv-speed" className="block text-sm font-medium">Clock speed</label>
            <select id="pv-speed" value={speed} onChange={(e) => { setSpeed(Number(e.target.value)); setNonce((n) => n + 1); }}
              className="min-h-tap w-full rounded-xl border-2 border-edge bg-card px-2 text-ink">
              <option value={1}>Real time</option><option value={10}>10 times faster</option><option value={60}>60 times faster</option>
            </select>
          </div>
          <div>
            <label htmlFor="pv-time" className="block text-sm font-medium">Pretend it is</label>
            <select id="pv-time" value={when} onChange={(e) => { setWhen(e.target.value as PretendTime); setNonce((n) => n + 1); }}
              className="min-h-tap w-full rounded-xl border-2 border-edge bg-card px-2 text-ink">
              <option value="now">Right now</option><option value="morning">Morning, 09:00</option>
              <option value="afternoon">Afternoon, 14:00</option><option value="evening">Evening, 19:30</option><option value="night">Night, 23:30</option>
            </select>
          </div>
        </div>
        <Button onClick={() => setNonce((n) => n + 1)}>Start this view again</Button>
        <PhoneFrame view={view} speed={speed} when={when} nonce={nonce} />
      </aside>
    </div>
  );
}
