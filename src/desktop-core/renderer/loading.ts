export function loadingSkeleton(label: string, rows = 3): string {
  const widths = ["long", "short", "medium"];
  const bars = Array.from({ length: rows }, (_, index) =>
    `<span class="skeleton-bar ${widths[index % widths.length]}" aria-hidden="true"></span>`).join("");
  return `<div class="skeleton" role="status" aria-label="${label}" aria-busy="true">${bars}</div>`;
}
