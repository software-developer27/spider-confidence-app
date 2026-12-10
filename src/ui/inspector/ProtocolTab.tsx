import { useApp } from "../../state/store";
import { formatDuration } from "../../engine/format";
import { protocolToMarkdown } from "../../engine/inspect";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { saveTextFile } from "../download";
import { SectionTitle, Where } from "./bits";

export function ProtocolTab() {
  const { p } = useApp();
  const r = p.rules;
  const rows: Array<[string, string]> = [
    ["A step clears when peak fear is at most", `${r.clear.maxPeakFear} out of 10`],
    ["It left counts as completed after at least", `${r.clear.minSecondsWhenItLeft} seconds`],
    ["Completed attempts in a row that clear a step when the rating is skipped", String(r.clear.completionsWhenRatingSkipped)],
    ["Counted attempts per step in one session", String(r.limits.attemptsPerStepPerSession)],
    ["Session length, from the first timer start", `about ${r.limits.sessionMinutes} minutes`],
    ["Counted, uncleared attempts before the stuck screen", String(r.limits.stuckAfterAttempts)],
    ["Wait before the rating opens", `${r.limits.waitBeforeRatingSeconds} seconds`],
    ["Quiet time that ends a session", `${r.limits.idleMinutesEndsSession} minutes`],
    ["Default start step", `step ${p.steps.find((s) => s.id === r.start.defaultStep)?.number}`],
    ["Steps a person can choose as a start", r.start.startableSteps.map((id) => p.steps.find((s) => s.id === id)?.number).join(", ")],
    ["Step that must differ from an earlier step", `step ${p.steps.find((s) => s.id === r.variation.step)?.number} vs step ${p.steps.find((s) => s.id === r.variation.comparedWith)?.number}, in ${r.variation.differIn.map((d) => (d === "timeOfDay" ? "time of day" : d)).join(", or ")}`],
    ["Parts of the day", r.variation.timeBands.map((b) => `${b.id} ${String(b.fromHour).padStart(2, "0")}:00 to ${String(b.toHour).padStart(2, "0")}:00`).join("; ")],
    ["Booster dates", `${r.booster.weeksAfterFinish.join(", ")} weeks after finishing`],
  ];

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap gap-3">
        <Button kind="primary" block={false} onClick={() => window.print()}>Print the whole protocol</Button>
        <Button block={false} onClick={() => saveTextFile("spider-workbook-protocol.md", protocolToMarkdown(p), "text/markdown")}>Download it as a text file</Button>
      </div>

      <Card tone="soft" className="space-y-1">
        <h2 className="text-2xl font-semibold">{p.title}</h2>
        <p>{p.tagline}</p>
        <p className="text-sm text-muted">
          Blueprint {p.id} · content version {p.contentVersion} · {p.steps.length} steps in {p.stages.length} stages · {p.screens.length} screens · {p.ruleNotes.length} rules · {p.citations.length} sources
        </p>
        <p className="text-sm text-muted">This page is generated from src/data/protocol.ts, the same file the app reads, so it can never drift from what the app does.</p>
      </Card>

      <SectionTitle>The ladder</SectionTitle>
      {p.stages.map((st) => (
        <section key={st.id} className="space-y-3">
          <h3 className="text-lg font-semibold">Stage {st.number}: {st.name}</h3>
          {st.stepIds.map((id) => {
            const s = p.steps.find((x) => x.id === id);
            if (!s) return null;
            return (
              <Card key={id} className="space-y-2">
                <h4 className="text-lg font-semibold">Step {s.number}. {s.title}</h4>
                <p>{s.task}</p>
                <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_1fr]">
                  {s.full ? <><dt className="text-muted">Full version</dt><dd className="m-0">{s.full.label} ({formatDuration(p.strings, s.full.seconds)})</dd></> : null}
                  {s.easier ? <><dt className="text-muted">Easier version</dt><dd className="m-0">{s.easier.label} ({formatDuration(p.strings, s.easier.seconds)})</dd></> : null}
                  {s.track ? <><dt className="text-muted">Track</dt><dd className="m-0">{s.track === "real" ? "Real life" : "On screen"}{s.needsRealSpider ? ", needs a real spider in view" : ""}</dd></> : null}
                  {s.standInStep ? <><dt className="text-muted">No spider today</dt><dd className="m-0">Stand-in clip, never clears the step</dd></> : null}
                  {s.variationOf ? <><dt className="text-muted">Must differ from</dt><dd className="m-0">step {p.steps.find((x) => x.id === s.variationOf)?.number}, in the spider, the place or the time of day</dd></> : null}
                </dl>
                <Where provenance={s.provenance} />
              </Card>
            );
          })}
        </section>
      ))}

      <SectionTitle>The numbers the app uses</SectionTitle>
      <Card>
        <table className="w-full text-left text-sm">
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k} className="border-b border-line last:border-0 align-top">
                <th scope="row" className="py-2 pr-3 font-normal text-muted">{k}</th>
                <td className="py-2 font-medium">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <SectionTitle>The rules in words</SectionTitle>
      {p.ruleNotes.map((n) => (
        <Card key={n.id} className="space-y-2">
          <h3 className="font-semibold">{n.title}</h3>
          <p>{n.text}</p>
          <Where provenance={n.provenance} />
        </Card>
      ))}

      <SectionTitle>Safety wording</SectionTitle>
      <Card className="space-y-2">
        <ul className="m-0 space-y-1 pl-5">{p.safety.ticks.map((t) => <li key={t}>{t}</li>)}</ul>
        <p><span className="font-medium">{p.safety.checkFirstLabel}: </span>{p.safety.checkFirstText}</p>
        <p>{p.safety.watchOnlyText}</p>
        <p>{p.safety.stopAndSettleText}</p>
        <p className="text-muted">{p.safety.evidenceLine}</p>
        <Where provenance={p.safety.provenance} />
      </Card>

      <SectionTitle>The three confidence questions</SectionTitle>
      {p.confidenceItems.map((c) => (
        <Card key={c.id} className="space-y-1">
          <p className="font-medium">{c.question}</p>
          <p className="text-sm text-muted">{c.lowLabel}; {c.highLabel}</p>
          <Where provenance={c.provenance} />
        </Card>
      ))}

      <SectionTitle>The Starting Step Finder</SectionTitle>
      <Card className="space-y-1">
        <p>{p.miniTool.prompt}</p>
        <ol className="m-0 pl-5">{p.miniTool.tiles.map((t) => <li key={t.stepId}>{t.label} (step {p.steps.find((s) => s.id === t.stepId)?.number})</li>)}</ol>
        <Where provenance={p.miniTool.provenance} />
      </Card>

      <SectionTitle>Sources</SectionTitle>
      {p.citations.map((c) => (
        <Card key={c.id} className="space-y-1 text-sm">
          <h3 className="text-base font-semibold">{c.id}. {c.title}</h3>
          <p className="text-muted">{c.authors}{c.year ? `, ${c.year}` : ""}. {c.design}</p>
          <p><span className="font-medium">Used for: </span>{c.usedFor}</p>
          <p><span className="font-medium">Cannot tell us: </span>{c.limits}</p>
        </Card>
      ))}
    </div>
  );
}
