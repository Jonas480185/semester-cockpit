import { offsetDate, type Snapshot } from "./model";
import type { TimetableBlock, TimetableEvent, TimetableException } from "./timetable-model";

// Local wall-clock arithmetic: recurring 10:00 remains 10:00 across DST.
export const timeMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export function wallEnd(date: string, time: string, minutes: number) {
  const d = new Date(date + "T" + time + ":00Z");
  d.setUTCMinutes(d.getUTCMinutes() + minutes);
  return d.toISOString().slice(0, 16);
}
export function isSeriesDate(event: Pick<TimetableEvent, "date" | "intervalWeeks" | "until">, date: string) {
  if (!event.intervalWeeks) return date === event.date;
  const days = (Date.parse(date + "T12:00:00Z") - Date.parse(event.date + "T12:00:00Z")) / 86400000;
  return days >= 0 && days % (event.intervalWeeks * 7) === 0 && !!event.until && date <= event.until;
}
/** Short names used only in the calendar; the module titles themselves stay unchanged. */
const calendarName = (module?: { title: string }) => module?.title ?? "Unbekanntes Modul";
export function timetableBlocks(data: Snapshot, from: string, to: string, includeCancelled = false): TimetableBlock[] {
  const out: TimetableBlock[] = [];
  const inWindow = (start: string, end: string) => start < to + "T00:00" && end > from + "T00:00";
  const add = (event: TimetableEvent, originalDate: string, date: string, time: string, minutes: number, location: string, ex?: TimetableException) => {
    const start = date + "T" + time, end = wallEnd(date, time, minutes);
    const attendance = ex?.attendance ?? event.attendance ?? "attend";
    if (inWindow(start, end)) out.push({ id: event.id + "@" + originalDate, sourceId: event.id, originalDate, moduleId: event.moduleId, title: (ex?.title ?? event.title) || calendarName(data.modules.find(m => m.id === event.moduleId)), notes: ex?.notes ?? event.notes ?? "", attendance, cancelled: ex?.cancelled ?? false, blocksPlanning: attendance === "attend" && !ex?.cancelled, kind: event.kind, start, end, location, done: false });
  };
  for (const event of data.timetableEvents || []) {
    // Check moved occurrences independently of their original week.
    for (const ex of event.exceptions) if ((!ex.cancelled || includeCancelled) && isSeriesDate(event, ex.originalDate)) add(event, ex.originalDate, ex.date, ex.time, ex.minutes, ex.location, ex);
    const step = event.intervalWeeks * 7;
    const first = step ? Math.max(0, Math.floor((Date.parse(from + "T12:00:00Z") - Date.parse(event.date + "T12:00:00Z")) / 86400000 / step) - 1) : 0;
    for (let i = first; ; i++) {
      const date = step ? offsetDate(event.date, i * step) : event.date;
      if (date >= to || (step && (!event.until || date > event.until))) break;
      if (!event.exceptions.some(ex => ex.originalDate === date)) add(event, date, date, event.time, event.minutes, event.location);
      if (!step) break;
    }
  }
  for (const task of data.tasks) {
    const topic = data.topics.find(t => t.id === task.topicId), mod = data.modules.find(m => m.id === topic?.moduleId);
    const start = task.date + "T" + task.time, end = wallEnd(task.date, task.time, task.minutes);
    if (mod && inWindow(start, end)) out.push({ id: "task@" + task.id, sourceId: task.id, originalDate: task.date, moduleId: mod.id, title: calendarName(mod), kind: "Lernzeit", start, end, location: "", blocksPlanning: true, done: task.status === "erledigt" });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}
export function overlaps(a: Pick<TimetableBlock, "start" | "end">, b: Pick<TimetableBlock, "start" | "end">) {
  return a.start < b.end && b.start < a.end;
}
// Column placement adapted from Uni-Kalender/shared/recurrence.ts.
export function layoutBlocks(items: TimetableBlock[]) {
  const result = new Map<string, { col: number; cols: number }>();
  const sorted = [...items].sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end) || a.id.localeCompare(b.id));
  let group: TimetableBlock[] = [], end = "";
  const flush = () => {
    const ends: string[] = [], assigned: [TimetableBlock, number][] = [];
    for (const item of group) {
      let col = ends.findIndex(e => e <= item.start);
      if (col < 0) { col = ends.length; ends.push(item.end); } else ends[col] = item.end;
      assigned.push([item, col]);
    }
    for (const [item, col] of assigned) result.set(item.id, { col, cols: ends.length });
    group = []; end = "";
  };
  for (const item of sorted) {
    if (group.length && item.start >= end) flush();
    group.push(item); if (item.end > end) end = item.end;
  }
  flush(); return result;
}
/** Display-only: back-to-back study blocks of one module read as a single block; topics do not matter for the calendar. */
export type ShownBlock = TimetableBlock & { parts?: TimetableBlock[] };
export const mergeStudy = (list: TimetableBlock[]): ShownBlock[] => {
  const study = list.filter(b => b.kind === "Lernzeit" && b.start.slice(0, 10) === b.end.slice(0, 10)).sort((a, b) => a.moduleId.localeCompare(b.moduleId) || a.start.localeCompare(b.start));
  const rest: ShownBlock[] = list.filter(b => !study.includes(b));
  let group: TimetableBlock[] = [];
  const latest = () => group.reduce((e, b) => (b.end > e ? b.end : e), group[0].end);
  const flush = () => {
    if (!group.length) return;
    if (group.length === 1) rest.push(group[0]);
    else rest.push({ ...group[0], end: latest(), done: group.every(b => b.done), parts: group });
    group = [];
  };
  for (const b of study) {
    if (group.length && (group[0].moduleId !== b.moduleId || b.start > latest())) flush();
    group.push(b);
  }
  flush();
  return rest.sort((a, b) => a.start.localeCompare(b.start));
};
