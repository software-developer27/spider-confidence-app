// src/storage/localAdapter.ts
// localStorage under one key. Every call is wrapped: a blocked or full store must never crash the app.
import type { ProtocolDefinition } from "../data/protocol.types";
import { parseBackup } from "../engine/backup";
import type { LoadResult, SaveResult, StorageAdapter } from "./adapter";

export const STORAGE_KEY = "scw";
export const CORRUPT_KEY = "scw.corrupt";

export function localAdapter(p: ProtocolDefinition): StorageAdapter {
  let asked = false;
  return {
    kind: "local",

    load(): LoadResult {
      let raw: string | null;
      try { raw = window.localStorage.getItem(STORAGE_KEY); } catch { return { kind: "unavailable" }; }
      if (raw === null) return { kind: "empty" };
      // The device's own copy keeps an attempt in progress, so a reload or a closed tab does not lose it.
      const parsed = parseBackup(p, raw, { keepDraft: true });
      if (parsed.ok) return { kind: "ok", data: parsed.data };
      try { window.localStorage.setItem(CORRUPT_KEY, raw); } catch { /* keeping a copy is best effort */ }
      return { kind: "corrupt", reason: parsed.error };
    },

    save(data): SaveResult {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        return { ok: true };
      } catch (e) {
        const quota = e instanceof DOMException && (e.name === "QuotaExceededError" || e.code === 22);
        return { ok: false, reason: quota ? "quota" : "unavailable" };
      }
    },

    clear() {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
        window.localStorage.removeItem(CORRUPT_KEY);
      } catch { /* nothing to clear if storage is blocked */ }
    },

    async requestPersistence() {
      if (asked) return false;
      asked = true;
      try {
        const s = navigator.storage;
        if (s && typeof s.persist === "function") return await s.persist();
      } catch { /* optional */ }
      return false;
    },
  };
}
