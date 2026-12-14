import { releaseSummary, stripListMarker } from "../shared/releaseNotes";
import type { desktopMessages } from "./locale";

export function releaseNotesMarkup(
  placement: "notice" | "news" | "settings" | "required",
  version: string | null, notes: string | null | undefined,
  copy: ReturnType<typeof desktopMessages>, escapeHtml: (text: string) => string,
): string {
  const text = notes?.trim();
  if (!text) return "";
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length === 1 && text.length <= 60) {
    return `<div class="release-notes">${escapeHtml(stripListMarker(text))}</div>`;
  }

  // patchHtml reconciles attributes on each progress snapshot.
  const id = `release-${placement}-${version}`;
  const open = document.getElementById(id)?.hasAttribute("open");
  const content = lines.every((line) => /^[-*•]\s+/.test(line))
    ? `<ul>${lines.map((line) => `<li>${escapeHtml(line.slice(1).trim())}</li>`).join("")}</ul>`
    : escapeHtml(text);
  return `<details class="release-notes" id="${escapeHtml(id)}" ${open ? "open" : ""}>
    <summary><span class="release-preview">${escapeHtml(releaseSummary(text))}</span><span class="release-more">${copy.update.showNotes}</span><span class="release-less">${copy.update.hideNotes}</span></summary>
    <div class="release-full" tabindex="0">${content}</div>
  </details>`;
}
