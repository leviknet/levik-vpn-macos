import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

export async function verifyDesktopCore() {
  const manifest = await readFile(new URL("./SHA256SUMS", import.meta.url), "utf8");
  const entries = manifest.trim().split("\n");
  await Promise.all(entries.map(async (entry) => {
    const match = /^([a-f0-9]{64})  ((?:[\w-]+\/)*[\w-]+\.(?:ts|mjs|css))$/.exec(entry.trimEnd());
    if (!match) throw new Error("Invalid desktop-core source manifest");
    const [, digest, name] = match;
    const contents = (await readFile(new URL(name, import.meta.url), "utf8")).replaceAll("\r\n", "\n");
    if (createHash("sha256").update(contents).digest("hex") !== digest) {
      throw new Error(`Desktop-core snapshot differs at ${name}. Sync it from the parent repository.`);
    }
  }));
}
