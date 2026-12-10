import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { dayLabel, localDay } from "../../engine/format";
import { getStep } from "../../engine/lookup";
import { buildSummary, perStepParts, summaryToText } from "../../engine/summary";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Notice } from "../components/Notice";
import { Page } from "../components/Page";
import { saveTextFile } from "../download";
import { useScreen } from "../screenText";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Progress() {
  const { p, data, clock, t } = useApp();
  const nav = useNavigate();
  const sc = useScreen("progress");
  const [includeNotes, setIncludeNotes] = useState(false);
  const [copied, setCopied] = useState(false);
  const tz = clock.tz();
  const s = buildSummary(p, data, clock);
  const text = summaryToText(p, s, { includeNotes, tz });

  if (s.practice.attempts === 0) {
    return (
      <Page title={sc.title()}>
        <p>{sc.line(2)}</p>
        <Button onClick={() => nav("/ladder")}>{t("nav.ladder")}</Button>
      </Page>
    );
  }

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); }
  };
  const dash = t("compare.dash");
  const cell = (v: number | null | undefined) => (v === null || v === undefined ? dash : String(v));
  const b = s.confidence.baseline;
  const l = s.confidence.latest;
  const from = s.firstPracticeAt ? dayLabel(localDay(new Date(s.firstPracticeAt), tz)) : "";
  const to = dayLabel(localDay(new Date(s.generatedAt), tz));

  return (
    <Page title={p.summary.title} lead={from === to ? t("summary.rangeOne", { from }) : t("summary.range", { from, to })}>
      <p className="text-muted">{sc.line(1)}</p>

      <Section title={t("summary.ladder")}>
        <ol className="m-0 list-none space-y-1 p-0">
          {s.ladder.map((r) => (
            <li key={r.stepId} className="flex justify-between gap-3 border-b border-line py-1">
              <span>{t("summary.stepLine", { n: getStep(p, r.stepId).number, title: r.title })}</span>
              <span className="shrink-0 text-muted">
                {r.status === "cleared" ? `✓ ${t("status.cleared")}` : r.status === "leftOpen" ? t("status.leftOpen") : r.status === "open" ? t("status.open") : t("status.ahead")}
              </span>
            </li>
          ))}
        </ol>
      </Section>

      <Section title={t("summary.words")}>
        <div className="space-y-2">{s.sentences.map((line, i) => <p key={i}>{line}</p>)}</div>
      </Section>

      <Section title={t("summary.numbers")}>
        <Card>
          <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
            {([
              ["summary.days", s.practice.days], ["summary.attempts", s.practice.attempts], ["summary.minutes", s.practice.minutes],
              ["summary.screen", s.practice.screenAttempts], ["summary.real", s.practice.realAttempts], ["summary.standIn", s.practice.standInAttempts],
              ["summary.skipped", s.practice.skippedRatings], ["summary.stopped", s.practice.stoppedEarly],
            ] as const).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-muted">{t(k)}</dt><dd className="tabular m-0 text-right font-medium">{v}</dd></div>
            ))}
          </dl>
        </Card>
      </Section>

      {s.perStep.length > 0 ? (
        <Section title={t("summary.perStep")}>
          <ul className="m-0 list-none divide-y divide-line border-y border-line p-0">
            {s.perStep.map((r) => {
              const part = perStepParts(p, r, tz);
              return (
                <li key={r.stepId} className="py-2">
                  <p className="m-0 font-medium">{part.heading}</p>
                  <p className="m-0 text-sm text-muted">{part.facts}</p>
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}

      {b ? (
        <Section title={t("summary.confidenceNote")}>
          <Card>
            <table className="w-full text-left text-sm">
              <thead><tr className="text-muted">
                <th scope="col" className="py-1 pr-2 font-medium">{t("table.item")}</th>
                <th scope="col" className="whitespace-nowrap py-1 pr-3 text-right font-medium">{t("table.start")}</th>
                <th scope="col" className="whitespace-nowrap py-1 text-right font-medium">{t("table.now")}</th>
              </tr></thead>
              <tbody>
                {p.confidenceItems.map((it, i) => (
                  <tr key={it.id} className="border-t border-line">
                    <th scope="row" className="py-1 pr-2 font-normal">{t(`confidence.short.${it.id}`)}</th>
                    <td className="whitespace-nowrap py-1 pr-3 text-right tabular">{cell(i === 0 ? b.confLook : i === 1 ? b.confRoom : b.confAvoided)}</td>
                    <td className="whitespace-nowrap py-1 text-right tabular">{l ? cell(i === 0 ? l.confLook : i === 1 ? l.confRoom : l.confAvoided) : dash}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </Section>
      ) : null}

      {s.helpers.length > 0 ? (
        <Section title={t("summary.helpers")}>
          <p>{s.helpers.map((id) => p.helpers.find((h) => h.id === id)?.label ?? id).join(", ")}</p>
        </Section>
      ) : null}

      <Section title={t("summary.next")}>
        <p>{s.nextStep ? s.nextStep.text : t("summary.nextNone")}</p>
      </Section>

      {s.booster ? (
        <Section title={t("summary.boosterDates")}>
          <ul className="m-0 list-none space-y-1 p-0">
            {s.booster.dates.map((d, i) => (
              <li key={d + i}>{dayLabel(d)}{s.booster?.variations[i] ? `: ${t(`booster.${s.booster.variations[i]}`)}` : ""}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      {s.notes.length > 0 && includeNotes ? (
        <Section title={t("summary.notes")}>
          <ul className="m-0 list-none space-y-1 p-0">
            {s.notes.map((n) => (
              <li key={n.attemptId}>{dayLabel(localDay(new Date(n.startedAt), tz))}, {t("ladder.stepN", { n: getStep(p, n.rungId).number })}: {n.note}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      <p className="text-sm text-muted">{p.summary.footer}</p>

      <div className="no-print space-y-3">
        {s.notes.length > 0 ? (
          <label className="flex min-h-tap items-center gap-3">
            <input type="checkbox" checked={includeNotes} onChange={() => setIncludeNotes((v) => !v)} className="h-5 w-5 accent-[var(--accent)]" />
            <span>{t("summary.includeNotes")}</span>
          </label>
        ) : null}
        <Button kind="primary" onClick={() => window.print()}>{t("summary.print")}</Button>
        <Button onClick={copy}>{t("summary.copy")}</Button>
        {copied ? <Notice role="status">{t("summary.copied")}</Notice> : null}
        <Button onClick={() => saveTextFile("spider-workbook-summary.txt", text)}>{t("summary.download")}</Button>
      </div>
    </Page>
  );
}
