import {
  ApiError,
  db,
  hash,
  snapshot,
  type Auth,
  type MutationExtension,
} from "./server";
import type { Session, Snapshot } from "./model";
import {
  documentReadInput,
  documentPatchInput,
  documentWriteInput,
  type DocumentPatch,
} from "./agent-document-validation";
import {
  markdownSections,
  sectionContent,
  replaceSections,
  documentOverview,
  sessionEvidence,
  subjectSections,
  type AgentDocument,
} from "./agent-document-model";
import { gluedMessage, gluedWords } from "./text-quality";

type Statement = ReturnType<ReturnType<typeof db>["prepare"]>;
export type DocumentReceipt = {
  id: string;
  version: number;
  contentHash: string;
  feedbackIds: string[];
  saved: true;
};
function unavailable(error: unknown): never {
  if ((error as { code?: string })?.code === "42P01")
    throw new ApiError(
      503,
      "Markdown-Ablage noch nicht aktiviert. Geprüfte Migration und Originalimport stehen aus.",
    );
  throw error;
}
async function documentFor(owner: string, id: string): Promise<AgentDocument> {
  try {
    const row = await db()
      .prepare(
        'SELECT id,"moduleId","fileName",kind,content,version,"contentHash",source,"createdAt","updatedAt" FROM "agentDocuments" WHERE "ownerId"=? AND id=?',
      )
      .bind(owner, id)
      .first<AgentDocument>();
    if (!row)
      throw new ApiError(404, "Kanonische Datei noch nicht importiert.");
    return row;
  } catch (e) {
    unavailable(e);
  }
}
export async function pendingFeedback(
  auth: Auth,
  moduleId?: string,
  data?: Snapshot,
) {
  const snap = data ?? (await snapshot(auth.owner)).data;
  const sessions = snap.sessions.filter(
    (s) =>
      !moduleId ||
      snap.topics.some((t) => t.id === s.topicId && t.moduleId === moduleId),
  );
  let receipts: { feedbackId: string; sessionHash: string }[] = [];
  try {
    receipts = (
      await db()
        .prepare(
          'SELECT "feedbackId","sessionHash" FROM "documentFeedback" WHERE "ownerId"=?',
        )
        .bind(auth.owner)
        .all<{ feedbackId: string; sessionHash: string }>()
    ).results;
  } catch (e) {
    unavailable(e);
  }
  const pending: Session[] = [];
  for (const s of sessions) {
    const fingerprint = await sessionHashValue(s);
    if (
      !receipts.some(
        (r) => r.feedbackId === s.id && r.sessionHash === fingerprint,
      )
    )
      pending.push(s);
  }
  return pending;
}
// Stable technical fingerprint; no independently maintained copy of the subject state.
async function sessionHashValue(s: Session) {
  return hash(JSON.stringify(sessionEvidence(s)));
}
export async function listDocuments(auth: Auth, includeContent = false) {
  try {
    const result = await db().batch([
      db()
        .prepare('SELECT revision FROM workspaces WHERE "ownerId"=?')
        .bind(auth.owner),
      db()
        .prepare(
          'SELECT id,"moduleId","fileName",kind,content,version,"contentHash",source,"createdAt","updatedAt" FROM "agentDocuments" WHERE "ownerId"=? ORDER BY kind,"fileName"',
        )
        .bind(auth.owner),
    ]);
    const snap = await snapshot(auth.owner);
    const pending = await pendingFeedback(auth, undefined, snap.data);
    return {
      revision: Number(result[0].results[0]?.revision ?? snap.revision),
      documents: result[1].results.map((row) => {
        const d = row as unknown as AgentDocument;
        return {
          ...d,
          content: includeContent ? d.content : undefined,
          overview: documentOverview(d.content),
          sections: markdownSections(d.content).map((s) => s.title),
          pendingFeedback: pending
            .filter(
              (s) =>
                d.moduleId &&
                snap.data.topics.some(
                  (t) => t.id === s.topicId && t.moduleId === d.moduleId,
                ),
            )
            .map((s) => s.id),
        };
      }),
      pendingFeedback: pending.map((s) => ({
        id: s.id,
        moduleId: snap.data.topics.find((t) => t.id === s.topicId)?.moduleId,
        date: s.date,
        nextStep: s.nextStep,
        minutesKnown: s.minutes > 0,
      })),
    };
  } catch (e) {
    unavailable(e);
  }
}
export async function readDocument(auth: Auth, input: unknown) {
  const p = documentReadInput.parse(input);
  let document = await documentFor(auth.owner, p.id);
  const currentVersion = document.version;
  if (p.version && p.version !== document.version) {
    const old = await db()
      .prepare(
        'SELECT content,version,"contentHash",source,"updatedAt" FROM "documentVersions" WHERE "ownerId"=? AND "documentId"=? AND version=?',
      )
      .bind(auth.owner, p.id, p.version)
      .first();
    if (!old) throw new ApiError(404, "Dateiversion nicht gefunden.");
    document = { ...document, ...old } as AgentDocument;
  }
  const sections = markdownSections(document.content);
  if (p.section && !sections.some((s) => s.title === p.section))
    throw new ApiError(404, "Abschnitt nicht gefunden.");
  return {
    document: {
      ...document,
      content: p.section
        ? sectionContent(document.content, p.section)
        : document.content,
    },
    sections: sections.map((s) => s.title),
    pendingFeedback: document.moduleId
      ? await pendingFeedback(auth, document.moduleId)
      : [],
    canonical: true,
    currentVersion,
    isCurrentVersion: document.version === currentVersion,
    contentScope: p.section ? "section" : "document",
    section: p.section ?? null,
    sectionHash: p.section
      ? await hash(sectionContent(document.content, p.section))
      : null,
  };
}
export async function prepareDocument(
  auth: Auth,
  input: DocumentPatch,
  draft: Snapshot,
  now: string,
  sessionMaintenance = false,
) {
  const p = documentPatchInput.parse(input);
  let previous: AgentDocument | undefined;
  try {
    previous = await documentFor(auth.owner, p.id);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 404) throw e;
  }
  if ((previous?.version ?? 0) !== p.expectedVersion)
    throw new ApiError(
      409,
      "Dateiversion geändert. Neu lesen und zusammenführen.",
    );
  if (!previous && (!p.content || !p.fileName || !p.kind || !p.source))
    throw new ApiError(
      422,
      "Originalimport benötigt Inhalt, Dateiname, Art und nachvollziehbare Herkunft.",
    );
  if (
    previous &&
    (p.fileName || p.moduleId !== undefined || p.kind || p.source)
  )
    throw new ApiError(
      422,
      "Identität und Importherkunft sind unveränderlich; Änderungen am Inhalt werden versioniert.",
    );
  const moduleId = previous?.moduleId ?? p.moduleId ?? null,
    kind = previous?.kind ?? p.kind!;
  if (
    kind === "subject"
      ? !draft.modules.some((m) => m.id === moduleId)
      : moduleId !== null
  )
    throw new ApiError(
      422,
      "Fachdatei benötigt ein vorhandenes eigenes Modul; gemeinsame Dateien haben kein Modul.",
    );
  let content: string;
  try {
    content = p.content ?? replaceSections(previous!.content, p.sections!);
  } catch (e) {
    throw new ApiError(422, (e as Error).message);
  }
  if (Buffer.byteLength(content, "utf8") > 1048576)
    throw new ApiError(422, "Markdown maximal 1 MiB.");
  // Unchanged original imports are taken as they are; later edits must stay readable.
  const glued = previous ? gluedWords(content, previous.content) : [];
  if (glued.length) throw new ApiError(422, gluedMessage(glued, p.id));
  if (new Set(p.feedbackIds).size !== p.feedbackIds.length)
    throw new ApiError(422, "Feedback-IDs dürfen nicht doppelt vorkommen.");
  const acknowledged = previous
    ? (
        await db()
          .prepare(
            'SELECT "feedbackId" FROM "documentFeedback" WHERE "ownerId"=? AND "documentId"=?',
          )
          .bind(auth.owner, p.id)
          .all<{ feedbackId: string }>()
      ).results
    : [];
  for (const r of acknowledged)
    if (!sectionContent(content, "Lernprotokoll").includes(r.feedbackId))
      throw new ApiError(
        422,
        "Bereits eingearbeitete Feedback-IDs müssen im kompakten Lernprotokoll erhalten bleiben.",
      );
  const sessions = p.feedbackIds.map((id) => {
    const s = draft.sessions.find((s) => s.id === id);
    if (
      !s ||
      kind !== "subject" ||
      !draft.topics.some((t) => t.id === s.topicId && t.moduleId === moduleId)
    )
      throw new ApiError(
        422,
        "Rückmeldung muss zu derselben eigenen Fachdatei gehören.",
      );
    if (!sectionContent(content, "Lernprotokoll").includes(id))
      throw new ApiError(
        422,
        "Übernommene Feedback-ID fehlt im Lernprotokoll.",
      );
    return s;
  });
  if (sessionMaintenance) {
    const sections = markdownSections(content);
    if (new Set(sections.map((s) => s.title)).size !== sections.length)
      throw new ApiError(
        422,
        "Doppelte Abschnittsnamen zuerst zusammenführen.",
      );
    for (const title of subjectSections)
      if (!sectionContent(content, title))
        throw new ApiError(
          422,
          `Abschnitt „${title}“ fehlt; Original zuerst strukturieren.`,
        );
    for (const title of [
      "Aktueller Überblick",
      "Diese Woche",
      "Lernstand und Wiederholungsbedarf",
    ])
      if (
        previous &&
        sectionContent(content, title) ===
          sectionContent(previous.content, title)
      )
        throw new ApiError(422, `Sessionpflege muss „${title}“ aktualisieren.`);
    const overview = documentOverview(content);
    if (
      !overview.phase ||
      !overview.state ||
      !overview.difficulty ||
      !overview.nextStep ||
      !overview.milestone ||
      !/^\d{4}-\d{2}-\d{2}$/.test(overview.updated) ||
      !p.feedbackIds.includes(overview.feedbackId)
    )
      throw new ApiError(
        422,
        "Aktueller Überblick benötigt Phase, belegten Stand, Schwierigkeit, Fortsetzung, Meilenstein, Datum und neue Feedback-ID.",
      );
  }
  const version = (previous?.version ?? 0) + 1,
    contentHash = await hash(content),
    source = previous?.source ?? p.source!;
  const statement: Statement = previous
    ? db()
        .prepare(
          'UPDATE "agentDocuments" SET content=?,version=CASE WHEN version=? THEN ? ELSE -1 END,"contentHash"=?,"updatedAt"=? WHERE "ownerId"=? AND id=?',
        )
        .bind(
          content,
          p.expectedVersion,
          version,
          contentHash,
          now,
          auth.owner,
          p.id,
        )
    : db()
        .prepare(
          'INSERT INTO "agentDocuments" ("ownerId",id,"moduleId","fileName",kind,content,version,"contentHash",source,"createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        )
        .bind(
          auth.owner,
          p.id,
          moduleId,
          p.fileName,
          kind,
          content,
          version,
          contentHash,
          source,
          now,
          now,
        );
  const statements = [
    statement,
    db()
      .prepare(
        'INSERT INTO "documentVersions" ("ownerId","documentId",version,content,"contentHash",source,"updatedAt",actor,reason) VALUES (?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        auth.owner,
        p.id,
        version,
        content,
        contentHash,
        source,
        now,
        auth.actor,
        p.reason,
      ),
  ];
  for (const s of sessions)
    statements.push(
      db()
        .prepare(
          'INSERT INTO "documentFeedback" ("ownerId","feedbackId","documentId",version,"sessionHash") VALUES (?,?,?,?,?) ON CONFLICT ("ownerId","feedbackId") DO UPDATE SET "documentId"=EXCLUDED."documentId",version=EXCLUDED.version,"sessionHash"=EXCLUDED."sessionHash"',
        )
        .bind(auth.owner, s.id, p.id, version, await sessionHashValue(s)),
    );
  const documentReceipt: DocumentReceipt = {
    id: p.id,
    version,
    contentHash,
    feedbackIds: p.feedbackIds,
    saved: true,
  };
  return { statements, documentReceipt };
}
export function documentMutation(
  auth: Auth,
  input: DocumentPatch,
  feedbackId: string,
  moduleId: string,
): MutationExtension {
  return {
    fingerprint: { document: input },
    prepare: async (draft, now) => {
      if (!input.feedbackIds.includes(feedbackId))
        throw new ApiError(
          422,
          "Neue Feedback-ID muss als eingearbeitet angegeben werden.",
        );
      const d = await documentFor(auth.owner, input.id);
      if (d.moduleId !== moduleId)
        throw new ApiError(422, "Datei gehört zu einem anderen Fach.");
      const result = await prepareDocument(auth, input, draft, now, true);
      return {
        statements: result.statements,
        receipt: { documentReceipt: result.documentReceipt },
      };
    },
  };
}
export async function writeDocument(auth: Auth, input: unknown) {
  if (auth.scope !== "read-write")
    throw new ApiError(403, "Keine Schreibberechtigung.");
  const p = documentWriteInput.parse(input),
    bodyHash = await hash(
      JSON.stringify({ tool: "semester_document_write", input: p }),
    );
  const replay = async () => {
    const prior = await db()
      .prepare('SELECT hash,response FROM requests WHERE "ownerId"=? AND key=?')
      .bind(auth.owner, p.idempotencyKey)
      .first();
    if (!prior) return null;
    if (prior.hash !== bodyHash)
      throw new ApiError(
        409,
        "Idempotency-Key wurde mit anderem Inhalt verwendet.",
      );
    return JSON.parse(prior.response) as {
      revision: number;
      documentReceipt: DocumentReceipt;
      replayed: boolean;
    };
  };
  const old = await replay();
  if (old) return { ...old, replayed: true };
  const snap = await snapshot(auth.owner);
  if (snap.revision !== p.revision)
    throw new ApiError(
      409,
      "Arbeitsstand geändert. Neu lesen und zusammenführen.",
    );
  const patch = { ...p } as DocumentPatch & {
    revision?: number;
    idempotencyKey?: string;
  };
  delete patch.revision;
  delete patch.idempotencyKey;
  const now = new Date().toISOString(),
    prepared = await prepareDocument(
      auth,
      patch,
      snap.data,
      now,
      p.feedbackIds.length > 0,
    );
  const result = {
    revision: p.revision + 1,
    documentReceipt: prepared.documentReceipt,
    replayed: false,
  };
  try {
    await db().batch([
      db()
        .prepare(
          'UPDATE workspaces SET revision=CASE WHEN revision=? THEN revision+1 ELSE -1 END WHERE "ownerId"=?',
        )
        .bind(p.revision, auth.owner),
      ...prepared.statements,
      db()
        .prepare(
          'INSERT INTO requests ("ownerId",key,hash,response) VALUES (?,?,?,?)',
        )
        .bind(auth.owner, p.idempotencyKey, bodyHash, JSON.stringify(result)),
    ]);
  } catch (e) {
    const prior = await replay();
    if (prior) return { ...prior, replayed: true };
    if (["23514", "23505", "40001"].includes((e as { code: string }).code))
      throw new ApiError(
        409,
        "Zeitgleiche Änderung oder bereits belegte Dateiidentität. Neu lesen und zusammenführen.",
      );
    unavailable(e);
  }
  return result;
}
