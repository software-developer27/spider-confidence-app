// src/ui/screenText.ts
// Screens never hold their own wording. This reads a screen's title, lines, buttons and variants from
// protocol.ts, so what the Inspector shows is exactly what a person sees.
import type { ScreenDef, ScreenId, ScreenVariant } from "../data/protocol.types";
import { fmt, type Vars } from "../engine/format";
import { useApp } from "../state/store";

export interface ScreenText {
  def: ScreenDef;
  title(vars?: Vars): string;
  line(i: number, vars?: Vars): string;
  button(id: string, vars?: Vars): string;
  variant(id: string): ScreenVariant;
  vTitle(id: string, vars?: Vars): string;
  vLine(id: string, i: number, vars?: Vars): string;
}

export function useScreen(id: ScreenId): ScreenText {
  const { p } = useApp();
  const def = p.screens.find((s) => s.id === id);
  if (!def) throw new Error(`Screen ${id} is not in protocol.ts`);
  const variant = (vid: string): ScreenVariant => {
    const v = def.variants.find((x) => x.id === vid);
    if (!v) throw new Error(`Screen ${id} has no variant ${vid}`);
    return v;
  };
  return {
    def,
    title: (vars) => fmt(def.title, vars),
    line: (i, vars) => fmt(def.lines[i] ?? "", vars),
    button: (bid, vars) => {
      const b = def.buttons.find((x) => x.id === bid);
      if (!b) throw new Error(`Screen ${id} has no button ${bid}`);
      return fmt(b.label, vars);
    },
    variant,
    vTitle: (vid, vars) => fmt(variant(vid).title, vars),
    vLine: (vid, i, vars) => fmt(variant(vid).lines[i] ?? "", vars),
  };
}
