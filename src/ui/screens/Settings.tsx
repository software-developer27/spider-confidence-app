import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { SavedData, ThemeChoice } from "../../data/protocol.types";
import { mergeData, parseBackup } from "../../engine/backup";
import { dayLabel, fmt, localDay } from "../../engine/format";
import { setSetting, setShareCounts, setTheme } from "../../engine/progress";
import { countsOn } from "../../engine/counts";
import { useApp } from "../../state/store";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { ChoiceRow } from "../components/Chips";
import { Notice } from "../components/Notice";
import { Page } from "../components/Page";
import { readTextFile } from "../download";
import { useBackup } from "../useBackup";
import { useScreen } from "../screenText";

function Switch({ label, on, onChange }: { label: string; on: boolean; onChange(v: boolean): void }) {
  const { t } = useApp();
  return (
    <label className="flex min-h-tap items-center justify-between gap-3 rounded-xl border-2 border-edge bg-card px-4 py-2">
      <span>{label}</span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="whitespace-nowrap text-sm text-muted">{on ? t("settings.on") : t("settings.off")}</span>
        <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-6 w-6 accent-[var(--accent)]" />
      </span>
    </label>
  );
}

export function Settings() {
  const { p, data, clock, update, replaceAll, resetAll, persisted, t } = useApp();
  const nav = useNavigate();
  const sc = useScreen("settings");
  const backup = useBackup();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState<{ name: string; data: SavedData } | null>(null);
  const [confirming, setConfirming] = useState(false);

  const onFile = async (file: File | undefined) => {
    setMessage(null); setProblem(null); setPending(null);
    if (!file) return;
    const text = await readTextFile(file);
    const res = parseBackup(p, text);
    if (!res.ok) { setProblem(res.error); return; }
    setPending({ name: file.name, data: res.data });
  };

  const last = data.settings.lastBackupAt;

  return (
    <Page title={sc.title()}>
      <Card className="space-y-3">
        <p>{sc.line(0)}</p>
        <p className="text-muted">
          {last ? fmt(t("settings.lastBackup"), { date: dayLabel(localDay(new Date(last), clock.tz())) }) : t("settings.neverBackedUp")}
        </p>
        <Button kind="primary" onClick={() => { backup(); setProblem(null); setMessage(t("settings.export.done")); }}>{sc.button("export")}</Button>
        {persisted ? <p className="text-sm text-muted">{t("settings.persist")}</p> : null}
      </Card>

      <Card className="space-y-3">
        <input
          ref={fileRef} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden
          onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }}
        />
        <Button onClick={() => fileRef.current?.click()}>{sc.button("import")}</Button>
        {problem ? (
          <Notice tone="warn" role="alert"><p className="font-medium">{t("settings.import.problems")}</p><p>{problem}</p></Notice>
        ) : null}
        {pending ? (
          <div className="space-y-2">
            <p className="text-sm text-muted">{fmt(t("settings.import.chosen"), { name: pending.name })}</p>
            <p>{sc.line(3)}</p>
            <p className="text-sm text-muted">{sc.line(4)}</p>
            <Button onClick={() => { replaceAll(pending.data); setPending(null); setMessage(t("settings.import.done")); }}>{sc.button("replace")}</Button>
            <Button kind="primary" onClick={() => { update((d) => mergeData(p, d, pending.data)); setPending(null); setMessage(t("settings.import.mergeDone")); }}>{sc.button("merge")}</Button>
          </div>
        ) : null}
      </Card>

      <div className="space-y-2">
        <p className="text-muted">{sc.line(1)}</p>
        <Switch label={t("settings.sound")} on={data.settings.sound} onChange={(v) => update((d) => setSetting(d, "sound", v))} />
        <Switch label={t("settings.vibration")} on={data.settings.vibration} onChange={(v) => update((d) => setSetting(d, "vibration", v))} />
        <Switch label={t("settings.counts")} on={countsOn(data)} onChange={(v) => update((d) => setShareCounts(d, v))} />
      </div>

      <ChoiceRow<ThemeChoice>
        label={t("settings.theme")} value={data.settings.theme ?? "system"} columns={1}
        onChange={(v) => update((d) => setTheme(d, v))}
        options={(["system", "light", "dark"] as ThemeChoice[]).map((id) => ({ id, label: t(`settings.theme.${id}`) }))}
      />

      <Card tone="warn" className="space-y-3">
        {confirming ? (
          <>
            <p>{sc.line(2)}</p>
            <Button onClick={() => { resetAll(); setConfirming(false); nav("/", { replace: true }); }}>{sc.button("confirmReset")}</Button>
            <Button kind="primary" onClick={() => setConfirming(false)}>{sc.button("cancel")}</Button>
          </>
        ) : (
          <Button onClick={() => { setConfirming(true); setMessage(null); }}>{sc.button("reset")}</Button>
        )}
      </Card>

      {message ? <Notice role="status">{message}</Notice> : null}
    </Page>
  );
}
