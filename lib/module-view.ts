import { mastered, today, type Module, type Snapshot, type Task, type Test, type Topic } from "./model";
import { latestTopicFeedback, taskOrder, topicOrder, topicStage } from "./study-planning-core";
import { timeMinutes } from "./timetable";
import { dayName, daysBetween } from "./day-plan";

/** Reine Ableitungen für „Module“. Der Stand kommt unverändert aus topicStage und mastered. */

/** Segment im Balken: bestätigt, bearbeitet ohne Nachweis, offen. */
export type TopicState = "confirmed" | "worked" | "open";
export type TopicLine = {
  topic: Topic;
  state: TopicState;
  /** Where the topic stands, in words. Never says mastered without the evidence rule. */
  standing: string;
  /** Only when status and self-test disagree. */
  hint?: string;
  next: Task | null;
  test: Test | null;
};

export const topicState = (data: Snapshot, topic: Topic): TopicState => {
  const stage = topicStage(data, topic);
  return stage === "selbstständig bestätigt" ? "confirmed" : stage === "bearbeitet" ? "worked" : "open";
};
/** Same order as the evidence rule in mastered(): the newest test decides. */
export const latestTest = (data: Snapshot, topicId: string) =>
  data.tests
    .filter((t) => t.topicId === topicId)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || b.id.localeCompare(a.id))[0] ?? null;

/** The block whose window is not over yet; otherwise the latest one that is still open. */
export function nextOpenBlock(data: Snapshot, topicIds: Set<string>, now: string, date = today()): Task | null {
  const open = data.tasks.filter((t) => t.status === "offen" && topicIds.has(t.topicId)).sort(taskOrder);
  return open.find((t) => !isOver(t, now, date)) ?? open.at(-1) ?? null;
}
export const isOver = (t: Task, now: string, date = today()) =>
  t.date < date || (t.date === date && timeMinutes(t.time) + t.minutes <= timeMinutes(now));
/** "Heute, 14:00"; a passed window is named, not judged. */
export const blockWhen = (t: Task, now: string, date = today()) =>
  `${dayName(t.date, date)}, ${t.time}${isOver(t, now, date) ? ", noch offen" : ""}`;

export function topicLine(data: Snapshot, topic: Topic, now: string, date = today()): TopicLine {
  const state = topicState(data, topic), test = latestTest(data, topic.id);
  const passed = !!test && test.independent && test.score >= 80;
  const line = { topic, state, test, next: nextOpenBlock(data, new Set([topic.id]), now, date) };
  if (state === "confirmed") return { ...line, standing: `Selbstständig bestätigt, ${test!.score} %` };
  const hint =
    passed ? "Test bestanden. Als bestätigt zählt das Thema, wenn du es auf „sicher“ setzt."
      : topic.status === "sicher" ? "Auf „sicher“ gesetzt. Als bestätigt zählt es erst mit einem Selbsttest ab 80 % ohne Hilfe."
        : undefined;
  const standing =
    state === "open" ? (topic.status === "nicht begonnen" ? "Noch nicht begonnen" : topic.status === "sicher" ? "Selbsttest fehlt" : "In Arbeit, noch keine Rückmeldung")
      : test ? `Selbsttest ${test.score} %${test.independent ? "" : " mit Hilfe"}, Nachweis offen`
        : latestTopicFeedback(data, topic.id)?.assistance === "mit Hilfe" ? "Mit Hilfe bearbeitet, Nachweis offen"
          : "Bearbeitet, Nachweis offen";
  return { ...line, standing, hint };
}

/** Every topic exactly once: treated ones (confirmed first), then what is still open. */
export function topicGroups(data: Snapshot, moduleId: string, now: string, date = today()) {
  const lines = data.topics.filter((t) => t.moduleId === moduleId).sort(topicOrder).map((t) => topicLine(data, t, now, date));
  const of = (state: TopicState) => lines.filter((l) => l.state === state);
  return { treated: [...of("confirmed"), ...of("worked")], open: of("open") };
}
export function topicCounts(data: Snapshot, moduleId: string) {
  const topics = data.topics.filter((t) => t.moduleId === moduleId);
  const states = topics.map((t) => topicState(data, t));
  return { total: topics.length, confirmed: topics.filter((t) => mastered(data, t)).length, worked: states.filter((s) => s === "worked").length };
}

/** Next exam first, then modules without a date, then exams that are over. */
export function byExam(modules: Module[], date = today()) {
  const rank = (m: Module) => (!m.examDate ? 1 : m.examDate < date ? 2 : 0);
  return modules
    .map((m, i) => ({ m, i }))
    .sort((a, b) => rank(a.m) - rank(b.m) || (a.m.examDate ?? "").localeCompare(b.m.examDate ?? "") || a.i - b.i)
    .map((x) => x.m);
}
export function examIn(examDate: string | null, date = today()) {
  if (!examDate) return "Klausurtermin offen";
  const n = daysBetween(date, examDate);
  return n < 0 ? "Klausur vorbei" : n === 0 ? "Klausur heute" : n === 1 ? "Klausur morgen" : `Klausur in ${n} Tagen`;
}

/** Modules whose name matches, and modules with a matching topic; the topic is named so the hit is explained. */
export function searchModules(data: Snapshot, modules: Module[], query: string): { module: Module; topic?: Topic }[] {
  const q = query.trim().toLocaleLowerCase("de");
  if (!q) return modules.map((module) => ({ module }));
  return modules.flatMap((module) => {
    if (`${module.title} ${module.code}`.toLocaleLowerCase("de").includes(q)) return [{ module }];
    const topic = data.topics.filter((t) => t.moduleId === module.id).sort(topicOrder).find((t) => t.title.toLocaleLowerCase("de").includes(q));
    return topic ? [{ module, topic }] : [];
  });
}
