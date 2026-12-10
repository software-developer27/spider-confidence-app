import { useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../../state/store";
import { ProtocolTab } from "./ProtocolTab";
import { ReviewTab } from "./ReviewTab";
import { RulesTab } from "./RulesTab";
import { ScreensTab } from "./ScreensTab";

type Tab = "protocol" | "screens" | "rules" | "review";
const TABS: Array<{ id: Tab; label: string; hint: string }> = [
  { id: "protocol", label: "Protocol", hint: "The whole protocol on one page" },
  { id: "screens", label: "Screens", hint: "Every screen, with a phone beside it" },
  { id: "rules", label: "Rules", hint: "Every rule, played through live" },
  { id: "review", label: "Review", hint: "What is still open" },
];

/**
 * The examiner's view. It reads the same protocol.ts as the app, so everything here is what the app
 * does, without having to practise anything to find out.
 */
export function Inspector() {
  const { p } = useApp();
  const [tab, setTab] = useState<Tab>("protocol");
  return (
    <div className="min-h-screen">
      <header className="no-print border-b border-line bg-card">
        <div className="mx-auto flex max-w-wide flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-sm text-muted">{p.title}</p>
            <h1 className="text-2xl font-semibold">Protocol Inspector</h1>
          </div>
          <Link to="/" className="inline-flex min-h-tap items-center rounded-xl border-2 border-edge px-4 no-underline text-ink">Back to the workbook</Link>
        </div>
        <div role="tablist" aria-label="Inspector sections" className="mx-auto flex max-w-wide gap-1 overflow-x-auto px-4">
          {TABS.map((t) => (
            <button
              key={t.id} role="tab" type="button" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`panel-${t.id}`}
              onClick={() => setTab(t.id)} title={t.hint}
              className={`min-h-tap shrink-0 border-b-4 px-4 font-medium ${tab === t.id ? "border-accent" : "border-transparent text-muted hover:text-ink"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>
      <main className="mx-auto max-w-wide px-4 py-6">
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          <p className="no-print mb-4 text-muted">{TABS.find((t) => t.id === tab)?.hint}.</p>
          {tab === "protocol" ? <ProtocolTab /> : tab === "screens" ? <ScreensTab /> : tab === "rules" ? <RulesTab /> : <ReviewTab />}
        </div>
      </main>
      <footer className="no-print border-t border-line bg-card">
        <p className="mx-auto max-w-wide px-4 py-4 font-medium">{p.strings["footer.crisis"]}</p>
      </footer>
    </div>
  );
}
