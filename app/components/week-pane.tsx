"use client";
import { useState } from "react";
import { CalendarClock, ChevronDown, TriangleAlert } from "lucide-react";
import { monday, offsetDate, today, type Snapshot } from "@/lib/model";
import { weekSummary } from "@/lib/study-planning";
import { conflictGroups, dueIn, longDate, shortDate, upcomingDeadlines, weekConflicts, weekdayShort } from "@/lib/day-plan";
import { formatDuration } from "@/lib/format-duration";
import type { TimetableBlock } from "@/lib/timetable-model";

const DUE_VISIBLE = 3;

type PickerProps = {
  start: string;
  selected: string;
  blocks: TimetableBlock[];
  conflictDays: Set<string>;
  due: { date: string; label: string }[];
  onDay: (date: string) => void;
};

/** One touch target per day, with the same entries as the grid, including entries that cross midnight. */
export function WeekPicker({ start, selected, blocks, conflictDays, due, onDay }: PickerProps) {
  const date = today();
  return (
    <div className="tt-picker" role="group" aria-label="Tag wählen">
      {Array.from({ length: 7 }, (_, i) => {
        const d = offsetDate(start, i), current = d === date;
        const entries = blocks.filter((b) => b.start < offsetDate(d, 1) + "T00:00" && b.end > d + "T00:00");
        const deadlines = due.filter((x) => x.date === d).map((x) => x.label), conflict = conflictDays.has(d);
        const description = [...deadlines, entries.length === 1 ? "1 Eintrag" : entries.length ? entries.length + " Einträge" : ""].filter(Boolean);
        return (
          <button type="button" className="tt-pick" key={d} onClick={() => onDay(d)}
            aria-pressed={d === selected} aria-current={current ? "date" : undefined}
            aria-label={[longDate(d), current && "heute", description.join(", ") || "nichts eingetragen", conflict && "Zeitkonflikt"].filter(Boolean).join(", ")}
          >
            {weekdayShort(d)}
            <b>{Number(d.slice(8))}</b>
            <span aria-hidden="true">
              {conflict && <TriangleAlert size={13} />}
              {!!deadlines.length && <CalendarClock size={13} />}
              {!conflict && !deadlines.length && !!entries.length && <i />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Beside the day: how full the week is, and what is due next. Everything finer is in Module and Stundenplan. */
export function WeekPane({ data, openCalendar }: { data: Snapshot; openCalendar: (date?: string, blocks?: string[]) => void }) {
  const [allDue, setAllDue] = useState(false);
  const date = today(), start = monday(date), week = weekSummary(data, start), conflicts = conflictGroups(weekConflicts(data, start));
  const due = upcomingDeadlines(data, date), dueShown = allDue ? due : due.slice(0, DUE_VISIBLE);
  const hasWeek = !!(week.planned || week.documented || week.budget !== null);
  const scale = Math.max(week.budget ?? 0, week.committed, 1), share = (n: number) => `${(n / scale) * 100}%`;
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = offsetDate(start, i);
    return { day, minutes: data.tasks.filter(t => t.date === day).reduce((sum, t) => sum + t.minutes, 0) };
  });
  const max = Math.max(1, ...days.map(d => d.minutes));
  const subjects = data.modules.map(m => ({ m, ...weekSummary(data, start, m.id) })).filter(w => w.planned || w.documented);
  const budgetLine = week.budget === null
    ? week.ambiguous ? "Wochenbudget nicht eindeutig" : `${formatDuration(week.planned)} eingeplant`
    : week.overBy ? `${formatDuration(week.overBy)} über Budget` : `${formatDuration(week.available ?? 0)} vom Budget frei`;
  if (!hasWeek && !conflicts.length && !due.length) return null;
  return (
    <aside className="pane week" aria-label="Woche und Fristen">
      {(hasWeek || !!conflicts.length) && (
        <section aria-labelledby="week-heading">
          <div className="pane-head">
            <h2 id="week-heading">Diese Woche</h2>
            <p>{shortDate(start)} – {shortDate(week.end)}</p>
          </div>
          <p className="budget-line">{budgetLine}</p>
          {week.budget !== null && week.budget > 0 && (
            <div className="budget-bar" aria-hidden="true">
              <i style={{ width: share(week.committed) }} />
            </div>
          )}
          <div className="week-days" role="group" aria-label="Geplante Lernzeit je Tag in Stunden und Minuten">
            {days.map(({ day, minutes }) => (
              <button type="button" key={day} aria-current={day === date ? "date" : undefined}
                onClick={() => openCalendar(day)} title={longDate(day) + " im Stundenplan öffnen"}
                aria-label={`${longDate(day)}, ${minutes ? formatDuration(minutes) + " geplant" : "kein Lernblock"}. Im Stundenplan öffnen`}>
                <span aria-hidden="true"><i style={{ height: `${minutes / max * 100}%` }} /></span>
                <b>{weekdayShort(day)}</b>
                {minutes ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}` : "–"}
              </button>
            ))}
          </div>
          <details className="week-times">
            <summary>Wochenzeiten <ChevronDown size={15} aria-hidden="true" /></summary>
            {week.budget !== null && <p>Budget <b>{formatDuration(week.budget)}</b></p>}
            <p>Belegt <b>{formatDuration(week.committed)}</b></p>
            <p>Noch offene Blöcke <b>{formatDuration(week.remaining)}</b></p>
            <table>
              <thead><tr><th>Fach</th><th>Geplant</th><th>Erfasst</th></tr></thead>
              <tbody>
                {subjects.map(({ m, planned, documented }) => (
                  <tr key={m.id}><th scope="row" title={m.title}>{m.code}</th><td>{formatDuration(planned)}</td><td>{documented ? formatDuration(documented) : "–"}</td></tr>
                ))}
              </tbody>
              <tfoot><tr><th scope="row">Gesamt</th><td>{formatDuration(week.planned)}</td><td>{week.documented ? formatDuration(week.documented) : "–"}</td></tr></tfoot>
            </table>
          </details>
          {!!conflicts.length && (
            <button type="button" className="pane-conflicts" onClick={() => openCalendar(conflicts[0].date, conflicts[0].ids)}>
              <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
              {conflicts.length === 1 ? "1 Zeitkonflikt ansehen" : `${conflicts.length} Zeitkonflikte ansehen`}
            </button>
          )}
        </section>
      )}
      {!!due.length && (
        <section aria-labelledby="due-heading">
          <h2 id="due-heading">Nächste Fristen</h2>
          <ul className={"due" + (allDue ? " is-all" : "")} id="due-list">
            {dueShown.map((d) => (
              <li key={d.id}>
                <span className="due-title">{d.title}</span>
                <span className="due-sub">{[data.modules.find((m) => m.id === d.moduleId)?.code, shortDate(d.date)].filter(Boolean).join(" · ")}</span>
                <b>{dueIn(d.date, date)}</b>
              </li>
            ))}
          </ul>
          {due.length > DUE_VISIBLE && (
            <button type="button" className="link-button is-roomy" aria-expanded={allDue} aria-controls="due-list" onClick={() => setAllDue(!allDue)}>
              {allDue ? "Weniger anzeigen" : `Alle ${due.length} Fristen`}
              <ChevronDown size={16} aria-hidden="true" />
            </button>
          )}
        </section>
      )}
    </aside>
  );
}
