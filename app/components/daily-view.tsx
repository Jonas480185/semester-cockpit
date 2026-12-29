"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, CalendarClock, Check, ChevronDown, Copy, FileText, NotebookPen, Plus, type LucideIcon } from "lucide-react";
import { today, type Session, type Snapshot, type Task } from "@/lib/model";
import { closingPrompt, elapsedMinutes, sessionClock, sessionTarget } from "@/lib/study-session";
import {
  fachchatPrompt,
  feedbackOrder,
  latestBlockFeedback,
  latestTopicFeedback,
  nextLearningBlocks,
  taskOrder,
} from "@/lib/study-planning";
import {
  attendanceLabel,
  dayBlocks,
  dayName,
  daysBetween,
  defaultBlockId,
  lateTasks,
  phaseOf,
  repeats,
  shortDate,
  weekConflicts,
  weekdayShort,
  type Conflict,
} from "@/lib/day-plan";
import { copyText } from "@/lib/copy-text";
import { wallEnd } from "@/lib/timetable";
import type { TimetableBlock } from "@/lib/timetable-model";
import { documentOverview } from "@/lib/agent-document-model";
import type { Material } from "@/lib/material-model";
import { materialHref, sourcePlace } from "@/lib/material-link";
import { formatDuration } from "@/lib/format-duration";
import type { DocumentListing } from "./document-area";
import { ActionMenu } from "./action-menu";
import { BlockRow, Fact, type FieldInfo } from "./block-row";
import { ClampText } from "./clamp-text";
import { focusStudy, StartQuestion, StudyNotice, StudyPanel, StudyReceipt, Swap, type StudyControl } from "./study-session";
import { WeekPane } from "./week-pane";
import { DayFinish } from "./day-finish";
import { lightUp } from "./study-motion";

/** How many earlier open blocks are visible before asking. */
const LATE_VISIBLE = 2;

/** Keep the planned duration on one line in the time column. */
const blockLength = (minutes: number) => minutes > 60 && minutes % 60 ? `${minutes} Min.` : formatDuration(minutes);

type Actions = {
  editTask: (t: Task) => void;
  moveTask: (t: Task) => void;
  editSession: (t: Task) => void;
  finishTask: (t: Task) => void;
  openModule: (id: string) => void;
  openDocument: (id: string) => void;
  openCalendar: (date?: string, blocks?: string[]) => void;
  createTask: () => void;
  createModule: () => void;
  /** One line at the bottom of the page. */
  notify: (text: string) => void;
};
type Props = Actions & {
  data: Snapshot;
  listing: DocumentListing;
  materials: Material[];
  materialError?: string;
  reloadMaterials: () => Promise<unknown>;
  now: string;
  study: StudyControl;
  /** Row requested from elsewhere, e.g. the running block in the navigation. */
  requested?: string | null;
};

/** The place in the source is part of the plan, so it stays readable while the storage cannot be reached. */
function SourceLinks({ task: t, materials, moduleId, unreachable, reload }: { task: Task; materials: Material[]; moduleId?: string; unreachable: boolean; reload: () => Promise<unknown> }) {
  const [loading, setLoading] = useState(false);
  const source = t.sourceMaterialId ? materials.find((m) => m.id === t.sourceMaterialId) : undefined;
  const sheets = materials.filter(
    (m) =>
      m.moduleId === moduleId &&
      m.id !== t.sourceMaterialId &&
      m.state === "ready" &&
      m.title.includes("Lernblatt") &&
      (m.title.includes(t.date) || m.fileName.includes(t.date)),
  );
  if (!t.sourceMaterialId && !sheets.length) return null;
  if (unreachable && !source)
    return (
      <Fact label="Unterlage">
        {["Gerade nicht erreichbar", ...sourcePlace(t)].join(", ")}{" "}
        <button type="button" className="link-button is-inline" aria-disabled={loading} onClick={() => { if (loading) return; setLoading(true); void reload().catch(() => {}).finally(() => setLoading(false)); }}>
          {loading ? "Lädt …" : "Erneut laden"}
        </button>
      </Fact>
    );
  return (
    <Fact label="Unterlage">
      {t.sourceMaterialId && (
        <a className="doc-link" href={materialHref(t.sourceMaterialId, t.sourcePageStart)} target="_blank" rel="noopener noreferrer">
          <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>{[source?.title ?? "Original-PDF", ...sourcePlace(t)].join(", ")}</span>
        </a>
      )}
      {sheets.map((m) => (
        <a className="doc-link" key={m.id} href={materialHref(m.id)} target="_blank" rel="noopener noreferrer">
          <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>{m.title}</span>
        </a>
      ))}
    </Fact>
  );
}

function FeedbackPanel({ feedback: f }: { feedback: Session }) {
  return (
    <dl className="facts">
      <Fact label="Gelernt">
        {f.minutes ? formatDuration(f.minutes) : "Zeit unbekannt"}
        {f.assistance && f.assistance !== "unbekannt" ? `, ${f.assistance}` : ""}
      </Fact>
      {f.notes && <Fact label="Notiz">{f.notes}</Fact>}
      {f.difficulty && <Fact label="Schwierig">{f.difficulty}</Fact>}
      {f.nextStep && <Fact label="Nächster Schritt">{f.nextStep}</Fact>}
    </dl>
  );
}

type Panel = "schritt" | "anweisungen" | "text" | "abschluss" | "feedback";
const panelTitle: Record<Exclude<Panel, "feedback">, string> = { schritt: "Nächster Schritt", anweisungen: "Anweisungen", text: "Text für den Fachchat", abschluss: "Abschluss für den Fachchat" };

/** The second action: a word on the desktop, a symbol next to the main action on the phone. */
function Second({ icon: Icon, label, onClick, children }: { icon: LucideIcon; label: string; onClick: () => void; children?: ReactNode }) {
  return (
    <button type="button" className="btn btn-line is-second" aria-label={label} title={label} onClick={onClick}>
      <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
      <span>{children ?? label}</span>
    </button>
  );
}

/** The opened learning block: what, with which goal, from which source, one main action. While it is learned, the actions follow the session. */
function TaskWork({ data, task: t, materials, unreachable, reloadMaterials, listing, past, study, toSession, actions }: { data: Snapshot; task: Task; materials: Material[]; unreachable: boolean; reloadMaterials: () => Promise<unknown>; listing: DocumentListing; past: boolean; study: StudyControl; toSession: () => void; actions: Actions }) {
  const [copied, setCopied] = useState(false), [blocked, setBlocked] = useState(false), [asking, setAsking] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const prompt = useRef<HTMLPreElement>(null), drawer = useRef<HTMLDivElement>(null), controls = useRef<HTMLDivElement>(null);
  const topic = data.topics.find((x) => x.id === t.topicId),
    mod = data.modules.find((m) => m.id === topic?.moduleId),
    doc = listing.documents.find((d) => d.moduleId === mod?.id),
    own = latestBlockFeedback(data, t.id),
    topicIds = new Set(data.topics.filter((x) => x.moduleId === mod?.id).map((x) => x.id)),
    last =
      (doc && documentOverview(doc.content).nextStep) ||
      latestTopicFeedback(data, t.topicId)?.nextStep ||
      data.sessions.filter((s) => topicIds.has(s.topicId)).sort(feedbackOrder)[0]?.nextStep,
    done = t.status === "erledigt",
    session = study.session?.taskId === t.id && !study.earlier ? study.session : null,
    receipt = study.receipt?.taskId === t.id ? study.receipt.feedback : null,
    learning = !!session,
    // Feedback has come in, the block is still open: closing it is the likely next step.
    arrived = !!receipt && !session && !done;
  const texts = { text: () => fachchatPrompt(data, t), abschluss: () => (session ? closingPrompt(data, session, session.minutes ?? null) : "") };
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 4000);
    return () => clearTimeout(timer);
  }, [copied]);
  useEffect(() => {
    if (!panel) return;
    drawer.current?.scrollIntoView({ block: "nearest" });
    if (blocked && prompt.current) getSelection()?.selectAllChildren(prompt.current);
  }, [panel, blocked]);
  // Starting and ending a session replaces the buttons. Whoever just used one of them stays at this place; opening the page takes no focus.
  const shown = useRef(`${learning} ${asking} ${done}`);
  useEffect(() => {
    if (shown.current === `${learning} ${asking} ${done}`) return;
    shown.current = `${learning} ${asking} ${done}`;
    if (document.activeElement === document.body) controls.current?.focus({ preventScroll: true });
  }, [learning, asking, done]);
  /** False when the browser refuses; the text is then shown and marked instead. */
  const copy = async (text: string, kind: "text" | "abschluss") => {
    const ok = await copyText(text);
    setBlocked(!ok);
    setPanel((open) => (!ok ? kind : open === "text" || open === "abschluss" ? null : open));
    return ok;
  };
  const start = () => {
    setAsking(false);
    // The session begins with the click, not when the browser has finished copying.
    const remembered = study.start(t.id);
    if (remembered) lightUp(controls.current?.closest(".row"));
    void copy(texts.text(), "text").then((ok) => {
      if (!remembered) actions.notify(`${ok ? "Text kopiert. " : ""}Dieses Gerät kann sich den Beginn der Lernsitzung nicht merken.`);
    });
  };
  const onlyCopy = () => void copy(texts.text(), "text").then((ok) => ok && actions.notify("Text für den Fachchat kopiert."));
  const showTitle = topic && !repeats(t.title, topic.title, mod?.title, t.goal);
  const menu = (
    <ActionMenu
      label={`Weitere Aktionen für ${topic?.title ?? t.title}`}
      entries={[
        session?.phase === "waiting" && { label: "Abschluss erneut kopieren", onSelect: () => void copy(texts.abschluss(), "abschluss").then((ok) => ok && actions.notify("Abschluss kopiert.")) },
        session?.phase === "waiting" && { label: "Weiterlernen", onSelect: study.resume },
        (session?.phase !== "learning" || !!study.likely) && { label: "Nur kopieren", onSelect: onlyCopy },
        !session && !(done && !own) && (!past || arrived) && { label: "Rückmeldung eintragen", onSelect: () => actions.editSession(t) },
        (!!session || past || arrived) && !done && { label: "Verschieben", onSelect: () => actions.moveTask(t) },
        { label: "Bearbeiten", onSelect: () => actions.editTask(t) },
        !!last && !receipt && { label: "Nächster Schritt", onSelect: () => setPanel("schritt") },
        !!t.instructions && { label: "Anweisungen lesen", onSelect: () => setPanel("anweisungen") },
        { label: "Fachchat-Text zeigen", onSelect: () => { setBlocked(false); setPanel("text"); } },
        !!doc && { label: "Fachdatei lesen", onSelect: () => actions.openDocument(doc!.id) },
        !!mod && { label: "Modul öffnen", onSelect: () => actions.openModule(mod!.id) },
        !!session && { label: "Sitzung verwerfen", danger: true, onSelect: study.discard },
      ]}
    />
  );
  return (
    <>
      <dl className="facts task-facts">
        {showTitle && (
          <div className="row-task">
            <dt className="visually-hidden">Aufgabe</dt>
            <dd><ClampText text={t.title} lines={2} /></dd>
          </div>
        )}
        {t.goal && <Fact label="Lernziel"><ClampText className="is-goal" text={t.goal} lines={3} /></Fact>}
        <SourceLinks task={t} materials={materials} moduleId={mod?.id} unreachable={unreachable} reload={reloadMaterials} />
      </dl>
      <div className="row-controls" ref={controls} tabIndex={-1}>
        {receipt && !session && <StudyReceipt feedback={receipt} />}
        {session ? (
          <StudyPanel
            study={study}
            session={session}
            blocked={blocked}
            again={<Second icon={copied ? Check : Copy} label="Text erneut kopieren" onClick={() => void copy(texts.text(), "text").then((ok) => ok && setCopied(true))}><Swap on={copied} off="Text erneut kopieren" /></Second>}
            onCopyClosing={(minutes) => void copy(closingPrompt(data, session, minutes), "abschluss")}
            menu={menu}
          />
        ) : asking && study.session ? (
          <StartQuestion study={study} data={data} onStart={start} onOther={() => { setAsking(false); toSession(); }} onCancel={() => setAsking(false)} />
        ) : arrived ? (
          <div className="row-actions is-pair">
            <button type="button" className="btn btn-main" onClick={start}>Weiterlernen</button>
            <button type="button" className="btn btn-line" disabled={study.busy} onClick={() => actions.finishTask(t)}>Block ist fertig</button>
            {menu}
          </div>
        ) : (
          <div className="row-actions">
            {!done && (
              <button type="button" className="btn btn-main" onClick={() => (study.session ? setAsking(true) : start())}>
                <Copy size={18} strokeWidth={1.75} aria-hidden="true" />Kopieren und starten
              </button>
            )}
            {done && own ? (
              <button type="button" className="btn btn-line" aria-expanded={panel === "feedback"} onClick={() => setPanel(panel === "feedback" ? null : "feedback")}>
                Rückmeldung ansehen
              </button>
            ) : done || past ? (
              <Second icon={NotebookPen} label="Rückmeldung eintragen" onClick={() => actions.editSession(t)} />
            ) : (
              <Second icon={CalendarClock} label="Verschieben" onClick={() => actions.moveTask(t)} />
            )}
            {menu}
          </div>
        )}
      </div>
      {panel && (panel !== "feedback" || own) && (panel !== "abschluss" || session) && (
        <div className="row-drawer" ref={drawer}>
          <div className="row-drawer-head">
            <h4>{panel === "feedback" ? `Rückmeldung vom ${shortDate(own!.date)}` : panelTitle[panel]}</h4>
            <button type="button" className="link-button" onClick={() => { setPanel(null); setBlocked(false); }}>Schließen</button>
          </div>
          {(panel === "text" || panel === "abschluss") && blocked && <p role="alert" className="row-alert">Kopieren ist gesperrt. Markiere den Text und kopiere ihn von Hand.</p>}
          {panel === "schritt" && <p className="prose">{last}</p>}
          {panel === "anweisungen" && <p className="prose">{t.instructions}</p>}
          {(panel === "text" || panel === "abschluss") && <pre ref={prompt} className="raw">{texts[panel]()}</pre>}
          {panel === "feedback" && own && <FeedbackPanel feedback={own} />}
        </div>
      )}
    </>
  );
}

export function DailyView(p: Props) {
  const { data, listing, materials, now, study } = p;
  const date = today();
  const [allLate, setAllLate] = useState(false), [allEarlier, setAllEarlier] = useState(false), [called, setCalled] = useState(0);
  const topicOf = (t: Task) => data.topics.find((x) => x.id === t.topicId);
  const moduleOf = (t: Task) => data.modules.find((m) => m.id === topicOf(t)?.moduleId);

  const todays = data.tasks.filter((t) => t.date === date).sort(taskOrder),
    events = dayBlocks(data, date).filter((b) => b.kind !== "Lernzeit"),
    remaining = todays.filter(t => t.status === "offen"),
    openToday = remaining.length > 0,
    complete = !!todays.length && !openToday;
  // Finishing the day folds its last task. An explicit selection afterwards opens it for review.
  const [choice, choose] = useState({ id: p.requested ?? null, complete });
  const setChosen = (id: string | null) => choose({ id, complete });
  const fold = (id?: string | null) => complete && todays.some(t => t.id === id);
  const chosen = !choice.complete && fold(choice.id) ? null : choice.id,
    late = lateTasks(data, date),
    // Without an open block today, the next ones follow: one after a finished day, up to three on a free day.
    upcoming = openToday ? [] : nextLearningBlocks(data, date).slice(0, todays.length ? 1 : 3),
    conflicts = weekConflicts(data),
    fallback = openToday || !todays.length ? defaultBlockId(data, now, date) : null,
    rowIds = new Set([...todays, ...late, ...upcoming].map((t) => t.id).concat(events.map((e) => e.id))),
    // The session of today is the open row until it ends, and its result stays there until the page is left.
    session = study.earlier ? null : study.session,
    openId = [chosen, session?.taskId, fold(study.receipt?.taskId) ? null : study.receipt?.taskId].find((id) => id && rowIds.has(id)) ?? fallback,
    nextId = todays.find(t => t.id !== openId && t.status === "offen" && t.time > now)?.id ?? upcoming[0]?.id,
    // Its block may be on another day or gone; an earlier session never opens a row by itself.
    homeless = !!study.session && (study.earlier || !rowIds.has(study.session.taskId) || !sessionTarget(data, study.session).topic),
    lost = study.receipt && !rowIds.has(study.receipt.taskId) ? study.receipt.feedback : null;
  const toSession = () => {
    if (!study.session) return;
    if (!homeless) setChosen(study.session.taskId);
    if (study.session.phase === "learning") study.finish();
    setCalled((n) => n + 1);
  };
  // The other row has to be open before it can take the focus. Loading the page never gets here.
  useEffect(() => {
    if (!called) return;
    const timer = setTimeout(() => focusStudy(), 50);
    return () => clearTimeout(timer);
  }, [called]);

  // Said once in the list, at the later one of the two. The week beside it names everybody involved.
  const conflictOf = (id: string) => {
    const others = conflicts.flatMap((c: Conflict) => (c.ids[1] === id ? [c.names[0]] : []));
    return others.length ? `überschneidet sich mit ${others.join(" und ")}` : undefined;
  };
  const stateOf = (t: Task) => (t.status === "erledigt" ? "done" : phaseOf(t.date + "T" + t.time, wallEnd(t.date, t.time, t.minutes), now, date).state);
  const together = [...todays.map(stateOf), ...events.map((e) => phaseOf(e.start, e.end, now, date).state)].filter((s) => s === "running").length > 1;
  const taskRow = (t: Task, place: "today" | "late" | "next", headingNamesDay = false) => {
    const topic = topicOf(t), mod = moduleOf(t), isOpen = openId === t.id, done = t.status === "erledigt", learning = !homeless && session?.taskId === t.id;
    const start = t.date + "T" + t.time, end = wallEnd(t.date, t.time, t.minutes);
    const phase = phaseOf(start, end, now, date), past = !done && phase.state === "past", running = !done && phase.state === "running";
    // A block whose time has passed looks and acts the same, whether it was planned for this morning or for Tuesday.
    const missed = past && place === "today" && !learning, open = place === "late" || missed;
    const own = learning ? sessionClock(session!) : undefined, learned = own && (session!.phase === "waiting" ? "wartet auf Rückmeldung" : own.time ? `${own.time} ${own.word}` : `${own.word} ${own.since}`);
    const left = `noch ${formatDuration(phase.minutes)}`, length = blockLength(t.minutes);
    // The clock switches from the timetable to the user's own session. An unknown
    // duration or a pending reply has no fill, and reaching the end never ticks a block.
    const elapsed = learning && session.phase !== "waiting" ? elapsedMinutes(session) : null;
    const field: FieldInfo = {
      state: done ? "done" : open ? "late" : running ? "running" : "planned",
      next: t.id === nextId,
      progress: learning ? (elapsed === null ? undefined : Math.min(1, elapsed / t.minutes)) : running ? phase.progress : undefined,
      session: learning ? session.phase : undefined,
      receipt: study.receipt?.taskId === t.id ? study.receipt.feedback.id : undefined,
      time: t.time,
      duration: length,
      code: mod?.code,
      priority: t.priority === 3 && !done,
      day: place === "today" || headingNamesDay ? undefined : Math.abs(daysBetween(date, t.date)) < 7 ? weekdayShort(t.date) : shortDate(t.date),
      note: own ? (session!.phase === "waiting" ? learned : [own.time && `${own.time} ${own.word}`, own.since].filter(Boolean).join(", "))
        : done ? "Bearbeitet" : running ? left : phase.state === "upcoming" ? `in ${formatDuration(phase.minutes)}` : place === "next" ? undefined : "Noch offen",
    };
    const kind = t.kind === "Lernen" ? "" : t.kind;
    const foldedReceipt = complete && place === "today" && !isOpen && !learning && study.receipt?.taskId === t.id ? study.receipt.feedback : null;
    return (
      <BlockRow
        key={t.id}
        id={t.id}
        color={mod?.color}
        field={field}
        spoken={`${place === "today" ? "" : dayName(t.date, date) + ", "}${t.time} bis ${end.slice(11, 16)} Uhr, ${done ? "bearbeitet" : own ? `Lernsitzung ${own.since}, ${own.time ? learned : own.word}` : running ? `läuft, ${left}` : past || place === "late" ? "noch offen" : "geplant"}`}
        title={topic?.title ?? t.title}
        module={mod?.title}
        detail={kind}
        meta={learned ?? (done ? "Bearbeitet" : running ? `${together ? "läuft auch" : "läuft"}, ${left}` : missed ? "noch offen" : undefined)}
        conflict={done ? undefined : conflictOf("task@" + t.id)}
        open={isOpen}
        onOpen={() => setChosen(t.id)}
        result={foldedReceipt && <StudyReceipt feedback={foldedReceipt} />}
        side={open ? <button type="button" className="link-button" onClick={() => p.moveTask(t)} aria-label={`${topic?.title ?? t.title} verschieben`}>Verschieben</button> : undefined}
      >
        <TaskWork data={data} task={t} materials={materials} unreachable={!!p.materialError} reloadMaterials={p.reloadMaterials} listing={listing} past={past && place === "today"} study={foldedReceipt ? { ...study, receipt: null } : study} toSession={toSession} actions={p} />
      </BlockRow>
    );
  };
  const eventRow = (e: TimetableBlock) => {
    const mod = data.modules.find((m) => m.id === e.moduleId), isOpen = openId === e.id;
    const phase = phaseOf(e.start, e.end, now, date), attendance = attendanceLabel[e.attendance ?? "attend"];
    const title = e.title.toLowerCase().includes(e.kind.toLowerCase()) ? e.title : `${e.kind} ${e.title}`, until = e.end.slice(11, 16);
    const when = phase.state === "past" ? "vorbei" : phase.state === "running" ? `läuft bis ${until}` : `in ${formatDuration(phase.minutes)}`;
    const length = blockLength(Math.round((Date.parse(e.end + ":00Z") - Date.parse(e.start + ":00Z")) / 60000));
    const quiet = !e.attendance || e.attendance === "attend";
    return (
      <BlockRow
        key={e.id}
        id={e.id}
        color={mod?.color}
        field={{ state: phase.state === "past" ? "past" : "event", time: e.start.slice(11, 16), duration: length, note: when, progress: phase.state === "running" ? phase.progress : undefined }}
        spoken={`${e.start.slice(11, 16)} bis ${until} Uhr, ${when}`}
        title={title}
        module={isOpen ? undefined : quiet ? e.location || undefined : attendance}
        meta={phase.state === "upcoming" ? undefined : when}
        conflict={conflictOf(e.id)}
        open={isOpen}
        onOpen={() => setChosen(e.id)}
      >
        <dl className="facts">
          {e.location && <Fact label="Ort">{e.location}</Fact>}
          <Fact label="Teilnahme">{attendance.replace(/^Teilnahme u/, "U")}</Fact>
          {e.notes && <Fact label="Notizen"><ClampText text={e.notes} lines={4} /></Fact>}
        </dl>
        <div className="row-actions">
          <button type="button" className="btn btn-line" onClick={() => p.openCalendar(date)}>Im Stundenplan öffnen</button>
        </div>
      </BlockRow>
    );
  };

  const day = [
    ...todays.map((t) => ({ id: t.id, at: t.date + "T" + t.time, state: stateOf(t), task: true, code: moduleOf(t)?.code ?? "", row: () => taskRow(t, "today") })),
    ...events.map((e) => ({ id: e.id, at: e.start, state: phaseOf(e.start, e.end, now, date).state, task: false, code: data.modules.find((m) => m.id === e.moduleId)?.code ?? e.kind, row: () => eventRow(e) })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  // Earlier entries shrink to one line as long as something still follows, so the current block comes first. An open block never hides in it.
  const ahead = day.findIndex((x) => x.state !== "done" && x.state !== "past"),
    // Keep a fresh receipt in place without expanding older entries above it.
    behind = ahead > 0 ? day.slice(0, ahead).filter((x) => (!x.task || x.state === "done") && !(x.id === study.receipt?.taskId && (complete || x.id === openId))) : [],
    showBehind = allEarlier || behind.some((x) => x.id === openId),
    count = (task: boolean, one: string, many: string, word: string) => { const n = behind.filter((x) => x.task === task).length; return n ? [`${n} ${n === 1 ? one : many} ${word}`] : []; },
    // A single entry is named, several are counted by what they were.
    behindText = behind.length === 1
      ? `${behind[0].at.slice(11, 16)} ${behind[0].code}, ${behind[0].task ? "bearbeitet" : "vorbei"}`
      : [...count(true, "Block", "Blöcke", "bearbeitet"), ...count(false, "Termin", "Termine", "vorbei")].join(", ");
  const lateDates = new Set(late.map((t) => t.date)), lateDay = lateDates.size === 1 ? late[0].date : null;
  const lateHeading = !lateDay ? "Noch offen von früher" : daysBetween(lateDay, date) === 1 ? "Noch offen von gestern" : daysBetween(lateDay, date) < 7 ? `Noch offen von ${dayName(lateDay, date)}` : `Noch offen vom ${shortDate(lateDay)}`;
  const lateShown = allLate ? late : late.filter((t, i) => i < LATE_VISIBLE || t.id === openId);
  const nothing = !todays.length && !upcoming.length;
  const summary = remaining.length ? `${remaining.length} offen · ${formatDuration(remaining.reduce((sum, t) => sum + t.minutes, 0))} eingeplant` : "";
  const paneEmpty = !data.modules.length && !data.tasks.length && !data.deadlines.length;

  return (
    <div className={"today" + (paneEmpty ? " is-bare" : "")}>
      <div className="day">
        <span className="day-glint" aria-hidden="true" />
        <header className="day-head">
          <div>
            <h1>Deine Lernblöcke heute</h1>
            <div className="day-summary">
              {(openToday || !todays.length) && <p>{summary || (nothing ? "Noch keine Lernblöcke geplant." : events.length ? "Heute ist kein Lernblock geplant." : "Heute ist nichts geplant.")}</p>}
              {!!behind.length && (
                <button type="button" className="earlier" aria-expanded={showBehind} onClick={() => { setAllEarlier(!showBehind); if (showBehind) setChosen(null); }}>
                  {behindText}
                  <ChevronDown size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <div className="day-links">
            <button type="button" className="link-button" onClick={() => p.openCalendar()}>Zum Stundenplan <ArrowRight size={15} aria-hidden="true" /></button>
            {!nothing && <button type="button" className="btn btn-line" aria-label="Lernblock planen" onClick={p.createTask}><Plus size={16} aria-hidden="true" />Lernblock</button>}
          </div>
        </header>
        <DayFinish data={data} tasks={todays} date={date} />
        {homeless && <StudyNotice study={study} data={data} />}
        {lost && <StudyReceipt feedback={lost} title={data.topics.find((x) => x.id === lost.topicId)?.title} />}
        {!!day.length && (
          <section aria-label="Tagesablauf" className="rows">
            {day.filter((x) => showBehind || !behind.includes(x)).map((x) => x.row())}
          </section>
        )}
        {nothing && (
          <div className="day-empty">
            {!data.modules.length ? (
              <>
                <p>Lege zuerst dein erstes Modul an, dann seine Themen. Danach planst du hier, was wann dran ist.</p>
                <button type="button" className="btn btn-main" onClick={p.createModule}>Modul anlegen</button>
              </>
            ) : !data.topics.length ? (
              <>
                <p>Ein Lernblock gehört zu einem Thema, und noch hat kein Modul Themen.</p>
                <button type="button" className="btn btn-main" onClick={() => p.openModule(data.modules[0].id)}>Themen anlegen</button>
              </>
            ) : (
              <>
                <p>Ein Lernblock hat ein Thema, ein Ziel und eine Uhrzeit. Gelernt wird im Fachchat, hier steht, was dran ist.</p>
                <button type="button" className="btn btn-main" onClick={p.createTask}>Lernblock planen</button>
              </>
            )}
          </div>
        )}
        {!!upcoming.length && (
          <section aria-labelledby="next-heading" className="day-section">
            <h2 id="next-heading">Als Nächstes</h2>
            <div className="rows">{upcoming.map((t) => taskRow(t, "next"))}</div>
          </section>
        )}
        {!!late.length && (
          <section aria-labelledby="late-heading" className="day-section day-late">
            <h2 id="late-heading"><CalendarClock size={17} aria-hidden="true" />{lateHeading}</h2>
            <div className="rows">{lateShown.map((t) => taskRow(t, "late", !!lateDay))}</div>
            {late.length > LATE_VISIBLE && (
              <button type="button" className="link-button is-roomy" aria-expanded={allLate} onClick={() => setAllLate(!allLate)}>
                {allLate ? "Weniger anzeigen" : `${late.length - lateShown.length} weitere anzeigen`}
              </button>
            )}
          </section>
        )}
      </div>
      {!paneEmpty && <WeekPane data={data} openCalendar={p.openCalendar} />}
    </div>
  );
}
