"use client";
import { useRef, useState } from "react";
import type { Snapshot } from "@/lib/model";
import { toneStyle } from "@/lib/color";
import { isStale } from "@/lib/edit-conflict";
import { isSeriesDate } from "@/lib/timetable";
import type { TimetableBlock, TimetableEvent } from "@/lib/timetable-model";
import type { Operation } from "@/lib/validation";
import { attendanceLabel } from "@/lib/day-plan";
import { CancelButton, Check, Field, Modal, More } from "./dialog";
import { Problem } from "./problem";

export type Writer = (ops: Operation[], message?: string, revision?: number, key?: string, reason?: string, moduleScope?: string) => Promise<unknown>;
export type Editing = { block?: TimetableBlock; event?: TimetableEvent; date: string; time: string; revision: number };

const lengthOf = (b: TimetableBlock) => (Date.parse(b.end + ":00Z") - Date.parse(b.start + ":00Z")) / 60000;
/** Everything of an event that somebody else could have changed meanwhile. */
const same = (a?: TimetableEvent, b?: TimetableEvent) => JSON.stringify(a) === JSON.stringify(b);

export function TimetableEditor(p: { data: Snapshot; busy: boolean; write: Writer; editing: Editing; close: () => void }) {
  const { block, event } = p.editing;
  const [scope, setScope] = useState<"instance" | "all">("instance");
  const [value, setValue] = useState<TimetableEvent>(() =>
    event
      ? { ...event, date: p.editing.date, time: p.editing.time, minutes: block ? lengthOf(block) : event.minutes, location: block?.location ?? event.location, title: block?.title ?? event.title ?? "", notes: block?.notes ?? event.notes ?? "", attendance: block?.attendance ?? event.attendance ?? "attend", timezone: "Europe/Berlin" }
      : { title: "", notes: "", timezone: "Europe/Berlin", attendance: "attend", id: crypto.randomUUID(), moduleId: block?.moduleId || p.data.modules[0]?.id || "", kind: "Vorlesung", date: p.editing.date, time: p.editing.time, minutes: 90, location: "", intervalWeeks: 0, until: null, exceptions: [] },
  );
  const [error, setError] = useState(""), [confirmDelete, setConfirmDelete] = useState(false), [clearExceptions, setClearExceptions] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const retry = useRef<{ body: string; key: string } | null>(null);
  const set = (patch: Partial<TimetableEvent>) => setValue((v) => ({ ...v, ...patch }));
  const changeScope = (next: "instance" | "all") => {
    setScope(next);
    setConfirmDelete(false);
    const all = next === "all";
    set({
      date: all ? event!.date : p.editing.date, time: all ? event!.time : p.editing.time, minutes: all ? event!.minutes : lengthOf(block!),
      location: all ? event!.location : block!.location, title: all ? event!.title ?? "" : block!.title, notes: all ? event!.notes ?? "" : block!.notes,
      attendance: all ? event!.attendance ?? "attend" : block!.attendance,
    });
  };
  const commit = async (ops: Operation[], reason: string, latest = false) => {
    setError("");
    setBlocked(false);
    const body = JSON.stringify({ ops, reason, latest });
    if (retry.current?.body !== body) retry.current = { body, key: crypto.randomUUID() };
    try {
      await p.write(ops, "Stundenplan gespeichert.", latest ? undefined : p.editing.revision, retry.current.key, reason);
      p.close();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  /** Replaces only this occurrence of the series; all other exceptions stay as they are. */
  const instance = (cancelled: boolean): Operation[] => [{
    entity: "timetableEvents", action: "update", id: event!.id,
    data: { exceptions: [...event!.exceptions.filter((ex) => ex.originalDate !== block!.originalDate), { originalDate: block!.originalDate, date: value.date, time: value.time, minutes: value.minutes, location: value.location, title: value.title, notes: value.notes, attendance: value.attendance, cancelled }] },
  }];
  const single = !!event?.intervalWeeks && scope === "instance";
  const save = async (latest = false) => {
    if (single) return commit(instance(false), "Einzeltermin der Veranstaltung geändert", latest);
    const next = { ...value, until: value.intervalWeeks ? value.until : null, exceptions: clearExceptions ? [] : value.exceptions };
    if (next.exceptions.some((ex) => !next.intervalWeeks || !isSeriesDate(next, ex.originalDate))) {
      setBlocked(true);
      setError("Die Serienänderung passt nicht zu vorhandenen Ausnahmen. Setze die Ausnahmen zurück oder ändere nur diesen Termin.");
      return;
    }
    return commit([{ entity: "timetableEvents", action: event ? "update" : "create", id: next.id, data: next }], event ? "Veranstaltung geändert" : "Veranstaltung angelegt", latest);
  };
  // Saving again on a newer state is only safe while this event itself is still the one that was opened.
  const stale = isStale(error), untouched = !event || same(event, p.data.timetableEvents?.find((e) => e.id === event.id)), again = stale && untouched, closed = stale && !untouched;
  const remove = () => {
    if (!confirmDelete) { setConfirmDelete(true); return; }
    if (single) void commit(instance(true), "Einzeltermin fällt aus", again);
    else if (event) void commit([{ entity: "timetableEvents", action: "delete", id: event.id }], "Veranstaltung entfernt", again);
  };
  const attendance = (
    <Field label="Teilnahme" hint="Nur „Besuch vorgesehen“ hält die Zeit von Lernblöcken frei.">
      <select value={value.attendance ?? "attend"} disabled={p.busy} onChange={(e) => set({ attendance: e.target.value as TimetableEvent["attendance"] })}>
        {Object.entries(attendanceLabel).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </Field>
  );
  const attendanceFirst = !!event && (block?.attendance ?? event.attendance ?? "attend") !== "attend";
  return (
    <Modal title={event ? "Veranstaltung bearbeiten" : "Veranstaltung anlegen"} onClose={p.close} closeDisabled={p.busy}>
      <form className="tt-editor m" style={toneStyle(p.data.modules.find((m) => m.id === value.moduleId)?.color)} onSubmit={(e) => { e.preventDefault(); void save(again); }}>
        <div className="fields">
          {!!event?.intervalWeeks && (
            <Field label="Änderung gilt für">
              <select value={scope} onChange={(e) => changeScope(e.target.value as "instance" | "all")} disabled={p.busy}>
                <option value="instance">Nur diesen Termin</option>
                <option value="all">Die gesamte Serie</option>
              </select>
            </Field>
          )}
          <Field label="Modul">
            <select required value={value.moduleId} disabled={p.busy || single} onChange={(e) => set({ moduleId: e.target.value })}>
              {p.data.modules.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
          </Field>
          <Field label="Datum" size="date"><input required type="date" value={value.date} disabled={p.busy} onChange={(e) => set({ date: e.target.value })} /></Field>
          <Field label="Beginn" size="third"><input required type="time" value={value.time} disabled={p.busy} onChange={(e) => set({ time: e.target.value })} /></Field>
          <Field label="Dauer (Min.)" size="third"><input required type="number" inputMode="numeric" min={1} max={720} value={value.minutes || ""} disabled={p.busy} onChange={(e) => set({ minutes: Number(e.target.value) })} /></Field>
          <Field label="Art" size="half">
            <select value={value.kind} disabled={p.busy || single} onChange={(e) => set({ kind: e.target.value as TimetableEvent["kind"] })}>
              <option>Vorlesung</option>
              <option>Übung</option>
            </select>
          </Field>
          <Field label="Ort" size="half"><input maxLength={200} value={value.location} disabled={p.busy} onChange={(e) => set({ location: e.target.value })} /></Field>
          {attendanceFirst && attendance}
        </div>
        <More key={blocked ? "blocked" : "free"} open={blocked || (!!event && (!!event.title || !!value.notes))}>
          {!attendanceFirst && attendance}
          {!single && (
            <Field label="Wiederholung" size="half">
              <select value={value.intervalWeeks} disabled={p.busy} onChange={(e) => set({ intervalWeeks: Number(e.target.value) as 0 | 1 | 2 })}>
                <option value={0}>Einmalig</option>
                <option value={1}>Jede Woche</option>
                <option value={2}>Alle zwei Wochen</option>
              </select>
            </Field>
          )}
          {!single && value.intervalWeeks > 0 && <Field label="Letzter Termin am" size="half"><input required type="date" min={value.date} value={value.until || ""} disabled={p.busy} onChange={(e) => set({ until: e.target.value })} /></Field>}
          <Field label="Titel" hint="Leer lassen, dann steht dort der Modulname."><input maxLength={300} value={value.title ?? ""} disabled={p.busy} onChange={(e) => set({ title: e.target.value })} /></Field>
          <Field label="Notizen"><textarea maxLength={5000} rows={2} value={value.notes ?? ""} disabled={p.busy} onChange={(e) => set({ notes: e.target.value })} /></Field>
          {scope === "all" && !!event?.exceptions.length && (
            <Check label={`${event.exceptions.length === 1 ? "1 Ausnahme" : `${event.exceptions.length} Ausnahmen`} zurücksetzen`} hint="Ausfälle und Verschiebungen einzelner Termine gehen dabei verloren." checked={clearExceptions} disabled={p.busy} onChange={setClearExceptions} />
          )}
        </More>
        {error && (
          <Problem text={error}>
            {!stale ? error
              : untouched ? `Der Stand hat sich inzwischen geändert, diese Veranstaltung ist davon nicht betroffen. ${confirmDelete ? "Bestätige" : "Speichere"} einfach noch einmal.`
                : "Diese Veranstaltung wurde inzwischen geändert. Schließe den Dialog und öffne sie noch einmal, damit nichts überschrieben wird."}
          </Problem>
        )}
        {confirmDelete && (
          <p className="dialog-confirm" role="alert">
            {single ? "Dieser Termin fällt aus. Die Serie bleibt erhalten." : event?.intervalWeeks ? "Die ganze Serie samt Ausnahmen wird entfernt." : "Die Veranstaltung wird entfernt."}
          </p>
        )}
        <div className="modal-actions">
          {confirmDelete ? (
            <>
              <button type="button" className="btn btn-line" disabled={p.busy} onClick={() => setConfirmDelete(false)}>Behalten</button>
              <button type="button" className="btn btn-danger" disabled={p.busy || closed} onClick={remove}>{p.busy ? "Speichert …" : single ? "Ausfall bestätigen" : "Endgültig entfernen"}</button>
            </>
          ) : (
            <>
              {event && <button type="button" className="btn btn-quiet is-remove" disabled={p.busy} onClick={remove}>{single ? "Termin fällt aus" : "Entfernen"}</button>}
              <CancelButton disabled={p.busy} />
              <button type="submit" className="btn btn-main" disabled={p.busy || closed}>{p.busy ? "Speichert …" : "Speichern"}</button>
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}
