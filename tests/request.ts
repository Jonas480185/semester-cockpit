import "./local-only";
/** Pure unit tests for readable request errors. fetch is replaced, nothing leaves this process. */
import assert from "node:assert/strict";
import { materialRequest } from "../lib/material-upload-client";
import { copyText } from "../lib/copy-text";
import { maybeStored, NO_ANSWER, NO_CONNECTION, SIGNED_OUT, reach, requestJson } from "../lib/request";

const original = globalThis.fetch, answer = (body: string, status = 200) => { globalThis.fetch = async () => new Response(body, { status }); };
const says = (text: string) => (e: Error) => e.message === text;
try {
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  for (const call of [() => reach("/x"), () => requestJson("/x"), () => materialRequest("")]) await assert.rejects(call, says(NO_CONNECTION));
  // Leaving the page is not a broken connection.
  const left = new AbortController(); left.abort();
  await assert.rejects(reach("/x", { signal: left.signal }), says("Failed to fetch"));
  answer('{"error":"Unauthorized"}', 401);
  for (const call of [() => requestJson("/x"), () => materialRequest("")]) await assert.rejects(call, says(SIGNED_OUT));
  answer("<html>Gateway</html>", 502);
  await assert.rejects(requestJson("/x"), says(NO_ANSWER));
  answer('{"error":"Die Zeit ist belegt."}', 409);
  await assert.rejects(requestJson("/x"), says("Die Zeit ist belegt."));
  // Only an open outcome may be checked against the data; a clear refusal stays one.
  const caught = () => requestJson("/x").then(() => assert.fail("kein Fehler"), (e: unknown) => e);
  for (const [status, open] of [[400, false], [401, false], [404, false], [422, false], [409, true], [500, true], [503, true]] as const) {
    answer('{"error":"x"}', status);
    assert.equal(maybeStored(await caught()), open, String(status));
  }
  answer("abgeschnitten", 200);
  assert.ok(maybeStored(await caught()));
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  assert.ok(maybeStored(await caught()));
  assert.ok(!maybeStored(new Error("Ein Speichervorgang läuft bereits.")));
  answer('{"revision":3}');
  assert.deepEqual(await requestJson("/x"), { revision: 3 });
} finally { globalThis.fetch = original; }
// A missing or refusing clipboard is an answer, not an exception.
const clipboard = (value: unknown) => Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: value } });
clipboard(undefined);
assert.equal(await copyText("x"), false);
clipboard({ writeText: async () => { throw new Error("gesperrt"); } });
assert.equal(await copyText("x"), false);
clipboard({ writeText: async () => {} });
assert.equal(await copyText("x"), true);
console.log("request: ok");
