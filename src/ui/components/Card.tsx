import type { HTMLAttributes, ReactNode } from "react";

export function Card({ tone = "plain", className = "", children, ...rest }: HTMLAttributes<HTMLElement> & { tone?: "plain" | "soft" | "warn"; children: ReactNode }) {
  const t = tone === "soft" ? "bg-accent-soft border-accent-soft" : tone === "warn" ? "bg-warn-soft border-warn-soft text-ink" : "bg-card border-line";
  return <section {...rest} className={`card-print rounded-2xl border p-5 ${t} ${className}`}>{children}</section>;
}
