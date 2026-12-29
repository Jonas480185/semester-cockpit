import "./local-only";
/** Pure unit tests for the derivations behind "Module". Fictional preview data, no database, no network. */
import assert from "node:assert/strict";
import { createDemoSnapshot } from "../lib/demo/fixtures";
import { blockWhen, byExam, examIn, searchModules, topicCounts, topicGroups, topicLine } from "../lib/module-view";
import { mastered, type Snapshot, type Test } from "../lib/model";

const day = "2026-12-17", now = "14:20";
const base = createDemoSnapshot(day);
/** One topic with exactly the given evidence. */
const withTopic = (status: Snapshot["topics"][number]["status"], tests: Partial<Test>[] = [], extra: Partial<Snapshot> = {}) => {
  const topic = { ...base.topics[0], id: "x", moduleId: "m", status };
  const data: Snapshot = {
    ...base, topics: [topic], tasks: [], sessions: [], gaps: [], ...extra,
    tests: tests.map((t, i) => ({ id: "t" + i, topicId: "x", date: "2026-12-10T10:00:00Z", score: 90, independent: true, notes: "", ...t })),
  };
  return { data, line: topicLine(data, topic, now, day) };
};

// Evidence rule: 80 % without help and status "sicher", decided by the newest test.
assert.equal(withTopic("sicher", [{ score: 80 }]).line.state, "confirmed");
assert.equal(withTopic("sicher", [{ score: 80 }]).line.standing, "Selbstständig bestätigt, 80 %");
assert.equal(withTopic("sicher", [{ score: 79 }]).line.state, "worked");
assert.equal(withTopic("sicher", [{ score: 79 }]).line.standing, "Selbsttest 79 %, Nachweis offen");
assert.match(withTopic("sicher", [{ score: 79 }]).line.hint!, /erst mit einem Selbsttest ab 80 % ohne Hilfe/);
assert.equal(withTopic("sicher", [{ score: 95, independent: false }]).line.standing, "Selbsttest 95 % mit Hilfe, Nachweis offen");
assert.equal(withTopic("sicher", [{ score: 95 }, { score: 60, date: "2026-12-12T10:00:00Z" }]).line.standing, "Selbsttest 60 %, Nachweis offen");
// A passed test alone does not confirm: the status is never set automatically.
assert.equal(withTopic("in Arbeit", [{ score: 88 }]).line.state, "worked");
assert.match(withTopic("in Arbeit", [{ score: 88 }]).line.hint!, /^Test bestanden\./);

// A finished block or a feedback is work, not evidence.
const task = { ...base.tasks[0], id: "b", topicId: "x" };
const done = withTopic("in Arbeit", [], { tasks: [{ ...task, status: "erledigt" }] }).line;
assert.deepEqual([done.state, done.standing, done.next], ["worked", "Bearbeitet, Nachweis offen", null]);
assert.equal(withTopic("in Arbeit", [], { sessions: [{ ...base.sessions[0], topicId: "x", assistance: "mit Hilfe" }] }).line.standing, "Mit Hilfe bearbeitet, Nachweis offen");
assert.equal(withTopic("in Arbeit").line.standing, "In Arbeit, noch keine Rückmeldung");
assert.equal(withTopic("nicht begonnen").line.standing, "Noch nicht begonnen");
assert.equal(withTopic("sicher").line.state, "open");
assert.match(withTopic("sicher").line.hint!, /^Auf „sicher“ gesetzt\./);

// Every topic exactly once, the counts agree with the groups and with mastered().
for (const m of base.modules) {
  const g = topicGroups(base, m.id, now, day), all = [...g.treated, ...g.open], c = topicCounts(base, m.id);
  const ids = all.map((l) => l.topic.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...ids].sort(), base.topics.filter((t) => t.moduleId === m.id).map((t) => t.id).sort());
  assert.deepEqual([g.treated.length, all.length], [c.confirmed + c.worked, c.total]);
  assert.equal(c.confirmed, base.topics.filter((t) => t.moduleId === m.id && mastered(base, t)).length);
}
assert.deepEqual(topicGroups(base, "demo-db", now, day).treated.map((l) => l.state), ["confirmed", "worked", "worked"]);

// Next block: the running or coming one, otherwise the open one that was missed, in neutral words.
const at = (date: string, time: string, id = time) => ({ ...task, id, date, time, minutes: 60, status: "offen" as const });
const next = (...tasks: Snapshot["tasks"]) => { const l = withTopic("in Arbeit", [], { tasks }).line; return l.next && blockWhen(l.next, now, day); };
assert.equal(next(at(day, "09:00"), at(day, "14:00"), at("2026-12-18", "09:00")), "Heute, 14:00");
assert.equal(next(at(day, "09:00"), at("2026-12-18", "10:00")), "Morgen, 10:00");
assert.equal(next(at("2026-12-15", "10:00")), "Dienstag, 10:00, noch offen");
assert.equal(next(), null);

// Order and wording of exams.
const exam = (id: string, examDate: string | null) => ({ ...base.modules[0], id, examDate });
assert.deepEqual(byExam([exam("vorbei", "2026-12-01"), exam("offen", null), exam("spät", "2027-02-01"), exam("heute", day)], day).map((m) => m.id), ["heute", "spät", "offen", "vorbei"]);
assert.deepEqual([null, day, "2026-12-18", "2026-12-29", "2026-12-16"].map((d) => examIn(d, day)), ["Klausurtermin offen", "Klausur heute", "Klausur morgen", "Klausur in 12 Tagen", "Klausur vorbei"]);

// Search names the topic only when the module itself does not match.
const hits = (q: string) => searchModules(base, base.modules, q).map((h) => [h.module.code, h.topic?.title ?? ""]);
assert.deepEqual(hits("integral"), [["MAT", "Integralrechnung"]]);
assert.deepEqual(hits("db"), [["DB", ""]]);
assert.equal(hits("  ").length, base.modules.length);
assert.deepEqual(hits("xyz"), []);
console.log("module-view: ok");
