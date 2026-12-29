import { entities, monday, today, type Snapshot, type Entity } from "@/lib/model";
import { batchSchema, schemas } from "@/lib/validation";
import { planningWarnings } from "@/lib/study-planning";
import type { Material } from "@/lib/material-model";
import { createDemoDocuments, demoVersion } from "./documents";
import { markdownSections, documentOverview } from "@/lib/agent-document-model";
import { lastMovableDay, occupied } from "@/lib/reschedule";
import { createScenarioSnapshot, createDemoMaterials, type DemoScenario } from "./fixtures";

type Row = NonNullable<Snapshot[Entity]>[number];
type Audit = { id: string; date: string; actor: string; entity: string; entityId: string; action: string; before: string | null; after: string | null; revision: number; reason: string };

/** Two self-made example sheets stand in for private originals. */
const samples: Record<string, string> = { "mat-math-ex2": "/demo/beispiel-math.pdf", "mat-db-ex3": "/demo/beispiel-db.pdf" };
export const sampleDocument = (id: string): string | undefined => samples[id];

/**
 * Non-persistent, in-memory stand-in for the private API, used only by the
 * public demo. It has no network or server imports; every request
 * is answered here and nothing falls through to the real backend.
 */
export function createDemoStore(scenario: DemoScenario = "beispiel") {
  const empty: Snapshot = { timetableEvents: [], modules: [], topics: [], tasks: [], tests: [], gaps: [], sessions: [], reviews: [], deadlines: [], plans: [], history: [] };
  let data = scenario === "leer" ? empty : createScenarioSnapshot(scenario), revision = 1;
  const documents = scenario === "leer" ? [] : createDemoDocuments(data, scenario === "lang");
  const pendingFeedback = scenario === "lang" ? data.sessions.slice(0, 2).map(s => ({ id: s.id, moduleId: data.topics.find(t => t.id === s.topicId)?.moduleId, date: s.date, nextStep: s.nextStep, minutesKnown: s.minutes > 0 })) : [];
  const materials = scenario === "leer" ? [] : createDemoMaterials(undefined, scenario === "dicht");
  const audit: Audit[] = [];
  const keys: { id: string; name: string; scope: string; expiresAt: string; revoked: number }[] = scenario === "leer" ? [] : [{ id: "key-1", name: "Lernagent auf dem Laptop", scope: "read-write", expiresAt: "2027-06-30T00:00:00.000Z", revoked: 0 }];
  /** "veraltet": another agent saves right before the first write, so the dialog has to deal with it. */
  let overtaken = scenario !== "veraltet";
  /** The first save fails: "schreibfehler" never arrives, "antwort-verloren" arrives but nobody hears about it. */
  let trouble = scenario === "schreibfehler" || scenario === "antwort-verloren" ? scenario : null;
  const replays = new Map<string, { body: string; response: unknown }>();
  const reply = (value: unknown, status = 200) => Response.json(value, { status });
  const now = () => new Date().toISOString();
  const bump = (entity: string, entityId: string, action: string, reason: string) => {
    revision++;
    audit.unshift({ id: crypto.randomUUID(), date: now(), actor: "Demo", entity, entityId, action, before: null, after: null, revision, reason });
  };
  async function materialsRoute(url: URL, method: string, body: Partial<Material> & { version?: number }) {
    const [, , , id, action] = url.pathname.split("/");
    if (!id && method === "GET") {
      const moduleId = url.searchParams.get("moduleId"), type = url.searchParams.get("documentType");
      const pending = url.searchParams.get("includePending") === "true";
      return reply({ data: materials.filter(m => (!moduleId || m.moduleId === moduleId) && (!type || m.documentType === type) && (pending || m.state === "ready")) });
    }
    if (!id && method === "POST") {
      const material: Material = {
        id: "mat-" + crypto.randomUUID().slice(0, 8), moduleId: String(body.moduleId), title: String(body.title), documentType: body.documentType || "Sonstiges",
        semester: body.semester || "", description: body.description || "", relatedMaterialId: body.relatedMaterialId || null,
        fileName: String(body.fileName), size: Number(body.size), mimeType: "application/pdf", sha256: null, state: "pending", version: 1, createdAt: now(), updatedAt: now(),
      };
      materials.push(material);
      bump("materials", material.id, "create", "Upload vorbereitet (Demo)");
      return reply({ material, upload: { url: "demo-upload:" + material.id, headers: { "Content-Type": "application/pdf" } } });
    }
    const material = materials.find(m => m.id === id);
    if (!material) return reply({ error: "Material nicht gefunden." }, 404);
    if (action === "complete") {
      if (!uploaded.has(material.id) && material.state === "pending") return reply({ error: "Die Datei ist noch nicht vollständig übertragen." }, 409);
      Object.assign(material, { state: "ready", sha256: "f".repeat(64), updatedAt: now() });
      return reply({ material });
    }
    if (action === "upload") return reply({ material, upload: { url: "demo-upload:" + material.id, headers: { "Content-Type": "application/pdf" } } });
    if (action === "download") return reply({ error: "In der Demo gibt es keine Originaldateien." }, 404);
    if (method === "PATCH") {
      if (body.version !== material.version) return reply({ error: "Das Material wurde inzwischen geändert. Bitte neu laden." }, 409);
      const changes: Partial<Material> = { ...body };
      delete changes.version;
      Object.assign(material, changes, { version: material.version + 1, updatedAt: now() });
      bump("materials", material.id, "update", "Metadaten aktualisiert (Demo)");
      return reply({ material });
    }
    if (method === "DELETE") {
      if (data.tasks.some(t => t.sourceMaterialId === material.id)) return reply({ error: "Diese Unterlage ist noch als Quelle an einer Lernaufgabe hinterlegt. Entferne zuerst den Quellenverweis." }, 409);
      materials.splice(materials.indexOf(material), 1);
      bump("materials", material.id, "delete", "Material gelöscht (Demo)");
      return reply({ deleted: true });
    }
    return reply({ material });
  }
  const uploaded = new Set<string>();
  async function request(input: string, init: RequestInit = {}): Promise<Response> {
    const url = new URL(input, "https://demo.invalid");
    const path = url.pathname, method = (init.method || "GET").toUpperCase();
    await new Promise(r => setTimeout(r, 120));
    if (path === "/api/setup" && method === "POST") return reply({ demo: true });
    if (scenario === "teilfehler" && method === "GET" && (path.startsWith("/api/v1/documents") || path.startsWith("/api/materials"))) return reply({ error: "Der Speicher ist gerade nicht erreichbar." }, 503);
    if (path === "/api/v1/documents" && method === "GET") return reply({documents:documents.map(d=>({...d,overview:documentOverview(d.content),pendingFeedback:pendingFeedback.filter(f=>f.moduleId===d.moduleId).map(f=>f.id)})),pendingFeedback});
    if (path.startsWith("/api/v1/documents/") && method === "GET") {
      const id=path.split("/").at(-1), document=documents.find(d=>d.id===id);
      if(!document)return reply({error:"Datei nicht gefunden."},404);
      const shown = demoVersion(document, Number(url.searchParams.get("version")) || document.version);
      if (!shown) return reply({ error: "Dateiversion nicht gefunden." }, 404);
      return url.searchParams.get("raw") === "1"
        ? new Response(shown.content, { headers: { "Content-Type": "text/markdown; charset=utf-8" } })
        : reply({ document: shown, sections: markdownSections(shown.content).map((x) => x.title), pendingFeedback: [], currentVersion: document.version, isCurrentVersion: shown.version === document.version });
    }
    if (path === "/api/v1/snapshot" && method === "GET" && scenario === "fehler") return reply({ error: "Der Server ist gerade nicht erreichbar. Deine Daten sind unverändert." }, 503);
    if (path === "/api/v1/snapshot" && scenario === "laden") return new Promise<Response>(() => {});
    if (path === "/api/v1/snapshot" && method === "GET") return reply({ data, revision });
    if (path === "/api/v1/audit" && method === "GET") return reply({ data: audit });
    if (path === "/api/v1/keys" && method === "GET") return reply({ data: keys });
    if (path === "/api/v1/keys" && method === "POST") {
      const input = JSON.parse(String(init.body)) as { name: string; scope: string };
      keys.push({ id: "key-" + (keys.length + 1), ...input, expiresAt: "2027-12-17T00:00:00.000Z", revoked: 0 });
      return reply({ token: "demo_kein_echter_schluessel_4f2a9c" });
    }
    if (path.startsWith("/api/v1/keys/") && method === "DELETE") {
      const key = keys.find((k) => k.id === path.split("/").at(-1));
      if (key) key.revoked = 1;
      return reply({ revoked: true });
    }
    if (path === "/auth/sign-in" && method === "POST") return String(init.body).includes("fehler") ? reply({ error: "Zu viele Versuche. Bitte warte eine Minute." }, 429) : reply({ ok: true });
    if (path.startsWith("/api/materials")) return materialsRoute(url, method, init.body ? JSON.parse(String(init.body)) : {});
    if (path !== "/api/v1/batch" || method !== "POST") return reply({ error: "In der Demo nicht verfügbar." }, 403);
    try {
      const body = String(init.body || "{}");
      const parsed = batchSchema.parse(JSON.parse(body));
      const key = new Headers(init.headers).get("Idempotency-Key");
      if (!key) return reply({ error: "Idempotenzschlüssel fehlt." }, 422);
      const prior = replays.get(key);
      if (prior) return prior.body === body ? reply({ ...(prior.response as object), replayed: true }) : reply({ error: "Schlüssel wurde bereits für eine andere Änderung verwendet." }, 409);
      if (!overtaken) {
        overtaken = true;
        data = { ...data, tasks: data.tasks.map((t) => (t.id === parsed.operations[0].id ? { ...t, time: "18:30", goal: "Vom Fachchat angepasst." } : t)) };
        bump("tasks", String(parsed.operations[0].id ?? ""), "update", "Vom Fachchat umgeplant (Demo)");
      }
      const failing = trouble;
      trouble = null;
      if (failing === "schreibfehler") return reply({ error: "Der Server ist gerade nicht erreichbar. Deine Daten sind unverändert." }, 503);
      if (parsed.revision !== revision) return reply({ error: "Die Daten wurden inzwischen geändert. Bitte neu laden und erneut planen." }, 409);
      const draft = structuredClone(data);
      const changes: Audit[] = [];
      for (const op of parsed.operations) {
        const list: Row[] = draft[op.entity] || (draft.timetableEvents = []);
        const id = op.id || String(op.data?.id || crypto.randomUUID());
        const index = list.findIndex(row => row.id === id);
        if (op.action === "create" && index >= 0) return reply({ error: "Diese ID existiert bereits." }, 409);
        if (op.action !== "create" && index < 0) return reply({ error: "Eintrag nicht gefunden." }, 404);
        const before = list[index];
        if (op.action === "create" && op.entity === "sessions") op.data = { ...op.data, recordedAt: now() };
        const after = op.action === "delete" ? undefined : schemas[op.entity].parse({ ...before, ...op.data, id });
        if (op.action === "delete") list.splice(index, 1);
        else if (index < 0) list.push(after!);
        else list[index] = after!;
        changes.push({ id: crypto.randomUUID(), date: now(), actor: "Demo", entity: op.entity, entityId: id, action: op.action, before: before ? JSON.stringify(before) : null, after: after ? JSON.stringify(after) : null, revision: revision + 1, reason: parsed.reason || "Demo-Änderung" });
        if (op.entity === "topics" && after && "status" in after && (!before || !("status" in before) || before.status !== after.status))
          draft.history.push({ id: crypto.randomUUID(), topicId: id, date: now(), status: schemas.topics.parse(after).status, source: "Demo" });
      }
      for (const entity of entities) for (const row of draft[entity] || []) schemas[entity].parse(row);
      // Same two rules as lib/server.ts, so refused moves can be tried out here as well.
      for (const task of draft.tasks) {
        const old = data.tasks.find((t) => t.id === task.id);
        if (old && old.date === task.date && old.time === task.time && old.minutes === task.minutes) continue;
        if (old?.date !== task.date && task.date > lastMovableDay())
          return reply({ error: "Konkrete Lernblöcke bitte nur für die nächsten sechs Wochen planen. Für später den Themenzeitraum verwenden. Bestehende spätere Blöcke bleiben erhalten." }, 422);
        const taken = task.date >= today() && occupied(draft, task, [task.id])[0];
        if (taken) return reply({ error: `Die Lernzeit überschneidet sich mit ${taken.title} (${taken.kind}). Bitte eine freie Zeit wählen.` }, 409);
      }
      data = draft; revision++;
      audit.unshift(...changes);
      const response = { revision, applied: changes.length, planningWarnings: [...new Set(data.tasks.map((t) => monday(t.date)))].filter((start) => start >= monday(today())).flatMap((start) => planningWarnings(data, start).map((w) => `${start}: ${w}`)), demo: true };
      replays.set(key, { body, response });
      if (failing) return reply({ error: "Die Verbindung wurde unterbrochen." }, 502);
      return reply(response);
    } catch (error) {
      return reply({ error: error instanceof Error ? (error.name === "ZodError" ? "Ungültige Eingabe." : error.message) : "Änderung in der Demo nicht möglich." }, 422);
    }
  }
  /** Simulated byte transfer for the upload dialog; never opens a connection. */
  class DemoUpload {
    status = 0; timeout = 0; upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null; onerror: (() => void) | null = null; ontimeout: (() => void) | null = null;
    private target = "";
    open(_method: string, url: string) { this.target = url; }
    setRequestHeader() {}
    send(file: Blob) {
      const id = this.target.replace("demo-upload:", ""), total = file.size || 1;
      let loaded = 0;
      const tick = () => {
        loaded = Math.min(total, loaded + total / 8);
        this.upload.onprogress?.({ lengthComputable: true, loaded, total });
        if (loaded < total) setTimeout(tick, 180);
        else { uploaded.add(id); this.status = 200; this.onload?.(); }
      };
      setTimeout(tick, 150);
    }
  }
  return { request, DemoUpload };
}
