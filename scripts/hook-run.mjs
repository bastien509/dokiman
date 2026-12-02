#!/usr/bin/env node
/**
 * Wrapper used by the Kiro hooks in .kiro/hooks/. Runs one npm script of @dokiman/core
 * and appends a timestamped record to logs/hooks.log (ignored by git), so the journal can
 * say whether a hook really fired. Adapted from Facturastein's scripts/hook-run.mjs.
 *
 * Usage: node scripts/hook-run.mjs <hook-name> <npm-script> [KEY=VALUE ...]
 * KEY=VALUE arguments become environment variables (no shell syntax needed on Windows).
 * The JSON event Kiro sends on stdin is saved in the record, truncated to 600 characters.
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENV_RE = /^[A-Z_][A-Z0-9_]*=/;
const args = process.argv.slice(2);
const envArgs = Object.fromEntries(args.filter((a) => ENV_RE.test(a)).map((a) => [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)]));
const [hookName = "unknown", npmScript = "test"] = args.filter((a) => !ENV_RE.test(a));

let event = "";
try {
  if (!process.stdin.isTTY) event = readFileSync(0, "utf8").slice(0, 600);
} catch {
  /* no stdin */
}

const started = new Date();
const r = spawnSync("npm", ["run", "--silent", npmScript, "-w", "@dokiman/core"], {
  cwd: repo,
  encoding: "utf8",
  shell: true,
  timeout: 280_000,
  env: { ...process.env, ...envArgs },
});
const strip = (l) => l.replace(/\x1b\[[0-9;]*m/g, "");
const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split(/\r?\n/).map(strip);
const summary = out.filter((l) => /Test Files|Tests |FAIL|Error|No test files found/.test(l)).slice(-12);
if (out.some((l) => /No test files found/.test(l))) {
  summary.push("NOTE: no test file matched; for checklists this means T2.11 is not written yet. This is a failure, not a pass.");
}
const status = r.error ? `error ${r.error.message}` : r.status;

mkdirSync(resolve(repo, "logs"), { recursive: true });
writeFileSync(
  resolve(repo, `logs/${hookName}.last.txt`),
  `start ${started.toISOString()} end ${new Date().toISOString()} exit ${status} env ${JSON.stringify(envArgs)}\n${out.join("\n")}\n`,
);
appendFileSync(
  resolve(repo, "logs/hooks.log"),
  [
    `=== ${hookName} | start ${started.toISOString()} | end ${new Date().toISOString()} | exit ${status} | env ${JSON.stringify(envArgs)}`,
    `event: ${event.replace(/\s+/g, " ")}`,
    ...summary,
    "",
  ].join("\n"),
);
process.stdout.write(`${hookName}: exit ${status}\n${summary.join("\n")}\n`);
process.exit(r.status === 0 ? 0 : 1);
