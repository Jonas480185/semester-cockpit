import "./local-only";
/** Pure unit tests for the derivations behind "Heute". Fictional preview data, no database, no network. */
import assert from "node:assert/strict";
import { createDemoSnapshot, createScenarioSnapshot } from "../lib/demo/fixtures";
import { calendarDay } from "../lib/cockpit-navigation";
import {
  berlinDay,
  conflictGroups,
  type Conflict,
  dayBlocks, dayName, daySummary, defaultBlockId, dueIn, lateTasks, phaseOf, planningHints, repeats, runningTask, upcomingDeadlines, weekConflicts,
} from "../lib/day-plan";
import { monday, offsetDate } from "../lib/model";
import { planningWarnings } from "../lib/study-planning-core";

// The preview data places its blocks around the current time, so the clock is fixed to Thursday 14:20 in Berlin.
const RealDate = Date, fixed = new RealDate("2026-12-17T14:20:00+01:00").getTime();
globalThis.Date = class extends RealDate {
  constructor(...a: unknown[]) { super(...((a.length ? a : [fixed]) as [number])); }
  static now() { return fixed; }
} as DateConstructor;

const day = "2026-12-17", week = monday(day);
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");
const data = createDemoSnapshot(day);

// Phase: a passed window is neutral and never counts minutes of delay.
const at = (now: string) => phaseOf(`${day}T14:00`, `${day}T15:00`, now, day);
assert.deepEqual(at("13:20"), { state: "upcoming", minutes: 40, progress: 0 });
assert.deepEqual(at("14:15"), { state: "running", minutes: 45, progress: 0.25 });
assert.deepEqual(at("15:00"), { state: "past", minutes: 0, progress: 1 });
assert.equal(phaseOf("2026-12-18T14:00", "2026-12-18T15:00", "14:15", day).state, "other");
assert.equal(phaseOf(`2026-12-16T23:30`, `${day}T00:30`, "00:15", day).state, "running");

// Which block is open: the running one, then the next one, then whatever is still open today.
assert.equal(defaultBlockId(data, "14:20", day), "t-db-sql-1");
assert.equal(runningTask(data, "14:20", day)?.id, "t-db-sql-1");
assert.equal(defaultBlockId(data, "15:10", day), "t-math-lgs-1");
assert.equal(runningTask(data, "15:10", day), null);
const onlyToday = { ...data, tasks: data.tasks.filter((t) => t.date === day) };
assert.equal(defaultBlockId(onlyToday, "23:00", day), "t-db-sql-1");
assert.equal(defaultBlockId({ ...data, tasks: [] }, "14:20", day), null);

// Earlier open blocks: newest first, nothing finished among them.
const late = lateTasks(createScenarioSnapshot("viel-offen", day), day);
assert.equal(late.length, 4);
assert.ok(late.every((t, i) => t.status === "offen" && t.date < day && (!i || t.date <= late[i - 1].date)));

// Conflicts name both blocks. Finished blocks do not collide with each other any more.
const [conflict] = weekConflicts(data, week, day);
assert.equal(conflict.text, "Samstag überschneiden sich Mathematik und Datenbanksysteme");
assert.equal(conflict.date, offsetDate(day, 2));
const collision = createScenarioSnapshot("konflikt", day);
assert.ok(weekConflicts(collision, week, day).some((c) => c.text.startsWith("Heute überschneiden sich Vorlesung ")));
// One sentence per day and group: three pairs among three blocks are one statement.
const clash = (a: string, b: string, date = day): Conflict => ({ key: a + b, date, ids: [a, b], names: [a.toUpperCase(), b.toUpperCase()], text: "" });
const grouped = conflictGroups([clash("a", "b"), clash("a", "c"), clash("b", "c"), clash("x", "y", offsetDate(day, 1))], day);
assert.deepEqual(grouped.map((g) => g.ids), [["a", "b", "c"], ["x", "y"]]);
assert.equal(grouped[0].text, "Heute überschneiden sich A, B und C");
assert.equal(conflictGroups([{ ...clash("a", "b"), names: ["SE", "SE"] }], day)[0].text, "Heute überschneiden sich zwei Blöcke in SE");
const settled = { ...data, tasks: data.tasks.map((t) => ({ ...t, status: "erledigt" as const })) };
assert.deepEqual(weekConflicts(settled, week, day), []);

// Every planning warning of the server rules ends up in exactly one of the three groups.
for (const scenario of ["beispiel", "konflikt", "viel-offen", "frei"] as const) {
  const snapshot = createScenarioSnapshot(scenario, day);
  const crowded = { ...snapshot, plans: [...snapshot.plans, ...snapshot.plans.map((p) => ({ ...p, id: p.id + "-2" }))] };
  for (const s of [snapshot, crowded]) {
    const warnings = planningWarnings(s, week), hints = planningHints(s, week);
    const budget = warnings.filter((w) => w.includes("Min. über dem Wochenbudget") && !w.startsWith("Gesamtwoche"));
    const overlap = warnings.filter((w) => /überschneiden sich (zeitlich|im Stundenplan)\./.test(w));
    const total = warnings.filter((w) => w.startsWith("Gesamtwoche") && w.includes("über dem Wochenbudget")); // shown in the week's lead line
    assert.equal(hints.over.length, budget.length);
    if (overlap.length) assert.ok(hints.conflicts.length > 0 || overlap.every((w) => hints.other.includes(w)));
    for (const w of warnings) if (![...budget, ...overlap, ...total].includes(w)) assert.ok(hints.other.includes(w), w);
  }
}

// Texts.
assert.equal(plain(daySummary(data.tasks.filter((t) => t.date === day))), "3 Lernblöcke offen, zusammen 2 Std. 15 Min.");
assert.equal(daySummary([]), "");
assert.equal(daySummary(settled.tasks.filter((t) => t.date === day)), "Alle 3 Lernblöcke bearbeitet");
assert.deepEqual([0, 1, -1, 2, 9].map((n) => dayName(offsetDate(day, n), day)), ["Heute", "Morgen", "Gestern", "Samstag", "26. Dez."]);
assert.deepEqual([0, 1, 9].map((n) => dueIn(offsetDate(day, n), day)), ["heute", "morgen", "9 Tage"]);
assert.ok(repeats("SQL: Joins", "SQL: Abfragen und Joins"));
assert.ok(!repeats("Drei Joins über vier Tabellen schreiben", "SQL: Abfragen und Joins"));

// An exam date appears once, whether or not a deadline exists for it. Nothing past is listed.
const due = upcomingDeadlines(data, day);
assert.equal(new Set(due.map((d) => d.moduleId + d.date)).size, due.length);
assert.ok(due.every((d, i) => d.date >= day && (!i || d.date >= due[i - 1].date)));

assert.ok(dayBlocks(data, day).every((b) => b.start.startsWith(day) && !b.cancelled));
assert.equal(calendarDay("2026-12-19"), "2026-12-19");
for (const raw of [null, "", "2026-02-30", "19.12.2026", "2026-12-19T10:00"]) assert.equal(calendarDay(raw), null);
// A stored moment belongs to the Berlin day: half past midnight is already the next one, in winter and in summer.
assert.equal(berlinDay("2026-12-17T23:30:00.000Z"), "2026-12-18");
assert.equal(berlinDay("2026-12-17T22:59:00.000Z"), "2026-12-17");
assert.equal(berlinDay("2026-07-01T22:30:00.000Z"), "2026-07-02");
assert.equal(berlinDay("2026-12-17"), "2026-12-17");
assert.equal(berlinDay("unbekannt"), "unbekannt");
console.log("day-plan checks passed.");
