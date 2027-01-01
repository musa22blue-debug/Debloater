// Build the release exe and the Windows NSIS setup exe with the Tauri CLI.
// Usage: npm run app:installer
// Output: src-tauri/target/release/bundle/nsis/Code Companion_<version>_x64-setup.exe
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { withMingwOnPath } from "./mingw-env.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const env = withMingwOnPath();
const run = (command, args, shell = false) => {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: "inherit", env, shell });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run(process.execPath, ["scripts/build-app.mjs"]);

// Run the npm-installed CLI entry with node directly, so paths with spaces stay safe.
const cliArgs = ["--yes", "@tauri-apps/cli@2", "build", "--bundles", "nsis"];
const npxCli = join(dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js");
if (existsSync(npxCli)) run(process.execPath, [npxCli, ...cliArgs]);
else run("npx", cliArgs, process.platform === "win32");
