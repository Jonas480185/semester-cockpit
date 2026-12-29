import "./local-only";
/** Pure unit tests for duration labels. No database, no network. */
import assert from "node:assert/strict";
import { formatDuration } from "../lib/format-duration";

const plain = (minutes: number) => formatDuration(minutes).replaceAll(" ", " ");
assert.equal(plain(0), "0 Min.");
assert.equal(plain(45), "45 Min.");
assert.equal(plain(60), "1 Std.");
assert.equal(plain(90), "1 Std. 30 Min.");
assert.equal(plain(80), "1 Std. 20 Min.");
assert.equal(plain(168), "2 Std. 48 Min.");
assert.equal(plain(885), "14 Std. 45 Min.");
assert.equal(plain(-30), "−30 Min.");
const compact = (minutes: number) => formatDuration(minutes, { compact: true }).replaceAll(" ", " ");
assert.equal(compact(168), "2 Std. 48");
assert.equal(compact(120), "2 Std.");
assert.equal(compact(45), "45 Min.");
// Number and unit never separate; only the space between hours and minutes may wrap.
assert.equal(formatDuration(90), "1 Std. 30 Min.");
console.log("format-duration checks passed.");
