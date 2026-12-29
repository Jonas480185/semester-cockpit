/** Reine Regeln für Dialoge: was wurde geändert, und was passiert bei einem veralteten Stand. */
type Row = Record<string, unknown>;

/** Only what differs from the opened state is sent, so a save never carries old values of other fields along. */
export const changedFields = (before: Row, after: Row): Row =>
  Object.fromEntries(Object.entries(after).filter(([key, value]) => value !== before[key]));

/** The server refuses a write that was prepared on an older revision (lib/server.ts). Other 409 answers, e.g. an overlap, are not this case. */
export const isStale = (message: string) =>
  /^(Die Daten wurden inzwischen geändert|Zeitgleiche Änderung erkannt|Der Stand hat sich geändert)/.test(message);

/** Own changes that hit a field somebody else changed since the dialog was opened. */
export const collisions = (opened: Row, current: Row, mine: Row) =>
  Object.keys(mine).filter((key) => (current[key] ?? null) !== (opened[key] ?? null) && current[key] !== mine[key]);

const stable = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(stable)
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, stable(x)]))
      : typeof v === "string" ? v.trim() : v ?? null;
export const sameValue = (a: unknown, b: unknown) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));

type Change = { entity: string; action: string; id?: string; data?: Row };
/**
 * After a lost answer: is the change already stored? "differs" means an earlier attempt created the entry,
 * but the input has changed since. The fixed id of a new entry makes this safe.
 */
export function outcome(data: object, operations: Change[]): "stored" | "differs" | "missing" {
  if (!operations.length) return "missing";
  let result: "stored" | "differs" = "stored";
  for (const op of operations) {
    const id = op.id ?? op.data?.id, row = ((data as Record<string, Row[] | undefined>)[op.entity] ?? []).find((x) => x.id === id);
    if (op.action === "delete") { if (row) return "missing"; continue; }
    if (!id || !row) return "missing";
    if (Object.entries(op.data ?? {}).every(([k, v]) => sameValue(row[k], v))) continue;
    if (op.action === "create") result = "differs";
    else if (result !== "differs") return "missing";
  }
  return result;
}
