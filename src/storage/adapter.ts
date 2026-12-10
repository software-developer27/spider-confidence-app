// src/storage/adapter.ts
// The only way the rest of the app reaches saved data. Two implementations: the browser's own
// storage (real use) and a memory one (Preview, tests). Nothing here ever leaves the device.
import type { SavedData } from "../data/protocol.types";

export type LoadResult =
  | { kind: "empty" }
  | { kind: "ok"; data: SavedData }
  | { kind: "corrupt"; reason: string }       // a copy was kept under a separate key
  | { kind: "unavailable" };                  // storage is blocked (private window, strict settings)

export type SaveResult = { ok: true } | { ok: false; reason: "quota" | "unavailable" };

export interface StorageAdapter {
  readonly kind: "local" | "memory";
  load(): LoadResult;
  save(data: SavedData): SaveResult;
  clear(): void;
  /** Asks the browser not to evict the notes. Called once, after the first successful save. */
  requestPersistence(): Promise<boolean>;
}
