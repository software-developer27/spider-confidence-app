import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { protocol as p } from "../src/data/protocol";

// fileURLToPath turns "%20" back into a space, so the tests work in folders whose names contain spaces.
const root = fileURLToPath(new URL("..", import.meta.url));
const css = readFileSync(join(root, "src/styles/index.css"), "utf8");

function vars(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]!] = m[2]!;
  return out;
}
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
};

const lightBlock = css.slice(css.indexOf(":root {"), css.indexOf("@media (prefers-color-scheme: dark)"));
const darkBlock = css.slice(css.indexOf("@media (prefers-color-scheme: dark)"), css.indexOf("html {"));
const PAIRS: Array<[string, string]> = [
  ["ink", "paper"], ["ink", "card"], ["muted", "paper"], ["muted", "card"], ["accent", "paper"], ["accent", "card"],
  ["on-accent", "accent"], ["ink", "accent-soft"], ["muted", "accent-soft"], ["accent", "accent-soft"],
  ["ink", "warn-soft"], ["warn", "warn-soft"], ["warn", "card"], ["muted", "warn-soft"],
];

for (const [name, block] of [["light", lightBlock], ["dark", darkBlock]] as const) {
  test(`${name} theme: every text and background pair has at least 4.5:1 contrast`, () => {
    const v = vars(block);
    for (const [fg, bg] of PAIRS) {
      assert.ok(v[fg] && v[bg], `${name}: missing ${fg} or ${bg}`);
      const r = ratio(v[fg]!, v[bg]!);
      assert.ok(r >= 4.5, `${name}: ${fg} on ${bg} is ${r.toFixed(2)}:1`);
    }
  });
}

for (const [name, block] of [["light", lightBlock], ["dark", darkBlock]] as const) {
  test(`${name} theme: the edges of buttons, inputs and rating buttons reach 3:1`, () => {
    const v = vars(block);
    for (const bg of ["paper", "card"]) {
      const r = ratio(v["edge"]!, v[bg]!);
      assert.ok(r >= 3, `${name}: edge on ${bg} is ${r.toFixed(2)}:1`);
    }
  });
}

test("the page text is high contrast", () => {
  assert.ok(ratio(vars(lightBlock)["ink"]!, vars(lightBlock)["paper"]!) >= 12);
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => { const f = join(dir, n); return statSync(f).isDirectory() ? walk(f) : [f]; });
}

test("every text key the screens ask for exists in protocol.ts", () => {
  const files = walk(join(root, "src")).filter((f) => /src\/(ui|state)\/.*\.tsx?$/.test(f));
  const missing: string[] = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/\bt\(\s*"([a-zA-Z0-9_.]+)"/g)) {
      if (!(m[1]! in p.strings)) missing.push(`${f.replace(root, "")}: ${m[1]}`);
    }
    for (const m of src.matchAll(/\bt\(\s*`([a-zA-Z0-9_.]+)\.\$\{/g)) {
      if (!Object.keys(p.strings).some((k) => k.startsWith(`${m[1]}.`))) missing.push(`${f.replace(root, "")}: ${m[1]}.*`);
    }
  }
  assert.deepEqual(missing, []);
});

test("every screen and button the screens ask for exists in protocol.ts", () => {
  const files = walk(join(root, "src")).filter((f) => /src\/ui\/screens\/.*\.tsx$/.test(f));
  const missing: string[] = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    const used = new Map<string, string>(); // variable -> screen id
    for (const m of src.matchAll(/const (\w+) = useScreen\("(\w+)"\)/g)) {
      used.set(m[1]!, m[2]!);
      if (!p.screens.some((s) => s.id === m[2])) missing.push(`${f}: screen ${m[2]}`);
    }
    for (const [v, id] of used) {
      const sc = p.screens.find((s) => s.id === id);
      if (!sc) continue;
      for (const m of src.matchAll(new RegExp(`\\b${v}\\.button\\("(\\w+)"`, "g"))) {
        if (!sc.buttons.some((b) => b.id === m[1])) missing.push(`${f.replace(root, "")}: ${id} has no button ${m[1]}`);
      }
      for (const m of src.matchAll(new RegExp(`\\b${v}\\.(?:vTitle|vLine)\\("(\\w+)"`, "g"))) {
        if (!sc.variants.some((x) => x.id === m[1])) missing.push(`${f.replace(root, "")}: ${id} has no variant ${m[1]}`);
      }
      for (const m of src.matchAll(new RegExp(`\\b${v}\\.line\\((\\d+)`, "g"))) {
        if (Number(m[1]) >= sc.lines.length) missing.push(`${f.replace(root, "")}: ${id} has no line ${m[1]}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

test("screens never hold their own English: no capitalised sentence inside JSX text", () => {
  const files = walk(join(root, "src/ui/screens")).filter((f) => f.endsWith(".tsx"));
  const found: string[] = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/>\s*([A-Z][a-z]+(?: [a-z]+){1,}[.?!]?)\s*</g)) found.push(`${f.replace(root, "")}: "${m[1]}"`);
  }
  assert.deepEqual(found, []);
});

test("every product rule from the user's do-not list is visible in the data", () => {
  const all = JSON.stringify(p).toLowerCase();
  for (const word of ["streak", "badge", "confetti", "notification"]) {
    // the words may appear only when negated in an examiner note, never in text shown to a person
    const visible = [...p.screens.flatMap((s) => [s.title, ...s.lines, ...s.variants.flatMap((v) => [v.title, ...v.lines])]), ...Object.values(p.strings)].join(" ").toLowerCase();
    assert.ok(!visible.includes(word), `"${word}" appears in text a person can see`);
  }
  assert.ok(all.includes("112"), "the crisis number is in the data");
  assert.equal(p.safety.emergencyNumber, "112");
  assert.ok(p.strings["footer.crisis"]!.includes("112"));
});

test("the Colours setting: the forced-dark colours are exactly the device-dark colours", () => {
  const media = css.slice(css.indexOf("@media (prefers-color-scheme: dark)"), css.indexOf(':root[data-theme="dark"] {'));
  const forced = css.slice(css.indexOf(':root[data-theme="dark"] {'), css.indexOf(':root[data-theme="light"]'));
  assert.deepEqual(vars(forced), vars(media));
  assert.match(css, /:root:not\(\[data-theme="light"\]\)/, "Light wins over a dark device");
  assert.match(css, /:root\[data-theme="light"\] \{ color-scheme: light; \}/);
});
