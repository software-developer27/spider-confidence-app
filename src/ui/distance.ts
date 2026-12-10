import type { StepVariant } from "../data/protocol.types";
import { distanceText } from "../engine/format";

/** "about 1 m (3 ft) away" or "3 m (10 ft) or more away", or null for a step with no distance. */
export function distancePhrase(t: (key: string, vars?: Record<string, string | number>) => string, v: StepVariant): string | null {
  if (v.distanceCm === null) return null;
  const d = distanceText(v.distanceCm);
  return v.distanceMode === "atLeast" ? t("distance.atLeast", { d }) : t("distance.about", { d });
}
