import "./local-only";
/** Pure unit tests for the missing-space guard. No database, no network. */
import assert from "node:assert/strict";
import { gluedMessage, gluedWords } from "../lib/text-quality";

const glued = [
  "2.1amoffenenSchrittund2.2geführtmitEigenarbeitabschließen;ab09:45Ergebniskontrolle,selbstbis10:00abgeben.",
  "WiederholungbisEndeNovemberalsZwischenziel;anschließendTransferundAltklausuren",
  "NochkeineeigeneSQL-Abfrage;VorbereitungundMaterialsichtungbleibenQuellenarbeit",
];
for (const text of glued)
  assert.ok(gluedWords(text).length > 0, `should detect: ${text}`);

const fine = [
  "Wiederholung bis Ende November als Zwischenziel; anschließend Transfer und Altklausuren.",
  "Erster SQL-Block am 12.11. abgeschlossen; Einstieg in Joins folgt.",
  "Präsentation in PowerPoint, Notizen in OneNote, Code auf GitHub mit JavaScript.",
  "Rechnungsabgrenzungsposten und Abschreibungsbemessungsgrundlage wiederholen.",
  "Block demo-db-20261112-1045 und demo-math-20261113 bleiben erhalten; Datei Semester_Workflow.md lesen.",
  "Link: https://example.org/SkriptKapitelDreiUndVierZusammenfassung?FolieZwei=1",
  "Bitte `expectedVersion,feedbackIds,documentReceipt` aus der Antwort übernehmen.",
  "",
];
for (const text of fine)
  assert.deepEqual(gluedWords(text), [], `false positive: ${text}`);

// Words that already existed before do not block an unrelated change.
assert.deepEqual(gluedWords(glued[1], glued[1]), []);
assert.deepEqual(gluedWords(`${glued[1]} Neuer Satz mit Leerzeichen.`, glued[1]), []);
assert.ok(gluedWords(`${glued[1]} ${glued[0]}`, glued[1]).length > 0);

const message = gluedMessage(gluedWords(glued[0]), "tasks.goal");
assert.match(message, /ohne Leerzeichen/);
assert.match(message, /tasks\.goal/);
assert.match(message, /nichts gespeichert/);
console.log("text-quality checks passed.");
