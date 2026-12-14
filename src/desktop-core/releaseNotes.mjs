import { readFile } from "node:fs/promises";

// Release workflows publish the body of the first H2 section on GitHub.
export async function currentReleaseNotes() {
  const changelog = await readFile("CHANGELOG.md", "utf8");
  const notes = changelog.replaceAll("\r\n", "\n").split(/^## .+$/m, 2)[1]?.trim();
  if (!notes || notes.length > 4096) throw new Error("Expected 1–4096 characters in the first CHANGELOG.md section");
  return notes;
}
