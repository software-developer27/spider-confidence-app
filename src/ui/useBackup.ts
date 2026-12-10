import { useCallback } from "react";
import { backupFileName, exportBackup } from "../engine/backup";
import { markBackedUp } from "../engine/progress";
import { useApp } from "../state/store";
import { saveTextFile } from "./download";

/** Downloads the backup file and records the time, so the reminder goes quiet. */
export function useBackup(): () => void {
  const { p, data, clock, update } = useApp();
  return useCallback(() => {
    saveTextFile(backupFileName(clock, clock.tz()), exportBackup(p, data, clock), "application/json");
    update((d) => markBackedUp(d, clock));
  }, [p, data, clock, update]);
}
