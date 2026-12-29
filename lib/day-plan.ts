import { monday, offsetDate, today, type Snapshot, type Task } from "./model";
import { nextLearningBlocks, planningWarnings, taskOrder, weekSummary } from "./study-planning-core";
import { overlaps, timeMinutes, timetableBlocks } from "./timetable";
import type { TimetableBlock } from "./timetable-model";
import { nameList, overlapGroups } from "./timetable-view";
import { formatDuration } from "./format-duration";

/** Reine Ableitungen für „Heute“ und die Woche. Nichts hier schreibt oder schätzt etwas. */

/** Current local time in the study time zone, as HH:mm. */
export const clock = () =>
  new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());

const german = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("de-DE", { ...options, timeZone: "UTC" }).format(new Date(date + "T12:00:00Z"));
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / 86400000);
export const longDate = (date: string) => german(date, { weekday: "long", day: "numeric", month: "long" });
export const shortDate = (date: string) => german(date, { day: "numeric", month: "short" });
export const dayMonth = (date: string) => german(date.slice(0, 10), { day: "numeric", month: "long" });
/** The calendar day of a stored moment in Berlin. Server times are UTC, so cutting off the time is a day early after midnight. */
export function berlinDay(iso: string) {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? iso.slice(0, 10) : new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(at);
}
/** A stored moment in Berlin time: "17. Dezember, 14:20". */
export function stamp(iso: string) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("de-DE", { ...options, timeZone: "Europe/Berlin" }).format(at);
  return `${part({ day: "numeric", month: "long" })}, ${part({ hour: "2-digit", minute: "2-digit" })}`;
}
/** "Heute", "Morgen", "Gestern", the weekday within a week, otherwise "2. Dez.". */
export function dayName(date: string, base = today()) {
  const n = daysBetween(base, date);
  if (n === 0) return "Heute";
  if (n === 1) return "Morgen";
  if (n === -1) return "Gestern";
  return Math.abs(n) < 7 ? german(date, { weekday: "long" }) : shortDate(date);
}
export const weekdayShort = (date: string) => german(date, { weekday: "short" }).replace(".", "");

export const attendanceLabel = {
  attend: "Besuch vorgesehen",
  tentative: "Teilnahme unbestätigt",
  information: "Nur Information, kein Besuch",
} as const;

export type Phase = {
  state: "upcoming" | "running" | "past" | "other";
  /** Minutes until the start, or left until the end. */
  minutes: number;
  /** Elapsed share of the block, 0 to 1. */
  progress: number;
};
/** Where a wall-clock interval stands relative to now. A passed window is neutral, never a backlog. */
export function phaseOf(start: string, end: string, now: string, date = today()): Phase {
  const at = date + "T" + now;
  const between = (a: string, b: string) => Math.round((Date.parse(b + ":00Z") - Date.parse(a + ":00Z")) / 60000);
  if (start.slice(0, 10) !== date && !(start <= at && at < end)) return { state: "other", minutes: 0, progress: 0 };
  if (at < start) return { state: "upcoming", minutes: between(at, start), progress: 0 };
  if (at >= end) return { state: "past", minutes: 0, progress: 1 };
  return { state: "running", minutes: between(at, end), progress: between(start, at) / Math.max(1, between(start, end)) };
}

/** Learning blocks and events of one day in time order. */
export function dayBlocks(data: Snapshot, date = today()) {
  return timetableBlocks(data, date, offsetDate(date, 1)).filter((b) => !b.cancelled && b.start.slice(0, 10) === date);
}

/** The block that should be open first: the running one, else the next open one, else the oldest open one today. */
export function defaultBlockId(data: Snapshot, now: string, date = today()): string | null {
  const candidates = nextLearningBlocks(data, date);
  const ended = (t: Task) => t.date === date && timeMinutes(t.time) + t.minutes <= timeMinutes(now);
  return (candidates.find((t) => !ended(t)) ?? candidates[0])?.id ?? null;
}
/** A planned block whose time window contains now. The earlier one wins if two overlap. */
export function runningTask(data: Snapshot, now: string, date = today()) {
  const minute = timeMinutes(now);
  return (
    data.tasks
      .filter((t) => t.status === "offen" && t.date === date && timeMinutes(t.time) <= minute && minute < timeMinutes(t.time) + t.minutes)
      .sort(taskOrder)[0] ?? null
  );
}
export const lateTasks = (data: Snapshot, date = today()) =>
  data.tasks.filter((t) => t.status === "offen" && t.date < date).sort((a, b) => taskOrder(b, a));

export type Conflict = { key: string; date: string; ids: [string, string]; names: [string, string]; text: string };
const LONG_NAME = 32;
/** Real time conflicts of a week, named by the blocks involved. Finished learning blocks no longer collide with each other. */
export function weekConflicts(data: Snapshot, start = monday(today()), base = today()): Conflict[] {
  const blocks = timetableBlocks(data, start, offsetDate(start, 7)).filter((b) => b.blocksPlanning);
  const name = (b: TimetableBlock) => {
    const mod = data.modules.find((m) => m.id === b.moduleId);
    const title = b.kind === "Lernzeit" ? mod?.title ?? b.title : b.title;
    const short = title.length > LONG_NAME ? mod?.code || title : title;
    const kind: string = b.kind;
    return kind === "Lernzeit" || short.includes(kind) ? short : `${kind} ${short}`;
  };
  return blocks.flatMap((a, i) =>
    blocks
      .slice(i + 1)
      .filter((b) => overlaps(a, b) && !(a.kind === "Lernzeit" && b.kind === "Lernzeit" && (a.done || b.done)))
      .map((b) => {
        const date = b.start.slice(0, 10), names: [string, string] = [name(a), name(b)];
        const day = daysBetween(base, date) === 0 ? "Heute" : german(date, { weekday: "long" });
        return {
          key: `${a.id}|${b.id}`, date, ids: [a.id, b.id] as [string, string], names,
          text: names[0] === names[1] ? `${day} überschneiden sich zwei Blöcke in ${names[0]}` : `${day} überschneiden sich ${names[0]} und ${names[1]}`,
        };
      }),
  );
}
export type ConflictGroup = { key: string; date: string; ids: string[]; text: string };
/** One sentence per day and connected group: three blocks at once are one statement, not three pairs. */
export function conflictGroups(conflicts: Conflict[], base = today()): ConflictGroup[] {
  return [...new Set(conflicts.map((c) => c.date))].flatMap((date) =>
    overlapGroups(conflicts.filter((c) => c.date === date).map((c) => ({ ids: [...c.ids], names: [...c.names], from: "", to: "" }))).map(({ ids, names }) => {
      const day = daysBetween(base, date) === 0 ? "Heute" : german(date, { weekday: "long" }), different = [...new Set(names)];
      return { key: ids.join("|"), date, ids, text: `${day} überschneiden sich ${different.length === 1 ? `${names.length === 2 ? "zwei" : names.length} Blöcke in ${names[0]}` : nameList(different)}` };
    }),
  );
}
/** Budget notes are neutral. Every other planning message keeps the server wording, so none gets lost. */
export function planningHints(data: Snapshot, start = monday(today())) {
  const conflicts = weekConflicts(data, start);
  const over = data.modules
    .map((m) => ({ id: m.id, code: m.code, minutes: weekSummary(data, start, m.id).overBy }))
    .filter((x) => x.minutes > 0);
  const other = planningWarnings(data, start).filter(
    (w) =>
      !/ Min\. über dem Wochenbudget\./.test(w) &&
      !(conflicts.length && /überschneiden sich (zeitlich|im Stundenplan)\./.test(w)),
  );
  return { conflicts, over, other };
}

/** Planning messages a save has caused. Those that were there before are not repeated after every single change. */
export function newWarnings(before: Snapshot, warnings: string[]) {
  const kind = (w: string) => w.slice(0, 10) + w.slice(10).replace(/\d+/g, "#");
  const weeks = [...new Set(before.tasks.map((t) => monday(t.date)))];
  const known = new Set(weeks.flatMap((start) => planningWarnings(before, start).map((w) => kind(`${start}: ${w}`))));
  return warnings.filter((w) => !known.has(kind(w)));
}

const words = (text: string): string[] => text.toLocaleLowerCase("de").match(/[\p{L}\p{N}]{3,}/gu) ?? [];
/** True when a task title adds nothing to the texts already visible in the same row. */
export function repeats(title: string, ...shown: (string | undefined)[]) {
  const mine = words(title);
  if (!mine.length) return true;
  return shown.some((text) => {
    const theirs = new Set(words(text ?? ""));
    if (!theirs.size) return false;
    if ([...theirs].every((w) => mine.includes(w))) return theirs.size / mine.length >= 0.75;
    return mine.filter((w) => theirs.has(w)).length / mine.length >= 0.75;
  });
}

/** "3 Lernblöcke offen, zusammen 2 Std. 15 Min., 1 bearbeitet". Only open minutes count. */
export function daySummary(tasks: Task[]) {
  const open = tasks.filter((t) => t.status === "offen"), done = tasks.length - open.length;
  if (!tasks.length) return "";
  if (!open.length) return done === 1 ? "1 Lernblock bearbeitet" : `Alle ${done} Lernblöcke bearbeitet`;
  const minutes = formatDuration(open.reduce((sum, t) => sum + t.minutes, 0));
  return (
    (open.length === 1 ? `1 Lernblock offen, ${minutes}` : `${open.length} Lernblöcke offen, zusammen ${minutes}`) +
    (done ? `, ${done} bearbeitet` : "")
  );
}

export type Due = { id: string; date: string; title: string; moduleId: string };
/** Deadlines plus exam dates that have no deadline of their own. */
export function upcomingDeadlines(data: Snapshot, date = today()): Due[] {
  return [
    ...data.deadlines.map((d) => ({ id: d.id, date: d.date, title: d.title, moduleId: d.moduleId })),
    ...data.modules
      .filter((m) => m.examDate && !data.deadlines.some((d) => d.moduleId === m.id && d.date === m.examDate))
      .map((m) => ({ id: "exam-" + m.id, date: m.examDate as string, title: `Klausur ${m.title}`, moduleId: m.id })),
  ]
    .filter((d) => d.date >= date)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
export const dueIn = (date: string, base = today()) => {
  const n = daysBetween(base, date);
  return n === 0 ? "heute" : n === 1 ? "morgen" : `${n} Tage`;
};
