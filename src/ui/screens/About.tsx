import { useNavigate } from "react-router-dom";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Page } from "../components/Page";
import { useScreen } from "../screenText";

export function About() {
  const { p, t } = useApp();
  const nav = useNavigate();
  const sc = useScreen("about");
  return (
    <Page title={sc.title()}>
      <div className="space-y-3">{sc.def.lines.map((_, i) => <p key={i}>{sc.line(i)}</p>)}</div>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{t("about.counts")}</h2>
        <p>{t("about.countsText")}</p>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("about.sources", { n: p.citations.length })}</h2>
        {p.citations.map((c) => (
          <Card key={c.id} className="space-y-1">
            <h3 className="font-medium">{c.title}</h3>
            <p className="text-sm text-muted">{c.authors}{c.year ? `, ${c.year}` : ""}</p>
            <p className="text-sm"><span className="font-medium">{t("about.design")}: </span>{c.design}</p>
            <p className="text-sm"><span className="font-medium">{t("about.usedFor")}: </span>{c.usedFor}</p>
            {c.link ? <p className="text-sm"><a href={c.link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-tap items-center break-all">{c.link}</a></p> : null}
          </Card>
        ))}
      </section>
      <Button onClick={() => nav(-1)}>{sc.button("back")}</Button>
    </Page>
  );
}
