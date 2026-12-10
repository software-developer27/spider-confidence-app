// src/storage/memoryAdapter.ts
// Holds data in a variable. Used by Preview (so a rehearsal never touches the real notes) and tests.
import type { SavedData } from "../data/protocol.types";
import type { LoadResult, SaveResult, StorageAdapter } from "./adapter";

export function memoryAdapter(initial: SavedData | null = null): StorageAdapter & { snapshot(): SavedData | null } {
  let held: SavedData | null = initial ? structuredClone(initial) : null;
  return {
    kind: "memory",
    load(): LoadResult { return held ? { kind: "ok", data: structuredClone(held) } : { kind: "empty" }; },
    save(data): SaveResult { held = structuredClone(data); return { ok: true }; },
    clear() { held = null; },
    async requestPersistence() { return false; },
    snapshot() { return held ? structuredClone(held) : null; },
  };
}
