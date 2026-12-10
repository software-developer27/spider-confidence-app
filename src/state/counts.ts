// src/state/counts.ts
// The only code that sends anything: one word per milestone, to the app's own address.
// The request carries no body, no cookie and no ID. If it fails (offline), nothing happens.
import { COUNT_SIGNAL } from "../engine/counts";

export function sendCount(name: string): void {
  if (!COUNT_SIGNAL.test(name)) return;
  try {
    navigator.sendBeacon(`./api/count?e=${encodeURIComponent(name)}`);
  } catch {
    /* counting must never get in the way of the workbook */
  }
}
