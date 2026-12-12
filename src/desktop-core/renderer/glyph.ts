// Paths use the same 24-unit grid for the full and compact navigation.
const paths = {
  home: "M3 10 12 2.8 21 10v10q0 1-1 1h-5v-8H9v8H4q-1 0-1-1Z",
  globe: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M2.5 12h19M12 2.5c-5.5 5.2-5.5 13.8 0 19 5.5-5.2 5.5-13.8 0-19Z",
  stats: "M4 20v-6m5.3 6V7m5.4 13V3M20 20v-9",
  send: "m2 10 19-7-7 19-3-9-9-3Zm9 3L21 3",
  devices: "M10 17H4q-2 0-2-2V6q0-2 2-2h13q2 0 2 2v1M6 20h4M8 17v3m8-10h4q2 0 2 2v7q0 2-2 2h-4q-2 0-2-2v-7q0-2 2-2ZM18 18h.1",
  help: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M9.3 9a2.8 2.8 0 1 1 4.5 2.4Q12 12.6 12 13.6m0 3.2h.01",
  settings: "m10 2-1 2.5-2.1 1L4.4 5l-2 3.5L4 10.6v2.8l-1.6 2.1 2 3.5 2.5-.5 2.1 1L10 22h4l1-2.5 2.1-1 2.5.5 2-3.5-1.6-2.1v-2.8l1.6-2.1-2-3.5-2.5.5-2.1-1L14 2ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4.5 21q0-6.5 7.5-6.5t7.5 6.5",
  arrowUpRight: "M5 19 19 5M6 5h13v13",
  chevron: "m9 6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  pause: "M7 5h3v14H7zM14 5h3v14h-3z",
  check: "m4 12 5 5L20 6",
  close: "M5 5l14 14m0-14L5 19",
  plus: "M5 12h14M12 5v14",
  shield: "M12 2 3.8 5.4V12c0 4.9 4.3 8 8.2 10 3.9-2 8.2-5.1 8.2-10V5.4ZM8.5 12l2.4 2.4 4.7-5",
  split: "M8 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M21 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M8 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M21 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M8 6h8m-9 10 10-8m-9 10h8",
  layers: "m2 7 10-5 10 5-10 5Z M2 12l10 5 10-5M2 17l10 5 10-5",
  wifi: "M2 8a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0m-11 4a5.8 5.8 0 0 1 8 0m-4 3.5h.02",
  phone: "M7 2h10q1 0 1 2v16q0 2-1 2H7q-1 0-1-2V4q0-2 1-2ZM11 18.5h2",
  laptop: "M4 16V6q0-2 2-2h12q2 0 2 2v10ZM4 16 2 19q0 1 2 1h16q2 0 2-1l-2-3",
  languages: "M2 5h12M8 2v3M5 9q1.5 3 6 6m1-10Q10 13 3 17m9 4 5-12 5 12m-8-4h6",
  palette: "M21.5 11Q21 3 12 2.5a9.5 9.5 0 1 0 0 19c4.5 0-1-6 4-6q5.5 0 5.5-4.5ZM7 9h.4M11 6.8h.4M16 8h.4M6.5 14h.4",
  power: "M12 2v10M6.5 5.8a9 9 0 1 0 11 0",
  moon: "M21 14A9 9 0 0 1 10 3a9.1 9.1 0 1 0 11 11Z",
  sun: "M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5",
  refresh: "M21 4v6h-6M3 20v-6h6M3 10a9 9 0 0 1 17-2l1 2M3 14l1 2a9 9 0 0 0 17-2",
  wand: "m3 17 12-12 4 4L7 21H3ZM11 9l4 4M6 2v5M3.5 4.5h5M19 14v6m-3-3h6M20 2v2m-1-1h2",
  star: "m12 2 3 6.4 7 1-5 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5-5 7-1Z",
  signal: "M4 19v-3m5 3v-7m5 7V8m5 11V4",
  download: "M12 3v17m-7-7 7 7 7-7",
  upload: "M12 21V4m-7 7 7-7 7 7",
  game: "M8 5h8q4 0 5 6l1 6c.4 3-2.5 4-4.5 2L15 16H9l-2.5 3C4.5 21 1.6 20 2 17l1-6q1-6 5-6ZM6 10.5h5M8.5 8v5M15 12h.2M18 9h.2",
};

export type Glyph = keyof typeof paths;
export function glyph(name: Glyph, size = 20): string {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
