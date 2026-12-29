import "./local-only";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { changedFields, collisions, isStale, outcome } from "../lib/edit-conflict";

const opened = { id: "a", title: "Joins", date: "2026-12-17", minutes: 60, goal: "" };
assert.deepEqual(changedFields(opened, { ...opened }), {});
assert.deepEqual(changedFields(opened, { ...opened, minutes: 45 }), { minutes: 45 });

// Somebody else changed the title: moving the block does not touch it.
assert.deepEqual(collisions(opened, { ...opened, title: "Joins und EXISTS" }, { minutes: 45 }), []);
// Both changed the duration, with different results.
assert.deepEqual(collisions(opened, { ...opened, minutes: 90 }, { minutes: 45 }), ["minutes"]);
// Both arrived at the same value.
assert.deepEqual(collisions(opened, { ...opened, minutes: 45 }, { minutes: 45 }), []);
// A field the older record never had.
assert.deepEqual(collisions({ id: "a" }, { id: "a", goal: null }, { goal: "x" }), []);

// The two wordings of the server really exist, an overlap is something else.
const server = readFileSync(new URL("../lib/server.ts", import.meta.url), "utf8");
for (const text of ["Die Daten wurden inzwischen geändert. Bitte neu laden und erneut planen.", "Zeitgleiche Änderung erkannt. Bitte Daten neu laden."]) {
  assert.ok(server.includes(text), text);
  assert.ok(isStale(text));
}
assert.ok(!isStale("Die Lernzeit überschneidet sich mit Mathematik (Vorlesung). Bitte eine freie Zeit wählen."));
// After a lost answer the reloaded data decides whether the change is already stored.
const store = { tasks: [{ ...opened, status: "erledigt" }], sessions: [{ id: "s", minutes: 0, nextStep: "Joins üben", recordedAt: "2026-12-17T13:00:00Z" }] };
const create = (data: object) => ({ entity: "sessions", action: "create", data: { id: "s", ...data } }), finish = { entity: "tasks", action: "update", id: "a", data: { status: "erledigt" } };
assert.equal(outcome(store, [create({ minutes: 0, nextStep: "Joins üben " }), finish]), "stored");
assert.equal(outcome(store, [create({ minutes: 45 }), finish]), "differs");
assert.equal(outcome(store, [{ ...create({}), data: { id: "other" } }]), "missing");
assert.equal(outcome(store, [{ ...finish, data: { status: "offen" } }]), "missing");
assert.equal(outcome(store, [{ entity: "tasks", action: "delete", id: "a" }]), "missing");
assert.equal(outcome(store, [{ entity: "tasks", action: "delete", id: "weg" }]), "stored");
assert.equal(outcome(store, [{ entity: "sessions", action: "create", data: { minutes: 0 } }]), "missing");
assert.equal(outcome(store, []), "missing"); // nothing sent, nothing stored
console.log("Edit conflict rules: partial saves, collisions and stale-revision wording passed.");
