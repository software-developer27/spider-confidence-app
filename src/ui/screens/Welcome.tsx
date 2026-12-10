import { useNavigate } from "react-router-dom";
import { Button } from "../components/Button";
import { Page } from "../components/Page";
import { useScreen } from "../screenText";

export function Welcome() {
  const nav = useNavigate();
  const sc = useScreen("A1");
  return (
    <Page title={sc.title()}>
      <p className="text-lg">{sc.line(0)}</p>
      <p>{sc.line(1)}</p>
      <p>{sc.line(2)}</p>
      <Button kind="primary" onClick={() => nav("/safety")}>{sc.button("start")}</Button>
    </Page>
  );
}
