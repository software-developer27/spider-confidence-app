import type { Rating } from "../../data/protocol.types";
import { useApp } from "../../state/store";

/** 0 to 10 in two rows of big buttons. The chosen one is marked by a ring and a tick, not colour alone. */
/** The end labels default to the fear scale. Other scales (the confidence questions) pass their own. */
export function RatingPad({ value, onChange, label, low, high }: {
  value: Rating | null; onChange(v: Rating): void; label: string; low?: string; high?: string;
}) {
  const { t } = useApp();
  const row = (from: number, to: number) => (
    <div className="grid grid-cols-6 gap-1">
      {Array.from({ length: to - from + 1 }, (_, i) => (from + i) as Rating).map((n) => {
        const on = value === n;
        return (
          <button
            key={n} type="button" aria-pressed={on} aria-label={`${n}${on ? `, ${t("rating.selected")}` : ""}`}
            onClick={() => onChange(n)}
            className={`min-h-tap rounded-xl border-2 text-lg font-semibold tabular ${on ? "border-ink bg-ink text-paper" : "border-edge bg-card text-ink hover:border-ink"}`}
          >
            {n}{on ? <span aria-hidden className="ml-0.5 text-sm">{"✓"}</span> : null}
          </button>
        );
      })}
    </div>
  );
  return (
    <fieldset className="space-y-2 border-0 p-0 m-0">
      <legend className="sr-only">{label}</legend>
      {row(0, 5)}
      {row(6, 10)}
      <div className="flex justify-between gap-4 text-sm text-muted"><span>{low ?? t("rating.none")}</span><span className="text-right">{high ?? t("rating.worst")}</span></div>
    </fieldset>
  );
}
