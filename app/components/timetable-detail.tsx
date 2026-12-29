"use client";
import type { ReactNode } from "react";
import { ArrowLeft, Check, TriangleAlert, X } from "lucide-react";
import { Popover } from "radix-ui";
import { today, type Snapshot, type Task } from "@/lib/model";
import type { TimetableBlock } from "@/lib/timetable-model";
import { attendanceLabel, longDate, repeats, shortDate } from "@/lib/day-plan";
import { formatDuration } from "@/lib/format-duration";
import { toneStyle } from "@/lib/color";
import { softHyphenate } from "@/lib/hyphenate";
import { ActionMenu } from "./action-menu";
import { Fact } from "./block-row";
import { ClampText } from "./clamp-text";
import { Modal } from "./dialog";
import { isEvent, stateText, type BlockInfo } from "./timetable-block";

const minutesOf = (b: TimetableBlock) => Math.round((Date.parse(b.end + ":00Z") - Date.parse(b.start + ":00Z")) / 60000);
const span = (b: TimetableBlock) => `${b.start.slice(11, 16)} bis ${b.end.slice(11, 16)}`;
export const eventTitle = (b: TimetableBlock) => (b.title.toLowerCase().includes(b.kind.toLowerCase()) ? b.title : `${b.kind} ${b.title}`);

export type DetailActions = {
  /** Date, time and length of a learning block, or the full form of an event. */
  change: (block: TimetableBlock) => void;
  editTask: (task: Task) => void;
  openInToday: (task: Task) => void;
  openModule: (id: string) => void;
  openPart: (block: TimetableBlock) => void;
};
type Props = {
  info: BlockInfo;
  data: Snapshot;
  /** On a phone the details come up as a sheet. */
  sheet: boolean;
  anchor: HTMLElement;
  disabled: boolean;
  /** Back to the list of joined blocks, when this one was opened from there. */
  back?: () => void;
  onClose: (returnFocus: boolean) => void;
  actions: DetailActions;
};

export function TimetableDetail({ info, data, sheet, anchor, disabled, back, onClose, actions }: Props) {
  const { block, state, conflict, topics } = info, event = isEvent(block);
  const mod = data.modules.find((m) => m.id === block.moduleId);
  const task = event || block.parts ? undefined : data.tasks.find((t) => t.id === block.sourceId);
  const series = event ? data.timetableEvents?.find((e) => e.id === block.sourceId) : undefined;
  const moved = series?.exceptions.some((x) => x.originalDate === block.originalDate);
  const title = block.parts ? mod?.title ?? block.title : event ? eventTitle(block) : topics[0] ?? task?.title ?? block.title;
  const status = stateText(info), day = block.start.slice(0, 10);
  // „Heute“ shows today's blocks and everything that is still open from before.
  const inToday = !!task && (day === today() || (day < today() && task.status === "offen"));
  const body = (
    <>
      <div className="ttd-when">
        {mod && !title.includes(mod.title) && <p className="ttd-module">{mod.title}</p>}
        <p>{longDate(day)}, {span(block)}</p>
        <p className={"ttd-state" + (status ? " has-state" : "")}>
          {!event && (block.parts ? "Lernblöcke · " : "Lernblock · ")}{formatDuration(minutesOf(block))}
          {status && <>, {state === "done" && <Check size={14} strokeWidth={2.5} aria-hidden="true" />}{status.charAt(0).toLowerCase() + status.slice(1)}</>}
        </p>
      </div>
      {!!conflict.length && (
        <p className="ttd-conflict"><TriangleAlert size={18} strokeWidth={1.75} aria-hidden="true" /><span>Überschneidet sich mit {conflict.join(" und ")}</span></p>
      )}
      {block.parts ? (
        <ul className="ttd-parts">
          {block.parts.map((part) => {
            const t = data.tasks.find((x) => x.id === part.sourceId), topic = data.topics.find((x) => x.id === t?.topicId);
            return (
              <li key={part.id}>
                <button type="button" onClick={() => actions.openPart(part)}>
                  <span>{span(part)}{part.done && <><Check size={14} strokeWidth={2.5} aria-hidden="true" />bearbeitet</>}</span>
                  <b>{topic?.title ?? t?.title}</b>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <dl className="facts">
          {task && !repeats(task.title, title, mod?.title, task.goal) && <Fact label="Aufgabe"><ClampText text={task.title} lines={3} /></Fact>}
          {task?.goal && <Fact label="Ziel"><ClampText text={task.goal} lines={4} /></Fact>}
          {event && block.location && <Fact label="Ort">{block.location}</Fact>}
          {event && <Fact label="Teilnahme">{attendanceLabel[block.attendance ?? "attend"].replace(/^Teilnahme u/, "U")}</Fact>}
          {!!series?.intervalWeeks && (
            <Fact label="Serie">
              {series.intervalWeeks === 1 ? "Jede Woche" : "Alle zwei Wochen"}{series.until ? ` bis ${shortDate(series.until)}` : ""}{moved ? ", dieser Termin ist geändert" : ""}
            </Fact>
          )}
          {event && block.notes && <Fact label="Notizen"><ClampText text={block.notes} lines={4} /></Fact>}
        </dl>
      )}
      {!block.parts && (
        <div className="ttd-actions">
          {inToday && <button type="button" className="btn btn-line is-primary" onClick={() => actions.openInToday(task)}>In Heute öffnen</button>}
          <button type="button" className={"btn btn-line" + (inToday ? "" : " is-primary")} disabled={disabled} onClick={() => actions.change(block)}>{event ? "Bearbeiten" : "Verschieben"}</button>
          <ActionMenu
            label={`Weitere Aktionen für ${title}`}
            entries={[
              !!task && { label: "Bearbeiten", onSelect: () => actions.editTask(task) },
              !!mod && { label: "Modul öffnen", onSelect: () => actions.openModule(mod.id) },
            ]}
          />
        </div>
      )}
    </>
  );
  const returning: ReactNode = back && (
    <button type="button" className="link-button is-roomy" onClick={back}><ArrowLeft size={16} aria-hidden="true" />Alle Blöcke</button>
  );
  if (sheet)
    return (
      <Modal title={title} heading={softHyphenate(title)} onClose={() => onClose(true)}>
        <div className="ttd m" style={toneStyle(info.color)}>{returning}{body}</div>
      </Modal>
    );
  return (
    <Popover.Root open onOpenChange={(next) => { if (!next) onClose(false); }}>
      <Popover.Anchor virtualRef={{ current: anchor }} />
      <Popover.Portal>
        <Popover.Content
          className="ttd is-card m"
          style={toneStyle(info.color)}
          side="right"
          align="start"
          sideOffset={8}
          collisionPadding={{ top: 12, right: 16, bottom: 76, left: 16 }}
          aria-label={title}
          onEscapeKeyDown={(ev) => { ev.preventDefault(); onClose(true); }}
          onCloseAutoFocus={(ev) => ev.preventDefault()}
        >
          {returning}
          <div className="ttd-head">
            <h2>{softHyphenate(title)}</h2>
            <button type="button" className="btn btn-quiet btn-icon" aria-label="Schließen" onClick={() => onClose(true)}><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>
          </div>
          {body}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
