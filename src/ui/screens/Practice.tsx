import { useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import type { Rating, RatingSkipReason, StopReason } from "../../data/protocol.types";
import {
  draftPlannedSeconds, endDraftEarly, holdForStop, openRating, pauseAttempt, remainingMs, resumeAttempt,
  tickAttempt, waitRemainingMs,
} from "../../engine/draft";
import { clockText } from "../../engine/format";
import { draftFrameIndex, draftMedia } from "../../engine/media";
import { getStep, variantFor } from "../../engine/lookup";
import { distancePhrase } from "../distance";
import { useBarePage } from "../../state/chrome";
import { useFinishAttempt } from "../../state/finish";
import { useApp } from "../../state/store";
import { useNow } from "../../state/useNow";
import { Button } from "../components/Button";
import { ChoiceRow } from "../components/Chips";
import { TimerPicture } from "../components/MediaCard";
import { Page } from "../components/Page";
import { RatingPad } from "../components/RatingPad";
import { playCue } from "../cue";
import { useScreen } from "../screenText";

/** One route, four faces: the timer, the stop question, the 20-second wait and the rating. */
export function Practice() {
  const { data, lastResult } = useApp();
  const d = data.draft;
  if (!d) {
    const unwell = lastResult?.effects.some((e) => e.kind === "feltUnwell");
    return <Navigate to={!lastResult ? "/" : unwell ? "/settle" : "/result"} replace />;
  }
  if (d.phase === "timer" || d.phase === "paused") return <TimerView />;
  if (d.endState === "stoppedEarly") return <SaveStopped />;
  if (d.phase === "waiting") return <WaitView />;
  return <RateView />;
}

function TimerView() {
  const { p, data, clock, update, t, isPreview, previewSkip, saveFailed } = useApp();
  const a7 = useScreen("A7");
  const finish = useFinishAttempt();
  const [stopping, setStopping] = useState(false);
  const now = useNow(200);
  const d = data.draft;
  const cued = useRef(false);
  const ended = !!d && d.phase === "timer" && !!d.timerEndsAt && now >= Date.parse(d.timerEndsAt);
  // Only a running timer is bare. Paused, the page has its header and the crisis line again.
  const bare = !stopping && d?.phase === "timer";
  useBarePage(bare);

  useEffect(() => {
    if (!ended || cued.current) return;
    cued.current = true;
    update((x) => tickAttempt(p, x, clock));
    playCue({ sound: data.settings.sound, vibration: data.settings.vibration });
  }, [ended, update, p, clock, data.settings.sound, data.settings.vibration]);

  if (!d) return null;
  const left = remainingMs(d, clock) ?? 0;
  const planned = draftPlannedSeconds(p, d);
  const paused = d.phase === "paused";
  const slot = draftMedia(p, d);
  // Real-life steps keep their instruction in view. Only steps that need a spider talk about one (step 10 does not).
  const stepDef = getStep(p, d.rungId);
  const spiderStep = d.source === "real" && stepDef.needsRealSpider;
  const dist = d.source === "real" ? distancePhrase(t, variantFor(p, d.rungId, d.variant, d.source)) : null;
  const realLine = d.source !== "real" ? null
    : spiderStep ? (dist ? t("timer.realLine", { distance: dist }) : t("timer.realLineNoDistance"))
    : stepDef.task;
  const frameIndex = draftFrameIndex(p, d, clock);

  const stopWith = (reason: StopReason) => {
    const r = endDraftEarly(p, data, { type: "stop", reason }, clock);
    update(() => r.data);
    finish({ peakFear: null, ratingSkipReason: null, stopReason: reason });
  };

  if (stopping) {
    const reasons: StopReason[] = ["tooHard", "interrupted", "feltUnwell", "other"];
    return (
      <Page title={a7.vTitle("stop")} lead={a7.vLine("stop", 0)}>
        <ChoiceRow<StopReason>
          label={a7.vTitle("stop")} value={null} columns={1} onChange={stopWith}
          options={reasons.map((id) => ({ id, label: t(`stop.${id}`) }))}
        />
        <Button kind="secondary" onClick={() => { update((x) => resumeAttempt(x, clock)); setStopping(false); }}>{t("stop.back")}</Button>
      </Page>
    );
  }

  const itLeft = () => {
    const r = endDraftEarly(p, data, { type: "itLeft" }, clock);
    update(() => r.data);
    if (r.next === "save") finish({ peakFear: null, ratingSkipReason: null, stopReason: null }, { itLeftEarly: true });
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-page flex-col items-center justify-center gap-4 px-4 py-4 text-center">
      <div className="w-full">
        <h1 className="text-sm font-normal text-muted">{paused ? a7.vTitle("paused") : t("timer.remaining")}</h1>
        <p
          role="timer" aria-live="off" className="tabular font-semibold tracking-tight" data-testid="countdown"
          style={{ fontSize: "clamp(3rem, 22vw, 4.5rem)" }}
        >
          {clockText(left / 1000)}
        </p>
        <div className="mx-auto mt-3 h-2 w-56 max-w-full overflow-hidden rounded-full bg-line" aria-hidden>
          <div className="h-full bg-ink" style={{ width: `${Math.min(100, Math.max(0, 100 - (left / (planned * 1000)) * 100))}%` }} />
        </div>
      </div>
      {saveFailed ? <p role="alert" className="max-w-xs rounded-xl border-2 border-edge px-3 py-2 text-sm">{t("timer.saveFailed")}</p> : null}
      {realLine ? <p className="max-w-xs text-lg font-medium" data-testid="real-line">{realLine}</p> : null}
      {slot && slot.frames.length > 0 ? (
        <div className="w-full max-w-xs"><TimerPicture slot={slot} index={frameIndex} paused={paused} /></div>
      ) : null}
      <div className="w-full max-w-xs space-y-3">
        {paused
          ? <Button kind="primary" onClick={() => update((x) => resumeAttempt(x, clock))}>{a7.button("resume")}</Button>
          : <Button onClick={() => update((x) => pauseAttempt(x, clock))}>{a7.button("pause")}</Button>}
        {spiderStep ? <Button onClick={itLeft}>{a7.button("itLeft")}</Button> : null}
        <Button onClick={() => { update((x) => holdForStop(x, clock)); setStopping(true); }}>{a7.button("stop")}</Button>
        {isPreview ? <Button kind="link" onClick={() => previewSkip("timer")}>{t("timer.skip")}</Button> : null}
      </div>
    </div>
  );
}

/** A stopped attempt is saved at once. If the page was closed in between, it is saved here, never rated. */
function SaveStopped() {
  const finish = useFinishAttempt();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    finish({ peakFear: null, ratingSkipReason: null, stopReason: null });
  }, [finish]);
  return null;
}

function WaitView() {
  const { p, data, clock, update, t, isPreview, previewSkip } = useApp();
  const a8 = useScreen("A8");
  const a7 = useScreen("A7");
  useBarePage(true);
  useNow(250);
  const d = data.draft;
  const ms = d ? waitRemainingMs(p, d, clock) : 0;
  useEffect(() => { if (d && ms <= 0) update((x) => openRating(x)); }, [d, ms, update]);
  if (!d) return null;
  const seconds = Math.ceil(ms / 1000);
  return (
    <div className="mx-auto flex min-h-screen max-w-page flex-col items-center justify-center gap-4 px-4 py-8 text-center">
      {d.endState === "completed" ? <p className="text-muted">{a7.vTitle("done")}</p> : null}
      <h1 className="text-2xl font-semibold">{a8.title({ seconds })}</h1>
      <p className="text-lg text-muted">{a8.line(0)}</p>
      {isPreview ? <Button kind="link" block={false} onClick={() => previewSkip("wait")}>{t("wait.skip")}</Button> : null}
    </div>
  );
}

function RateView() {
  const { t, data } = useApp();
  const a8 = useScreen("A8");
  const finish = useFinishAttempt();
  const [peak, setPeak] = useState<Rating | null>(null);
  const [skipping, setSkipping] = useState(false);
  const [reason, setReason] = useState<RatingSkipReason | null>(null);
  const [note, setNote] = useState("");
  const choices = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  // Switching between rating and skipping moves focus to the choices that just appeared.
  useEffect(() => { if (first.current) { first.current = false; return; } choices.current?.focus(); }, [skipping]);
  const d = data.draft;
  if (!d) return null;
  const reasons: RatingSkipReason[] = ["tooHardToRate", "interrupted", "other"];
  const saveRating = () => { if (peak !== null) finish({ peakFear: peak, ratingSkipReason: null, stopReason: null, note }); };
  const saveSkip = () => { if (reason) finish({ peakFear: null, ratingSkipReason: reason, stopReason: null, note }); };

  return (
    <Page title={skipping ? a8.vTitle("skip") : a8.vTitle("rate")} lead={skipping ? a8.vLine("skip", 0) : a8.vLine("rate", 0)}>
      <div ref={choices} tabIndex={-1} role="group" aria-label={skipping ? a8.vTitle("skip") : a8.vTitle("rate")} className="outline-none">
        {skipping ? (
          <ChoiceRow<RatingSkipReason>
            label={a8.vLine("skip", 0)} value={reason} columns={1} onChange={setReason}
            options={reasons.map((id) => ({ id, label: t(`skip.${id}`) }))}
          />
        ) : (
          <RatingPad label={a8.vTitle("rate")} value={peak} onChange={setPeak} />
        )}
      </div>

      <details className="rounded-xl border border-line bg-card px-4 py-2">
        <summary className="min-h-tap flex items-center cursor-pointer font-medium">{t("note.add")}</summary>
        <div className="py-2 space-y-1">
          <label htmlFor="note" className="block text-sm text-muted">{t("note.label")}</label>
          <input
            id="note" type="text" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)}
            className="min-h-tap w-full rounded-xl border-2 border-edge bg-card px-3 text-ink"
          />
          <p className="text-sm text-muted tabular">{note.length}/140</p>
        </div>
      </details>

      {skipping ? (
        <>
          <Button kind="primary" disabled={!reason} onClick={saveSkip}>{a8.button("skipSave")}</Button>
          <div className="text-center"><Button kind="link" onClick={() => setSkipping(false)}>{t("nav.back")}</Button></div>
        </>
      ) : (
        <>
          <Button kind="primary" disabled={peak === null} onClick={saveRating}>{a8.button("save")}</Button>
          <div className="text-center"><Button kind="link" onClick={() => setSkipping(true)}>{a8.button("skip")}</Button></div>
        </>
      )}
    </Page>
  );
}
