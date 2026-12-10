import { useMemo } from "react";
import { useApp } from "../../state/store";
import { framesWithoutCredit, itemsWithFlag, mediaUses, sourceMatrix } from "../../engine/inspect";
import { checkLanguage } from "../../engine/language";
import { Card } from "../components/Card";
import { Pill, SectionTitle, Where } from "./bits";

export function ReviewTab() {
  const { p } = useApp();
  const review = useMemo(() => itemsWithFlag(p, "needsReview"), [p]);
  const designs = useMemo(() => itemsWithFlag(p, "designChoice"), [p]);
  const media = useMemo(() => mediaUses(p), [p]);
  const language = useMemo(() => checkLanguage(p), [p]);
  const matrix = useMemo(() => sourceMatrix(p), [p]);
  const uncited = matrix.filter((m) => m.citedBy.length === 0);
  const placeholders = media.filter((m) => m.slot.frames.length === 0);
  const noCredit = useMemo(() => framesWithoutCredit(p), [p]);

  return (
    <div className="space-y-6">
      <Card tone="soft" className="space-y-2">
        <h2 className="text-xl font-semibold">What is still open</h2>
        <ul className="m-0 space-y-1 pl-5">
          <li><span className="font-semibold">{review.length}</span> places carry wording or safety content that a clinician or lawyer should read before launch.</li>
          <li><span className="font-semibold">{placeholders.length}</span> of {media.length} picture slots are still placeholders.</li>
          <li><span className="font-semibold">{noCredit.length}</span> installed picture or clip files have no credit or licence written down. Add one before launch.</li>
          <li><span className="font-semibold">{designs.length}</span> items are design choices that none of the 12 sources backs directly.</li>
          <li><span className="font-semibold">{uncited.length}</span> of {matrix.length} sources are not cited by any step, rule or screen.</li>
          <li>The language check finds <span className="font-semibold">{language.length}</span> problems.</li>
        </ul>
      </Card>

      <SectionTitle>Wording to be reviewed</SectionTitle>
      <p className="text-muted">The text is shown exactly as the app shows it. To change it, edit src/data/protocol.ts: nothing else needs to change.</p>
      {review.map((i) => (
        <Card key={`${i.kind}-${i.id}`} className="space-y-2">
          <h3 className="font-semibold">{i.label}</h3>
          <blockquote className="m-0 whitespace-pre-line border-l-4 border-line pl-3">{i.text}</blockquote>
          <Where provenance={i.provenance} />
        </Card>
      ))}

      <SectionTitle>Pictures and clips</SectionTitle>
      <p className="text-muted">
        On the step card every picture stays hidden until a person taps Show. On the timer screen it shows from the start and can be hidden. Pictures that come as a pair are shown one after the other while the timer runs, each for half of the step's time. To change one, replace the file in public/media/ or edit its entry in src/data/protocol.ts.
      </p>
      <ul className="m-0 list-none space-y-3 p-0">
        {media.map((m) => (
          <li key={m.slot.id}>
            <Card className="space-y-1">
              <h3 className="font-semibold">{m.slot.description}</h3>
              <p className="m-0 text-sm text-muted">{m.slot.kind}. Used by: {m.usedBy.join("; ")}.</p>
              {m.slot.frames.length === 0 ? <p className="m-0">Placeholder: no file yet.</p> : (
                <ol className="m-0 list-decimal space-y-1 pl-5 text-sm">
                  {m.slot.frames.map((f) => (
                    <li key={f.file} className="break-words">
                      <span className="font-medium">{f.file}</span>. {f.description}.{" "}
                      <span className="text-muted">{f.credit ?? "Credit not recorded."}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </li>
        ))}
      </ul>

      <SectionTitle>Language check</SectionTitle>
      <p className="text-muted">Every sentence a person can read is scanned for clinical words, emojis, success-rate percentages and game or guilt wording.</p>
      <Pill ok={language.length === 0}>{language.length === 0 ? "No problems found" : `${language.length} problems`}</Pill>
      {language.map((f, i) => (
        <Card key={i} tone="warn"><p className="font-medium">{f.rule}: "{f.match}"</p><p className="text-sm">{f.where}</p><p>{f.text}</p></Card>
      ))}

      <SectionTitle>Where the 12 sources are used</SectionTitle>
      <Card>
        <table className="w-full text-left text-sm">
          <thead><tr className="text-muted">
            <th scope="col" className="py-1 pr-2 font-medium">Source</th>
            <th scope="col" className="py-1 font-medium">Cited by</th>
          </tr></thead>
          <tbody>
            {matrix.map((m) => (
              <tr key={m.id} className="border-t border-line align-top">
                <th scope="row" className="py-2 pr-2 font-normal"><span className="font-medium">{m.id}</span> {m.title}</th>
                <td className="py-2">{m.citedBy.length ? m.citedBy.map((c) => c.label).join("; ") : "Not cited by any step, rule or screen. It is listed on the About page only."}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <SectionTitle>Design choices</SectionTitle>
      <details className="rounded-2xl border border-line bg-card px-4 py-3">
        <summary className="min-h-tap flex cursor-pointer items-center font-medium">Show all {designs.length}</summary>
        <ul className="m-0 list-none space-y-3 p-0 pt-2">
          {designs.map((i) => (
            <li key={`${i.kind}-${i.id}`} className="space-y-1 border-t border-line pt-2"><p className="font-medium">{i.label}</p><p className="text-sm text-muted">{i.provenance.why}</p></li>
          ))}
        </ul>
      </details>
    </div>
  );
}
