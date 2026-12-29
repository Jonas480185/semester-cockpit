"use client";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Bell, CalendarClock, Check, ChevronDown, ChevronLeft, ChevronRight, Plus, SlidersHorizontal, TriangleAlert, X } from "lucide-react";
import { DropdownMenu, Popover } from "radix-ui";
import { monday, offsetDate, today, type Snapshot, type Task } from "@/lib/model";
import { layoutBlocks, mergeStudy, timeMinutes, timetableBlocks, wallEnd, type ShownBlock } from "@/lib/timetable";
import type { TimetableBlock } from "@/lib/timetable-model";
import type { Operation } from "@/lib/validation";
import { daysBetween, longDate, phaseOf, shortDate, upcomingDeadlines, weekConflicts, weekdayShort } from "@/lib/day-plan";
import { BLOCK_MIN, SEAM, gridHours, hhmm, hitGrowth, weekTitle, nameList, overlapGroups, settleBoxes } from "@/lib/timetable-view";
import { lastMovableDay, moveMessage, shiftGroup } from "@/lib/reschedule";
import { toneStyle } from "@/lib/color";
import { TimetableBlockView, isEvent, type BlockInfo, type BlockState } from "./timetable-block";
import { TimetableDetail, eventTitle } from "./timetable-detail";
import { TimetableEditor, type Editing, type Writer } from "./timetable-editor";
import { usePhone } from "./use-phone";
import { WeekPicker } from "./week-pane";
import { changeWeek, land } from "./timetable-motion";
import "./timetable.css";

type Props = {
  data: Snapshot;
  revision: number;
  busy: boolean;
  /** Current time as HH:mm, moves on every half minute. */
  now: string;
  write: Writer;
  /** Saves a new place or length and offers to undo it. */
  move: (operations: Operation[], message: string, expectedRevision: number | undefined, reason: string) => Promise<void>;
  editTask: (task: Task) => void;
  moveTask: (task: Task) => void;
  openInToday: (task: Task) => void;
  openModule: (id: string) => void;
  createModule: () => void;
  eventsEnabled?: boolean;
  startDate?: string;
  /** Blocks the visitor came here for, e.g. from a conflict in „Heute“. They stand out until the next step. */
  marked?: string[];
};
type Drag = { block: TimetableBlock; mode: "move" | "resize"; x: number; y: number; revision: number; moved: boolean; date: string; time: string; minutes: number };
type Opened = { id: string; anchor: HTMLElement; from?: string };

const PHONE_PX = 68 / 60, PX_MIN = 0.9, PX_MAX = 2.4, TOP = 10, FOOT = 12;
const isReminder = (b: TimetableBlock) => b.kind !== "Lernzeit" && /^Orga\s*[·:–-]/i.test(b.title);
const reminderText = (b: TimetableBlock) => b.title.replace(/^Orga\s*[·:–-]\s*/i, "");

/** Short note in a day header; the full wording opens on demand. */
function HeadNote({ kind, label, short, children }: { kind: "conflict" | "due"; label: string; short: string; children: React.ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger className={"tt-note is-" + kind} aria-label={label}>
        {kind === "conflict" ? <TriangleAlert size={14} strokeWidth={2.25} aria-hidden="true" /> : <CalendarClock size={14} strokeWidth={2} aria-hidden="true" />}
        <span className="is-long">{label}</span>{short && <span className="is-short">{short}</span>}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="ttd is-note" side="bottom" align="start" sideOffset={6} collisionPadding={16} aria-label={label}>{children}</Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function Timetable(p: Props) {
  const { data, now } = p, phone = usePhone(), todayDate = today();
  const [date, setDate] = useState(() => p.startDate ?? today()), [filter, setFilter] = useState(""), [weekends, setWeekends] = useState(false);
  const [opened, setOpened] = useState<Opened | null>(null), [editing, setEditing] = useState<Editing | null>(null), [ghost, setGhost] = useState<Drag | null>(null), [fitted, setFitted] = useState(1.05);
  const [marked, setMarked] = useState(p.marked ?? []), arrived = useRef(marked.length > 0), covered = useRef(false);
  const scroller = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null), settled = useRef(false);
  const drag = useRef<Drag | null>(null), suppressClick = useRef(false), cells = useRef<Record<string, HTMLDivElement | null>>({});

  const start = monday(date), end = offsetDate(start, 7), thisWeek = start === monday(todayDate);
  const blocks = timetableBlocks(data, start, end);
  const conflicts = weekConflicts(data, start, todayDate);
  const visible = blocks.filter((b) => !filter || b.moduleId === filter);
  const reminders = visible.filter(isReminder), shown = mergeStudy(visible.filter((b) => !isReminder(b)));
  const week = Array.from({ length: 7 }, (_, i) => offsetDate(start, i));
  const due = upcomingDeadlines(data, start).filter((d) => d.date < end && (!filter || d.moduleId === filter));
  const hasWeekend = visible.some((b) => b.end > week[5] + "T00:00") || due.some((d) => d.date >= week[5]) || (thisWeek && todayDate >= week[5]);
  const days = phone ? [date] : hasWeekend || weekends ? week : week.slice(0, 5);
  const moduleOf = (id: string) => data.modules.find((m) => m.id === id);
  const canCreate = p.eventsEnabled !== false && !!data.modules.length;

  // The visible part of every entry on its day; entries over midnight continue on the next one.
  const onDay = (day: string) => {
    const next = offsetDate(day, 1);
    return shown.filter((b) => b.start < next + "T00:00" && b.end > day + "T00:00").map((b) => ({ ...b, start: b.start < day + "T00:00" ? day + "T00:00" : b.start, end: b.end > next + "T00:00" ? next + "T00:00" : b.end }));
  };
  const entries = phone ? onDay(date) : shown, hours = gridHours(entries);
  // Leave one full line and the 2px seam for adjacent quarter-hour entries.
  const shortest = entries.reduce((min, b) => Math.min(min, (Date.parse(b.end + ":00Z") - Date.parse(b.start + ":00Z")) / 60000), Infinity);
  const minScale = (BLOCK_MIN + SEAM) / Math.max(15, shortest);
  const gridStart = hours[0] * 60, gridEnd = hours[1] * 60, px = Math.max(minScale, phone ? PHONE_PX : fitted), height = (gridEnd - gridStart) * px;
  // The whole range fits the window; it only scrolls when the blocks would get too cramped.
  useEffect(() => {
    const el = scroller.current, top = head.current;
    if (!el || !top || phone) return;
    const fit = () => {
      if (!el.clientHeight) return; // observed once before the first layout
      const next = Math.min(PX_MAX, Math.max(PX_MIN, minScale, (el.clientHeight - top.offsetHeight - TOP - FOOT) / (gridEnd - gridStart)));
      setFitted(next);
      if (settled.current) return;
      settled.current = true;
      const line = (timeMinutes(now) - gridStart) * next, room = el.clientHeight - top.offsetHeight;
      if (thisWeek && line > room - 80) el.scrollTop = line - room / 2;
    };
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    observer.observe(top);
    return () => observer.disconnect();
  }, [gridStart, gridEnd, phone, minScale]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!arrived.current) return;
    arrived.current = false;
    requestAnimationFrame(() => scroller.current?.querySelector(".tt-block.is-marked")?.scrollIntoView({ block: "nearest" }));
  }, []);

  const goTo = (next: string) => {
    setMarked([]);
    setOpened(null);
    if (date !== next) changeWeek(scroller.current, next > date ? 1 : -1);
    setDate(next);
    history.replaceState(null, "", "?view=Stundenplan" + (next === todayDate ? "" : "&tag=" + next));
  };
  const create = (day = date, time = "10:00") => { if (canCreate && !p.busy) setEditing({ date: day, time, revision: p.revision }); };
  const change = (block: TimetableBlock) => {
    const task = isEvent(block) ? undefined : data.tasks.find((t) => t.id === block.sourceId);
    if (task) return p.moveTask(task);
    setEditing({ block, event: data.timetableEvents?.find((e) => e.id === block.sourceId), date: block.start.slice(0, 10), time: block.start.slice(11), revision: p.revision });
  };

  /** What moves when this block is dragged: joined blocks go together, finished parts stay where they were worked on. */
  const movable = (block: ShownBlock): TimetableBlock | null => {
    if (!block.parts) return block.start.slice(0, 10) === block.end.slice(0, 10) ? block : null;
    const open = block.parts.filter((b) => !b.done);
    return open.length ? { ...block, start: open[0].start, end: open.reduce((e, b) => (b.end > e ? b.end : e), "") } : null;
  };
  /** Learning blocks only go where the server accepts them: within six weeks, or on the day they already have. */
  const accepts = (block: TimetableBlock, day: string) => isEvent(block) || day <= lastMovableDay(todayDate) || day === block.start.slice(0, 10);
  const begin = (ev: PointerEvent<HTMLElement>, block: TimetableBlock, mode: Drag["mode"]) => {
    if (ev.button !== 0 || ev.pointerType === "touch" || p.busy) return;
    ev.stopPropagation();
    ev.currentTarget.setPointerCapture(ev.pointerId);
    const minutes = (Date.parse(block.end + ":00Z") - Date.parse(block.start + ":00Z")) / 60000;
    drag.current = { block, mode, x: ev.clientX, y: ev.clientY, revision: p.revision, moved: false, date: block.start.slice(0, 10), time: block.start.slice(11), minutes };
  };
  const move = (ev: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || (!d.moved && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 6)) return;
    const day = Object.entries(cells.current).find(([, el]) => { const r = el?.getBoundingClientRect(); return r && r.width > 0 && ev.clientX >= r.left && ev.clientX <= r.right; })?.[0];
    if (!day || (d.mode === "move" && !accepts(d.block, day))) return;
    const delta = Math.round((ev.clientY - d.y) / px / 15) * 15, s = timeMinutes(d.block.start.slice(11));
    const minutes = d.mode === "resize" ? Math.min(720, Math.max(15, (Date.parse(d.block.end + ":00Z") - Date.parse(d.block.start + ":00Z")) / 60000 + delta)) : d.minutes;
    const m = Math.min(1440 - minutes, Math.max(0, s + (d.mode === "move" ? delta : 0)));
    drag.current = { ...d, moved: true, date: d.mode === "resize" ? d.block.start.slice(0, 10) : day, time: hhmm(m), minutes };
    setGhost(drag.current);
  };
  const cancelDrag = () => { drag.current = null; setGhost(null); };
  const finish = async () => {
    const d = drag.current;
    cancelDrag();
    if (!d?.moved) return;
    suppressClick.current = true;
    setTimeout(() => { suppressClick.current = false; }, 0);
    const block = d.block, event = data.timetableEvents?.find((e) => e.id === block.sourceId);
    if (block.start === `${d.date}T${d.time}` && block.end === wallEnd(d.date, d.time, d.minutes)) return;
    const parts = (block as ShownBlock).parts?.map((b) => data.tasks.find((t) => t.id === b.sourceId)).filter((t): t is Task => !!t);
    const ops: Operation[] =
      parts
        ? shiftGroup(parts, daysBetween(block.start.slice(0, 10), d.date), timeMinutes(d.time) - timeMinutes(block.start.slice(11)))
        : block.kind === "Lernzeit"
          ? [{ entity: "tasks", action: "update", id: block.sourceId, data: { date: d.date, time: d.time, minutes: d.minutes } }]
          : event
            ? [{
                entity: "timetableEvents", action: "update", id: event.id,
                data: event.intervalWeeks
                  ? { exceptions: [...event.exceptions.filter((e) => e.originalDate !== block.originalDate), { originalDate: block.originalDate, date: d.date, time: d.time, minutes: d.minutes, location: block.location, title: block.title, notes: block.notes, attendance: block.attendance, cancelled: false }] }
                  : { date: d.date, time: d.time, minutes: d.minutes },
              }]
            : [];
    if (!ops.length) return;
    const mod = moduleOf(block.moduleId), full = isEvent(block) ? eventTitle(block) : mod?.title ?? block.title, name = full.length > 32 ? mod?.code ?? full : full;
    const from = { date: block.start.slice(0, 10), time: block.start.slice(11), minutes: (Date.parse(block.end + ":00Z") - Date.parse(block.start + ":00Z")) / 60000 };
    // No subject scope: this page is the central planning, so a subject budget is a hint and never a barrier.
    // A rejected move is reported above the plan by the shell; the block simply stays where it was.
    await p.move(ops, moveMessage(name, from, d), d.revision, "Im Stundenplan verschoben oder Dauer geändert")
      .then(() => land(cells.current[d.date], parts?.find((t) => t.status === "offen")?.id ?? block.sourceId))
      .catch(() => {});
  };

  const infoOf = (block: ShownBlock): BlockInfo => {
    const ids = (block.parts ?? [block]).map((b) => b.id), mod = moduleOf(block.moduleId);
    const phase = phaseOf(block.start, block.end, now, todayDate), event = isEvent(block);
    const state: BlockState = event
      ? block.attendance === "information" ? "info" : "event"
      : block.done ? "done" : phase.state === "running" ? "running" : phase.state === "past" || block.end <= todayDate + "T00:00" ? "late" : "planned";
    return {
      block, state, phase, color: mod?.color, code: mod?.code || block.title,
      topics: event ? [] : [...new Set((block.parts ?? [block]).flatMap((b) => { const t = data.tasks.find((x) => x.id === b.sourceId); return data.topics.find((x) => x.id === t?.topicId)?.title ?? t?.title ?? []; }))],
      conflict: [...new Set(conflicts.flatMap((c) => (ids.includes(c.ids[0]) ? [c.names[1]] : ids.includes(c.ids[1]) ? [c.names[0]] : [])))],
    };
  };
  // A group carries the id of its first part. Opened from its list, that id means the part.
  const detail = opened && ((opened.from ? undefined : shown.find((b) => b.id === opened.id)) ?? visible.find((b) => b.id === opened.id));
  const close = (returnFocus: boolean) => { if (returnFocus) opened?.anchor.focus(); setOpened(null); };
  /** Closes the details first, so that a dialog opened from them returns focus to the block. */
  const leave = (run: () => void) => { opened?.anchor.focus(); setOpened(null); run(); };
  const closeEditor = () => {
    setEditing(null);
    // The block or button that opened the form may be gone with what was saved.
    requestAnimationFrame(() => { if (document.activeElement === document.body) document.getElementById("main")?.focus({ preventScroll: true }); });
  };
  const openBlock = (id: string, anchor: HTMLElement) => { if (!suppressClick.current) setOpened(opened?.id === id ? null : { id, anchor }); };

  const nowMinute = timeMinutes(now), nowVisible = nowMinute >= gridStart && nowMinute <= gridEnd && (phone ? date === todayDate : thisWeek);
  const nowTop = TOP + (nowMinute - gridStart) * px;
  const running = shown.filter((b) => !b.done && phaseOf(b.start, b.end, now, todayDate).state === "running");
  const lead = running.find((b) => !isEvent(b)) ?? running.find((b) => b.blocksPlanning) ?? running[0];
  const dayConflicts = (day: string) => conflicts.filter((c) => c.date === day);
  const shared = (c: (typeof conflicts)[number]) => {
    const [a, b] = c.ids.map((id) => blocks.find((x) => x.id === id)!);
    return [a.start > b.start ? a.start : b.start, a.end < b.end ? a.end : b.end].map((x) => x.slice(11));
  };
  const dayGroups = (day: string) => overlapGroups(dayConflicts(day).map((c) => { const [from, to] = shared(c); return { ids: [...c.ids], names: [...c.names], from, to }; }));
  const clashes = phone ? dayConflicts(date) : [];
  const dueLabel = (d: (typeof due)[number]) => `${data.deadlines.find((x) => x.id === d.id)?.kind ?? "Klausur"} ${moduleOf(d.moduleId)?.code ?? ""}`;
  const reminderButton = (b: TimetableBlock) => (
    <button key={b.id} type="button" className="tt-note" onClick={(ev) => openBlock(b.id, ev.currentTarget)} aria-haspopup="dialog" aria-label={`Erinnerung ${b.start.slice(11)}: ${reminderText(b)}`}>
      <Bell size={14} strokeWidth={2} aria-hidden="true" /><span className="is-long">{b.start.slice(11)} {reminderText(b)}</span><span className="is-short">{b.start.slice(11)}</span>
    </button>
  );
  const year = todayDate.slice(0, 4), filtered = moduleOf(filter);
  const emptyWeek = !visible.length && !due.length;
  const emptyDay = phone && !emptyWeek && !onDay(date).length && ![...reminders.map((b) => b.start.slice(0, 10)), ...due.map((d) => d.date)].includes(date);

  return (
    <section
      className="tt"
      aria-label="Stundenplan"
      // A click next to an open card or menu only closes it. The free grid below must not take it for „anlegen“.
      onPointerDownCapture={() => { covered.current = !!document.querySelector("[data-radix-popper-content-wrapper]"); if (marked.length) setMarked([]); }}
    >
      <header className="tt-bar">
        <h1><span className="visually-hidden">Stundenplan, </span>{weekTitle(start, week[6], year, phone ? "short" : "long")}</h1>
        <div className="tt-step">
          <button type="button" className="btn btn-quiet btn-icon" aria-label="Vorherige Woche" onClick={() => goTo(offsetDate(date, -7))}><ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" /></button>
          <button type="button" className="btn btn-quiet btn-icon" aria-label="Nächste Woche" onClick={() => goTo(offsetDate(date, 7))}><ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" /></button>
        </div>
        {(!thisWeek || (phone && date !== todayDate)) && <button type="button" className="btn btn-line tt-now" onClick={() => goTo(todayDate)}>Heute</button>}
        <div className="tt-tools">
          {filtered && (
            <button type="button" className="btn btn-line tt-filter m" style={toneStyle(filtered.color)} onClick={(ev) => { ev.currentTarget.parentElement?.querySelector<HTMLElement>(".tt-view")?.focus(); setFilter(""); }} aria-label={`Nur ${filtered.title}, Filter entfernen`}>
              <span>nur {filtered.title.length > 24 ? filtered.code : filtered.title}</span><X size={16} aria-hidden="true" />
            </button>
          )}
          <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger className="btn btn-quiet tt-view" aria-label={phone ? "Ansicht" : undefined}>
              <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden="true" /><span>Ansicht</span>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="menu tt-menu" align="end" sideOffset={6} collisionPadding={12}>
                <DropdownMenu.RadioGroup value={filter} onValueChange={setFilter} aria-label="Modul">
                  <DropdownMenu.RadioItem value="" className="menu-item"><span className="tt-menu-name">Alle Module</span><DropdownMenu.ItemIndicator><Check size={16} aria-hidden="true" /></DropdownMenu.ItemIndicator></DropdownMenu.RadioItem>
                  {data.modules.map((m) => (
                    <DropdownMenu.RadioItem key={m.id} value={m.id} className="menu-item m" style={toneStyle(m.color)}>
                      <span className="code-tag" aria-hidden="true">{m.code}</span><span className="tt-menu-name">{m.title}</span>
                      <DropdownMenu.ItemIndicator><Check size={16} aria-hidden="true" /></DropdownMenu.ItemIndicator>
                    </DropdownMenu.RadioItem>
                  ))}
                </DropdownMenu.RadioGroup>
                {!phone && (
                  <>
                    <DropdownMenu.Separator className="tt-menu-line" />
                    <DropdownMenu.CheckboxItem className="menu-item" checked={hasWeekend || weekends} disabled={hasWeekend} onCheckedChange={(on) => setWeekends(!!on)}>
                      <span className="tt-menu-name">{hasWeekend ? "Wochenende (belegt)" : "Wochenende zeigen"}</span>
                      <DropdownMenu.ItemIndicator><Check size={16} aria-hidden="true" /></DropdownMenu.ItemIndicator>
                    </DropdownMenu.CheckboxItem>
                    <DropdownMenu.Label className="tt-menu-hint">Blöcke lassen sich ziehen, am unteren Rand ändert sich die Dauer. Zusammenhängende Lernblöcke wandern gemeinsam. Bei Serien gilt das nur für diesen Termin.</DropdownMenu.Label>
                  </>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
          {canCreate && <button type="button" className="btn btn-main tt-add" aria-label="Veranstaltung anlegen" title="Veranstaltung anlegen" aria-disabled={p.busy} onClick={() => create()}><Plus size={17} aria-hidden="true" /><span>Veranstaltung</span></button>}
        </div>
      </header>
      {p.eventsEnabled === false && <p className="tt-empty">Veranstaltungen sind noch nicht aktiviert. Lernblöcke siehst du trotzdem.</p>}
      {phone && (
        <WeekPicker
          start={start} selected={date} onDay={goTo} blocks={visible}
          conflictDays={new Set(conflicts.map((c) => c.date))}
          due={due.map((d) => ({ date: d.date, label: dueLabel(d) }))}
        />
      )}
      {phone && (
        <div className="tt-daynotes">
          {!!clashes.length && (
            <details className="tt-clashes" key={date}>
              <summary><TriangleAlert size={16} aria-hidden="true" />Zeitkonflikt ab {clashes.map((c) => shared(c)[0]).sort()[0]}<ChevronDown size={16} aria-hidden="true" /></summary>
              {clashes.map((c) => <p key={c.key}><b>{shared(c).join("–")}</b>{nameList(c.names)}</p>)}
            </details>
          )}
          {due.filter((d) => d.date === date).map((d) => <p key={d.id}><CalendarClock size={16} strokeWidth={1.75} aria-hidden="true" />{d.title}</p>)}
          {reminders.filter((b) => b.start.slice(0, 10) === date).map(reminderButton)}
        </div>
      )}
      {!data.modules.length ? (
        <div className="tt-empty is-start">
          <p>Lege zuerst ein Modul an, dann kannst du Termine eintragen.</p>
          <button type="button" className="btn btn-line" onClick={p.createModule}>Modul anlegen</button>
        </div>
      ) : (emptyWeek || emptyDay) && (
        <p className="tt-empty">{emptyDay ? "An diesem Tag ist nichts eingetragen." : filtered ? `In dieser Woche ist für ${filtered.title} nichts eingetragen.` : "In dieser Woche ist nichts eingetragen."}</p>
      )}
      <div className="tt-scroll" ref={scroller} style={{ "--cols": days.map((d) => (d === todayDate && !phone ? "minmax(0, var(--wide))" : "minmax(0, 1fr)")).join(" ") } as CSSProperties}>
        {!phone && (
          <div className="tt-head" ref={head}>
            <span />
            {days.map((day) => {
              const clash = dayConflicts(day), groups = dayGroups(day);
              return (
                <div key={day} className={"tt-headcell" + (day === todayDate ? " is-today" : day === date ? " is-selected" : "")}>
                  <p className="tt-date" aria-current={day === todayDate ? "date" : undefined}><span>{weekdayShort(day)}</span> <b>{shortDate(day)}</b></p>
                  {!!clash.length && (
                    <HeadNote kind="conflict" label={groups.length > 1 ? `${groups.length} Zeitkonflikte` : "Zeitkonflikt"} short="">{clash.map((c) => <p key={c.key}>{c.text}, {shared(c).join(" bis ")}.</p>)}</HeadNote>
                  )}
                  {due.filter((d) => d.date === day).map((d) => <HeadNote key={d.id} kind="due" label={dueLabel(d)} short={moduleOf(d.moduleId)?.code ?? ""}><p><b>{d.title}</b></p><p>{longDate(d.date)}</p></HeadNote>)}
                  {reminders.filter((b) => b.start.slice(0, 10) === day).map(reminderButton)}
                </div>
              );
            })}
          </div>
        )}
        <div className="tt-grid" style={{ height: height + TOP + FOOT }}>
          <div className="tt-hours" aria-hidden="true">
            {Array.from({ length: hours[1] - hours[0] + 1 }, (_, i) => gridStart + i * 60).map((m) => {
              const covered = nowVisible && Math.abs(TOP + (m - gridStart) * px - nowTop) < 19;
              return covered ? null : <span key={m} style={{ top: TOP + (m - gridStart) * px }}>{hhmm(m)}</span>;
            })}
            {nowVisible && <b style={{ top: nowTop }}>{now}</b>}
          </div>
          {days.map((day) => {
            const items = onDay(day), layout = layoutBlocks(items), isToday = day === todayDate;
            const boxes = items.map((item) => {
              const s = timeMinutes(item.start.slice(11)), e = item.end.slice(0, 10) > day ? 1440 : timeMinutes(item.end.slice(11));
              const place = layout.get(item.id)!;
              return { item, start: s, end: e, top: (s - gridStart) * px, height: (e - s) * px, left: (place.col / place.cols) * 100, width: 100 / place.cols };
            }), settled = settleBoxes(boxes);
            // Free part of each hour: it starts where the last block ends, so the hint never sits under a block.
            const free = Array.from({ length: hours[1] - hours[0] }, (_, i) => gridStart + i * 60).flatMap((m) => {
              let from = m;
              for (const b of [...boxes].sort((a, z) => a.start - z.start)) if (b.start <= from && b.end > from) from = b.end;
              return m + 60 - from >= 30 ? [{ from, length: m + 60 - from }] : [];
            });
            return (
              <div key={day} role="group" aria-label={longDate(day) + (isToday ? ", heute" : "")} className={"tt-day" + (isToday ? " is-today" : "") + (marked.length && day === p.startDate ? " is-marked" : "") + (ghost && ghost.mode === "move" && !accepts(ghost.block, day) ? " is-closed" : "")}>
                <div className="tt-body" ref={(el) => { cells.current[day] = el; }} style={{ top: TOP, height, backgroundSize: `100% ${60 * px}px` }}>
                  {canCreate && free.map(({ from: m, length }) => (
                    <button key={m} type="button" className="tt-free" tabIndex={-1} style={{ top: (m - gridStart) * px, height: length * px }} aria-label={`Veranstaltung am ${longDate(day)} um ${hhmm(m)} anlegen`} onClick={() => { if (!covered.current) create(day, hhmm(m)); }}>
                      <Plus size={14} aria-hidden="true" />{hhmm(m)}
                    </button>
                  ))}
                  {nowVisible && <i className={"tt-line-now" + (isToday ? " is-today" : "")} style={{ top: nowTop - TOP }} />}
                  {settled.map(({ item, top, height: h, left, width }) => {
                    const block = shown.find((b) => b.id === item.id)!, others = settled.filter((o) => o.item.id !== item.id);
                    const above = Math.min(...others.filter((o) => o.top + o.height <= top + 2).map((o) => top - o.top - o.height), 99), below = Math.min(...others.filter((o) => o.top >= top + h - 2).map((o) => o.top - top - h), 99);
                    const grip = phone ? null : movable(block), info = infoOf(block), passed = nowTop - TOP - top;
                    return (
                      <TimetableBlockView
                        key={item.id}
                        info={info}
                        box={{ top, height: h, left, width }}
                        passed={isToday && nowVisible && lead?.id === block.id ? Math.max(0, passed) : undefined}
                        marked={marked.some((id) => (block.parts ?? [block]).some((x) => x.id === id))}
                        hit={phone ? hitGrowth(h, above, below) : undefined}
                        open={opened?.id === item.id || !!block.parts?.some((x) => x.id === opened?.id)}
                        dragging={ghost?.block.id === item.id}
                        fixedLength={!!block.parts}
                        disabled={p.busy}
                        pointers={{ onPointerMove: move, onPointerUp: () => void finish(), onPointerCancel: cancelDrag }}
                        onDragStart={grip ? (ev, mode) => begin(ev, grip, mode) : undefined}
                        onOpen={(anchor) => openBlock(item.id, anchor)}
                        onResizeKey={() => { if (!suppressClick.current) change(block); }}
                      />
                    );
                  })}
                  {ghost?.date === day && (
                    <div className="tt-ghost m" style={{ ...toneStyle(moduleOf(ghost.block.moduleId)?.color), top: (timeMinutes(ghost.time) - gridStart) * px, height: ghost.minutes * px - 1 }}>
                      <b>{ghost.time}–{wallEnd(ghost.date, ghost.time, ghost.minutes).slice(11)}</b><span>{ghost.block.title}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {opened && detail && (
        <TimetableDetail
          key={(opened.from ? "part " : "") + opened.id}
          info={infoOf(detail)}
          data={data}
          sheet={phone}
          anchor={opened.anchor}
          disabled={p.busy}
          back={opened.from ? () => setOpened({ id: opened.from!, anchor: opened.anchor }) : undefined}
          onClose={close}
          actions={{
            change: (block) => leave(() => change(block)),
            editTask: (task) => leave(() => p.editTask(task)),
            openInToday: p.openInToday,
            openModule: p.openModule,
            openPart: (block) => setOpened({ id: block.id, anchor: opened.anchor, from: opened.id }),
          }}
        />
      )}
      {editing && <TimetableEditor key={editing.block?.id || "new"} data={data} busy={p.busy} write={p.write} editing={editing} close={closeEditor} />}
    </section>
  );
}
