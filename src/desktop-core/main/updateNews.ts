import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Previous clients stored the target version even when they discarded its notes.
export async function bundledReleaseNotes(): Promise<string | null> {
  const bundled = await readFile(join(__dirname, "..", "release-notes.md"), "utf8").catch(() => null);
  return bundled?.trim() || null;
}
