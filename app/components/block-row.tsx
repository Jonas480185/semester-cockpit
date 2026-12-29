"use client";
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Check, ChevronDown, Clock3, Flag, Timer, TriangleAlert } from "lucide-react";
import { toneStyle } from "@/lib/color";
import type { StudyPhase } from "@/lib/study-session";
import { lightUp, mark, settle, transferLight } from "./study-motion";

/**
 * Ein Eintrag des Tages. Geschlossen ist er eine kurze Zeile: Zeit, Thema, Fach,
 * Dauer. Offen ist er die eine Karte der Seite mit allem, was man zum Lernen braucht.
 */
export type FieldInfo = {
  state: "planned" | "running" | "done" | "late" | "event" | "past";
  time: string;
  /** Weekday or date in front of the time when the block is not today. */
  day?: string;
  duration: string;
  code?: string;
  priority?: boolean;
  /** Top right in the open card: "noch 40 Min.", the running session, "in 1 Std. 10 Min.". */
  note?: string;
  progress?: number;
  session?: StudyPhase;
  receipt?: string;
  next?: boolean;
};

export function BlockRow({
  id,
  color,
  field,
  spoken,
  title,
  module,
  detail,
  meta,
  conflict,
  open,
  onOpen,
  side,
  result,
  children,
}: {
  id: string;
  color?: string;
  field: FieldInfo;
  /** Time, subject and state in words for screen readers; time and note are only shown. */
  spoken: string;
  title: string;
  module?: string;
  /** Follows the subject name in the open card. */
  detail?: string;
  /** Right end of the closed row: duration or state, never both without need. */
  meta?: string;
  conflict?: string;
  open: boolean;
  onOpen: () => void;
  /** One action that stays reachable while the row is closed. */
  side?: ReactNode;
  result?: ReactNode;
  children: ReactNode;
}) {
  const panel = useId();
  const root = useRef<HTMLElement>(null), origin = useRef<DOMRect | null>(null);
  const previous = useRef(field);
  useEffect(() => {
    const before = previous.current, row = root.current;
    previous.current = field;
    if (!row) return;
    if (field.session === "finishing" && before.session === "learning") {
      settle(row.querySelector(".study form"));
      mark(row.querySelector(".row-note svg"));
    }
    const arrived = field.receipt && field.receipt !== before.receipt;
    const checked = field.state === "done" && before.state !== "done";
    if (arrived) settle(row.querySelector(".study.is-receipt"));
    if (checked) mark(row.querySelector(".row-note svg, .row-meta svg"));
    if (open && (arrived || checked)) lightUp(row);
  }, [field, open]);
  useLayoutEffect(() => {
    if (!open || !root.current || !origin.current) return;
    transferLight(root.current, origin.current);
    origin.current = null;
    settle(root.current.querySelector(".row-pad"));
    // After the height settles, so the freshly opened row is not left half outside the window.
    const timer = setTimeout(() => root.current?.scrollIntoView({ block: "nearest" }), 260);
    return () => clearTimeout(timer);
  }, [open]);
  return (
    <article
      ref={root}
      id={"block-" + id}
      className={"row m is-" + field.state + (open ? " is-open" : field.next ? " is-next" : "") + (side ? " has-side" : "")}
      style={toneStyle(color)}
    >
      {open && (
        <div className="row-light" aria-hidden="true">
          {field.progress !== undefined && <i className="row-elapsed" style={{ transform: `scaleX(${field.progress})` }} />}
          <div
            className="light-source"
            style={{ transform: `translateX(${100 * (field.progress ?? 0.18)}%)` }}
          >
            <i className="light-flash" />
          </div>
        </div>
      )}
      <h3 className="row-heading">
        <button
          type="button"
          className="row-head"
          aria-expanded={open}
          aria-controls={panel}
          aria-disabled={open || undefined}
          onClick={(event) => {
            if (open) return;
            const day = event.currentTarget.closest(".day");
            const from = day?.querySelector(".row.is-open .light-source") ?? day?.querySelector(".day-finish .ribbon-check");
            origin.current = (from ?? event.currentTarget).getBoundingClientRect();
            onOpen();
          }}
        >
          <span className="visually-hidden">{spoken}: </span>
          <span className="row-time" aria-hidden="true">
            {field.day && <span>{field.day}</span>}
            <b>{field.time}</b>
            <span>{field.duration}</span>
          </span>
          {(open ? field.note : meta) && (
            <span className={open ? "row-note" : "row-meta"} aria-hidden="true">
              {field.session ? <Timer size={16} /> : field.state === "done" ? <Check size={16} /> : field.progress !== undefined ? <Clock3 size={16} /> : null}
              {open ? field.note : meta}
            </span>
          )}
          <span className={"row-topic" + (title.length > 70 ? " is-long" : "")}>{title}</span>
          {(module || (open && detail)) && (
            <span className="row-sub">
              {module && (field.code ? (
                <em className="row-badge"><b>{field.code}</b><span>{module}</span></em>
              ) : <em>{module}</em>)}
              {open && (field.session || field.state === "running") && (
                <span className="row-status">{field.session ? "Lernsitzung" : "Läuft jetzt"}</span>
              )}
              {open && field.priority && <span className="row-priority"><Flag size={13} aria-hidden="true" />Hohe Priorität</span>}
              {open && detail && <span>{detail}</span>}
            </span>
          )}
          {conflict && (
            <span className="row-conflict">
              <TriangleAlert size={15} aria-hidden="true" />
              {conflict}
            </span>
          )}
          {!open && <ChevronDown className="row-chevron" size={16} aria-hidden="true" />}
        </button>
      </h3>
      {side && !open && <div className="row-side">{side}</div>}
      {result}
      <div className="row-work" id={panel} inert={!open}>
        <div>
          <div className="row-pad">{children}</div>
        </div>
      </div>
    </article>
  );
}

/** Label and value line inside an open row. Without content there is no line. */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
