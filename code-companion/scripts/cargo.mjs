// Run cargo for the Tauri shell with the MinGW tool folder on PATH.
// Usage: node scripts/cargo.mjs build --release   |   node scripts/cargo.mjs test
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { withMingwOnPath } from "./mingw-env.mjs";

const env = withMingwOnPath();
const [command = "build", ...rest] = process.argv.slice(2);
const manifest = join("src-tauri", "Cargo.toml");
const args = [command, "--manifest-path", manifest, ...rest];
const result = spawnSync("cargo", args, { stdio: "inherit", env, shell: process.platform === "win32" });
process.exit(result.status ?? 1);
