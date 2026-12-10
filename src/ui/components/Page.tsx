import { useEffect, useRef, type ReactNode } from "react";
import { useLocation } from "react-router-dom";

/** One screen: a title that takes focus on arrival (so screen readers announce it) and a calm stack. */
export function Page({ title, lead, children, wide = false }: { title: string; lead?: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  // Focus moves to the heading when a screen opens, not when a title changes inside the same screen.
  const { pathname } = useLocation();
  useEffect(() => { ref.current?.focus({ preventScroll: false }); }, [pathname]);
  return (
    <div className={`mx-auto w-full ${wide ? "max-w-wide" : "max-w-page"} px-4 pb-10 pt-6 space-y-5`}>
      {title ? <h1 ref={ref} tabIndex={-1} className="text-2xl font-semibold">{title}</h1> : null}
      {lead ? <p className="text-muted">{lead}</p> : null}
      {children}
    </div>
  );
}
