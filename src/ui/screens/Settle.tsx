import { useNavigate } from "react-router-dom";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Page } from "../components/Page";
import { useScreen } from "../screenText";

export function Settle() {
  const nav = useNavigate();
  const sc = useScreen("settle");
  return (
    <Page title={sc.title()}>
      <Card tone="soft"><p className="text-lg">{sc.line(0)}</p></Card>
      <p>{sc.line(1)}</p>
      <Button kind="primary" onClick={() => nav("/", { replace: true })}>{sc.button("home")}</Button>
    </Page>
  );
}
