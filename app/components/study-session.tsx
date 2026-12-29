"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import type { Session, Snapshot } from "@/lib/model";
import { dayName, daysBetween, dayMonth } from "@/lib/day-plan";
import { formatDuration } from "@/lib/format-duration";
import { today } from "@/lib/model";
import { closingPrompt, elapsedMinutes, sessionClock, sessionDay, sessionTarget, sessionTime, suggestedMinutes, type StudySession } from "@/lib/study-session";
import { toneStyle } from "@/lib/color";
import { copyText } from "@/lib/copy-text";
import { ClampText } from "./clamp-text";
import { Field } from "./dialog";

/** Everything the views need to know about the running session. The rules live in lib/study-session.ts. */
export type StudyControl = {
  /** Any stored session, also one from an earlier day. */
  session: StudySession | null;
  earlier: boolean;
  /** New feedback on the same topic that does not name this block. */
  likely: Session | null;
  /** Feedback that just ended a session, shown once at its block. */
  receipt: { taskId: string; feedback: Session } | null;
  /** False when this device cannot remember a session. */
  start: (taskId: string) => boolean;
  finish: () => void;
  resume: () => void;
  confirm: (minutes: number | null) => void;
  discard: () => void;
  /** Opens the feedback dialog with the fixed id of the session. */
  enter: (minutes: number | null) => void;
  adopt: (feedback: Session) => void;
  ignore: (feedback: Session) => void;
  busy: boolean;
};

const learned = (f: Session) => (f.minutes ? formatDuration(f.minutes) : "Zeit unbekannt");
const quoted = (title: string) => `„${title}“`;

/** Puts the keyboard where the current step begins: into its field, otherwise on the step itself, whose name is then read out. */
export function focusStudy(root = document.querySelector<HTMLElement>(".study[data-phase]")) {
  const field = matchMedia("(hover: hover) and (pointer: fine)").matches ? root?.querySelector<HTMLInputElement>("form:not([hidden]) input") : null;
  field?.select();
  (field ?? root)?.focus({ preventScroll: true });
  root?.scrollIntoView({ block: "nearest" });
}
const stepName = { learning: "Lernsitzung", finishing: "Lernsitzung abschließen", waiting: "Lernsitzung wartet auf Rückmeldung" };

/** Replaces the actions of the open row while its session runs: learning, finishing, waiting for the Fachchat. */
export function StudyPanel({ study, session: s, blocked, again, onCopyClosing, menu, notice = false }: {
  study: StudyControl;
  session: StudySession;
  blocked: boolean;
  /** Copies the text once more. */
  again?: ReactNode;
  onCopyClosing: (minutes: number | null) => void;
  menu: ReactNode;
  /** Outside a row: what it is about already stands beside it, and the main action of the page belongs to the open row. */
  notice?: boolean;
}) {
  const likely = study.likely, step = `${s.phase} ${likely?.id ?? ""}`, main = "btn " + (notice ? "btn-line" : "btn-main");
  const root = useRef<HTMLDivElement>(null), phase = useRef(s.phase), shown = useRef(step), changed = useRef(0), form = useRef<HTMLFormElement>(null);
  const suggestion = suggestedMinutes(s);
  // The buttons change places between the steps: focus follows, and a double click does not run into the next one.
  useEffect(() => {
    changed.current = performance.now();
    if (shown.current === step) return;
    shown.current = step;
    // Feedback that arrives by itself only takes over a focus that would otherwise be lost.
    if (phase.current !== s.phase) focusStudy(root.current);
    else if (document.activeElement === document.body) root.current?.focus({ preventScroll: true });
    phase.current = s.phase;
  }, [step, s.phase]);
  const once = (run: () => void) => { if (performance.now() - changed.current > 500) run(); };
  /** Hands over the entered time, null when the field is empty. */
  const submit = (run: (minutes: number | null) => void) => once(() => {
    if (!form.current?.reportValidity()) return;
    const raw = form.current.querySelector("input")?.value ?? "";
    run(raw === "" ? null : Number(raw));
  });
  return (
    <div className="study" ref={root} tabIndex={-1} role="group" aria-label={likely ? "Neue Rückmeldung" : stepName[s.phase]} data-phase={s.phase}>
      {likely && (
        <>
          <div role="status">
            <p className="study-line">Neue Rückmeldung, vermutlich dazu</p>
            <ClampText className="study-note" lines={3} text={`${learned(likely)}${likely.nextStep ? `, nächster Schritt: ${likely.nextStep}` : ""}`} />
          </div>
          <div className="row-actions is-pair">
            <button type="button" className={main} disabled={study.busy} onClick={() => once(() => study.adopt(likely))}>Übernehmen</button>
            <button type="button" className="btn btn-line" onClick={() => once(() => study.ignore(likely))}>Nicht dazu</button>
            {menu}
          </div>
        </>
      )}
      {!likely && s.phase === "learning" && (
        <>
          {!notice && elapsedMinutes(s) === 0 && <p className="study-note">{blocked ? "Kopiere den Text unten von Hand in den Fachchat." : "Der Text ist kopiert, füge ihn im Fachchat ein."}</p>}
          <div className={"row-actions" + (notice ? " is-pair" : "")}>
            <button type="button" className={main} onClick={() => once(study.finish)}><Check size={18} aria-hidden="true" />{study.earlier ? "Abschließen" : "Fertig"}</button>
            {again}
            {menu}
          </div>
        </>
      )}
      {s.phase === "finishing" && (
        // While the feedback above is being decided, a time that was already typed stays in the field.
        <form ref={form} hidden={!!likely} onSubmit={(e) => { e.preventDefault(); submit((m) => { onCopyClosing(m); study.confirm(m); }); }}>
          <Field
            label={suggestion ? "Gelernt (Min.)" : "Wie lange hast du gelernt? (Min.)"}
            hint={suggestion ? `Gemessen von ${sessionTime(s.startedAt)} bis ${sessionTime(s.endedAt ?? new Date().toISOString())}. Leer lassen, wenn du es nicht weißt.` : "Leer lassen, wenn du es nicht weißt."}
          >
            <input className="is-short" type="number" inputMode="numeric" min={1} max={720} step={1} defaultValue={s.minutes ?? suggestion ?? ""} />
          </Field>
          <div className="row-actions is-wide">
            <button type="submit" className={main}><Copy size={18} strokeWidth={1.75} aria-hidden="true" />Abschluss für Fachchat kopieren</button>
            <button type="button" className="btn btn-line" onClick={() => submit(study.enter)}>Selbst eintragen</button>
            <button type="button" className="btn btn-quiet" onClick={() => once(study.resume)}>{study.earlier ? "Zurück" : "Weiterlernen"}</button>
          </div>
        </form>
      )}
      {!likely && s.phase === "waiting" && (
        <>
          <p className="study-line">Warte auf die Rückmeldung aus dem Fachchat</p>
          <p className="study-note">
            {blocked ? "Kopiere den Abschluss unten von Hand." : "Der Abschluss ist kopiert, füge ihn dort ein."} {s.minutes ? `Darin stehen ${formatDuration(s.minutes)}` : "Die Zeit steht als unbekannt darin."}
          </p>
          <div className={"row-actions" + (notice ? " is-pair" : "")}>
            <button type="button" className="btn btn-line" onClick={() => once(() => study.enter(s.minutes ?? null))}>Selbst eintragen</button>
            {menu}
          </div>
        </>
      )}
    </div>
  );
}

/** Two labels on one place, so the button keeps its width. */
export function Swap({ on, off }: { on: boolean; off: string }) {
  return (
    <span className="swap">
      <span className={on ? "is-off" : ""}>{off}</span>
      <span className={on ? "" : "is-off"}>Kopiert</span>
    </span>
  );
}

/** Asked at another block while a session runs. Says what happens to the measured time. */
export function StartQuestion({ study, data, onStart, onOther, onCancel }: { study: StudyControl; data: Snapshot; onStart: () => void; onOther: () => void; onCancel: () => void }) {
  const root = useRef<HTMLDivElement>(null), s = study.session!;
  const title = quoted(sessionTarget(data, s).topic?.title ?? "ein gelöschtes Thema"), n = suggestedMinutes(s);
  useEffect(() => { root.current?.focus({ preventScroll: true }); root.current?.scrollIntoView({ block: "nearest" }); }, []);
  return (
    <div className="study is-question" ref={root} tabIndex={-1} role="group" aria-label="Laufende Lernsitzung">
      <p className="study-line">{study.earlier ? `Die Sitzung zu ${title} ist noch nicht eingetragen.` : `Du lernst gerade ${title}.`}</p>
      <div className="row-actions is-stacked">
        <button type="button" className="btn btn-main" onClick={onOther}>{study.earlier ? "Erst eintragen" : "Dort abschließen"}</button>
        <button type="button" className="btn btn-line" onClick={onStart}>Hier neu starten, {n ? formatDuration(n) : "Sitzung"} verwerfen</button>
        <button type="button" className="btn btn-quiet" onClick={onCancel}>Abbrechen</button>
      </div>
    </div>
  );
}

/** What came back from the Fachchat or was entered by hand. */
export function StudyReceipt({ feedback: f, title }: { feedback: Session; title?: string }) {
  return (
    <div className="study is-receipt" role="status">
      <p className="study-line"><Check size={18} strokeWidth={2.5} aria-hidden="true" />Rückmeldung gespeichert · {learned(f)}</p>
      {title && <p className="study-note">{title}</p>}
      {f.nextStep && <p className="study-note">Nächster Schritt: {f.nextStep}</p>}
    </div>
  );
}

/** A session that has no row to live in: from an earlier day, or its block was moved, or its block or topic is gone. The steps are the same as in the row. */
export function StudyNotice({ study, data }: { study: StudyControl; data: Snapshot }) {
  const [blocked, setBlocked] = useState(false);
  const s = study.session!, { task, topic, module: mod } = sessionTarget(data, s), day = sessionDay(s), n = daysBetween(day, today());
  const own = sessionClock(s);
  const from = n < 1 ? "von heute" : n === 1 ? "von gestern" : n < 7 ? `von ${dayName(day)}` : `vom ${dayMonth(day)}`;
  const copyClosing = (minutes: number | null) => void copyText(closingPrompt(data, s, minutes)).then((ok) => setBlocked(!ok));
  const discard = <button type="button" className="btn btn-quiet" onClick={study.discard}>Verwerfen</button>;
  return (
    <section className="study-notice m" style={toneStyle(mod?.color)} aria-label="Offene Lernsitzung">
      <div>
        <p><b>{study.earlier || s.phase !== "learning" ? `Sitzung ${from}, ${sessionTime(s.startedAt)}` : own.time ? `${own.time} ${own.word}, ${own.since}` : `${own.word} ${own.since}`}</b></p>
        <p>{!topic ? "Das Thema wurde inzwischen gelöscht." : <>{topic.title}{task ? "" : ". Der Lernblock wurde inzwischen gelöscht, die Rückmeldung gehört dann nur zum Thema."}</>}</p>
      </div>
      {topic ? <StudyPanel notice study={study} session={s} blocked={blocked} onCopyClosing={copyClosing} menu={discard} /> : discard}
      {blocked && s.phase === "waiting" && (
        <div className="row-drawer">
          <p role="alert" className="row-alert">Kopieren ist gesperrt. Markiere den Text und kopiere ihn von Hand.</p>
          <pre className="raw">{closingPrompt(data, s, s.minutes ?? null)}</pre>
        </div>
      )}
    </section>
  );
}
