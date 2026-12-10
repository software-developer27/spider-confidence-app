import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { PracticeRungId, Rating } from "../../data/protocol.types";
import { clockText, fmt, formatDuration } from "../../engine/format";
import { getStep } from "../../engine/lookup";
import { chooseStartStep } from "../../engine/progress";
import { useBarePage } from "../../state/chrome";
import { useApp } from "../../state/store";
import { useNow } from "../../state/useNow";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { MediaCard, TimerPicture } from "../components/MediaCard";
import { frameIndexAt } from "../../engine/media";
import { Notice } from "../components/Notice";
import { Page } from "../components/Page";
import { RatingPad } from "../components/RatingPad";
import { useScreen } from "../screenText";

/** The free mini-tool. Tiles stay hidden until tapped, and nothing is saved unless the person asks. */
export function Finder() {
  const { p, data, update, t } = useApp();
  const nav = useNavigate();
  const sc = useScreen("finder");
  const [picked, setPicked] = useState<PracticeRungId | null>(null);
  const [trying, setTrying] = useState(false);
  const [saved, setSaved] = useState(false);
  const started = data.profile.safetyAcceptedAt !== null;

  if (trying && picked) return <TryIt rung={picked} onDone={() => setTrying(false)} />;

  const mt = p.miniTool;
  if (picked) {
    const step = getStep(p, picked);
    const hold = formatDuration(p.strings, step.full?.seconds ?? 0);
    return (
      <Page title={mt.title}>
        <Card tone="soft">
          <p className="text-lg font-medium">{fmt(mt.resultText, { n: step.number, title: step.title, hold })}</p>
        </Card>
        <Button kind="primary" onClick={() => setTrying(true)}>{sc.button("tryIt")}</Button>
        {data.attempts.length === 0 ? (
          <Button onClick={() => { update((d) => chooseStartStep(p, d, picked)); setSaved(true); }} disabled={saved}>
            {sc.button("save")}
          </Button>
        ) : null}
        {saved ? <Notice role="status">{sc.line(3)}</Notice> : <p className="text-sm text-muted">{sc.line(2)}</p>}
        <Button onClick={() => nav(started ? "/ladder" : "/welcome")}>{sc.button("workbook")}</Button>
        <div className="text-center"><Button kind="link" onClick={() => { setPicked(null); setSaved(false); }}>{sc.button("again")}</Button></div>
      </Page>
    );
  }

  return (
    <Page title={mt.title} lead={sc.line(0)}>
      <p className="font-medium">{mt.prompt}</p>
      <p className="text-sm text-muted">{sc.line(1)}</p>
      <ol className="m-0 list-none space-y-4 p-0">
        {mt.tiles.map((tile, i) => (
          <li key={tile.stepId} className="space-y-2">
            <p className="text-sm text-muted">{t("finder.picked", { i: i + 1 })}</p>
            <MediaCard slot={tile.media} label={tile.label} />
            <Button kind="primary" onClick={() => setPicked(tile.stepId)}>{sc.button("pick")}</Button>
          </li>
        ))}
      </ol>
    </Page>
  );
}

function TryIt({ rung, onDone }: { rung: PracticeRungId; onDone(): void }) {
  const { p, clock } = useApp();
  const sc = useScreen("finder");
  const a7 = useScreen("A7");
  const step = getStep(p, rung);
  const seconds = step.full?.seconds ?? 60;
  const [endsAt, setEndsAt] = useState(() => clock.now().getTime() + seconds * 1000);
  const [pausedLeft, setPausedLeft] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const [peak, setPeak] = useState<Rating | null>(null);
  const now = useNow(200);
  const left = pausedLeft ?? Math.max(0, endsAt - now);
  useBarePage(!over && pausedLeft === null);
  useEffect(() => { if (left <= 0) setOver(true); }, [left]);

  if (over) {
    return (
      <Page title={sc.line(4)}>
        <RatingPad label={sc.line(4)} value={peak} onChange={setPeak} />
        <Button kind="primary" disabled={peak === null} onClick={onDone}>{sc.button("rate")}</Button>
      </Page>
    );
  }
  const slot = step.full?.media ?? null;
  return (
    <div className="mx-auto flex min-h-screen max-w-page flex-col items-center justify-center gap-4 px-4 py-4 text-center">
      <p role="timer" aria-live="off" className="tabular font-semibold" style={{ fontSize: "clamp(3rem, 22vw, 4.5rem)" }}>{clockText(left / 1000)}</p>
      {slot && slot.frames.length > 0 ? (
        <div className="w-full max-w-xs"><TimerPicture slot={slot} index={frameIndexAt(slot.frames.length, seconds * 1000, left)} paused={pausedLeft !== null} /></div>
      ) : null}
      <div className="w-full max-w-xs space-y-3">
        {pausedLeft === null
          ? <Button onClick={() => setPausedLeft(Math.max(0, endsAt - clock.now().getTime()))}>{a7.button("pause")}</Button>
          : <Button kind="primary" onClick={() => { setEndsAt(clock.now().getTime() + pausedLeft); setPausedLeft(null); }}>{a7.button("resume")}</Button>}
        <Button onClick={() => setOver(true)}>{a7.button("stop")}</Button>
      </div>
    </div>
  );
}
