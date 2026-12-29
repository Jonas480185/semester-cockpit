import "./local-only";
/** Pure unit tests for moving blocks. Fictional preview data, no database, no network. */
import assert from "node:assert/strict";
import { createDemoSnapshot } from "../lib/demo/fixtures";
import type { Snapshot } from "../lib/model";
import { canUndo, movedQuestion, freeSlots, isFree, lastMovableDay, lastPlannableDay, moveMessage, nextFree, occupied, placeText, reversalOf, shiftGroup, undoOperations } from "../lib/reschedule";
import { batchSchema, type Operation } from "../lib/validation";

const RealDate = Date, fixed = new RealDate("2026-12-17T14:20:00+01:00").getTime();
globalThis.Date = class extends RealDate {
  constructor(...a: unknown[]) { super(...((a.length ? a : [fixed]) as [number])); }
  static now() { return fixed; }
} as DateConstructor;
const day = "2026-12-17", data = createDemoSnapshot(day);
const get = (id: string, from: Snapshot = data) => from.tasks.find((t) => t.id === id)!;
const plain = (t: string) => t.replace(/[\u00a0\u202f]/g, " ");
const show = (list: { date: string; time: string }[]) => list.map((p) => `${p.date.slice(8)} ${p.time}`);
const apply = (from: Snapshot, ops: Operation[]): Snapshot => ({
  ...from,
  tasks: from.tasks.map((t) => ({ ...t, ...ops.find((o) => o.entity === "tasks" && o.id === t.id)?.data })),
  timetableEvents: from.timetableEvents?.map((e) => ({ ...e, ...ops.find((o) => o.entity === "timetableEvents" && o.id === e.id)?.data })),
});

// Today: 14:15 to 15:15 DB, 15:30 to 16:15 MAT, 17:00 to 17:30 SE.
assert.deepEqual(data.tasks.filter((t) => t.date === day).map((t) => t.time), ["14:00", "15:30", "17:00"]);
// Tuesday's 10:00 block, 45 minutes: today the first gap, then its usual time, one suggestion a day.
assert.deepEqual(show(freeSlots(data, get("t-fin-kw-0"), "14:20", day)), ["17 16:15", "18 10:00", "19 11:30"]);
// The block itself does not hold its own time, but its present place is no suggestion.
assert.deepEqual(show(freeSlots(data, get("t-db-sql-1"), "14:20", day)), ["17 14:30", "18 14:00", "19 14:00"]);
assert.ok(!show(freeSlots(data, get("t-se-req-1"), "14:20", day)).includes("17 17:00"));
// Late in the evening nothing is left today; every suggestion stays between 10 and 20 and within 14 days.
assert.deepEqual(show(freeSlots(data, get("t-fin-kw-0"), "19:40", day)), ["18 10:00", "19 11:30", "20 10:00"]);
const all = freeSlots(data, get("t-db-rev-1"), "14:20", day, 99);
assert.equal(all.length, 14);
assert.equal(all.at(-1)!.date, lastPlannableDay(day));
assert.equal(lastPlannableDay(day), "2026-12-30");
assert.ok(all.every((p) => p.time >= "10:00" && p.time <= "19:30" && isFree(data, p, ["t-db-rev-1"])));
// No suggestion when it never fits.
assert.deepEqual(freeSlots(data, { ...get("t-fin-kw-0"), minutes: 720 }, "14:20", day), []);
assert.deepEqual(freeSlots(data, { ...get("t-fin-kw-0"), minutes: 0 }, "14:20", day), []);
// The next free time: from the wanted one on, never before now, otherwise the first gap of a following day.
const next = (time: string, minutes = 45, now = "14:20", from = day, except: string[] = []) => { const p = nextFree(data, { date: from, time, minutes }, except, now, day); return p && `${p.date.slice(8)} ${p.time}`; };
assert.equal(next("00:00"), "17 16:15");
assert.equal(next("14:30", 30), "17 15:00");
assert.equal(next("17:00", 60, "14:20", day, ["t-db-sql-1"]), "17 17:30");
assert.equal(next("00:00", 45, "19:40"), "18 10:00");
assert.equal(next("10:00", 45, "14:20", "2026-12-18"), "18 10:00");
assert.equal(next("00:00", 0), null);
assert.equal(next("00:00", 720), null);
// Rough planning beyond 14 days: the next free time is only looked for when the block may lie there.
assert.equal(next("10:00", 45, "14:20", "2027-01-06"), null);
assert.equal(nextFree(data, { date: "2027-01-06", time: "10:00", minutes: 45 }, [], "14:20", day, lastMovableDay(day))?.date, "2027-01-06");
assert.equal(lastMovableDay(day), "2027-01-27");
// A lecture holds the time only when the visit is planned. Touching blocks do not collide.
const lecture = { date: day, time: "10:15", minutes: 30 };
assert.ok(isFree(data, lecture, []));
assert.equal(occupied({ ...data, timetableEvents: data.timetableEvents!.map((e) => ({ ...e, attendance: "attend" as const })) }, lecture, []).length, 1);
assert.ok(isFree(data, { date: day, time: "15:00", minutes: 30 }, []));
assert.ok(!isFree(data, { date: day, time: "15:00", minutes: 31 }, []));

// Joined blocks keep their distance; finished ones stay; midnight carries over.
const a = { ...get("t-db-sql-1"), id: "a", time: "10:00", minutes: 45 }, b = { ...a, id: "b", time: "10:45" }, c = { ...a, id: "c", time: "11:30", status: "erledigt" as const };
const group = shiftGroup([a, b, c], 1, 90);
assert.deepEqual(group.map((o) => [o.id, o.data]), [["a", { date: "2026-12-18", time: "11:30" }], ["b", { date: "2026-12-18", time: "12:15" }]]);
assert.ok(batchSchema.safeParse({ revision: 1, operations: group }).success);
assert.deepEqual(shiftGroup([{ ...a, time: "23:30" }], 0, 60)[0].data, { date: "2026-12-18", time: "00:30" });
assert.deepEqual(shiftGroup([c], 1, 0), []);

// Undo restores exactly date, time and length, and only while the block still lies where it was put.
const ops: Operation[] = [{ entity: "tasks", action: "update", id: "t-db-sql-1", data: { date: "2026-12-18", time: "14:00", minutes: 60 } }];
const moved = apply(data, ops), back = reversalOf(data, moved, ops);
assert.equal(canUndo(moved, back, day), "free");
assert.deepEqual(undoOperations(back), [{ entity: "tasks", action: "update", id: "t-db-sql-1", data: { date: day, time: "14:00", minutes: 60 } }]);
assert.deepEqual(apply(moved, undoOperations(back)).tasks, data.tasks);
assert.equal(canUndo({ ...moved, tasks: moved.tasks.map((t) => (t.id === "t-db-sql-1" ? { ...t, time: "15:00" } : t)) }, back, day), "changed");
assert.equal(canUndo({ ...moved, tasks: moved.tasks.filter((t) => t.id !== "t-db-sql-1") }, back, day), "changed");
// The goal was edited meanwhile: the place is untouched, so it still goes back.
assert.equal(canUndo({ ...moved, tasks: moved.tasks.map((t) => (t.id === "t-db-sql-1" ? { ...t, goal: "neu" } : t)) }, back, day), "free");
// Only the day was sent, then somebody changed the time: that is no longer the place it was put.
const dayOnly: Operation[] = [{ entity: "tasks", action: "update", id: "t-db-sql-1", data: { date: "2026-12-18" } }], dayMoved = apply(data, dayOnly), dayBack = reversalOf(data, dayMoved, dayOnly);
assert.equal(canUndo(dayMoved, dayBack, day), "free");
assert.equal(canUndo({ ...dayMoved, tasks: dayMoved.tasks.map((t) => (t.id === "t-db-sql-1" ? { ...t, time: "16:00" } : t)) }, dayBack, day), "changed");
// Somebody took the old place.
assert.equal(canUndo({ ...moved, tasks: [...moved.tasks, { ...get("t-se-req-1"), id: "x", time: "14:30" }] }, back, day), "taken");
// A past place is always allowed, a place beyond the window never.
const late: Operation[] = [{ entity: "tasks", action: "update", id: "t-fin-kw-0", data: { date: "2026-12-18", time: "10:00" } }];
const lateMoved = apply({ ...data, tasks: [...data.tasks, { ...get("t-fin-kw-0"), id: "y" }] }, late);
assert.equal(canUndo(lateMoved, reversalOf(data, lateMoved, late), day), "free");
const farAt = (date: string) => ({ ...data, tasks: data.tasks.map((t) => (t.id === "t-fin-wacc-1" ? { ...t, date } : t)) });
const near: Operation[] = [{ entity: "tasks", action: "update", id: "t-fin-wacc-1", data: { date: "2026-12-26" } }], undoFrom = (date: string) => { const far = farAt(date), there = apply(far, near); return canUndo(there, reversalOf(far, there, near), day); };
assert.equal(undoFrom("2027-01-20"), "free"); // the server takes six weeks back, not just 14 days
assert.equal(undoFrom("2027-01-27"), "free");
assert.equal(undoFrom("2027-01-28"), "taken");
// Only the status changed: an overlap or a far day that was there before does not stand in the way.
const doubled = { ...data, tasks: [...data.tasks, { ...get("t-se-req-1"), id: "o1", time: "10:00", minutes: 60 }, { ...get("t-se-req-1"), id: "o2", time: "10:30", minutes: 60 }, { ...get("t-se-req-1"), id: "o3", date: "2027-02-10" }] };
for (const id of ["o1", "o3"]) {
  const close: Operation[] = [{ entity: "tasks", action: "update", id, data: { status: "erledigt" } }], closed = apply(doubled, close);
  assert.equal(canUndo(closed, reversalOf(doubled, closed, close), day), "free", id);
}
const longer: Operation[] = [{ entity: "tasks", action: "update", id: "o1", data: { minutes: 30 } }], shortened = apply(doubled, longer);
assert.equal(canUndo(shortened, reversalOf(doubled, shortened, longer), day), "taken"); // a new length is checked by the server
// Both parts of a group swap back into places the other one holds now.
const pair = { ...data, tasks: [...data.tasks, { ...a, date: "2026-12-23" }, { ...b, date: "2026-12-23" }] };
const shift = shiftGroup(pair.tasks.slice(-2), 0, 45), pairMoved = apply(pair, shift);
assert.equal(canUndo(pairMoved, reversalOf(pair, pairMoved, shift), day), "free");
// Lists of a series are compared by content, not by key order or added defaults.
const exception = { originalDate: "2026-12-21", date: "2026-12-22", time: "08:00", minutes: 90, location: "", cancelled: false };
const series: Operation[] = [{ entity: "timetableEvents", action: "update", id: "demo-lecture-acc", data: { exceptions: [exception] } }];
const seriesMoved = apply(data, series), reordered = apply(data, [{ ...series[0], data: { exceptions: [Object.fromEntries(Object.entries(exception).reverse())] } }]);
assert.equal(canUndo(reordered, reversalOf(data, seriesMoved, series), day), "free");
assert.equal(canUndo(data, [], day), "changed");

assert.equal(placeText({ date: day, time: "16:30" }, day), "heute, 16:30");
assert.equal(placeText({ date: "2026-12-18", time: "10:00" }, day), "morgen, 10:00");
assert.equal(placeText({ date: "2026-12-19", time: "10:00" }, day), "Samstag, 10:00");
assert.equal(placeText({ date: "2026-12-28", time: "10:00" }, day), "den 28. Dezember, 10:00");
assert.equal(plain(moveMessage("Mathematik", { date: day, time: "10:00", minutes: 45 }, { date: day, time: "10:00", minutes: 90 }, day)), "Mathematik dauert jetzt 1 Std. 30 Min.");
assert.equal(moveMessage("Mathematik", { date: day, time: "10:00", minutes: 45 }, { date: "2026-12-19", time: "10:00", minutes: 45 }, day), "Mathematik auf Samstag, 10:00 verschoben");
// Somebody else moved the block while the dialog was open: the question names both places.
const was = { date: day, time: "14:00", minutes: 60 }, ask = (current: object, wanted: object) => plain(movedQuestion(was, { ...was, ...current }, { ...was, ...wanted }, day));
assert.equal(ask({ time: "18:30" }, { time: "18:00" }), "Der Block liegt inzwischen um 18:30. Trotzdem auf 18:00 verschieben?");
assert.equal(ask({ time: "18:30" }, { date: "2026-12-19", time: "10:00" }), "Der Block liegt inzwischen um 18:30. Trotzdem auf Samstag, 10:00 verschieben?");
assert.equal(ask({ date: "2026-12-18" }, { time: "18:00" }), "Der Block liegt inzwischen auf morgen, 14:00. Trotzdem auf heute, 18:00 verschieben?");
assert.equal(ask({ minutes: 45 }, { minutes: 90 }), "Der Block dauert inzwischen 45 Min. Trotzdem auf 1 Std. 30 Min. ändern?");
assert.equal(ask({ time: "18:00" }, { time: "18:00" }), "Der Block liegt inzwischen um 18:00, genau wie du es wolltest.");
assert.equal(ask({}, { time: "18:00" }), "");
console.log("Reschedule rules: free times, groups, undo and wording passed.");
