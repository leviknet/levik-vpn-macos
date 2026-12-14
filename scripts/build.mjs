import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { currentReleaseNotes } from "../src/desktop-core/releaseNotes.mjs";
import { verifyDesktopCore } from "../src/desktop-core/verify.mjs";

await verifyDesktopCore();
const releaseNotes = await currentReleaseNotes();
await rm("dist", { recursive: true, force: true });
await mkdir("dist/main", { recursive: true });
await mkdir("dist/renderer", { recursive: true });
await mkdir("dist/assets", { recursive: true });

await Promise.all([
  build({
    entryPoints: ["src/main/main.ts"],
    outfile: "dist/main/main.js",
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    external: ["electron"],
    sourcemap: true,
  }),
  build({
    entryPoints: ["src/preload/preload.ts"],
    outfile: "dist/preload.js",
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    external: ["electron"],
    sourcemap: true,
  }),
  build({
    entryPoints: ["src/renderer/app.ts"],
    outfile: "dist/renderer/app.js",
    bundle: true,
    platform: "browser",
    format: "iife",
    target: "chrome136",
    sourcemap: true,
  }),
]);

await Promise.all([
  writeFile("dist/release-notes.md", releaseNotes),
  cp("src/renderer/index.html", "dist/renderer/index.html"),
  cp("src/renderer/styles.css", "dist/renderer/styles.css"),
  cp("src/renderer/art", "dist/renderer/art", { recursive: true }),
  ...["desktop", "dial", "panels", "servers"].map((name) =>
    cp(`src/desktop-core/renderer/${name}.css`, `dist/renderer/${name}.css`)),
  cp("build/icon.png", "dist/assets/icon.png"),
  cp("build/logo.png", "dist/assets/logo.png"),
  cp("build/tray-connected.png", "dist/assets/tray-connected.png"),
  cp("build/tray-disconnected.png", "dist/assets/tray-disconnected.png"),
  cp("build/tray-connected@2x.png", "dist/assets/tray-connected@2x.png"),
  cp("build/tray-disconnected@2x.png", "dist/assets/tray-disconnected@2x.png"),
]);
