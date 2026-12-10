import assert from "node:assert/strict";
import { test } from "node:test";
import { protocol as p } from "../src/data/protocol";
import { pauseAttempt, startAttempt } from "../src/engine/draft";
import { draftFrameIndex, draftMedia, frameIndexAt } from "../src/engine/media";
import { fixedClock } from "../src/engine/clock";
import { newSavedData } from "../src/engine/progress";

test("two pictures switch exactly at half time, and the total is unchanged", () => {
  const planned = 60_000;
  assert.equal(frameIndexAt(2, planned, 60_000), 0);
  assert.equal(frameIndexAt(2, planned, 30_001), 0);
  assert.equal(frameIndexAt(2, planned, 30_000), 1);
  assert.equal(frameIndexAt(2, planned, 1), 1);
  assert.equal(frameIndexAt(2, planned, 0), 1);
  // each picture gets half of the seconds
  let first = 0;
  for (let s = 0; s < 60; s++) if (frameIndexAt(2, planned, planned - s * 1000) === 0) first++;
  assert.equal(first, 30);
});

test("the index is always valid, whatever the inputs", () => {
  assert.equal(frameIndexAt(1, 60_000, 10_000), 0);
  assert.equal(frameIndexAt(0, 60_000, 10_000), 0);
  assert.equal(frameIndexAt(2, 0, 0), 0);
  assert.equal(frameIndexAt(2, 60_000, -5_000), 1, "time past the end stays on the last picture");
  assert.equal(frameIndexAt(2, 60_000, 90_000), 0, "more time left than planned stays on the first");
  assert.equal(frameIndexAt(3, 90_000, 59_999), 1);
  assert.equal(frameIndexAt(3, 90_000, 29_999), 2);
});

test("every picture slot has pictures, in pairs for photos and drawings, and one clip for video", () => {
  const seen = new Set<string>();
  for (const s of p.steps) for (const v of [s.full, s.easier]) if (v?.media) seen.add(v.media.id);
  for (const t of p.miniTool.tiles) seen.add(t.media.id);
  assert.ok(seen.size >= 4);
  for (const s of p.steps) for (const v of [s.full, s.easier, undefined]) {
    const m = v?.media;
    if (!m) continue;
    assert.ok(m.frames.length >= 1, `${m.id} has no files`);
    if (m.kind === "video") assert.equal(m.frames.length, 1, `${m.id} is a clip: one file`);
    else assert.equal(m.frames.length, 2, `${m.id} is a pair`);
    for (const f of m.frames) assert.ok(f.description.trim().length > 10, `${f.file} needs a description`);
  }
});

test("an attempt picks up the pictures of its step, and none on a real-life step", () => {
  const clock = fixedClock("2026-03-02T10:00:00Z");
  const base = newSavedData(p, clock);
  const mk = (rungId: "R1" | "R2" | "R3" | "R5", variant: "full" | "easier", source: "screen" | "real" | "standIn") =>
    startAttempt(p, base, { rungId, variant, source, place: "home", helpersUsed: [], expectedFear: null }, clock).draft!;
  const r2 = mk("R2", "full", "screen");
  assert.equal(draftMedia(p, r2)?.id, "photo-small");
  assert.equal(draftMedia(p, mk("R3", "easier", "screen"))?.id, "photo-small", "the easier version of step 3 uses the small photos");
  assert.equal(draftMedia(p, mk("R5", "full", "real")), null);
  assert.equal(draftMedia(p, mk("R5", "full", "standIn"))?.id, "video-standin");
});

test("the picture follows the timer, and a pause freezes it", () => {
  const start = fixedClock("2026-03-02T10:00:00Z");
  const data = startAttempt(p, newSavedData(p, start), { rungId: "R2", variant: "full", source: "screen", place: "home", helpersUsed: [], expectedFear: null }, start);
  const d = data.draft!;
  assert.equal(draftFrameIndex(p, d, fixedClock("2026-03-02T10:00:10Z")), 0);
  assert.equal(draftFrameIndex(p, d, fixedClock("2026-03-02T10:00:29Z")), 0);
  assert.equal(draftFrameIndex(p, d, fixedClock("2026-03-02T10:00:30Z")), 1);
  assert.equal(draftFrameIndex(p, d, fixedClock("2026-03-02T10:00:59Z")), 1);
  const paused = pauseAttempt(data, fixedClock("2026-03-02T10:00:20Z")).draft!;
  assert.equal(draftFrameIndex(p, paused, fixedClock("2026-03-02T10:30:00Z")), 0, "20 seconds in, paused for half an hour: still the first picture");
});
