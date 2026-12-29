"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import {
  BookOpen,
  CalendarDays,
  ChevronRight,
  LayoutDashboard,
  Plug,
  RefreshCw,
} from "lucide-react";
import { today, type Session, type Snapshot, type Task } from "@/lib/model";
import type { Material } from "@/lib/material-model";
import type { Operation } from "@/lib/validation";
import { batchInput } from "@/lib/openapi";
import { calendarDay, cockpitView, type CockpitView } from "@/lib/cockpit-navigation";
import { clock, newWarnings, runningTask } from "@/lib/day-plan";
import { isStale, outcome } from "@/lib/edit-conflict";
import { canUndo, moveMessage, reversalOf, undoOperations, type Reversal } from "@/lib/reschedule";
import { arrival, feedbackOperations, isEarlier, sessionClock, sessionDate, sessionTarget, startSession, type StudySession } from "@/lib/study-session";
import { maybeStored, requestJson } from "@/lib/request";
import { formatDuration } from "@/lib/format-duration";
import { toneStyle } from "@/lib/color";
import { timeMinutes } from "@/lib/timetable";
import { Editor, type Edit, type EditEntity } from "./editor";
import { DailyView } from "./daily-view";
import { ModuleHome, moduleHref } from "./module-home";
import { DocumentArea, type DocumentListing } from "./document-area";
import { TechnicalPart } from "./agent-connections";
import { SignIn } from "./problem";
import type { StudyControl } from "./study-session";
import { readSession, saveSession, useStoredSession } from "./use-study-session";
const WaitingPlan = () => (
  <div className="tt is-waiting">
    <header className="tt-bar"><h1>Stundenplan</h1></header>
    <div className="loading is-plan" role="status">
      <span className="visually-hidden">Wird geladen</span>
      {[[1, 40, 72], [2, 168, 48], [3, 8, 96], [4, 104, 120], [5, 56, 72], [6, 184, 48]].map(([day, top, height]) => <i key={day} style={{ gridColumn: day, marginTop: top, height }} />)}
    </div>
  </div>
);
const Timetable = dynamic(() => import("./timetable").then((m) => m.Timetable), { loading: WaitingPlan });
const links = [
  { label: "Heute", icon: LayoutDashboard },
  { label: "Stundenplan", icon: CalendarDays },
  { label: "Module", icon: BookOpen },
  { label: "Agentenbereich", short: "Agenten", icon: Plug },
] as const;

function Brand({ onHome }: { onHome: () => void }) {
  return (
    <Link
      className="brand"
      href="?view=Heute"
      aria-label="semester, zu Heute"
      onClick={(e) => {
        e.preventDefault();
        onHome();
      }}
    >
      <Image src="/semester-mark.png" alt="" width={26} height={26} priority />
      <span>semester.</span>
    </Link>
  );
}

/** Way back to the learning session, otherwise to the block planned for right now. Never more than one, never on „Heute“. */
function RunningBlock({ data, now, session, onOpen }: { data: Snapshot; now: string; session: StudySession | null; onOpen: (taskId: string) => void }) {
  const planned = runningTask(data, now), target = session && sessionTarget(data, session);
  const task = target ? target.task : planned, topic = target ? target.topic : data.topics.find((t) => t.id === planned?.topicId);
  if (!topic) return null;
  const mod = data.modules.find((m) => m.id === topic.moduleId),
    gone = task && task.id === planned?.id ? timeMinutes(now) - timeMinutes(task.time) : 0,
    own = session && sessionClock(session),
    note = own ? (session!.phase === "waiting" ? "wartet" : own.time ? `${own.time} ${own.word}` : own.since) : `noch ${formatDuration(task!.minutes - gone)}`;
  return (
    <button
      type="button"
      className="running m"
      title={`${topic.title} · Zu Heute`}
      style={toneStyle(mod?.color)}
      aria-label={`${session ? (session.phase === "waiting" ? "Wartet auf Rückmeldung" : "Lernsitzung") : "Läuft gerade"}: ${topic.title}, ${mod?.title ?? ""}${session?.phase === "waiting" ? "" : `, ${note}`}. Zu Heute`}
      onClick={() => onOpen(task?.id ?? "")}
    >
      <b>{mod?.code}</b>
      <span>{topic.title}</span>
      <em>{note}</em>
      <ChevronRight size={16} aria-hidden="true" />
    </button>
  );
}

/** The frame of the view with quiet shapes, only when loading takes noticeable time. Nothing jumps when the data arrives. */
function Waiting({ view }: { view: CockpitView }) {
  const rows = (
    <div className={"loading" + (view === "Agentenbereich" ? " is-text" : "")} role="status">
      <span className="visually-hidden">Wird geladen</span>
      {[0, 1, 2].map((i) => (view === "Agentenbereich" ? <b key={i} /> : <div key={i} aria-hidden="true"><i /><span><b /><b /></span></div>))}
    </div>
  );
  if (view === "Heute")
    return (
      <div className="today is-waiting">
        <div className="day"><header className="day-head"><h1>Deine Lernblöcke heute</h1></header>{rows}</div>
        <div className="pane" />
      </div>
    );
  if (view === "Agentenbereich")
    return <div className="library is-waiting"><header className="library-heading"><h1>{view}</h1></header><div className="library-card">{rows}</div></div>;
  if (view === "Stundenplan") return <WaitingPlan />;
  return <div className="library modules is-waiting"><header className="library-heading"><h1>{view}</h1></header>{rows}</div>;
}
type Notice = { text: string; undo?: () => void };
const toMain = () => document.getElementById("main")?.focus({ preventScroll: true });
/** After an undo the keyboard goes on at the block that came back, in „Heute“ its row, in the timetable its block. */
const focusBlock = (ids: string[]) =>
  requestAnimationFrame(() => {
    const at = document.activeElement;
    if (at !== document.body && at?.id !== "main") return; // somebody has moved on
    const block = ids.map((id) => document.querySelector<HTMLElement>(`[data-ids~="${CSS.escape(id)}"] .tt-main, #block-${CSS.escape(id)} .row-head`)).find((el) => el);
    if (!block) return toMain();
    block.focus({ preventScroll: true });
    block.scrollIntoView({ block: "nearest" });
  });
/** A message rises above the actions of the open row, wherever these stand right now, and never covers them. */
function useClearOfActions(shown: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const toast = ref.current;
    if (!shown || !toast) return;
    const place = () => {
      toast.style.bottom = "";
      const actions = document.querySelector(".row.is-open .btn-main")?.closest(".row-actions")?.getBoundingClientRect(), own = toast.getBoundingClientRect();
      if (actions && actions.top < own.bottom + 8 && actions.bottom > own.top - 8 && actions.left < own.right && actions.right > own.left) toast.style.bottom = `${Math.round(innerHeight - actions.top + 12)}px`;
    };
    place();
    addEventListener("scroll", place, { passive: true });
    addEventListener("resize", place);
    return () => { removeEventListener("scroll", place); removeEventListener("resize", place); toast.style.bottom = ""; };
  }, [shown]);
  return ref;
}
/** Always in the page, so screen readers announce what appears in it. Stays while someone points at it or has focus in it. */
function Toast({ notice, clear }: { notice: Notice | null; clear: () => void }) {
  const [held, setHeld] = useState(false), place = useClearOfActions(notice);
  useEffect(() => {
    if (!notice || held) return;
    const timer = setTimeout(clear, notice.undo ? 10000 : 4000);
    return () => clearTimeout(timer);
  }, [notice, held, clear]);
  return (
    <div
      ref={place}
      role="status"
      className={"toast" + (notice?.undo ? " has-undo" : "")}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      {notice && <span>{notice.text}</span>}
      {notice?.undo && <button type="button" onClick={() => { setHeld(false); clear(); toMain(); notice.undo!(); }}>Rückgängig</button>}
    </div>
  );
}
/** Stays until it is closed. A failed undo keeps its offer here, so it is not lost with the connection. */
function Refused({ notice: { text, undo }, clear }: { notice: Notice; clear: () => void }) {
  return (
    <div ref={useClearOfActions(text)} role="alert" className="toast is-refused">
      <span>{text} <SignIn text={text} /></span>
      {undo && <button type="button" onClick={() => { clear(); toMain(); undo(); }}>Rückgängig</button>}
      <button type="button" onClick={clear}>Schließen</button>
    </div>
  );
}
const onToday = () => cockpitView(new URLSearchParams(location.search).get("view")) === "Heute";
export default function Cockpit({
  timetableEnabled = false,
}: {
  timetableEnabled?: boolean;
}) {
  const [data, setData] = useState<Snapshot | null>(null),
    [revision, setRevision] = useState(0),
    [view, setView] = useState<CockpitView>("Heute");
  const [moduleId, setModuleId] = useState<string | null>(null),
    [topicId, setTopicId] = useState<string | null>(null),
    [documentId, setDocumentId] = useState<string | null>(null),
    [edit, setEdit] = useState<Edit | null>(null),
    [calendarDate, setCalendarDate] = useState<string | null>(null),
    [calendarMarks, setCalendarMarks] = useState<string[]>([]),
    [requested, setRequested] = useState<string | null>(null),
    [now, setNow] = useState(clock);
  const [error, setError] = useState(""),
    [refused, setRefused] = useState<Notice | null>(null),
    [notice, setNotice] = useState<Notice | null>(null),
    [receipt, setReceipt] = useState<StudyControl["receipt"]>(null),
    [reloading, setReloading] = useState(false),
    [busy, setBusy] = useState(false);
  const [listing, setListing] = useState<DocumentListing>({
      documents: [],
      pendingFeedback: [],
    }),
    [documentsReady, setDocumentsReady] = useState(false),
    [documentError, setDocumentError] = useState(""),
    [materials, setMaterials] = useState<Material[]>([]),
    [materialError, setMaterialError] = useState("");
  const current = useRef<{ data: Snapshot | null; revision: number }>({
      data,
      revision,
    }),
    lock = useRef(false);
  const session = useStoredSession();
  const notify = useCallback((text: string) => setNotice({ text }), []);
  const readDocuments = useCallback(async () => {
    try {
      const result = await requestJson<DocumentListing>(
        "/api/v1/documents?includeContent=1",
      );
      setListing(result);
      setDocumentsReady(true);
      setDocumentError("");
    } catch (e) {
      setDocumentError((e as Error).message);
    }
  }, []);
  const refresh = useCallback(async () => {
    const snapshot = await requestJson<{ data: Snapshot; revision: number }>(
      "/api/v1/snapshot",
    );
    // A slow background request must not bring back the state from before the last save.
    if (current.current.data && snapshot.revision < current.current.revision)
      return { data: current.current.data, revision: current.current.revision };
    setData(snapshot.data);
    setRevision(snapshot.revision);
    current.current = snapshot;
    // The feedback of the running session has arrived, from the Fachchat or from this page: the session ends by itself.
    const open = readSession(), found = open && arrival(snapshot.data, open);
    if (open && found?.kind === "done") {
      saveSession(null);
      setReceipt({ taskId: open.taskId, feedback: found.feedback });
      if (!onToday() || !snapshot.data.tasks.some((t) => t.id === open.taskId)) notify("Rückmeldung gespeichert.");
    }
    await Promise.all([
      readDocuments(),
      requestJson<{ data: Material[] }>("/api/materials")
        .then((r) => {
          setMaterials(r.data);
          setMaterialError("");
        })
        .catch((e) => setMaterialError(e.message)),
    ]);
    return snapshot;
  }, [readDocuments, notify]);
  useEffect(() => {
    let live = true;
    requestJson("/api/setup", { method: "POST" })
      .then(() => {
        if (live) return refresh();
      })
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [refresh]);
  useEffect(() => {
    const readLocation = () => {
      const params = new URLSearchParams(location.search),
        raw = params.get("view"),
        normal = cockpitView(raw);
      setView(normal);
      setModuleId(normal === "Module" ? params.get("modul") : null);
      setTopicId(normal === "Module" ? params.get("thema") : null);
      setDocumentId(normal === "Agentenbereich" ? params.get("datei") : null);
      setCalendarDate(normal === "Stundenplan" ? calendarDay(params.get("tag")) : null);
      setRequested(null);
      if (raw && raw !== normal) {
        params.set("view", normal);
        history.replaceState(null, "", "?" + params.toString());
      }
    };
    readLocation();
    window.addEventListener("popstate", readLocation);
    return () => window.removeEventListener("popstate", readLocation);
  }, []);
  useEffect(() => {
    const onFocus = () => {
      setNow(clock()); // after a night in the lid the time has to match the new day at once
      if (!lock.current) refresh().catch(() => {});
    };
    window.addEventListener("focus", onFocus);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") onFocus();
    }, 15000);
    return () => {
      window.removeEventListener("focus", onFocus);
      clearInterval(timer);
    };
  }, [refresh]);
  useEffect(() => {
    const timer = setInterval(() => setNow(clock()), 30_000);
    return () => clearInterval(timer);
  }, []);
  // The receipt was seen: after any way out of „Heute“, also browser back, the next block is open again.
  useEffect(() => (view === "Heute" ? () => setReceipt(null) : undefined), [view]);
  const clearNotice = useCallback(() => setNotice(null), []);
  const focusMain = () => requestAnimationFrame(toMain);
  const navigate = (next: CockpitView) => {
    setView(next);
    setModuleId(null);
    setTopicId(null);
    setDocumentId(null);
    setCalendarDate(null);
    setCalendarMarks([]);
    setRequested(null);
    history.pushState(null, "", "?view=" + encodeURIComponent(next));
    window.scrollTo({ top: 0 });
    focusMain();
  };
  const openCalendar = (day?: string, blocks: string[] = []) => {
    navigate("Stundenplan");
    setCalendarMarks(blocks);
    if (!day) return;
    setCalendarDate(day);
    history.replaceState(null, "", "?view=Stundenplan&tag=" + day);
  };
  const openBlock = (id: string) => {
    navigate("Heute");
    setRequested(id || null);
  };
  const openModule = (id: string | null, topic?: string) => {
    setView("Module");
    setModuleId(id);
    setTopicId(topic ?? null);
    history.pushState(null, "", id ? moduleHref(id, topic) : "?view=Module");
    window.scrollTo({ top: 0 });
    focusMain();
  };
  const openDocument = (id: string) => {
    setView("Agentenbereich");
    setDocumentId(id);
    history.pushState(null, "", "?view=Agentenbereich&datei=" + encodeURIComponent(id));
    window.scrollTo({ top: 0 });
  };
  const write = useCallback(
    async (
      operations: Operation[],
      message = "Gespeichert.",
      expectedRevision?: number,
      idempotencyKey?: string,
      reason?: string,
      moduleScope?: string,
      /** An agent repeats with its own key, so it gets the answer of the server unchanged. */
      verbatim = false,
    ) => {
      if (lock.current) throw new Error("Ein Speichervorgang läuft bereits.");
      lock.current = true;
      setBusy(true);
      setError("");
      setRefused(null);
      const before = current.current.data;
      try {
        const result = await requestJson<{ planningWarnings?: string[] }>(
          "/api/v1/batch",
          {
            method: "POST",
            headers: {
              "Idempotency-Key": idempotencyKey || crypto.randomUUID(),
            },
            body: JSON.stringify({
              revision: expectedRevision ?? current.current.revision,
              operations,
              ...(reason ? { reason } : {}),
              ...(moduleScope ? { moduleScope } : {}),
            }),
          },
        );
        // Saved is saved: if only the reload fails, the next one brings the new state.
        await refresh().catch((e) => setError((e as Error).message));
        const fresh = before && newWarnings(before, result.planningWarnings ?? []).length;
        // „Heute“ shows the new hint itself, right next to what was changed.
        notify(fresh && !onToday() ? `${message.replace(/\.$/, "")}. Neuer Hinweis in „Heute“.` : message);
        return result;
      } catch (e) {
        const now = await refresh().catch(() => null);
        // Only the answer was lost: the change is already there. A clear refusal stays one.
        if (!verbatim && maybeStored(e) && now && outcome(now.data, operations) === "stored") {
          notify(message);
          return { revision: now.revision };
        }
        // An open dialog keeps the input and shows the reason itself.
        const text = (e as Error).message;
        if (!document.querySelector("dialog[open]")) setRefused({ text: isStale(text) ? "Der Stand hat sich inzwischen geändert und ist jetzt neu geladen. Bitte noch einmal versuchen." : text });
        throw e;
      } finally {
        lock.current = false;
        setBusy(false);
      }
    },
    [refresh, notify],
  );
  /** Undo is a write of its own, and only while the block still lies where it was put. */
  const undo = async (reversal: Reversal, reason: string) => {
    try {
      const fresh = await refresh(), state = canUndo(fresh.data, reversal);
      if (state !== "free") return notify(state === "changed" ? "Der Block wurde inzwischen geändert." : "Der alte Platz ist inzwischen belegt.");
      await write(undoOperations(reversal), "Rückgängig gemacht.", fresh.revision, undefined, reason);
    } catch (e) {
      // Nothing was put back, so the offer stays as long as it still fits. The write may have reported the reason already.
      const again = canUndo(current.current.data!, reversal) === "free" ? () => void undo(reversal, reason) : undefined;
      return setRefused((shown) => ({ text: shown?.text ?? (e as Error).message, undo: again }));
    }
    focusBlock(reversal.map((r) => r.id));
  };
  const move = async (operations: Operation[], message: string, expectedRevision: number | undefined, reason: string, undoReason = "Verschieben rückgängig gemacht") => {
    const before = current.current.data!;
    await write(operations, message, expectedRevision, undefined, reason);
    const after = current.current.data!, reversal = reversalOf(before, after, operations);
    if (canUndo(after, reversal) === "free") setNotice((n) => ({ text: n?.text ?? message, undo: () => void undo(reversal, undoReason) }));
  };
  // Preserve the existing browser tool contract alongside the authenticated REST/MCP API.
  useEffect(() => {
    type Input = {
      idempotencyKey?: string;
      revision?: number;
      operations: Operation[];
      reason?: string;
      moduleScope?: string;
    };
    type Context = {
      registerTool: (
        tool: unknown,
        options: { signal: AbortSignal },
      ) => unknown;
    };
    const context = (document as Document & { modelContext?: Context })
      .modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    const register = (tool: unknown) => {
      try {
        Promise.resolve(
          context.registerTool(tool, { signal: lifecycle.signal }),
        ).catch(() => {});
      } catch {}
    };
    register({
      name: "semester_read",
      description: "Read the same semester data and revision as this UI.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: async (input: Record<string, unknown>) => {
        if (!input || Object.keys(input).length)
          throw new Error("No arguments expected");
        return refresh();
      },
    });
    register({
      name: "semester_write_batch",
      description:
        "Save existing learning/calendar records atomically; current revision and stable key required. Canonical subject knowledge belongs in Markdown, not legacy status percentages.",
      inputSchema: {
        ...batchInput,
        properties: {
          ...batchInput.properties,
          idempotencyKey: { type: "string", minLength: 8, maxLength: 100 },
        },
        required: [...batchInput.required, "idempotencyKey"],
      },
      annotations: { readOnlyHint: false, untrustedContentHint: true },
      execute: async (input: Input) => {
        if (
          !input ||
          typeof input.idempotencyKey !== "string" ||
          !Number.isInteger(input.revision)
        )
          throw new Error("Revision and idempotencyKey required");
        return write(
          input.operations,
          "Änderungen des Agenten gespeichert.",
          input.revision,
          input.idempotencyKey,
          input.reason,
          input.moduleScope,
          true,
        );
      },
    });
    return () => lifecycle.abort();
  }, [refresh, write]);
  const form = (
    entity: EditEntity,
    value?: Edit["value"],
    defaults?: Edit["defaults"],
  ) => {
    if (!data) return;
    // New entries keep one id across retries, so a lost answer can never create a second one.
    setEdit({ entity, value, defaults, revision, newId: value ? undefined : crypto.randomUUID() });
  };
  const likely = data && session ? arrival(data, session) : null;
  const target = data && session ? sessionTarget(data, session) : null;
  const earlier = !!session && isEarlier(session);
  const study: StudyControl = {
    session,
    earlier,
    likely: likely?.kind === "likely" ? likely.feedback : null,
    receipt,
    busy,
    start: (taskId) => {
      const task = data?.tasks.find((t) => t.id === taskId);
      setReceipt(null);
      return !!data && !!task && saveSession(startSession(data, task, crypto.randomUUID()));
    },
    finish: () => session && saveSession({ ...session, phase: "finishing", endedAt: new Date().toISOString() }),
    resume: () => session && saveSession({ ...session, phase: "learning", endedAt: undefined, minutes: undefined }),
    confirm: (minutes) => session && saveSession({ ...session, phase: "waiting", minutes }),
    discard: () => {
      if (!session) return;
      saveSession(null);
      setNotice({ text: "Sitzung verworfen.", undo: () => { if (!readSession()) saveSession(session); } });
    },
    enter: (minutes) =>
      session && target?.topic &&
      setEdit({ entity: "sessions", newId: session.sessionId, revision, defaults: { topicId: target.topic.id, taskId: target.task?.id ?? null, minutes: minutes ?? 0, date: sessionDate(session) } }),
    adopt: (feedback: Session) => {
      if (!session) return;
      // Linked to the block it ends the session like any other; feedback of another block stays as it is.
      if (!feedback.taskId && target?.task?.topicId === feedback.topicId)
        return void write([{ entity: "sessions", action: "update", id: feedback.id, data: { taskId: session.taskId } }], "Rückmeldung übernommen.", undefined, undefined, "Rückmeldung dem Lernblock zugeordnet").catch(() => {});
      saveSession(null);
      setReceipt({ taskId: session.taskId, feedback });
    },
    ignore: (feedback) => session && saveSession({ ...session, known: [...session.known, feedback.id] }),
  };
  const editTask = (t: Task) => form("tasks", t);
  const moveTask = (t: Task) =>
    setEdit({ entity: "tasks", value: t, revision, move: true });
  const reload = async () => {
    if (reloading || lock.current) return;
    setReloading(true);
    try {
      await refresh();
      setError("");
      setNotice(current => current?.undo ? current : { text: "Semester neu geladen." });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReloading(false);
    }
  };
  const waiting = listing.pendingFeedback.length;
  const waitingText = `${waiting === 1 ? "1 Rückmeldung wartet" : `${waiting} Rückmeldungen warten`} auf Dateipflege`;
  return (
    <div className="app-shell" data-view={view}>
      <a className="skip-link" href="#main">
        Zum Inhalt springen
      </a>
      <header className="topbar">
        <Brand onHome={() => navigate("Heute")} />
        {data && view !== "Heute" && <RunningBlock data={data} now={now} session={earlier || !target?.topic ? null : session} onOpen={openBlock} />}
        {data && (
          <button type="button" className="btn btn-icon btn-quiet reload" aria-label="Neu laden" title="Neu laden" aria-busy={reloading} aria-disabled={reloading || busy} onClick={reload}>
            <RefreshCw size={16} strokeWidth={1.9} aria-hidden="true" />
          </button>
        )}
      </header>
      <div className="dock">
        <nav aria-label="Hauptnavigation">
          {links.map((link) => {
            const { label, icon: Icon } = link, dot = label === "Agentenbereich" && waiting > 0;
            return (
              <button
                type="button"
                key={label}
                aria-current={view === label ? "page" : undefined}
                aria-label={dot ? `${label}, ${waitingText}` : "short" in link ? label : undefined}
                title={dot ? waitingText : undefined}
                onClick={() => navigate(label)}
              >
                <span className="dock-icon">
                  <Icon strokeWidth={1.75} aria-hidden="true" />
                  {dot && <i className="dock-dot" />}
                </span>
                {"short" in link ? <><span className="only-wide">{label}</span><span className="only-narrow">{link.short}</span></> : <span>{label}</span>}
              </button>
            );
          })}
        </nav>
      </div>
      <div className="main-shell">
        <main id="main" tabIndex={-1}>
          {/* First in the page content: after a move the focus is here, so the next Tab reaches „Rückgängig“ in time. */}
          <Toast notice={refused ? null : notice} clear={clearNotice} />
          {refused && (
            <Refused notice={refused} clear={() => setRefused(null)} />
          )}
          {error && (
            <div role="alert" className={"load-error" + (data ? "" : " is-page")}>
              {!data && <h1>Dein Semester konnte nicht geladen werden</h1>}
              <p>{error}</p>
              <button
                type="button"
                className={data ? "link-button" : "btn btn-main"}
                onClick={() =>
                  refresh()
                    .then(() => setError(""))
                    .catch((e) => setError(e.message))
                }
              >
                Erneut versuchen
              </button>
              <a className={data ? "link-button" : "btn btn-line"} href="/login">Anmelden</a>
              {data && (
                <button type="button" className="link-button" onClick={() => setError("")}>
                  Schließen
                </button>
              )}
            </div>
          )}
          {!data && !error && <Waiting view={view} />}
          {data && (
            <>
              {view === "Heute" && (
                <DailyView
                  key={requested ?? "heute"}
                  data={data}
                  listing={listing}
                  materials={materials}
                  materialError={materialError}
                  reloadMaterials={refresh}
                  now={now}
                  study={study}
                  notify={notify}
                  requested={requested}
                  editTask={editTask}
                  moveTask={moveTask}
                  finishTask={(t) =>
                    void move([{ entity: "tasks", action: "update", id: t.id, data: { status: "erledigt" } }], "Block als bearbeitet gespeichert.", undefined, "Nach der Rückmeldung als bearbeitet markiert", "Block wieder geöffnet")
                      .catch(() => {})
                      // An earlier block leaves the page with the button that was just pressed. From the start of the content, „Rückgängig“ is one Tab away.
                      .then(() => requestAnimationFrame(() => { if (document.activeElement === document.body) toMain(); }))
                  }
                  editSession={(t) =>
                    form("sessions", undefined, {
                      topicId: t.topicId,
                      taskId: t.id,
                      minutes: 0,
                    })
                  }
                  openModule={openModule}
                  openDocument={(id) => { openDocument(id); focusMain(); }}
                  openCalendar={openCalendar}
                  createTask={() => form("tasks")}
                  createModule={() => form("modules")}
                />
              )}
              {view === "Stundenplan" && (
                <Timetable
                  key={calendarDate ?? "heute"}
                  startDate={calendarDate ?? undefined}
                  marked={calendarMarks}
                  data={data}
                  revision={revision}
                  busy={busy}
                  now={now}
                  write={write}
                  move={move}
                  editTask={editTask}
                  moveTask={moveTask}
                  openInToday={(t) => openBlock(t.id)}
                  createModule={() => form("modules")}
                  openModule={openModule}
                  eventsEnabled={timetableEnabled}
                />
              )}
              {view === "Module" && (
                <ModuleHome
                  data={data}
                  revision={revision}
                  listing={listing}
                  documentStatus={{ ready: documentsReady, error: documentError, reload: readDocuments }}
                  materials={materials}
                  now={now}
                  moduleId={moduleId}
                  topicId={topicId}
                  openModule={openModule}
                  openDocument={(id) => { openDocument(id); focusMain(); }}
                  openTask={(t) => (t.date <= today() ? openBlock(t.id) : openCalendar(t.date))}
                  form={form}
                  refresh={refresh}
                />
              )}
              {view === "Agentenbereich" && (
                <DocumentArea
                  listing={listing}
                  ready={documentsReady}
                  modules={data.modules}
                  lastActivity={[...data.sessions].sort((a, b) => b.date.localeCompare(a.date))[0]?.date}
                  error={documentError}
                  selectedId={documentId}
                  onSelect={openDocument}
                  reload={() => void readDocuments()}
                >
                  <TechnicalPart
                    revision={revision}
                    data={data}
                    reload={refresh}
                    notify={notify}
                  />
                </DocumentArea>
              )}
            </>
          )}
        </main>
      </div>
      {edit && data && (
        <Editor
          edit={edit}
          data={data}
          busy={busy}
          onClose={() => setEdit(null)}
          onSave={async (value, reason, { latest, finishTask } = {}) => {
            const id = edit.value?.id ?? edit.newId ?? crypto.randomUUID();
            const operations: Operation[] = edit.value
              ? [{ entity: edit.entity, action: "update", id, data: value }]
              : edit.entity === "sessions"
                ? feedbackOperations(id, value, finishTask)
                : [{ entity: edit.entity, action: "create", data: { ...value, id } }];
            // Changes stick to the state that was opened; a new entry overwrites nothing and uses the current one.
            const expected = edit.value && !latest ? edit.revision : undefined;
            if (edit.move) {
              const task = edit.value as Task, topic = data.topics.find((t) => t.id === task.topicId), mod = data.modules.find((m) => m.id === topic?.moduleId);
              const name = !mod ? "Lernblock" : mod.title.length > 32 ? mod.code : mod.title;
              await move(operations, moveMessage(name, task, { ...task, ...value }), expected, reason);
            } else {
              const message = edit.entity === "sessions" ? "Rückmeldung gespeichert." : "Gespeichert.";
              const save = (ops: Operation[]) => write(ops, message, expected, undefined, reason);
              await save(operations).catch((e) => {
                // An earlier attempt had arrived after all, but the input has changed since: bring the entry up to date.
                if (outcome(current.current.data!, operations) !== "differs") throw e;
                return save(operations.map((op) => (op.action === "create" ? { entity: op.entity, action: "update", id, data: value } : op)));
              });
            }
            setEdit(null);
            if (edit.entity === "modules" && !edit.value) openModule(id);
            // „Rückgängig“ stands first in the page content, so it is one Tab away while the message lasts.
            else if (edit.move) focusMain();
            // The button that opened the dialog may be gone.
            else requestAnimationFrame(() => { if (document.activeElement === document.body) focusMain(); });
          }}
        />
      )}
    </div>
  );
}
