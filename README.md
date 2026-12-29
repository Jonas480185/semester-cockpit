<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/semester-lockup-dark.png">
  <img src="public/brand/semester-lockup-light.png" alt="Semester Cockpit" height="64">
</picture>

### Lernplan, Stundenplan und Lernstand an einem Ort

Web-App für mein Wirtschaftsinformatik-Studium.<br>
KI-Agenten lesen den Lernstand über MCP und speichern dort ihre Rückmeldung.

![Next.js](https://img.shields.io/badge/Next.js_16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_v4-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-Agenten-5B45D6)
[![Checks](https://github.com/Jonas480185/semester-cockpit/actions/workflows/ci.yml/badge.svg)](https://github.com/Jonas480185/semester-cockpit/actions/workflows/ci.yml)

[**Demo lokal starten**](#lokal-starten) · [Ansichten](#ansichten) · [Funktionen](#funktionen) · [KI-Agenten](#ki-agenten-und-fachchats) · [Architektur](#technischer-aufbau) · [Tests](#tests-und-sicherheit)

</div>

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/heute-dark.png">
  <img src="docs/media/heute-light.png" alt="Ansicht Heute am Desktop und am Handy: laufender Lernblock mit Ziel und Unterlage, weitere Blöcke, Wochenbudget und Fristen">
</picture>

## Überblick

Semester Cockpit beantwortet eine Frage: **Was lerne ich heute, für welches Fach und mit welchem Ziel?** Ich habe die App für mein Studium entwickelt und nutze sie selbst. Sie plant Lernblöcke, hält Rückmeldungen fest und zeigt, welche Themen ein Selbsttest bestätigt hat.

- **Planen mit Budget:** Jeder Lernblock hat Thema, Ziel, Dauer und Unterlage. Wochenbudgets begrenzen die Zeit pro Fach.
- **Lernen mit Fachchats:** Pro Fach begleitet ein KI-Agent das Lernen. Er kennt den gespeicherten Stand auch in einem neuen Chat.
- **Bearbeitet ist nicht beherrscht:** Ein Thema gilt erst als bestätigt, wenn sein Status `sicher` ist und der neueste Selbsttest mindestens 80 % ohne Hilfe erreicht.

> [!NOTE]
> Die Bilder zeigen die aktuelle App, die ich selbst nutze. Der Code und die Demo in diesem Repository sind eine frühere Fassung mit älterer Oberfläche, einige Ansichten fehlen dort noch. Die Demo läuft lokal mit fiktiven Daten, ohne Konto und ohne Datenbank. Anmeldung, dauerhafte Speicherung, Uploads und KI-Agenten gehören zu einer [privaten Instanz](docs/private-instance.md).

## Ansichten

<table>
<tr>
<td width="50%" valign="top">

**Stundenplan**<br>Lernblöcke und Veranstaltungen in einer Woche. Überschneidungen sind markiert.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/stundenplan-dark.png">
  <img src="docs/media/stundenplan-light.png" alt="Wochenplan mit farbigen Lernblöcken und dunkler getönten Veranstaltungen">
</picture>

</td>
<td width="50%" valign="top">

**Module**<br>Klausurtermin, Lernstand und nächster Block je Fach.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/module-dark.png">
  <img src="docs/media/module-light.png" alt="Übersicht mit sechs Fächern als Karten">
</picture>

</td>
</tr>
<tr>
<td width="50%" valign="top">

**Modulseite**<br>Themen, Selbsttests, Fachstand und Unterlagen eines Fachs.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/modulseite-dark.png">
  <img src="docs/media/modulseite-light.png" alt="Seite des Fachs Datenbanksysteme mit Fortschritt, Fachüberblick und Themen">
</picture>

</td>
<td width="50%" valign="top">

**Agentenbereich**<br>Die Fachdateien, mit denen die Fachchats arbeiten, samt früherer Versionen.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/agentenbereich-dark.png">
  <img src="docs/media/agentenbereich-light.png" alt="Agentenbereich mit Dateiliste und Lesekarte">
</picture>

</td>
</tr>
<tr>
<td width="50%" valign="top">

**Lernsitzung**<br>Die Zeit läuft mit. Beim Abschluss lässt sie sich korrigieren.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/lernsitzung-dark.png">
  <img src="docs/media/lernsitzung-light.png" alt="Heute mit laufender Lernsitzung und Schaltfläche Fertig">
</picture>

</td>
<td width="50%" valign="top">

**Tagesabschluss**<br>Sind alle Blöcke bearbeitet, schließt „Heute“ den Tag ab.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/tagesabschluss-dark.png">
  <img src="docs/media/tagesabschluss-light.png" alt="Heute mit Abschlussbild, alle drei Lernblöcke bearbeitet">
</picture>

</td>
</tr>
</table>

Alle Bilder zeigen fiktive Daten.

## Funktionen

| Bereich | Funktionen |
| --- | --- |
| **Heute** | Anstehende Lernblöcke mit Thema, Lernziel, Zeitbudget und Quellen |
| **Module und Themen** | Fächer, Klausurtermine und Lernstoff verwalten |
| **Lernplan** | Wochenbudgets pro Fach festlegen, Lernblöcke anlegen und verschieben |
| **Stundenplan** | Vorlesungen und Übungen als Serien, zusammen mit den Lernzeiten |
| **Wissensstand** | Lernzeit, Rückmeldungen, Wissenslücken und Selbsttests erfassen |
| **KI-Agenten** | Lernstand und Unterlagen lesen, Rückmeldungen über MCP speichern |
| **Unterlagen** | PDFs einem Fach zuordnen, Seiten und Aufgaben als Quelle hinterlegen |

Die Oberfläche hat einen hellen und einen dunklen Modus und eine eigene Navigation für das Handy.

## Lokal starten

Empfohlen: **Node.js 24 und npm**. Die App benötigt mindestens Node.js 22.13; die Testsuite verwendet Node.js 24.

```bash
git clone https://github.com/Jonas480185/semester-cockpit.git
cd semester-cockpit
npm ci
cp .env.example .env.local
npm run dev
```

Die Demo ist unter [localhost:3000/demo](http://localhost:3000/demo) erreichbar. Die Beispielkonfiguration setzt `COCKPIT_MODE=demo`; weitere Zugangsdaten sind dafür nicht erforderlich.

Änderungen in der Demo bleiben nur bis zum Neuladen der Seite erhalten. „Demo zurücksetzen“ stellt ebenfalls die Beispieldaten wieder her. Die Einrichtung mit Anmeldung, Datenbank und Datei-Upload beschreibt [Private Instanz einrichten](docs/private-instance.md).

| Befehl | Zweck |
| --- | --- |
| `npm run dev` | Entwicklungsserver starten |
| `npm run build` · `npm start` | Anwendung bauen und starten |
| `npm run typecheck` | TypeScript prüfen |
| `npm run lint` | Code mit ESLint prüfen |
| `npm test` | Lokale Tests ausführen |

Beim ersten Build werden die Schriften Geist und Geist Mono über `next/font` heruntergeladen. Dafür ist eine Internetverbindung nötig.

Weitere Hinweise zu Konfiguration und Deployment: [Entwicklung und Betrieb](docs/development.md).

## KI-Agenten und Fachchats

Ein **Fachchat** ist ein Lern-KI-Agent für ein Studienfach. Er läuft in einem externen KI-Client, der das **Model Context Protocol (MCP)** unterstützt. Der Chat erklärt und korrigiert, das Cockpit bewahrt Plan, Unterlagen und Ergebnisse auf.

```mermaid
sequenceDiagram
    participant F as Fachchat
    participant C as Semester Cockpit
    F->>C: semester_module_context
    C-->>F: Themen, Plan, letzte Rückmeldung
    F->>C: semester_material_download
    C-->>F: Zeitlich begrenzter Link zur PDF
    Note over F: Erklären, üben, korrigieren
    F->>C: semester_module_feedback
    C-->>F: Bestätigung mit gespeicherter ID
    F->>C: semester_module_context
    C-->>F: Gespeicherte Rückmeldung zur Kontrolle
```

Mit `semester_reschedule` kann der KI-Agent Lernblöcke innerhalb des Fachbudgets verschieben. Ob der Fachchat die Rückmeldung tatsächlich speichert, hängt vom verwendeten KI-Client und dem Ablauf der Sitzung ab.

MCP (`/api/mcp`, Streamable HTTP) und REST (`/api/v1`) nutzen dasselbe Backend. Der Zugriff wird über OAuth oder widerrufbare Agent-Schlüssel freigegeben. Für Clients mit stdio-MCP gibt es eine [MCP-Brücke](public/semester-mcp.mjs).

Die Werkzeuge für einzelne Fächer prüfen die Zuordnung zum Modul und dessen Budget. Eine allgemeine Schreibfreigabe gilt jedoch für das gesamte Semester. Schlüssel und OAuth-Freigaben verwaltet ausschließlich der angemeldete Besitzer.

Details: [Lernablauf und Werkzeugverträge](docs/heute-und-fachchats.md) · [Agentenleitfaden](public/agent-guide.md).

## Technischer Aufbau

| Bereich | Umsetzung |
| --- | --- |
| **Framework** | Next.js 16 App Router, React 19, TypeScript |
| **Oberfläche** | Tailwind CSS 4, Geist, Lucide Icons |
| **Daten und Validierung** | PostgreSQL, Drizzle-Schema, Zod |
| **Anmeldung und Dateien** | Supabase Auth und Storage in der privaten Instanz |
| **Schnittstellen** | MCP, REST, OAuth und Agent-Schlüssel |
| **Tests** | TypeScript-Testskripte, PGlite und simulierte externe Dienste |

### Architektur

```mermaid
flowchart LR
    UI[Web-Oberfläche] --> API[Gemeinsames Backend]
    Agent[KI-Agent] <-->|MCP / REST| API
    API <--> DB[(PostgreSQL)]
    API --> PDF[Private PDFs]
    Demo[Demo] --> Fixtures[Fiktive Browserdaten]
```

- **Gemeinsame Regeln:** Oberfläche und KI-Agenten arbeiten mit demselben Datenmodell. REST und MCP verwenden dieselben Validierungen und Planungsregeln.
- **Themen und Termine:** Themen bleiben unabhängig von einzelnen Lernblöcken gespeichert. Beim Verschieben eines Blocks bleiben seine ID, Quellen und Ergebnisse erhalten.
- **Schreibzugriffe:** Transaktionen führen zusammengehörige Änderungen gemeinsam aus. Revisionen erkennen veraltete Datenstände; Idempotenzschlüssel verhindern, dass dieselbe Anfrage mehrfach verarbeitet wird. Ein Verlauf protokolliert die Änderungen.
- **Demo-Modus:** Backend-Endpunkte sind gesperrt. Sind dennoch Backend-Zugangsdaten gesetzt, bricht die Anwendung ab. `COCKPIT_MODE=private` aktiviert die private Instanz.

Quellcode: [Datenmodell](lib/model.ts) · [Backend](lib/server.ts) · [Planungsregeln](lib/study-planning.ts) · [Demo-Modus](lib/runtime-mode.ts).

## Tests und Sicherheit

Die [GitHub-Actions-Pipeline](.github/workflows/ci.yml) führt Lint, Build, Typprüfung und Tests aus. Sie prüft außerdem die Abhängigkeiten: Hohe und kritische Befunde in Laufzeitabhängigkeiten lassen die Pipeline fehlschlagen. Befunde in Entwicklungswerkzeugen werden separat gemeldet.

Die Tests laufen mit fiktiven Daten, temporären PostgreSQL-/PGlite-Datenbanken und simulierten externen Diensten. Geprüft werden unter anderem Eingabevalidierung, Benutzertrennung, Revisionen, Idempotenz, Rückmeldungen, Umplanung und der Uploadclient. Die Anbindung an den externen OAuth-Dienst und den echten Supabase-Storage benötigt zusätzliche Integrationstests.

Das Backend prüft Zugriffsrechte und beschränkt Abfragen auf den jeweiligen Besitzer. Eingaben werden mit Zod validiert, SQL-Abfragen verwenden Parameter. PDFs liegen im privaten Storage; Downloadlinks werden nach einer Berechtigungsprüfung erstellt und sind zeitlich begrenzt. Die PDF-Prüfung umfasst keinen Malware-Scan.

Hinweise zum vertraulichen Melden von Sicherheitslücken: [SECURITY.md](SECURITY.md).

## Projektstand

Die private Instanz ist für die Nutzung durch eine einzelne Person ausgelegt. Planung und Auswertung berücksichtigen die erfassten Themen, Lernblöcke und Zeiten. Selbsttests zeigen den Stand zu den geprüften Aufgaben; eine vollständige Abdeckung des Lernstoffs wird derzeit nicht überprüft.

Mögliche Erweiterungen sind eine Übersicht zur Stoffabdeckung, ein Kalenderimport mit Konfliktvorschau und weitere Integrationstests für externe KI-Clients.

## Lizenz

Der Quellcode und die fiktiven Demo-Inhalte stehen unter der [MIT-Lizenz](LICENSE). Hochgeladene Studienunterlagen unterliegen ihren jeweiligen Nutzungsrechten.

---

<div align="center">
Entwickelt von <a href="https://github.com/Jonas480185">Jonas Lunkwitz</a>
</div>
