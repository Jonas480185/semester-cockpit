import "./local-only";
import assert from "node:assert/strict";
import { materialUpdateInput, materialUploadInput } from "../lib/material-validation";
import { convert, entitySchemas } from "../lib/openapi";
import { operationSchema } from "../lib/validation";

// A PATCH must leave omitted fields alone, especially an existing exercise link.
const patch = { version: 3, title: "Revised" };
assert.deepEqual(materialUpdateInput.parse(patch), patch);
assert.deepEqual(materialUpdateInput.parse({ ...patch, relatedMaterialId: null }), {
  ...patch, relatedMaterialId: null,
});
assert.equal(materialUpdateInput.safeParse({ title: "No version" }).success, false);
assert.equal(materialUpdateInput.safeParse({ ...patch, moduleId: "other" }).success, false);
const upload = materialUploadInput.parse({
  moduleId: "math", title: "Sheet", documentType: "Übung", fileName: "sheet.pdf", size: 50,
});
assert.equal(upload.semester, "");
assert.equal(upload.description, "");
assert.equal(upload.relatedMaterialId, null);

const operation = { entity: "tasks", action: "update", id: "t1", data: { minutes: 45, goal: "Review" } };
assert.deepEqual(operationSchema.parse(operation), operation);
assert.equal(operationSchema.safeParse({ ...operation, data: ["Review"] }).success, false);

const update = convert(materialUpdateInput);
assert.deepEqual(update.required, ["version"]);
assert.equal(update.additionalProperties, false);
assert.equal(update.properties?.relatedMaterialId.nullable, true);
assert.equal("default" in (update.properties?.description ?? {}), false);
assert.equal(entitySchemas.tasks.properties.minutes.maximum, 720);
assert.equal(entitySchemas.tasks.required.includes("goal"), false);
assert.equal(entitySchemas.timetableEvents.properties.exceptions.maxItems, 200);
console.log("PASS Material patches, upload defaults, batch records and OpenAPI input constraints");
