import "./local-only";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { MarkdownView } from "../app/components/markdown-view";
import {
  markdownSections,
  replaceSections,
  milestoneAssessment,
  recordedMinutes,
  safeMarkdownHref,
} from "../lib/agent-document-model";
import { cockpitView } from "../lib/cockpit-navigation";
import { timetableBlocks } from "../lib/timetable";
import type { Snapshot } from "../lib/model";
const content =
  "# Fach\n\n## Aktueller Überblick\n- Meilenstein: Grundlagen\n- Aktualisiert am: 2026-10-13\n- Einschätzung: im Plan\n- Begründung: Unabhängiger Transfer dokumentiert\n\n## Quellen\nOriginalmaterial\n```md\n## Dies ist Code\n```\n";
assert.equal(markdownSections(content).length, 2);
assert.equal(
  section(content, "Quellen"),
  "Originalmaterial\n```md\n## Dies ist Code\n```",
);
function section(s: string, title: string) {
  return markdownSections(s).find((x) => x.title === title)?.body;
}
assert.ok(
  replaceSections(content, { "Aktueller Überblick": "Neuer Stand" }).endsWith(
    "## Quellen\nOriginalmaterial\n```md\n## Dies ist Code\n```\n",
  ),
);
assert.equal(milestoneAssessment(content, "2026-10-13").label, "im Plan");
assert.equal(
  milestoneAssessment(content, "2026-10-21").label,
  "noch nicht beurteilbar",
);
assert.equal(
  milestoneAssessment(
    content.replace("- Begründung: Unabhängiger Transfer dokumentiert", ""),
    "2026-10-13",
  ).label,
  "noch nicht beurteilbar",
);
for (const url of [
  "javascript:alert(1)",
  "data:text/html,<script>",
  "//evil.test",
  "/\\evil.test",
  "\nhttps://evil.test",
  "file:///private.txt",
])
  assert.equal(safeMarkdownHref(url), undefined);
assert.equal(
  safeMarkdownHref("/api/materials/original/download?redirect=1"),
  "/api/materials/original/download?redirect=1",
);
const html = renderToStaticMarkup(
  createElement(MarkdownView, {
    content:
      "<script>alert(1)</script>\n\n[unsafe](javascript:alert)\n\n![pixel](https://external.invalid/pixel)",
  }),
);
assert.ok(
  !html.includes("<script>") &&
    !html.includes('href="javascript:') &&
    !html.includes("<img"),
);
const data: Snapshot = {
  timetableEvents: [],
  modules: [
    {
      id: "m",
      title: "Fach",
      code: "F",
      credits: 5,
      color: "#6955d8",
      examDate: null,
      target: 60,
    },
  ],
  topics: [
    {
      id: "t",
      moduleId: "m",
      title: "Topic",
      status: "nicht begonnen",
      priority: 1,
      relevance: 1,
      lastPracticed: null,
    },
  ],
  tasks: [
    {
      id: "task",
      topicId: "t",
      title: "Lernen",
      date: "2026-10-13",
      time: "09:00",
      minutes: 30,
      status: "offen",
      kind: "Lernen",
      priority: 1,
    },
  ],
  tests: [],
  gaps: [],
  reviews: [],
  deadlines: [],
  plans: [],
  history: [],
  sessions: [55, 0, 0, 30].map((minutes, i) => ({
    id: "feedback-" + i,
    topicId: "t",
    date: "2026-10-12",
    minutes,
    notes: i === 0 ? "Aggregierter Nachtrag" : "Fachlicher Beleg",
  })),
};
assert.equal(recordedMinutes(data, "m", "2026-10-12"), 85);
assert.equal(
  timetableBlocks(data, "2026-10-13", "2026-10-14")[0].sourceId,
  data.tasks[0].id,
);
assert.equal(timetableBlocks(data, "2026-10-13", "2026-10-14")[0].done, false);
data.tasks[0].status = "erledigt";
assert.equal(timetableBlocks(data, "2026-10-13", "2026-10-14")[0].done, true);
for (const [old, next] of [
  ["Lernplan", "Stundenplan"],
  ["Termine", "Stundenplan"],
  ["Wissensstand", "Module"],
  ["Wiederholungen", "Module"],
  ["Aufgaben", "Heute"],
  ["Agent & API", "Agentenbereich"],
])
  assert.equal(cockpitView(old), next);
console.log(
  "Markdown safety, section preservation, dated assessment, 85-minute accounting, shared block status and legacy URL checks passed.",
);
