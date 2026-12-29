"use client";
import {
  cloneElement, createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState,
  type ReactElement, type ReactNode,
} from "react";
import { Check as Tick, ChevronDown, X } from "lucide-react";
import { dayName, shortDate } from "@/lib/day-plan";
import { toneStyle } from "@/lib/color";

/**
 * Der eine Rahmen für alle Dialoge: Kopf und Knöpfe stehen fest, der Inhalt
 * scrollt, auf dem Handy kommt er als Blatt von unten. Wer etwas eingegeben
 * hat, wird vor dem Schließen gefragt.
 */
const CloseContext = createContext<() => void>(() => {});

export function Modal({
  title, heading, children, onClose, closeDisabled = false, guard = true,
}: {
  title: string;
  /** The visible title when it needs its own break points. */
  heading?: string;
  children: ReactNode;
  onClose: () => void;
  closeDisabled?: boolean;
  /** Ask before closing once something was entered. */
  guard?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null), stay = useRef<HTMLButtonElement>(null);
  const touched = useRef(false), mounted = useRef(false), last = useRef<HTMLElement | null>(null);
  const [asking, setAsking] = useState(false);
  // Layout effect: the cleanup has to close the dialog while it is still in the document, or focus is lost.
  useLayoutEffect(() => {
    const dialog = ref.current!, previous = document.activeElement as HTMLElement | null;
    mounted.current = true;
    dialog.showModal();
    // The first field, not „Schließen“. On touch screens the keyboard would cover the sheet.
    const first = matchMedia("(hover: hover) and (pointer: fine)").matches
      ? dialog.querySelector<HTMLElement>("form :is(.slots input, input:not([type=file], [type=radio]), select, textarea):not(:disabled)")
      : null;
    (first ?? dialog).focus({ preventScroll: true });
    return () => {
      mounted.current = false;
      dialog.close();
      previous?.focus();
    };
  }, []);
  useEffect(() => {
    if (asking) stay.current?.focus();
  }, [asking]);
  // Buttons are locked while something is saved, and a locked button loses the focus. Afterwards it goes to what comes next.
  const locked = useRef(closeDisabled);
  useEffect(() => {
    const over = locked.current && !closeDisabled;
    locked.current = closeDisabled;
    if (!over || (document.activeElement !== document.body && document.activeElement !== ref.current)) return;
    const free = (kind: string) => ref.current?.querySelector<HTMLElement>(`.modal-actions ${kind}:not(:disabled)`);
    (free(":is(.btn-main, .btn-danger)") ?? free(".btn"))?.focus({ preventScroll: true });
  }, [closeDisabled]);
  const resume = () => {
    setAsking(false);
    requestAnimationFrame(() => last.current?.focus());
  };
  const close = () => {
    if (closeDisabled) return;
    if (asking) return resume();
    if (!guard || !touched.current) return onClose();
    last.current = document.activeElement as HTMLElement | null;
    setAsking(true);
  };
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={"modal" + (asking ? " is-asking" : "")}
      aria-label={title}
      onInputCapture={() => { touched.current = true; }}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return; // a cancelled file picker bubbles up here
        e.preventDefault();
        close();
      }}
      // Browsers let a second Escape through; the app must not keep a dialog nobody sees.
      onClose={() => { if (mounted.current && !ref.current?.open) onClose(); }}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        if (e.target === e.currentTarget && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) close();
      }}
    >
      <div className="modal-head">
        <h2>{heading ?? title}</h2>
        <button className="btn btn-quiet btn-icon" type="button" aria-label="Schließen" disabled={closeDisabled} onClick={close}>
          <X size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      <CloseContext.Provider value={close}>{children}</CloseContext.Provider>
      {asking && (
        <div className="modal-ask" role="alertdialog" aria-label="Eingaben verwerfen?">
          <b>Eingaben verwerfen?</b>
          <button ref={stay} type="button" className="btn btn-line" onClick={resume}>Weiter bearbeiten</button>
          <button type="button" className="btn btn-danger" onClick={onClose}>Verwerfen</button>
        </div>
      )}
    </dialog>
  );
}

/** „Abbrechen“ goes through the same question as Escape and the cross. */
export function CancelButton({ children = "Abbrechen", disabled }: { children?: ReactNode; disabled?: boolean }) {
  const close = useContext(CloseContext);
  return <button type="button" className="btn btn-line" disabled={disabled} onClick={close}>{children}</button>;
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
/** What is wrong, in one short sentence next to the field. */
function complaint(el: Control) {
  const v = el.validity;
  if (v.valueMissing) return el instanceof HTMLSelectElement ? "Bitte auswählen." : "Bitte ausfüllen.";
  if (el instanceof HTMLInputElement) {
    const dated = el.type === "date", day = (raw: string) => shortDate(raw.slice(0, 10));
    if (v.rangeUnderflow) return dated ? `Frühestens am ${day(el.min)}` : `Mindestens ${el.min}.`;
    if (v.rangeOverflow) return dated ? `Spätestens am ${day(el.max)}` : `Höchstens ${el.max}.`;
    if (v.stepMismatch) return "Bitte eine ganze Zahl eingeben.";
  }
  if (v.typeMismatch && el.type === "email") return "Bitte eine vollständige E-Mail-Adresse eingeben.";
  return el.validationMessage || "Bitte prüfen.";
}
export type FieldSize = "half" | "third" | "date" | "moment";
export function Field({ label, hint, size, children }: { label: string; hint?: ReactNode; size?: FieldSize; children: ReactElement<Record<string, unknown>> }) {
  const id = useId(), [error, setError] = useState("");
  return (
    <div
      className={"field" + (size ? " is-" + size : "") + (error ? " is-bad" : "")}
      onInvalidCapture={(e) => {
        e.preventDefault(); // no browser bubble, the message stands at the field
        const el = e.target as Control;
        setError(complaint(el));
        // After a closed „Mehr“ has opened for the field.
        if (el.form?.querySelector(":is(input, select, textarea):invalid") === el) setTimeout(() => el.focus());
      }}
      // Bubbling, so it shares one render with the field's own onChange. In the capture phase React would first draw the old value back into the field and lose what was typed.
      onInput={() => { if (error) setError(""); }}
    >
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, { id, "aria-invalid": error ? true : undefined, "aria-describedby": error || hint ? id + "-note" : undefined })}
      {(error || hint) && <p id={id + "-note"} className={error ? "field-error" : "field-hint"}>{error || hint}</p>}
    </div>
  );
}

/** A few short answers side by side instead of a dropdown. */
export function Choice<T extends string | number>({ label, value, options, onChange, disabled }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; disabled?: boolean }) {
  const name = useId();
  return (
    <fieldset className="field choice" disabled={disabled}>
      <legend>{label}</legend>
      <div>
        {options.map(([v, text]) => (
          <label key={v}>
            <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
/** Free times as small blocks in the subject colour, the shape the block will have there. */
export function SlotChoice<T extends { date: string; time: string }>({ slots, value, color, onChange }: { slots: T[]; value: { date: string; time: string }; color?: string; onChange: (slot: T) => void }) {
  const name = useId();
  return (
    <fieldset className="field slots m" style={toneStyle(color)}>
      <legend>Freie Zeiten</legend>
      <div>
        {slots.map((s) => (
          <label key={s.date}>
            <input type="radio" name={name} checked={value.date === s.date && value.time === s.time} onChange={() => onChange(s)} />
            <span><small>{dayName(s.date)}</small><b>{s.time}</b><Tick size={16} strokeWidth={2.5} aria-hidden="true" /></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function Check({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <label className="field check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{hint && <small>{hint}</small>}</span>
    </label>
  );
}

/** Rare fields. Opens by itself when one of them is rejected. */
export function More({ open: initial = false, label = "Mehr", children }: { open?: boolean; label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(initial);
  return (
    <details className="more" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} onInvalidCapture={() => setOpen(true)}>
      <summary>{label}<ChevronDown size={16} aria-hidden="true" /></summary>
      <div className="fields">{children}</div>
    </details>
  );
}

/** The block or topic a dialog is about, in the same shape as everywhere else. */
export function DialogSubject({ color, code, title, line }: { color?: string; code?: string; title: string; line?: string }) {
  return (
    <div className="dialog-subject m" style={toneStyle(color)}>
      {code && <span className="code-tag" aria-hidden="true">{code}</span>}
      <p><b>{title}</b>{line && <span>{line}</span>}</p>
    </div>
  );
}
