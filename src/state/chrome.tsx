// src/state/chrome.tsx
// Some screens (the running timer, the wait before rating) must show nothing but what they need:
// no menu, no footer, no banners. They switch the surrounding chrome off while they are on screen.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

interface ChromeState { hidden: boolean; setHidden(v: boolean): void }
const Ctx = createContext<ChromeState>({ hidden: false, setHidden: () => undefined });

export function ChromeProvider({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState(false);
  return <Ctx.Provider value={{ hidden, setHidden }}>{children}</Ctx.Provider>;
}

export const useChrome = () => useContext(Ctx);

/** Call at the top of a screen that wants a bare page. */
export function useBarePage(on = true) {
  const { setHidden } = useChrome();
  useEffect(() => {
    setHidden(on);
    return () => setHidden(false);
  }, [on, setHidden]);
}
