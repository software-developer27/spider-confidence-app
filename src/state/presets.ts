// src/state/presets.ts
// Prepared states for Preview. Each one is built by feeding real attempts through the real engine,
// so a preset can never show something the rules would not allow.
import type { PracticeRungId, ProtocolDefinition, Rating, SavedData } from "../data/protocol.types";
import { fixedClock } from "../engine/clock";
import { acceptSafety, addCheckpoint, newSavedData, savePlan, setHelpers } from "../engine/progress";
import { defaultBoosterDates, defaultBoosterVariations } from "../engine/booster";
import { localDay } from "../engine/format";
import { replay, type ScenarioAttempt } from "../engine/scenarios";
import { startAttempt } from "../engine/draft";

export interface Preset {
  id: string;
  label: string;
  what: string;            // plain sentence for the Inspector
  route: string;           // where the phone frame opens
  build(p: ProtocolDefinition, nowIso: string, tz: number): SavedData | null;
}

/** A moment on the local day `daysAgo` days before now, at hh:mm local time, as an ISO string. */
function localAt(nowIso: string, tz: number, daysAgo: number, hh: number, mm = 0): string {
  const [y, m, d] = localDay(new Date(nowIso), tz).split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d - daysAgo, hh, mm) + tz * 60000).toISOString();
}

const cp = (n: Rating) => ({ confLook: n, confRoom: n, confAvoided: n });

function onboard(data: SavedData, firstAt: string): SavedData {
  const early = fixedClock(new Date(Date.parse(firstAt) - 15 * 60000).toISOString());
  let d = acceptSafety(data, early);
  d = setHelpers(d, ["lookAway", "phone"]);
  return { ...d, checkpoints: [{
    checkpointId: "c-baseline", kind: "baseline", takenAt: early.now().toISOString(), ...cp(3), confAvoided: 2, stagesDone: 0,
  }, ...d.checkpoints] };
}

const step = (
  rung: PracticeRungId, at: string, peak: Rating | null, extra: Partial<ScenarioAttempt> = {},
): ScenarioAttempt => ({ rung, at, peak, ...extra });

function climb(nowIso: string, tz: number, rungs: PracticeRungId[], firstDay: number): ScenarioAttempt[] {
  return rungs.map((r, i) => step(r, localAt(nowIso, tz, Math.max(1, firstDay - Math.floor(i / 3)), 9, (i % 3) * 8), 2 + (i % 2) as Rating, {
    place: r === "R9" ? "outdoors" : "home",
  }));
}

function made(p: ProtocolDefinition, tz: number, startAt: PracticeRungId, attempts: ScenarioAttempt[]): SavedData {
  const r = replay(p, { startAt, tz, attempts });
  return onboard(r.data, attempts[0]?.at ?? "2026-03-02T09:00:00.000Z");
}

export const presets: Preset[] = [
  {
    id: "fresh", label: "Brand new visitor", route: "/",
    what: "Nothing is saved yet. The homepage, the free Starting Step Finder and the first-time flow.",
    build: () => null,
  },
  {
    id: "ready", label: "Safety done, ready to start", route: "/ladder",
    what: "The safety ticks, helpers and first three questions are done. Step 1 is open and nothing has been practised.",
    build: (p, now, tz) => {
      return onboard(newSavedData(p, fixedClock(now, tz)), now);
    },
  },
  {
    id: "safetyDone", label: "Safety ticked, first questions not yet asked", route: "/check",
    what: "The three ticks and helpers are done. The first three confidence questions come next.",
    build: (p, now, tz) => {
      const early = fixedClock(now, tz);
      return setHelpers(acceptSafety(newSavedData(p, early), early), ["lookAway"]);
    },
  },
  {
    id: "oneTry", label: "One try on step 2, not yet cleared", route: "/step/R2",
    what: "One attempt rated 6 yesterday. Shows the step card with a history and the backup reminder.",
    build: (p, now, tz) => made(p, tz, "R2", [step("R2", localAt(now, tz, 1, 9), 6)]),
  },
  {
    id: "nearStuck", label: "Five tries on step 2, one more shows the stuck screen", route: "/step/R2",
    what: "Five counted attempts, none cleared. Start another, rate it above 4, and the stuck screen appears.",
    build: (p, now, tz) => made(p, tz, "R2", [
      step("R2", localAt(now, tz, 2, 9, 0), 6), step("R2", localAt(now, tz, 2, 9, 8), 6), step("R2", localAt(now, tz, 2, 9, 16), 5),
      step("R2", localAt(now, tz, 1, 9, 0), 6), step("R2", localAt(now, tz, 1, 9, 8), 5),
    ]),
  },
  {
    id: "checkDue", label: "Stage 1 done, check-in due", route: "/",
    what: "Steps 1 to 4 are cleared on an earlier day. The three confidence questions are due at the next session start.",
    build: (p, now, tz) => made(p, tz, "R1", climb(now, tz, ["R1", "R2", "R3", "R4"], 3)),
  },
  {
    id: "realLife", label: "Real-life steps open", route: "/step/R5",
    what: "Steps 1 to 4 cleared and the check-in done. Step 5 needs a real spider: shows No spider today and the stand-in clip.",
    build: (p, now, tz) => {
      const d = made(p, tz, "R1", climb(now, tz, ["R1", "R2", "R3", "R4"], 4));
      return addCheckpoint(p, d, "stage", cp(5), fixedClock(localAt(now, tz, 1, 10)));
    },
  },
  {
    id: "variation", label: "Step 8 cleared at home in the morning", route: "/step/R9",
    what: "Step 9 must differ from step 8 in the spider, the place or the time of day. Try it at home in the morning with the same spider, then change one thing.",
    build: (p, now, tz) => {
      const early = climb(now, tz, ["R4", "R5", "R6", "R7"], 4);
      const r8 = step("R8", localAt(now, tz, 1, 9, 0), 2, { place: "home" });
      const d = made(p, tz, "R4", [...early, r8]);
      return addCheckpoint(p, d, "stage", cp(5), fixedClock(localAt(now, tz, 1, 10)));
    },
  },
  {
    id: "planOpen", label: "Steps 1 to 11 done, booster plan open", route: "/plan",
    what: "Every practice step is cleared or left open. The booster plan screen opens.",
    build: (p, now, tz) => {
      let d = made(p, tz, "R1", climb(now, tz, ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9", "R10", "R11"], 12));
      for (const k of ["stage", "final"] as const) d = addCheckpoint(p, d, k, cp(6), fixedClock(localAt(now, tz, 1, 10)));
      return d;
    },
  },
  {
    id: "finished", label: "Finished, plan saved", route: "/finish",
    what: "The ladder is finished and the booster dates are saved. The finish screen and a full practice summary.",
    build: (p, now, tz) => {
      let d = made(p, tz, "R1", climb(now, tz, ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9", "R10", "R11"], 12));
      for (const k of ["stage", "final"] as const) d = addCheckpoint(p, d, k, cp(7), fixedClock(localAt(now, tz, 1, 10)));
      const today = localDay(new Date(now), tz);
      return savePlan(p, d, defaultBoosterDates(p, today), defaultBoosterVariations(p), fixedClock(now, tz));
    },
  },
];


const minutesAgo = (nowIso: string, n: number) => new Date(Date.parse(nowIso) - n * 60000).toISOString();

/** A ready workbook with an attempt already under way, started `ago` seconds ago. */
function withDraft(p: ProtocolDefinition, now: string, tz: number, ago: number, patch: (d: SavedData) => SavedData): SavedData {
  const ready = onboard(newSavedData(p, fixedClock(now, tz)), now);
  const started = startAttempt(
    p, ready, { rungId: "R2", variant: "full", source: "screen", place: "home", helpersUsed: ["lookAway"], expectedFear: null },
    fixedClock(new Date(Date.parse(now) - ago * 1000).toISOString(), tz),
  );
  return patch(started);
}

export const morePresets: Preset[] = [
  {
    id: "timerRunning", label: "A timer is running", route: "/practice",
    what: "Step 2 has just started: the bare countdown with Pause and Stop, and nothing else on screen.",
    build: (p, now, tz) => withDraft(p, now, tz, 0, (d) => d),
  },
  {
    id: "waiting", label: "Timer just ended, 20-second wait", route: "/practice",
    what: "The timer ended a moment ago. The wait before the rating opens.",
    build: (p, now, tz) => withDraft(p, now, tz, 62, (d) => ({
      ...d, draft: d.draft && { ...d.draft, phase: "waiting", endedAt: minutesAgo(now, 0.05), endState: "completed", actualSeconds: 60, timerEndsAt: null },
    })),
  },
  {
    id: "rating", label: "Rating is open", route: "/practice",
    what: "The wait is over. One-tap 0 to 10, with a skip option and an optional note.",
    build: (p, now, tz) => withDraft(p, now, tz, 120, (d) => ({
      ...d, draft: d.draft && { ...d.draft, phase: "rating", endedAt: minutesAgo(now, 1), endState: "completed", actualSeconds: 60, timerEndsAt: null },
    })),
  },
  {
    id: "stuckScreen", label: "Six tries on step 2, stuck screen due", route: "/stuck/R2",
    what: "Six counted attempts, none cleared. The stuck screen with its three choices.",
    build: (p, now, tz) => made(p, tz, "R2", [
      step("R2", localAt(now, tz, 2, 9, 0), 6), step("R2", localAt(now, tz, 2, 9, 8), 6), step("R2", localAt(now, tz, 2, 9, 16), 5),
      step("R2", localAt(now, tz, 1, 9, 0), 6), step("R2", localAt(now, tz, 1, 9, 8), 5), step("R2", localAt(now, tz, 1, 9, 16), 6),
    ]),
  },
  {
    id: "atAttemptCap", label: "Three tries on step 2 this session", route: "/next",
    what: "The attempt limit for this step in one session. Shows the stopping suggestion.",
    build: (p, now, tz) => made(p, tz, "R2", [
      step("R2", minutesAgo(now, 12), 6), step("R2", minutesAgo(now, 8), 6), step("R2", minutesAgo(now, 4), 5),
    ]),
  },
  {
    id: "atTimeCap", label: "A session that has run past 20 minutes", route: "/next",
    what: "The session time limit. Shows the stopping suggestion for the whole session.",
    build: (p, now, tz) => made(p, tz, "R2", [step("R2", minutesAgo(now, 25), 6), step("R2", minutesAgo(now, 4), 6)]),
  },
];

presets.push(...morePresets);

export function presetById(id: string): Preset {
  return presets.find((x) => x.id === id) ?? presets[0] as Preset;
}
