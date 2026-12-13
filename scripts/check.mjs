// Type check, lint and tests in one go. Run: pnpm check
import { spawn } from "node:child_process";

const node = (...args) =>
  new Promise((resolve) => spawn(process.execPath, args, { stdio: "inherit" }).on("exit", (code) => resolve(code)));

const codes = await Promise.all([
  node("node_modules/typescript/bin/tsc", "--noEmit"),
  node("node_modules/eslint/bin/eslint.js", "--cache", "--cache-location", "node_modules/.cache/eslint/"),
  node("--test", "lib/stats.test.ts"),
]);
process.exit(codes.some(Boolean) ? 1 : 0);
