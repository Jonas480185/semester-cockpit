import "./local-only";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { mock } from "node:test";

const engine = await PGlite.create();
await engine.exec(
  "CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE SQL STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;",
);
for (const file of (await readdir("supabase/migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort())
  await engine.exec(await readFile("supabase/migrations/" + file, "utf8"));
// PGlite is a single-backend engine. Execute the actual SQL in queued transactions;
// avoid the optional socket adapter's observed pg-protocol race during concurrent tests.
type Statement = {
  sql: string;
  values: unknown[];
  bind: (...v: unknown[]) => Statement;
  all: () => Promise<{ results: Record<string, unknown>[] }>;
  first: () => Promise<Record<string, unknown> | null>;
};
let queue: Promise<unknown> = Promise.resolve();
const database = {
  prepare(sql: string, values: unknown[] = []): Statement {
    return {
      sql,
      values,
      bind: (...v) => database.prepare(sql, v),
      all: async () =>
        (await database.batch([database.prepare(sql, values)]))[0],
      first: async () =>
        (await database.prepare(sql, values).all()).results[0] ?? null,
    };
  },
  async batch(statements: Statement[]) {
    const operation = queue.then(() =>
      engine.transaction(async (tx) => {
        await tx.exec(
          "SET LOCAL search_path TO semester, pg_catalog; SET CONSTRAINTS ALL DEFERRED;",
        );
        const results = [];
        for (const statement of statements) {
          let n = 0;
          const sql = statement.sql.replace(
            /"(?:[^"]|"")*"|'(?:[^']|'')*'|\b(?:ownerId|updatedAt|entityId|moduleId|topicId|examDate|startDate|endDate|targetMinutes|createdAt|expiresAt|lastPracticed)\b|\?/g,
            (t) =>
              t === "?" ? "$" + ++n : /^["']/.test(t) ? t : '"' + t + '"',
          );
          const r = await tx.query<Record<string, unknown>>(
            sql,
            statement.values,
          );
          results.push({
            results: r.rows,
            meta: { changes: r.affectedRows ?? 0 },
          });
        }
        return results;
      }),
    );
    queue = operation.catch(() => {});
    return operation;
  },
};
mock.module("../lib/postgres", {
  namedExports: {
    database,
    databasePool: () => {
      throw new Error(
        "Material storage/database transport is not part of this isolated document test",
      );
    },
  },
});
process.env.DATABASE_URL = "postgresql://not-used@127.0.0.1/isolated";
const { initialize, snapshot, mutate, hash, db } =
  await import("../lib/server");
const { writeDocument, readDocument, listDocuments, pendingFeedback } =
  await import("../lib/agent-documents");
const { callLearningTool } = await import("../lib/learning-tools");
const a = {
  owner: "documents-qa-owner",
  actor: "Agent: QA",
  scope: "read-write",
  browser: false,
};
const other = { ...a, owner: "documents-qa-other" };
let checks = 0;
const check = (condition: unknown, label: string) => {
  assert.ok(condition, label);
  checks++;
  console.log("PASS", label);
};
const rev = async () => (await snapshot(a.owner)).revision;
const overview = (id: string) =>
  `- Phase: Grundbuchungen\n- Lernstand: Anwendung mit Hilfe\n- Schwierigkeit: Bilanzwirkung\n- Nächster Schritt: Neuer Transfer\n- Meilenstein: Grundlagen abschließen\n- Aktualisiert am: 2026-10-13\n- Einschätzung: noch nicht beurteilbar\n- Begründung: Noch kein unabhängiger Abruf\n- Feedback-ID: ${id}`;
const content = `# Fachdatei\n\n## Aktueller Überblick\n${overview("noch-kein-feedback")}\n\n## Langfristiger Plan\nPhasen bis zur Klausur; 8 h vereinbart.\n\n## Diese Woche\nGrundbuchungen üben.\n\n## Nächste Woche\nVorläufig: Abgrenzung.\n\n## Lernstand und Wiederholungsbedarf\nNoch offen.\n\n## Stoff-, Quellen- und Aufgabenlandkarte\nOriginalquelle ID original-123, Seite 9, Aufgabe 3.\n\n## Quellenfehler und Unsicherheiten\nDruckfehler auf Seite 36 bewahren.\n\n## Lernprotokoll\nNoch keine Rückmeldung übernommen.\n\n## Organisatorische Fragen\nKlausurtermin offen.\n`;
const feedback = (
  feedbackId: string,
  revision: number,
  key = crypto.randomUUID(),
) => ({
  moduleId: "m",
  topicId: "t",
  taskId: "task",
  date: "2026-10-13",
  feedbackId,
  assistance: "mit Hilfe",
  difficulty: "Bilanzwirkung",
  nextStep: "Neuer Transfer",
  notes: "Teilbearbeitung, keine tatsächlichen Minuten bekannt.",
  completed: false,
  revision,
  idempotencyKey: key,
});
const update = (id: string, version: number) => ({
  id: "rw",
  expectedVersion: version,
  sections: {
    "Aktueller Überblick": overview(id),
    "Diese Woche": `Transfer nach ${id} weiter offen.`,
    "Lernstand und Wiederholungsbedarf": `Mit Hilfe bearbeitet; ${id}; zeitversetzter Abruf offen.`,
    Lernprotokoll: [...new Set(["feedback-1", id])]
      .map((f) => `2026-10-13: ${f}, Teilbearbeitung; Minuten unbekannt.`)
      .join("\n"),
  },
  feedbackIds: [id],
  reason: "Sessionpflege",
});
try {
  await initialize(a.owner);
  await initialize(other.owner);
  await mutate(
    a,
    {
      revision: 0,
      operations: [
        {
          entity: "modules",
          action: "create",
          data: {
            id: "m",
            title: "Fach",
            code: "F",
            color: "#6955d8",
            credits: 5,
            target: 60,
          },
        },
        {
          entity: "topics",
          action: "create",
          data: {
            id: "t",
            moduleId: "m",
            title: "Grundlagen",
            status: "nicht begonnen",
            priority: 1,
            relevance: 1,
            lastPracticed: null,
          },
        },
        {
          entity: "tasks",
          action: "create",
          data: {
            id: "task",
            topicId: "t",
            title: "Transfer",
            date: "2026-10-13",
            time: "09:00",
            minutes: 30,
            status: "offen",
            kind: "Lernen",
            priority: 1,
          },
        },
      ],
    },
    crypto.randomUUID(),
  );
  const body = {
    id: "rw",
    fileName: "Rechnungswesen_Masterplan.md",
    moduleId: "m",
    kind: "subject",
    content,
    expectedVersion: 0,
    revision: await rev(),
    idempotencyKey: crypto.randomUUID(),
    source: "Originalbibliothek: test-only",
    reason: "Geprüfter Import",
  };
  const first = await writeDocument(a, body);
  check(
    first.documentReceipt.version === 1,
    "Original import stores version one",
  );
  check(
    (await readDocument(a, { id: "rw" })).document.content === content,
    "UI and tool share exact Markdown bytes",
  );
  check(
    (await listDocuments(other)).documents.length === 0,
    "Other owners cannot enumerate private files",
  );
  await assert.rejects(
    () => readDocument(other, { id: "rw" }),
    (e: { status: number }) => e.status === 404,
  );
  checks++;
  check(
    (await writeDocument(a, body)).replayed === true,
    "Import retry returns stored receipt without second version",
  );
  await assert.rejects(
    () => writeDocument(a, { ...body, content: content + "changed" }),
    (e: { status: number }) => e.status === 409,
  );
  checks++;
  await assert.rejects(
    () => writeDocument({ ...a, scope: "read" }, body),
    (e: { status: number }) => e.status === 403,
  );
  checks++;
  const p = feedback("feedback-1", await rev());
  const receipt = await callLearningTool(a, "semester_module_feedback", {
    ...p,
    document: update("feedback-1", 1),
  });
  check(
    receipt.documentReceipt.version === 2,
    "Feedback and overview / state / continuation update atomically",
  );
  check(
    (await snapshot(a.owner)).data.tasks[0].status === "offen",
    "Partial work never completes the shared calendar block",
  );
  check(
    (await snapshot(a.owner)).data.sessions[0].minutes === 0,
    "Unknown minutes remain unknown in technical evidence",
  );
  check(
    (await pendingFeedback(a, "m")).length === 0,
    "Successful document update acknowledges exact feedback",
  );
  const saved = (await readDocument(a, { id: "rw" })).document;
  check(
    saved.content.includes("Druckfehler auf Seite 36") &&
      saved.content.includes("Originalquelle ID original-123") &&
      saved.content.includes("Phasen bis zur Klausur"),
    "Section updates preserve sources, warnings and long-term phases",
  );
  check(
    (
      await callLearningTool(a, "semester_module_feedback", {
        ...p,
        document: update("feedback-1", 1),
      })
    ).replayed === true,
    "Combined feedback retry does not duplicate session or document version",
  );
  const before = await rev();
  await assert.rejects(
    () =>
      callLearningTool(a, "semester_module_feedback", {
        ...feedback("feedback-conflict", before),
        document: update("feedback-conflict", 1),
      }),
    (e: { status: number }) => e.status === 409,
  );
  checks++;
  check(
    (await rev()) === before &&
      !(await snapshot(a.owner)).data.sessions.some(
        (s) => s.id === "feedback-conflict",
      ),
    "Version conflict rolls back the entire feedback transaction",
  );
  await callLearningTool(
    a,
    "semester_module_feedback",
    feedback("feedback-pending", await rev()),
  );
  check(
    (await pendingFeedback(a, "m")).some((s) => s.id === "feedback-pending"),
    "Legacy feedback saved without Markdown stays pending",
  );
  await writeDocument(a, {
    ...update("feedback-pending", 2),
    revision: await rev(),
    idempotencyKey: crypto.randomUUID(),
  });
  check(
    (await pendingFeedback(a, "m")).length === 0 &&
      (await snapshot(a.owner)).data.sessions.length === 2,
    "Failed / omitted maintenance can be recovered without duplicate feedback",
  );
  await assert.rejects(
    async () =>
      writeDocument(a, {
        id: "rw",
        expectedVersion: 3,
        sections: {
          Lernprotokoll: "Versehentlich alle bisherigen IDs entfernt.",
        },
        revision: await rev(),
        idempotencyKey: crypto.randomUUID(),
        reason: "Ungültige Kürzung",
      }),
    (e: { status: number }) => e.status === 422,
  );
  checks++;
  const versionBeforeGlued = (await readDocument(a, { id: "rw" })).document
    .version;
  await assert.rejects(
    async () =>
      writeDocument(a, {
        id: "rw",
        expectedVersion: versionBeforeGlued,
        sections: {
          "Nächste Woche":
            "HerbststoffbisAnfangJanuaralsZwischenziel;anschließendJanuarstoffundCaseStudies.",
        },
        revision: await rev(),
        idempotencyKey: crypto.randomUUID(),
        reason: "Text ohne Leerzeichen",
      }),
    (e: { status: number; message: string }) =>
      e.status === 422 && e.message.includes("ohne Leerzeichen"),
  );
  check(
    (await readDocument(a, { id: "rw" })).document.version ===
      versionBeforeGlued,
    "Document writes that introduce words without spaces are rejected and not saved",
  );
  await assert.rejects(
    async () =>
      mutate(
        a,
        {
          revision: await rev(),
          operations: [
            {
              entity: "sessions",
              action: "update",
              id: "feedback-1",
              data: {
                notes:
                  "Aufgabe3.1amletztenoffenenSchrittgeführtabschließen,danach3.2mitnötigerErklärungundeigenerBearbeitung.",
              },
            },
          ],
        },
        crypto.randomUUID(),
      ),
    (e: { status: number; message: string }) =>
      e.status === 422 && e.message.includes("sessions.notes"),
  );
  checks++;
  check(
    (await readDocument(a, { id: "rw" })).document.content.includes(
      "feedback-1",
    ),
    "Later maintenance preserves earlier feedback IDs in the current file",
  );
  const races = await Promise.allSettled(
    [1, 2].map(async (n) =>
      writeDocument(a, {
        id: "rw",
        expectedVersion: 3,
        sections: { "Nächste Woche": `Ausblick ${n}` },
        revision: await rev(),
        idempotencyKey: crypto.randomUUID(),
        reason: "Wochencheck",
      }),
    ),
  );
  check(
    races.filter((r) => r.status === "fulfilled").length === 1,
    "Concurrent document writers commit exactly one version",
  );
  await mutate(
    a,
    {
      revision: await rev(),
      operations: [
        {
          entity: "sessions",
          action: "update",
          id: "feedback-1",
          data: { notes: "Korrigierter tatsächlicher Beleg" },
        },
      ],
    },
    crypto.randomUUID(),
  );
  check(
    (await pendingFeedback(a, "m")).some((s) => s.id === "feedback-1"),
    "Later evidence changes invalidate an old acknowledgement",
  );
  // Actual authenticated API/MCP boundaries, with disposable loopback PostgreSQL only.
  const secret = "sem_" + crypto.randomUUID(),
    reader = "sem_" + crypto.randomUUID();
  for (const [key, scope] of [
    [secret, "read-write"],
    [reader, "read"],
  ])
    await db().batch([
      db()
        .prepare(
          'INSERT INTO tokens (id,"ownerId",name,hash,scope,"createdAt","expiresAt",revoked) VALUES (?,?,?,?,?,?,?,0)',
        )
        .bind(
          crypto.randomUUID(),
          a.owner,
          "QA",
          await hash(key),
          scope,
          new Date().toISOString(),
          "2099-01-01T00:00:00Z",
        ),
    ]);
  const mcp = await import("../app/api/mcp/route"),
    rest = await import("../app/api/v1/[[...path]]/route");
  async function rpc(name: string, args: unknown = {}, key = reader) {
    const response = await mcp.POST(
      new Request("http://cockpit.test/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          authorization: "Bearer " + key,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "documents-qa",
          method: "tools/call",
          params: { name, arguments: args },
        }),
      }),
    );
    return await response.json();
  }
  const apiResponse = await rest.GET(
    new Request("http://cockpit.test/api/v1/documents/rw", {
      headers: { authorization: "Bearer " + reader },
    }),
    { params: Promise.resolve({ path: ["documents", "rw"] }) },
  );
  const apiDocument = (await apiResponse.json()).document,
    mcpDocument = JSON.parse(
      (await rpc("semester_document_read", { id: "rw" })).result.content[0]
        .text,
    ).document;
  check(
    apiResponse.status === 200 &&
      apiDocument.contentHash === mcpDocument.contentHash &&
      apiDocument.version === mcpDocument.version &&
      apiDocument.content === mcpDocument.content,
    "REST/agent area and authenticated MCP read the exact same version",
  );
  const sectionReply = JSON.parse(
    (
      await rpc("semester_document_read", {
        id: "rw",
        section: "Langfristiger Plan",
      })
    ).result.content[0].text,
  );
  check(
    sectionReply.document.content.includes("Phasen bis zur Klausur") &&
      !sectionReply.document.content.includes("Druckfehler") &&
      sectionReply.sectionHash ===
        (await hash(sectionReply.document.content)) &&
      sectionReply.document.contentHash === apiDocument.contentHash &&
      sectionReply.isCurrentVersion,
    "Agent can read a targeted section without the full appendix",
  );
  const fileList = JSON.parse(
    (await rpc("semester_document_list")).result.content[0].text,
  );
  check(
    fileList.documents[0].content === undefined &&
      fileList.documents[0].sections.includes("Langfristiger Plan"),
    "Agent file list exposes section metadata without loading full appendices",
  );
  const denied = await rpc(
    "semester_document_write",
    {
      ...update("feedback-1", apiDocument.version),
      revision: await rev(),
      idempotencyKey: crypto.randomUUID(),
    },
    reader,
  );
  check(
    denied.result === undefined,
    "Read-only MCP credentials cannot update private Markdown",
  );
  const raw = await rest.GET(
    new Request("http://cockpit.test/api/v1/documents/rw?raw=1", {
      headers: { authorization: "Bearer " + reader },
    }),
    { params: Promise.resolve({ path: ["documents", "rw"] }) },
  );
  check(
    raw.headers.get("content-type")?.startsWith("text/markdown") &&
      (await raw.text()) === apiDocument.content,
    "Private Markdown download preserves exact original text",
  );
  const oldVersion = await readDocument(a, { id: "rw", version: 1 });
  check(
    oldVersion.document.content === content,
    "Original import remains recoverable from immutable version history",
  );
  const anon = await rest.GET(
    new Request("http://cockpit.test/api/v1/documents", {
      headers: { authorization: "invalid" },
    }),
    { params: Promise.resolve({ path: ["documents"] }) },
  );
  check(
    anon.status === 401,
    "Requests without valid authentication cannot enumerate private documents",
  );
  const toolWrite = await rpc(
    "semester_document_write",
    {
      id: "rw",
      expectedVersion: apiDocument.version,
      sections: {
        "Organisatorische Fragen":
          "Klausurtermin weiterhin offen; organisatorischer Stand geprüft.",
      },
      revision: await rev(),
      idempotencyKey: crypto.randomUUID(),
      reason: "Versionsbewusste Pflege über authentifiziertes MCP",
    },
    secret,
  );
  const toolReceipt = JSON.parse(toolWrite.result.content[0].text);
  check(
    toolWrite.result.isError === false &&
      toolReceipt.documentReceipt.version === apiDocument.version + 1,
    "Authenticated MCP writer persists the same canonical file without changing calendar data",
  );
  console.log(`${checks} document checks passed.`);
} finally {
  await engine.close();
}
