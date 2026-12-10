// src/engine/summary.ts
// The Practice Summary: computed from saved data every time, never stored. Neutral facts only:
// no success rates, no scores, no judgement. It is the page a person may choose to show someone.
import type {
  Attempt, Checkpoint, HelperId, PracticeRungId, PracticeSummary, ProtocolDefinition, Rating, SavedData,
} from "../data/protocol.types";
import type { Clock } from "./clock";
import { attemptDay, dayLabel, fmt, localDay } from "./format";
import { getStep, practiceSteps, rungState } from "./lookup";
import { baselineCheckpoint, latestCheckpoint, nextStep, stepCounts } from "./progress";

function sentenceTemplate(p: ProtocolDefinition, id: string): string {
  return p.summary.sentences.find((s) => s.id === id)?.text ?? "";
}

function uniqueDays(attempts: Attempt[], tz: number): number {
  return new Set(attempts.map((a) => attemptDay(a, tz))).size;
}

function peaks(attempts: Attempt[]): Rating[] {
  const out: Rating[] = [];
  for (const a of attempts) if (a.peakFear !== null) out.push(a.peakFear);
  return out;
}

const numOrNone = (p: ProtocolDefinition, n: Rating | null): string =>
  n === null ? (p.strings["summary.noAnswer"] ?? "no answer") : String(n);

export function buildSummary(p: ProtocolDefinition, data: SavedData, clock: Clock): PracticeSummary {
  const tz = clock.tz();
  const attempts = data.attempts;

  const minutes = Math.round(attempts.reduce((s, a) => s + a.actualSeconds, 0) / 60);
  const practice = {
    days: uniqueDays(attempts, tz),
    attempts: attempts.length,
    minutes,
    screenAttempts: attempts.filter((a) => a.source === "screen").length,
    realAttempts: attempts.filter((a) => a.source === "real").length,
    standInAttempts: attempts.filter((a) => a.source === "standIn").length,
    skippedRatings: attempts.filter((a) => a.ratingSkipReason !== null).length,
    stoppedEarly: attempts.filter((a) => a.endState === "stoppedEarly").length,
  };

  const perStep: PracticeSummary["perStep"] = [];
  for (const s of practiceSteps(p)) {
    const id = s.id as PracticeRungId;
    const mine = attempts.filter((a) => a.rungId === id);
    if (mine.length === 0) continue;
    const ps = peaks(mine);
    perStep.push({
      stepId: id,
      attempts: mine.length,
      ratedAttempts: ps.length,
      lowestPeak: ps.length ? (Math.min(...ps) as Rating) : null,
      highestPeak: ps.length ? (Math.max(...ps) as Rating) : null,
      averagePeak: ps.length ? Math.round((ps.reduce<number>((a, b) => a + b, 0) / ps.length) * 10) / 10 : null,
      clearedAt: rungState(data, id).clearedAt,
    });
  }

  // The helpers a person set up, plus any they actually used, in the protocol's own order.
  const used = new Set<HelperId>(data.profile.helpers);
  for (const a of attempts) for (const h of a.helpersUsed) used.add(h);
  const helpers = p.helpers.map((h) => h.id).filter((id) => used.has(id));

  const baseline = baselineCheckpoint(data);
  const latest = latestCheckpoint(data);

  const next = nextStep(p, data);
  const nextStepInfo = next ? (() => {
    const s = getStep(p, next);
    return { stepId: next, text: fmt(sentenceTemplate(p, "next"), { n: s.number, title: s.title }) };
  })() : null;

  const allPeaks = peaks(attempts);
  const sentences: string[] = [];
  const counts = stepCounts(p, data);

  if (attempts.length > 0) {
    sentences.push(fmt(sentenceTemplate(p, "practice"), {
      attempts: practice.attempts, days: practice.days, minutes: practice.minutes,
    }));
    sentences.push(fmt(sentenceTemplate(p, "steps"), counts));
    sentences.push(fmt(sentenceTemplate(p, "tracks"), {
      screen: practice.screenAttempts, real: practice.realAttempts, standIn: practice.standInAttempts,
    }));
  }
  if (allPeaks.length > 0) {
    sentences.push(fmt(sentenceTemplate(p, "ratings"), {
      rated: allPeaks.length, high: Math.max(...allPeaks), low: Math.min(...allPeaks),
    }));
  }
  if (practice.skippedRatings > 0) {
    sentences.push(fmt(sentenceTemplate(p, "skipped"), { skipped: practice.skippedRatings }));
  }
  if (practice.stoppedEarly > 0) {
    sentences.push(fmt(sentenceTemplate(p, "stopped"), { stopped: practice.stoppedEarly }));
  }
  if (baseline && latest) {
    sentences.push(fmt(sentenceTemplate(p, "confidence"), {
      b1: numOrNone(p, baseline.confLook), b2: numOrNone(p, baseline.confRoom), b3: numOrNone(p, baseline.confAvoided),
      n1: numOrNone(p, latest.confLook), n2: numOrNone(p, latest.confRoom), n3: numOrNone(p, latest.confAvoided),
      date: dayLabel(localDay(new Date(latest.takenAt), tz)),
    }));
  }

  const notes = attempts
    .filter((a) => typeof a.note === "string" && a.note.trim() !== "")
    .map((a) => ({ attemptId: a.attemptId, startedAt: a.startedAt, rungId: a.rungId, note: (a.note as string).trim() }));

  return {
    generatedAt: clock.now().toISOString(),
    firstPracticeAt: attempts[0]?.startedAt ?? null,
    ladder: practiceSteps(p).map((s) => ({
      stepId: s.id as PracticeRungId, title: s.title, status: rungState(data, s.id).status,
    })),
    counts,
    practice,
    perStep,
    confidence: { baseline, latest },
    helpers,
    sentences,
    notes,
    nextStep: nextStepInfo,
    booster: data.plan.boosterDates.length > 0
      ? { dates: [...data.plan.boosterDates], variations: [...data.plan.boosterVariations] }
      : null,
  };
}

function statusWord(p: ProtocolDefinition, status: string): string {
  if (status === "cleared") return p.strings["status.cleared"] ?? "Cleared";
  if (status === "leftOpen") return p.strings["status.leftOpen"] ?? "Left open";
  if (status === "open") return p.strings["status.open"] ?? "Open";
  return p.strings["status.ahead"] ?? "Ahead";
}

function confidenceLine(p: ProtocolDefinition, label: string, c: Checkpoint, tz: number): string {
  const items = p.confidenceItems.map((it) => {
    const v = it.id === "confLook" ? c.confLook : it.id === "confRoom" ? c.confRoom : c.confAvoided;
    return `${it.question} ${numOrNone(p, v)}`;
  });
  return [`${label} (${dayLabel(localDay(new Date(c.takenAt), tz))})`, ...items.map((i) => `  ${i}`)].join("\n");
}

/** One step's line in the summary: its title, then the facts. The screen and the text file share it. */
export function perStepParts(
  p: ProtocolDefinition, r: PracticeSummary["perStep"][number], tz: number,
): { heading: string; facts: string } {
  const t = p.strings;
  const step = getStep(p, r.stepId);
  const peak = r.lowestPeak === null || r.highestPeak === null
    ? (t["summary.noRating"] ?? "No rating")
    : r.lowestPeak === r.highestPeak
      ? fmt(t["summary.peakOne"] ?? "Peak fear {low}", { low: r.lowestPeak })
      : fmt(t["summary.peakRange"] ?? "Peak fear {low} to {high}, on average {avg}", {
          low: r.lowestPeak, high: r.highestPeak, avg: r.averagePeak ?? "",
        });
  const cleared = r.clearedAt
    ? `, ${fmt(t["summary.clearedOn"] ?? "cleared on {date}", { date: dayLabel(localDay(new Date(r.clearedAt), tz)) })}`
    : "";
  return {
    heading: fmt(t["summary.stepLine"] ?? "Step {n}. {title}", { n: step.number, title: step.title }),
    facts: `${fmt(t["summary.attemptsOf"] ?? "{n:attempt|attempts}", { n: r.attempts })}. ${peak}${cleared}`,
  };
}

/** The plain-text version used by "Copy as text" and "Download as .txt". The printed view uses the same data. */
export function summaryToText(
  p: ProtocolDefinition, s: PracticeSummary, opts: { includeNotes: boolean; tz: number },
): string {
  const t = p.strings;
  const out: string[] = [];
  out.push(p.summary.title);

  const from = s.firstPracticeAt ? dayLabel(localDay(new Date(s.firstPracticeAt), opts.tz)) : null;
  const to = dayLabel(localDay(new Date(s.generatedAt), opts.tz));
  if (!from) out.push(to);
  else if (from === to) out.push(fmt(t["summary.rangeOne"] ?? "On {from}", { from }));
  else out.push(fmt(t["summary.range"] ?? "From {from} to {to}", { from, to }));
  out.push("");

  out.push(t["summary.ladder"] ?? "Ladder");
  for (const [i, r] of s.ladder.entries()) {
    out.push(`  ${fmt(t["summary.stepLine"] ?? "Step {n}. {title}", { n: i + 1, title: r.title })}: ${statusWord(p, r.status)}`);
  }
  out.push("");

  if (s.sentences.length > 0) {
    out.push(t["summary.words"] ?? "In words");
    for (const line of s.sentences) out.push(`  ${line}`);
    out.push("");
  }

  out.push(t["summary.numbers"] ?? "My numbers");
  out.push(`  ${t["summary.days"] ?? "Practice days"}: ${s.practice.days}`);
  out.push(`  ${t["summary.attempts"] ?? "Attempts"}: ${s.practice.attempts}`);
  out.push(`  ${t["summary.minutes"] ?? "Minutes"}: ${s.practice.minutes}`);
  out.push(`  ${t["summary.screen"] ?? "On screen"}: ${s.practice.screenAttempts}`);
  out.push(`  ${t["summary.real"] ?? "Real life"}: ${s.practice.realAttempts}`);
  out.push(`  ${t["summary.standIn"] ?? "Stand-in clip"}: ${s.practice.standInAttempts}`);
  out.push(`  ${t["summary.skipped"] ?? "Ratings skipped"}: ${s.practice.skippedRatings}`);
  out.push(`  ${t["summary.stopped"] ?? "Stopped early"}: ${s.practice.stoppedEarly}`);
  out.push("");

  if (s.perStep.length > 0) {
    out.push(t["summary.perStep"] ?? "Per step");
    for (const r of s.perStep) {
      const part = perStepParts(p, r, opts.tz);
      out.push(`  ${part.heading}: ${part.facts}`);
    }
    out.push("");
  }

  if (s.confidence.baseline) {
    out.push(t["summary.confidenceNote"] ?? "Your own tracker, not a test.");
    out.push(confidenceLine(p, "Start", s.confidence.baseline, opts.tz).split("\n").map((l) => `  ${l}`).join("\n"));
    if (s.confidence.latest) {
      out.push(confidenceLine(p, "Latest", s.confidence.latest, opts.tz).split("\n").map((l) => `  ${l}`).join("\n"));
    }
    out.push("");
  }

  if (s.helpers.length > 0) {
    out.push(t["summary.helpers"] ?? "What I lean on");
    out.push(`  ${s.helpers.map((id) => p.helpers.find((h) => h.id === id)?.label ?? id).join(", ")}`);
    out.push("");
  }

  out.push(t["summary.next"] ?? "Next");
  out.push(`  ${s.nextStep ? s.nextStep.text : (t["summary.nextNone"] ?? "Nothing is open right now.")}`);
  out.push("");

  if (s.booster) {
    out.push(t["summary.boosterDates"] ?? "Booster dates");
    for (const [i, d] of s.booster.dates.entries()) {
      const v = s.booster.variations[i];
      out.push(`  ${dayLabel(d)}${v ? `: ${t[`booster.${v}`] ?? ""}` : ""}`);
    }
    out.push("");
  }

  if (opts.includeNotes && s.notes.length > 0) {
    out.push(t["summary.notes"] ?? "My notes");
    for (const n of s.notes) {
      out.push(`  ${dayLabel(localDay(new Date(n.startedAt), opts.tz))}, step ${getStep(p, n.rungId).number}: ${n.note}`);
    }
    out.push("");
  }

  out.push(p.summary.footer);
  return out.join("\n");
}
