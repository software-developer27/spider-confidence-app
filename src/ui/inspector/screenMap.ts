// src/ui/inspector/screenMap.ts
// For every screen and variant in protocol.ts: which Preview state and route shows it live, or how
// to reach it by hand when it only appears after a tap. tests/inspector.test.ts checks that nothing
// is missing, so a new screen added to protocol.ts cannot slip past the examiner.
import type { ScreenId } from "../../data/protocol.types";

export interface LiveView { preset: string; route: string; result?: string }

export const screenViews: Record<ScreenId, LiveView> = {
  A0: { preset: "fresh", route: "/" },
  A1: { preset: "fresh", route: "/welcome" },
  A2: { preset: "fresh", route: "/safety" },
  A3: { preset: "safetyDone", route: "/helpers" },
  A4: { preset: "safetyDone", route: "/check" },
  A5: { preset: "ready", route: "/ladder" },
  A6: { preset: "oneTry", route: "/step/R2" },
  A7: { preset: "timerRunning", route: "/practice" },
  A8: { preset: "waiting", route: "/practice" },
  A9: { preset: "ready", route: "/result", result: "cleared" },
  A10: { preset: "atAttemptCap", route: "/next" },
  A11: { preset: "stuckScreen", route: "/stuck/R2" },
  A12: { preset: "oneTry", route: "/end" },
  A13: { preset: "checkDue", route: "/stage/look" },
  A14: { preset: "planOpen", route: "/plan" },
  A15: { preset: "finished", route: "/finish" },
  settle: { preset: "ready", route: "/settle" },
  finder: { preset: "fresh", route: "/finder" },
  check: { preset: "checkDue", route: "/check" },
  progress: { preset: "finished", route: "/progress" },
  settings: { preset: "oneTry", route: "/settings" },
  about: { preset: "fresh", route: "/about" },
};

const RESULT_IDS = ["cleared", "clearedTwo", "notYet", "firstSkip", "variationMissing", "standIn", "easier", "again", "stopped", "itLeftEarly"];

/** Variants that have a direct live view. Key: "<screen>.<variant>". */
export const variantViews: Record<string, LiveView> = {
  "A0.returning": { preset: "ready", route: "/" },
  "A0.spotted": { preset: "realLife", route: "/" },
  "A0.checkDue": { preset: "checkDue", route: "/" },
  "A0.finished": { preset: "finished", route: "/" },
  "A4.repeat": { preset: "checkDue", route: "/check" },
  "A7.done": { preset: "waiting", route: "/practice" },
  "A8.rate": { preset: "rating", route: "/practice" },
  "A10.attemptCap": { preset: "atAttemptCap", route: "/next" },
  "A10.timeCap": { preset: "atTimeCap", route: "/next" },
  ...Object.fromEntries(RESULT_IDS.map((id) => [`A9.${id}`, { preset: "ready", route: "/result", result: id }])),
};

/** Variants that appear only after a tap. A plain sentence says how to reach them in the Preview. */
export const variantHowTo: Record<string, string> = {
  "A4.compare": "Open the check-in in the Stage 1 done preset and answer the three questions. Your numbers then appear beside the first ones.",
  "A6.easier": "Open the step card in the One try preset and tap Try the easier version.",
  "A6.standIn": "Open step 5 in the Real-life steps preset and tap No spider today.",
  "A7.paused": "Start the timer and tap Pause.",
  "A7.stop": "Start the timer and tap Stop.",
  "A8.skip": "Open the rating and tap Skip rating.",
};

export function viewFor(screen: ScreenId, variant?: string): LiveView | null {
  if (variant) return variantViews[`${screen}.${variant}`] ?? null;
  return screenViews[screen] ?? null;
}
