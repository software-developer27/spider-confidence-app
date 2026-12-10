import { useEffect, useRef, useState } from "react";
import type { MediaFrame, MediaSlot } from "../../data/protocol.types";
import { useApp } from "../../state/store";
import { mediaUrl, useClipUrl, usePrefersReducedMotion } from "../mediaSource";
import { Button } from "./Button";

/** One picture or one looping clip, shown whole: never cropped. */
function FrameView({ frame, kind, mode, paused = false }: { frame: MediaFrame; kind: MediaSlot["kind"]; mode: "preview" | "timer"; paused?: boolean }) {
  if (kind !== "video") return <img src={mediaUrl(frame.file)} alt={frame.description} className="h-full w-full object-contain" />;
  return <Clip frame={frame} mode={mode} paused={paused} />;
}

function Clip({ frame, mode, paused }: { frame: MediaFrame; mode: "preview" | "timer"; paused: boolean }) {
  const { t } = useApp();
  const { url, failed } = useClipUrl(frame.file);
  const reduced = usePrefersReducedMotion();
  const ref = useRef<HTMLVideoElement>(null);
  const src = url ?? (failed ? mediaUrl(frame.file) : null);
  const selfStarting = mode === "timer" && !reduced;

  // On the timer screen the clip plays by itself and stops when the timer is paused.
  useEffect(() => {
    const v = ref.current;
    if (!v || mode !== "timer") return;
    if (paused || reduced) v.pause();
    else v.play().catch(() => { /* the browser refused to start it alone: the controls stay available */ });
  }, [paused, reduced, mode, src]);

  if (!src) return <p className="px-4 text-muted">{t("media.loading")}</p>;
  return (
    <video
      ref={ref} src={src} muted loop playsInline preload="auto"
      autoPlay={selfStarting} controls={!selfStarting}
      aria-label={frame.description} className="h-full w-full object-contain"
    />
  );
}

/**
 * A picture, a pair of pictures or a clip that stays hidden until the person taps Show.
 * Used before a step starts, so nothing on the next screen is a surprise: a pair is shown side by side.
 * With no file installed it shows a plain placeholder card.
 */
export function MediaCard({ slot, label }: { slot: MediaSlot; label?: string }) {
  // Keyed by the slot: moving to another step must never carry "shown" over from the last one.
  return <MediaCardView key={slot.id} slot={slot} label={label} />;
}

function MediaCardView({ slot, label }: { slot: MediaSlot; label?: string }) {
  const { t } = useApp();
  const [shown, setShown] = useState(false);
  const n = slot.frames.length;
  const pair = n > 1 && slot.kind !== "video";
  return (
    <div className="rounded-2xl border border-line bg-card overflow-hidden">
      {shown && pair ? (
        <div className="grid grid-cols-2 gap-2 bg-accent-soft p-2">
          {slot.frames.map((f) => (
            <div key={f.file} className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-card">
              <FrameView frame={f} kind={slot.kind} mode="preview" />
            </div>
          ))}
        </div>
      ) : (
        <div className="aspect-[4/3] flex items-center justify-center overflow-hidden bg-accent-soft px-0 text-center">
          {!shown ? (
            <p className="px-4 text-muted">{t("media.hidden")}</p>
          ) : n > 0 ? (
            <FrameView frame={slot.frames[0] as MediaFrame} kind={slot.kind} mode="preview" />
          ) : (
            <div role="img" aria-label={slot.description} className="space-y-1 px-4">
              <p className="font-medium">{label ?? slot.description}</p>
              <p className="text-muted text-sm">{t("media.placeholder")}</p>
            </div>
          )}
        </div>
      )}
      <div className="space-y-2 p-3">
        {pair ? <p className="m-0 text-sm text-muted">{t("media.sequence", { n })}</p> : null}
        <Button kind="secondary" aria-expanded={shown} onClick={() => setShown((s) => !s)}>
          {shown ? t("media.hide") : t("media.show")}
        </Button>
      </div>
    </div>
  );
}

/**
 * The picture on the timer screen. Shown from the start, because tapping Start is the choice to look; it
 * can be hidden and shown again at any moment. The picture to show is chosen by the caller from the time
 * left, so it changes on schedule even while hidden.
 */
export function TimerPicture({ slot, index, paused }: { slot: MediaSlot; index: number; paused: boolean }) {
  return <TimerPictureView key={slot.id} slot={slot} index={index} paused={paused} />;
}

function TimerPictureView({ slot, index, paused }: { slot: MediaSlot; index: number; paused: boolean }) {
  const { t } = useApp();
  const [shown, setShown] = useState(true);
  const n = slot.frames.length;
  const frame = slot.frames[Math.min(index, n - 1)];

  // Fetch the next picture ahead of time so the change at half time is instant.
  useEffect(() => {
    if (!shown || slot.kind === "video") return;
    for (const f of slot.frames) { const im = new Image(); im.src = mediaUrl(f.file); }
  }, [shown, slot]);

  if (!frame) return null;
  const caption = n > 1 ? t("media.frameOf", { i: Math.min(index, n - 1) + 1, n }) : slot.kind === "video" ? t("media.clipRepeats") : "";
  const toggle = (
    <Button kind="secondary" block={!shown} aria-expanded={shown} onClick={() => setShown((s) => !s)}>
      {shown ? t("media.hidePicture") : t("media.showPicture")}
    </Button>
  );
  // The picture is capped to a share of the screen height so Pause and Stop stay in view on a small phone.
  return (
    <div className="w-full space-y-2">
      {shown ? (
        <>
          <div className="flex aspect-[4/3] max-h-[30vh] w-full items-center justify-center overflow-hidden rounded-2xl border border-line bg-accent-soft">
            <FrameView key={frame.file} frame={frame} kind={slot.kind} mode="timer" paused={paused} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="m-0 min-w-0 text-left text-sm text-muted tabular">{caption}</p>
            {toggle}
          </div>
        </>
      ) : toggle}
    </div>
  );
}
