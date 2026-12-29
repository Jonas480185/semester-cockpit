import type { Session, Snapshot } from "./model";

export type AgentDocument = {
  id: string;
  moduleId: string | null;
  fileName: string;
  kind: "subject" | "workflow" | "method";
  content: string;
  version: number;
  contentHash: string;
  source: string;
  createdAt: string;
  updatedAt: string;
};
export const subjectSections = [
  "Aktueller Überblick",
  "Langfristiger Plan",
  "Diese Woche",
  "Nächste Woche",
  "Lernstand und Wiederholungsbedarf",
  "Stoff-, Quellen- und Aufgabenlandkarte",
  "Quellenfehler und Unsicherheiten",
  "Lernprotokoll",
  "Organisatorische Fragen",
] as const;
export type MarkdownSection = {
  title: string;
  start: number;
  bodyStart: number;
  end: number;
  body: string;
};
// Only explicit level-two headings are structural. Fenced code cannot introduce sections.
export function markdownSections(content: string): MarkdownSection[] {
  const rows: { title: string; start: number; bodyStart: number }[] = [];
  let offset = 0,
    fence: string | null = null;
  for (const line of content.split(/(?<=\n)/)) {
    const f = /^\s*(`{3,}|~{3,})/.exec(line);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
    }
    const heading = !fence && /^## ([^\r\n]+)\r?\n?$/.exec(line);
    if (heading)
      rows.push({
        title: heading[1].trim(),
        start: offset,
        bodyStart: offset + line.length,
      });
    offset += line.length;
  }
  return rows.map((s, i) => ({
    ...s,
    end: rows[i + 1]?.start ?? content.length,
    body: content
      .slice(s.bodyStart, rows[i + 1]?.start ?? content.length)
      .trim(),
  }));
}
export function sectionContent(content: string, title: string) {
  return markdownSections(content).find((s) => s.title === title)?.body ?? "";
}
export function replaceSections(
  content: string,
  patches: Record<string, string>,
) {
  const sections = markdownSections(content);
  if (new Set(sections.map((s) => s.title)).size !== sections.length)
    throw new Error("Doppelte Abschnittsnamen zuerst zusammenführen.");
  for (const title of Object.keys(patches))
    if (!sections.some((s) => s.title === title))
      throw new Error(
        `Abschnitt „${title}“ fehlt. Original zuerst strukturiert importieren.`,
      );
  let result = content;
  for (const s of [...sections].reverse())
    if (patches[s.title] !== undefined)
      result =
        result.slice(0, s.bodyStart) +
        patches[s.title].trim() +
        "\n\n" +
        result.slice(s.end);
  return result;
}
export function documentOverview(content: string) {
  const body =
      markdownSections(content).filter((s) => s.title === "Aktueller Überblick")
        .length === 1
        ? sectionContent(content, "Aktueller Überblick")
        : "",
    fields: Record<string, string> = {};
  for (const line of body.split("\n")) {
    const match =
      /^- (Phase|Lernstand|Schwierigkeit|Nächster Schritt|Meilenstein|Aktualisiert am|Einschätzung|Begründung|Feedback-ID): (.+)$/.exec(
        line,
      );
    if (match) fields[match[1]] = match[2].trim();
  }
  return {
    phase: fields.Phase ?? "",
    state: fields.Lernstand ?? "",
    difficulty: fields.Schwierigkeit ?? "",
    nextStep: fields["Nächster Schritt"] ?? "",
    milestone: fields.Meilenstein ?? "",
    updated: fields["Aktualisiert am"] ?? "",
    assessment: fields.Einschätzung ?? "noch nicht beurteilbar",
    reason: fields.Begründung ?? "",
    feedbackId: fields["Feedback-ID"] ?? "",
  };
}
export function milestoneAssessment(content: string, asOf: string) {
  const o = documentOverview(content),
    fresh =
      /^\d{4}-\d{2}-\d{2}$/.test(o.updated) &&
      !Number.isNaN(Date.parse(o.updated)) &&
      o.updated <= asOf &&
      Date.parse(asOf) - Date.parse(o.updated) <= 7 * 86400000;
  return fresh &&
    o.reason &&
    o.milestone &&
    ["im Plan", "gefährdet", "noch nicht beurteilbar"].includes(o.assessment)
    ? { label: o.assessment, date: o.updated, reason: o.reason }
    : {
        label: "noch nicht beurteilbar",
        date: o.updated,
        reason: "Aktuelle begründete Einschätzung zum Meilenstein fehlt.",
      };
}
// Technical evidence is deliberately distinct from canonical subject knowledge.
export function sessionEvidence(session: Session) {
  return {
    id: session.id,
    topicId: session.topicId,
    taskId: session.taskId ?? null,
    date: session.date,
    minutes: session.minutes,
    notes: session.notes,
    assistance: session.assistance ?? "unbekannt",
    difficulty: session.difficulty ?? "",
    nextStep: session.nextStep ?? "",
    recordedAt: session.recordedAt ?? "",
  };
}
export function recordedMinutes(
  data: Snapshot,
  moduleId?: string,
  date?: string,
) {
  return data.sessions
    .filter(
      (s) =>
        (!date || s.date === date) &&
        (!moduleId ||
          data.topics.some(
            (t) => t.id === s.topicId && t.moduleId === moduleId,
          )),
    )
    .reduce((n, s) => n + s.minutes, 0);
}
export function safeMarkdownHref(raw: string): string | undefined {
  // Never render protocol-relative, control-character, script, data or file links.
  if (/^[\u0000-\u0020]|[\u0000-\u001f\u007f\\]/.test(raw)) return undefined;
  if (/^\/(?!\/)/.test(raw) || raw.startsWith("#")) return raw;
  try {
    const u = new URL(raw);
    return ["https:", "http:", "mailto:"].includes(u.protocol)
      ? raw
      : undefined;
  } catch {
    return undefined;
  }
}
