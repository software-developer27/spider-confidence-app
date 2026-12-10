// src/engine/progress.ts
// Saved progress: creating it, recording attempts, unlocking steps, sessions and check-ins.
// Every function takes data and returns new data. Nothing here touches the screen or the disk.
import type {
  Attempt, BoosterVariation, Checkpoint, CheckpointKind, HelperId, PracticeRungId, ProtocolDefinition,
  Place, Rating, ThemeChoice, RungId, RungState, SavedData, Session, SessionEndReason, StageId, StuckChoice, TimeBandId,
} from "../data/protocol.types";
import type { Clock } from "./clock";
import { attemptDay, localDay } from "./format";
import { getStep, rungState } from "./lookup";
import {
  countsTowardLimits, evaluateAttempt, isCompleted, stuckDue, timeBand, type ClearVerdict,
} from "./rules";

export type Effect =
  | { kind: "stepCleared"; rungId: RungId }
  | { kind: "stageCleared"; stageId: StageId }
  | { kind: "stuckDue"; rungId: PracticeRungId }
  | { kind: "feltUnwell" }
  | { kind: "backupNudge" }
  | { kind: "confidenceCheckDue" }
  | { kind: "ladderResolved" };

const resolved = (r: RungState) => r.status === "cleared" || r.status === "leftOpen";

/* ------------------------------------------------------------------ */
/* Creating data and choosing a start                                  */
/* ------------------------------------------------------------------ */

function applyStart(p: ProtocolDefinition, data: SavedData, start: PracticeRungId): SavedData {
  const startIndex = p.steps.findIndex((s) => s.id === start);
  const rungs = data.rungs.map((r, i): RungState => {
    const step = p.steps[i];
    if (!step) return r;
    if (step.kind === "plan") return { ...r, status: "locked" };
    if (i < startIndex) return { ...r, status: "leftOpen" }; // choosing a start is a conscious choice
    if (i === startIndex) return { ...r, status: "open" };
    return { ...r, status: "locked" };
  });
  return resolveUnlocks(p, { ...data, rungs });
}

export function newSavedData(p: ProtocolDefinition, clock: Clock): SavedData {
  const now = clock.now().toISOString();
  const base: SavedData = {
    schemaVersion: p.schemaVersion,
    blueprint: p.id,
    createdAt: now,
    profile: { age18Confirmed: false, safetyAcceptedAt: null, helpers: [] },
    checkpoints: [],
    rungs: p.steps.map((s): RungState => ({
      rungId: s.id, status: "locked", attemptCount: 0, clearedAt: null, clearedBy: null,
    })),
    attempts: [],
    sessions: [],
    stuckEvents: [],
    plan: { boosterDates: [], boosterVariations: [], icsDownloadedAt: null },
    // The backup nudge starts "dismissed"; see backupNudgeDue for when it comes back.
    settings: { sound: false, vibration: true, lastBackupAt: null, backupNudgeDismissedAt: now },
    draft: null,
  };
  return applyStart(p, base, p.rules.start.defaultStep);
}

/** Changes the start step, but only while nothing has been practised yet. */
export function chooseStartStep(p: ProtocolDefinition, data: SavedData, step: PracticeRungId): SavedData {
  if (data.attempts.length > 0) return data;
  if (!p.rules.start.startableSteps.includes(step)) return data;
  return applyStart(p, data, step);
}

/** Step n+1 opens when step n is cleared or left open. The plan opens when every practice step is resolved. */
export function resolveUnlocks(p: ProtocolDefinition, data: SavedData): SavedData {
  const rungs = data.rungs.map((r) => ({ ...r }));
  const practiceResolved = p.steps.every((s, i) => s.kind !== "practice" || resolved(rungs[i] as RungState));
  rungs.forEach((r, i) => {
    const step = p.steps[i];
    if (!step || r.status !== "locked") return;
    if (step.kind === "plan") {
      if (practiceResolved) r.status = "open";
      return;
    }
    const prev = rungs[i - 1];
    if (i > 0 && prev && resolved(prev)) r.status = "open";
  });
  return { ...data, rungs };
}

export function acceptSafety(data: SavedData, clock: Clock): SavedData {
  return {
    ...data,
    profile: { ...data.profile, age18Confirmed: true, safetyAcceptedAt: clock.now().toISOString() },
  };
}

export function setHelpers(data: SavedData, helpers: HelperId[]): SavedData {
  return { ...data, profile: { ...data.profile, helpers: [...helpers] } };
}

/* ------------------------------------------------------------------ */
/* Stages, counts and "what is next"                                   */
/* ------------------------------------------------------------------ */

export function stageComplete(p: ProtocolDefinition, data: SavedData, stageId: StageId): boolean {
  const stage = p.stages.find((s) => s.id === stageId);
  if (!stage || stage.kind !== "practice") return false;
  return stage.stepIds.every((id) => resolved(rungState(data, id)));
}

export function completedStages(p: ProtocolDefinition, data: SavedData): StageId[] {
  return p.stages.filter((s) => s.kind === "practice" && stageComplete(p, data, s.id)).map((s) => s.id);
}

export function newlyCompletedStages(p: ProtocolDefinition, before: SavedData, after: SavedData): StageId[] {
  const was = new Set(completedStages(p, before));
  return completedStages(p, after).filter((id) => !was.has(id));
}

export function isLadderResolved(p: ProtocolDefinition, data: SavedData): boolean {
  return p.steps.every((s) => s.kind !== "practice" || resolved(rungState(data, s.id)));
}

export function isFinished(p: ProtocolDefinition, data: SavedData): boolean {
  return isLadderResolved(p, data) && data.plan.boosterDates.length > 0;
}

export function stepCounts(p: ProtocolDefinition, data: SavedData) {
  const practice = p.steps.filter((s) => s.kind === "practice");
  let cleared = 0; let leftOpen = 0; let ahead = 0;
  for (const s of practice) {
    const st = rungState(data, s.id).status;
    if (st === "cleared") cleared++;
    else if (st === "leftOpen") leftOpen++;
    else ahead++;
  }
  return { cleared, leftOpen, ahead, of: practice.length };
}

/** The first open practice step, or the plan once every practice step is resolved. */
export function nextStep(p: ProtocolDefinition, data: SavedData): RungId | null {
  const open = p.steps.find((s) => s.kind === "practice" && rungState(data, s.id).status === "open");
  if (open) return open.id;
  const plan = p.steps.find((s) => s.kind === "plan");
  if (plan && rungState(data, plan.id).status === "open") return plan.id;
  return null;
}

/** For "Spotted one!": the first open real-life step that needs a real spider, else a left-open one. */
export function realLifeStep(p: ProtocolDefinition, data: SavedData): PracticeRungId | null {
  const needs = p.steps.filter((s) => s.kind === "practice" && s.needsRealSpider);
  const open = needs.find((s) => rungState(data, s.id).status === "open");
  const left = needs.find((s) => rungState(data, s.id).status === "leftOpen");
  const pick = open ?? left;
  return pick ? (pick.id as PracticeRungId) : null;
}

export function canPractise(data: SavedData, id: RungId): boolean {
  const s = rungState(data, id).status;
  return s === "open" || s === "leftOpen" || s === "cleared";
}

/* ------------------------------------------------------------------ */
/* Sessions                                                            */
/* ------------------------------------------------------------------ */

function lastActivityMs(data: SavedData, session: Session): number {
  let last = Date.parse(session.startedAt);
  for (const id of session.attemptIds) {
    const a = data.attempts.find((x) => x.attemptId === id);
    if (a) last = Math.max(last, Date.parse(a.startedAt) + a.actualSeconds * 1000);
  }
  if (data.draft && data.draft.sessionId === session.sessionId) {
    last = Math.max(last, Date.parse(data.draft.startedAt));
  }
  return last;
}

/** The session that is still open and not idle, if any. */
export function currentSession(p: ProtocolDefinition, data: SavedData, clock: Clock): Session | null {
  const open = [...data.sessions].reverse().find((s) => s.endedAt === null);
  if (!open) return null;
  const idleMs = p.rules.limits.idleMinutesEndsSession * 60000;
  return clock.now().getTime() - lastActivityMs(data, open) < idleMs ? open : null;
}

/** Returns the open session, closing any idle one and starting a new one when needed. */
export function beginSession(
  p: ProtocolDefinition, data: SavedData, clock: Clock,
): { data: SavedData; sessionId: string } {
  const open = currentSession(p, data, clock);
  if (open) return { data, sessionId: open.sessionId };
  const now = clock.now();
  const closed = data.sessions.map((s): Session => {
    if (s.endedAt !== null) return s;
    return { ...s, endedAt: new Date(lastActivityMs(data, s)).toISOString(), endReason: "userDone" };
  });
  const sessionId = `s-${now.getTime()}`;
  const next: Session = { sessionId, startedAt: now.toISOString(), endedAt: null, attemptIds: [], endReason: null };
  return { data: { ...data, sessions: [...closed, next] }, sessionId };
}

export function endSession(data: SavedData, sessionId: string, reason: SessionEndReason, clock: Clock): SavedData {
  return {
    ...data,
    sessions: data.sessions.map((s) =>
      s.sessionId === sessionId && s.endedAt === null
        ? { ...s, endedAt: clock.now().toISOString(), endReason: reason }
        : s),
  };
}

export function attemptsInSession(data: SavedData, sessionId: string): Attempt[] {
  return data.attempts.filter((a) => a.sessionId === sessionId);
}

export function sessionMinutes(attempts: Attempt[]): number {
  return Math.round(attempts.reduce((sum, a) => sum + a.actualSeconds, 0) / 60);
}

/* ------------------------------------------------------------------ */
/* Recording an attempt                                                */
/* ------------------------------------------------------------------ */

/** The attempt that cleared a step: the earliest one flagged as cleared. */
export function clearingAttempt(data: SavedData, rungId: RungId): Attempt | null {
  if (rungState(data, rungId).status !== "cleared") return null;
  return data.attempts.find((a) => a.rungId === rungId && a.cleared) ?? null;
}

/**
 * For the variation step: where and when the compared step was cleared, so the step card can say what to
 * change. Null when the compared step was left open (then only the normal clear rule applies).
 */
export function variationBaseline(
  p: ProtocolDefinition, data: SavedData, tzOffsetMinutes: number,
): { place: Place; band: TimeBandId } | null {
  const a = clearingAttempt(data, p.rules.variation.comparedWith);
  if (!a) return null;
  return { place: a.place, band: timeBand(p, a.startedAt, a.tzOffsetMinutes ?? tzOffsetMinutes) };
}

/** Would an attempt started now count as different from the compared step? Mirrors the clear rule. */
export function variationMet(
  p: ProtocolDefinition, base: { place: Place; band: TimeBandId }, now: { place: Place; differentSpider: boolean; startedAt: string },
  tzOffsetMinutes: number,
): boolean {
  const d = p.rules.variation.differIn;
  return (d.includes("spider") && now.differentSpider)
    || (d.includes("place") && now.place !== base.place)
    || (d.includes("timeOfDay") && timeBand(p, now.startedAt, tzOffsetMinutes) !== base.band);
}

export function recordAttempt(
  p: ProtocolDefinition, data: SavedData, input: Omit<Attempt, "cleared">, clock: Clock,
): { data: SavedData; verdict: ClearVerdict; effects: Effect[] } {
  const earlier = data.attempts.filter((a) => a.rungId === input.rungId);
  const compared = input.rungId === p.rules.variation.step
    ? clearingAttempt(data, p.rules.variation.comparedWith) : null;
  const verdict = evaluateAttempt(p, earlier, input, compared, clock.tz());
  const attempt: Attempt = { ...input, cleared: verdict.cleared };
  const before = rungState(data, input.rungId);
  const nowIso = clock.now().toISOString();

  const rungs = data.rungs.map((r): RungState => {
    if (r.rungId !== input.rungId) return r;
    const bumped = { ...r, attemptCount: r.attemptCount + 1 };
    if (verdict.cleared && r.status !== "cleared") {
      return { ...bumped, status: "cleared", clearedAt: nowIso, clearedBy: verdict.by };
    }
    return bumped;
  });

  const unwell = input.stopReason === "feltUnwell";
  const sessions = data.sessions.map((s): Session => {
    if (s.sessionId !== input.sessionId) return s;
    const withAttempt = { ...s, attemptIds: [...s.attemptIds, attempt.attemptId] };
    return unwell ? { ...withAttempt, endedAt: nowIso, endReason: "feltUnwell" } : withAttempt;
  });

  let next: SavedData = resolveUnlocks(p, {
    ...data, rungs, sessions, attempts: [...data.attempts, attempt], draft: null,
  });

  const effects: Effect[] = [];
  if (verdict.cleared && before.status !== "cleared") effects.push({ kind: "stepCleared", rungId: input.rungId });
  const stages = newlyCompletedStages(p, data, next);
  for (const id of stages) effects.push({ kind: "stageCleared", stageId: id });
  // A step already left open does not bring the stuck screen back: its way on was already taken.
  if (!attempt.cleared && before.status !== "cleared" && before.status !== "leftOpen" && stuckDue(p, input.rungId, next.attempts, next.stuckEvents)) {
    effects.push({ kind: "stuckDue", rungId: input.rungId });
  }
  if (unwell) effects.push({ kind: "feltUnwell" });

  if (isCompleted(p, attempt) && backupNudgeDue(p, next, clock)) {
    effects.push({ kind: "backupNudge" });
    next = { ...next, settings: { ...next.settings, backupNudgeDismissedAt: null } };
  }
  if (stages.length > 0) effects.push({ kind: "confidenceCheckDue" });
  if (!isLadderResolved(p, data) && isLadderResolved(p, next)) effects.push({ kind: "ladderResolved" });

  return { data: next, verdict, effects };
}

/** Records the stuck-screen choice. "Leave it open" marks the step left open and unlocks the next one. */
export function recordStuckChoice(
  p: ProtocolDefinition, data: SavedData, rungId: PracticeRungId, choice: StuckChoice, clock: Clock,
): SavedData {
  const events = [...data.stuckEvents, { rungId, shownAt: clock.now().toISOString(), choice }];
  let rungs = data.rungs;
  if (choice === "leaveOpen" && p.rules.stuck.leaveOpenUnlocksNext) {
    rungs = data.rungs.map((r): RungState =>
      r.rungId === rungId && r.status !== "cleared" ? { ...r, status: "leftOpen" } : r);
  }
  return resolveUnlocks(p, { ...data, rungs, stuckEvents: events });
}

/** Leaving a step open without the stuck screen, from the ladder. Same effect as the stuck choice. */
export function leaveStepOpen(p: ProtocolDefinition, data: SavedData, rungId: PracticeRungId): SavedData {
  const rungs = data.rungs.map((r): RungState =>
    r.rungId === rungId && r.status === "open" ? { ...r, status: "leftOpen" } : r);
  return resolveUnlocks(p, { ...data, rungs });
}

/* ------------------------------------------------------------------ */
/* Check-ins (the three confidence questions)                          */
/* ------------------------------------------------------------------ */

export function addCheckpoint(
  p: ProtocolDefinition, data: SavedData, kind: CheckpointKind,
  values: { confLook: Rating | null; confRoom: Rating | null; confAvoided: Rating | null },
  clock: Clock,
): SavedData {
  const now = clock.now();
  const cp: Checkpoint = {
    checkpointId: `c-${now.getTime()}-${kind}`,
    kind,
    takenAt: now.toISOString(),
    ...values,
    stagesDone: completedStages(p, data).length,
  };
  return { ...data, checkpoints: [...data.checkpoints, cp] };
}

/**
 * Which check-in is due right now, if any. Asked only at a session start: when a session is already
 * open the answer is always null. One check covers every stage finished since the last one.
 */
export function confidenceDue(p: ProtocolDefinition, data: SavedData, clock: Clock): CheckpointKind | null {
  if (!data.checkpoints.some((c) => c.kind === "baseline")) return "baseline";
  if (currentSession(p, data, clock)) return null;

  const repeat = p.rules.confidence.repeatAfterStages;
  const finalStage = repeat[repeat.length - 1];
  const done = new Set(completedStages(p, data));
  const nonFinalDone = repeat.filter((id) => id !== finalStage && done.has(id)).length;
  const covered = Math.max(0, ...data.checkpoints.map((c) => c.stagesDone ?? 0));

  if (finalStage && done.has(finalStage) && !data.checkpoints.some((c) => c.kind === "final")) return "final";
  if (nonFinalDone > covered) return "stage";

  if (isFinished(p, data)) {
    const today = localDay(clock.now(), clock.tz());
    const passed = data.plan.boosterDates.filter((d) => d <= today).length;
    const taken = data.checkpoints.filter((c) => c.kind === "booster").length;
    if (taken < passed) return "booster";
  }
  return null;
}

export function baselineCheckpoint(data: SavedData): Checkpoint | null {
  return data.checkpoints.find((c) => c.kind === "baseline") ?? null;
}

export function latestCheckpoint(data: SavedData): Checkpoint | null {
  const last = data.checkpoints[data.checkpoints.length - 1];
  if (!last || last.kind === "baseline") return null;
  return last;
}

/* ------------------------------------------------------------------ */
/* The plan, backups and small settings                                */
/* ------------------------------------------------------------------ */

export function savePlan(
  p: ProtocolDefinition, data: SavedData, dates: string[], variations: BoosterVariation[], clock: Clock,
): SavedData {
  const plan = p.steps.find((s) => s.kind === "plan");
  const nowIso = clock.now().toISOString();
  const rungs = data.rungs.map((r): RungState =>
    plan && r.rungId === plan.id && r.status !== "cleared"
      ? { ...r, status: "cleared", clearedAt: nowIso, clearedBy: "rule" } : r);
  return {
    ...data, rungs,
    plan: { ...data.plan, boosterDates: [...dates], boosterVariations: [...variations] },
  };
}

export function markIcsDownloaded(data: SavedData, clock: Clock): SavedData {
  return { ...data, plan: { ...data.plan, icsDownloadedAt: clock.now().toISOString() } };
}

export function markBackedUp(data: SavedData, clock: Clock): SavedData {
  const now = clock.now().toISOString();
  return { ...data, settings: { ...data.settings, lastBackupAt: now, backupNudgeDismissedAt: now } };
}

export function dismissBackupNudge(data: SavedData, clock: Clock): SavedData {
  return { ...data, settings: { ...data.settings, backupNudgeDismissedAt: clock.now().toISOString() } };
}

/**
 * Whether the backup banner should come back now. Not on day one: only after practice on several days,
 * and then rarely. A backup or a "Not now" both reset the wait.
 */
export function backupNudgeDue(p: ProtocolDefinition, data: SavedData, clock: Clock): boolean {
  if (data.settings.backupNudgeDismissedAt === null) return false; // already showing
  const n = p.rules.nudges;
  const tz = clock.tz();
  const days = new Set(data.attempts.map((a) => attemptDay(a, tz)));
  if (days.size < n.backupAfterPracticeDays) return false;
  const q = lastQuiet(data);
  const wait = q.answered ? n.backupRepeatAfterDays : n.backupFirstAfterDays;
  return (clock.now().getTime() - q.at) / 86_400_000 >= wait;
}

/**
 * The most recent moment the person dealt with backups: a backup or a "Not now", whichever is later.
 * Before either, it is the day they started, and `answered` is false.
 */
function lastQuiet(data: SavedData): { at: number; answered: boolean } {
  const backup = data.settings.lastBackupAt ? Date.parse(data.settings.lastBackupAt) : NaN;
  const dismissed = data.settings.backupNudgeDismissedAt && data.settings.backupNudgeDismissedAt !== data.createdAt
    ? Date.parse(data.settings.backupNudgeDismissedAt) : NaN;
  const times = [backup, dismissed].filter((x) => Number.isFinite(x));
  if (times.length === 0) return { at: Date.parse(data.createdAt), answered: false };
  return { at: Math.max(...times), answered: true };
}

/** Whether a quiet backup line belongs on a stage card: not before several practice days, nor right after a backup. */
export function backupWorthMentioning(p: ProtocolDefinition, data: SavedData, clock: Clock): boolean {
  const n = p.rules.nudges;
  const tz = clock.tz();
  const days = new Set(data.attempts.map((a) => attemptDay(a, tz)));
  if (days.size < n.backupAfterPracticeDays) return false;
  const q = lastQuiet(data);
  return !q.answered || (clock.now().getTime() - q.at) / 86_400_000 >= n.backupRepeatAfterDays;
}

export function backupNudgeVisible(data: SavedData): boolean {
  return data.attempts.length > 0 && data.settings.backupNudgeDismissedAt === null;
}

export function setSetting(data: SavedData, key: "sound" | "vibration", value: boolean): SavedData {
  return { ...data, settings: { ...data.settings, [key]: value } };
}

/** Anonymous step counts: on unless the person turns them off. */
export function setShareCounts(data: SavedData, on: boolean): SavedData {
  return { ...data, settings: { ...data.settings, shareCounts: on } };
}

/** Colours: follow the device, or always light, or always dark. */
export function setTheme(data: SavedData, theme: ThemeChoice): SavedData {
  return { ...data, settings: { ...data.settings, theme } };
}

/* ------------------------------------------------------------------ */
/* Ladder view                                                         */
/* ------------------------------------------------------------------ */

export interface LadderRow {
  stepId: RungId;
  number: number;
  status: RungState["status"];
  here: boolean;
  attempts: number;
  stuckNote: boolean;
}

export function ladderRows(p: ProtocolDefinition, data: SavedData): LadderRow[] {
  const here = nextStep(p, data);
  return p.steps.map((s) => {
    const r = rungState(data, s.id);
    return {
      stepId: s.id, number: s.number, status: r.status, here: s.id === here,
      attempts: r.attemptCount, stuckNote: r.status === "leftOpen",
    };
  });
}

export { countsTowardLimits, getStep };
