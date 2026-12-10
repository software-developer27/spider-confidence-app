import { useEffect, useMemo, useRef, useState } from "react";
import { presets } from "../../state/presets";
import { Button } from "../components/Button";
import type { LiveView } from "./screenMap";

export type PretendTime = "now" | "morning" | "afternoon" | "evening" | "night";
const HOURS: Record<Exclude<PretendTime, "now">, [number, number]> = {
  morning: [9, 0], afternoon: [14, 0], evening: [19, 30], night: [23, 30],
};

function atIso(when: PretendTime): string | null {
  if (when === "now") return null;
  const [h, m] = HOURS[when];
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

export function PhoneFrame({ view, speed, when, nonce }: { view: LiveView; speed: number; when: PretendTime; nonce: number }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [path, setPath] = useState(view.route);
  const [foreign, setForeign] = useState(0);
  const src = useMemo(() => {
    const url = new URL("./", window.location.href);
    url.search = "";
    url.hash = "";
    const q = new URLSearchParams({ mode: "preview", preset: view.preset, speed: String(speed) });
    const at = atIso(when);
    if (at) q.set("at", at);
    if (view.result) q.set("result", view.result);
    return `${url.toString()}?${q.toString()}#${view.route}`;
  // nonce forces a fresh load, so "Start again" always restarts from the prepared state
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.preset, view.route, view.result, speed, when, nonce]);

  useEffect(() => { setPath(view.route); }, [src, view.route]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as { type?: string; path?: string } | null;
      if (m && m.type === "scw-route" && typeof m.path === "string") setPath(m.path);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Counts what the preview fetched from any other site. It should always read zero.
  useEffect(() => {
    const id = window.setInterval(() => {
      try {
        const w = frame.current?.contentWindow;
        if (!w) return;
        const mine = window.location.origin;
        const n = w.performance.getEntriesByType("resource").filter((r) => {
          try { return new URL(r.name).origin !== mine; } catch { return false; }
        }).length;
        setForeign(n);
      } catch { /* cross-origin frame: cannot read, so say nothing */ }
    }, 1000);
    return () => window.clearInterval(id);
  }, [src]);

  const skip = (what: "timer" | "wait") => frame.current?.contentWindow?.postMessage({ type: "scw-skip", what }, window.location.origin);
  const preset = presets.find((p) => p.id === view.preset);

  return (
    <div className="space-y-3">
      <div className="mx-auto w-[375px] max-w-full overflow-hidden rounded-[2rem] border-[10px] border-ink bg-paper shadow-sm">
        <iframe
          ref={frame} key={src} src={src} title={`Preview of ${view.route}`}
          className="block h-[680px] w-full border-0 bg-paper"
        />
      </div>
      <div className="space-y-1 text-sm">
        <p><span className="font-medium">Showing:</span> <code>{path}</code></p>
        {preset ? <p className="text-muted"><span className="font-medium text-ink">Starting state:</span> {preset.label}. {preset.what}</p> : null}
        <p aria-live="polite"><span className="font-medium">Requests the preview made to other sites:</span> <span className="tabular">{foreign}</span></p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => skip("timer")}>Skip to the end of the timer</Button>
        <Button onClick={() => skip("wait")}>Skip the 20-second wait</Button>
      </div>
    </div>
  );
}
