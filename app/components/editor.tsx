"use client";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { TriangleAlert } from "lucide-react";
import { mastered, today, offsetDate, statuses, type Module, type Session, type Snapshot, type Task, type Test, type Topic } from "@/lib/model";
import { clock, dayMonth, dayName } from "@/lib/day-plan";
import { changedFields, collisions, isStale } from "@/lib/edit-conflict";
import { modulePalette, toneStyle } from "@/lib/color";
import { topicOrder } from "@/lib/study-planning-core";
import { freeSlots, lastMovableDay, lastPlannableDay, movedQuestion, nextFree, occupied, placeText, type Place } from "@/lib/reschedule";
import { existingFeedback, validMinutes } from "@/lib/study-session";
import { formatDuration } from "@/lib/format-duration";
import { wallEnd } from "@/lib/timetable";
import { CancelButton, Check, Choice, DialogSubject, Field, Modal, More, SlotChoice } from "./dialog";
import { Problem } from "./problem";
import { TaskSourceFields, emptySource } from "./task-source";

type Entries = { modules: Module; topics: Topic; tasks: Task; tests: Test; sessions: Session };
export type EditEntity = keyof Entries;
export type Edit = {
  entity: EditEntity;
  value?: Entries[EditEntity];
  defaults?: Record<string, unknown>;
  /** Revision the entry was opened with. */
  revision?: number;
  /** Fixed id of a new entry, set when the dialog opens. */
  newId?: string;
  /** Only date, time and length of a block. */
  move?: boolean;
};
export type SaveOptions = {
  /** Save on the current state after the user has seen that it moved on. */
  latest?: boolean;
  /** Mark this block as worked through in the same step. */
  finishTask?: string;
};
// Form values of any entity; schemas[entity] validates them before saving.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Values = Record<string, any>;

const names: Record<string, string> = {
  title: "Titel", goal: "Ziel", instructions: "Anweisungen", date: "Datum", time: "Uhrzeit", minutes: "Dauer", status: "Status", kind: "Art",
  priority: "Priorität", topicId: "Thema", moduleId: "Modul", code: "Kürzel", color: "Farbe", credits: "ECTS", examDate: "Klausur", target: "Ziel",
  learningNotes: "Lernnotiz", relevance: "Klausurrelevanz", position: "Reihenfolge", plannedStart: "Zeitraum", plannedEnd: "Zeitraum", lastPracticed: "Zuletzt geübt",
};
const label = (key: string) => (key.startsWith("source") ? "Unterlage" : names[key] ?? key);
/** A value somebody else has saved, short enough for one sentence. Empty when only its name helps. */
function brief(key: string, value: unknown, data: Snapshot) {
  if (value === null || value === "") return "leer";
  if (key === "minutes") return formatDuration(Number(value));
  if (key === "topicId" || key === "moduleId") return (key === "topicId" ? data.topics : data.modules).find((x) => x.id === value)?.title ?? "";
  if (typeof value !== "string" || key.startsWith("source") || key === "color") return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return dayMonth(value);
  return key === "time" ? value : `„${value.length > 80 ? value.slice(0, 80).trimEnd() + " …" : value}“`;
}
const NEW_LENGTH = 45;
/** A new block starts in the next gap. With no gap left within 14 days, tomorrow morning stands there and the hint below says what is in the way. */
function nextSlot(data: Snapshot) {
  const free = nextFree(data, { date: today(), time: "00:00", minutes: NEW_LENGTH }, [], clock());
  return free ? { date: free.date, time: free.time } : { date: offsetDate(today(), 1), time: "10:00" };
}
const localStamp = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
function blank(entity: EditEntity, data: Snapshot): Values {
  const used = new Set(data.modules.map((m) => m.color.toLowerCase()));
  return {
    modules: { title: "", code: "", color: modulePalette.find((c) => !used.has(c)) ?? modulePalette[0], credits: 5, examDate: null, target: 60, learningNotes: "" },
    topics: { moduleId: "", title: "", status: "nicht begonnen", priority: 2, relevance: 2, lastPracticed: null, position: 0, plannedStart: null, plannedEnd: null },
    tasks: { ...emptySource, goal: "", instructions: "", topicId: "", title: "", ...nextSlot(data), minutes: NEW_LENGTH, status: "offen", kind: "Lernen", priority: 2 },
    tests: { topicId: "", date: new Date().toISOString(), score: "", independent: false, notes: "" },
    sessions: { topicId: "", taskId: null, date: today(), minutes: 0, notes: "", assistance: "unbekannt", difficulty: "", nextStep: "" },
  }[entity];
}
function heading({ entity, value, move }: Edit) {
  if (move) return "Lernblock verschieben";
  if (value) return { modules: "Modul", topics: "Thema", tasks: "Lernblock", tests: "Selbsttest", sessions: "Rückmeldung" }[entity] + " bearbeiten";
  return { modules: "Modul anlegen", topics: "Thema anlegen", tasks: "Lernblock planen", tests: "Selbsttest eintragen", sessions: "Rückmeldung eintragen" }[entity];
}

function TopicSelect({ data, value, onChange, ...rest }: { data: Snapshot; value: string; onChange: (id: string) => void }) {
  return (
    <select {...rest} required value={value} onChange={(e) => onChange(e.target.value)}>
      {!value && <option value="" disabled>Thema wählen</option>}
      {data.modules.map((m) => {
        const topics = data.topics.filter((t) => t.moduleId === m.id).sort(topicOrder);
        return topics.length ? <optgroup key={m.id} label={m.title}>{topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup> : null;
      })}
    </select>
  );
}
/** Swatches that work as a subject colour; the picker stays for any other one. */
function ColorField({ value, code, onChange }: { value: string; code: string; onChange: (color: string) => void }) {
  const own = !modulePalette.includes(value.toLowerCase());
  return (
    <fieldset className="field swatches">
      <legend>Farbe</legend>
      <div>
        <span className="swatch-field m" style={toneStyle(value)} aria-hidden="true">{code || "Abc"}</span>
        {modulePalette.map((c, i) => (
          <label key={c} className="swatch m" style={toneStyle(c)}>
            <input type="radio" name="module-color" checked={value.toLowerCase() === c} onChange={() => onChange(c)} />
            <span className="visually-hidden">Farbe {i + 1}</span>
          </label>
        ))}
        <label className={"swatch-own" + (own ? " is-chosen" : "")}>
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
          <span>Eigene</span>
        </label>
      </div>
    </fieldset>
  );
}

export function Editor({ edit, data, onClose, onSave, busy }: {
  edit: Edit;
  data: Snapshot;
  onClose: () => void;
  onSave: (value: Values, reason: string, options?: SaveOptions) => Promise<void>;
  busy: boolean;
}) {
  const { entity: e, value: opened, move } = edit;
  const [initial] = useState<Values>(() => {
    const start = { ...blank(e, data), ...edit.defaults, ...opened } as Values;
    if (e === "tests") start.date = localStamp(start.date);
    if (e === "sessions") start.minutes = start.minutes || ""; // 0 means unknown, so the field stays empty
    if (e === "topics") start.position = start.position || "";
    return start;
  });
  const [v, setV] = useState(initial), [error, setError] = useState(""), [reason, setReason] = useState(""), [finished, setFinished] = useState(false), [doubled, setDoubled] = useState<string | null>(null);
  const set = (patch: Values) => setV((old) => ({ ...old, ...patch }));
  const text = (k: string) => ({ value: v[k] ?? "", onChange: (ev: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [k]: ev.target.value }) });
  /** One line of meaning that may still need two lines on screen. */
  const line = (k: string) => ({ ...text(k), rows: 1, className: "is-line", onChange: (ev: ChangeEvent<HTMLTextAreaElement>) => set({ [k]: ev.target.value.replace(/\s*\n\s*/g, " ") }) });
  const day = (k: string) => ({ type: "date", value: String(v[k] ?? "").slice(0, 10), onChange: (ev: ChangeEvent<HTMLInputElement>) => set({ [k]: ev.target.value || null }) });
  const number = (k: string, min: number, max: number) => ({ type: "number", inputMode: "numeric" as const, min, max, value: v[k] ?? "", onChange: (ev: ChangeEvent<HTMLInputElement>) => set({ [k]: ev.target.value === "" ? "" : Number(ev.target.value) }) });

  const topic = data.topics.find((t) => t.id === v.topicId), subject = data.modules.find((m) => m.id === (topic?.moduleId ?? v.moduleId));
  const block = data.tasks.find((t) => t.id === (e === "tasks" ? opened?.id : v.taskId));
  const changes = changedFields(initial, v);
  const timeChanged = e === "tasks" && !!opened && ["date", "time", "minutes"].some((k) => k in changes), needsReason = !move && !!opened && (timeChanged || e === "topics");
  // New blocks stay close, existing ones go as far as the server lets them.
  const horizon = opened ? lastMovableDay() : lastPlannableDay(), saved = opened as Values | undefined;

  // The dialog keeps the state it was opened with. If the server has moved on meanwhile, it says so, and the main button saves on the new state.
  const stale = isStale(error), current = opened && (data[e] as Values[]).find((row) => row.id === opened.id), gone = !!opened && !current;
  // Free times follow the current data, so they are right again after somebody else took one.
  const length = Number(v.minutes), place = { date: String(v.date ?? ""), time: String(v.time ?? ""), minutes: length };
  // What somebody else has saved here meanwhile, in words.
  const clash = stale && saved && current ? new Map(collisions(saved, current, changes).map((k) => [label(k), brief(k, current[k], data)])) : null;
  const moved = clash && move ? movedQuestion(saved as Place & Values, current as Place & Values, place) : "";
  // A new block has no usual time yet; its suggestions follow the one it was opened with.
  const planning = e === "tasks" && (move || !opened), own = saved ? [saved.id] : [], usual = (saved ?? { id: "", date: "", time: initial.time }) as Task;
  const slots = planning && validMinutes(length) ? freeSlots(data, { ...usual, minutes: length }, clock()) : [];
  // Same rule as the server: a new place has to be free, a block that keeps its place may overlap as before.
  const taken = e === "tasks" && (!opened || timeChanged) && place.date >= today() && place.date <= horizon && place.time && validMinutes(length) ? occupied(data, place, own) : [];
  const instead = taken.length ? nextFree(data, place, own, clock(), today(), horizon) : null;
  // Feedback for this block may already exist, perhaps written by the Fachchat while this dialog was open.
  const prior = e === "sessions" && !opened ? existingFeedback(data, v.taskId, edit.newId) : null, asksTwice = !!prior && doubled === prior.id;
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (error || asksTwice) form.current?.querySelector(":scope > :is(.section-alert, .dialog-confirm)")?.scrollIntoView({ block: "nearest" });
  }, [error, asksTwice]);
  const save = async (latest = false) => {
    if (taken.length) return;
    if (opened && !Object.keys(changes).length) return onClose();
    setError("");
    if (prior && !asksTwice) return setDoubled(prior.id);
    // Whoever confirms the move again means exactly the place in the dialog, not a mix with the new one.
    const value: Values = !opened ? { ...v } : latest && move ? { ...place } : { ...changes };
    if (value.date && e === "tests") value.date = new Date(value.date).toISOString();
    for (const k of ["minutes", "position"]) if (value[k] === "") value[k] = 0;
    try {
      await onSave(value, reason.trim() || (move ? "Lernblock verschoben" : opened ? "Angaben geändert" : "Von Hand ergänzt"), { latest, finishTask: finished && block ? block.id : undefined });
    } catch (err) {
      setError((err as Error).message);
    }
  };
  if (e === "tasks" && !opened && !data.topics.length)
    return (
      <Modal title={heading(edit)} onClose={onClose}>
        <div className="modal-body"><p>Ein Lernblock gehört immer zu einem Thema, und noch gibt es keins. Lege zuerst unter „Module“ ein Thema an.</p></div>
        <div className="modal-actions"><CancelButton>Schließen</CancelButton></div>
      </Modal>
    );
  const when = (
    <>
      <Field label="Datum" size="date"><input required {...day("date")} max={e === "tasks" ? (saved && saved.date > horizon ? saved.date : horizon) : undefined} /></Field>
      <Field label="Uhrzeit" size="third"><input required type="time" {...text("time")} /></Field>
      <Field label="Dauer (Min.)" size="third"><input required {...number("minutes", 1, 720)} /></Field>
      {!!taken.length && (
        <div className="field-taken">
          <TriangleAlert size={16} aria-hidden="true" />
          <p id="taken" role="status">Belegt: {taken.map((b) => `${b.title}, ${b.start.slice(11)} bis ${b.end.slice(11)}`).join(" und ")}.</p>
          {instead && <button type="button" className="link-button" onClick={() => { set({ date: instead.date, time: instead.time }); setTimeout(() => form.current?.querySelector<HTMLElement>("[type=submit]")?.focus()); }}>Nächste freie Zeit: {placeText(instead)}</button>}
        </div>
      )}
    </>
  );
  const free = !!slots.length && <SlotChoice slots={slots} value={place} color={subject?.color} onChange={(s) => set({ date: s.date, time: s.time })} />;
  return (
    <Modal title={heading(edit)} onClose={onClose} closeDisabled={busy}>
      <form ref={form} onSubmit={(ev) => { ev.preventDefault(); void save(stale); }}>
        {(move || e === "sessions" || (e === "tests" && !!edit.defaults?.topicId)) && topic && (
          <DialogSubject color={subject?.color} code={subject?.code} title={topic.title} line={block ? `${dayName(block.date)}, ${block.time} bis ${wallEnd(block.date, block.time, block.minutes).slice(11)}` : subject?.title} />
        )}
        <div className="fields">
          {move && free}
          {move && when}
          {e === "tasks" && !move && (
            <>
              <Field label="Thema">
                <TopicSelect data={data} value={v.topicId} onChange={(id) => set({ ...(data.topics.find((t) => t.id === id)?.moduleId !== topic?.moduleId ? emptySource : {}), topicId: id })} />
              </Field>
              <Field label="Aufgabe"><textarea required maxLength={300} {...line("title")} /></Field>
              <Field label="Ziel" hint="Woran merkst du, dass der Block fertig ist?"><textarea maxLength={300} {...text("goal")} rows={2} /></Field>
              {free}
              {when}
            </>
          )}
          {e === "sessions" && (
            <>
              <Field label="Gelernte Zeit (Min.)" hint="Leer lassen, wenn du es nicht weißt."><input className="is-short" {...number("minutes", 0, 720)} /></Field>
              <Choice label="Wie ging es?" value={v.assistance} options={[["selbstständig", "Selbstständig"], ["mit Hilfe", "Mit Hilfe"], ["unbekannt", "Keine Angabe"]] as const} onChange={(assistance) => set({ assistance })} />
              <Field label="Was war schwierig?"><textarea maxLength={1000} {...text("difficulty")} rows={2} /></Field>
              <Field label="Nächster Schritt"><textarea maxLength={1000} {...text("nextStep")} rows={2} /></Field>
              {block?.status === "offen" && <Check label="Block ist fertig" hint="Er gilt dann als bearbeitet, nicht als beherrscht." checked={finished} onChange={setFinished} />}
            </>
          )}
          {e === "tests" && (
            <>
              {!edit.defaults?.topicId && <Field label="Thema"><TopicSelect data={data} value={v.topicId} onChange={(topicId) => set({ topicId })} /></Field>}
              <Field label="Ergebnis (%)" size="third"><input required {...number("score", 0, 100)} /></Field>
              <Field label="Wann" size="moment"><input required type="datetime-local" {...text("date")} /></Field>
              <Check label="Ohne Hilfe gelöst" hint="Auch ohne Formelsammlung, Lösung oder Hinweis." checked={v.independent} onChange={(independent) => set({ independent })} />
              <Field label="Notizen"><textarea maxLength={5000} {...text("notes")} rows={2} /></Field>
            </>
          )}
          {e === "modules" && (
            <>
              <Field label="Name"><textarea required maxLength={300} {...line("title")} /></Field>
              <Field label="Kürzel" size="third"><input required maxLength={6} autoCapitalize="characters" {...text("code")} /></Field>
              <Field label="ECTS" size="third"><input required {...number("credits", 1, 30)} /></Field>
              <Field label="Klausur" size="date"><input {...day("examDate")} /></Field>
              <ColorField value={v.color} code={v.code} onChange={(color) => set({ color })} />
              <Field label="Ziel (%)" hint="Anteil der Themen, die bis zur Klausur selbstständig bestätigt sein sollen."><input required className="is-short" {...number("target", 0, 100)} /></Field>
              <Field label="Lernnotiz" hint="Regeln und Beobachtungen, die auch dein Fachchat lesen kann."><textarea maxLength={5000} {...text("learningNotes")} rows={3} /></Field>
            </>
          )}
          {e === "topics" && (
            <>
              <Field label="Thema"><textarea required maxLength={300} {...line("title")} /></Field>
              <Field label="Modul">
                <select required value={v.moduleId} onChange={(ev) => set({ moduleId: ev.target.value })}>
                  {!v.moduleId && <option value="" disabled>Modul wählen</option>}
                  {data.modules.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
                </select>
              </Field>
              <Field label="Status" hint={v.status === "sicher" && !(opened && mastered(data, { ...(opened as Topic), status: "sicher" })) ? "Als bestätigt zählt das Thema erst mit einem Selbsttest ab 80 % ohne Hilfe." : undefined}>
                <select value={v.status} onChange={(ev) => set({ status: ev.target.value })}>
                  {statuses.map((s) => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
                </select>
              </Field>
            </>
          )}
        </div>
        {e === "tasks" && !move && (
          <More open={!!saved && !!(saved.instructions || saved.sourceMaterialId || saved.status === "erledigt")}>
            <TaskSourceFields moduleId={topic?.moduleId} value={v} onChange={set} />
            <Field label="Anweisungen"><textarea maxLength={5000} {...text("instructions")} rows={3} /></Field>
            <Choice label="Art" value={v.kind} options={[["Lernen", "Lernen"], ["Wiederholung", "Wiederholung"], ["Selbsttest", "Selbsttest"]] as const} onChange={(kind) => set({ kind })} />
            <Choice label="Priorität" value={v.priority} options={[[1, "Niedrig"], [2, "Mittel"], [3, "Hoch"]] as const} onChange={(priority) => set({ priority })} />
            <Choice label="Status" value={v.status} options={[["offen", "Offen"], ["erledigt", "Bearbeitet"]] as const} onChange={(status) => set({ status })} />
          </More>
        )}
        {e === "sessions" && (
          <More>
            <Field label="Notizen"><textarea maxLength={5000} {...text("notes")} rows={3} /></Field>
            <Field label="Datum" size="half"><input required {...day("date")} max={today()} /></Field>
            <Field label="Thema"><TopicSelect data={data} value={v.topicId} onChange={(topicId) => { set({ topicId, taskId: null }); setFinished(false); }} /></Field>
            <Field label="Lernblock">
              <select value={v.taskId ?? ""} onChange={(ev) => { set({ taskId: ev.target.value || null }); setFinished(false); }}>
                <option value="">Kein Lernblock</option>
                {data.tasks.filter((t) => t.topicId === v.topicId).map((t) => <option key={t.id} value={t.id}>{dayName(t.date)}, {t.time}: {t.title}</option>)}
              </select>
            </Field>
          </More>
        )}
        {e === "topics" && (
          <More>
            <Choice label="Priorität" value={v.priority} options={[[1, "Niedrig"], [2, "Mittel"], [3, "Hoch"]] as const} onChange={(priority) => set({ priority })} />
            <Choice label="Klausurrelevanz" value={v.relevance} options={[[1, "Gering"], [2, "Mittel"], [3, "Hoch"]] as const} onChange={(relevance) => set({ relevance })} />
            <Field label="Geplant ab" size="half"><input {...day("plannedStart")} /></Field>
            <Field label="Geplant bis" size="half"><input {...day("plannedEnd")} min={v.plannedStart ?? undefined} /></Field>
            <Field label="Platz in der Reihenfolge" size="half" hint="Leer: ohne feste Reihenfolge."><input {...number("position", 0, 10000)} /></Field>
            <Field label="Zuletzt geübt" size="half"><input {...day("lastPracticed")} /></Field>
          </More>
        )}
        {needsReason && (
          <div className="fields is-after">
            <Field label="Grund für die Änderung" hint="Steht später im Verlauf."><input required maxLength={300} value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="z. B. Übung braucht mehr Zeit" /></Field>
          </div>
        )}
        {e === "tasks" && <p className="form-hint">{opened ? "Verschieben geht bis zu sechs Wochen im Voraus. Thema, Quelle und Ergebnisse bleiben erhalten, das Wochenbudget ändert sich nicht." : "Planen geht für die nächsten 14 Tage."}</p>}
        {e === "tests" && <p className="form-hint">Ab 80 % ohne Hilfe ist es ein Nachweis. Den Themenstatus setzt du danach selbst auf „Sicher“.</p>}
        {e === "sessions" && <p className="form-hint">Eine Rückmeldung hält fest, was war. Ein Nachweis ist erst der Selbsttest.</p>}
        {asksTwice && prior && !error && (
          <p className="dialog-confirm" role="alert">Es gibt schon eine Rückmeldung {prior.minutes ? `mit ${formatDuration(prior.minutes)}` : "ohne Zeitangabe."} Zusätzlich speichern?</p>
        )}
        {/* An occupied time is said once, at the field, no matter whether this page or the server noticed it first. */}
        {error && !taken.length && (
          <Problem text={error}>
            {!stale ? error
              : gone ? "Der Eintrag wurde inzwischen gelöscht. Kopiere dir, was du noch brauchst."
                : moved || (clash?.size
                  ? `Inzwischen steht hier etwas anderes: ${[...clash].map(([name, now]) => (now ? `${name} ${now}` : name)).join(", ")}. Trotzdem deine Angaben speichern?`
                  : `Der Stand hat sich inzwischen geändert, deine Angaben sind davon nicht betroffen. ${move ? "Verschiebe" : "Speichere"} einfach noch einmal.`)}
          </Problem>
        )}
        <div className="modal-actions">
          <CancelButton disabled={busy} />
          <button type="submit" className="btn btn-main" disabled={busy || (stale && gone) || !!taken.length || (move && !Object.keys(changes).length)} aria-describedby={taken.length ? "taken" : undefined}>{busy ? "Speichert …" : move ? "Verschieben" : asksTwice ? "Zusätzlich speichern" : "Speichern"}</button>
        </div>
      </form>
    </Modal>
  );
}
