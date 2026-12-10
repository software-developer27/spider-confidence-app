import type { Provenance } from "../../data/protocol.types";

/** Sources and flags as plain text badges. Colour never carries the meaning on its own. */
export function Where({ provenance }: { provenance: Provenance }) {
  return (
    <div className="space-y-1 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        {provenance.sources.length === 0
          ? <span className="rounded border border-line px-2 py-0.5 text-muted">no source</span>
          : provenance.sources.map((s) => <span key={s} className="rounded border border-accent bg-accent-soft px-2 py-0.5 font-medium">source {s}</span>)}
        {provenance.synthesisRefs.length > 0 ? <span className="text-muted">synthesis {provenance.synthesisRefs.join(", ")}</span> : null}
        {provenance.flags.includes("designChoice") ? <span className="rounded border border-line px-2 py-0.5">design choice</span> : null}
        {provenance.flags.includes("needsReview") ? <span className="rounded border-2 border-warn bg-warn-soft px-2 py-0.5 font-medium">needs review</span> : null}
      </div>
      <p className="text-muted">{provenance.why}</p>
    </div>
  );
}

export function SectionTitle({ children, id }: { children: React.ReactNode; id?: string }) {
  return <h2 id={id} className="mt-8 border-b border-line pb-1 text-xl font-semibold">{children}</h2>;
}

export function Pill({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full border-2 px-2.5 py-0.5 text-sm font-medium ${ok ? "border-accent bg-accent-soft" : "border-warn bg-warn-soft"}`}>
      <span aria-hidden className="mr-1">{ok ? "✓" : "✗"}</span>{children}
    </span>
  );
}

/** Highlights {slots} in a screen's text so an examiner can see what is filled in at run time. */
export function WithSlots({ text }: { text: string }) {
  const parts = text.split(/(\{[^}]+\})/g);
  return <>{parts.map((part, i) => (/^\{[^}]+\}$/.test(part)
    ? <code key={i} className="rounded bg-accent-soft px-1 text-sm">{part}</code> : <span key={i}>{part}</span>))}</>;
}
