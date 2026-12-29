"use client";
import { ArrowLeft, ArrowRight, ChevronDown, FileText, Plus, Target } from "lucide-react";
import { today, type Module, type Task } from "@/lib/model";
import { documentOverview, milestoneAssessment } from "@/lib/agent-document-model";
import { curriculumPolicy } from "@/lib/study-planning";
import { berlinDay, dueIn, longDate, shortDate } from "@/lib/day-plan";
import { blockWhen, examIn, isOver, nextOpenBlock, topicCounts, topicGroups } from "@/lib/module-view";
import { toneStyle } from "@/lib/color";
import { softHyphenate } from "@/lib/hyphenate";
import type { DocumentListing } from "./document-area";
import { ActionMenu } from "./action-menu";
import { Fact } from "./block-row";
import { ClampText } from "./clamp-text";
import { MaterialsPanel } from "./materials";
import type { ModuleProps } from "./module-home";
import { SignIn } from "./problem";
import { TopicBar } from "./topic-bar";
import { TopicRows } from "./topic-rows";
import { usePhone } from "./use-phone";

export function ExamDate({ date }: { date: string | null }) {
  if (!date) return <>Klausurtermin offen</>;
  return <>Klausur <time dateTime={date} title={longDate(date)}>{shortDate(date)}</time> · {examIn(date).replace(/^Klausur /, "")}</>;
}

/** nextOpenBlock may also return the current or a past, still open block. */
export function BlockTime({ task, now }: { task: Task; now: string }) {
  const label = isOver(task, now) ? "" : task.date === today() && task.time <= now ? "Aktueller Block · " : "Nächster Block · ";
  return <>{label}<b>{blockWhen(task, now)}</b></>;
}

/** What the subject file says right now. Empty fields leave no line behind. On the phone only the next step stands before the topics, the rest opens on demand. */
function SubjectState({ doc, waiting, documentStatus: { ready, error, reload } }: Pick<ModuleProps, "documentStatus"> & {
  doc?: DocumentListing["documents"][number];
  waiting: number;
}) {
  const phone = usePhone(), o = doc && documentOverview(doc.content), a = doc && milestoneAssessment(doc.content, today());
  const next: [string, string | undefined] = ["Nächster Schritt", o?.nextStep], more: [string, string | undefined][] = [["Lernstand", o?.state], ["Schwierigkeit", o?.difficulty]];
  const updated = o && /^\d{4}-\d{2}-\d{2}$/.test(o.updated) ? o.updated : (doc && berlinDay(doc.updatedAt));
  const line = ([label, text]: [string, string | undefined]) => text && <Fact key={label} label={label}><ClampText text={text} lines={phone ? 3 : 4} /></Fact>;
  const milestone = (o?.milestone || a?.label === "gefährdet") && (
    <Fact label="Meilenstein">
      {o?.milestone && <ClampText text={o.milestone} lines={4} />}
      {a?.label === "gefährdet" ? (
        <div className="state-risk"><b>Gefährdet</b><ClampText text={a.reason} lines={4} /></div>
      ) : (
        <p className="state-note">{a?.label === "im Plan" ? "Im Plan" : "Noch nicht beurteilbar"}</p>
      )}
    </Fact>
  );
  const pending = waiting > 0 && <p className="pane-note">{waiting === 1 ? "1 Rückmeldung wartet" : `${waiting} Rückmeldungen warten`} auf Dateipflege.</p>;
  const heading = (
    <div className="state-title">
      <h2 id="state-heading"><Target size={18} aria-hidden="true" />Aktueller Fachüberblick</h2>
      {doc && <p>Fachdatei · Version {doc.version}{updated && ` · Stand ${shortDate(updated)}`}</p>}
    </div>
  );
  const problem = error && (/nicht aktiviert/.test(error) ? (
    <p className="pane-lead" role="status">Die Fachdateien sind noch nicht eingerichtet.</p>
  ) : (
    <div className="section-alert" role="alert">
      <p>{doc ? "Du siehst den zuletzt geladenen Fachstand." : "Der Fachstand konnte nicht geladen werden."} {error} <SignIn text={error} /></p>
      <button type="button" className="link-button" onClick={reload}>Erneut lesen</button>
    </div>
  ));
  if (phone && doc)
    return (
      <aside className="library-card subject-state" aria-labelledby="state-heading">
        {heading}
        {problem}
        <dl className="state-facts">
          {line(next)}
          {a?.label === "gefährdet" && milestone}
        </dl>
        {(o?.phase || more.some(([, text]) => text) || (milestone && a?.label !== "gefährdet")) && (
          <details className="pane-details">
            <summary>Ganzer Fachstand<ChevronDown size={16} aria-hidden="true" /></summary>
            <dl className="state-facts">
              {o?.phase && <Fact label="Phase">{o.phase}</Fact>}
              {more.map(line)}
              {a?.label !== "gefährdet" && milestone}
            </dl>
          </details>
        )}
        {pending}
      </aside>
    );
  return (
    <aside className="library-card subject-state" aria-labelledby="state-heading">
      {heading}
      {problem}
      {!doc && !error && <p className="pane-lead">{ready ? "Für dieses Fach liegt noch keine Fachdatei im Cockpit." : "Fachstand wird geladen …"}</p>}
      {doc && (
        <>
          {o?.phase && <p className="pane-lead">{o.phase}</p>}
          <dl className="state-facts">
            {[...more, next].map(line)}
            {milestone}
          </dl>
        </>
      )}
      {pending}
    </aside>
  );
}

export function ModuleDetail({
  data, revision, listing, documentStatus, materials, now, subject: m, topicId, openModule, openDocument, openTask, form, refresh,
}: ModuleProps & { subject: Module }) {
  const date = today(),
    doc = listing.documents.find((d) => d.moduleId === m.id),
    groups = topicGroups(data, m.id, now),
    next = nextOpenBlock(data, new Set(data.topics.filter((t) => t.moduleId === m.id).map((t) => t.id)), now),
    nextTopic = data.topics.find((t) => t.id === next?.topicId),
    handIn = data.deadlines.filter((d) => d.moduleId === m.id && d.kind === "Abgabe" && d.date >= date).sort((a, b) => a.date.localeCompare(b.date))[0],
    addTopic = () => form("topics", undefined, { moduleId: m.id }),
    counts = topicCounts(data, m.id),
    none = !counts.total,
    policy = curriculumPolicy(m);
  return (
    <div className="library module m" style={toneStyle(m.color)}>
      <button type="button" className="btn btn-quiet module-back" onClick={() => openModule(null)}>
        <ArrowLeft size={16} aria-hidden="true" />Alle Module
      </button>
      <header className="module-head">
        <div className="module-lead">
          <div className="module-title">
            <b className="module-code">{m.code}</b>
            <h1>{softHyphenate(m.title)}</h1>
            <p>{m.credits} ECTS · <ExamDate date={m.examDate} /></p>
            {next && (
              <button type="button" className="block-link" onClick={() => openTask(next)}>
                <span><BlockTime task={next} now={now} /> · {nextTopic?.title ?? next.title}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}
            {handIn && <p>Abgabe {dueIn(handIn.date)}, {shortDate(handIn.date)} · {handIn.title.replace(/^Abgabe:?\s+/, "")}</p>}
          </div>
          <div className="module-bar">
            {doc && (
              <button type="button" className="btn btn-main" onClick={() => openDocument(doc.id)}>
                <FileText size={17} aria-hidden="true" />Fachdatei lesen
              </button>
            )}
            <ActionMenu label={`Weitere Aktionen für ${m.title}`} entries={[
              { label: "Modul bearbeiten", onSelect: () => form("modules", m) },
            ]} />
          </div>
        </div>
        <div className="library-card module-progress">
          <div className="module-figure">
            {!none && <span><b>{Math.round(100 * counts.confirmed / counts.total)} %</b> selbstständig bestätigt</span>}
            <p>Ziel: {m.target} % der Themen bestätigt</p>
          </div>
          <div>
            <TopicBar {...counts} />
            <p className="topic-policy">
              {policy.description}{policy.unknownContentExpected && " Vollständige Stoffabdeckung ist nicht geprüft."}
            </p>
          </div>
        </div>
      </header>
      <SubjectState doc={doc} waiting={listing.pendingFeedback.filter((f) => f.moduleId === m.id).length} documentStatus={documentStatus} />
      <div className="module-main">
        <section className="library-card" aria-labelledby="topics-heading">
          <div className="section-line">
            <h2 id="topics-heading">Themen</h2>
            {!none && (
              <button type="button" className="btn btn-quiet" onClick={addTopic}>
                <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
                Thema
              </button>
            )}
          </div>
          {none ? (
            <div className="section-empty">
              <p>Noch keine Themen. Lege ein Thema an, um dafür einen Lernblock zu planen.</p>
              <button type="button" className="btn btn-line" onClick={addTopic}>Thema anlegen</button>
            </div>
          ) : (
            <>
              {([["Behandelt", groups.treated], ["Noch offen", groups.open]] as const).map(([title, lines]) =>
                lines.length ? (
                  <TopicRows key={title} title={title} lines={lines} data={data} subject={m} materials={materials} now={now} initial={topicId} openTask={openTask} form={form} />
                ) : null,
              )}
              {doc && (
                <p className="topic-policy">Maßgeblich ist die <button type="button" onClick={() => openDocument(doc.id)}>Fachdatei vom {longDate(berlinDay(doc.updatedAt)).split(", ")[1]}</button>.</p>
              )}
            </>
          )}
        </section>
        <MaterialsPanel moduleId={m.id} tasks={data.tasks} revision={revision} editTask={(t) => form("tasks", t)} onChange={() => void refresh()} />
      </div>
    </div>
  );
}
