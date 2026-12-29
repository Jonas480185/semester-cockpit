import "./local-only";
import assert from "node:assert/strict";
import { fitBlock, gridHours, hhmm, hitGrowth, nameList, overlapGroups, settleBoxes, stoneHeights, weekTitle, wordLines, SUB_LINE, TITLE_LINE, type Detail } from "../lib/timetable-view";

const at = (start: string, end: string, day = "2026-12-17", endDay = day) => ({ start: `${day}T${start}`, end: `${endDay}T${end}` });

// Raster: ab 10 Uhr, nur so weit größer wie nötig
assert.deepEqual(gridHours([]), [10, 21]);
assert.deepEqual(gridHours([at("10:00", "20:59")]), [10, 21]);
assert.deepEqual(gridHours([at("08:15", "09:45")]), [8, 21]);
assert.deepEqual(gridHours([at("20:30", "21:30")]), [10, 22]);
assert.deepEqual(gridHours([at("22:00", "00:00", "2026-12-17", "2026-12-18")]), [10, 24]);
assert.deepEqual(gridHours([at("22:00", "01:00", "2026-12-17", "2026-12-18")]), [0, 24]);
assert.equal(hhmm(485), "08:05");

// Wochentitel
assert.equal(weekTitle("2026-12-14", "2026-12-20", "2026"), "14. bis 20. Dezember");
assert.equal(weekTitle("2026-12-28", "2027-01-03", "2026"), "28. Dezember bis 3. Januar");
assert.equal(weekTitle("2027-05-10", "2027-05-16", "2026"), "10. bis 16. Mai 2027");

// Trefferfläche: 44 px, aber nie über die Mitte der Lücke hinaus
assert.deepEqual(hitGrowth(50, 99, 99), { up: 0, down: 0 });
assert.deepEqual(hitGrowth(24, 99, 99), { up: 10, down: 10 });
assert.deepEqual(hitGrowth(24, 0, 99), { up: 0, down: 20 });
assert.deepEqual(hitGrowth(24, 0, 0), { up: 0, down: 0 });
assert.deepEqual(hitGrowth(24, 8, 8), { up: 4, down: 4 });

// Gleichzeitiges: verbundene Paare sind eine Gruppe, getrennte bleiben getrennt
const pair = (a: string, b: string, from: string, to: string) => ({ ids: [a, b], names: [a.toUpperCase(), b.toUpperCase()], from, to });
assert.deepEqual(overlapGroups([]), []);
assert.deepEqual(overlapGroups([pair("a", "b", "14:00", "15:00"), pair("a", "c", "14:30", "15:00"), pair("b", "c", "14:30", "15:15")]), [{ ids: ["a", "b", "c"], names: ["A", "B", "C"], from: "14:00", to: "15:15" }]);
assert.equal(overlapGroups([pair("a", "b", "10:00", "11:00"), pair("c", "d", "14:00", "15:00")]).length, 2);
assert.deepEqual(overlapGroups([pair("a", "b", "10:00", "11:00"), pair("c", "d", "10:00", "11:00"), pair("b", "c", "10:00", "11:00")]).map((g) => g.ids), [["a", "b", "c", "d"]]);
assert.equal(nameList(["A", "B", "C"]), "A, B und C");
assert.equal(nameList(["A", "B"]), "A und B");

// Zeilen im Block, gemessen mit 8 px je Zeichen, klein mit 7
const measure = (text: string, role: string) => text.length * (role === "title" ? 8 : 7);
const topic: Detail = { key: "topic", options: ["Differentialrechnung einer Variablen"], priority: 1, wrap: true };
const below: Detail[] = [{ key: "time", options: ["10:00–11:30", "10:00"], priority: -1 }, topic], beside: Detail[] = [topic, { key: "until", options: ["bis 11:30"], priority: 2 }];
const fit = (width: number, height: number, names = ["Mathematik", "MAT"], more = {}) => fitBlock({ width, height, names, start: "10:00", beside, below, icons: 0, ...more }, measure);
const keys = (f: ReturnType<typeof fit>) => f.details.map((d) => d.key);
for (let height = 18; height < 160; height += 1) {
  for (const width of [0, 24, 40, 80, 130, 160, 240, 300]) {
    for (const names of [["Mathematik", "MAT"], ["Software Engineering", "SE"], ["Geschäftsprozessmanagement", "GPM"]]) {
      const f = fit(width, height, names), used = f.titleLines * TITLE_LINE + f.details.reduce((n, d) => n + d.lines * SUB_LINE, 0);
      assert.ok(used + f.pad <= height + 0.001, `${width}x${height}: ${used}`); // nur ganze Zeilen
      if (f.details.length && !f.upright) assert.ok(height - used - f.pad >= (height < 44 ? 1 : 4), `${width}x${height}: Luft unten`);
      assert.ok(names.includes(f.title)); // der ganze Name oder das Kürzel, nie ein Wortteil
      // Die Zeit steht überall, wo Kürzel und Beginn überhaupt nebeneinander passen.
      if (width >= 80) assert.ok(f.start === "beside" || (f.start === "below" && keys(f)[0] === "time"), `${width}x${height}: ohne Zeit`);
    }
  }
}
// Eine Zeile: voller Name, sonst eine Stufe kleiner, sonst das Kürzel. Der Beginn bleibt.
assert.deepEqual([fit(200, 24).title, fit(200, 24).small, fit(200, 24).start], ["Mathematik", false, "beside"]);
assert.deepEqual([fit(112, 30).title, fit(112, 30).small], ["Mathematik", true]);
assert.deepEqual([fit(90, 24).title, fit(90, 24).start], ["MAT", "beside"]);
assert.deepEqual([fit(120, 24, ["Software Engineering", "SE"]).title, fit(120, 18, ["Software Engineering", "SE"]).start], ["SE", "beside"]);
// Breit: Beginn rechts neben dem Namen, darunter erst das Thema, dann das Ende.
assert.deepEqual(keys(fit(300, 48)), ["topic"]);
assert.deepEqual(keys(fit(300, 64)), ["topic", "until"]);
// 45 Minuten im 1440er Fenster sind 39 px hoch: neben dem Beginn ist noch Platz für das Thema, in schmalen Spalten für Beginn und Ende.
assert.deepEqual([fit(300, 39).start, keys(fit(300, 39)), fit(300, 39).pad >= 1], ["beside", ["topic"], true]);
assert.deepEqual(fit(130, 39).details.map((d) => d.text), ["10:00–11:30"]);
assert.deepEqual(keys(fit(300, 34)), []);
// Schmal: die Zeit hat ihre eigene Zeile und geht vor dem Thema.
assert.deepEqual([fit(130, 48).start, keys(fit(130, 48))], ["below", ["time"]]);
assert.deepEqual(keys(fit(156, 64)), ["time", "topic"]);
assert.equal(fit(60, 48).details[0].text, "10:00");
assert.ok(fit(156, 120).details[1].lines > 1);
assert.deepEqual(keys(fit(130, 120)), ["time"]); // „Differentialrechnung“ passt nicht: kein Wortrest
// Zustand vor Thema, auch wenn nur eine Zeile bleibt
assert.deepEqual(keys(fit(300, 48, ["Mathematik", "MAT"], { beside: [topic, { key: "until", options: ["bis 15:00, noch 40 Min."], priority: 0 }] })), ["until"]);
assert.equal(wordLines("Software Engineering", 100, "title", measure), 2);
assert.equal(wordLines("Software Engineering", 60, "title", measure), 0);

// Schmale Spalten: erst fällt das Warnzeichen weg, dann steht das Kürzel hochkant
const narrow = (width: number, height = 90) => fit(width, height, ["Mathematik", "MAT"], { mark: 14 });
assert.deepEqual([narrow(100).mark, narrow(100).upright], [true, false]);
assert.deepEqual([narrow(30).mark, narrow(30).upright, narrow(30).title], [false, false, "MAT"]);
assert.deepEqual([narrow(20).upright, narrow(20).title, narrow(20).details.length], [true, "MAT", 0]);
assert.equal(narrow(20, 24).upright, false);

// Mindesthöhe: eine Viertelstunde wird lesbar, der nächste Block rückt nach und behält sein Ende
const box = (start: number, end: number, left = 0, width = 100, px = 0.85) => ({ start, end, top: start * px, height: (end - start) * px, left, width });
const placed = settleBoxes([box(0, 15), box(15, 45), box(45, 75)]);
assert.deepEqual(placed.map((b) => Math.round(b.height)), [18, 18, 22]);
placed.slice(1).forEach((b, i) => assert.ok(b.top - placed[i].top - placed[i].height >= 2 - 0.001));
assert.ok(placed[2].top - 45 * 0.85 < 3);
const pairBoxes = settleBoxes([box(0, 60, 0, 50), box(10, 60, 50, 50)]);
assert.equal(pairBoxes[1].top, 8.5); // gleichzeitig: nebeneinander, nichts rückt

// Wochenstapel: jeder Stein trägt sein Kürzel, der Rest wird gezählt
const stones = (minutes: number[]) => stoneHeights(minutes, { scale: 0.4, room: 84, min: 15, gap: 1 });
assert.deepEqual(stones([60, 30]), { heights: [23, 15], rest: 0 });
assert.deepEqual(stones([]), { heights: [], rest: 0 });
assert.equal(stones([15, 15, 15, 15, 15, 15]).rest, 2);
for (const day of [[240, 15, 15, 15], [90, 90, 90, 90, 90], [45, 60, 30, 45, 30, 15, 15, 90]]) {
  const { heights, rest } = stones(day);
  assert.ok(heights.every((h) => h >= 15));
  assert.ok(heights.reduce((n, h) => n + h + 1, rest ? 15 : -1) <= 84, day.join());
}

console.log("timetable-view: ok");
