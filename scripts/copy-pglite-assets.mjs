#!/usr/bin/env node
/**
 * Nitro bundles the PGLite JS, but not the WASM/data files that runtime loads
 * next to that bundle. Copy them after `vite build` so a Node self-host
 * (TrueNAS, etc.) can open the embedded database for lobbies and signaling.
 */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = join(root, "node_modules/@electric-sql/pglite/dist");
const files = ["pglite.data", "pglite.wasm", "initdb.wasm"];
const destDirs = [
  join(root, ".output/server/_libs"),
  join(root, ".vercel/output/functions/__server.func/_libs"),
];

let copied = 0;
for (const destDir of destDirs) {
  if (!existsSync(destDir)) continue;
  mkdirSync(destDir, { recursive: true });
  for (const file of files) {
    const from = join(srcDir, file);
    if (!existsSync(from)) {
      console.warn(`[pglite-assets] missing ${from}`);
      continue;
    }
    copyFileSync(from, join(destDir, file));
    copied += 1;
  }
}

if (copied === 0) {
  console.log("[pglite-assets] no Nitro server bundle found — skipped.");
} else {
  console.log(`[pglite-assets] copied ${copied} file(s).`);
}
