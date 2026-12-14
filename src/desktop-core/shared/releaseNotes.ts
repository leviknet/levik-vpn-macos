export function releaseNotesText(value: unknown, version: string): string | null {
  // A full changelog may contain entries for several versions.
  if (Array.isArray(value)) {
    const entry: unknown = value.find((item: unknown) =>
      item && typeof item === "object" && "version" in item && item.version === version);
    value = entry && typeof entry === "object" && "note" in entry ? entry.note : null;
  }
  return typeof value === "string" ? value.trim().slice(0, 4096) || null : null;
}

export function stripListMarker(line: string): string {
  return line.replace(/^(?:[-*•]|\d+\.)\s+/, "");
}

export function releaseSummary(notes: string | null | undefined): string {
  const first = stripListMarker(notes?.trim().split(/\r?\n/, 1)[0] ?? "");
  const sentence = first.match(/^.{1,109}?[.!?](?=\s)/u)?.[0];
  if (sentence) return sentence;
  if (first.length <= 110) return first;
  const start = Array.from(first).slice(0, 110).join("");
  const space = start.lastIndexOf(" ");
  return (space > 70 ? start.slice(0, space) : start).trimEnd() + "…";
}
