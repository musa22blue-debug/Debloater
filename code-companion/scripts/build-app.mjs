// Copy the app's browser files into dist/ for the Tauri shell.
// Usage: npm run app:build   (then cargo build --manifest-path src-tauri/Cargo.toml)
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeIntegrityManifest } from "./build-integrity.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "dist");
const FILES = ["index.html", "assets", "js"];

// Refresh the launch system-check manifest before copying, so source and dist match.
const integrity = writeIntegrityManifest(ROOT);
console.log(`Build integrity manifest refreshed: ${Object.keys(integrity.files).length} files hashed`);

mkdirSync(OUT, { recursive: true });
for (const entry of readdirSync(OUT)) rmSync(join(OUT, entry), { recursive: true, force: true });
for (const name of FILES) {
  cpSync(join(ROOT, name), join(OUT, name), { recursive: true });
}

function walk(dir) {
  let files = 0;
  let bytes = 0;
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith(".") || entry.endsWith(".map")) throw new Error(`Unexpected file in dist: ${relative(ROOT, join(dir, entry))}`);
    const path = join(dir, entry);
    const info = statSync(path);
    if (info.isDirectory()) {
      const inner = walk(path);
      files += inner.files;
      bytes += inner.bytes;
    } else {
      files += 1;
      bytes += info.size;
    }
  }
  return { files, bytes };
}

// Guard: nothing in the built frontend may point at files that no longer exist.
const removed = ["chess.css", "js/chess/", "vendor/stockfish", "js/account.js", "js/lock.js", "js/views/admin-editor.js"];
function scan(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) { scan(path); continue; }
    if (!/\.(html|js|css|json)$/.test(entry)) continue;
    const text = readFileSync(path, "utf8").slice(0, 400000);
    for (const bad of removed) {
      if (text.includes(bad)) {
        throw new Error(`dist/${relative(OUT, path)} still mentions removed "${bad}"`);
      }
    }
  }
}
scan(OUT);

for (const required of ["index.html", "assets/styles.css", "assets/cc-gate.css", "assets/cc-admin.css", "assets/fonts.css", "assets/refine6.css", "assets/brand/icon.svg", "js/app.js", "js/cc/auth.js", "js/cc/updater.js", "js/cc/startup.js", "js/cc/startup-core.js", "js/cc/build-integrity.js", "js/views/hacklab.js", "js/views/updatecenter.js", "js/refine6/studio.js", "assets/pyodide/pyodide.js", "assets/pyodide/pyodide.asm.js", "assets/pyodide/pyodide.asm.wasm", "assets/pyodide/python_stdlib.zip", "assets/pyodide/pyodide-lock.json"]) {
  if (!existsSync(join(OUT, required))) throw new Error(`Missing ${required} in dist`);
}
const { files, bytes } = walk(OUT);
console.log(`App files ready: ${files} files, ${(bytes / 1024).toFixed(0)} KB, in dist/`);
