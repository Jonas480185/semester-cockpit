import "./local-only";
// Local only. No live mode, env files, Supabase calls or persistent database.
import assert from "node:assert/strict";
import { mock } from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { today, offsetDate, monday, type Snapshot } from "../lib/model";
import { timetableBlocks, overlaps, layoutBlocks } from "../lib/timetable";
import { timetableEventSchema } from "../lib/timetable-validation";
import { berlinInstant } from "../lib/timetable-time";
import { proposeWeek } from "../lib/planner";
import { weekSummary } from "../lib/study-planning";
const fixture: Snapshot = {
  modules: [{ id: "m", title: "Rechnungswesen", code: "RW", color: "#6955d8", credits: 5, examDate: null, target: 70 }],
  topics: [{ id: "t", moduleId: "m", title: "PRIVATE LEARNING CONTENT", status: "nicht begonnen", priority: 3, relevance: 3, lastPracticed: null }],
  tasks: [], tests: [], gaps: [], sessions: [], reviews: [], deadlines: [], plans: [], history: [],
  timetableEvents: [{ id: "lecture", moduleId: "m", kind: "Vorlesung", date: "2026-10-19", time: "10:00", minutes: 90, location: "R1", intervalWeeks: 1, until: "2026-11-30", exceptions: [] }],
};
let checks = 0;
function check(ok: unknown, label: string) { assert.ok(ok, label); checks++; console.log("PASS", label); }
const before = JSON.stringify(fixture);
let blocks = timetableBlocks(fixture, "2026-10-19", "2026-11-03");
check(blocks.length === 3 && blocks.every(b => b.start.endsWith("T10:00") && b.end.endsWith("T11:30")), "weekly recurrence keeps wall time across DST");
fixture.timetableEvents![0].intervalWeeks = 2;
check(timetableBlocks(fixture, "2026-10-19", "2026-11-03").length === 2, "fortnightly recurrence");
fixture.timetableEvents![0].intervalWeeks = 1;
fixture.timetableEvents![0].exceptions = [{ originalDate: "2026-10-19", date: "2026-11-05", time: "14:00", minutes: 60, location: "R2", cancelled: false }, { originalDate: "2026-10-26", date: "2026-10-26", time: "10:00", minutes: 90, location: "R1", cancelled: true }];
check(timetableBlocks(fixture, "2026-10-19", "2026-10-27").length === 0, "moved/cancelled occurrences are not duplicated");
blocks = timetableBlocks(fixture, "2026-11-05", "2026-11-06");
check(blocks.length === 1 && blocks[0].id === "lecture@2026-10-19" && blocks[0].location === "R2", "moved exception appears outside original window with stable identity");
check(!timetableEventSchema.safeParse({ ...fixture.timetableEvents![0], exceptions: [...fixture.timetableEvents![0].exceptions, fixture.timetableEvents![0].exceptions[0]] }).success, "duplicate exceptions rejected");
check(!timetableEventSchema.safeParse({ ...fixture.timetableEvents![0], date: "2026-02-30" }).success, "invalid calendar dates rejected");
Object.assign(fixture, JSON.parse(before));
fixture.tasks.push({ id: "task", topicId: "t", title: "PRIVATE TASK CONTENT", date: "2026-10-19", time: "10:30", minutes: 60, status: "offen", kind: "Lernen", priority: 3 });
blocks = timetableBlocks(fixture, "2026-10-19", "2026-10-20");
check(blocks[1].title === "Rechnungswesen" && !JSON.stringify(blocks).includes("PRIVATE"), "learning projection exposes only module names");
check(overlaps(blocks[0], blocks[1]) && layoutBlocks(blocks).get(blocks[0].id)?.cols === 2, "overlapping blocks receive separate columns");
check(!overlaps({ start: "2026-10-19T08:00", end: "2026-10-19T10:00" }, blocks[0]), "adjacent intervals do not conflict");
fixture.tasks[0].time = "23:30";
check(timetableBlocks(fixture, "2026-10-20", "2026-10-21").some(b => b.end === "2026-10-20T00:30"), "overnight task remains visible on following day");

// Informational lectures must remain visible without reserving study time.
const informational = structuredClone(fixture);
Object.assign(informational.timetableEvents![0], { attendance: "information", title: "Vorlesung ohne Besuch", notes: "Nur Information" });
check(timetableBlocks(informational, "2026-10-19", "2026-10-20").find(b => b.sourceId === "lecture")?.blocksPlanning === false, "informational lecture does not occupy planning time");

check(berlinInstant("2026-10-19T10:00") === "2026-10-19T08:00:00.000Z" && berlinInstant("2026-10-26T10:00") === "2026-10-26T09:00:00.000Z", "Berlin recurrence resolves both autumn offsets");
check(berlinInstant("2026-03-23T10:00") === "2026-03-23T09:00:00.000Z" && berlinInstant("2026-03-30T10:00") === "2026-03-30T08:00:00.000Z", "Berlin recurrence resolves both spring offsets");
check(berlinInstant("2026-10-25T02:30") === "2026-10-25T00:30:00.000Z", "ambiguous autumn time chooses earlier instant");
check(!timetableEventSchema.safeParse({ ...fixture.timetableEvents![0], date: "2026-03-29", time: "02:30", intervalWeeks: 0, until: null }).success, "nonexistent spring start rejected");
check(!timetableEventSchema.safeParse({ ...fixture.timetableEvents![0], date: "2026-03-29", time: "01:30", minutes: 60, intervalWeeks: 0, until: null }).success, "nonexistent spring end rejected");
check(!timetableEventSchema.safeParse({ ...fixture.timetableEvents![0], date: "2026-03-22", time: "02:30", until: "2026-04-05" }).success, "future DST gap in a series rejected");
check(timetableEventSchema.safeParse({ ...fixture.timetableEvents![0], date: "2026-03-22", time: "02:30", until: "2026-04-05", exceptions: [{ originalDate: "2026-03-29", date: "2026-03-29", time: "02:30", minutes: 90, location: "", cancelled: true }] }).success, "explicit cancellation permits a DST gap slot");
check(!timetableEventSchema.safeParse({ ...fixture.timetableEvents![0], timezone: "UTC" }).success, "unsupported timezone rejected rather than silently shifted");

mock.module("next/headers", { namedExports: { cookies: async () => ({ getAll: () => [], set: () => {} }) } });
const engine = await PGlite.create();
await engine.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE SQL STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;");
const migrations = (await readdir("supabase/migrations")).filter(f => f.endsWith(".sql")).sort();
const timetableMigration = migrations.find(f => f.endsWith("_timetable.sql"));
assert.ok(timetableMigration, "versioned timetable migration exists");
for (const file of migrations.filter(f => f !== timetableMigration && !f.endsWith("_timetable_details.sql"))) await engine.exec(await readFile("supabase/migrations/" + file, "utf8"));
const socket = new PGLiteSocketServer({ db: engine, host: "127.0.0.1", port: 54327, maxConnections: 1 });
await socket.start();
process.env.DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:54327/postgres";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-publishable-key";
delete process.env.COCKPIT_TIMETABLE_ENABLED;
const { initialize, snapshot, mutate, db, hash } = await import("../lib/server");
const { databasePool } = await import("../lib/postgres");
databasePool().options.max = 1;
const mcp = await import("../app/api/mcp/route");
const rest = await import("../app/api/v1/[[...path]]/route");
const owner = "local-timetable-qa", other = "local-timetable-other";
const auth = { owner, actor: "QA", browser: false, scope: "read-write" }, token = "sem_timetable_test", read = "sem_timetable_read";
async function batch(operations: unknown[], extra: object = {}) {
  return mutate(auth, { revision: (await snapshot(owner)).revision, reason: "QA", operations, ...extra }, crypto.randomUUID());
}
async function rpc(method: string, params: unknown = {}, secret = token) {
  const response = await mcp.POST(new Request("http://cockpit.test/api/mcp", { method: "POST", headers: { authorization: "Bearer " + secret, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }));
  return response.json();
}
try {
  await initialize(owner); await initialize(other);
  check((await snapshot(owner)).data.timetableEvents?.length === 0, "disabled snapshot works without new table");
  for (const [secret, scope] of [[token, "read-write"], [read, "read"]]) await db().batch([db().prepare('INSERT INTO tokens (id,"ownerId",name,hash,scope,"createdAt","expiresAt",revoked) VALUES (?,?,?,?,?,?,?,0)').bind(secret, owner, "QA", await hash(secret), scope, new Date().toISOString(), "2099-01-01T00:00:00Z")]);
  check(!(await rpc("tools/list")).result.tools.some((t: { name: string }) => t.name === "semester_timetable"), "disabled MCP does not advertise calendar tool");
  await assert.rejects(batch([{ entity: "timetableEvents", action: "create", data: fixture.timetableEvents![0] }]), { status: 404 }); checks++;
  await engine.exec(await readFile("supabase/migrations/" + timetableMigration, "utf8"));
  await engine.exec(await readFile("supabase/migrations/20261006102431_timetable_details.sql", "utf8"));
  process.env.COCKPIT_TIMETABLE_ENABLED = "1";
  const day = today(), week = monday(day);
  await batch([{ entity: "modules", action: "create", data: fixture.modules[0] }, { entity: "topics", action: "create", data: fixture.topics[0] }, { entity: "plans", action: "create", data: { id: "budget", moduleId: "m", title: "QA", startDate: week, endDate: offsetDate(week, 6), targetMinutes: 180, notes: "" } }, { entity: "plans", action: "create", data: { id: "total", moduleId: null, title: "QA", startDate: week, endDate: offsetDate(week, 6), targetMinutes: 180, notes: "" } }]);
  const event = { ...fixture.timetableEvents![0], date: day, time: "09:00", until: offsetDate(day, 90), exceptions: [] };
  const body = { revision: (await snapshot(owner)).revision, operations: [{ entity: "timetableEvents", action: "create", data: event }] }, key = crypto.randomUUID();
  await mutate(auth, body, key);
  check((await mutate(auth, body, key)).replayed === true, "event creation retry is idempotent");
  check((await snapshot(other)).data.timetableEvents?.length === 0, "events isolated by owner");
  check(weekSummary((await snapshot(owner)).data, week, "m").planned === 0, "lectures do not consume learning budgets");
  await assert.rejects(batch([{ entity: "timetableEvents", action: "update", id: event.id, data: { location: "other" } }], { moduleScope: "m" }), { status: 403 }); checks++;
  const task = { ...fixture.tasks[0], date: day, time: "09:30" };
  const rev = (await snapshot(owner)).revision;
  await assert.rejects(batch([{ entity: "tasks", action: "create", data: task }], { moduleScope: "m" }), { status: 409 });
  check((await snapshot(owner)).revision === rev && (await snapshot(owner)).data.tasks.length === 0, "colliding learning write rejected atomically");
  task.time = "11:00";
  await batch([{ entity: "tasks", action: "create", data: task }], { moduleScope: "m" });
  const saved = (await snapshot(owner)).data.tasks[0];
  await batch([{ entity: "tasks", action: "update", id: task.id, data: { time: "12:00" } }], { moduleScope: "m" });
  check(JSON.stringify({ ...saved, time: "12:00" }) === JSON.stringify((await snapshot(owner)).data.tasks[0]), "moving task preserves ID, topic and learning contents");
  await assert.rejects(batch([{ entity: "tasks", action: "update", id: task.id, data: { minutes: 240 } }], { moduleScope: "m" }), { status: 409 }); checks++;
  await assert.rejects(mutate(auth, { ...body, operations: [{ entity: "timetableEvents", action: "update", id: event.id, data: { location: "R2" } }] }, crypto.randomUUID()), { status: 409 }); checks++;
  const exception = { originalDate: day, date: offsetDate(day, 9), time: "14:00", minutes: 60, location: "Changed", cancelled: false };
  await batch([{ entity: "timetableEvents", action: "update", id: event.id, data: { exceptions: [exception] } }]);
  check((await snapshot(owner)).data.timetableEvents![0].exceptions[0].location === "Changed", "JSON exceptions persist and reload");
  const response = await rpc("tools/call", { name: "semester_timetable", arguments: { from: offsetDate(day, 9), to: offsetDate(day, 10), moduleId: "m" } }, read);
  check(!response.result.isError && JSON.parse(response.result.content[0].text).blocks.some((b: { id: string }) => b.id === "lecture@" + day), "read-only agent reads moved occurrence through MCP");
  const denied = await rpc("tools/call", { name: "semester_write_batch", arguments: { ...body, idempotencyKey: crypto.randomUUID() } }, read);
  check(denied.error || denied.result?.isError, "read-only agent cannot write");
  const invalid = await rpc("tools/call", { name: "semester_timetable", arguments: { from: day, to: offsetDate(day, 63) } }, read);
  check(invalid.result.isError, "unbounded calendar query rejected");
  const request = new Request(`http://cockpit.test/api/v1/timetable?from=${day}&to=${offsetDate(day, 14)}`, { headers: { authorization: "Bearer " + read } });
  const r = await rest.GET(request, { params: Promise.resolve({ path: ["timetable"] }) });
  check(r.status === 200 && !(await r.text()).includes("PRIVATE"), "REST calendar projection hides contents");
  await assert.rejects(mutate({ ...auth, scope: "read" }, body, key), { status: 403 }); checks++;
  check((await engine.query<{ enabled: boolean }>("SELECT relrowsecurity AS enabled FROM pg_class WHERE oid = 'semester.\"timetableEvents\"'::regclass")).rows[0].enabled, "table has RLS");
  for (const role of ["anon", "authenticated"]) {
    await engine.exec("SET ROLE " + role);
    try { await assert.rejects(engine.query('SELECT * FROM semester."timetableEvents"'), /permission denied/); checks++; }
    finally { await engine.exec("RESET ROLE"); }
  }
  const planning = (await snapshot(owner)).data;
  planning.timetableEvents = [{ ...event, date: monday(offsetDate(day, 7)), intervalWeeks: 0, until: null }];
  planning.tasks = []; planning.plans = planning.plans.map(p => ({ ...p, startDate: planning.timetableEvents![0].date, endDate: offsetDate(planning.timetableEvents![0].date, 6) }));
  const proposal = proposeWeek(planning, planning.timetableEvents[0].date);
  const nonblockingPlanning = structuredClone(planning);
  nonblockingPlanning.timetableEvents![0].attendance = "information";
  check(proposeWeek(nonblockingPlanning, nonblockingPlanning.timetableEvents![0].date).tasks.some(t => t.time === "09:00"), "planner starts around 09:00 during nonvisited lecture");
  nonblockingPlanning.timetableEvents![0].attendance = "tentative";
  check(proposeWeek(nonblockingPlanning, nonblockingPlanning.timetableEvents![0].date).tasks.some(t => t.time === "09:00"), "planner leaves unconfirmed groups free");
  const lectures = timetableBlocks({ ...planning, tasks: [] }, planning.timetableEvents[0].date, offsetDate(planning.timetableEvents[0].date, 7));
  check(proposal.tasks.length > 0 && !timetableBlocks({ ...planning, tasks: proposal.tasks }, planning.timetableEvents[0].date, offsetDate(planning.timetableEvents[0].date, 7)).filter(b => b.kind === "Lernzeit").some(b => lectures.some(l => overlaps(b, l))), "week proposal skips lecture slots");
  // Complete MCP round-trip with synthetic examples, never live semester writes.
  async function calendarWrite(operations: unknown[], revision?: number, idempotencyKey = crypto.randomUUID()) {
    return rpc("tools/call", { name: "semester_timetable_write", arguments: { revision: revision ?? (await snapshot(owner)).revision, idempotencyKey, operations, reason: "Isolierter Kalender-Test" } });
  }
  const discovered = (await rpc("tools/list")).result.tools;
  const writerSchema = discovered.find((t: { name: string }) => t.name === "semester_timetable_write").inputSchema;
  check((writerSchema.properties.operations.items.oneOf ?? writerSchema.properties.operations.items.anyOf).length === 3, "advertised writer documents create/update/delete payloads");
  check(discovered.find((t: { name: string }) => t.name === "semester_list").inputSchema.properties.entity.enum.includes("timetableEvents") && discovered.find((t: { name: string }) => t.name === "semester_write_batch").inputSchema.properties.operations.items.properties.entity.enum.includes("timetableEvents"), "generic MCP contracts advertise the same calendar entity");
  const listed = JSON.parse((await rpc("tools/call", { name: "semester_list", arguments: { entity: "timetableEvents" } })).result.content[0].text);
  check(listed.schema.properties.attendance.enum.includes("tentative") && listed.schema.properties.timezone.enum[0] === "Europe/Berlin", "calendar list exposes complete writable schema");
  const single = { ...event, id: "oneoff", title: "Einzeltermin", notes: "Kein dauerhafter Besuch", attendance: "attend", timezone: "Europe/Berlin", date: "2026-10-12", time: "08:00", minutes: 120, intervalWeeks: 0, until: null };
  const revision = (await snapshot(owner)).revision, writeKey = crypto.randomUUID();
  const createdReply = await calendarWrite([{ action: "create", data: single }], revision, writeKey);
  const receipt = JSON.parse(createdReply.result.content[0].text);
  check(!createdReply.result.isError && receipt.savedCalendar[0].record.notes === single.notes && receipt.savedCalendar[0].revision === receipt.revision, "MCP create confirms exact committed calendar data and revision");
  const repeated = JSON.parse((await calendarWrite([{ action: "create", data: single }], revision, writeKey)).result.content[0].text);
  check(repeated.replayed && repeated.revision === receipt.revision && (await snapshot(owner)).data.timetableEvents!.filter(e => e.id === "oneoff").length === 1, "MCP retry returns persisted receipt without duplicates or revision increment");
  const conflictReply = await calendarWrite([{ action: "create", data: { ...single, title: "Different" } }], revision, writeKey);
  check(conflictReply.result.isError && JSON.parse(conflictReply.result.content[0].text).status === 409, "MCP rejects reuse of key for a different calendar payload");
  const stale = await calendarWrite([{ action: "update", id: "oneoff", data: { location: "R2" } }], revision);
  check(stale.result.isError && JSON.parse(stale.result.content[0].text).status === 409, "MCP rejects stale calendar revisions");
  const readRange = () => rpc("tools/call", { name: "semester_timetable", arguments: { from: "2026-10-12", to: "2026-10-19" } });
  const afterCreate = JSON.parse((await readRange()).result.content[0].text);
  check(afterCreate.events.find((e: { id: string }) => e.id === "oneoff").title === single.title && afterCreate.blocks.some((b: { id: string; startUtc: string }) => b.id === "oneoff@2026-10-12" && b.startUtc === "2026-10-12T06:00:00.000Z"), "MCP read after write returns the UI event with stable ID and UTC instant");
  const unauthorizedWrite = await rpc("tools/call", { name: "semester_timetable_write", arguments: { revision: receipt.revision, idempotencyKey: crypto.randomUUID(), operations: [{ action: "delete", id: "oneoff" }] } }, read);
  check(unauthorizedWrite.error || unauthorizedWrite.result?.isError, "read-only token cannot use calendar writer");
  await db().batch([db().prepare('INSERT INTO tokens (id,"ownerId",name,hash,scope,"createdAt","expiresAt",revoked) VALUES (?,?,?,?,?,?,?,0)').bind("other", other, "QA", await hash("sem_other_calendar"), "read-write", new Date().toISOString(), "2099-01-01T00:00:00Z")]);
  const otherRead = await rpc("tools/call", { name: "semester_timetable", arguments: { from: "2026-10-12", to: "2026-10-19" } }, "sem_other_calendar");
  check(JSON.parse(otherRead.result.content[0].text).events.length === 0, "MCP range reading is isolated by token owner");
  const otherWrite = await rpc("tools/call", { name: "semester_timetable_write", arguments: { revision: (await snapshot(other)).revision, idempotencyKey: crypto.randomUUID(), operations: [{ action: "delete", id: "oneoff" }] } }, "sem_other_calendar");
  check(otherWrite.result.isError && JSON.parse(otherWrite.result.content[0].text).status === 404, "other user cannot delete an event by known ID");
  const invalidOwner = await calendarWrite([{ action: "update", id: "oneoff", data: { ownerId: other } }]);
  check(invalidOwner.result.isError, "calendar payload cannot override authenticated owner");
  const invalidModule = await calendarWrite([{ action: "create", data: { ...single, id: "missing-module", moduleId: "other-owner-module" } }]);
  check(invalidModule.result.isError && !(await snapshot(owner)).data.timetableEvents!.some(e => e.id === "missing-module"), "unknown or foreign module references roll back calendar writes");
  const atomicRevision = (await snapshot(owner)).revision;
  const invalidAtomic = await calendarWrite([{ action: "update", id: "oneoff", data: { title: "Must roll back" } }, { action: "create", data: { ...single, id: "bad-atomic", moduleId: "missing" } }]);
  check(invalidAtomic.result.isError && (await snapshot(owner)).revision === atomicRevision && (await snapshot(owner)).data.timetableEvents!.find(e => e.id === "oneoff")!.title === single.title, "invalid calendar batch leaves data and revision intact");
  const legacyReceipt = await rpc("tools/call", { name: "semester_write_batch", arguments: { revision: atomicRevision, idempotencyKey: crypto.randomUUID(), operations: [{ entity: "timetableEvents", action: "update", id: "oneoff", data: { location: "Hörsaal" } }] } });
  check(JSON.parse(legacyReceipt.result.content[0].text).savedCalendar[0].record.location === "Hörsaal", "existing generic writer confirms calendar updates too");
  await batch([{ entity: "modules", action: "create", data: { ...fixture.modules[0], id: "other-module", title: "Anderes Fach" } }]);
  await calendarWrite([{ action: "create", data: { ...single, id: "other-module-event", moduleId: "other-module", time: "16:00" } }]);
  const filtered = JSON.parse((await rpc("tools/call", { name: "semester_timetable", arguments: { from: "2026-10-12", to: "2026-10-13", moduleId: "m" } })).result.content[0].text);
  check(!filtered.events.some((e: { id: string }) => e.id === "other-module-event") && filtered.occupied.some((b: { id: string }) => b.id === "other-module-event@2026-10-12"), "module-filtered reading still reserves attendance in all modules");
  const generatedInput = [{ action: "create", data: { ...single, id: undefined } }];
  const generatedRevision = (await snapshot(owner)).revision, generatedKey = crypto.randomUUID();
  const generated = JSON.parse((await calendarWrite(generatedInput, generatedRevision, generatedKey)).result.content[0].text);
  const generatedRetry = JSON.parse((await calendarWrite(generatedInput, generatedRevision, generatedKey)).result.content[0].text);
  check(generated.savedCalendar[0].id === generatedRetry.savedCalendar[0].id && generatedRetry.replayed, "server-generated IDs remain stable on lost-response retry");
  await calendarWrite([{ action: "delete", id: generated.savedCalendar[0].id }]);
  const series = { ...single, id: "se", title: "SE", date: "2026-10-13", time: "14:00", location: "M1", intervalWeeks: 1, until: "2026-11-10" };
  await calendarWrite([{ action: "create", data: series }]);
  const holiday = { originalDate: "2026-10-20", date: "2026-10-20", time: "14:00", minutes: 120, location: "M1", cancelled: true, notes: "Ferien" };
  const moved = { originalDate: "2026-10-27", date: "2026-11-05", time: "10:00", minutes: 120, location: "R2", cancelled: false, title: "SE verlegt", attendance: "information", notes: "Kein Besuch" };
  await calendarWrite([{ action: "update", id: "se", data: { exceptions: [holiday, moved] } }]);
  const cancelled = JSON.parse((await rpc("tools/call", { name: "semester_timetable", arguments: { from: "2026-10-20", to: "2026-10-21", includeCancelled: true } })).result.content[0].text);
  check(cancelled.blocks.some((b: { id: string; cancelled: boolean; blocksPlanning: boolean }) => b.id === "se@2026-10-20" && b.cancelled && !b.blocksPlanning) && !cancelled.occupied.some((b: { id: string }) => b.id === "se@2026-10-20"), "holiday cancellation is readable and does not occupy learning time");
  const movedReply = JSON.parse((await rpc("tools/call", { name: "semester_timetable", arguments: { from: "2026-11-05", to: "2026-11-06" } })).result.content[0].text);
  check(movedReply.events.some((e: { id: string }) => e.id === "se") && movedReply.blocks.some((b: { id: string; title: string; notes: string; blocksPlanning: boolean }) => b.id === "se@2026-10-27" && b.title === "SE verlegt" && b.notes === "Kein Besuch" && !b.blocksPlanning), "moved instance exposes overridden metadata outside original window");
  await calendarWrite([{ action: "update", id: "se", data: { title: "SE gesamte Serie", location: "M2" } }]);
  check((await snapshot(owner)).data.timetableEvents!.find(e => e.id === "se")!.exceptions.length === 2, "series patch preserves existing holiday and moved exceptions");
  const invalidException = await calendarWrite([{ action: "update", id: "se", data: { exceptions: [{ ...holiday, originalDate: "2026-10-21" }] } }]);
  check(invalidException.result.isError && (await snapshot(owner)).data.timetableEvents!.find(e => e.id === "se")!.exceptions.length === 2, "invalid recurrence slot rolls back without losing exceptions");
  const restCancelled = await rest.GET(new Request("http://cockpit.test/api/v1/timetable?from=2026-10-20&to=2026-10-21&includeCancelled=true", { headers: { authorization: "Bearer " + read } }), { params: Promise.resolve({ path: ["timetable"] }) });
  check(restCancelled.status === 200 && (await restCancelled.json()).blocks.some((b: { id: string }) => b.id === "se@2026-10-20"), "REST supports explicit cancellation query");
  // Supplied attendance scenarios remain synthetic and retain all learning data.
  const scenarioEvents = [
    { ...single, id: "course-once", title: "Zweiter Einzeltermin", time: "10:00" },
    { ...series, id: "course-a-info", title: "Kurs A", date: "2026-10-12", time: "08:00", attendance: "information" },
    { ...series, id: "course-b-info", title: "Kurs B", date: "2026-10-12", time: "10:00", attendance: "information" },
    { ...series, id: "se-friday", date: "2026-10-16" },
    { ...series, id: "late-a", title: "Später Kurs", date: "2026-10-22", location: "Raum B" },
    { ...series, id: "late-b", title: "Später Kurs", date: "2026-10-24", location: "Raum B" },
    { ...series, id: "se-group", kind: "Übung", date: "2026-10-19", time: "12:00", location: "Raum C", attendance: "tentative", notes: "Beginn offen" },
    { ...series, id: "tutorial", kind: "Übung", date: "2026-10-20", time: "12:00", attendance: "tentative", notes: "Beginn offen" },
  ];
  await calendarWrite(scenarioEvents.map(data => ({ action: "create", data })));
  const scenario = (await snapshot(owner)).data;
  const firstWeek = timetableBlocks(scenario, "2026-10-12", "2026-10-19");
  check(!firstWeek.some(b => b.kind === "Übung"), "exercises stay absent before their first date");
  check(!firstWeek.some(b => b.title === "Später Kurs") && timetableBlocks(scenario, "2026-10-22", "2026-10-25").filter(b => b.title === "Später Kurs").length === 2, "a series never appears before its first date");
  const later = timetableBlocks(scenario, "2026-10-19", "2026-10-26");
  check(later.filter(b => b.attendance === "tentative").length === 2 && later.filter(b => ["course-a-info", "course-b-info"].includes(b.sourceId)).every(b => !b.blocksPlanning), "tentative groups and nonvisited lecture series stay visible without blocking");
  check(later.every(b => b.sourceId !== "oneoff" && b.sourceId !== "course-once"), "one-off participation never creates a continued attendance series");
  const projectionRead = JSON.parse((await rpc("tools/call", { name: "semester_timetable", arguments: { from: "2026-10-19", to: "2026-10-26", moduleId: "m" } })).result.content[0].text);
  check(projectionRead.occupied.every((b: { id: string }) => !["course-a-info", "course-b-info", "se-group", "tutorial"].some(id => b.id.startsWith(id + "@"))), "MCP occupied intervals exclude all nonvisits and suggestions");
  // Runtime-relative slots exercise backend collision checks without changing budgets.
  const freeDay = offsetDate(day, 2);
  await calendarWrite([{ action: "create", data: { ...single, id: "info-slot", date: freeDay, time: "09:00", attendance: "information" } }]);
  const plansBefore = JSON.stringify((await snapshot(owner)).data.plans);
  await batch([{ entity: "tasks", action: "create", data: { ...task, id: "info-study", date: freeDay, time: "09:00", minutes: 30 } }]);
  check((await snapshot(owner)).data.tasks.some(t => t.id === "info-study"), "backend permits a learning block during an informational lecture");
  await batch([{ entity: "tasks", action: "delete", id: "info-study" }]);
  await calendarWrite([{ action: "update", id: "info-slot", data: { attendance: "tentative" } }]);
  await batch([{ entity: "tasks", action: "create", data: { ...task, id: "tentative-study", date: freeDay, time: "09:00", minutes: 30 } }]);
  check((await snapshot(owner)).data.tasks.some(t => t.id === "tentative-study"), "backend permits learning during an unconfirmed group proposal");
  await batch([{ entity: "tasks", action: "delete", id: "tentative-study" }]);
  await calendarWrite([{ action: "update", id: "info-slot", data: { attendance: "attend" } }]);
  await assert.rejects(batch([{ entity: "tasks", action: "create", data: { ...task, id: "blocked-study", date: freeDay, time: "09:00", minutes: 30 } }]), { status: 409 }); checks++;
  check(JSON.stringify((await snapshot(owner)).data.plans) === plansBefore, "calendar operations never change learning budgets");
  const deleteRevision = (await snapshot(owner)).revision, deleteKey = crypto.randomUUID();
  const deletion = [{ action: "delete", id: "se" }];
  const deleted = JSON.parse((await calendarWrite(deletion, deleteRevision, deleteKey)).result.content[0].text);
  const deletedAgain = JSON.parse((await calendarWrite(deletion, deleteRevision, deleteKey)).result.content[0].text);
  check(deleted.savedCalendar[0].record === null && deletedAgain.replayed && !(await snapshot(owner)).data.timetableEvents!.some(e => e.id === "se"), "series deletion and retry confirm persisted removal of all occurrences");
  // Restore original fixture size for the disable/retain assertions below.
  await calendarWrite((await snapshot(owner)).data.timetableEvents!.filter(e => e.id !== event.id).map(e => ({ action: "delete", id: e.id })));
  delete process.env.COCKPIT_TIMETABLE_ENABLED;
  check((await snapshot(owner)).data.tasks.length === 1 && (await snapshot(owner)).data.timetableEvents?.length === 0, "disabling feature retains original learning data");
  check((await engine.query<{ n: number }>('SELECT count(*) AS n FROM semester."timetableEvents"')).rows[0].n === 1, "disabling feature retains stored events for reactivation");
  console.log(`PASS ${checks} timetable checks`);
} finally {
  await databasePool().end(); await socket.stop(); await engine.close();
}
