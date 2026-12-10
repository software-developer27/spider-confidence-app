// src/engine/booster.ts
// Booster dates and the calendar file. No server means no push reminders: the person adds a
// downloadable .ics file to their own calendar, and the app itself never sends anything.
import type { BoosterVariation, Plan, ProtocolDefinition } from "../data/protocol.types";
import type { Clock } from "./clock";
import { addDays, fmt } from "./format";

export function defaultBoosterDates(p: ProtocolDefinition, fromDay: string): string[] {
  return p.rules.booster.weeksAfterFinish.map((w) => addDays(fromDay, w * 7));
}

export function defaultBoosterVariations(p: ProtocolDefinition): BoosterVariation[] {
  return p.rules.booster.variations.slice(0, p.rules.booster.weeksAfterFinish.length);
}

export interface IcsEvent { uid: string; day: string; summary: string; description: string }

function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 bytes are folded, as the calendar format requires. */
function fold(line: string): string {
  const bytes = new TextEncoder();
  if (bytes.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    const limit = out.length === 0 ? 75 : 74;
    if (bytes.encode(cur + ch).length > limit) { out.push(cur); cur = ch; } else cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const compactDay = (d: string) => d.replace(/-/g, "");

export function makeIcs(events: IcsEvent[], clock: Clock): string {
  const stamp = clock.now().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines: string[] = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Spider Confidence Workbook//EN", "CALSCALE:GREGORIAN",
  ];
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compactDay(e.day)}`,
      `DTEND;VALUE=DATE:${compactDay(addDays(e.day, 1))}`,
      `SUMMARY:${escapeText(e.summary)}`,
      `DESCRIPTION:${escapeText(e.description)}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function buildBoosterIcs(p: ProtocolDefinition, plan: Plan, clock: Clock): string {
  const events = plan.boosterDates.map((day, i): IcsEvent => {
    const variation = plan.boosterVariations[i];
    const what = variation ? (p.strings[`booster.${variation}`] ?? "") : "";
    return {
      uid: `scw-booster-${compactDay(day)}-${i + 1}@local`,
      day,
      summary: fmt(p.strings["calendar.boosterSummary"] ?? "", { i: i + 1, what }),
      description: p.strings["calendar.boosterNote"] ?? "",
    };
  });
  return makeIcs(events, clock);
}

export function buildNextPracticeIcs(p: ProtocolDefinition, day: string, stepNumber: number, clock: Clock): string {
  return makeIcs([{
    uid: `scw-next-${compactDay(day)}@local`,
    day,
    summary: p.strings["calendar.practiceSummary"] ?? "",
    description: fmt(p.strings["calendar.practiceNote"] ?? "", { n: stepNumber }),
  }], clock);
}
