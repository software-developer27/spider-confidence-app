import { useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import type { AttemptSource, HelperId, Place, PracticeRungId, Rating, RungId, Variant } from "../../data/protocol.types";
import { startAttempt } from "../../engine/draft";
import { fmt, formatDuration } from "../../engine/format";
import { getStep, isPracticeId, rungState, variantFor } from "../../engine/lookup";
import { anotherAttemptAllowed, stuckDue } from "../../engine/rules";
import { attemptsInSession, confidenceDue, currentSession, endSession, variationBaseline } from "../../engine/progress";
import { useNow } from "../../state/useNow";
import { distancePhrase } from "../distance";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { ChoiceRow, CheckList } from "../components/Chips";
import { MediaCard } from "../components/MediaCard";
import { Notice } from "../components/Notice";
import { Page } from "../components/Page";
import { RatingPad } from "../components/RatingPad";
import { useScreen } from "../screenText";

interface NavState { variant?: Variant; changeOne?: boolean; spotted?: boolean }

export function StepCard() {
  const { id } = useParams();
  const { p, data, clock, update, t } = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  const sc = useScreen("A6");
  const a10 = useScreen("A10");
  const incoming = (loc.state ?? {}) as NavState;

  const rid = id as RungId;
  const known = p.steps.some((s) => s.id === rid);
  const lastPlace = known ? [...data.attempts].reverse().find((a) => a.rungId === rid)?.place : undefined;

  const [variant, setVariant] = useState<Variant>(incoming.variant === "easier" ? "easier" : "full");
  const [standIn, setStandIn] = useState(false);
  // Step 10 is about a place you avoid, so that is picked in advance (unless a different place was chosen last time).
  const stepDefault = known ? getStep(p, rid).defaultPlace : undefined;
  const [place, setPlace] = useState<Place>(
    stepDefault ? (lastPlace && lastPlace !== "home" ? lastPlace : stepDefault) : (lastPlace ?? "home"),
  );
  const [helpers, setHelpers] = useState<HelperId[]>(data.profile.helpers);
  const [guess, setGuess] = useState<Rating | null>(null);
  const [varied, setVaried] = useState<Array<"spider" | "place" | "timeOfDay">>([]);
  useNow(30_000); // keeps the step 9 "counts as different" line true as the part of the day changes

  if (!known) return <Navigate to="/ladder" replace />;
  const step = getStep(p, rid);
  if (step.kind === "plan") return <Navigate to="/plan" replace />;
  if (!isPracticeId(p, rid)) return <Navigate to="/ladder" replace />;
  const state = rungState(data, rid);
  if (state.status === "locked") return <Navigate to="/ladder" replace />;
  if (data.draft) return <Navigate to="/practice" replace />;
  if (confidenceDue(p, data, clock) !== null) return <Navigate to="/check" replace />;
  // The stuck screen is worked out from what is saved, so a reload on the result card cannot skip it.
  if (state.status === "open" && stuckDue(p, rid as PracticeRungId, data.attempts, data.stuckEvents)) {
    return <Navigate to={`/stuck/${rid}`} replace />;
  }

  const rung: PracticeRungId = rid;
  const source: AttemptSource = standIn ? "standIn" : step.track === "real" ? "real" : "screen";
  const shown = variantFor(p, rung, variant, source);
  const hold = formatDuration(p.strings, shown.seconds);
  const session = currentSession(p, data, clock);
  const allowed = session
    ? anotherAttemptAllowed(p, session, attemptsInSession(data, session.sessionId), rung, clock)
    : ({ allowed: true } as const);
  const askPlace = step.track === "real" && !standIn;
  const media = standIn ? (step.standInMedia ?? null) : shown.media;
  // Only steps that need a spider say so. Step 10 is real life but needs no spider.
  const real = step.track === "real" && step.needsRealSpider && !standIn;
  const distance = distancePhrase(t, shown);
  const isVariation = rung === p.rules.variation.step && !standIn && variant === "full";
  const base = isVariation ? variationBaseline(p, data, clock.tz()) : null;
  // Step 9 needs at least one tick before it starts, so an attempt can never fail silently for want of a change.
  const needsTick = isVariation && base !== null && varied.length === 0;

  const start = () => {
    update((d) => startAttempt(p, d, {
      rungId: rung, variant, source, place: standIn ? "home" : place, helpersUsed: helpers, expectedFear: guess,
      ...(isVariation && varied.length > 0 ? { variedBy: varied, ...(varied.includes("spider") ? { differentSpider: true } : {}) } : {}),
    }, clock));
    nav("/practice");
  };

  return (
    <Page title={sc.title({ n: step.number })}>
      <h2 className="text-xl font-medium">{step.title}</h2>
      <p className="text-lg">{standIn ? sc.vLine("standIn", 0) : sc.line(0, { task: step.task })}</p>
      {variant === "easier" && !standIn ? <Notice>{sc.vLine("easier", 0)}</Notice> : null}
      {incoming.changeOne ? <Notice>{step.track === "real" ? t("step.changeOneReal") : sc.line(6)}</Notice> : null}
      {state.status === "cleared" ? <Notice>{t("step.alreadyCleared")}</Notice> : null}

      {media ? <MediaCard key={`${rid}-${variant}-${standIn}`} slot={media} label={shown.label} /> : null}

      <Card tone="soft">
        <p className="font-medium">{sc.line(2, { hold })}</p>
        {shown.label !== hold ? <p className="mt-1 text-muted">{shown.label}</p> : null}
        <p className="mt-1 text-muted">{step.track === "real" && !step.needsRealSpider ? t("step.stayLine") : sc.line(1)}</p>
      </Card>

      {askPlace ? (
        <ChoiceRow<Place>
          label={sc.line(4)} value={place} onChange={setPlace}
          options={(["home", "outdoors", "avoidedPlace", "other"] as Place[]).map((id) => ({ id, label: t(`place.${id}`) }))}
        />
      ) : null}

      {isVariation && base ? (
        <Card tone="soft" className="space-y-2" data-testid="variation">
          <h3 className="font-semibold">{t("variation.title")}</h3>
          <p className="m-0">{t("variation.base", { place: t(`placeIn.${base.place}`), band: t(`band.${base.band}`) })} {t("variation.rule")}</p>
          {(["spider", "place", "timeOfDay"] as const).map((k) => (
            <label key={k} className="flex min-h-tap items-center gap-3">
              <input
                type="checkbox" checked={varied.includes(k)} className="h-5 w-5 shrink-0 accent-[var(--accent)]"
                onChange={() => setVaried((v) => (v.includes(k) ? v.filter((x) => x !== k) : [...v, k]))}
              />
              <span>{t(`variation.${k}`)}</span>
            </label>
          ))}
        </Card>
      ) : null}

      <details className="rounded-xl border border-line bg-card px-4 py-2">
        <summary className="min-h-tap flex items-center cursor-pointer font-medium">
          {sc.line(3)} <span className="ml-2 text-muted font-normal">({helpers.length ? fmt(t("step.countChosen"), { n: helpers.length }) : t("step.noneChosen")})</span>
        </summary>
        <div className="py-2">
          <CheckList label={sc.line(3)} values={helpers} options={p.helpers} onChange={setHelpers} />
        </div>
      </details>

      <details className="rounded-xl border border-line bg-card px-4 py-2">
        <summary className="min-h-tap flex items-center cursor-pointer font-medium">{t("guess.open")}</summary>
        <div className="py-2 space-y-2">
          <p>{t("guess.label")}</p>
          <RatingPad label={t("guess.label")} value={guess} onChange={setGuess} />
          {guess !== null ? <Button kind="link" block={false} onClick={() => setGuess(null)}>{t("guess.clear")}</Button> : null}
        </div>
      </details>

      {real && allowed.allowed ? (
        <Notice><p className="font-medium" data-testid="real-need">{distance ? t("real.need", { distance }) : t("real.needNoDistance")}</p></Notice>
      ) : null}
      {needsTick ? <p className="font-medium" aria-live="polite">{t("variation.need")}</p> : null}
      {allowed.allowed ? (
        <Button kind="primary" disabled={needsTick} onClick={start}>{real ? t("real.start") : sc.button("start")}</Button>
      ) : (
        <>
          <Notice role="status">
            <p className="font-medium">{a10.vTitle(allowed.cause)}</p>
          </Notice>
          <Button kind="primary" onClick={() => {
            if (session) update((d) => endSession(d, session.sessionId, allowed.cause, clock));
            nav("/end");
          }}>{a10.button("done")}</Button>
          {/* A suggestion, not a lock: the person decides. */}
          <div className="text-center"><Button kind="link" disabled={needsTick} onClick={start}>{t("step.startAnyway")}</Button></div>
        </>
      )}

      <div className="space-y-2">
        {step.easier && variant === "full" && !standIn ? (
          <Button kind="secondary" onClick={() => setVariant("easier")}>{sc.button("easier")}</Button>
        ) : null}
        {variant === "easier" ? <Button kind="secondary" onClick={() => setVariant("full")}>{sc.button("full")}</Button> : null}
        {step.needsRealSpider ? (
          standIn
            ? <Button kind="secondary" onClick={() => setStandIn(false)}>{sc.button("full")}</Button>
            : <Button kind="secondary" onClick={() => { setStandIn(true); setVariant("full"); }}>{sc.button("noSpider")}</Button>
        ) : null}
      </div>
      {step.needsRealSpider && !standIn ? <p className="text-sm text-muted">{sc.line(5)}</p> : null}
    </Page>
  );
}
