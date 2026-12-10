import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { backupNudgeVisible, dismissBackupNudge } from "../../engine/progress";
import { rawCorruptCopy } from "../../storage/raw";
import { saveTextFile } from "../download";
import { useChrome } from "../../state/chrome";
import { useApp } from "../../state/store";
import { useBackup } from "../useBackup";
import { Button } from "./Button";
import { Notice } from "./Notice";

function MenuLink({ to, children, onDone }: { to: string; children: ReactNode; onDone(): void }) {
  return (
    <Link to={to} onClick={onDone} className="flex min-h-tap items-center rounded-lg px-3 py-2 text-ink no-underline hover:bg-accent-soft">
      {children}
    </Link>
  );
}

function Header() {
  const { t, isPreview } = useApp();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const done = () => setOpen(false);
  return (
    <header className="no-print border-b border-line bg-card">
      <div className="mx-auto flex max-w-page items-center justify-between gap-3 px-4 py-2">
        <Link to="/" className="min-h-tap inline-flex items-center font-semibold text-ink no-underline">{t("app.name")}</Link>
        <Button ref={btn} kind="secondary" block={false} aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen((o) => !o)}>
          {open ? t("nav.close") : t("nav.menu")}
        </Button>
      </div>
      {open ? (
        <nav id="site-menu" aria-label={t("nav.menu")} className="mx-auto max-w-page px-4 pb-3">
          <MenuLink to="/" onDone={done}>{t("nav.home")}</MenuLink>
          <MenuLink to="/ladder" onDone={done}>{t("nav.ladder")}</MenuLink>
          <MenuLink to="/progress" onDone={done}>{t("nav.progress")}</MenuLink>
          <MenuLink to="/settings" onDone={done}>{t("nav.settings")}</MenuLink>
          <MenuLink to="/about" onDone={done}>{t("nav.about")}</MenuLink>
          {!isPreview ? <MenuLink to="/inspect" onDone={done}>{t("nav.inspect")}</MenuLink> : null}
        </nav>
      ) : null}
    </header>
  );
}

function Banners() {
  const { t, data, update, clock, saveFailed, loadProblem, dismissProblem, isPreview } = useApp();
  const backup = useBackup();
  return (
    <div className="no-print mx-auto w-full max-w-page space-y-3 px-4 pt-4 empty:hidden">
      {isPreview ? <Notice role="status">{t("preview.banner")}</Notice> : null}
      {loadProblem === "corrupt" ? (
        <Notice tone="warn" role="alert">
          <p>{t("banner.corrupt")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {rawCorruptCopy() !== null ? (
              <Button kind="primary" block={false} onClick={() => { const c = rawCorruptCopy(); if (c) saveTextFile("spider-workbook-unreadable-copy.json", c, "application/json"); }}>
                {t("banner.corruptDownload")}
              </Button>
            ) : null}
            <Button kind="secondary" block={false} onClick={dismissProblem}>{t("banner.dismiss")}</Button>
          </div>
        </Notice>
      ) : null}
      {saveFailed ? (
        <Notice tone="warn" role="alert">
          <p>{t("banner.saveError")}</p>
          <Button kind="primary" block={false} className="mt-2" onClick={backup}>{t("footer.backup")}</Button>
        </Notice>
      ) : null}
      {!saveFailed && backupNudgeVisible(data) ? (
        <Notice role="status">
          <p>{t("banner.backup")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button kind="primary" block={false} onClick={backup}>{t("footer.backup")}</Button>
            <Button kind="link" block={false} onClick={() => update((d) => dismissBackupNudge(d, clock))}>{t("banner.dismiss")}</Button>
          </div>
        </Notice>
      ) : null}
    </div>
  );
}

function Footer() {
  const { t } = useApp();
  return (
    <footer className="no-print mt-auto border-t border-line bg-card">
      <div className="mx-auto max-w-page space-y-1 px-4 py-4 text-sm">
        <p className="text-sm text-muted">{t("footer.crisis")}</p>
        <p className="text-muted">{t("footer.local")}</p>
        <p><Link to="/about" className="inline-flex min-h-tap items-center">{t("nav.about")}</Link></p>
      </div>
    </footer>
  );
}

/** The frame around every screen. On the timer and the wait it steps aside completely. */
export function Layout({ children }: { children: ReactNode }) {
  const { hidden } = useChrome();
  return (
    <div className="flex min-h-screen flex-col">
      {hidden ? null : <Header />}
      {hidden ? null : <Banners />}
      <main className="flex-1">{children}</main>
      {hidden ? null : <Footer />}
    </div>
  );
}
