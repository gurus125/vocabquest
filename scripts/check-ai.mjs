// Explains whether the app will find an AI key, reading settings the same way
// Next.js does. It never prints a key: only whether it is set, its first
// characters and its length.
//
// Usage: npm run check:ai
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";

const KEYS = ["OPENAI_API_KEY", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"];
const problems = [];
const ok = (msg) => console.log(`  ok   ${msg}`);
const bad = (msg, fix) => {
  console.log(`  FIX  ${msg}`);
  if (fix) problems.push(fix);
};
const mask = (v) => (v ? `set (starts "${v.slice(0, 3)}", ${v.length} characters)` : "not set");

console.log("\nVocabQuest AI check\n");

// 1. Code version and packages.
console.log("Code");
try {
  ok(`current commit: ${execSync("git log --oneline -1", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim()}`);
} catch {
  console.log("  ?    could not read the git commit");
}
if (existsSync("src/lib/ai/openai.ts")) ok("this version supports OpenAI");
else bad("this version has no OpenAI support", "Run `git pull` to get the latest version.");
if (existsSync("node_modules/openai")) ok("the openai package is installed");
else bad("the openai package is not installed", "Run `npm install`.");

// 2. Settings files, read the way Next.js reads them.
console.log("\nSettings files");
const systemHad = Object.fromEntries(KEYS.map((k) => [k, Object.prototype.hasOwnProperty.call(process.env, k)]));
let env;
try {
  const mod = await import("@next/env");
  // The package is CommonJS: its functions arrive on the default export.
  const loadEnvConfig = mod.loadEnvConfig ?? mod.default.loadEnvConfig;
  const result = loadEnvConfig(process.cwd(), false, { info: () => {}, error: () => {} });
  env = result.combinedEnv;
  ok(`files Next.js reads: ${result.loadedEnvFiles.map((f) => f.path).join(", ") || "none"}`);
} catch {
  bad("could not load the Next.js settings reader", "Run `npm install`.");
  env = process.env;
}
for (const k of KEYS) {
  if (systemHad[k]) {
    const v = process.env[k] ?? "";
    bad(
      `${k} is also set in your system environment (${v ? mask(v) : "empty"}); it overrides .env.local`,
      `Remove ${k} from your Windows environment variables (or set it to the right key), then open a new terminal.`,
    );
  }
}

// 3. The .env.local file itself.
console.log("\n.env.local");
if (!existsSync(".env.local")) {
  bad(".env.local does not exist in this folder", "Create it: run `npm run env:local`, then add OPENAI_API_KEY=... to it.");
} else {
  const raw = readFileSync(".env.local");
  if (raw[0] === 0xff || raw[0] === 0xfe) bad(".env.local is saved as UTF-16", "In Notepad use File > Save as, choose Encoding: UTF-8, and save.");
  const lines = raw.toString("utf8").replace(/^\uFEFF/, "").split(/\r?\n/);
  const found = lines.map((l, i) => ({ l, n: i + 1 })).filter(({ l }) => /OPENAI_API_KEY/.test(l));
  if (found.length === 0) bad("no OPENAI_API_KEY line", "Add a line `OPENAI_API_KEY=sk-...` (your key) to .env.local.");
  for (const { l, n } of found) {
    const t = l.trim();
    if (t.startsWith("#")) bad(`line ${n}: OPENAI_API_KEY is commented out with #`, `Remove the # at the start of line ${n} of .env.local.`);
    else if (!/^OPENAI_API_KEY\s*=/.test(t)) bad(`line ${n}: the line does not start with OPENAI_API_KEY=`, `Make line ${n} read exactly OPENAI_API_KEY=sk-... with nothing before it.`);
    else {
      const value = t.replace(/^OPENAI_API_KEY\s*=\s*/, "").replace(/\s+#.*$/, "").replace(/^["']|["']$/g, "");
      if (!value) bad(`line ${n}: OPENAI_API_KEY= is empty`, `Put your key after the = on line ${n}, or delete that line if another line has the key.`);
      else if (!value.startsWith("sk-")) bad(`line ${n}: the value doesn't look like an OpenAI key (keys start with sk-)`, `Paste the key from platform.openai.com > API keys on line ${n}.`);
      else ok(`line ${n}: OPENAI_API_KEY ${mask(value)}`);
    }
  }
  if (found.filter(({ l }) => /^\s*OPENAI_API_KEY\s*=/.test(l)).length > 1) {
    bad("OPENAI_API_KEY appears on more than one line; the last one wins", "Keep only the line with your key.");
  }
  const provider = lines.find((l) => /^\s*AI_PROVIDER\s*=/.test(l));
  if (provider) console.log(`  info ${provider.trim()}`);
}
for (const f of readdirSync(".").filter((f) => /^\.env.*\.txt$/i.test(f) || /^env\.local/i.test(f))) {
  bad(`found "${f}", which Next.js ignores`, `Move its contents into .env.local and delete "${f}".`);
}

// 4. What the app will decide.
console.log("\nResult");
const mode = (env.AI_PROVIDER ?? "").trim().toLowerCase();
const anthropic = !!(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN);
const openai = !!env.OPENAI_API_KEY;
let choice;
if (mode === "mock") choice = "mock (test double)";
else if (mode === "anthropic") choice = anthropic ? "Claude" : null;
else if (mode === "openai") choice = openai ? `OpenAI (${env.OPENAI_MODEL || "gpt-6-luna"})` : null;
else if (mode) choice = null;
else choice = anthropic ? "Claude" : openai ? `OpenAI (${env.OPENAI_MODEL || "gpt-6-luna"})` : null;
console.log(`  OPENAI_API_KEY as the app sees it: ${mask(env.OPENAI_API_KEY)}`);
if (mode) console.log(`  AI_PROVIDER as the app sees it: ${mode}`);
if (mode && !["mock", "anthropic", "openai"].includes(mode)) bad(`AI_PROVIDER=${mode} is not recognised`, "Set AI_PROVIDER=openai, or remove the line.");
if (choice) ok(`the app will use ${choice} for word profiles`);
else bad("the app will find no AI key", problems.length ? null : "Add OPENAI_API_KEY=sk-... to .env.local.");

// 5. A production build older than the code (npm start serves the build).
if (existsSync(".next/BUILD_ID")) {
  const built = statSync(".next/BUILD_ID").mtimeMs;
  const newer = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (statSync(p).mtimeMs > built) newer.push(p);
    }
  };
  walk("src");
  if (newer.length) {
    console.log(`\n  note The last \`npm run build\` is older than the code (${newer.length} file(s) changed since).`);
    console.log("       If you run the app with `npm start`, run `npm run build` first. `npm run dev` is not affected.");
  }
}

console.log(problems.length ? `\nTo fix:\n${[...new Set(problems)].map((p, i) => `  ${i + 1}. ${p}`).join("\n")}\n` : "\nNothing to fix. Restart the app (Ctrl+C, then start it again) so it reads these settings.\n");
