import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { HelperId } from "../../data/protocol.types";
import { setHelpers } from "../../engine/progress";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { CheckList } from "../components/Chips";
import { Page } from "../components/Page";
import { useScreen } from "../screenText";

export function Helpers() {
  const { p, data, update } = useApp();
  const nav = useNavigate();
  const sc = useScreen("A3");
  const [chosen, setChosen] = useState<HelperId[]>(data.profile.helpers);
  const go = (list: HelperId[]) => { update((d) => setHelpers(d, list)); nav("/check"); };
  return (
    <Page title={sc.title()} lead={sc.line(0)}>
      <CheckList label={sc.line(0)} values={chosen} options={p.helpers} onChange={setChosen} />
      <p className="text-sm text-muted">{sc.line(1)}</p>
      <Button kind="primary" onClick={() => go(chosen)}>{sc.button("continue")}</Button>
      <div className="text-center"><Button kind="link" onClick={() => go([])}>{sc.button("none")}</Button></div>
    </Page>
  );
}
