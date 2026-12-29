"use client";
import { useEffect, useState, type ReactNode } from "react";
import type { Snapshot } from "@/lib/model";
import { dayMonth, shortDate, stamp } from "@/lib/day-plan";
import { formatDuration } from "@/lib/format-duration";
import { copyText } from "@/lib/copy-text";
import { requestJson } from "@/lib/request";
import { Choice, Field, More } from "./dialog";
import { Fold } from "./document-area";
import { Problem } from "./problem";

type Key = { id: string; name: string; scope: string; expiresAt: string; revoked: number };
type Audit = { id: string; date: string; actor: string; entity: string; entityId?: string; action: string; reason?: string; before?: string | null; after?: string | null };
const readAccess = () => Promise.all([requestJson<{ data: Key[] }>("/api/v1/keys"), requestJson<{ data: Audit[] }>("/api/v1/audit")]);
const entityNames: Record<string, string> = {
  modules: "Modul", topics: "Thema", tasks: "Lernblock", tests: "Selbsttest", sessions: "Rückmeldung", gaps: "Wissenslücke", reviews: "Wiederholung", deadlines: "Frist",
  plans: "Plan", history: "Themenstand", timetableEvents: "Veranstaltung", materials: "Unterlage", documents: "Datei", agent_keys: "Schlüssel", keys: "Schlüssel", oauth_grants: "Verbindung",
};
const actionNames: Record<string, string> = { create: "angelegt", update: "geändert", delete: "gelöscht", revoke: "widerrufen" };
const parsed = (raw?: string | null) => { try { return raw ? JSON.parse(raw) : null; } catch { return raw; } };

function CopyButton({ text, children = "Kopieren" }: { text: string; children?: string }) {
  const [state, setState] = useState<"" | "done" | "blocked">("");
  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(() => setState(""), 4000);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <button type="button" className="btn btn-line" aria-label={state === "done" ? "Kopiert" : state === "blocked" ? "Gesperrt" : children} onClick={() => { void copyText(text).then((ok) => setState(ok ? "done" : "blocked")); }}>
      <span className="swap" role="status">
        <span className={state ? "is-off" : ""}>{children}</span>
        <span className={state === "done" ? "" : "is-off"}>Kopiert</span>
        <span className={state === "blocked" ? "" : "is-off"}>Gesperrt</span>
      </span>
    </button>
  );
}
function Row({ title, action, children }: { title: string; action?: ReactNode; children?: ReactNode }) {
  return <div className="tech-row"><div><h3>{title}</h3>{children}</div>{action}</div>;
}

/** Everything technical in one place, closed unless it is needed. */
export function TechnicalPart(props: { revision: number; data: Snapshot; reload: () => Promise<unknown>; notify: (text: string) => void }) {
  const [shown, setShown] = useState(false);
  return (
    <section className="tech library-card">
      <Fold level="h2" title="Technik" line="Verbindungen, Schlüssel, MCP, REST und Änderungsprotokoll" open={shown} onToggle={setShown}>
        {shown && <Connections {...props} />}
      </Fold>
    </section>
  );
}
function Connections({ revision, data, reload, notify }: { revision: number; data: Snapshot; reload: () => Promise<unknown>; notify: (text: string) => void }) {
  // null until both lists were read once: „not loaded“ must not look like „none“.
  const [keys, setKeys] = useState<Key[] | null>(null), [audit, setAudit] = useState<Audit[] | null>(null);
  const [name, setName] = useState("Mein Lernagent"), [scope, setScope] = useState<"read-write" | "read">("read-write");
  const [secret, setSecret] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false), [asking, setAsking] = useState("");
  const load = async () => {
    const [k, a] = await readAccess();
    setKeys(k.data);
    setAudit(a.data);
  };
  useEffect(() => {
    let active = true;
    readAccess()
      .then(([k, a]) => {
        if (!active) return;
        setKeys(k.data);
        setAudit(a.data);
        setError("");
      })
      .catch((e) => active && setError(e.message));
    return () => { active = false; };
  }, [revision]);
  const run = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setError("");
    try {
      await work();
      await load();
      if (done) notify(done);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const address = `${typeof location === "undefined" ? "" : location.origin}/api/mcp`, valid = (keys ?? []).filter((k) => !k.revoked);
  const unread = error ? "Konnte nicht geladen werden." : "Wird geladen …";
  const topicOf = (id: string) => data.topics.find((t) => t.id === id)?.title ?? "Thema nicht mehr vorhanden";
  return (
    <>
      {error && <Problem text={error} />}
      <Row title="Datenstand" action={<button type="button" className="btn btn-line" onClick={() => { if (!busy) void run(reload, "Neu geladen."); }}>Neu laden</button>}><p>Revision {revision}</p></Row>
      <Row title="Verbundene Agenten" action={<a className="btn btn-line" href="/connections">Verwalten</a>}><p>Wer auf dein Semester zugreifen darf</p></Row>
      <Row title="Adresse für Agenten (MCP)" action={<CopyButton text={address} />}><p><code>{address}</code></p></Row>
      <Row title="Schlüssel für weitere Agenten">
        <p>{!keys ? unread : valid.length ? "Für Agenten, die sich nicht selbst anmelden können." : "Noch keiner angelegt. Nötig nur für Agenten, die sich nicht selbst anmelden können."}</p>
        {!!valid.length && (
          <ul className="keys">
            {valid.map((k) => (
              <li key={k.id}>
                <div><b>{k.name}</b><p>{k.scope === "read-write" ? "Lesen und schreiben" : "Nur lesen"}, gültig bis {dayMonth(k.expiresAt)} {k.expiresAt.slice(0, 4)}</p></div>
                {asking === k.id ? (
                  <>
                    <button type="button" className="btn btn-line" disabled={busy} autoFocus onClick={() => setAsking("")}>Behalten</button>
                    <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void run(async () => { await requestJson("/api/v1/keys/" + k.id, { method: "DELETE" }); setAsking(""); })}>Endgültig widerrufen</button>
                  </>
                ) : <button type="button" className="btn btn-line" disabled={busy} aria-label={`Schlüssel ${k.name} widerrufen`} onClick={() => setAsking(k.id)}>Widerrufen</button>}
              </li>
            ))}
          </ul>
        )}
        {secret ? (
          <div className="secret" role="status">
            <p>Dein neuer Schlüssel. Er wird nur jetzt angezeigt.</p>
            <code>{secret}</code>
            <div><CopyButton text={secret} /><button type="button" className="btn btn-quiet" onClick={() => setSecret("")}>Ausblenden</button></div>
          </div>
        ) : (
          <More label="Schlüssel anlegen">
            <form className="fields" onSubmit={(e) => { e.preventDefault(); void run(async () => { setSecret((await requestJson<{ token: string }>("/api/v1/keys", { method: "POST", body: JSON.stringify({ name, scope }) })).token); }); }}>
              <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} /></Field>
              <Choice label="Darf" value={scope} options={[["read-write", "Lesen und schreiben"], ["read", "Nur lesen"]] as const} onChange={setScope} />
              <div><button className="btn btn-line" disabled={busy}>{busy ? "Wird angelegt …" : "Anlegen"}</button></div>
            </form>
          </More>
        )}
      </Row>
      <Row title="Anleitung und Schnittstelle">
        <p className="tech-links">
          <a href="/agent-guide.md">Anleitung für Agenten</a>
          <a href="/api/v1/openapi.json">OpenAPI-Beschreibung</a>
          <a href="/semester-mcp.mjs" download>MCP-Adapter laden</a>
        </p>
      </Row>
      <Row title="Belege">
        <p>Nachvollziehen, was wann geändert wurde. Maßgeblich für das Fach bleibt die Fachdatei.</p>
        <Fold level="h4" title={audit ? `Änderungsprotokoll (${Math.min(audit.length, 30)})` : "Änderungsprotokoll"}>
          {!audit?.length && <p>{audit ? "Noch keine Änderung aufgezeichnet." : unread}</p>}
          {audit?.slice(0, 30).map((a) => (
            <details key={a.id} className="record">
              <summary><b>{entityNames[a.entity] ?? a.entity} {actionNames[a.action] ?? a.action}</b><span>{stamp(a.date)}, {a.actor}</span></summary>
              {a.reason && <p>{a.reason}</p>}
              <pre className="raw">{JSON.stringify({ vorher: parsed(a.before), nachher: parsed(a.after) }, null, 2)}</pre>
            </details>
          ))}
        </Fold>
        <Fold level="h4" title={`Rückmeldungen (${data.sessions.length})`}>
          {!data.sessions.length && <p>Noch keine Rückmeldung.</p>}
          {[...data.sessions].sort((a, b) => b.date.localeCompare(a.date)).map((s) => (
            <details key={s.id} className="record">
              <summary><b>{topicOf(s.topicId)}</b><span>{shortDate(s.date)}, {s.minutes > 0 ? formatDuration(s.minutes) : "Zeit unbekannt"}, {s.assistance && s.assistance !== "unbekannt" ? s.assistance : "Hilfebedarf unbekannt"}</span></summary>
              {s.notes && <p>{s.notes}</p>}
              <p>Kennung <code>{s.id}</code></p>
            </details>
          ))}
        </Fold>
        <Fold level="h4" title="Rohdaten zu Themen, Plänen und Tests">
          <p>Bestandsdaten für Import und Prüfung, keine zweite Quelle neben der Fachdatei.</p>
          <pre className="raw" tabIndex={0}>{JSON.stringify({ topics: data.topics, plans: data.plans, tests: data.tests, reviews: data.reviews, gaps: data.gaps, history: data.history }, null, 2)}</pre>
        </Fold>
      </Row>
    </>
  );
}
