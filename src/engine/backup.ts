// src/engine/backup.ts
// Backups: export, import with validation in plain sentences, and merge. No network, no libraries.
import type {
  Attempt, AttemptDraft, Checkpoint, HelperId, ProtocolDefinition, RungState, RungStatus, SavedData, Session, StuckEvent,
} from "../data/protocol.types";
import type { Clock } from "./clock";
import { isIsoDateTime, isIsoDay } from "./format";
import { resolveUnlocks } from "./progress";

export type ImportResult =
  | { ok: true; data: SavedData }
  | { ok: false; error: string };

const HELPER_IDS: HelperId[] = [
  "lookAway", "phone", "otherPerson", "musicOrTalk", "foodDrink", "doorOpen", "checkRoomFirst", "protectiveGear", "other",
];
const RUNG_STATUS: RungStatus[] = ["locked", "open", "cleared", "leftOpen"];
const ENDSTATES = ["completed", "itLeft30plus", "stoppedEarly"];
const SOURCES = ["screen", "real", "standIn"];
const PLACES = ["home", "outdoors", "avoidedPlace", "other"];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const VARIANT_IDS = ["full", "easier", "varied"];
const STOP_REASONS = ["tooHard", "interrupted", "feltUnwell", "other"];
const SKIP_REASONS = ["tooHardToRate", "interrupted", "other"];
const CLEARED_BY = ["rule", "twoCompletions"];
const STUCK_CHOICES = ["easier", "changeOne", "leaveOpen"];
const BOOSTER_VARIATIONS = ["newPlace", "newTime", "differentSize"];
/** null, missing, or a real ISO date-time. Anything else would crash a screen later. */
const isOptDateTime = (v: unknown): boolean => v === null || v === undefined || isIsoDateTime(v);
const oneOfOrNull = (v: unknown, list: string[]): boolean => v === null || v === undefined || list.includes(v as string);
const isRating = (v: unknown): boolean => v === null || (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 10);

/** The file the person downloads. The four header fields come first so a human can see what it is. */
export function exportBackup(p: ProtocolDefinition, data: SavedData, clock: Clock): string {
  const header = {
    app: "Spider Confidence Workbook",
    blueprint: p.id,
    schemaVersion: p.schemaVersion,
    exportedAt: clock.now().toISOString(),
  };
  // Object.assign keeps the four header fields first. An attempt in progress is never part of a backup.
  const file = Object.assign({}, header, data, { blueprint: p.id, schemaVersion: p.schemaVersion, draft: null });
  return JSON.stringify(file, null, 2);
}

export function backupFileName(clock: Clock, tz: number): string {
  const d = new Date(clock.now().getTime() - tz * 60000).toISOString().slice(0, 10);
  return `spider-workbook-backup-${d}.json`;
}

/** Checks a parsed value is shaped like saved data. Returns a plain sentence for the first problem. */
export function validateShape(p: ProtocolDefinition, v: unknown): string | null {
  if (!isObj(v)) return "This file is not a backup from this workbook.";
  if (v.blueprint !== p.id) return "This file is not from this workbook, so it was not loaded.";
  if (!isNum(v.schemaVersion)) return "This file is not a backup from this workbook.";
  if (v.schemaVersion > p.schemaVersion) {
    return "This backup was made by a newer version of the workbook. Open the newer version to load it.";
  }
  if (!isStr(v.createdAt) || !isIsoDateTime(v.createdAt)) return "This backup is missing its start date, so it was not loaded.";
  if (!isObj(v.profile)) return "This backup is missing the profile section.";
  if (!Array.isArray(v.rungs) || v.rungs.length !== p.steps.length) {
    return "This backup does not have the right number of steps.";
  }
  for (const [i, r] of v.rungs.entries()) {
    const step = p.steps[i];
    if (!isObj(r) || !step || r.rungId !== step.id || !RUNG_STATUS.includes(r.status as RungStatus)) {
      return "One of the steps in this backup could not be read.";
    }
    if (!isNum(r.attemptCount) || r.attemptCount < 0) return "One of the steps in this backup could not be read.";
    if (!isOptDateTime(r.clearedAt) || !oneOfOrNull(r.clearedBy, CLEARED_BY)) return "One of the steps in this backup could not be read.";
    if (r.status === "cleared" && !isIsoDateTime(r.clearedAt)) return "One of the steps in this backup could not be read.";
  }
  if (!isOptDateTime(v.profile.safetyAcceptedAt)) return "This backup is missing the profile section.";
  for (const key of ["attempts", "sessions", "checkpoints", "stuckEvents"] as const) {
    if (!Array.isArray(v[key])) return `This backup is missing its ${key === "stuckEvents" ? "stuck" : key} list.`;
  }
  for (const a of v.attempts as unknown[]) {
    if (!isObj(a) || !isStr(a.attemptId) || !isStr(a.sessionId) || !isIsoDateTime(a.startedAt)) {
      return "One of the attempts in this backup could not be read.";
    }
    if (!p.steps.some((s) => s.id === a.rungId && s.kind === "practice")) return "One of the attempts in this backup could not be read.";
    if (!ENDSTATES.includes(a.endState as string) || !SOURCES.includes(a.source as string) || !PLACES.includes(a.place as string)) {
      return "One of the attempts in this backup could not be read.";
    }
    if (!isNum(a.actualSeconds) || !isNum(a.plannedSeconds) || !isRating(a.peakFear)) {
      return "One of the attempts in this backup could not be read.";
    }
    if (typeof a.cleared !== "boolean" || !Array.isArray(a.helpersUsed) || !isNum(a.pauseCount)
      || !VARIANT_IDS.includes(a.variant as string) || !oneOfOrNull(a.stopReason, STOP_REASONS)
      || !oneOfOrNull(a.ratingSkipReason, SKIP_REASONS) || (a.note !== undefined && !isStr(a.note))
      || (a.expectedFear !== undefined && !isRating(a.expectedFear))
      || (a.differentSpider !== undefined && typeof a.differentSpider !== "boolean")
      || (a.variedBy !== undefined && !Array.isArray(a.variedBy))
      || (a.tzOffsetMinutes !== undefined && !isNum(a.tzOffsetMinutes))) {
      return "One of the attempts in this backup could not be read.";
    }
  }
  // A step marked cleared must have the attempt that cleared it; step 9 compares against that attempt.
  for (const r of v.rungs as Array<Record<string, unknown>>) {
    const practice = p.steps.some((s) => s.id === r.rungId && s.kind === "practice"); // the plan step clears by saving the plan
    if (practice && r.status === "cleared" && !(v.attempts as Array<Record<string, unknown>>).some((a) => a.rungId === r.rungId && a.cleared === true)) {
      return "One of the steps in this backup is marked cleared without the attempt that cleared it.";
    }
  }
  for (const e of v.stuckEvents as unknown[]) {
    if (!isObj(e) || !p.steps.some((s) => s.id === e.rungId && s.kind === "practice") || !isIsoDateTime(e.shownAt)
      || !STUCK_CHOICES.includes(e.choice as string)) {
      return "One of the stuck-screen choices in this backup could not be read.";
    }
  }
  for (const s of v.sessions as unknown[]) {
    if (!isObj(s) || !isStr(s.sessionId) || !isIsoDateTime(s.startedAt) || !Array.isArray(s.attemptIds) || !isOptDateTime(s.endedAt)) {
      return "One of the sessions in this backup could not be read.";
    }
  }
  for (const c of v.checkpoints as unknown[]) {
    if (!isObj(c) || !isStr(c.checkpointId) || !isIsoDateTime(c.takenAt)
      || !isRating(c.confLook) || !isRating(c.confRoom) || !isRating(c.confAvoided)) {
      return "One of the confidence check-ins in this backup could not be read.";
    }
  }
  if (!isObj(v.plan) || !Array.isArray(v.plan.boosterDates)) return "This backup is missing the booster plan.";
  if (!v.plan.boosterDates.every((d) => isIsoDay(d))) return "One of the booster dates in this backup could not be read.";
  if (v.plan.boosterVariations !== undefined && !(Array.isArray(v.plan.boosterVariations)
    && v.plan.boosterVariations.every((x) => BOOSTER_VARIATIONS.includes(x as string)))) {
    return "One of the booster dates in this backup could not be read.";
  }
  if (!isOptDateTime(v.plan.icsDownloadedAt)) return "This backup is missing the booster plan.";
  if (!isObj(v.settings)) return "This backup is missing the settings.";
  if (!isOptDateTime(v.settings.lastBackupAt) || !isOptDateTime(v.settings.backupNudgeDismissedAt)) {
    return "This backup is missing the settings.";
  }
  return null;
}

const PHASES = ["timer", "paused", "waiting", "rating"];
const VARIANTS = ["full", "easier"];

/** An attempt in progress, kept only when every field is sound. Anything doubtful is dropped, not repaired. */
export function readDraft(p: ProtocolDefinition, v: unknown): AttemptDraft | null {
  if (!isObj(v)) return null;
  if (!isStr(v.sessionId) || !isIsoDateTime(v.startedAt)) return null;
  if (!p.steps.some((s) => s.id === v.rungId && s.kind === "practice")) return null;
  if (!VARIANTS.includes(v.variant as string) || !SOURCES.includes(v.source as string) || !PLACES.includes(v.place as string)) return null;
  if (!PHASES.includes(v.phase as string)) return null;
  if (!Array.isArray(v.helpersUsed) || !isRating(v.expectedFear)) return null;
  if (!isNum(v.pauseCount)) return null;
  if (v.timerEndsAt !== null && !(isStr(v.timerEndsAt) && isIsoDateTime(v.timerEndsAt))) return null;
  if (v.pausedRemainingMs !== null && !isNum(v.pausedRemainingMs)) return null;
  if (v.phase === "paused" && v.pausedRemainingMs === null) return null;
  if (v.phase === "timer" && v.timerEndsAt === null) return null;
  const endedAt = v.endedAt === undefined ? null : v.endedAt;
  if (endedAt !== null && !(isStr(endedAt) && isIsoDateTime(endedAt))) return null;
  if ((v.phase === "waiting" || v.phase === "rating") && endedAt === null) return null;
  const endState = v.endState === undefined ? null : v.endState;
  if (endState !== null && !ENDSTATES.includes(endState as string)) return null;
  const actualSeconds = v.actualSeconds === undefined ? null : v.actualSeconds;
  if (actualSeconds !== null && !isNum(actualSeconds)) return null;
  return {
    sessionId: v.sessionId, rungId: v.rungId as AttemptDraft["rungId"], variant: v.variant as AttemptDraft["variant"],
    source: v.source as AttemptDraft["source"], place: v.place as AttemptDraft["place"],
    helpersUsed: v.helpersUsed.filter((h): h is HelperId => HELPER_IDS.includes(h as HelperId)),
    expectedFear: v.expectedFear as AttemptDraft["expectedFear"], phase: v.phase as AttemptDraft["phase"],
    startedAt: v.startedAt, timerEndsAt: v.timerEndsAt as string | null,
    pausedRemainingMs: v.pausedRemainingMs as number | null, pauseCount: v.pauseCount,
    endedAt: endedAt as string | null, endState: endState as AttemptDraft["endState"],
    actualSeconds: actualSeconds as number | null,
    ...(v.differentSpider === true ? { differentSpider: true } : {}),
    ...(Array.isArray(v.variedBy) ? { variedBy: v.variedBy.filter((x: unknown) => x === "spider" || x === "place" || x === "timeOfDay") } : {}),
    ...(isNum(v.tzOffsetMinutes) ? { tzOffsetMinutes: v.tzOffsetMinutes } : {}),
  };
}

/** Fills anything an older (or hand-edited) file left out, so the rest of the app can rely on the shape.
 *  An attempt in progress survives only when the caller says so (the device's own storage), never an import. */
export function upgrade(p: ProtocolDefinition, raw: Record<string, unknown>, keepDraft = false): SavedData {
  const v = raw as unknown as SavedData;
  const helpers = Array.isArray(v.profile.helpers)
    ? v.profile.helpers.filter((h): h is HelperId => HELPER_IDS.includes(h)) : [];
  // Unlocks are worked out again from the steps' own state, so a file with a step left "locked" by mistake
  // (an older version, or a hand edit) cannot leave the person with nowhere to go.
  return resolveUnlocks(p, {
    schemaVersion: p.schemaVersion,
    blueprint: p.id,
    createdAt: v.createdAt,
    profile: {
      age18Confirmed: v.profile.age18Confirmed === true,
      safetyAcceptedAt: isStr(v.profile.safetyAcceptedAt) ? v.profile.safetyAcceptedAt : null,
      helpers,
    },
    checkpoints: v.checkpoints,
    rungs: v.rungs,
    attempts: v.attempts.map((a) => ({ ...a, helpersUsed: a.helpersUsed.filter((h): h is HelperId => HELPER_IDS.includes(h)) })),
    sessions: v.sessions,
    stuckEvents: v.stuckEvents,
    plan: {
      boosterDates: v.plan.boosterDates.filter(isStr),
      boosterVariations: Array.isArray(v.plan.boosterVariations) ? v.plan.boosterVariations : [],
      icsDownloadedAt: isStr(v.plan.icsDownloadedAt) ? v.plan.icsDownloadedAt : null,
    },
    settings: {
      ...(v.settings.theme === "system" || v.settings.theme === "light" || v.settings.theme === "dark" ? { theme: v.settings.theme } : {}),
      ...(typeof v.settings.shareCounts === "boolean" ? { shareCounts: v.settings.shareCounts } : {}),
      sound: v.settings.sound === true,
      vibration: v.settings.vibration !== false,
      lastBackupAt: isStr(v.settings.lastBackupAt) ? v.settings.lastBackupAt : null,
      backupNudgeDismissedAt: isStr(v.settings.backupNudgeDismissedAt) ? v.settings.backupNudgeDismissedAt : null,
    },
    draft: keepDraft ? readDraft(p, (raw as Record<string, unknown>).draft) : null,
  });
}

/** `keepDraft` is for the device's own storage. A file the person imports never carries an attempt in progress. */
export function parseBackup(p: ProtocolDefinition, text: string, opts: { keepDraft?: boolean } = {}): ImportResult {
  let value: unknown;
  try { value = JSON.parse(text); } catch {
    return { ok: false, error: "This file could not be read as a backup. It may be damaged or not a backup at all." };
  }
  const problem = validateShape(p, value);
  if (problem) return { ok: false, error: problem };
  return { ok: true, data: upgrade(p, value as Record<string, unknown>, opts.keepDraft === true) };
}

/* ------------------------------------------------------------------ */
/* Merge: combine a backup with what is already on this device         */
/* ------------------------------------------------------------------ */

const STATUS_RANK: Record<RungStatus, number> = { locked: 0, open: 1, leftOpen: 2, cleared: 3 };

function unionBy<T>(a: T[], b: T[], key: (x: T) => string): T[] {
  const seen = new Map<string, T>();
  for (const x of a) seen.set(key(x), x);
  for (const x of b) if (!seen.has(key(x))) seen.set(key(x), x);
  return [...seen.values()];
}

const earliest = (a: string | null, b: string | null): string | null =>
  a === null ? b : b === null ? a : (Date.parse(a) <= Date.parse(b) ? a : b);

/** Keeps the furthest status per step, the union of everything recorded, and the earliest clear date. */
export function mergeData(p: ProtocolDefinition, mine: SavedData, theirs: SavedData): SavedData {
  const attempts: Attempt[] = unionBy(mine.attempts, theirs.attempts, (a) => a.attemptId)
    .sort((x, y) => Date.parse(x.startedAt) - Date.parse(y.startedAt));
  const sessions: Session[] = unionBy(mine.sessions, theirs.sessions, (s) => s.sessionId)
    .sort((x, y) => Date.parse(x.startedAt) - Date.parse(y.startedAt));
  const checkpoints: Checkpoint[] = unionBy(mine.checkpoints, theirs.checkpoints, (c) => c.checkpointId)
    .sort((x, y) => Date.parse(x.takenAt) - Date.parse(y.takenAt));
  const stuckEvents: StuckEvent[] = unionBy(mine.stuckEvents, theirs.stuckEvents, (e) => `${e.rungId}|${e.shownAt}`)
    .sort((x, y) => Date.parse(x.shownAt) - Date.parse(y.shownAt));

  const rungs = mine.rungs.map((m, i): RungState => {
    const t = theirs.rungs[i];
    if (!t) return m;
    const winner = STATUS_RANK[t.status] > STATUS_RANK[m.status] ? t : m;
    const clearedAt = earliest(m.clearedAt, t.clearedAt);
    const base = clearedAt === m.clearedAt ? m : t;
    return {
      rungId: m.rungId,
      status: winner.status,
      attemptCount: attempts.filter((a) => a.rungId === m.rungId).length,
      clearedAt: winner.status === "cleared" ? clearedAt : winner.clearedAt,
      clearedBy: winner.status === "cleared" ? (base.clearedBy ?? winner.clearedBy) : winner.clearedBy,
    };
  });

  // The safer of two plans: prefer the one that already has dates.
  const plan = mine.plan.boosterDates.length >= theirs.plan.boosterDates.length ? mine.plan : theirs.plan;
  const lastBackupAt = (() => {
    const a = mine.settings.lastBackupAt; const b = theirs.settings.lastBackupAt;
    if (!a) return b; if (!b) return a;
    return Date.parse(a) >= Date.parse(b) ? a : b;
  })();

  const merged: SavedData = {
    ...mine,
    createdAt: earliest(mine.createdAt, theirs.createdAt) ?? mine.createdAt,
    profile: {
      age18Confirmed: mine.profile.age18Confirmed || theirs.profile.age18Confirmed,
      safetyAcceptedAt: earliest(mine.profile.safetyAcceptedAt, theirs.profile.safetyAcceptedAt),
      helpers: [...new Set([...mine.profile.helpers, ...theirs.profile.helpers])],
    },
    checkpoints, rungs, attempts, sessions, stuckEvents, plan,
    settings: { ...mine.settings, lastBackupAt },
    draft: null,
  };
  return resolveUnlocks(p, merged);
}
