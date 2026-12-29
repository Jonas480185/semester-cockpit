import { z } from "zod";
import { ApiError, snapshot, mutate, type Auth } from "./server";
import { timetableEnabled } from "./timetable-config";
import { timetableBlocks, overlaps } from "./timetable";
import { convert } from "./openapi";
import { batchSchema } from "./validation";
import { timetableEventFields, timetableEventSchema } from "./timetable-validation";
import { berlinInstant } from "./timetable-time";
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => {
  const d = new Date(s + "T12:00:00Z");
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
});
export const timetableRange = z.object({
  from: date, to: date,
  moduleId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional(),
  includeCancelled: z.boolean().default(false),
}).strict().refine(p => p.to > p.from && (Date.parse(p.to) - Date.parse(p.from)) / 86400000 <= 62, "Zeitraum: 1–62 Tage, Ende exklusiv.");
export const timetableTool = {
  name: "semester_timetable",
  description: "Read the authoritative Cockpit calendar for 1–62 days (to exclusive): complete event records/schema, stable occurrence IDs, snapshot revision, Berlin wall times and UTC instants. includeCancelled includes cancellations/holiday exceptions. ALL occupied intervals are returned even with moduleId. Only attend reserves time; tentative is an unconfirmed group suggestion; information is visible without blocking learning. Learning blocks retain task IDs and module titles only. Write events with semester_timetable_write or semester_write_batch; never infer attendance or invent official dates.",
  inputSchema: convert(timetableRange),
  annotations: { readOnlyHint: true },
};
// The dedicated calendar writer shares the existing batch transaction, owner
// checks, revision CAS, audit and persisted idempotency receipt without a store.
const eventObject = timetableEventFields;
export const timetableWriteInput = batchSchema.omit({ operations: true, moduleScope: true }).extend({
  idempotencyKey: z.string().min(8).max(100),
  operations: z.array(z.discriminatedUnion("action", [
    z.object({ action: z.literal("create"), data: eventObject.extend({ id: eventObject.shape.id.optional() }) }).strict(),
    z.object({ action: z.literal("update"), id: eventObject.shape.id, data: eventObject.omit({ id: true }).partial() }).strict(),
    z.object({ action: z.literal("delete"), id: eventObject.shape.id }).strict(),
  ])).min(1).max(80),
}).strict();
export const timetableWriteTool = {
  name: "semester_timetable_write",
  description: "Atomically create/update/delete Cockpit timetableEvents using a fresh semester revision and idempotencyKey. Single participation: intervalWeeks=0, until=null. Series: intervalWeeks=1/2 and inclusive until. Update the event ID for the whole series; replace exceptions to change/cancel one originalDate or mark holidays (cancelled=true), preserving unrelated exceptions. Empty exceptions explicitly resets exceptions. Date/time + minutes define the exclusive wall-clock end in Europe/Berlin; nonexistent DST times are rejected, ambiguous times select the earlier instant. attendance=attend blocks study; tentative/information do not. title empty uses module name. Reply savedCalendar is the committed receipt, including deletions; reread semester_timetable to verify current data. Retry the exact same input/key after a lost reply; stale revision or changed key payload returns 409. Does not change learning budgets.",
  inputSchema: convert(timetableWriteInput),
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
};
export async function writeTimetable(auth: Auth, input: unknown) {
  if (!timetableEnabled()) throw new ApiError(404, "Der Stundenplan ist deaktiviert.");
  // Parse only for validation. Preserve omitted defaults in the persisted request
  // hash so retries continue to match even after unrelated calendar edits.
  timetableWriteInput.parse(input);
  const { idempotencyKey, ...body } = input as z.input<typeof timetableWriteInput>;
  return mutate(auth, { ...body, operations: body.operations.map(op => ({ ...op, entity: "timetableEvents" })) }, idempotencyKey);
}
export async function readTimetable(auth: Auth, input: unknown) {
  if (!timetableEnabled()) throw new ApiError(404, "Der Stundenplan ist deaktiviert.");
  const p = timetableRange.parse(input), s = await snapshot(auth.owner);
  if (p.moduleId && !s.data.modules.some(m => m.id === p.moduleId)) throw new ApiError(404, "Modul nicht gefunden.");
  const all = timetableBlocks(s.data, p.from, p.to, p.includeCancelled);
  const occupied = all.filter(b => b.blocksPlanning);
  const ids = new Set(all.filter(b => b.kind !== "Lernzeit").map(b => b.sourceId));
  return {
    revision: s.revision, from: p.from, to: p.to, timezone: "Europe/Berlin",
    eventSchema: convert(timetableEventSchema),
    events: (s.data.timetableEvents || []).filter(e => (!p.moduleId || e.moduleId === p.moduleId) && (ids.has(e.id) || (e.date < p.to && (e.until || e.date) >= p.from))),
    blocks: all.filter(b => !p.moduleId || b.moduleId === p.moduleId).map(b => {
      // Pre-existing learning blocks or cancelled exceptions can contain a DST
      // gap; keep them readable, mark missing instants instead of inventing UTC.
      try { return { ...b, revision: s.revision, timezone: "Europe/Berlin", startUtc: berlinInstant(b.start), endUtc: berlinInstant(b.end) }; }
      catch (e) { return { ...b, revision: s.revision, timezone: "Europe/Berlin", startUtc: null, endUtc: null, timeIssue: (e as Error).message }; }
    }),
    occupied: occupied.map(b => ({ id: b.id, moduleId: b.moduleId, kind: b.kind, start: b.start, end: b.end })),
    conflicts: occupied.flatMap((a, i) => occupied.slice(i + 1).filter(b => overlaps(a, b)).map(b => ({ first: a.id, second: b.id }))),
  };
}
