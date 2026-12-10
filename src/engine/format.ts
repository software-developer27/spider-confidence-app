// src/engine/format.ts
// Tiny pure helpers for filling the {slots} in protocol.ts text, durations and dates.

export type Vars = Record<string, string | number | null | undefined>;

/**
 * Fills {name} and {name:one|other}. A number equal to 1 picks "one", anything else "other".
 * A slot with no value is left as it is, so a missing value is visible rather than silent.
 */
export function fmt(template: string, vars: Vars = {}): string {
  return template.replace(
    /\{([A-Za-z0-9_]+)(?::([^|}]*)\|([^}]*))?\}/g,
    (whole, name: string, one?: string, other?: string) => {
      const value = vars[name];
      if (value === undefined || value === null) return whole;
      if (one !== undefined && other !== undefined) {
        return `${value} ${Number(value) === 1 ? one : other}`;
      }
      return String(value);
    },
  );
}

/** Slots named in a template, in order of appearance. */
export function slotsIn(template: string): string[] {
  const out: string[] = [];
  template.replace(/\{([A-Za-z0-9_]+)(?::[^|}]*\|[^}]*)?\}/g, (_w, name: string) => {
    if (!out.includes(name)) out.push(name);
    return "";
  });
  return out;
}

type Strings = Record<string, string>;

/** 60 -> "60 seconds", 90 -> "90 seconds", 120 -> "2 minutes", 300 -> "5 minutes". */
export function formatDuration(strings: Strings, seconds: number): string {
  if (seconds >= 120 && seconds % 60 === 0) {
    return fmt(strings["duration.minutes"] ?? "{n:minute|minutes}", { n: seconds / 60 });
  }
  return fmt(strings["duration.seconds"] ?? "{n:second|seconds}", { n: Math.round(seconds) });
}

export function formatMinutes(strings: Strings, minutes: number): string {
  return fmt(strings["duration.minutes"] ?? "{n:minute|minutes}", { n: minutes });
}

/** mm:ss for the big countdown. */
export function clockText(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

/* ---- dates: all day maths is done on "YYYY-MM-DD" strings in the person's own time zone ---- */

/** Local calendar day of a moment, given the clock's time zone offset. */
export function localDay(d: Date, tzOffsetMinutes: number): string {
  return new Date(d.getTime() - tzOffsetMinutes * 60000).toISOString().slice(0, 10);
}

export function addDays(isoDay: string, days: number): string {
  const [y, m, d] = isoDay.split("-").map(Number) as [number, number, number];
  const t = Date.UTC(y, m - 1, d) + days * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

/** "2026-12-07" -> "7 Dec 2026". Fixed English month names, no locale lookups. */
export function dayLabel(isoDay: string): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const [y, m, d] = isoDay.split("-").map(Number) as [number, number, number];
  return `${d} ${months[m - 1] ?? "?"} ${y}`;
}

export function isIsoDay(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

export function isIsoDateTime(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}T/.test(s) && !Number.isNaN(Date.parse(s));
}

/**
 * A distance in metres or centimetres with feet or inches after it, for readers in Europe and the US.
 * Feet are rounded to the nearest whole foot, or to a half foot when that is noticeably closer.
 */
export function distanceText(cm: number): string {
  const metric = cm >= 100 ? `${Number((cm / 100).toFixed(1))} m` : `${cm} cm`;
  if (cm < 100) return `${metric} (${Math.round(cm / 2.54 / 5) * 5} in)`;
  const ft = cm / 30.48;
  const whole = Math.round(ft);
  const feet = Math.abs(ft - whole) > 0.4 ? Math.round(ft * 2) / 2 : whole;
  return `${metric} (${feet} ft)`;
}

/** The calendar day an attempt happened on, in the offset it was made in (so a clock change does not move it). */
export function attemptDay(a: { startedAt: string; tzOffsetMinutes?: number }, tzNow: number): string {
  return localDay(new Date(a.startedAt), a.tzOffsetMinutes ?? tzNow);
}
