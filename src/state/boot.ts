// src/state/boot.ts
// Reads the address once at start-up. "Preview" is the same app with a memory store and a clock that
// can run fast or pretend it is evening, so a reviewer can walk every screen without touching real notes.
export interface BootConfig {
  mode: "live" | "preview";
  preset: string;          // which prepared state Preview starts from
  speed: number;           // 1 = real time, 60 = a minute passes every second
  at: string | null;       // ISO moment Preview pretends it is, or null for now
  route: string | null;    // hash path to open first in Preview
  result: string | null;   // Preview only: show this result card as if an attempt had just finished
}

export function readBoot(search: string): BootConfig {
  const q = new URLSearchParams(search);
  const preview = q.get("mode") === "preview";
  const speed = Number(q.get("speed") ?? "1");
  const at = q.get("at");
  return {
    mode: preview ? "preview" : "live",
    preset: q.get("preset") ?? "fresh",
    speed: Number.isFinite(speed) && speed >= 1 && speed <= 600 ? speed : 1,
    at: at && !Number.isNaN(Date.parse(at)) ? new Date(at).toISOString() : null,
    route: q.get("route"),
    result: q.get("result"),
  };
}
