// src/engine/clock.ts
// The engine never calls new Date() itself. It is handed a Clock, so tests, the Protocol Inspector
// and Preview can fast-forward time or pretend it is evening.

export interface Clock {
  now(): Date;
  /** Minutes behind UTC, like Date.getTimezoneOffset(): UTC+2 is -120. */
  tz(): number;
}

export const realClock: Clock = {
  now: () => new Date(),
  tz: () => new Date().getTimezoneOffset(),
};

export interface FixedClock extends Clock {
  set(iso: string): void;
  advance(ms: number): void;
}

/** A clock that only moves when told to. Used by tests and the rule checks. UTC unless told otherwise. */
export function fixedClock(iso: string, tzOffsetMinutes = 0): FixedClock {
  let t = Date.parse(iso);
  return {
    now: () => new Date(t),
    tz: () => tzOffsetMinutes,
    set(next: string) { t = Date.parse(next); },
    advance(ms: number) { t += ms; },
  };
}

/**
 * A clock that runs `speed` times faster than the real one, optionally starting at a chosen moment.
 * Preview uses it: "60 times" turns a 60 second timer into one second.
 */
export function scaledClock(opts: { speed: number; start?: Date }, real: Clock = realClock): Clock {
  const r0 = real.now().getTime();
  const s0 = (opts.start ?? real.now()).getTime();
  return {
    now: () => new Date(s0 + (real.now().getTime() - r0) * opts.speed),
    tz: () => real.tz(),
  };
}
