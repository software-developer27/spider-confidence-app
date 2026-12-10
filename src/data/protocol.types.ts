// src/data/protocol.types.ts
// Pure types. No imports, no logic, no React. Another protocol can reuse them unchanged.

/* ------------------------------------------------------------------ */
/* 1. Identifiers and closed value sets                                */
/* ------------------------------------------------------------------ */

export type BlueprintId = "A"; // "B" | "C" can be added later without touching the engine

export type RungId =
  | "R1" | "R2" | "R3" | "R4" | "R5" | "R6"
  | "R7" | "R8" | "R9" | "R10" | "R11" | "R12";
export type PracticeRungId = Exclude<RungId, "R12">; // R12 is the booster plan, not practice

export type StageId = "look" | "near" | "close" | "yourLife" | "keepIt";
export type Track = "screen" | "real";
export type AttemptSource = "screen" | "real" | "standIn";
export type Place = "home" | "outdoors" | "avoidedPlace" | "other";
export type Variant = "full" | "easier" | "varied";
export type EndState = "completed" | "itLeft30plus" | "stoppedEarly";
export type StopReason = "tooHard" | "interrupted" | "feltUnwell" | "other";
export type RatingSkipReason = "tooHardToRate" | "interrupted" | "other";
export type Rating = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type HelperId =
  | "lookAway" | "phone" | "otherPerson" | "musicOrTalk" | "foodDrink"
  | "doorOpen" | "checkRoomFirst" | "protectiveGear" | "other";

export type RungStatus = "locked" | "open" | "cleared" | "leftOpen";
export type ClearedBy = "rule" | "twoCompletions";
export type CheckpointKind = "baseline" | "stage" | "final" | "booster";
export type SessionEndReason = "attemptCap" | "timeCap" | "userDone" | "stopped" | "feltUnwell";
export type StuckChoice = "easier" | "changeOne" | "leaveOpen";
export type BoosterVariation = "newPlace" | "newTime" | "differentSize";
export type ConfidenceItemId = "confLook" | "confRoom" | "confAvoided";
export type TimeBandId = "morning" | "afternoon" | "evening" | "night";

/** Ids of the 12 research sources, as tagged in 01_RESEARCH_SYNTHESIS. */
export type SourceId =
  | "30" | "B1" | "07" | "13" | "31" | "39"
  | "14" | "36" | "34" | "19" | "35" | "32";

export type ReviewFlag = "designChoice" | "needsReview";

export type ScreenId =
  | "A0" | "A1" | "A2" | "A3" | "A4" | "A5" | "A6" | "A7" | "A8"
  | "A9" | "A10" | "A11" | "A12" | "A13" | "A14" | "A15"
  | "settle" | "finder" | "progress" | "settings" | "about" | "check";

/* ------------------------------------------------------------------ */
/* 2. Provenance: every rule, step and text says where it comes from   */
/* ------------------------------------------------------------------ */

export interface Provenance {
  sources: SourceId[];      // research it rests on; empty = none of the 12
  synthesisRefs: string[];  // sections of 01_RESEARCH_SYNTHESIS, e.g. "3.8", "5.1"
  flags: ReviewFlag[];      // [design choice] and/or [needs review]
  why: string;              // one plain sentence the Protocol Inspector shows
}

/* ------------------------------------------------------------------ */
/* 3. The protocol definition (src/data/protocol.ts exports one)       */
/* ------------------------------------------------------------------ */

export interface ProtocolDefinition {
  id: BlueprintId;
  schemaVersion: number;       // version of SavedData this content writes
  contentVersion: string;      // bumped when wording or rules change
  title: string;
  tagline: string;
  stages: StageDef[];
  steps: StepDef[];            // R1..R12 in order
  rules: RuleSet;              // every number the engine uses
  ruleNotes: RuleNote[];       // the same rules in words, for the Inspector
  helpers: HelperDef[];
  confidenceItems: ConfidenceItemDef[];
  safety: SafetyDef;
  miniTool: MiniToolDef;
  screens: ScreenDef[];        // all visible text, one entry per screen
  strings: Record<string, string>; // shared labels: footer, menu, chips, banners (addition)
  summary: SummaryCopy;        // wording of the Practice Summary
  language: LanguageRules;
  citations: Citation[];
}

export interface StageDef {
  id: StageId;
  number: number;
  name: string;
  kind: "practice" | "plan";
  stepIds: RungId[];
  doneText: string;            // the plain "Stage 2 done" card
}

/** One picture or clip. The words describe what is in it, for people who cannot see it. */
export interface MediaFrame {
  file: string;                // path under public/media/
  description: string;         // alt text: what the picture shows, in plain words
  credit: string | null;       // who made it and under what licence; null = not recorded yet
}

export interface MediaSlot {
  id: string;
  kind: "drawing" | "photo" | "video";
  description: string;         // what the slot is for ("close-up, harmless species")
  /**
   * Empty = a placeholder card is shown. Two or more pictures are shown one after the other, each for an
   * equal share of the step's time, so the total time looking at pictures is the same as with one.
   * A video is one frame and plays on a loop.
   */
  frames: MediaFrame[];
  revealOnTap: true;           // type-level rule: never shown before a tap (Show on the step card, or Start on the timer)
}

export interface StepVariant {
  label: string;               // "Small photo, 90 s"
  seconds: number;
  distanceCm: number | null;
  distanceMode: "about" | "atLeast" | null;
  media: MediaSlot | null;
}

export interface StepDef {
  id: RungId;
  number: number;              // 1..12
  stage: StageId;
  kind: "practice" | "plan";
  title: string;
  task: string;                // one sentence, watch only
  full: StepVariant | null;    // null for R12
  easier: StepVariant | null;
  track: Track | null;         // null for R12
  needsRealSpider: boolean;
  defaultPlace?: Place;        // the place picked in advance on the step card (step 10: a place you avoid)
  standInStep: RungId | null;  // what "No spider today" opens (R4 with a new clip)
  variationOf: RungId | null;  // R9 is compared with R8
  standInMedia?: MediaSlot | null; // the stand-in clip shown instead of a real spider (addition)
  provenance: Provenance;
}

/* ---- rules: numbers only, logic lives in src/engine/rules.ts ---- */

export interface TimeBand { id: TimeBandId; fromHour: number; toHour: number } // [from, to) hours

export interface RuleSet {
  clear: {
    maxPeakFear: number;                   // 4
    minSecondsWhenItLeft: number;          // 30
    completionsWhenRatingSkipped: number;  // 2
  };
  limits: {
    attemptsPerStepPerSession: number;     // 3
    sessionMinutes: number;                // 20
    stuckAfterAttempts: number;            // 6
    waitBeforeRatingSeconds: number;       // 20
    idleMinutesEndsSession: number;        // 60
  };
  start: { defaultStep: PracticeRungId; startableSteps: PracticeRungId[] };
  variation: { step: PracticeRungId; comparedWith: PracticeRungId; differIn: Array<"spider" | "place" | "timeOfDay">; timeBands: TimeBand[] };
  stuck: { choices: StuckChoice[]; leaveOpenUnlocksNext: boolean };
  confidence: { askAt: "sessionStartOnly"; repeatAfterStages: StageId[] };
  /**
   * The "download a backup" banner. Quiet at first: it appears only after the person has practised on
   * `afterPracticeDays` different days and `firstAfterDays` days have passed since they started. After a
   * backup or a "Not now" it stays away for `repeatAfterDays` days.
   */
  nudges: { backupAfterPracticeDays: number; backupFirstAfterDays: number; backupRepeatAfterDays: number };
  booster: { weeksAfterFinish: number[]; variations: BoosterVariation[] };
  calendar: { nextPracticeAfterDays: number };   // default date on A12 (addition)
}

export type RuleId =
  | "clear" | "skippedRating" | "variation" | "caps" | "stuck"
  | "standIn" | "startPoint" | "unlock" | "confidenceTiming" | "booster" | "completion";

export interface RuleNote {
  id: RuleId;
  title: string;
  text: string;
  provenance: Provenance;
}

/* ---- content blocks ---- */

export interface HelperDef { id: HelperId; label: string }

export interface ConfidenceItemDef {
  id: ConfidenceItemId;
  question: string;
  lowLabel: string;            // 0 = not at all sure
  highLabel: string;           // 10 = completely sure
  provenance: Provenance;
}

export interface SafetyDef {
  ticks: [string, string, string];
  checkFirstLabel: string;
  checkFirstText: string;
  watchOnlyText: string;
  stopAndSettleText: string;
  emergencyNumber: string;     // "112"
  evidenceLine: string;        // the fixed "not tested as a stand-alone tool" line
  provenance: Provenance;
}

export interface MiniToolDef {
  id: "startingStepFinder";
  title: string;
  prompt: string;              // "Tap the first one that feels like a 4 or 5 out of 10..."
  tiles: Array<{ stepId: PracticeRungId; label: string; media: MediaSlot }>;
  resultText: string;          // "Your starting step: Step {n}. {title}"
  provenance: Provenance;
}

export interface ButtonDef { id: string; label: string; kind: "primary" | "secondary" | "link" }

export interface ScreenVariant { id: string; title: string; lines: string[] }

export interface ScreenDef {
  id: ScreenId;
  name: string;                // examiner-facing name, e.g. "Step card"
  when: string;                // examiner-facing: when this screen appears
  title: string;
  lines: string[];             // visible text, in order; may contain {slots}
  slots: string[];             // names of the {slots} the lines use
  buttons: ButtonDef[];
  variants: ScreenVariant[];   // e.g. the three result cards on A9; otherwise []
  provenance: Provenance;
}

export interface SummaryCopy {
  title: string;
  footer: string;              // "Made on this device. Not a test or a medical record."
  sentences: Array<{ id: string; text: string }>; // fixed templates, neutral wording
}

export interface LanguageRules {
  avoidWords: string[];        // matched on word boundaries, case-insensitive
  allowedPhrases: string[];    // exact strings where an avoided word is negated or quoted
}

export interface Citation {
  id: SourceId;
  title: string;
  authors: string;
  year: number | null;
  design: string;              // e.g. "single-arm, n = 25"
  usedFor: string;             // what this workbook takes from it
  limits: string;              // what it cannot tell us
  link: string | null;         // plain link the person may follow; never fetched by the app
}

/* ------------------------------------------------------------------ */
/* 4. Saved progress (localStorage key "scw", exported as .json)       */
/* ------------------------------------------------------------------ */

export interface Profile {
  age18Confirmed: boolean;
  safetyAcceptedAt: string | null;   // ISO date-time
  helpers: HelperId[];
}

export interface Checkpoint {
  checkpointId: string;
  kind: CheckpointKind;
  takenAt: string;                   // always at session start
  confLook: Rating | null;
  confRoom: Rating | null;
  confAvoided: Rating | null;
  stagesDone?: number;               // stages done when taken, so one check covers them all (addition)
}

export interface RungState {
  rungId: RungId;
  status: RungStatus;
  attemptCount: number;
  clearedAt: string | null;
  clearedBy: ClearedBy | null;
}

export interface Attempt {
  attemptId: string;
  sessionId: string;
  rungId: PracticeRungId;
  variant: Variant;
  source: AttemptSource;
  startedAt: string;
  plannedSeconds: number;
  actualSeconds: number;
  pauseCount: number;
  endState: EndState;
  stopReason: StopReason | null;
  peakFear: Rating | null;
  ratingSkipReason: RatingSkipReason | null;   // a skip is data, not a blank
  helpersUsed: HelperId[];
  place: Place;
  cleared: boolean;
  note?: string;                               // 140 characters at most
  expectedFear?: Rating | null;                // addition: the optional "my guess"
  differentSpider?: boolean;                   // addition: on step 9, the person says it is not the spider from step 8
  variedBy?: Array<"spider" | "place" | "timeOfDay">; // addition: on step 9, what the person ticked as different from step 8
  tzOffsetMinutes?: number;                    // addition: the device's UTC offset when the attempt started (daylight saving)
}

export interface Session {
  sessionId: string;
  startedAt: string;
  endedAt: string | null;
  attemptIds: string[];
  endReason: SessionEndReason | null;
}

export interface StuckEvent { rungId: PracticeRungId; shownAt: string; choice: StuckChoice }

export interface Plan {
  boosterDates: string[];                      // up to 3, ISO dates
  boosterVariations: BoosterVariation[];       // up to 3
  icsDownloadedAt: string | null;
}

export type ThemeChoice = "system" | "light" | "dark";

export interface Settings {
  theme?: ThemeChoice;       // addition: colours; missing means "system" (follow the device)
  shareCounts?: boolean;     // addition: anonymous step counts; missing means on
  sound: boolean;
  vibration: boolean;
  lastBackupAt: string | null;
  backupNudgeDismissedAt: string | null;
}

/** Addition: lets a timer survive a phone that went to sleep. Absolute times, never counters. */
export interface AttemptDraft {
  sessionId: string;
  rungId: PracticeRungId;
  variant: Variant;
  source: AttemptSource;
  place: Place;
  helpersUsed: HelperId[];
  expectedFear: Rating | null;
  differentSpider?: boolean;        // step 9 only (addition)
  variedBy?: Array<"spider" | "place" | "timeOfDay">; // step 9 only (addition)
  tzOffsetMinutes?: number;         // the UTC offset at the start (addition)
  phase: "timer" | "paused" | "waiting" | "rating";
  startedAt: string;
  timerEndsAt: string | null;
  pausedRemainingMs: number | null;
  pauseCount: number;
  endedAt: string | null;           // set when the timer ended or "It left" was tapped (addition)
  endState: EndState | null;        // frozen at that moment (addition)
  actualSeconds: number | null;     // frozen at that moment (addition)
}

export interface SavedData {
  schemaVersion: number;
  blueprint: BlueprintId;
  createdAt: string;
  profile: Profile;
  checkpoints: Checkpoint[];
  rungs: RungState[];                          // 12 fixed entries
  attempts: Attempt[];
  sessions: Session[];
  stuckEvents: StuckEvent[];
  plan: Plan;
  settings: Settings;
  draft: AttemptDraft | null;
}

/** The .json backup: the same data, with the four header fields first. */
export type BackupFile = SavedData & { exportedAt: string };

/* ------------------------------------------------------------------ */
/* 5. The Practice Summary (the added feature), computed, never stored */
/* ------------------------------------------------------------------ */

export interface PracticeSummary {
  generatedAt: string;
  firstPracticeAt: string | null;              // addition: start of the date range
  ladder: Array<{ stepId: PracticeRungId; title: string; status: RungStatus }>;
  counts: { cleared: number; leftOpen: number; ahead: number; of: number };
  practice: {
    days: number; attempts: number; minutes: number;
    screenAttempts: number; realAttempts: number; standInAttempts: number;
    skippedRatings: number; stoppedEarly: number;
  };
  perStep: Array<{
    stepId: PracticeRungId; attempts: number; ratedAttempts: number;
    lowestPeak: Rating | null; highestPeak: Rating | null; averagePeak: number | null;
    clearedAt: string | null;
  }>;
  confidence: { baseline: Checkpoint | null; latest: Checkpoint | null };
  helpers: HelperId[];
  sentences: string[];                         // neutral facts built from SummaryCopy
  notes: Array<{ attemptId: string; startedAt: string; rungId: PracticeRungId; note: string }>;
  nextStep: { stepId: RungId; text: string } | null;
  booster: { dates: string[]; variations: BoosterVariation[] } | null;
}
