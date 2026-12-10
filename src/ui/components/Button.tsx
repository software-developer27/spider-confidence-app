import type { ComponentPropsWithRef, ReactNode } from "react";

type Kind = "primary" | "secondary" | "link";

const base = "inline-flex max-w-full items-center justify-center min-h-tap min-w-tap px-5 py-2 rounded-xl text-base font-medium transition-colors disabled:cursor-not-allowed";
const kinds: Record<Kind, string> = {
  primary: "bg-accent text-on-accent border-2 border-accent hover:opacity-90 disabled:bg-line disabled:border-line disabled:text-muted",
  secondary: "bg-card text-ink border-2 border-edge hover:border-accent disabled:text-muted",
  link: "bg-transparent text-accent underline underline-offset-4 px-2 text-left",
};

export function Button({
  kind = "secondary", block = true, className = "", children, ...rest
}: ComponentPropsWithRef<"button"> & { kind?: Kind; block?: boolean; children: ReactNode }) {
  return (
    <button type="button" {...rest} className={`${base} ${kinds[kind]} ${block && kind !== "link" ? "w-full" : "shrink-0"} ${className}`}>
      {children}
    </button>
  );
}
