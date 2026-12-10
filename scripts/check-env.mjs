import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const REQUIRED_VARS = ["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"];

function loadDotEnv(path) {
  const vars = {};
  if (!existsSync(path)) return vars;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || line.trimStart().startsWith("#")) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    vars[match[1]] = value;
  }
  return vars;
}

const fileVars = loadDotEnv(resolve(process.cwd(), ".env"));
const missing = [];
const invalid = [];

for (const name of REQUIRED_VARS) {
  const value = process.env[name] ?? fileVars[name];
  if (!value || !value.trim()) {
    missing.push(name);
  } else if (name === "VITE_SUPABASE_URL" && !/^https:\/\//.test(value.trim())) {
    invalid.push(`${name} must be an https:// URL (got: ${value.trim()})`);
  }
}

if (missing.length || invalid.length) {
  console.error("\nBuild aborted: Supabase environment variables are not configured.\n");
  for (const name of missing) {
    console.error(`  - ${name} is missing or empty.`);
  }
  for (const message of invalid) {
    console.error(`  - ${message}`);
  }
  console.error(
    "\nSet these in .env (see .env.example) or as environment variables before running `npm run build`.\n" +
      "Without them the app ships with sign-in disabled (\"Supabase is not configured\").\n"
  );
  process.exit(1);
}

console.log("Env check passed: Supabase configuration is present.");
