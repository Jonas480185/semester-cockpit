import type { Snapshot } from "@/lib/model";
import { offsetDate, today } from "@/lib/model";
import type { AgentDocument } from "@/lib/agent-document-model";
/** Deliberately synthetic. Never imported into the private database or shown as live evidence. */
export function createDemoDocuments(data: Snapshot, long = false): AgentDocument[] {
  // The long variant leaves the next step to the latest feedback and marks one milestone as at risk.
  const overview = (moduleId: string) =>
    long && moduleId === "demo-db"
      ? { step: "", milestone: "SQL-Grundlagen bis zur Probeklausur am Montag ohne Hilfe anwenden", assessment: "gefährdet", reason: "Zwei von fünf Transferaufgaben wurden zuletzt nur mit Hinweis gelöst, und bis zur Klausur sind nur noch drei Blöcke geplant." }
      : { step: "Neuen Transfer im Fachchat prüfen", milestone: "Grundlagen selbstständig anwenden", assessment: "noch nicht beurteilbar", reason: "Der letzte Selbsttest liegt zu lange zurück" };
  const file = (id: string, content: string, rest: Partial<AgentDocument>): AgentDocument => ({
    id, moduleId: null, fileName: "", kind: "subject", version: 1, contentHash: "demo-only", content, source: "Fiktives Beispiel",
    createdAt: today() + "T08:05:00+01:00", updatedAt: today() + "T08:05:00+01:00", ...rest,
  });
  const names: Record<string, string> = { "demo-math": "Mathematik_Masterplan.md", "demo-db": "Datenbanksysteme_Masterplan.md", "demo-finance": "Finanzierung_Masterplan.md" };
  const subjects = data.modules.slice(0, 3).map((m) => file("demo-document-" + m.id, subjectContent(m.title, m.id, overview(m.id)), {
    moduleId: m.id, fileName: names[m.id] ?? m.code + "_Masterplan.md", version: m.id === "demo-math" ? 3 : 1,
  }));
  return [
    ...subjects,
    file("demo-document-method", methodContent, { kind: "method", fileName: "Lern.md", version: 2 }),
  ];
}
/** Earlier versions of the maths file, so reading an older one can be tried out. */
export function demoVersion(document: AgentDocument, version: number): AgentDocument | null {
  if (version === document.version) return document;
  if (version < 1 || version > document.version) return null;
  const content = document.content
    .replace(/- Lernstand: .*\n/, "- Lernstand: Zeilenstufenform nur mit Beispiel daneben\n")
    .replace(/## Quellenfehler und Unsicherheiten\n[\s\S]*?(?=\n## )/, version === 1 ? "## Offene Fragen vom Semesterstart\nWelche Formelsammlung ist in der Klausur erlaubt?\n" : "$&");
  return { ...document, version, content, updatedAt: offsetDate(today(), (version - document.version) * 5) + "T17:40:00+01:00" };
}
const subjectContent = (title: string, id: string, o: { step: string; milestone: string; assessment: string; reason: string }) => `# ${title}

## Aktueller Überblick
- Phase: Grundlagen anwenden
- Lernstand: Mit Hilfe bearbeitet, unabhängige Bestätigung offen
- Schwierigkeit: Anwendung auf einen neuen Fall
- Nächster Schritt: ${o.step}
- Meilenstein: ${o.milestone}
- Aktualisiert am: ${today()}
- Einschätzung: ${o.assessment}
- Begründung: ${o.reason}
- Feedback-ID: demo-feedback

## Langfristiger Plan
Der Stoff läuft in drei Phasen. Jede endet mit einem **Selbsttest ohne Hilfe**.

1. Grundlagen und Rechenwege
   - Begriffe in eigenen Worten
   - Standardaufgaben ohne Beispiel daneben
2. Transfer auf neue Fälle
3. Altklausuren unter Zeit

## Diese Woche
- [x] Einen geführten Fall rechnen
- [ ] Einen neuen Fall ohne Hinweis anwenden
- [ ] Bereits eingeführte Grundlagen zeitversetzt abrufen

## Nächste Woche
Vorläufiger Ausblick. Er wird nach den nächsten Antworten konkret.

## Lernstand und Wiederholungsbedarf
### Sitzt mit Hilfe
Umformungen und Lesen der Aufgabenstellung.

### Noch offen
Eine unabhängige Wiederholung mit einigen Tagen Abstand. Dabei auf \`Probe\` und *Begründung* achten.

> Bearbeitet ist nicht beherrscht. Der Nachweis ist der Selbsttest.

## Stoff-, Quellen- und Aufgabenlandkarte
| Thema | Quelle | Aufgaben | Stand |
| --- | --- | --- | --- |
| Grundlagen | Skript, Kapitel 1 bis 3 | Blatt 1, Aufgabe 2 | bearbeitet |
| Transfer | Skript, Kapitel 4 | Eigene Transferaufgabe | offen |
| Klausurformat | Altklausur 2025 | Aufgabe 1 a) bis c) | offen |

## Quellenfehler und Unsicherheiten
Auf Blatt 1 fehlt in Aufgabe 3 ein Vorzeichen.${id === "demo-db" ? "\n\n```sql\nSELECT k.name, COUNT(b.id)\nFROM kunde k LEFT JOIN bestellung b ON b.kunde_id = k.id\nGROUP BY k.name;\n```" : ""}

## Lernprotokoll
### 16. Dezember
45 Minuten, mit Hilfe. Zwei von drei Aufgaben gelöst.
Schwierig war der erste Umformungsschritt.

### 12. Dezember
Zeit unbekannt. Grundbegriffe wiederholt.

## Organisatorische Fragen
`;
const methodContent = `# So lerne ich mit dem Fachchat

Gilt für alle Fächer. Fachliches steht in der jeweiligen Fachdatei.

## Ablauf einer Sitzung
1. Ziel und Quelle nennen
2. Zuerst selbst versuchen
3. Einen Hinweis geben lassen, nicht die Lösung
4. Zum Schluss Rückmeldung speichern

## Wiederholen
Nach einem, drei und sieben Tagen. Zählt nur, wenn es **ohne Hilfe** gelingt.
`;
