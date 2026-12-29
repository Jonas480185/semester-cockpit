// No .env files, inherited service credentials, remote targets, or live branches.
// Each test creates and closes its own in-memory PGlite database or mocked transport.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const env = Object.fromEntries(["PATH", "HOME", "TMPDIR", "TEMP", "TMP", "SYSTEMROOT", "CI", "TERM"].flatMap(key => process.env[key] ? [[key, process.env[key]]] : []));
env.NODE_ENV = "test";
env.COCKPIT_MODE = "private";
env.TZ = "Europe/Berlin";
const tests = [
  "tests/validation-contracts.ts",
  "tests/material-upload-client.ts",
  "tests/postgres-migration.ts",
  "tests/oauth-session-security.ts",
  "tests/study-planning.ts",
  "tests/demo.ts",
  "tests/timetable.ts",
  "tests/agent-documents.ts",
  "tests/day-plan.ts",
  "tests/edit-conflict.ts",
  "tests/format-duration.ts",
  "tests/markdown-model.ts",
  "tests/markdown-view.ts",
  "tests/module-tones.ts",
  "tests/module-view.ts",
  "tests/request.ts",
  "tests/reschedule.ts",
  "tests/study-session.ts",
  "tests/text-quality.ts",
  "tests/timetable-contract.ts",
  "tests/timetable-view.ts",
];
for (const test of tests) {
  console.log(`\nRunning ${test} (isolated local fixtures)`);
  const result = spawnSync(process.execPath, ["--experimental-test-module-mocks", "--import", "tsx", test], { cwd: root, env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
