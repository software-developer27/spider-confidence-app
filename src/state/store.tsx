// src/state/store.tsx
// The one place saved data lives while the app runs. Screens never touch storage: they call
// update(fn) with a pure engine function, and the result is saved straight away.
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from "react";
import type { Attempt, ProtocolDefinition, SavedData, StageId } from "../data/protocol.types";
import { realClock, scaledClock, type Clock } from "../engine/clock";
import { fmt, type Vars } from "../engine/format";
import { newSavedData, type Effect } from "../engine/progress";
import { tickAttempt } from "../engine/draft";
import type { ClearVerdict } from "../engine/rules";
import type { StorageAdapter } from "../storage/adapter";
import { localAdapter } from "../storage/localAdapter";
import { memoryAdapter } from "../storage/memoryAdapter";
import { RESULT_VARIANTS, syntheticResult, type ResultVariantId } from "../engine/result";
import { readBoot, type BootConfig } from "./boot";
import { countsOn, milestonesReached } from "../engine/counts";
import { sendCount } from "./counts";
import { presetById } from "./presets";

/** What the result card needs to know about the attempt that just finished. Never saved. */
export interface LastResult {
  attempt: Attempt;
  verdict: ClearVerdict;
  effects: Effect[];
  wasCleared: boolean;      // the step was already cleared before this attempt
  itLeftEarly: boolean;     // "It left" was tapped before the minimum seconds
  newStages: StageId[];
  guess: number | null;
}

export type LoadProblem = null | "corrupt" | "unavailable";

export interface AppState {
  p: ProtocolDefinition;
  data: SavedData;
  clock: Clock;
  boot: BootConfig;
  isPreview: boolean;
  loadProblem: LoadProblem;
  saveFailed: boolean;
  persisted: boolean | null;
  hasSavedAnything: boolean;
  lastResult: LastResult | null;
  setLastResult(r: LastResult | null): void;
  update(fn: (d: SavedData) => SavedData): void;
  replaceAll(d: SavedData): void;
  resetAll(): void;
  dismissProblem(): void;
  /** Preview only: jump the running timer or the wait to its end. */
  previewSkip(what: "timer" | "wait"): void;
  t(key: string, vars?: Vars): string;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}

interface Setup { adapter: StorageAdapter; clock: Clock; data: SavedData; problem: LoadProblem; existed: boolean; boot: BootConfig }

function setup(p: ProtocolDefinition, search: string): Setup {
  const boot = readBoot(search);
  if (boot.mode === "preview") {
    const base = realClock;
    const clock = scaledClock({ speed: boot.speed, start: boot.at ? new Date(boot.at) : base.now() }, base);
    const preset = presetById(boot.preset);
    const built = preset.build(p, clock.now().toISOString(), clock.tz());
    const adapter = memoryAdapter(built);
    return { adapter, clock, data: built ?? newSavedData(p, clock), problem: null, existed: built !== null, boot };
  }
  const adapter = localAdapter(p);
  const loaded = adapter.load();
  const clock = realClock;
  if (loaded.kind === "ok") return { adapter, clock, data: loaded.data, problem: null, existed: true, boot };
  return {
    adapter, clock, data: newSavedData(p, clock), existed: false, boot,
    problem: loaded.kind === "corrupt" ? "corrupt" : loaded.kind === "unavailable" ? "unavailable" : null,
  };
}

export function AppProvider({ p, search, children }: { p: ProtocolDefinition; search: string; children: ReactNode }) {
  const init = useRef<Setup | null>(null);
  if (init.current === null) {
    const s = setup(p, search);
    // A phone that slept through the end of a timer is brought up to date once, here.
    s.data = tickAttempt(p, s.data, s.clock);
    init.current = s;
  }
  const s0 = init.current;
  const dataRef = useRef<SavedData>(s0.data);
  const [data, setData] = useState<SavedData>(s0.data);
  const [saved, setSaved] = useState(s0.existed);
  const [problem, setProblem] = useState<LoadProblem>(s0.problem);
  const [saveFailed, setSaveFailed] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [lastResult, setLastResult] = useState<LastResult | null>(() => {
    const id = s0.boot.mode === "preview" ? s0.boot.result : null;
    return id && (RESULT_VARIANTS as readonly string[]).includes(id) ? syntheticResult(p, id as ResultVariantId) : null;
  });
  const askedPersist = useRef(false);
  const { adapter, clock, boot } = s0;

  const commit = useCallback((next: SavedData) => {
    dataRef.current = next;
    setData(next);
    setSaved(true);
    const r = adapter.save(next);
    setSaveFailed(!r.ok);
    if (r.ok && !askedPersist.current) {
      askedPersist.current = true;
      void adapter.requestPersistence().then(setPersisted);
    }
  }, [adapter]);

  const update = useCallback((fn: (d: SavedData) => SavedData) => {
    const before = dataRef.current;
    const next = fn(before);
    if (next === before) return;
    commit(next);
    // Anonymous step counts: only on the live app, never in preview or while developing.
    if (boot.mode === "live" && !import.meta.env.DEV && countsOn(next)) {
      for (const name of milestonesReached(p, before, next)) sendCount(name);
    }
  }, [commit, boot.mode, p]);

  const replaceAll = useCallback((d: SavedData) => { setProblem(null); commit(d); }, [commit]);

  const resetAll = useCallback(() => {
    adapter.clear();
    const fresh = newSavedData(p, clock);
    dataRef.current = fresh;
    setData(fresh);
    setSaved(false);
    setProblem(null);
    setSaveFailed(false);
    setLastResult(null);
  }, [adapter, clock, p]);

  const previewSkip = useCallback((what: "timer" | "wait") => {
    if (boot.mode !== "preview") return;
    update((d) => {
      const dr = d.draft;
      if (!dr) return d;
      const now = clock.now();
      if (what === "timer" && (dr.phase === "timer" || dr.phase === "paused")) {
        return tickAttempt(p, { ...d, draft: { ...dr, phase: "timer", timerEndsAt: now.toISOString(), pausedRemainingMs: null } }, clock);
      }
      if (what === "wait" && dr.phase === "waiting" && dr.endedAt) {
        const back = new Date(Date.parse(dr.endedAt) - p.rules.limits.waitBeforeRatingSeconds * 1000 - 1000).toISOString();
        return { ...d, draft: { ...dr, endedAt: back } };
      }
      return d;
    });
  }, [boot.mode, clock, p, update]);

  // Preview can be driven from the Inspector page around it.
  useEffect(() => {
    if (boot.mode !== "preview") return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const m = e.data as { type?: string; what?: "timer" | "wait" } | null;
      if (m && m.type === "scw-skip" && (m.what === "timer" || m.what === "wait")) previewSkip(m.what);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [boot.mode, previewSkip]);

  // Two tabs open on the same notes: pick up the other tab's save instead of overwriting it.
  useEffect(() => {
    if (boot.mode !== "live") return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== "scw") return;
      // Erased in the other tab: forget the notes here too, or the next save would write them back.
      if (e.newValue === null) {
        const fresh = newSavedData(p, clock);
        dataRef.current = fresh; setData(fresh); setSaved(false); setLastResult(null);
        return;
      }
      const res = adapter.load();
      if (res.kind === "ok") { dataRef.current = res.data; setData(res.data); setSaved(true); }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [adapter, boot.mode, clock, p]);

  const t = useCallback((key: string, vars?: Vars) => fmt(p.strings[key] ?? key, vars), [p]);

  const value = useMemo<AppState>(() => ({
    p, data, clock, boot, isPreview: boot.mode === "preview", loadProblem: problem, saveFailed, persisted,
    hasSavedAnything: saved, lastResult, setLastResult, update, replaceAll, resetAll,
    dismissProblem: () => setProblem(null), previewSkip, t,
  }), [p, data, clock, boot, problem, saveFailed, persisted, saved, lastResult, update, replaceAll, resetAll, previewSkip, t]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
