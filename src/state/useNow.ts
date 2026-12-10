// src/state/useNow.ts
import { useEffect, useState } from "react";
import { useApp } from "./store";

/** Milliseconds since 1970 on the app's clock, refreshed every `everyMs`, and when the tab comes back. */
export function useNow(everyMs = 250): number {
  const { clock } = useApp();
  const [now, setNow] = useState(() => clock.now().getTime());
  useEffect(() => {
    const tick = () => setNow(clock.now().getTime());
    tick();
    const id = window.setInterval(tick, everyMs);
    const onVisible = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
  }, [clock, everyMs]);
  return now;
}
