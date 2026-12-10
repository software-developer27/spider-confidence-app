// src/storage/raw.ts
// The saved text exactly as it sits in this browser, for the two moments when the app cannot read it
// itself: the error screen, and the banner after a load failed. Read only; nothing here writes.
import { CORRUPT_KEY, STORAGE_KEY } from "./localAdapter";

function read(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

/** The notes as last saved, or null if there are none or storage is blocked. */
export const rawSaved = (): string | null => read(STORAGE_KEY);

/** The copy kept when saved notes could not be read, or null. */
export const rawCorruptCopy = (): string | null => read(CORRUPT_KEY);
