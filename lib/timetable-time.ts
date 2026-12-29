// Calendar duration is wall-clock minutes, matching the existing UI.
// An ambiguous autumn wall time selects the earlier instant. Spring gaps fail.
const formatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
export function berlinInstant(wall: string): string {
  const nominal = Date.parse(wall + ":00Z");
  if (!Number.isFinite(nominal)) throw new Error("Ungültige Ortszeit.");
  const local = (ms: number) => formatter.format(new Date(ms)).replace(" ", "T");
  // Discover actual timezone offsets on both sides of the wall date rather
  // than assuming that every transition is exactly one hour.
  const offsets = new Set([-36, 0, 36].map(hours => {
    const ms = nominal + hours * 3600000;
    return Date.parse(local(ms) + "Z") - ms;
  }));
  const candidates = [...offsets].map(offset => nominal - offset).sort((a, b) => a - b);
  const found = candidates.find(ms => local(ms) === wall + ":00");
  if (found === undefined) throw new Error(`Nicht existierende Ortszeit in Europe/Berlin: ${wall}`);
  return new Date(found).toISOString();
}
