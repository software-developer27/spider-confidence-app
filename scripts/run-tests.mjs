// Runs every tests/*.test.ts file with Node's own test runner.
// The file list is built here, not by a glob, so it works the same on Node 20, 22 and later,
// and in any shell (sh, bash, cmd.exe, PowerShell). It fails if no test file is found.
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "tests");
const files = readdirSync(dir).filter((f) => f.endsWith(".test.ts")).sort().map((f) => join("tests", f));
if (files.length === 0) {
  console.error("No test files found in tests/.");
  process.exit(1);
}
const run = spawnSync(process.execPath, ["--import", "tsx", "--test", ...files], { cwd: root, stdio: "inherit" });
process.exit(run.status ?? 1);
