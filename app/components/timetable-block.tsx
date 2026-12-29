"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { BookOpen, Check, CircleHelp, Clock3, ClockAlert, GraduationCap, Info, TriangleAlert } from "lucide-react";
import type { ShownBlock } from "@/lib/timetable";
import type { Phase } from "@/lib/day-plan";
import { formatDuration } from "@/lib/format-duration";
import { labelCandidates } from "@/lib/hyphenate";
import { fitBlock, wordLines, type Detail, type TextRole } from "@/lib/timetable-view";
import { toneStyle } from "@/lib/color";

export type BlockState = "planned" | "running" | "done" | "late" | "event" | "info";
export type BlockInfo = {
  block: ShownBlock;
  state: BlockState;
  phase: Phase;
  /** Topics of the learning block, empty for events. */
  topics: string[];
  color?: string;
  code: string;
  /** Names of the entries it collides with. */
  conflict: string[];
};

export const isEvent = (b: ShownBlock) => b.kind !== "Lernzeit";
/** State in one or two words, empty when the block is simply planned. */
export const stateText = ({ state, phase }: Pick<BlockInfo, "state" | "phase">) =>
  state === "done" ? "Bearbeitet" : state === "late" ? "Noch offen" : phase.state === "running" ? `Läuft, noch ${formatDuration(phase.minutes)}` : "";

/** Long names fall back to the module code, never to a single word that looks like another subject. */
export const blockNames = (title: string, code: string) => [...labelCandidates(title, code).filter((x) => x === title || (x !== code && x.includes(" "))), code];

let pen: CanvasRenderingContext2D | null = null;
const measured = new Map<string, number>();
const fonts: Record<TextRole, string> = { title: "600 15px", small: "600 13px", sub: "500 13px" };
function measure(text: string, role: TextRole) {
  const key = role + text, known = measured.get(key);
  if (known !== undefined) return known;
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen) return text.length * 8;
  pen.font = `${fonts[role]} ${getComputedStyle(document.body).fontFamily}`;
  // The canvas lacks font-variant-numeric. Use a wide digit for tabular times.
  const width = pen.measureText(text.replace(/\d/g, "0")).width + 2;
  if (document.fonts.status === "loaded") measured.set(key, width);
  return width;
}
/** Own width, plus a re-measure once the web font has arrived. */
function useWidth() {
  const ref = useRef<HTMLButtonElement>(null), [width, setWidth] = useState(0), [, setFonts] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let live = true;
    if (document.fonts.status === "loaded") return;
    document.fonts.ready.then(() => { if (live) { measured.clear(); setFonts((n) => n + 1); } });
    return () => { live = false; };
  }, []);
  return [ref, width] as const;
}

export type Pointers = {
  onPointerMove: (ev: PointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
};
export function TimetableBlockView({ info, box, passed, hit, marked, open, dragging, fixedLength, disabled, pointers, onDragStart, onOpen, onResizeKey }: {
  info: BlockInfo;
  box: { top: number; height: number; left: number; width: number };
  /** Pixels from the top down to the current minute, only while the entry is running. */
  passed?: number;
  hit?: { up: number; down: number };
  marked: boolean;
  open: boolean;
  dragging: boolean;
  /** Joined blocks move together, but only a single one has a length to change. */
  fixedLength?: boolean;
  disabled: boolean;
  pointers: Pointers;
  /** Absent when the entry cannot be dragged. */
  onDragStart?: (ev: PointerEvent<HTMLElement>, mode: "move" | "resize") => void;
  onOpen: (anchor: HTMLElement) => void;
  onResizeKey: (anchor: HTMLElement) => void;
}) {
  const { block, state, topics, code, conflict } = info;
  const [main, width] = useWidth();
  const event = isEvent(block), start = block.start.slice(11, 16), end = block.end.slice(11, 16), range = `${start}–${end}`;
  const note = block.attendance === "tentative" ? "unbestätigt" : block.attendance === "information" ? "nur Information" : "";
  const topic = topics.join(", ");
  const names = useMemo(() => blockNames(block.title, code), [block.title, code]);
  const live = info.phase.state === "running" && !block.done;
  const special = state === "late" ? "noch offen" : live ? "läuft" : "";
  const time: Detail = { key: "time", priority: -1, options: special ? [`${range}, ${special}`, `${start}, ${special}`, range, start] : [range, start] };
  const until: Detail = { key: "until", priority: special ? 0 : 2, options: special ? [`bis ${end}, ${special}`, special] : [`bis ${end}`] };
  const about: Detail[] = [
    ...(event ? [{ key: "kind", options: note ? [`${block.kind}, ${note}`, note] : [block.kind], priority: note ? 0 : 1 }] : []),
    ...(topic ? [{ key: "topic", options: [topic], priority: 1, wrap: true }] : []),
  ];
  const place: Detail[] = event && block.location ? [{ key: "place", options: [block.location], priority: 3, wrap: true }] : [];
  const pad = width < 66 ? 4 : width < 200 ? 6 : 12;
  const mark = width < 84 ? 12 : 13, gap = width < 84 ? 2 : 4;
  const room = width - 2 * pad;
  const symbol = event ? GraduationCap : state === "done" ? Check : state === "late" ? ClockAlert : live ? Clock3 : BookOpen;
  const iconFits = room >= measure(code, "small") + mark + gap;
  // In a narrow overlap let the symbol stand above the code. A partial time would mislead.
  const stacked = width > 0 && !iconFits && box.height >= 34;
  const showMark = stacked && conflict.length > 0 && room >= mark * 2 + gap;
  const layout = (extras: Detail[]) => fitBlock({
    width: room, height: box.height - (stacked ? 16 : 0), names, start, beside: [...extras, until, ...place],
    below: room >= measure(start, "sub") ? [time, ...extras, ...place] : [],
    clip: event, icons: iconFits ? mark + gap : 0, mark: !stacked && conflict.length ? mark + gap : 0,
  }, measure);
  // Optional topic text yields to the end time if the full topic cannot fit.
  const proposal = layout(about);
  const excerpt = proposal.details.find(d => d.key === "topic");
  const lines = excerpt && wordLines(excerpt.text, room, "sub", measure);
  const fit = excerpt && (!lines || lines > excerpt.lines) ? layout([]) : proposal;
  // A full kind line becomes the event header. The icon shares its measured space.
  const heading = fit.details.find(d => d.key === "kind");
  const inHeading = heading && iconFits && !fit.upright && measure(heading.text, "sub") + mark + gap <= room;
  // The symbol moves off the title when there is a separate header.
  const titleSpace = room - (fit.mark ? mark + gap : 0) - (fit.start === "beside" ? measure(start, "sub") + 6 : 0);
  const fullTitle = inHeading && fit.titleLines === 1 && measure(block.title, "small") <= titleSpace;
  const small = fullTitle ? measure(block.title, "title") > titleSpace : fit.small;
  const SymbolIcon = note && !fit.details.some((d) => d.key === "kind" && d.text.includes(note)) ? (state === "info" ? Info : CircleHelp) : symbol;
  const icon = <SymbolIcon className="tt-symbol" size={mark} strokeWidth={state === "done" ? 2.6 : 1.9} aria-hidden="true" />;
  const alert = <TriangleAlert className="tt-mark" size={mark} strokeWidth={2.25} aria-hidden="true" />;
  const spoken = [
    event ? `${block.kind} ${block.title}` : `${block.title}, Lernblock`,
    topic, `${start} bis ${end} Uhr`,
    block.attendance === "tentative" ? "Teilnahme unbestätigt" : block.attendance === "information" ? "nur Information, kein Besuch" : "",
    block.parts ? `${block.parts.length} zusammenhängende Lernblöcke` : "", stateText(info),
    conflict.length ? `überschneidet sich mit ${conflict.join(" und ")}` : "",
  ].filter(Boolean).join(", ");
  return (
    <div
      title={spoken}
      data-ids={(block.parts ?? [block]).map((b) => b.sourceId).join(" ")}
      data-task-id={!event && !block.parts ? block.sourceId : undefined}
      className={`tt-block m is-${state}` + (marked ? " is-marked" : "") + (open ? " is-open" : "") + (dragging ? " is-dragging" : "") + (onDragStart ? " can-drag" : "") + (passed !== undefined ? " is-now" : "")}
      style={{ ...toneStyle(info.color), top: box.top, height: box.height, left: `${box.left}%`, width: `${box.width}%` }}
    >
      <button
        ref={main}
        type="button"
        className={"tt-main" + (small ? " is-small" : "") + (width < 84 ? " is-narrow" : "") + (fit.upright ? " is-upright" : "")}
        style={{ "--inset": pad + "px", paddingInline: pad, paddingTop: fit.pad, ...(passed !== undefined ? { "--p": `${passed}px` } : {}), "--up": `${-(hit?.up ?? 0)}px`, "--down": `${-(hit?.down ?? 0)}px` } as CSSProperties}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={spoken}
        onPointerDown={onDragStart && ((ev) => onDragStart(ev, "move"))}
        {...pointers}
        onClick={(ev) => onOpen(ev.currentTarget)}
      >
        <span className="tt-light" aria-hidden="true"><i className="tt-flash" /></span>
        {stacked && <span className="tt-signs">{icon}{showMark && alert}</span>}
        <span className="tt-title">
          {iconFits && !fit.upright && !inHeading && icon}
          <b className={fit.titleLines > 1 ? "is-two" : undefined}>{fullTitle ? block.title : fit.title}</b>
          {fit.mark && alert}
          {fit.start === "beside" && <span className="tt-start">{start}</span>}
        </span>
        {fit.details.map((d) => (
          <span key={d.key} className={"tt-line is-" + d.key + (d.lines > 1 ? " is-many" : "")} style={d.lines > 1 ? { WebkitLineClamp: d.lines } : undefined}>
            {inHeading && d.key === "kind" && icon}{d.text}
          </span>
        ))}
      </button>
      {onDragStart && !fixedLength && (
        <button
          type="button"
          className="tt-resize"
          aria-label={`Dauer ändern: ${block.title}, ${range}`}
          disabled={disabled}
          onPointerDown={(ev) => onDragStart(ev, "resize")}
          {...pointers}
          onClick={(ev) => onResizeKey(ev.currentTarget)}
        />
      )}
    </div>
  );
}
