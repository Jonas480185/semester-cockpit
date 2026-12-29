import "./local-only";
/** Pure unit tests for the learning session. Fictional preview data, no database, no network, no browser storage. */
import assert from "node:assert/strict";
import { createDemoSnapshot } from "../lib/demo/fixtures";
import type { Session } from "../lib/model";
import {
  arrival, closingPrompt, elapsedMinutes, existingFeedback, feedbackOperations, isEarlier, parseSession, sessionClock, sessionDate, sessionDay, sessionTarget, sessionTime,
  startSession, suggestedMinutes, validMinutes, type StudySession,
} from "../lib/study-session";
import { batchSchema, schemas } from "../lib/validation";

const RealDate = Date, fixed = new RealDate("2026-12-17T14:20:00+01:00").getTime();
globalThis.Date = class extends RealDate {
  constructor(...a: unknown[]) { super(...((a.length ? a : [fixed]) as [number])); }
  static now() { return fixed; }
} as DateConstructor;
const at = (time: string, day = "2026-12-17") => new Date(`${day}T${time}+01:00`);
const data = createDemoSnapshot("2026-12-17");
const task = data.tasks.find((t) => t.id === "t-db-sql-1")!;
const s = startSession(data, task, "fixed-id", at("14:20:50"));

// Start: remembers block, topic, fixed id and the feedback that already exists for the topic.
assert.deepEqual({ ...s, startedAt: undefined }, { taskId: task.id, topicId: "db-sql", sessionId: "fixed-id", startedAt: undefined, phase: "learning", known: ["s-db-sql-0"] });
assert.equal(sessionTime(s.startedAt), "14:20");
assert.equal(sessionDay(s), "2026-12-17");

// Reload: what was written comes back unchanged, in every phase.
for (const v of [s, { ...s, phase: "finishing", endedAt: at("14:57:10").toISOString() }, { ...s, phase: "waiting", minutes: 37 }, { ...s, phase: "waiting", minutes: null }])
  assert.deepEqual(parseSession(JSON.stringify(v)), v);
// Broken or foreign content is dropped, never repaired.
for (const raw of [null, "", "{", "null", "[]", "7", JSON.stringify({ ...s, taskId: "a b" }), JSON.stringify({ ...s, startedAt: "gestern" }), JSON.stringify({ ...s, phase: "pause" }), JSON.stringify({ ...s, known: "x" }), JSON.stringify({ ...s, sessionId: undefined })])
  assert.equal(parseSession(raw), null, String(raw));
assert.equal("minutes" in parseSession(JSON.stringify({ ...s, minutes: 9999 }))!, false);

// Minutes follow the clock on the wall: 14:20 to 14:57 is 37, whatever the seconds say.
assert.equal(elapsedMinutes(s, at("14:20:59")), 0);
assert.equal(elapsedMinutes(s, at("14:57:05")), 37);
assert.equal(elapsedMinutes({ ...s, endedAt: at("14:57:05").toISOString() }, at("16:00:00")), 37);
// One clock for the field and the way back. Unknown time stays unknown, a confirmed time replaces the measured one.
assert.deepEqual(sessionClock(s, at("14:57:05")), { time: "37\u00a0Min.", word: "gelernt", since: "seit 14:20" });
assert.deepEqual(sessionClock(s, at("14:20:59")), { time: "", word: "Du lernst", since: "seit 14:20" });
assert.equal(sessionClock(s, at("14:00:00")).time, "");
assert.equal(sessionClock({ ...s, phase: "waiting", minutes: 30 }, at("16:00:00")).time, "30\u00a0Min.");
assert.deepEqual(sessionClock({ ...s, phase: "waiting", minutes: null }, at("16:00:00")), { time: "", word: "Zeit unbekannt", since: "seit 14:20" });
// Suggestion only from 1 to 720 minutes, on the same day and with a start in the past.
const from = (time: string, day?: string): StudySession => ({ ...s, startedAt: at(time, day).toISOString() });
assert.equal(suggestedMinutes(from("08:00:00"), at("08:00:30")), null);
assert.equal(suggestedMinutes(from("08:00:00"), at("08:01:00")), 1);
assert.equal(suggestedMinutes(from("08:00:00"), at("20:00:00")), 720);
assert.equal(suggestedMinutes(from("08:00:00"), at("20:01:00")), null);
assert.equal(suggestedMinutes(from("14:20:00"), at("14:00:00")), null);
assert.equal(elapsedMinutes(from("14:20:00"), at("14:00:00")), null);
assert.equal(suggestedMinutes(from("23:50:00", "2026-12-16"), at("00:20:00")), null);
assert.ok(isEarlier(from("23:50:00", "2026-12-16"), at("00:20:00")));
assert.ok(!isEarlier(from("00:05:00"), at("00:20:00")));
// Ended yesterday, looked at today: still no measured time.
assert.equal(suggestedMinutes({ ...from("14:20:00", "2026-12-16"), endedAt: at("14:57:00", "2026-12-16").toISOString() }, at("09:00:00")), null);
assert.equal(sessionDate(from("14:20:00", "2026-12-16")), "2026-12-16");
assert.equal(sessionDate(from("14:20:00", "2026-12-18")), "2026-12-17");
assert.deepEqual([0, 1, 720, 721, 1.5, null].map(validMinutes), [false, true, true, false, false, false]);

// Recognition by unknown id, never by date or recordedAt.
const feedback = (extra: Partial<Session>): Session => ({ id: "neu", topicId: "db-sql", taskId: null, date: "2026-12-10", minutes: 37, notes: "", assistance: "mit Hilfe", difficulty: "", nextStep: "", recordedAt: "2026-12-01T00:00:00Z", ...extra });
const withFeedback = (...list: Session[]) => ({ ...data, sessions: [...data.sessions, ...list] });
assert.equal(arrival(data, s), null);
assert.equal(arrival(withFeedback(feedback({ taskId: task.id })), s)?.kind, "done");
assert.equal(arrival(withFeedback(feedback({})), s)?.kind, "likely");
assert.equal(arrival(withFeedback(feedback({ topicId: "math-lgs" })), s), null);
assert.equal(arrival(withFeedback(feedback({ id: "a" }), feedback({ id: "b", taskId: task.id })), s)?.feedback.id, "b");
// The own entry arrived although the answer was lost, even if it was filed under another block.
assert.equal(arrival(withFeedback(feedback({ id: "fixed-id", topicId: "math-lgs" })), s)?.kind, "done");
assert.equal(arrival(withFeedback(feedback({})), { ...s, known: [...s.known, "neu"] }), null);

// Deleted block: the topic remains. Deleted topic: nothing to save.
const noBlock = sessionTarget({ ...data, tasks: [] }, s);
assert.equal(noBlock.task, null); assert.equal(noBlock.topic?.id, "db-sql"); assert.equal(noBlock.module?.id, "demo-db");
assert.equal(sessionTarget({ ...data, topics: [] }, s).topic, null);

// One batch that the server schema accepts; the block only changes when it was ticked.
const value = { topicId: "db-sql", taskId: task.id, date: "2026-12-17", minutes: 0, notes: "", assistance: "unbekannt", difficulty: "", nextStep: "" };
for (const [finish, count] of [[undefined, 1], [task.id, 2]] as const) {
  const operations = feedbackOperations("fixed-id", value, finish);
  assert.equal(batchSchema.parse({ revision: 3, operations }).operations.length, count);
  assert.equal(schemas.sessions.parse(operations[0].data).id, "fixed-id");
}
assert.deepEqual(feedbackOperations("x", value, task.id)[1], { entity: "tasks", action: "update", id: task.id, data: { status: "erledigt" } });

// The closing text carries ids and a confirmed time, or says that it is unknown.
const known = closingPrompt(data, s, 37), unknown = closingPrompt(data, s, null);
for (const part of ['taskId="t-db-sql-1"', 'topicId="db-sql"', 'moduleId="demo-db"', "Gelernt: 37 Minuten, von mir bestätigt.", "semester_module_feedback", "completed:true nur"]) assert.ok(known.includes(part), part);
assert.ok(unknown.includes("Zeit unbekannt, bitte nicht schätzen") && !/\d+ Minuten/.test(unknown));
assert.ok(closingPrompt(data, s, 1).includes("1 Minute,"));
assert.ok(!closingPrompt({ ...data, tasks: [] }, s, 37).includes("completed"));

assert.equal(existingFeedback(data, "t-math-diff-0")?.minutes, 70);
assert.equal(existingFeedback(data, "t-math-diff-0", "s-math-diff-0"), null);
assert.equal(existingFeedback(data, null), null);
console.log("Study session rules: reload, midnight, limits, recognition, batch and closing text passed.");
