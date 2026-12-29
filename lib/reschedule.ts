import { offsetDate, today, type Snapshot, type Task } from "./model";
import { overlaps, timeMinutes, timetableBlocks, wallEnd } from "./timetable";
import { dayName, dayMonth, daysBetween } from "./day-plan";
import { formatDuration } from "./format-duration";
import { sameValue } from "./edit-conflict";
import { planningHorizon } from "./study-planning";
import type { Operation } from "./validation";

/** Verschieben: freie Zeiten, Gruppen und Rückgängig. Geändert werden nur Datum, Uhrzeit und Dauer. */
export type Place = { date: string; time: string; minutes: number };
/** New blocks and suggested times stay within 14 days, today included. */
export const lastPlannableDay = (date = today()) => offsetDate(date, 13);
/** An existing block may be moved as far as the server accepts it: six weeks, for rough planning. */
export const lastMovableDay = (date = today()) => planningHorizon(date);
const DAY_START = 10 * 60, DAY_END = 20 * 60, STEP = 15;
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Everything that already holds the time, except the given blocks. Same rule as the server. */
export function occupied(data: Snapshot, place: Place, except: string[]) {
  const wanted = { start: `${place.date}T${place.time}`, end: wallEnd(place.date, place.time, place.minutes) };
  return timetableBlocks(data, offsetDate(place.date, -1), offsetDate(wanted.end.slice(0, 10), 1))
    .filter((b) => b.blocksPlanning && !(b.kind === "Lernzeit" && except.includes(b.sourceId)) && overlaps(wanted, b));
}
export const isFree = (data: Snapshot, place: Place, except: string[]) => !occupied(data, place, except).length;

/** Up to three free times, one a day: the usual time when it is free, otherwise the first free one between 10 and 20. */
export function freeSlots(data: Snapshot, task: Pick<Task, "id" | "date" | "time" | "minutes">, now: string, date = today(), count = 3): Place[] {
  const out: Place[] = [], last = DAY_END - task.minutes, usual = timeMinutes(task.time);
  if (!Number.isInteger(task.minutes) || task.minutes < 1) return out;
  for (let day = date; day <= lastPlannableDay(date) && out.length < count; day = offsetDate(day, 1)) {
    const from = Math.max(DAY_START, day === date ? Math.ceil(timeMinutes(now) / STEP) * STEP : 0);
    const steps = Array.from({ length: Math.max(0, Math.floor((last - from) / STEP) + 1) }, (_, i) => from + i * STEP);
    const found = [...(usual >= from && usual <= last ? [usual] : []), ...steps]
      .map((m) => ({ date: day, time: hhmm(m), minutes: task.minutes }))
      .find((p) => !(p.date === task.date && p.time === task.time) && isFree(data, p, [task.id]));
    if (found) out.push(found);
  }
  return out;
}

/** The next time that fits from the wanted one on: later the same day, otherwise the first free one on a following day. */
export function nextFree(data: Snapshot, wanted: Place, except: string[], now: string, date = today(), until = lastPlannableDay(date)): Place | null {
  if (!Number.isInteger(wanted.minutes) || wanted.minutes < 1) return null;
  for (let day = wanted.date < date ? date : wanted.date; day <= until; day = offsetDate(day, 1)) {
    const from = Math.max(DAY_START, day === wanted.date ? timeMinutes(wanted.time) : 0, day === date ? timeMinutes(now) : 0);
    for (let m = Math.ceil(from / STEP) * STEP; m + wanted.minutes <= DAY_END; m += STEP) {
      const place = { date: day, time: hhmm(m), minutes: wanted.minutes };
      if (isFree(data, place, except)) return place;
    }
  }
  return null;
}

/** Joined blocks move by the same distance. Finished parts stay where they were worked on. */
export function shiftGroup(tasks: Task[], days: number, minutes: number): Operation[] {
  return tasks
    .filter((t) => t.status === "offen")
    .map((t) => {
      const next = wallEnd(offsetDate(t.date, days), t.time, minutes);
      return { entity: "tasks", action: "update", id: t.id, data: { date: next.slice(0, 10), time: next.slice(11) } };
    });
}

/** What a move changed, kept to put it back later. */
export type Reversal = { entity: "tasks" | "timetableEvents"; id: string; before: Record<string, unknown>; after: Record<string, unknown> }[];
type Row = Record<string, unknown> & { id: string };
const rowOf = (data: Snapshot, entity: Reversal[number]["entity"], id: string) => ((data[entity] ?? []) as unknown as Row[]).find((x) => x.id === id);

export function reversalOf(before: Snapshot, after: Snapshot, operations: Operation[]): Reversal {
  return operations.flatMap((op) => {
    if (op.action !== "update" || (op.entity !== "tasks" && op.entity !== "timetableEvents")) return [];
    const old = rowOf(before, op.entity, op.id!), saved = rowOf(after, op.entity, op.id!);
    // A block counts as untouched only at exactly its new place, even if just one of the three values was sent.
    const keys = [...new Set([...Object.keys(op.data ?? {}), ...(op.entity === "tasks" ? ["date", "time", "minutes"] : [])])];
    if (!old || !saved) return [];
    // Plain values are what was sent; lists come back with defaults filled in, so the stored form counts.
    const pick = (row: Row, sent = false) => Object.fromEntries(keys.map((k) => [k, sent && k in op.data! && typeof op.data![k] !== "object" ? op.data![k] : row[k]]));
    return [{ entity: op.entity, id: op.id!, before: pick(old), after: pick(saved, true) }];
  });
}
/** "free" when everything can go back, otherwise why not. */
export function canUndo(data: Snapshot, reversal: Reversal, date = today()): "free" | "changed" | "taken" {
  if (!reversal.length) return "changed";
  const moved = reversal.filter((r) => r.entity === "tasks").map((r) => r.id);
  for (const r of reversal) {
    const row = rowOf(data, r.entity, r.id);
    if (!row || Object.entries(r.after).some(([k, v]) => !sameValue(row[k], v))) return "changed";
    if (r.entity !== "tasks") continue;
    const old = { ...(row as unknown as Task), ...r.before } as Task;
    // Same rule as the server: only a new place has to fit. A new status alone can always be taken back.
    const differs = (...keys: string[]) => keys.some((k) => k in r.before && !sameValue(r.before[k], r.after[k]));
    if (differs("date") && old.date > lastMovableDay(date)) return "taken";
    if (differs("date", "time", "minutes") && old.date >= date && !isFree(data, old, moved)) return "taken";
  }
  return "free";
}
export const undoOperations = (reversal: Reversal): Operation[] =>
  reversal.map((r) => ({ entity: r.entity, action: "update", id: r.id, data: r.before }));

/** "heute, 16:30", "Freitag, 10:00", "den 28. Dezember, 10:00" as part of a sentence. */
export function placeText(p: Pick<Place, "date" | "time">, base = today()) {
  const n = daysBetween(base, p.date), name = dayName(p.date, base);
  return `${Math.abs(n) < 2 ? name.toLowerCase() : Math.abs(n) < 7 ? name : `den ${dayMonth(p.date)}`}, ${p.time}`;
}
/** The question in the dialog when somebody else moved the block meanwhile. Empty when date, time and length are still the ones it was opened with. */
export function movedQuestion(opened: Place, current: Place, wanted: Place, base = today()) {
  const place = (a: Place, b: Place) => a.date === b.date && a.time === b.time, long = current.minutes !== opened.minutes ? formatDuration(current.minutes) : "";
  if (place(opened, current) && !long) return "";
  const where = current.date === opened.date ? `um ${current.time}` : `auf ${placeText(current, base)}`;
  const end = (text: string) => (text.endsWith(".") ? text : text + "."); // „45 Min.“ already ends with one
  const fact = place(opened, current) ? `Der Block dauert inzwischen ${long}` : `Der Block liegt inzwischen ${where}${long ? ` und dauert ${long}` : ""}`;
  if (!place(current, wanted)) return `${end(fact)} Trotzdem auf ${wanted.date === current.date ? wanted.time : placeText(wanted, base)} verschieben?`;
  return current.minutes === wanted.minutes ? `${fact}, genau wie du es wolltest.` : `${end(fact)} Trotzdem auf ${formatDuration(wanted.minutes)} ändern?`;
}
/** One line for the message after a move or a new length. */
export function moveMessage(name: string, before: Place, after: Place, base = today()) {
  return before.date === after.date && before.time === after.time
    ? `${name} dauert jetzt ${formatDuration(after.minutes)}`
    : `${name} auf ${placeText(after, base)} verschoben`;
}
