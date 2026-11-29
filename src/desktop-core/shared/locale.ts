export type DesktopLocale = "ru" | "en";

export const DESKTOP_LOCALE_ARGUMENT = "--levik-ui-locale=";

/** Use the first supported system language. Existing Russian copy is the fallback. */
export function resolveDesktopLocale(languages: readonly string[]): DesktopLocale {
  for (const language of languages) {
    const primary = language.trim().toLowerCase().split(/[-_]/, 1)[0];
    if (primary === "ru" || primary === "en") return primary;
  }
  return "ru";
}
