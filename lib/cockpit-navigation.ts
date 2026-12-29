export const cockpitViews = [
  "Heute",
  "Stundenplan",
  "Module",
  "Agentenbereich",
] as const;
export type CockpitView = (typeof cockpitViews)[number];
const aliases: Record<string, CockpitView> = {
  Übersicht: "Heute",
  Aufgaben: "Heute",
  Wiederholungen: "Module",
  Wissensstand: "Module",
  Lernplan: "Stundenplan",
  Termine: "Stundenplan",
  "Agent & API": "Agentenbereich",
};
export function cockpitView(raw: string | null): CockpitView {
  return cockpitViews.includes(raw as CockpitView)
    ? (raw as CockpitView)
    : (aliases[raw ?? ""] ?? "Heute");
}
/** Calendar day from the address bar; anything else falls back to today. */
export function calendarDay(raw: string | null): string | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const parsed = new Date(raw + "T12:00:00Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === raw ? raw : null;
}
