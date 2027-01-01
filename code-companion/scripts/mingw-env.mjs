// Shared environment for cargo and the Tauri CLI: put the MinGW tool folder on PATH.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function withMingwOnPath(base = process.env) {
  const env = { ...base };
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === "path") || "PATH";
  const mingw = join(homedir(), ".mingw64", "mingw64", "bin");
  if (existsSync(mingw)) env[pathKey] = `${mingw};${env[pathKey] || ""}`;
  return env;
}
