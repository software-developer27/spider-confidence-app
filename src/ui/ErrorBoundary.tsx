import { Component, type ReactNode } from "react";
import type { ProtocolDefinition } from "../data/protocol.types";
import { rawSaved } from "../storage/raw";
import { saveTextFile } from "./download";

/**
 * If something breaks, say so plainly, keep the crisis line, and give three ways on: reload, open
 * Settings (to restore a backup or start again), or download the saved notes exactly as they are.
 */
export class ErrorBoundary extends Component<{ p: ProtocolDefinition; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    const s = this.props.p.strings;
    const raw = rawSaved();
    const btn = "min-h-tap w-full rounded-xl border-2 px-5 py-2 font-medium";
    return (
      <div className="mx-auto max-w-page space-y-4 px-4 py-10">
        <h1 className="text-2xl font-semibold">{s["error.title"]}</h1>
        <p>{s["error.body"]}</p>
        <button type="button" onClick={() => window.location.reload()} className={`${btn} border-accent bg-accent text-on-accent`}>
          {s["error.reload"]}
        </button>
        <button type="button" onClick={() => { window.location.hash = "#/settings"; window.location.reload(); }} className={`${btn} border-edge bg-card text-ink`}>
          {s["error.settings"]}
        </button>
        {raw ? (
          <button type="button" onClick={() => saveTextFile("spider-workbook-saved-notes.json", raw, "application/json")} className={`${btn} border-edge bg-card text-ink`}>
            {s["error.download"]}
          </button>
        ) : null}
        <p className="font-medium">{s["footer.crisis"]}</p>
      </div>
    );
  }
}
