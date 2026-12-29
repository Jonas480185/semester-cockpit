import { today, type Session, type Snapshot, type Task } from "./model";
import { feedbackOrder } from "./study-planning-core";
import { formatDuration } from "./format-duration";
import type { Operation } from "./validation";

/**
 * Die Lernsitzung: Beginn, Zeitvorschlag, Abschlusstext und das Erkennen der
 * Rückmeldung. Sie liegt nur auf diesem Gerät. Gemessene Zeit ist immer ein
 * änderbarer Vorschlag, unbekannte Zeit bleibt unbekannt.
 */
export const SESSION_KEY = "semester.lernsitzung";
export type StudyPhase = "learning" | "finishing" | "waiting";
export type StudySession = {
  taskId: string;
  topicId: string;
  /** Moment the session began, ISO. */
  startedAt: string;
  /** Moment „Fertig“ was pressed; the suggestion no longer grows after it. */
  endedAt?: string;
  /** Fixed id of the entry written by hand, so a lost answer never creates a second one. */
  sessionId: string;
  /** Feedback that already existed at the start. Everything else is new. */
  known: string[];
  phase: StudyPhase;
  /** Time confirmed by the user, null when it is unknown. Only set while waiting. */
  minutes?: number | null;
};

export const MAX_MINUTES = 720;
const ID = /^[a-zA-Z0-9_-]{1,100}$/;
const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const isMoment = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));
export const validMinutes = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= MAX_MINUTES;

/** Anything that is not exactly a session is dropped, whoever wrote it. */
export function parseSession(raw: string | null): StudySession | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Record<string, unknown> | null;
    if (!v || typeof v !== "object") return null;
    if (![v.taskId, v.topicId, v.sessionId].every(isId) || !isMoment(v.startedAt)) return null;
    if (!["learning", "finishing", "waiting"].includes(v.phase as string)) return null;
    if (!Array.isArray(v.known) || !v.known.every((x) => typeof x === "string")) return null;
    return {
      taskId: v.taskId as string, topicId: v.topicId as string, sessionId: v.sessionId as string, startedAt: v.startedAt,
      known: v.known as string[], phase: v.phase as StudyPhase,
      ...(isMoment(v.endedAt) ? { endedAt: v.endedAt } : {}),
      ...(v.minutes === null || validMinutes(v.minutes) ? { minutes: v.minutes as number | null } : {}),
    };
  } catch {
    return null;
  }
}

export const startSession = (data: Snapshot, task: Task, id: string, at = new Date()): StudySession => ({
  taskId: task.id, topicId: task.topicId, sessionId: id, startedAt: at.toISOString(), phase: "learning",
  known: data.sessions.filter((s) => s.topicId === task.topicId || s.taskId === task.id).map((s) => s.id),
});

const berlin = (moment: Date | string, options: Intl.DateTimeFormatOptions, locale = "de-DE") =>
  new Intl.DateTimeFormat(locale, { ...options, timeZone: "Europe/Berlin" }).format(new Date(moment));
export const sessionDay = (s: StudySession) => berlin(s.startedAt, {}, "sv-SE");
export const sessionTime = (moment: string) => berlin(moment, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** A session from an earlier day is offered quietly instead of being continued. */
export const isEarlier = (s: StudySession, at = new Date()) => sessionDay(s) < berlin(at, {}, "sv-SE");

/** Minutes between the two readings of the clock, so „seit 14:20“ at 14:57 is 37. Null when the clock went back. */
export function elapsedMinutes(s: StudySession, at = new Date()) {
  const minute = (m: Date) => Math.floor(m.getTime() / 60000);
  const n = minute(s.endedAt ? new Date(s.endedAt) : at) - minute(new Date(s.startedAt));
  return n < 0 ? null : n;
}
/**
 * The one clock of a session, the same in the subject field and in the way back: "37 Min. gelernt", below "seit 13:43".
 * No number in the first minute, when the clock went back, or when the user said the time is unknown.
 */
export function sessionClock(s: StudySession, at = new Date()) {
  const n = s.phase === "waiting" ? s.minutes ?? null : elapsedMinutes(s, at), since = `seit ${sessionTime(s.startedAt)}`;
  return { time: n ? formatDuration(n) : "", word: n ? "gelernt" : s.phase === "waiting" ? "Zeit unbekannt" : "Du lernst", since };
}
/** Only a plausible measurement is offered: 1 to 720 minutes, begun and ended on one day. */
export function suggestedMinutes(s: StudySession, at = new Date()) {
  const n = elapsedMinutes(s, at), end = s.endedAt ? new Date(s.endedAt) : at;
  return validMinutes(n) && !isEarlier(s, end) && !isEarlier(s, at) ? n : null;
}

export type Arrival = { kind: "done" | "likely"; feedback: Session };
/** New feedback is recognised by its unknown id. The same block ends the session, only the same topic asks first. */
export function arrival(data: Snapshot, s: StudySession): Arrival | null {
  const own = data.sessions.find((x) => x.id === s.sessionId);
  if (own) return { kind: "done", feedback: own };
  const fresh = data.sessions.filter((x) => !s.known.includes(x.id)).sort(feedbackOrder);
  const block = fresh.find((x) => x.taskId === s.taskId);
  if (block) return { kind: "done", feedback: block };
  const topic = fresh.find((x) => x.topicId === s.topicId);
  return topic ? { kind: "likely", feedback: topic } : null;
}

/** What the session can still refer to. Without its block the feedback belongs to the topic, without the topic there is none. */
export function sessionTarget(data: Snapshot, s: StudySession) {
  const task = data.tasks.find((t) => t.id === s.taskId) ?? null;
  const topic = data.topics.find((t) => t.id === (task?.topicId ?? s.topicId)) ?? null;
  return { task: topic ? task : null, topic, module: data.modules.find((m) => m.id === topic?.moduleId) ?? null };
}

/** One batch: the feedback, and the finished block only when it was ticked. */
export const feedbackOperations = (id: string, value: Record<string, unknown>, finishTask?: string): Operation[] => [
  { entity: "sessions", action: "create", data: { ...value, id } },
  ...(finishTask ? [{ entity: "tasks" as const, action: "update" as const, id: finishTask, data: { status: "erledigt" } }] : []),
];

/** Text that asks the Fachchat to store the feedback. The time is confirmed or named as unknown, never guessed. */
export function closingPrompt(data: Snapshot, s: StudySession, minutes: number | null) {
  const { task, topic, module: mod } = sessionTarget(data, s);
  const time = minutes ? `Gelernt: ${minutes} ${minutes === 1 ? "Minute" : "Minuten"}, von mir bestätigt.` : "Zeit unbekannt, bitte nicht schätzen und minutes weglassen.";
  return [
    `Ich bin mit dieser Lerneinheit fertig. Bitte speichere jetzt die Rückmeldung mit semester_module_feedback.`,
    [
      `Fach: ${mod?.title ?? ""} (moduleId="${mod?.id ?? ""}")`,
      `Thema: ${topic?.title ?? ""} (topicId="${topic?.id ?? s.topicId}")`,
      task ? `Lernblock: ${task.title} (taskId="${task.id}")` : "Der Lernblock existiert nicht mehr, bitte ohne taskId speichern.",
      `Datum: ${sessionDay(s)}`,
      time,
    ].join("\n"),
    `Ergänze aus unserem Gespräch den Hilfebedarf (assistance), was schwierig war (difficulty) und den nächsten Schritt (nextStep). Frag mich, wenn dir dazu etwas fehlt. ${task ? "Setze completed:true nur, wenn der Block vollständig bearbeitet ist; sonst bleibt er offen. " : ""}Bearbeitet heißt nicht beherrscht.`,
    `Pflege im selben Aufruf die Fachdatei über document mit aktueller expectedVersion. Lies danach semester_module_context erneut und nenne mir die gespeicherte feedbackId und den nächsten Schritt.`,
  ].join("\n\n");
}

/** The feedback a block already has, so nobody saves the same session twice without noticing. */
export const existingFeedback = (data: Snapshot, taskId: string | null | undefined, ownId?: string) =>
  (taskId && data.sessions.filter((s) => s.taskId === taskId && s.id !== ownId).sort(feedbackOrder)[0]) || null;

export const sessionDate = (s: StudySession) => (sessionDay(s) > today() ? today() : sessionDay(s));
