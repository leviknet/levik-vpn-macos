import { releaseNotesMarkup } from "./releaseNotes";
import type { desktopMessages } from "./locale";

interface RequiredUpdate {
  status: "idle" | "checking" | "available" | "downloading" | "downloaded" | "installing" | "upToDate" | "error";
  version: string | null;
  progress: number | null;
  message: string | null;
  releaseNotes?: string | null;
}

export function requiredUpdateDialog(
  update: RequiredUpdate, copy: ReturnType<typeof desktopMessages>, escapeHtml: (text: string) => string,
): string {
  const busy = ["checking", "downloading", "installing"].includes(update.status);
  const label = update.status === "downloaded" ? copy.update.install
    : update.status === "available" ? copy.update.download : copy.settings.check;
  const title = update.version ? `${copy.update.required} ${update.version}` : copy.update.requiredTitle;
  const progress = update.status === "downloading" ? `<progress max="100" value="${update.progress ?? 0}" aria-label="${copy.update.downloading}"></progress>` : "";
  return `<div class="dialog-backdrop required-update-backdrop">
    <section class="process-dialog card required-update" role="alertdialog" aria-modal="true" aria-labelledby="required-update-title" aria-describedby="required-update-help">
      <header class="dialog-header"><div><h2 id="required-update-title">${escapeHtml(title)}</h2><p id="required-update-help">${copy.update.requiredHelp}</p></div></header>
      ${releaseNotesMarkup("required", update.version, update.releaseNotes, copy, escapeHtml)}
      <div class="required-update-status" role="status">${escapeHtml(update.message ?? "")}${progress}</div>
      <footer class="dialog-actions"><span class="dialog-spacer"></span><button class="button primary" id="required-update-button" ${busy ? "disabled" : ""}>${label}</button></footer>
    </section>
  </div>`;
}
