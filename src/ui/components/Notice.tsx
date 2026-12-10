import type { ReactNode } from "react";

export function Notice({ tone = "soft", children, role }: { tone?: "soft" | "warn"; children: ReactNode; role?: "status" | "alert" }) {
  const t = tone === "warn" ? "bg-warn-soft border-warn text-ink" : "bg-accent-soft border-accent text-ink";
  return <div role={role} className={`rounded-xl border-l-4 px-4 py-3 ${t}`}>{children}</div>;
}
