"use client";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, ChevronDown, Circle, CircleCheck, CircleDot, FileText } from "lucide-react";
import { today, type Module, type Snapshot } from "@/lib/model";
import type { Material } from "@/lib/material-model";
import { latestTopicFeedback, topicSources } from "@/lib/study-planning";
import { berlinDay, shortDate } from "@/lib/day-plan";
import { blockWhen, type TopicLine } from "@/lib/module-view";
import { formatDuration } from "@/lib/format-duration";
import { materialHref, sourcePlace } from "@/lib/material-link";
import { Fact } from "./block-row";
import { ClampText } from "./clamp-text";
import { mark, settle } from "./study-motion";
import type { ModuleActions } from "./module-home";

type Shared = Pick<ModuleActions, "openTask" | "form"> & { data: Snapshot; subject: Module; materials: Material[]; now: string };

/** Everything known about one topic; what is unknown is left out or called unknown. */
function TopicDetails({ line: { topic: t, next, test, hint }, data, subject, materials, now, openTask, form }: Shared & { line: TopicLine }) {
  const last = latestTopicFeedback(data, t.id), sources = topicSources(data, t.id),
    gaps = data.gaps.filter((g) => g.topicId === t.id && g.status === "offen"),
    more = data.tasks.filter((x) => x.topicId === t.id && x.status === "offen").length - 1,
    exam = subject.examDate, late = !!exam && ((!!t.plannedStart && t.plannedStart > exam) || (!!t.plannedEnd && t.plannedEnd > exam));
  const nothing = !next && !last && !test && !sources.length && !gaps.length && !t.plannedStart;
  return (
    <>
      {hint && <p className="topic-hint">{hint}</p>}
      {nothing && <p className="topic-hint">Zu diesem Thema ist noch nichts eingetragen.</p>}
      <dl className="facts">
        {next && (
          <Fact label="Als Nächstes">
            <button type="button" className="block-link" onClick={() => openTask(next)}>
              <span><b>{blockWhen(next, now)}</b> · {next.title}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
            {more > 0 && <p className="fact-note">{more === 1 ? "Dazu 1 weiterer offener Block" : `Dazu ${more} weitere offene Blöcke`}</p>}
          </Fact>
        )}
        {last && (
          <Fact label="Zuletzt">
            {shortDate(last.date)}, {last.minutes ? formatDuration(last.minutes) : "Zeit unbekannt"}
            {last.assistance && last.assistance !== "unbekannt" ? `, ${last.assistance}` : ""}
            {last.notes && <ClampText className="fact-note" text={last.notes} lines={3} />}
          </Fact>
        )}
        {last?.difficulty && <Fact label="Schwierig"><ClampText text={last.difficulty} lines={3} /></Fact>}
        {last?.nextStep && <Fact label="Nächster Schritt"><ClampText text={last.nextStep} lines={3} /></Fact>}
        {test && (
          <Fact label="Selbsttest">
            {shortDate(berlinDay(test.date))}, {test.score} % {test.independent ? "ohne Hilfe" : "mit Hilfe"}
            {test.notes && <ClampText className="fact-note" text={test.notes} lines={3} />}
          </Fact>
        )}
        {!!gaps.length && <Fact label={gaps.length === 1 ? "Lücke" : "Lücken"}>{gaps.map((g) => <p key={g.id}>{g.description}</p>)}</Fact>}
        {!!sources.length && (
          <Fact label="Unterlagen">
            {sources.map((s) => (
              <a className="doc-link" key={s.id} href={materialHref(s.sourceMaterialId!, s.sourcePageStart)} target="_blank" rel="noopener noreferrer">
                <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
                <span>{[materials.find((m) => m.id === s.sourceMaterialId)?.title ?? "Original-PDF", ...sourcePlace(s)].join(", ")}</span>
              </a>
            ))}
          </Fact>
        )}
        {t.plannedStart && (
          <Fact label="Zeitraum">
            {shortDate(t.plannedStart)}{t.plannedEnd ? ` bis ${shortDate(t.plannedEnd)}` : ""}
            {late && <p className="fact-note">Liegt teilweise nach der Klausur.</p>}
          </Fact>
        )}
      </dl>
      <div className="row-actions">
        <button type="button" className="btn btn-line" onClick={() => form("tests", undefined, { topicId: t.id })}>Selbsttest eintragen</button>
        <button type="button" className="btn btn-quiet" onClick={() => form("topics", t)}>Thema bearbeiten</button>
      </div>
    </>
  );
}

function TopicRow({ line, initial, ...shared }: Shared & { line: TopicLine; initial: boolean }) {
  const [open, setOpen] = useState(initial), panel = useId(), root = useRef<HTMLLIElement>(null);
  const { topic: t, state, standing, next } = line;
  const StateIcon = state === "confirmed" ? CircleCheck : state === "worked" ? CircleDot : Circle;
  const previous = useRef({ open, state });
  useEffect(() => {
    const before = previous.current;
    previous.current = { open, state };
    if (open && !before.open) settle(root.current?.querySelector(".topic-pad"));
    if (state === "confirmed" && state !== before.state) mark(root.current?.querySelector(".topic-icon"));
  }, [open, state]);
  useEffect(() => {
    if (initial) root.current?.scrollIntoView({ block: "center" });
  }, [initial]);
  const when = next ? blockWhen(next, shared.now) : t.plannedStart && t.plannedStart > today() ? `ab ${shortDate(t.plannedStart)}` : "Kein Block geplant";
  return (
    <li ref={root} className={"topic" + (open ? " is-open" : "")}>
      <h4>
        <button type="button" className="topic-head" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
          <StateIcon className={"topic-icon is-" + state} size={17} strokeWidth={1.75} aria-hidden="true" />
          <span className="topic-title">{t.title}</span>
          <span className={"topic-standing" + (state === "confirmed" ? " is-confirmed" : "")}><span className="visually-hidden">, </span>{standing}</span>
          <span className={"topic-when" + (next ? " is-planned" : "")}><span className="visually-hidden">, </span>{when}</span>
          <ChevronDown className="topic-chevron" size={16} aria-hidden="true" />
        </button>
      </h4>
      <div className="row-work" id={panel} inert={!open}>
        <div><div className="topic-pad"><TopicDetails line={line} {...shared} /></div></div>
      </div>
    </li>
  );
}

export function TopicRows({ title, lines, initial, ...shared }: Shared & { title: string; lines: TopicLine[]; initial: string | null }) {
  return (
    <div className="topic-group">
      <h3>{title} ({lines.length})</h3>
      <ul>{lines.map((l) => <TopicRow key={l.topic.id} line={l} initial={l.topic.id === initial} {...shared} />)}</ul>
    </div>
  );
}
