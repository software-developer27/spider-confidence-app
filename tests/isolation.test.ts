import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// fileURLToPath turns "%20" back into a space, so the tests work in folders whose names contain spaces.
const root = fileURLToPath(new URL("..", import.meta.url));
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const f = join(dir, n);
    return statSync(f).isDirectory() ? walk(f) : [f];
  });
}
const src = walk(join(root, "src")).filter((f) => /\.(ts|tsx)$/.test(f));
const rel = (f: string) => relative(root, f);
const read = (f: string) => readFileSync(f, "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("data and engine layers import no React, DOM, router or storage code", () => {
  for (const f of src.filter((f) => /src\/(data|engine)\//.test(f))) {
    const code = strip(read(f));
    const imports = [...code.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]!);
    for (const i of imports) {
      assert.ok(i.startsWith("."), `${rel(f)} imports a package: ${i}`);
      assert.ok(!/storage|state|ui|components|screens/.test(i), `${rel(f)} reaches up a layer: ${i}`);
    }
    assert.ok(!/\b(window|document|localStorage|sessionStorage|navigator)\b/.test(code), `${rel(f)} touches the browser`);
  }
});

test("the engine never reads the system clock itself", () => {
  for (const f of src.filter((f) => /src\/engine\//.test(f) && !f.endsWith("clock.ts"))) {
    const code = strip(read(f));
    assert.ok(!/new Date\(\s*\)/.test(code), `${rel(f)} calls new Date()`);
    assert.ok(!/Date\.now\(/.test(code), `${rel(f)} calls Date.now()`);
    assert.ok(!/Math\.random\(/.test(code), `${rel(f)} uses Math.random()`);
  }
});

// The one place that reads a file with fetch: playing a clip from memory (see src/ui/mediaSource.ts).
const CLIP_READER = "src/ui/mediaSource.ts";
// The one place that sends anything: anonymous step counts, one word each (see src/state/counts.ts).
const COUNT_SENDER = "src/state/counts.ts";

test("nothing in the app can send data anywhere", () => {
  const banned = [/\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /\bimportScripts\b/, /document\.cookie/];
  for (const f of src) {
    const code = strip(read(f));
    for (const re of banned) {
      if (rel(f) === CLIP_READER && re.source.startsWith("\\bfetch")) continue;
      if (rel(f) === COUNT_SENDER && re.source === "sendBeacon") continue;
      assert.ok(!re.test(code), `${rel(f)} matches ${re}`);
    }
  }
});

test("the single fetch in the app only reads one of its own pictures or clips", () => {
  const users = src.filter((f) => /\bfetch\s*\(/.test(strip(read(f))));
  assert.deepEqual(users.map(rel), [CLIP_READER]);
  const code = strip(read(join(root, CLIP_READER)));
  assert.equal((code.match(/\bfetch\s*\(/g) ?? []).length, 1);
  assert.ok(code.includes("fetch(mediaUrl(file), { signal: stop.signal })"), "same-site file, no method, no body, no headers");
  assert.ok(!/\b(method|body|headers|credentials|mode)\s*:/.test(code), "nothing is sent with the request");
  assert.ok(/export const mediaUrl = \(file: string\) => `\.\/media\/\$\{file\}`/.test(code), "the address is always under ./media/");
});

test("the step-count sender sends one allowed word to the app's own address, with no data", () => {
  const users = src.filter((f) => /sendBeacon/.test(strip(read(f))));
  assert.deepEqual(users.map(rel), [COUNT_SENDER]);
  const code = strip(read(join(root, COUNT_SENDER)));
  assert.equal((code.match(/sendBeacon\(/g) ?? []).length, 1);
  assert.ok(code.includes("navigator.sendBeacon(`./api/count?e=${encodeURIComponent(name)}`);"), "same-site address, a single argument: no body");
  assert.ok(code.includes("if (!COUNT_SIGNAL.test(name)) return;"), "only names from the allowed list");
  assert.ok(!/https?:/.test(code), "no outside address");
});

test("browser storage is touched only inside src/storage", () => {
  for (const f of src.filter((f) => !/src\/storage\//.test(f))) {
    const code = strip(read(f));
    assert.ok(!/\blocalStorage\b|\bsessionStorage\b|indexedDB/.test(code), `${rel(f)} uses browser storage`);
  }
});

test("no external web addresses are loaded: links in text are fine, resources are not", () => {
  for (const f of src) {
    const code = strip(read(f));
    assert.ok(!/<(script|link|img|iframe)[^>]+(src|href)=["']https?:/i.test(code), `${rel(f)} loads an external resource`);
    assert.ok(!/@import\s+url\(["']?https?:/i.test(code), `${rel(f)} imports external CSS`);
  }
});

test("package.json has no analytics, tracking or AI client packages", () => {
  const pkg = JSON.parse(read(join(root, "package.json"))) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  const banned = /analytics|segment|mixpanel|sentry|posthog|amplitude|gtag|hotjar|firebase|supabase|openai|anthropic|axios|socket\.io/i;
  assert.deepEqual(names.filter((n) => banned.test(n)), []);
});
