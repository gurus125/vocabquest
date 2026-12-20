// Writes the local Supabase stack's URL and keys into .env.local, so they
// don't have to be copied by hand (a key cut short by even a few characters
// fails with "No suitable key or wrong key type").
//
// Usage: npm run db:start, then npm run env:local
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const TARGET = ".env.local";
const MAPPING = {
  NEXT_PUBLIC_SUPABASE_URL: "API_URL",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "ANON_KEY",
  SUPABASE_SERVICE_ROLE_KEY: "SERVICE_ROLE_KEY",
};

let status;
try {
  status = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
} catch {
  console.error("Could not read the local Supabase status. Start Docker, then run `npm run db:start` and try again.");
  process.exit(1);
}

const values = {};
for (const line of status.split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) values[m[1]] = m[2].trim().replace(/^"(.*)"$/, "$1");
}
const missing = Object.values(MAPPING).filter((k) => !values[k]);
if (missing.length) {
  console.error(`The local Supabase status is missing ${missing.join(", ")}. Is the stack running? Try \`npm run db:start\`.`);
  process.exit(1);
}

const base = existsSync(TARGET) ? readFileSync(TARGET, "utf8") : existsSync(".env.example") ? readFileSync(".env.example", "utf8") : "";
const eol = base.includes("\r\n") ? "\r\n" : "\n";
const lines = base.length ? base.split(/\r?\n/) : [];
for (const [name, source] of Object.entries(MAPPING)) {
  const entry = `${name}=${values[source]}`;
  const i = lines.findIndex((l) => new RegExp(`^\\s*${name}\\s*=`).test(l));
  if (i >= 0) lines[i] = entry;
  else lines.push(entry);
}
writeFileSync(TARGET, lines.join(eol));
console.log(`Updated ${TARGET} with the local database settings: ${Object.keys(MAPPING).join(", ")}.`);
console.log("Restart `npm run dev` if it is running.");
