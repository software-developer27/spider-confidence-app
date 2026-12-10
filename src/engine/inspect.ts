// src/engine/inspect.ts
// Read-only views over a ProtocolDefinition for the Protocol Inspector: where every rule and text
// comes from, which pictures are still placeholders, and the whole protocol as plain text.
import type {
  MediaSlot, ProtocolDefinition, Provenance, ReviewFlag, SourceId,
} from "../data/protocol.types";
import { formatDuration } from "./format";

export interface ProvenanceItem {
  kind: "step" | "rule" | "screen" | "safety" | "confidence" | "miniTool";
  id: string;
  label: string;
  provenance: Provenance;
  text: string;       // the words themselves, so a reviewer can read what is being flagged
}

export function collectProvenance(p: ProtocolDefinition): ProvenanceItem[] {
  const out: ProvenanceItem[] = [];
  for (const s of p.steps) out.push({ kind: "step", id: s.id, label: `Step ${s.number}. ${s.title}`, provenance: s.provenance, text: s.task });
  for (const r of p.ruleNotes) out.push({ kind: "rule", id: r.id, label: r.title, provenance: r.provenance, text: r.text });
  for (const c of p.confidenceItems) out.push({ kind: "confidence", id: c.id, label: "Confidence question", provenance: c.provenance, text: c.question });
  out.push({
    kind: "safety", id: "safety", label: "Safety screen and wording", provenance: p.safety.provenance,
    text: [...p.safety.ticks, p.safety.checkFirstText, p.safety.watchOnlyText, p.safety.stopAndSettleText, p.safety.evidenceLine].join("\n"),
  });
  out.push({ kind: "miniTool", id: p.miniTool.id, label: p.miniTool.title, provenance: p.miniTool.provenance, text: p.miniTool.prompt });
  for (const sc of p.screens) {
    out.push({ kind: "screen", id: sc.id, label: `${sc.id}: ${sc.name}`, provenance: sc.provenance, text: [sc.title, ...sc.lines].filter(Boolean).join("\n") });
  }
  return out;
}

export function itemsWithFlag(p: ProtocolDefinition, flag: ReviewFlag): ProvenanceItem[] {
  return collectProvenance(p).filter((i) => i.provenance.flags.includes(flag));
}

/** For each of the 12 sources: which items cite it. An empty list is a finding, not an error. */
export function sourceMatrix(p: ProtocolDefinition): Array<{ id: SourceId; title: string; citedBy: ProvenanceItem[] }> {
  const items = collectProvenance(p);
  return p.citations.map((c) => ({ id: c.id, title: c.title, citedBy: items.filter((i) => i.provenance.sources.includes(c.id)) }));
}

export interface MediaUse { slot: MediaSlot; usedBy: string[] }

/** Pictures and clips with a file but no credit or licence written down. A launch blocker, not an error. */
export function framesWithoutCredit(p: ProtocolDefinition): Array<{ slotId: string; file: string }> {
  const out: Array<{ slotId: string; file: string }> = [];
  const seen = new Set<string>();
  for (const m of mediaUses(p)) for (const f of m.slot.frames) {
    if (f.credit === null && !seen.has(f.file)) { seen.add(f.file); out.push({ slotId: m.slot.id, file: f.file }); }
  }
  return out;
}

/** Every picture or clip the protocol refers to, and where it is used. */
export function mediaUses(p: ProtocolDefinition): MediaUse[] {
  const map = new Map<string, MediaUse>();
  const add = (slot: MediaSlot | null | undefined, by: string) => {
    if (!slot) return;
    const cur = map.get(slot.id) ?? { slot, usedBy: [] };
    if (!cur.usedBy.includes(by)) cur.usedBy.push(by);
    map.set(slot.id, cur);
  };
  for (const s of p.steps) {
    add(s.full?.media, `Step ${s.number}`);
    add(s.easier?.media, `Step ${s.number} (easier)`);
    add(s.standInMedia, `Step ${s.number} (stand-in clip)`);
  }
  for (const t of p.miniTool.tiles) add(t.media, "Starting Step Finder");
  return [...map.values()];
}

/** The whole protocol as plain text, for an examiner to read, print or diff. */
export function protocolToMarkdown(p: ProtocolDefinition): string {
  const L: string[] = [];
  const flagText = (pr: Provenance) => {
    const parts = [
      pr.sources.length ? `sources ${pr.sources.join(", ")}` : "no source",
      pr.synthesisRefs.length ? `synthesis ${pr.synthesisRefs.join(", ")}` : "",
      ...pr.flags.map((f) => (f === "designChoice" ? "design choice" : "needs review")),
    ].filter(Boolean);
    return parts.join("; ");
  };
  L.push(`# ${p.title}`, "", p.tagline, "", `Blueprint ${p.id}. Content version ${p.contentVersion}. Saved-data version ${p.schemaVersion}.`, "");

  L.push("## Steps", "");
  for (const st of p.stages) {
    L.push(`### Stage ${st.number}: ${st.name}`, "");
    for (const id of st.stepIds) {
      const s = p.steps.find((x) => x.id === id);
      if (!s) continue;
      L.push(`**Step ${s.number}. ${s.title}**`, "", s.task, "");
      if (s.full) L.push(`- Full version: ${s.full.label} (${formatDuration(p.strings, s.full.seconds)})`);
      if (s.easier) L.push(`- Easier version: ${s.easier.label} (${formatDuration(p.strings, s.easier.seconds)})`);
      if (s.track) L.push(`- Track: ${s.track === "real" ? "real life" : "on screen"}${s.needsRealSpider ? ", needs a real spider in view" : ""}`);
      if (s.standInStep) L.push(`- No spider today: uses the stand-in clip (step ${p.steps.find((x) => x.id === s.standInStep)?.number})`);
      L.push(`- Where it comes from: ${flagText(s.provenance)}`, `- Why: ${s.provenance.why}`, "");
    }
  }

  L.push("## Pictures and clips", "", "On the step card each stays hidden until the person taps Show, and a pair is shown side by side. On the timer screen the picture shows from the start (tapping Start is the choice to look) and can be hidden at any time. Pictures that come as a pair are shown one after the other there, each for half of the step's time.", "");
  for (const m of mediaUses(p)) {
    L.push(`**${m.slot.description}** (${m.slot.kind}). Used by: ${m.usedBy.join("; ")}.`, "");
    if (m.slot.frames.length === 0) L.push("- No file installed yet: a placeholder is shown.");
    m.slot.frames.forEach((f, i) => L.push(`- ${i + 1}. ${f.file}: ${f.description}. Credit: ${f.credit ?? "not recorded yet"}`));
    L.push("");
  }

  L.push("## Rules", "", "| Rule | Value |", "|---|---|");
  const r = p.rules;
  L.push(
    `| A step clears when peak fear is at most | ${r.clear.maxPeakFear} out of 10 |`,
    `| "It left" counts after at least | ${r.clear.minSecondsWhenItLeft} seconds |`,
    `| Completed attempts that clear a step when the rating is skipped | ${r.clear.completionsWhenRatingSkipped} |`,
    `| Counted attempts per step per session | ${r.limits.attemptsPerStepPerSession} |`,
    `| Session length | about ${r.limits.sessionMinutes} minutes |`,
    `| Stuck screen after counted, uncleared attempts | ${r.limits.stuckAfterAttempts} |`,
    `| Wait before the rating opens | ${r.limits.waitBeforeRatingSeconds} seconds |`,
    `| A session ends after this much quiet | ${r.limits.idleMinutesEndsSession} minutes |`,
    `| Default start | step ${p.steps.find((x) => x.id === r.start.defaultStep)?.number} |`,
    `| Booster dates | ${r.booster.weeksAfterFinish.join(", ")} weeks after finishing |`,
    `| Backup reminder | after practice on ${r.nudges.backupAfterPracticeDays} different days and at least ${r.nudges.backupFirstAfterDays} days in; then at most every ${r.nudges.backupRepeatAfterDays} days |`,
    "",
  );
  for (const n of p.ruleNotes) L.push(`### ${n.title}`, "", n.text, "", `Where it comes from: ${flagText(n.provenance)}. ${n.provenance.why}`, "");

  L.push("## Safety wording", "");
  for (const t of p.safety.ticks) L.push(`- ${t}`);
  L.push("", `${p.safety.checkFirstLabel}: ${p.safety.checkFirstText}`, "", p.safety.watchOnlyText, "", p.safety.stopAndSettleText, "", p.safety.evidenceLine, "");
  L.push(`Where it comes from: ${flagText(p.safety.provenance)}. ${p.safety.provenance.why}`, "");

  L.push("## The three confidence questions", "");
  for (const c of p.confidenceItems) L.push(`- ${c.question} (${c.lowLabel}; ${c.highLabel})`);
  L.push("", "## Helpers people can tick", "", p.helpers.map((h) => h.label).join("; "), "");

  L.push("## Every screen", "");
  for (const sc of p.screens) {
    L.push(`### ${sc.id}. ${sc.name}`, "", `When: ${sc.when}`, "");
    if (sc.title) L.push(`Title: ${sc.title}`);
    for (const l of sc.lines) L.push(`- ${l}`);
    if (sc.buttons.length) L.push("", `Buttons: ${sc.buttons.map((b) => `[${b.label}]`).join(" ")}`);
    for (const v of sc.variants) { L.push("", `Variant "${v.id}": ${v.title}`); for (const l of v.lines) L.push(`- ${l}`); }
    L.push("", `Where it comes from: ${flagText(sc.provenance)}. ${sc.provenance.why}`, "");
  }

  L.push("## Sources", "");
  for (const c of p.citations) {
    L.push(`**${c.id}. ${c.title}**`, `${c.authors}${c.year ? `, ${c.year}` : ""}. ${c.design}.`, `Used for: ${c.usedFor}`, `Cannot tell us: ${c.limits}`, "");
  }
  return L.join("\n");
}
