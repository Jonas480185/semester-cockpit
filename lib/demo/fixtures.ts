import { type Snapshot, type Topic, type Task, today, monday, offsetDate } from "@/lib/model";
import type { Material } from "@/lib/material-model";

/**
 * Entirely fictional demo data. Dates move with the visit.
 * Nothing here is read from a database, an export or a real semester.
 * The set deliberately contains difficult states: a very long module name,
 * long instructions, an empty module, a module without materials, an
 * incomplete upload, overdue blocks and a real budget and time conflict.
 */
export function createDemoSnapshot(date = today()): Snapshot {
  const week = monday(date);
  const d = (n: number) => offsetDate(date, n);
  const stamp = (n: number, time = "10:00") => `${d(n)}T${time}:00+02:00`;
  // Today's blocks sit around the current time so the demo shows "läuft jetzt" and "in …".
  const nowMinutes = (() => { const [h, m] = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()).split(":").map(Number); return h * 60 + m; })();
  const at = (offset: number) => { const v = Math.min(22 * 60 + 30, Math.max(6 * 60, Math.round((nowMinutes + offset) / 15) * 15)); return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`; };
  const modules: Snapshot["modules"] = [
    { id: "demo-math", title: "Mathematik", code: "MAT", color: "#3b6fd8", credits: 6, examDate: d(62), target: 75, learningNotes: "Jeden Rechenschritt begründen. Erst selbst versuchen, dann einen Hinweis nutzen.\nFormelsammlung nur bei Selbsttests ohne Hilfe weglassen." },
    { id: "demo-db", title: "Datenbanksysteme", code: "DB", color: "#2f8f86", credits: 5, examDate: d(12), target: 80, learningNotes: "SQL-Abfragen zuerst selbst formulieren und mit kleinen Beispieldaten prüfen." },
    { id: "demo-finance", title: "Investition, Finanzierung und Unternehmensbewertung im internationalen Kontext", code: "IFU", color: "#c97a2b", credits: 6, examDate: d(70), target: 70, learningNotes: "" },
    { id: "demo-se", title: "Software Engineering", code: "SE", color: "#8a5bc4", credits: 5, examDate: null, target: 70, learningNotes: "Begriffe immer an einem kleinen Beispielprojekt erklären. Weitere Inhalte folgen im Semester." },
    { id: "demo-acc", title: "Rechnungswesen", code: "RW", color: "#c2527a", credits: 5, examDate: d(76), target: 70, learningNotes: "" },
    { id: "demo-gpm", title: "Geschäftsprozessmanagement", code: "GPM", color: "#5f8f3a", credits: 5, examDate: null, target: 60, learningNotes: "" },
  ];
  const catalogue: Array<[string, string, string, Topic["status"], number, number, number, string | null, number | null, number | null]> = [
    // id, module, title, status, position, priority, relevance, lastPracticed, plannedStart, plannedEnd (offsets)
    ["math-fn", "demo-math", "Funktionen und Gleichungen", "sicher", 1, 2, 3, d(-9), -40, -20],
    ["math-lgs", "demo-math", "Lineare Gleichungssysteme und Gauß-Verfahren", "in Arbeit", 2, 3, 3, d(-2), -14, 6],
    ["math-diff", "demo-math", "Differentialrechnung einer Variablen", "unsicher", 3, 3, 3, d(-5), 0, 20],
    ["math-int", "demo-math", "Integralrechnung", "nicht begonnen", 4, 2, 2, null, 21, 40],
    ["math-multi", "demo-math", "Funktionen mehrerer Variablen und Lagrange", "nicht begonnen", 5, 2, 3, null, 41, 58],
    ["db-model", "demo-db", "Relationales Datenmodell", "sicher", 1, 2, 3, d(-12), -45, -25],
    ["db-sql", "demo-db", "SQL: Abfragen, Joins und Unterabfragen", "in Arbeit", 2, 3, 3, d(-1), -20, 4],
    ["db-norm", "demo-db", "Normalisierung bis 3NF", "sicher", 3, 3, 3, d(-3), -10, 0],
    ["db-tx", "demo-db", "Transaktionen und Isolationsebenen", "nicht begonnen", 4, 3, 2, null, 2, 10],
    ["fin-kw", "demo-finance", "Kapitalwertmethode und interner Zinsfuß", "in Arbeit", 1, 3, 3, d(-4), -7, 10],
    ["fin-wacc", "demo-finance", "Kapitalkosten (WACC) und Kapitalstruktur unter Berücksichtigung von Steuern und Insolvenzkosten", "nicht begonnen", 2, 3, 3, null, 11, 30],
    ["fin-dcf", "demo-finance", "Unternehmensbewertung mit DCF-Verfahren", "nicht begonnen", 3, 2, 3, null, 31, 60],
    ["fin-fx", "demo-finance", "Währungsrisiken", "nicht begonnen", 0, 1, 2, null, null, null],
    ["se-req", "demo-se", "Anforderungsanalyse und User Stories", "in Arbeit", 1, 2, 2, d(-6), -6, 8],
    ["se-uml", "demo-se", "UML-Klassendiagramme", "nicht begonnen", 2, 2, 3, null, null, null],
    ["acc-bs", "demo-acc", "Bilanz und Buchungssätze", "unsicher", 1, 2, 3, d(-15), -30, -3],
    ["acc-gv", "demo-acc", "Gewinn- und Verlustrechnung", "nicht begonnen", 2, 2, 2, null, 5, 25],
  ];
  const topics: Topic[] = catalogue.map(([id, moduleId, title, status, position, priority, relevance, lastPracticed, start, end]) => ({
    id, moduleId, title, status, position, priority, relevance, lastPracticed,
    plannedStart: start === null ? null : d(start), plannedEnd: end === null ? null : d(end),
  }));
  const task = (id: string, topicId: string, n: number, time: string, minutes: number, title: string, extra: Partial<Task> = {}): Task => ({
    id, topicId, title, date: d(n), time, minutes, status: "offen", kind: "Lernen", priority: 2,
    goal: "", instructions: "", sourceMaterialId: null, sourcePageStart: null, sourcePageEnd: null, sourceExercise: "", ...extra,
  });
  const tasks: Task[] = [
    task("t-db-sql-1", "db-sql", 0, at(-15), 60, "Joins über drei Tabellen selbstständig formulieren", {
      goal: "Drei Abfragen mit INNER und LEFT JOIN ohne Lösungsblick schreiben und das Ergebnis begründen.",
      sourceMaterialId: "mat-db-ex3", sourcePageStart: 2, sourcePageEnd: 4, sourceExercise: "3 a)–c)", priority: 3,
    }),
    task("t-math-lgs-1", "math-lgs", 0, at(75), 45, "Gauß-Verfahren an einem 3×3-System üben", {
      goal: "Ein 3×3-System vollständig lösen und jeden Umformungsschritt benennen.",
      instructions: "Beginne mit Aufgabe 2 aus dem Übungsblatt. Wenn der zweite Eliminationsschritt nicht klappt, zuerst die Zeilenoperationen für die erste Spalte wiederholen und dann erneut versuchen. Anschließend eine eigene Variante mit einem Parameter aufstellen und prüfen, für welche Werte das System keine, genau eine oder unendlich viele Lösungen hat. Notiere dabei, an welcher Stelle du einen Hinweis gebraucht hast, damit der Fachchat die nächste Einheit darauf abstimmen kann.\n\nZum Schluss: Ergebnis mit der Probe kontrollieren.",
      sourceMaterialId: "mat-math-ex2", sourcePageStart: 1, sourceExercise: "2",
    }),
    task("t-se-req-1", "se-req", 0, at(165), 30, "User Stories für das Beispielprojekt schreiben", {
      goal: "Fünf User Stories mit Akzeptanzkriterien formulieren.", kind: "Lernen",
    }),
    task("t-fin-kw-0", "fin-kw", -2, "10:00", 45, "Kapitalwert berechnen", { goal: "Zwei Investitionen per Kapitalwert vergleichen." }),
    task("t-db-norm-0", "db-norm", -3, "14:00", 45, "Normalisierung: Beispielrelation zerlegen", { status: "erledigt", goal: "Eine Relation bis 3NF zerlegen." }),
    task("t-math-diff-0", "math-diff", -1, "09:00", 60, "Ableitungsregeln wiederholen", { status: "erledigt", goal: "Produkt- und Kettenregel an 6 Aufgaben anwenden.", sourceMaterialId: "mat-math-script", sourcePageStart: 45, sourcePageEnd: 52 }),
    task("t-db-tx-1", "db-tx", 1, "09:00", 60, "Isolationsebenen an Beispielen vergleichen", { goal: "Für jede Ebene ein Anomalie-Beispiel erklären.", sourceMaterialId: "mat-db-script", sourcePageStart: 88, sourcePageEnd: 97 }),
    task("t-fin-kw-1", "fin-kw", 1, "13:00", 60, "Internen Zinsfuß näherungsweise bestimmen", { goal: "IZF per linearer Interpolation bestimmen und interpretieren." }),
    task("t-math-diff-1", "math-diff", 2, "10:00", 90, "Kurvendiskussion vollständig durchführen", { goal: "Eine Kurvendiskussion ohne Hilfe vollständig durchführen.", sourceMaterialId: "mat-math-ex2", sourcePageStart: 3, sourceExercise: "5" }),
    task("t-db-sql-2", "db-sql", 2, "10:30", 60, "Unterabfragen mit EXISTS", { goal: "Vier Unterabfragen formulieren und mit Beispieldaten prüfen.", sourceMaterialId: "mat-db-ex3", sourcePageStart: 5, sourceExercise: "4" }),
    task("t-db-rev-1", "db-model", 3, "08:30", 30, "Wiederholung: Schlüssel und Beziehungen", { kind: "Wiederholung", goal: "Primär- und Fremdschlüssel an einem Beispiel erklären." }),
    task("t-acc-bs-1", "acc-bs", 4, "11:00", 45, "Buchungssätze zu Geschäftsvorfällen", { goal: "Zehn Geschäftsvorfälle buchen und begründen." }),
    task("t-db-test-1", "db-sql", 5, "10:00", 45, "Selbsttest SQL ohne Hilfe", { kind: "Selbsttest", goal: "Selbsttest mit 8 Aufgaben ohne Hilfe; Ergebnis dokumentieren." }),
    task("t-math-int-1", "math-int", 8, "09:00", 60, "Stammfunktionen bestimmen", { goal: "Grundintegrale sicher anwenden." }),
    task("t-fin-wacc-1", "fin-wacc", 9, "14:00", 60, "WACC an einem Beispielunternehmen berechnen", { goal: "WACC berechnen und Einflussgrößen erklären." }),
  ];
  const sessions: Snapshot["sessions"] = [
    { id: "s-math-diff-0", topicId: "math-diff", taskId: "t-math-diff-0", date: d(-1), minutes: 70, notes: "Produktregel sicher, Kettenregel bei verschachtelten Funktionen noch unsicher.", assistance: "mit Hilfe", difficulty: "Kettenregel bei e-Funktionen mit innerer Potenz", nextStep: "Kettenregel an drei verschachtelten Funktionen ohne Hinweis üben, danach Kurvendiskussion.", recordedAt: stamp(-1, "10:20") },
    { id: "s-db-sql-0", topicId: "db-sql", taskId: null, date: d(-1), minutes: 45, notes: "LEFT JOIN verstanden, Filter im ON vs. WHERE noch verwechselt.", assistance: "mit Hilfe", difficulty: "Unterschied zwischen Bedingungen in ON und WHERE bei LEFT JOIN", nextStep: "Zwei Abfragen gegenüberstellen: Bedingung in ON und in WHERE, Ergebnisse vergleichen.", recordedAt: stamp(-1, "18:00") },
    { id: "s-fin-kw-0", topicId: "fin-kw", taskId: null, date: d(-4), minutes: 0, notes: "Zeit nicht notiert.", assistance: "selbstständig", difficulty: "", nextStep: "", recordedAt: stamp(-4) },
    { id: "s-se-req-0", topicId: "se-req", taskId: null, date: d(-6), minutes: 30, notes: "INVEST-Kriterien besprochen.", assistance: "selbstständig", difficulty: "keine", nextStep: "User Stories für das Beispielprojekt schreiben.", recordedAt: stamp(-6) },
  ];
  const tests: Snapshot["tests"] = [
    { id: "test-math-fn", topicId: "math-fn", date: stamp(-9), score: 88, independent: true, notes: "Alle Aufgaben ohne Formelsammlung." },
    { id: "test-db-model", topicId: "db-model", date: stamp(-12), score: 92, independent: true, notes: "" },
    { id: "test-db-norm", topicId: "db-norm", date: stamp(-3), score: 75, independent: true, notes: "3NF-Zerlegung einmal falsch." },
    { id: "test-acc-bs", topicId: "acc-bs", date: stamp(-15), score: 82, independent: false, notes: "Mit Kontenrahmen als Hilfe." },
  ];
  const gaps: Snapshot["gaps"] = [
    { id: "gap-chain", topicId: "math-diff", description: "Kettenregel bei verschachtelten e-Funktionen", status: "offen", date: d(-1) },
    { id: "gap-join", topicId: "db-sql", description: "Bedingung in ON vs. WHERE bei LEFT JOIN", status: "offen", date: d(-1) },
    { id: "gap-3nf", topicId: "db-norm", description: "Transitive Abhängigkeiten sicher erkennen", status: "geschlossen", date: d(-8) },
  ];
  const reviews: Snapshot["reviews"] = [
    { id: "rev-math-fn", topicId: "math-fn", date: d(0), status: "offen", interval: 7 },
    { id: "rev-acc-bs", topicId: "acc-bs", date: d(-4), status: "offen", interval: 5 },
    { id: "rev-db-model", topicId: "db-model", date: d(6), status: "offen", interval: 14 },
    { id: "rev-db-norm-old", topicId: "db-norm", date: d(-10), status: "erledigt", interval: 7 },
  ];
  const deadlines: Snapshot["deadlines"] = [
    { id: "dl-db", moduleId: "demo-db", title: "Klausur Datenbanksysteme", date: d(12), kind: "Klausur" },
    { id: "dl-se", moduleId: "demo-se", title: "Abgabe Anforderungsdokument (Gruppenprojekt, Teil 1)", date: d(9), kind: "Abgabe" },
    { id: "dl-math", moduleId: "demo-math", title: "Klausur Mathematik", date: d(62), kind: "Klausur" },
    { id: "dl-fin", moduleId: "demo-finance", title: "Klausur Investition, Finanzierung und Unternehmensbewertung", date: d(70), kind: "Klausur" },
  ];
  const end = offsetDate(week, 6);
  const plans: Snapshot["plans"] = [
    { id: "plan-week", moduleId: null, startDate: week, endDate: end, title: "Wochenbudget", notes: "", targetMinutes: 720 },
    { id: "plan-week-db", moduleId: "demo-db", startDate: week, endDate: end, title: "Fachbudget DB", notes: "", targetMinutes: 180 },
    { id: "plan-week-math", moduleId: "demo-math", startDate: week, endDate: end, title: "Fachbudget MAT", notes: "", targetMinutes: 180 },
    { id: "plan-week-fin", moduleId: "demo-finance", startDate: week, endDate: end, title: "Fachbudget IFU", notes: "", targetMinutes: 120 },
    { id: "plan-semester", moduleId: null, startDate: d(-45), endDate: d(80), title: "Semesterrahmen Wintersemester", notes: "Grober Rahmen bis zum Ende der Klausurphase. Konkrete Blöcke entstehen jeweils für zwei Wochen.", targetMinutes: 9000 },
  ];
  const history: Snapshot["history"] = [
    { id: "h-math-fn", topicId: "math-fn", date: stamp(-9), status: "sicher", source: "Selbsttest" },
    { id: "h-db-norm", topicId: "db-norm", date: stamp(-3), status: "sicher", source: "Selbsteinschätzung" },
    { id: "h-math-lgs", topicId: "math-lgs", date: stamp(-2), status: "in Arbeit", source: "Fachchat" },
  ];
  return { timetableEvents: [
    { id: "demo-lecture-acc", moduleId: "demo-acc", kind: "Vorlesung", date: week, time: "08:00", minutes: 90, location: "Hörsaal (fiktiv)", intervalWeeks: 1, until: offsetDate(week, 90), exceptions: [] },
    { id: "demo-lecture-db", moduleId: "demo-db", kind: "Übung", date: offsetDate(week, 1), time: "11:00", minutes: 90, location: "Seminarraum (fiktiv)", intervalWeeks: 2, until: offsetDate(week, 90), exceptions: [] },
    { id: "demo-lecture-gpm", moduleId: "demo-gpm", kind: "Vorlesung", date, time: "10:00", minutes: 90, location: "Hörsaal (fiktiv)", attendance: "tentative", notes: "Teilnahme erst nach der Gruppeneinteilung sicher.", intervalWeeks: 0, until: null, exceptions: [] },
  ], modules, topics, tasks, tests, gaps, sessions, reviews, deadlines, plans, history };
}

/** Named situations of the day, so every state of „Heute“ can be rendered from the same data. */
export const demoScenarios = ["beispiel", "leer", "lang", "vorher", "vorbei", "erledigt", "frei", "nur-spaeter", "konflikt", "viel-offen", "dicht", "fehler", "teilfehler", "laden", "veraltet", "schreibfehler", "antwort-verloren"] as const;
export type DemoScenario = (typeof demoScenarios)[number];
export const demoScenario = (raw: string | null): DemoScenario =>
  demoScenarios.includes(raw as DemoScenario) ? (raw as DemoScenario) : "beispiel";

export function createScenarioSnapshot(scenario: DemoScenario, date = today()): Snapshot {
  const data = createDemoSnapshot(date);
  const change = (id: string, patch: Partial<Task>) => { data.tasks = data.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)); };
  const shift = (id: string, minutes: number) => {
    const t = data.tasks.find((x) => x.id === id)!, v = Number(t.time.slice(0, 2)) * 60 + Number(t.time.slice(3)) + minutes;
    change(id, { time: `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}` });
  };
  const todays = data.tasks.filter((t) => t.date === date).map((t) => t.id);
  if (scenario === "vorher") shift("t-db-sql-1", 60); // nothing runs yet, the next block starts in 40 minutes
  if (scenario === "vorbei") { shift("t-db-sql-1", -90); change("t-math-lgs-1", { status: "erledigt" }); shift("t-math-lgs-1", -360); shift("t-se-req-1", -120); }
  if (scenario === "erledigt") {
    todays.forEach((id) => change(id, { status: "erledigt" }));
    shift("t-math-lgs-1", -330); shift("t-se-req-1", -300);
    data.sessions.push({ id: "s-today-lgs", topicId: "math-lgs", taskId: "t-math-lgs-1", date, minutes: 50, notes: "System vollständig gelöst, Probe stimmt.", assistance: "mit Hilfe", difficulty: "Zeilentausch bei Null auf der Diagonalen", nextStep: "Ein System mit Parameter ohne Hinweis lösen.", recordedAt: `${date}T11:05:00+01:00` });
  }
  if (scenario === "frei" || scenario === "nur-spaeter") data.tasks = data.tasks.filter((t) => t.date !== date);
  if (scenario === "frei") data.timetableEvents = (data.timetableEvents ?? []).filter((e) => e.date !== date);
  if (scenario === "konflikt") {
    shift("t-math-lgs-1", -60); // both run at 14:30, the earlier one stays open
    data.timetableEvents = (data.timetableEvents ?? []).map((e) => (e.date === date ? { ...e, time: "13:30", attendance: "attend" as const, notes: "" } : e));
  }
  if (scenario === "viel-offen") {
    change("t-math-diff-0", { status: "offen" }); change("t-db-norm-0", { status: "offen" });
    data.tasks.push({ ...data.tasks.find((t) => t.id === "t-fin-kw-0")!, id: "t-acc-late", topicId: "acc-bs", title: "Buchungssätze wiederholen", goal: "Fünf Buchungssätze ohne Kontenrahmen.", date: offsetDate(date, -9), time: "16:00", minutes: 90 });
  }
  if (scenario === "dicht") {
    // A crowded week for the timetable: joined and very short blocks, three at once, every kind of attendance, early and late hours.
    const week = monday(date), on = (n: number) => offsetDate(week, n);
    const task = (id: string, topicId: string, n: number, time: string, minutes: number, title: string, extra: Partial<Task> = {}) =>
      data.tasks.push({ ...data.tasks[0], id, topicId, title, date: on(n), time, minutes, goal: "", instructions: "", status: "offen", kind: "Lernen", sourceMaterialId: null, sourcePageStart: null, sourcePageEnd: null, sourceExercise: "", ...extra });
    task("t-w-1", "db-sql", 4, "10:00", 45, "Isolationsebenen in SQL nachstellen");
    task("t-w-2", "acc-bs", 0, "10:00", 15, "Kontenrahmen abrufen", { status: "erledigt" });
    task("t-w-3", "se-req", 0, "10:15", 30, "Akzeptanzkriterien prüfen", { status: "erledigt" });
    task("t-w-4", "math-diff", 0, "10:45", 30, "Kettenregel abrufen");
    task("t-w-5", "fin-kw", 2, "16:00", 90, "Zinsfuß interpretieren");
    task("t-w-6", "acc-bs", 2, "16:30", 60, "Buchungssätze üben");
    task("t-w-7", "se-uml", 2, "17:00", 60, "Klassendiagramm lesen");
    task("t-w-8", "math-fn", 5, "20:30", 60, "Funktionen wiederholen", { kind: "Wiederholung" });
    task("t-w-9", "se-req", 3, "17:30", 15, "Offene Fragen notieren");
    const event = (id: string, moduleId: string, n: number, time: string, minutes: number, extra: Partial<NonNullable<Snapshot["timetableEvents"]>[number]> = {}) =>
      data.timetableEvents!.push({ id, moduleId, kind: "Vorlesung", date: on(n), time, minutes, location: "", intervalWeeks: 0, until: null, exceptions: [], ...extra });
    event("e-w-1", "demo-se", 1, "14:00", 90, { location: "Hörsaal 2 (fiktiv)", attendance: "information", notes: "Aufzeichnung genügt." });
    event("e-w-2", "demo-gpm", 4, "15:00", 120, { title: "Gastvorlesung Prozessautomatisierung in mittelständischen Unternehmen", location: "Hörsaal 3 im Neubau am Campus Nord (fiktiv)" });
    event("e-w-3", "demo-math", 3, "12:00", 45, { kind: "Übung", location: "Raum 12 (fiktiv)" });
    event("e-w-4", "demo-gpm", 1, "09:00", 30, { title: "Orga · Gruppeneinteilung im Lernraum eintragen", attendance: "information" });
    data.deadlines.push({ id: "dl-week", moduleId: "demo-se", title: "Abgabe Projektskizze mit Zeitplan", date: on(4), kind: "Abgabe" });
  }
  if (scenario === "lang") {
    const texts: Record<string, { topic: string; task: Partial<Task> }> = {
      "t-db-sql-1": { topic: "Mehrstufige SQL-Abfragen mit korrelierten Unterabfragen, Gruppierung und OUTER JOIN sicher anwenden", task: {
        title: "Block 2 von 3: Korrelierte Unterabfragen, HAVING und LEFT JOIN am Beispielschema „Bestellungen“ selbstständig formulieren und gegen die Musterlösung prüfen",
        goal: "Du kannst zu einer textlichen Anforderung ohne Lösungsblick entscheiden, ob eine korrelierte Unterabfrage, ein LEFT JOIN mit IS NULL oder eine Gruppierung mit HAVING nötig ist, schreibst die Abfrage vollständig auf, sagst das Ergebnis an den Beispieldaten vorher und begründest anschließend in zwei bis drei Sätzen, warum die beiden anderen Varianten hier falsche oder doppelte Zeilen liefern würden. Mindestens vier von fünf Aufgaben sollen im ersten Anlauf stimmen, die fünfte darf mit einem Hinweis gelöst werden.",
        instructions: "1. Starte mit einem kurzen Abruf (5 Min.): Unterschied zwischen WHERE und HAVING, Verhalten von NULL in Aggregatfunktionen, Bedeutung der ON-Bedingung bei einem LEFT JOIN.\n\n2. Bearbeite danach Aufgabe 3 a) bis e) der Reihe nach. Der Fachchat gibt frühestens nach einem eigenen Versuch einen Hinweis und zeigt keine vollständige Lösung, solange nicht mindestens die Grundstruktur der Abfrage steht.\n\n3. Notiere zu jeder Aufgabe, ob du sie ohne Hilfe gelöst hast. Bei Fehlern bitte die Fehlerart festhalten (falsche Verknüpfung, fehlende Gruppierung, NULL-Behandlung), nicht nur „falsch“.\n\n4. Zum Schluss eine Transferaufgabe auf einem neuen Schema. Das Ergebnis dieser Aufgabe entscheidet, ob am Samstag wiederholt oder mit Fensterfunktionen weitergemacht wird.",
      } },
      "t-math-lgs-1": { topic: "Lineare Gleichungssysteme mit Parametern: Gauß-Verfahren, Rangkriterium und Lösungsmengen vollständig begründen", task: { title: "Wiederholung aus der Vorwoche und anschließend zwei neue Systeme mit Parameter t bearbeiten, dabei jeden Umformungsschritt begründen", kind: "Wiederholung" } },
      "t-fin-kw-0": { topic: "Kapitalwertmethode, interner Zinsfuß und Annuitätenmethode im Vergleich bei unterschiedlichen Nutzungsdauern", task: {} },
    };
    for (const [id, { topic, task }] of Object.entries(texts)) {
      const topicId = data.tasks.find((t) => t.id === id)!.topicId;
      data.topics = data.topics.map((t) => (t.id === topicId ? { ...t, title: topic } : t));
      change(id, task);
    }
    data.sessions = data.sessions.map((s) => (s.id !== "s-db-sql-0" ? s : { ...s, nextStep: "Zuerst zwei Abfragen gegenüberstellen, bei denen dieselbe Bedingung einmal in ON und einmal in WHERE steht, und das unterschiedliche Ergebnis an den Beispieldaten erklären. Danach eine korrelierte Unterabfrage mit NOT EXISTS schreiben, die dasselbe leistet wie der LEFT JOIN mit IS NULL, und beide Ausführungen vergleichen. Falls dabei wieder doppelte Zeilen auftreten, die Schlüsselbeziehung vor dem Verknüpfen aufschreiben und erst dann weiterarbeiten. Anschließend HAVING an zwei neuen Beispielen festigen." }));
    data.deadlines = data.deadlines.map((d) => (d.id === "dl-se" ? { ...d, title: "Abgabe Anforderungsdokument einschließlich Glossar, Anwendungsfalldiagramm und Protokoll der Gruppensitzungen (Teil 1 von 3)" } : d));
    data.timetableEvents = (data.timetableEvents ?? []).map((e) => (e.date === date ? { ...e, title: "Gastvorlesung Prozessautomatisierung in mittelständischen Unternehmen", location: "Hörsaal 3 im Neubau am Campus Nord (fiktiv), Zugang über den Innenhof", notes: "Anmeldung im Lernraum nötig. Die Folien werden vorab bereitgestellt, eine Aufzeichnung ist nicht geplant." } : e));
  }
  return data;
}

export function createDemoMaterials(date = today(), many = false): Material[] {
  const at = `${offsetDate(date, -10)}T09:00:00.000Z`;
  const m = (id: string, moduleId: string, title: string, documentType: Material["documentType"], fileName: string, size: number, extra: Partial<Material> = {}): Material => ({
    id, moduleId, title, documentType, fileName, size, semester: "WS 2026/27", description: "", relatedMaterialId: null,
    mimeType: "application/pdf", sha256: "0".repeat(64), state: "ready", version: 1, createdAt: at, updatedAt: at, ...extra,
  });
  return [
    m("mat-db-script", "demo-db", "Vorlesungsskript Datenbanksysteme", "Vorlesung/Skript", "db-skript.pdf", 8_400_000),
    m("mat-db-ex3", "demo-db", "Übungsblatt 3 – SQL", "Übung", "db-uebung-3.pdf", 310_000, { relatedMaterialId: "mat-db-sol3" }),
    m("mat-db-sol3", "demo-db", "Lösung Übungsblatt 3", "Lösung", "db-loesung-3.pdf", 280_000),
    m("mat-db-exam", "demo-db", "Altklausur mit ausführlichem Erwartungshorizont und Bewertungsschema für alle Teilaufgaben", "Altklausur", "db-altklausur-mit-erwartungshorizont-und-bewertungsschema.pdf", 1_900_000, { semester: "SS 2025", description: "Nur als Probeklausur unter Zeitdruck verwenden. Bewertungsschema erst danach öffnen." }),
    m("mat-db-pending", "demo-db", "Übungsblatt 4 – Transaktionen", "Übung", "db-uebung-4.pdf", 420_000, { state: "pending", sha256: null }),
    m("mat-math-script", "demo-math", "Skript Analysis und Lineare Algebra", "Vorlesung/Skript", "mathe-skript.pdf", 12_600_000),
    m("mat-math-ex2", "demo-math", "Übungsblatt 2", "Übung", "mathe-uebung-2.pdf", 240_000),
    m("mat-fin-script", "demo-finance", "Foliensatz Investitionsrechnung", "Vorlesung/Skript", "ifu-folien.pdf", 5_100_000),
    ...(many ? [
      m("mat-db-ex1", "demo-db", "Übungsblatt 1 – Relationenmodell", "Übung", "db-uebung-1.pdf", 190_000),
      m("mat-db-ex2", "demo-db", "Übungsblatt 2 – Relationale Algebra", "Übung", "db-uebung-2.pdf", 260_000),
      m("mat-db-sheet", "demo-db", "Formelblatt SQL-Syntax", "Sonstiges", "db-syntax.pdf", 88_000, { semester: "" }),
    ] : []),
  ];
}
