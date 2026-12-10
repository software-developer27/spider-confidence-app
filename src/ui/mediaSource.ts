import { useEffect, useState } from "react";

/** Where a picture or clip lives. Relative, so it works from any folder the app is served from. */
export const mediaUrl = (file: string) => `./media/${file}`;

/**
 * A playable address for a clip.
 *
 * A browser's own request for a video asks for byte ranges. When the app is working offline, the
 * service worker answers from its saved copy, and some browsers (Safari) refuse a video whose ranges
 * are not answered exactly. Reading the whole file once and playing it from memory works everywhere,
 * online or offline. This is a read of one static file from the app's own address: nothing is sent.
 *
 * If the read fails, `failed` is true and the caller falls back to the plain address.
 */
export function useClipUrl(file: string | null): { url: string | null; failed: boolean } {
  const [state, setState] = useState<{ file: string | null; url: string | null; failed: boolean }>({ file: null, url: null, failed: false });

  useEffect(() => {
    if (!file) return;
    let alive = true;
    let made: string | null = null;
    const stop = new AbortController();
    fetch(mediaUrl(file), { signal: stop.signal })
      .then((r) => { if (!r.ok) throw new Error("not found"); return r.blob(); })
      .then((blob) => {
        if (!alive) return;
        made = URL.createObjectURL(blob);
        setState({ file, url: made, failed: false });
      })
      .catch(() => { if (alive) setState({ file, url: null, failed: true }); });
    return () => {
      alive = false;
      stop.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [file]);

  return state.file === file ? { url: state.url, failed: state.failed } : { url: null, failed: false };
}

/** True when the person's device asks for less motion: clips then wait for a tap instead of starting alone. */
export function usePrefersReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const m = window.matchMedia(query);
    const on = () => setReduced(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return reduced;
}
