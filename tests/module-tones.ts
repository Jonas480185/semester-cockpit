import "./local-only";
/** Pure unit tests for the module colour tones. No database, no network. */
import assert from "node:assert/strict";
import { contrast, moduleTones, toneStyle } from "../lib/color";

// Reference values from the approved design direction.
const db = moduleTones("#2f8f86");
assert.deepEqual(db, {
  fill: "#1d8279", past: "#03665f",
  tint: ["#e1f5f2", "#152a27"], done: ["#c0eae4", "#173e3a"],
  edge: ["#39978e", "#409e94"], ink: ["#005a53", "#a3dbd3"],
});
assert.equal(moduleTones("#c97a2b").fill, "#ad6204");
assert.equal(moduleTones("#5f8f3a").ink[1], "#b8daa3");

// Invalid or missing colours fall back to one readable default.
for (const broken of [undefined, null, "", "rot", "#12", "javascript:alert(1)"])
  assert.deepEqual(moduleTones(broken), moduleTones("#6955d8"));
assert.match(String((toneStyle("rot") as Record<string, string>)["--m-fill"]), /^#[0-9a-f]{6}$/);

// Any data colour must stay readable in both themes. Deterministic pseudo-random sample.
const grounds: [string, string] = ["#ffffff", "#15131a"];
let seed = 20261224;
const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
const low = { fill: 99, past: 99, inkTint: 99, inkDone: 99, inkGround: 99, edge: 99 };
const sample = ["#000000", "#ffffff", "#ffff00", "#00ff00", "#0000ff", "#ff0000"];
while (sample.length < 4000) sample.push("#" + (next() % 0x1000000).toString(16).padStart(6, "0"));
for (const color of sample) {
  const t = moduleTones(color);
  low.fill = Math.min(low.fill, contrast(t.fill, "#ffffff"));
  low.past = Math.min(low.past, contrast(t.past, "#ffffff"));
  for (const i of [0, 1] as const) {
    low.inkTint = Math.min(low.inkTint, contrast(t.ink[i], t.tint[i]));
    low.inkDone = Math.min(low.inkDone, contrast(t.ink[i], t.done[i]));
    low.inkGround = Math.min(low.inkGround, contrast(t.ink[i], grounds[i]));
    low.edge = Math.min(low.edge, contrast(t.edge[i], grounds[i]));
  }
}
assert.ok(low.fill >= 4.6, `Weiß auf Fläche: ${low.fill}`);
assert.ok(low.past >= 5.5, `Weiß auf vergangenem Teil: ${low.past}`);
assert.ok(low.inkTint >= 4.5 && low.inkDone >= 4.5 && low.inkGround >= 4.5, `Fachtext: ${JSON.stringify(low)}`);
assert.ok(low.edge >= 3, `Rand auf Grund: ${low.edge}`);
console.log("module-tones checks passed.", JSON.stringify(low));
