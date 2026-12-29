"use client";
import { useState, type ReactNode } from "react";
import { BookMarked, ChevronDown, FileText } from "lucide-react";
import type { Module } from "@/lib/model";
import { markdownSections, type AgentDocument } from "@/lib/agent-document-model";
import { dayMonth, shortDate, stamp } from "@/lib/day-plan";
import { requestJson } from "@/lib/request";
import { toneStyle } from "@/lib/color";
import { ActionMenu } from "./action-menu";
import { More } from "./dialog";
import { MarkdownView } from "./markdown-view";

export type DocumentListing = {
  documents: (AgentDocument & { pendingFeedback: string[] })[];
  pendingFeedback: {
    id: string;
    moduleId?: string;
    date: string;
    nextStep?: string;
    minutesKnown: boolean;
  }[];
};
const ORIGINALS = ["Semester_Workflow.md", "Lern.md"];
/** For agents, not for reading: the id of the last feedback, and the date that already stands in the head. „Rohtext“ shows both. */
const reading = (text: string) => text.split(/\r?\n/).filter((row) => !/^- (Feedback-ID|Aktualisiert am):/.test(row)).join("\n");
const feedbackCount = (n: number) => (n === 1 ? "1 Rückmeldung" : `${n} Rückmeldungen`);
/** Files without a subject get the same shapes in grey. */
const NEUTRAL = "#6c6878";

export function DocumentArea({ listing, ready, error, selectedId, onSelect, reload, modules = [], lastActivity, children }: {
  listing: DocumentListing;
  /** False until the files were read for the first time. */
  ready: boolean;
  modules?: Module[];
  lastActivity?: string;
  error: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  reload: () => void;
  /** Technical part below the file. */
  children?: ReactNode;
}) {
  // Which sections are open, per file, so switching back and forth keeps the place.
  const [opened, setOpened] = useState<Record<string, string[]>>({});
  const nameOf = (d: AgentDocument) => modules.find((m) => m.id === d.moduleId)?.title ?? { subject: "Fachdatei", workflow: "Ablauf für alle Fächer", method: "Lernmethode" }[d.kind];
  const documents = [...listing.documents].sort((a, b) =>
    Number(!a.moduleId) - Number(!b.moduleId) || nameOf(a).localeCompare(nameOf(b), "de") || a.fileName.localeCompare(b.fileName, "de"));
  const optionTitle = (d: AgentDocument) => {
    const name = nameOf(d);
    return documents.some((other) => other.id !== d.id && nameOf(other) === name) ? `${name} · ${d.fileName}` : name;
  };
  const selected = documents.find((d) => d.id === selectedId) ?? documents[0], waiting = listing.pendingFeedback;
  const missing = ORIGINALS.filter((name) => !documents.some((d) => d.fileName === name)), inactive = /nicht aktiviert/.test(error);
  const status = [
    documents.length === 1 ? "1 Datei" : `${documents.length} Dateien`,
    waiting.length ? `${feedbackCount(waiting.length)} ${waiting.length === 1 ? "wartet" : "warten"} auf Dateipflege` : lastActivity ? "alle Rückmeldungen eingearbeitet" : "keine offenen Rückmeldungen",
    lastActivity && `Letzte Rückmeldung am ${dayMonth(lastActivity)}`,
  ].filter(Boolean).join(" · ");
  return (
    <div className="library agents">
      <header className="library-heading">
        <h1>Agentenbereich</h1>
        {ready && !error && <p>{status}</p>}
      </header>
      {(!!documents.length || (ready && !error)) && (
        <div className="agents-index"><div className="library-card">
          <h2>Fach- und Workflow-Dateien</h2>
          {!!documents.length && (
            <>
              <nav aria-label="Dateien" className="doc-list">
                {documents.map((d) => {
                  const mod = modules.find((m) => m.id === d.moduleId), open = d.pendingFeedback.length;
                  return (
                    <button type="button" key={d.id} aria-current={selected?.id === d.id ? "true" : undefined} onClick={() => onSelect(d.id)}>
                      <span className="doc-symbol m" style={toneStyle(mod?.color ?? NEUTRAL)} aria-hidden="true">
                        {mod ? <BookMarked size={17} /> : <FileText size={17} />}
                      </span>
                      <span>
                        <b>{nameOf(d)}</b>
                        <small>{d.fileName}</small>
                        {open > 0 && <small className="doc-waiting">{feedbackCount(open)} offen</small>}
                      </span>
                    </button>
                  );
                })}
              </nav>
              <label className="doc-select">
                <span className="visually-hidden">Datei</span>
                <select className="text-field" value={selected?.id} onChange={(e) => onSelect(e.target.value)}>
                  {documents.map((d) => <option key={d.id} value={d.id}>{optionTitle(d)}{d.pendingFeedback.length ? ` (${feedbackCount(d.pendingFeedback.length)} offen)` : ""}</option>)}
                </select>
              </label>
            </>
          )}
          {ready && !error && (
            <More label={missing.length ? `Noch nicht importiert (${missing.length})` : "Originaldateien übernehmen"}>
              {!!missing.length && <ul className="doc-missing">{missing.map((name) => <li key={name}>{name}</li>)}</ul>}
              <p className="form-hint">
                Dein Fachagent übernimmt einmalig die neueste Originalversion mit <code>semester_document_write</code>, Herkunft und <code>expectedVersion: 0</code>. Kopien in der ChatGPT-Bibliothek sind danach nur noch Export. SE und BPM ergänzt er nur anhand bestätigter Inhalte.
              </p>
            </More>
          )}
        </div></div>
      )}
      <div className="agents-main">
        {error && (inactive ? (
          <p className="doc-note" role="status">Die Fachdateien sind hier noch nicht eingerichtet. Lernblöcke, Stundenplan und Module funktionieren unabhängig davon.</p>
        ) : (
          <div className="section-alert has-action" role="alert">
            <p>{documents.length ? "Die Dateien konnten nicht neu gelesen werden, du siehst den letzten Stand." : "Die Dateien konnten nicht gelesen werden."} {error}</p>
            <button type="button" className="link-button" onClick={reload}>Erneut lesen</button>
          </div>
        ))}
        {!ready && !error && (
          <div className="loading is-text" role="status"><span className="visually-hidden">Wird geladen</span><b /><b /><b /></div>
        )}
        {ready && !error && !documents.length && (
          <div className="day-empty library-card">
            <h2>Noch keine Fachdateien</h2>
            <p>Hier liest du, was deine Fachchats über jedes Fach festhalten: Überblick, Plan, Lernstand und Protokoll. Die Dateien legt dein Fachagent an, sobald er die Originale übernimmt.</p>
            <a className="btn btn-line" href="/connections">Verbindungen ansehen</a>
          </div>
        )}
        {selected && (
          <DocumentReader
            key={selected.id}
            document={selected}
            module={modules.find((m) => m.id === selected.moduleId)}
            open={opened[selected.id]}
            setOpen={(titles) => setOpened((old) => ({ ...old, [selected.id]: titles }))}
          />
        )}
        {!!waiting.length && (
          <section className="library-card doc-feedback" aria-labelledby="feedback-heading">
            <h2 id="feedback-heading">Offene Rückmeldungen</h2>
            <p>Dein Fachagent arbeitet sie beim nächsten Mal in die Datei ein. Du musst nichts tun.</p>
            {waiting.map((f) => (
              <Fold key={f.id} title={`${shortDate(f.date)}, ${modules.find((m) => m.id === f.moduleId)?.title ?? "ohne Fach"}`} line={f.nextStep || "Kein nächster Schritt festgehalten."}>
                <p>{f.minutesKnown ? "Die Lernzeit ist dokumentiert." : "Die Lernzeit ist unbekannt. Das heißt nicht, dass nichts gelernt wurde."}</p>
                <p>Kennung <code>{f.id}</code></p>
              </Fold>
            ))}
          </section>
        )}
        {children}
      </div>
    </div>
  );
}

/** One line that opens to the full text. Used for sections, feedback and the technical part. */
export function Fold({ title, line, note, open, onToggle, level: Heading = "h3", children }: { title: string; line?: string; note?: string; open?: boolean; onToggle?: (open: boolean) => void; level?: "h2" | "h3" | "h4"; children: ReactNode }) {
  // Native toggle is queued and can arrive after switching files has unmounted this section.
  return (
    <details className="fold" open={open}>
      <summary onClick={onToggle ? (e) => { e.preventDefault(); onToggle(!open); } : undefined}>
        <Heading>{title}</Heading>
        {note && <em>{note}</em>}
        <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
        {line && <p>{line}</p>}
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}

type Version = { version: number; content: string; updatedAt: string };
function DocumentReader({ document: current, module: mod, open, setOpen }: { document: AgentDocument; module?: Module; open?: string[]; setOpen: (titles: string[]) => void }) {
  const [raw, setRaw] = useState(false), [older, setOlder] = useState<Version | null>(null), [problem, setProblem] = useState(""), [busy, setBusy] = useState(false);
  const shown: Version = older ?? current, sections = markdownSections(shown.content), latest = markdownSections(current.content);
  const heading = /^\s*# ([^\r\n]+)\r?\n?/.exec(shown.content), title = heading?.[1].trim() || current.fileName.replace(/\.md$/, "").replace(/_/g, " ");
  const lead = shown.content.slice(heading?.[0].length ?? 0, sections[0]?.start ?? undefined);
  const openTitles = open ?? sections.slice(0, 1).map((s) => s.title), all = sections.every((s) => openTitles.includes(s.title));
  const read = async (version: number) => {
    setProblem("");
    if (version === current.version) return setOlder(null);
    setBusy(true);
    try {
      setOlder((await requestJson<{ document: AgentDocument }>(`/api/v1/documents/${encodeURIComponent(current.id)}?version=${version}`)).document);
    } catch (e) {
      setProblem(`Version ${version} konnte nicht gelesen werden. ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([shown.content], { type: "text/markdown;charset=utf-8" })), a = document.createElement("a");
    a.href = url;
    a.download = older ? current.fileName.replace(/(\.md)?$/, `_Version_${shown.version}.md`) : current.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <article className="library-card doc" aria-label={current.fileName} aria-busy={busy}>
      <header className="doc-head m" style={toneStyle(mod?.color ?? NEUTRAL)}>
        <span className="doc-symbol" aria-hidden="true">{mod ? <BookMarked size={20} /> : <FileText size={20} />}</span>
        <div className="doc-title">
          <h2>{title}</h2>
          <p>{current.fileName}</p>
          <div className="doc-version">
            {current.version > 1 ? (
              <ActionMenu
                className="doc-versions"
                label={`Version ${shown.version}, andere Version wählen`}
                text={`Version ${shown.version}`}
                entries={Array.from({ length: current.version }, (_, i) => current.version - i).map((n) => ({ label: `Version ${n}${n === current.version ? ", aktuell" : ""}`, onSelect: () => void read(n) }))}
              />
            ) : <span>Version 1</span>}
            <span>· {stamp(shown.updatedAt)}</span>
          </div>
        </div>
        <div className="doc-actions">
          <div className="doc-mode" role="group" aria-label="Darstellung">
            <button type="button" aria-pressed={!raw} onClick={() => setRaw(false)}>Lesen</button>
            <button type="button" aria-pressed={raw} onClick={() => setRaw(true)}>Rohtext</button>
          </div>
          <ActionMenu
            label={`Weitere Aktionen für ${current.fileName}`}
            entries={[
              !raw && sections.length > 1 && { label: all ? "Alle Abschnitte schließen" : "Alle Abschnitte öffnen", onSelect: () => setOpen(all ? [] : sections.map((s) => s.title)) },
              { label: "Herunterladen", onSelect: download },
            ]}
          />
        </div>
      </header>
      {problem && <p className="section-alert" role="alert">{problem}</p>}
      {older && (
        <div className="doc-note has-action" role="status">
          <p>Du liest eine ältere Fassung vom {stamp(shown.updatedAt).split(",")[0]}.</p>
          <button type="button" className="link-button" onClick={() => setOlder(null)}>Zur aktuellen Version</button>
        </div>
      )}
      {raw ? <pre className="raw">{shown.content}</pre> : (
        <>
          {!!lead.trim() && <MarkdownView content={lead} />}
          {sections.map((s, i) => {
            const now = older && latest.find((x) => x.title === s.title);
            return (
              <Fold
                key={i + s.title}
                title={s.title}
                note={!older ? undefined : !now ? "später entfernt" : now.body !== s.body ? "später geändert" : undefined}
                open={openTitles.includes(s.title)}
                onToggle={(isOpen) => setOpen(isOpen ? [...openTitles, s.title] : openTitles.filter((t) => t !== s.title))}
              >
                {s.body ? <MarkdownView content={reading(s.body)} /> : <p>Noch nichts eingetragen.</p>}
              </Fold>
            );
          })}
        </>
      )}
      <p className="doc-foot">Herkunft: {current.source}</p>
    </article>
  );
}
