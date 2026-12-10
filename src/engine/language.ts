// src/engine/language.ts
// The language check: every sentence a person can read is scanned. It enforces the user-voice rules
// (non-clinical words, no emojis, no success-rate percentages, no game or guilt wording) so a later
// edit to protocol.ts cannot quietly break them. Citations are exempt: they quote the research.
import type { ProtocolDefinition, MediaSlot, StepVariant } from "../data/protocol.types";

export interface Finding {
  rule: "avoidWord" | "emoji" | "percent" | "tone";
  where: string;   // e.g. "screens.A9.variants.cleared.lines[1]"
  match: string;
  text: string;
}

export interface TextItem { where: string; text: string; scope: "visible" | "notes" }

/** Words that read as a game, a grade or a telling-off. Checked on word boundaries, case-insensitive. */
export const TONE_WORDS = [
  "streak", "streaks", "badge", "badges", "confetti", "congratulations", "congrats", "well done", "great job",
  "good job", "you failed", "failed", "failure", "give up", "don't quit", "do not quit", "almost there",
  "level up", "leaderboard", "points", "reward", "rewards", "winner", "champion", "keep it up", "you must",
  "you should have", "lazy", "weak",
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordRe = (w: string) => new RegExp(`(?<![A-Za-z0-9])${escapeRe(w)}(?![A-Za-z0-9])`, "i");

function pushMedia(out: TextItem[], where: string, m: MediaSlot | null | undefined) {
  if (!m) return;
  out.push({ where: `${where}.description`, text: m.description, scope: "visible" });
  m.frames.forEach((f, i) => out.push({ where: `${where}.frames[${i}].description`, text: f.description, scope: "visible" }));
}

function pushVariant(out: TextItem[], where: string, v: StepVariant | null) {
  if (!v) return;
  out.push({ where: `${where}.label`, text: v.label, scope: "visible" });
  pushMedia(out, `${where}.media`, v.media);
}

/** Every piece of text in the protocol, with a path that says where it lives. */
export function collectTexts(p: ProtocolDefinition): TextItem[] {
  const out: TextItem[] = [];
  const add = (where: string, text: string, scope: TextItem["scope"] = "visible") => out.push({ where, text, scope });

  add("title", p.title); add("tagline", p.tagline);
  for (const s of p.stages) { add(`stages.${s.id}.name`, s.name); add(`stages.${s.id}.doneText`, s.doneText); }
  for (const s of p.steps) {
    const w = `steps.${s.id}`;
    add(`${w}.title`, s.title); add(`${w}.task`, s.task);
    pushVariant(out, `${w}.full`, s.full); pushVariant(out, `${w}.easier`, s.easier);
    pushMedia(out, `${w}.standInMedia`, s.standInMedia);
    add(`${w}.why`, s.provenance.why, "notes");
  }
  for (const n of p.ruleNotes) {
    add(`ruleNotes.${n.id}.title`, n.title, "notes"); add(`ruleNotes.${n.id}.text`, n.text, "notes");
    add(`ruleNotes.${n.id}.why`, n.provenance.why, "notes");
  }
  for (const h of p.helpers) add(`helpers.${h.id}`, h.label);
  for (const c of p.confidenceItems) {
    add(`confidenceItems.${c.id}.question`, c.question);
    add(`confidenceItems.${c.id}.low`, c.lowLabel); add(`confidenceItems.${c.id}.high`, c.highLabel);
  }
  const sf = p.safety;
  sf.ticks.forEach((t, i) => add(`safety.ticks[${i}]`, t));
  add("safety.checkFirstLabel", sf.checkFirstLabel); add("safety.checkFirstText", sf.checkFirstText);
  add("safety.watchOnlyText", sf.watchOnlyText); add("safety.stopAndSettleText", sf.stopAndSettleText);
  add("safety.evidenceLine", sf.evidenceLine);
  add("miniTool.title", p.miniTool.title); add("miniTool.prompt", p.miniTool.prompt);
  add("miniTool.resultText", p.miniTool.resultText);
  for (const t of p.miniTool.tiles) { add(`miniTool.tiles.${t.stepId}.label`, t.label); pushMedia(out, `miniTool.tiles.${t.stepId}.media`, t.media); }
  for (const sc of p.screens) {
    const w = `screens.${sc.id}`;
    add(`${w}.name`, sc.name, "notes"); add(`${w}.when`, sc.when, "notes");
    add(`${w}.title`, sc.title);
    sc.lines.forEach((l, i) => add(`${w}.lines[${i}]`, l));
    sc.buttons.forEach((b) => add(`${w}.buttons.${b.id}`, b.label));
    for (const v of sc.variants) {
      add(`${w}.variants.${v.id}.title`, v.title);
      v.lines.forEach((l, i) => add(`${w}.variants.${v.id}.lines[${i}]`, l));
    }
    add(`${w}.why`, sc.provenance.why, "notes");
  }
  for (const [k, v] of Object.entries(p.strings)) add(`strings.${k}`, v);
  add("summary.title", p.summary.title); add("summary.footer", p.summary.footer);
  for (const s of p.summary.sentences) add(`summary.sentences.${s.id}`, s.text);
  return out;
}

function stripAllowed(text: string, allowed: string[]): string {
  let t = text;
  // Longest phrases first, so "not therapy or medical advice" is removed before "not therapy".
  for (const phrase of [...allowed].sort((a, b) => b.length - a.length)) {
    t = t.replace(new RegExp(escapeRe(phrase), "gi"), " ");
  }
  return t;
}

const EMOJI = /\p{Extended_Pictographic}/u;
const PERCENT = /\d\s?%|\bper ?cent\b/i;

export function checkLanguage(p: ProtocolDefinition): Finding[] {
  const findings: Finding[] = [];
  for (const item of collectTexts(p)) {
    const cleaned = stripAllowed(item.text, p.language.allowedPhrases);

    for (const w of p.language.avoidWords) {
      const m = cleaned.match(wordRe(w));
      if (m) findings.push({ rule: "avoidWord", where: item.where, match: m[0], text: item.text });
    }
    for (const w of TONE_WORDS) {
      const m = cleaned.match(wordRe(w));
      if (m) findings.push({ rule: "tone", where: item.where, match: m[0], text: item.text });
    }
    const e = item.text.match(EMOJI);
    if (e) findings.push({ rule: "emoji", where: item.where, match: e[0], text: item.text });
    // Percentages are about success-rate claims shown to a person. An examiner note may quote a
    // research figure (a share of missing ratings, say), so notes are exempt from this one check.
    if (item.scope === "visible") {
      const pc = cleaned.match(PERCENT);
      if (pc) findings.push({ rule: "percent", where: item.where, match: pc[0], text: item.text });
    }
  }
  return findings;
}

/** Checks any text a screen builds at run time (the summary, for instance) with the same rules. */
export function checkText(p: ProtocolDefinition, where: string, text: string): Finding[] {
  const out: Finding[] = [];
  const cleaned = stripAllowed(text, p.language.allowedPhrases);
  for (const w of p.language.avoidWords) {
    const m = cleaned.match(wordRe(w)); if (m) out.push({ rule: "avoidWord", where, match: m[0], text });
  }
  for (const w of TONE_WORDS) {
    const m = cleaned.match(wordRe(w)); if (m) out.push({ rule: "tone", where, match: m[0], text });
  }
  const e = text.match(EMOJI); if (e) out.push({ rule: "emoji", where, match: e[0], text });
  const pc = cleaned.match(PERCENT); if (pc) out.push({ rule: "percent", where, match: pc[0], text });
  return out;
}
