"use client";
import { useRef, useState } from "react";
import { ArrowUpRight, CalendarClock, Clock3, Plus, Search, TriangleAlert } from "lucide-react";
import { today, type Module, type Snapshot, type Task, type Topic } from "@/lib/model";
import type { Material } from "@/lib/material-model";
import { byExam, nextOpenBlock, searchModules, topicCounts } from "@/lib/module-view";
import { milestoneAssessment } from "@/lib/agent-document-model";
import { toneStyle } from "@/lib/color";
import { softHyphenate } from "@/lib/hyphenate";
import type { DocumentListing } from "./document-area";
import type { Edit } from "./editor";
import { BlockTime, ExamDate, ModuleDetail } from "./module-detail";
import { TopicBar } from "./topic-bar";

export type ModuleActions = {
  openModule: (id: string | null, topicId?: string) => void;
  openDocument: (id: string) => void;
  /** Today's blocks open in „Heute“, others in the timetable at their day. */
  openTask: (task: Task) => void;
  form: (entity: Edit["entity"], value?: Edit["value"], defaults?: Edit["defaults"]) => void;
  refresh: () => Promise<unknown>;
};
export type ModuleProps = ModuleActions & {
  data: Snapshot;
  revision: number;
  listing: DocumentListing;
  documentStatus: { ready: boolean; error: string; reload: () => void };
  materials: Material[];
  now: string;
  moduleId: string | null;
  topicId: string | null;
};

export const moduleHref = (id: string, topicId?: string) =>
  `?view=Module&modul=${encodeURIComponent(id)}${topicId ? `&thema=${encodeURIComponent(topicId)}` : ""}`;

function SubjectCard({ data, module: m, hit, now, listing, openModule }: Pick<ModuleProps, "data" | "now" | "listing" | "openModule"> & { module: Module; hit?: Topic }) {
  const topics = new Set(data.topics.filter((t) => t.moduleId === m.id).map((t) => t.id)),
    next = nextOpenBlock(data, topics, now),
    doc = listing.documents.find((d) => d.moduleId === m.id),
    risk = doc && milestoneAssessment(doc.content, today()).label === "gefährdet";
  return (
    <li className="library-card subject m" style={toneStyle(m.color)}>
      <div className="subject-meta">
        <b className="module-code">{m.code}</b>
        <span>{m.credits} ECTS</span>
        {risk && <strong><TriangleAlert size={15} aria-hidden="true" />Meilenstein gefährdet</strong>}
        <ArrowUpRight className="subject-arrow" size={18} aria-hidden="true" />
      </div>
      <div className="subject-name">
        <h2>
          <a
            href={moduleHref(m.id, hit?.id)}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              openModule(m.id, hit?.id);
            }}
          >
            {softHyphenate(m.title)}
          </a>
        </h2>
        {hit && <p className="subject-hit">{hit.title}</p>}
      </div>
      <p className="subject-exam">
        <CalendarClock size={15} aria-hidden="true" />
        <span><ExamDate date={m.examDate} /></span>
      </p>
      <TopicBar compact {...topicCounts(data, m.id)} />
      <p className="subject-next">
        <Clock3 size={15} aria-hidden="true" />
        {next ? <span><BlockTime task={next} now={now} /></span> : "Kein Block geplant"}
      </p>
    </li>
  );
}

function ModuleList({ data, listing, now, openModule, form, query, setQuery }: ModuleProps & { query: string; setQuery: (query: string) => void }) {
  const field = useRef<HTMLInputElement>(null);
  const modules = byExam(data.modules), hits = searchModules(data, modules, query);
  if (!modules.length)
    return (
      <div className="library modules">
        <header className="library-heading"><h1>Module</h1><p>Noch keine Module.</p></header>
        <div className="day-empty">
          <p>Ein Modul sammelt Themen, Unterlagen und den Klausurtermin. Danach lassen sich Lernblöcke planen.</p>
          <button type="button" className="btn btn-main" onClick={() => form("modules")}>Modul anlegen</button>
        </div>
      </div>
    );
  return (
    <div className="library modules">
      <header className="library-heading">
        <h1>Module</h1>
        <p>{query.trim() ? `${hits.length} von ${modules.length} Fächern` : modules.length === 1 ? "1 Fach" : `${modules.length} Fächer, nächste Klausur zuerst`}</p>
      </header>
      <div className="module-tools">
        <div className="find" role="search">
          <Search size={18} strokeWidth={1.75} aria-hidden="true" />
          <input
            ref={field}
            type="search"
            aria-label="Module und Themen durchsuchen"
            placeholder="Modul oder Thema"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button type="button" className="btn btn-line" aria-label="Modul anlegen" onClick={() => form("modules")}>
          <Plus size={16} aria-hidden="true" />Modul
        </button>
      </div>
      <p className="visually-hidden" role="status">{query.trim() ? `${hits.length} Treffer` : ""}</p>
      {hits.length ? (
        <ul className="subjects">
          {hits.map(({ module, topic }) => (
            <SubjectCard key={module.id} data={data} module={module} listing={listing} hit={topic} now={now} openModule={openModule} />
          ))}
        </ul>
      ) : (
        <div className="day-empty">
          <p>Nichts gefunden zu „{query.trim()}“.</p>
          <button type="button" className="btn btn-line" onClick={() => { setQuery(""); field.current?.focus(); }}>Suche leeren</button>
        </div>
      )}
    </div>
  );
}

export function ModuleHome(p: ModuleProps) {
  // The search outlives an opened subject, so several hits can be looked through one after the other.
  const [query, setQuery] = useState("");
  const subject = p.data.modules.find((m) => m.id === p.moduleId);
  return subject ? <ModuleDetail key={subject.id + (p.topicId ?? "")} {...p} subject={subject} /> : <ModuleList {...p} query={query} setQuery={setQuery} />;
}
